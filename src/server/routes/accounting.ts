import { and, desc, eq, gte, ilike, lte, or, sql } from 'drizzle-orm';
import { Router, Response } from 'express';
import { z } from 'zod';
import { db } from '../../db/index.ts';
import { accounts, customers, suppliers, transactions } from '../../db/schema.ts';
import { AuthRequest, requireAuth, requireFeature } from '../../middleware/auth.ts';

const router = Router();

// All accounting routes strictly require authentication and accounting_module feature
router.use(requireAuth, requireFeature('accounting_module', 'accounting.access'));

const accountSchema = z.object({
  name: z.string().min(1).max(80),
  accountType: z.enum(['cash', 'bank', 'mobile_wallet']),
  balance: z.coerce.number().min(-999999999).max(999999999).default(0),
  currency: z.string().min(1).max(10).default('BDT'),
});

const partySchema = z.object({
  name: z.string().min(1).max(100),
  phone: z.string().max(40).optional().default(''),
  email: z.string().max(100).optional().default(''),
  address: z.string().max(250).optional().default(''),
  notes: z.string().max(500).optional().default(''),
  initialBalance: z.coerce.number().min(0).max(999999999).optional().default(0),
});

const txSchema = z.object({
  type: z.enum(['income', 'expense', 'receivable', 'payable', 'due_collection', 'supplier_payment']),
  scope: z.enum(['personal', 'business']).default('business'),
  category: z.string().min(1).max(80),
  amount: z.coerce.number().positive().max(999999999),
  accountId: z.coerce.number().int().positive().nullable().optional(),
  customerId: z.coerce.number().int().positive().nullable().optional(),
  supplierId: z.coerce.number().int().positive().nullable().optional(),
  paymentMethod: z.string().min(1).max(40).default('cash'),
  description: z.string().max(500).optional().default(''),
  transactionDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  referenceNo: z.string().max(80).optional().default(''),
});

function checkTxFeatureGate(ctx: NonNullable<AuthRequest['authContext']>, type: string): string | null {
  if (type === 'income' && ctx.features.income_tracking === false) return 'income_tracking';
  if (type === 'expense' && ctx.features.expense_tracking === false) return 'expense_tracking';
  if ((type === 'receivable' || type === 'due_collection') && ctx.features.customer_management === false) {
    return 'customer_management';
  }
  if ((type === 'payable' || type === 'supplier_payment') && ctx.features.supplier_management === false) {
    return 'supplier_management';
  }
  return null;
}

// Financial Dashboard Summary
router.get('/summary', async (req: AuthRequest, res: Response) => {
  try {
    const userId = req.authContext!.profile.id;
    const scope = typeof req.query.scope === 'string' ? req.query.scope : 'all';
    const startDate = typeof req.query.startDate === 'string' ? req.query.startDate : undefined;
    const endDate = typeof req.query.endDate === 'string' ? req.query.endDate : undefined;

    const conditions = [eq(transactions.userId, userId)];
    if (scope === 'personal' || scope === 'business') {
      conditions.push(eq(transactions.scope, scope));
    }
    if (startDate && /^\d{4}-\d{2}-\d{2}$/.test(startDate)) {
      conditions.push(gte(transactions.transactionDate, startDate));
    }
    if (endDate && /^\d{4}-\d{2}-\d{2}$/.test(endDate)) {
      conditions.push(lte(transactions.transactionDate, endDate));
    }

    const txRows = await db.select().from(transactions).where(and(...conditions));
    const acctRows = await db.select().from(accounts).where(eq(accounts.userId, userId));
    const custRows = await db.select().from(customers).where(eq(customers.userId, userId));
    const suppRows = await db.select().from(suppliers).where(eq(suppliers.userId, userId));

    let totalIncome = 0;
    let totalExpense = 0;
    let personalIncome = 0;
    let personalExpense = 0;
    let businessIncome = 0;
    let businessExpense = 0;
    const categoryTotals: Record<string, { income: number; expense: number }> = {};

    for (const tx of txRows) {
      const amt = Number(tx.amount);
      if (tx.type === 'income' || tx.type === 'due_collection') {
        totalIncome += amt;
        if (tx.scope === 'personal') personalIncome += amt;
        else businessIncome += amt;
        if (!categoryTotals[tx.category]) categoryTotals[tx.category] = { income: 0, expense: 0 };
        categoryTotals[tx.category].income += amt;
      } else if (tx.type === 'expense' || tx.type === 'supplier_payment') {
        totalExpense += amt;
        if (tx.scope === 'personal') personalExpense += amt;
        else businessExpense += amt;
        if (!categoryTotals[tx.category]) categoryTotals[tx.category] = { income: 0, expense: 0 };
        categoryTotals[tx.category].expense += amt;
      }
    }

    const totalCashAndBank = acctRows.reduce((sum, a) => sum + Number(a.balance), 0);
    const totalReceivables = custRows.reduce((sum, c) => sum + Number(c.totalDue), 0);
    const totalPayables = suppRows.reduce((sum, s) => sum + Number(s.totalPayable), 0);

    res.json({
      totalIncome,
      totalExpense,
      netProfit: totalIncome - totalExpense,
      personalSummary: {
        income: personalIncome,
        expense: personalExpense,
        net: personalIncome - personalExpense,
      },
      businessSummary: {
        income: businessIncome,
        expense: businessExpense,
        net: businessIncome - businessExpense,
      },
      totalCashAndBank,
      totalReceivables,
      totalPayables,
      accountsCount: acctRows.length,
      customersCount: custRows.length,
      suppliersCount: suppRows.length,
      transactionsCount: txRows.length,
      categoryTotals,
    });
  } catch (error) {
    console.error('Summary fetch error:', error);
    res.status(500).json({ error: 'Failed to load financial summary.' });
  }
});

// Cash & Bank Accounts
router.get('/accounts', async (req: AuthRequest, res: Response) => {
  try {
    const userId = req.authContext!.profile.id;
    const rows = await db.select().from(accounts).where(eq(accounts.userId, userId)).orderBy(accounts.id);
    res.json(rows);
  } catch (error) {
    console.error('Accounts fetch error:', error);
    res.status(500).json({ error: 'Failed to load accounts.' });
  }
});

router.post('/accounts', async (req: AuthRequest, res: Response) => {
  const parsed = accountSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: 'Invalid account details.', details: parsed.error.flatten() });
  }
  try {
    const userId = req.authContext!.profile.id;
    const [created] = await db
      .insert(accounts)
      .values({
        userId,
        name: parsed.data.name,
        accountType: parsed.data.accountType,
        balance: String(parsed.data.balance),
        currency: parsed.data.currency,
      })
      .returning();
    res.status(201).json(created);
  } catch (error) {
    console.error('Account create error:', error);
    res.status(500).json({ error: 'Failed to create account.' });
  }
});

router.delete('/accounts/:id', async (req: AuthRequest, res: Response) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id)) return res.status(400).json({ error: 'Invalid account ID.' });
  try {
    const userId = req.authContext!.profile.id;
    const deleted = await db
      .delete(accounts)
      .where(and(eq(accounts.id, id), eq(accounts.userId, userId)))
      .returning();
    if (deleted.length === 0) return res.status(404).json({ error: 'Account not found.' });
    res.json({ ok: true });
  } catch (error) {
    console.error('Account delete error:', error);
    res.status(500).json({ error: 'Failed to delete account.' });
  }
});

// Transactions CRUD with atomic balance & due adjustments
router.get('/transactions', async (req: AuthRequest, res: Response) => {
  try {
    const userId = req.authContext!.profile.id;
    const type = typeof req.query.type === 'string' ? req.query.type : undefined;
    const scope = typeof req.query.scope === 'string' ? req.query.scope : undefined;
    const search = typeof req.query.search === 'string' ? req.query.search.trim() : '';
    const startDate = typeof req.query.startDate === 'string' ? req.query.startDate : undefined;
    const endDate = typeof req.query.endDate === 'string' ? req.query.endDate : undefined;

    const conditions = [eq(transactions.userId, userId)];
    if (type && type !== 'all') conditions.push(eq(transactions.type, type));
    if (scope && scope !== 'all') conditions.push(eq(transactions.scope, scope));
    if (startDate && /^\d{4}-\d{2}-\d{2}$/.test(startDate)) conditions.push(gte(transactions.transactionDate, startDate));
    if (endDate && /^\d{4}-\d{2}-\d{2}$/.test(endDate)) conditions.push(lte(transactions.transactionDate, endDate));
    if (search) {
      conditions.push(
        or(
          ilike(transactions.category, `%${search}%`),
          ilike(transactions.description, `%${search}%`),
          ilike(transactions.referenceNo, `%${search}%`)
        )!
      );
    }

    const rows = await db
      .select()
      .from(transactions)
      .where(and(...conditions))
      .orderBy(desc(transactions.transactionDate), desc(transactions.id));

    res.json(rows);
  } catch (error) {
    console.error('Transactions fetch error:', error);
    res.status(500).json({ error: 'Failed to load transactions.' });
  }
});

async function applyBalanceImpact(
  txDb: typeof db,
  userId: number,
  entry: {
    type: string;
    amount: number;
    accountId: number | null;
    customerId: number | null;
    supplierId: number | null;
  },
  direction: 1 | -1
) {
  const delta = entry.amount * direction;

  if (entry.accountId) {
    if (entry.type === 'income' || entry.type === 'due_collection') {
      await txDb
        .update(accounts)
        .set({ balance: sql`${accounts.balance} + ${delta}`, updatedAt: new Date() })
        .where(and(eq(accounts.id, entry.accountId), eq(accounts.userId, userId)));
    } else if (entry.type === 'expense' || entry.type === 'supplier_payment') {
      await txDb
        .update(accounts)
        .set({ balance: sql`${accounts.balance} - ${delta}`, updatedAt: new Date() })
        .where(and(eq(accounts.id, entry.accountId), eq(accounts.userId, userId)));
    }
  }

  if (entry.customerId) {
    if (entry.type === 'receivable') {
      await txDb
        .update(customers)
        .set({ totalDue: sql`${customers.totalDue} + ${delta}`, updatedAt: new Date() })
        .where(and(eq(customers.id, entry.customerId), eq(customers.userId, userId)));
    } else if (entry.type === 'due_collection') {
      await txDb
        .update(customers)
        .set({ totalDue: sql`GREATEST(0, ${customers.totalDue} - ${delta})`, updatedAt: new Date() })
        .where(and(eq(customers.id, entry.customerId), eq(customers.userId, userId)));
    }
  }

  if (entry.supplierId) {
    if (entry.type === 'payable') {
      await txDb
        .update(suppliers)
        .set({ totalPayable: sql`${suppliers.totalPayable} + ${delta}`, updatedAt: new Date() })
        .where(and(eq(suppliers.id, entry.supplierId), eq(suppliers.userId, userId)));
    } else if (entry.type === 'supplier_payment') {
      await txDb
        .update(suppliers)
        .set({ totalPayable: sql`GREATEST(0, ${suppliers.totalPayable} - ${delta})`, updatedAt: new Date() })
        .where(and(eq(suppliers.id, entry.supplierId), eq(suppliers.userId, userId)));
    }
  }
}

router.post('/transactions', async (req: AuthRequest, res: Response) => {
  const ctx = req.authContext!;
  if (!ctx.permissions['accounting.write'] && ctx.role.slug !== 'owner') {
    return res.status(403).json({ error: 'Missing permission to create transactions.', code: 'PERMISSION_DENIED' });
  }

  const parsed = txSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: 'Invalid transaction data.', details: parsed.error.flatten() });
  }

  const blockedFeature = checkTxFeatureGate(ctx, parsed.data.type);
  if (blockedFeature) {
    return res.status(403).json({
      error: `Feature ${blockedFeature} is disabled.`,
      code: 'FEATURE_DISABLED',
      featureKey: blockedFeature,
    });
  }

  try {
    const userId = ctx.profile.id;
    const created = await db.transaction(async (txDb) => {
      const [row] = await txDb
        .insert(transactions)
        .values({
          userId,
          type: parsed.data.type,
          scope: parsed.data.scope,
          category: parsed.data.category,
          amount: String(parsed.data.amount),
          accountId: parsed.data.accountId || null,
          customerId: parsed.data.customerId || null,
          supplierId: parsed.data.supplierId || null,
          paymentMethod: parsed.data.paymentMethod,
          description: parsed.data.description,
          transactionDate: parsed.data.transactionDate,
          referenceNo: parsed.data.referenceNo,
        })
        .returning();

      await applyBalanceImpact(
        txDb as unknown as typeof db,
        userId,
        {
          type: parsed.data.type,
          amount: parsed.data.amount,
          accountId: parsed.data.accountId || null,
          customerId: parsed.data.customerId || null,
          supplierId: parsed.data.supplierId || null,
        },
        1
      );

      return row;
    });

    res.status(201).json(created);
  } catch (error) {
    console.error('Transaction create error:', error);
    res.status(500).json({ error: 'Failed to save transaction.' });
  }
});

router.patch('/transactions/:id', async (req: AuthRequest, res: Response) => {
  const ctx = req.authContext!;
  if (!ctx.permissions['accounting.write'] && ctx.role.slug !== 'owner') {
    return res.status(403).json({ error: 'Missing permission to edit transactions.', code: 'PERMISSION_DENIED' });
  }
  const id = Number(req.params.id);
  if (!Number.isInteger(id)) return res.status(400).json({ error: 'Invalid transaction ID.' });

  const parsed = txSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: 'Invalid transaction data.', details: parsed.error.flatten() });
  }

  const blockedFeature = checkTxFeatureGate(ctx, parsed.data.type);
  if (blockedFeature) {
    return res.status(403).json({ error: `Feature ${blockedFeature} is disabled.`, code: 'FEATURE_DISABLED' });
  }

  try {
    const userId = ctx.profile.id;
    const updated = await db.transaction(async (txDb) => {
      const [existing] = await txDb
        .select()
        .from(transactions)
        .where(and(eq(transactions.id, id), eq(transactions.userId, userId)))
        .limit(1);
      if (!existing) return null;

      await applyBalanceImpact(
        txDb as unknown as typeof db,
        userId,
        {
          type: existing.type,
          amount: Number(existing.amount),
          accountId: existing.accountId,
          customerId: existing.customerId,
          supplierId: existing.supplierId,
        },
        -1
      );

      const [row] = await txDb
        .update(transactions)
        .set({
          type: parsed.data.type,
          scope: parsed.data.scope,
          category: parsed.data.category,
          amount: String(parsed.data.amount),
          accountId: parsed.data.accountId || null,
          customerId: parsed.data.customerId || null,
          supplierId: parsed.data.supplierId || null,
          paymentMethod: parsed.data.paymentMethod,
          description: parsed.data.description,
          transactionDate: parsed.data.transactionDate,
          referenceNo: parsed.data.referenceNo,
          updatedAt: new Date(),
        })
        .where(and(eq(transactions.id, id), eq(transactions.userId, userId)))
        .returning();

      await applyBalanceImpact(
        txDb as unknown as typeof db,
        userId,
        {
          type: parsed.data.type,
          amount: parsed.data.amount,
          accountId: parsed.data.accountId || null,
          customerId: parsed.data.customerId || null,
          supplierId: parsed.data.supplierId || null,
        },
        1
      );

      return row;
    });

    if (!updated) return res.status(404).json({ error: 'Transaction not found.' });
    res.json(updated);
  } catch (error) {
    console.error('Transaction update error:', error);
    res.status(500).json({ error: 'Failed to update transaction.' });
  }
});

router.delete('/transactions/:id', async (req: AuthRequest, res: Response) => {
  const ctx = req.authContext!;
  if (!ctx.permissions['accounting.write'] && ctx.role.slug !== 'owner') {
    return res.status(403).json({ error: 'Missing permission to delete transactions.', code: 'PERMISSION_DENIED' });
  }
  const id = Number(req.params.id);
  if (!Number.isInteger(id)) return res.status(400).json({ error: 'Invalid transaction ID.' });

  try {
    const userId = ctx.profile.id;
    const deleted = await db.transaction(async (txDb) => {
      const [existing] = await txDb
        .select()
        .from(transactions)
        .where(and(eq(transactions.id, id), eq(transactions.userId, userId)))
        .limit(1);
      if (!existing) return null;

      await applyBalanceImpact(
        txDb as unknown as typeof db,
        userId,
        {
          type: existing.type,
          amount: Number(existing.amount),
          accountId: existing.accountId,
          customerId: existing.customerId,
          supplierId: existing.supplierId,
        },
        -1
      );

      await txDb.delete(transactions).where(and(eq(transactions.id, id), eq(transactions.userId, userId)));
      return existing;
    });

    if (!deleted) return res.status(404).json({ error: 'Transaction not found.' });
    res.json({ ok: true });
  } catch (error) {
    console.error('Transaction delete error:', error);
    res.status(500).json({ error: 'Failed to delete transaction.' });
  }
});

// Customer Management & Due Tracking
router.get('/customers', requireFeature('customer_management'), async (req: AuthRequest, res: Response) => {
  try {
    const userId = req.authContext!.profile.id;
    const search = typeof req.query.search === 'string' ? req.query.search.trim() : '';
    const conditions = [eq(customers.userId, userId)];
    if (search) {
      conditions.push(or(ilike(customers.name, `%${search}%`), ilike(customers.phone, `%${search}%`))!);
    }
    const rows = await db.select().from(customers).where(and(...conditions)).orderBy(desc(customers.id));
    res.json(rows);
  } catch (error) {
    console.error('Customers fetch error:', error);
    res.status(500).json({ error: 'Failed to load customers.' });
  }
});

router.post('/customers', requireFeature('customer_management'), async (req: AuthRequest, res: Response) => {
  const parsed = partySchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: 'Invalid customer data.' });
  try {
    const userId = req.authContext!.profile.id;
    const [created] = await db
      .insert(customers)
      .values({
        userId,
        name: parsed.data.name,
        phone: parsed.data.phone,
        email: parsed.data.email,
        address: parsed.data.address,
        notes: parsed.data.notes,
        totalDue: String(parsed.data.initialBalance || 0),
      })
      .returning();
    res.status(201).json(created);
  } catch (error) {
    console.error('Customer create error:', error);
    res.status(500).json({ error: 'Failed to create customer.' });
  }
});

router.get('/customers/:id/transactions', requireFeature('customer_management'), async (req: AuthRequest, res: Response) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id)) return res.status(400).json({ error: 'Invalid customer ID.' });
  try {
    const userId = req.authContext!.profile.id;
    const rows = await db
      .select()
      .from(transactions)
      .where(and(eq(transactions.userId, userId), eq(transactions.customerId, id)))
      .orderBy(desc(transactions.transactionDate), desc(transactions.id));
    res.json(rows);
  } catch (error) {
    console.error('Customer history error:', error);
    res.status(500).json({ error: 'Failed to load customer history.' });
  }
});

router.delete('/customers/:id', requireFeature('customer_management'), async (req: AuthRequest, res: Response) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id)) return res.status(400).json({ error: 'Invalid customer ID.' });
  try {
    const userId = req.authContext!.profile.id;
    const deleted = await db
      .delete(customers)
      .where(and(eq(customers.id, id), eq(customers.userId, userId)))
      .returning();
    if (deleted.length === 0) return res.status(404).json({ error: 'Customer not found.' });
    res.json({ ok: true });
  } catch (error) {
    console.error('Customer delete error:', error);
    res.status(500).json({ error: 'Failed to delete customer.' });
  }
});

// Supplier Management & Payables
router.get('/suppliers', requireFeature('supplier_management'), async (req: AuthRequest, res: Response) => {
  try {
    const userId = req.authContext!.profile.id;
    const search = typeof req.query.search === 'string' ? req.query.search.trim() : '';
    const conditions = [eq(suppliers.userId, userId)];
    if (search) {
      conditions.push(or(ilike(suppliers.name, `%${search}%`), ilike(suppliers.phone, `%${search}%`))!);
    }
    const rows = await db.select().from(suppliers).where(and(...conditions)).orderBy(desc(suppliers.id));
    res.json(rows);
  } catch (error) {
    console.error('Suppliers fetch error:', error);
    res.status(500).json({ error: 'Failed to load suppliers.' });
  }
});

router.post('/suppliers', requireFeature('supplier_management'), async (req: AuthRequest, res: Response) => {
  const parsed = partySchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: 'Invalid supplier data.' });
  try {
    const userId = req.authContext!.profile.id;
    const [created] = await db
      .insert(suppliers)
      .values({
        userId,
        name: parsed.data.name,
        phone: parsed.data.phone,
        email: parsed.data.email,
        address: parsed.data.address,
        notes: parsed.data.notes,
        totalPayable: String(parsed.data.initialBalance || 0),
      })
      .returning();
    res.status(201).json(created);
  } catch (error) {
    console.error('Supplier create error:', error);
    res.status(500).json({ error: 'Failed to create supplier.' });
  }
});

router.get('/suppliers/:id/transactions', requireFeature('supplier_management'), async (req: AuthRequest, res: Response) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id)) return res.status(400).json({ error: 'Invalid supplier ID.' });
  try {
    const userId = req.authContext!.profile.id;
    const rows = await db
      .select()
      .from(transactions)
      .where(and(eq(transactions.userId, userId), eq(transactions.supplierId, id)))
      .orderBy(desc(transactions.transactionDate), desc(transactions.id));
    res.json(rows);
  } catch (error) {
    console.error('Supplier history error:', error);
    res.status(500).json({ error: 'Failed to load supplier history.' });
  }
});

router.delete('/suppliers/:id', requireFeature('supplier_management'), async (req: AuthRequest, res: Response) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id)) return res.status(400).json({ error: 'Invalid supplier ID.' });
  try {
    const userId = req.authContext!.profile.id;
    const deleted = await db
      .delete(suppliers)
      .where(and(eq(suppliers.id, id), eq(suppliers.userId, userId)))
      .returning();
    if (deleted.length === 0) return res.status(404).json({ error: 'Supplier not found.' });
    res.json({ ok: true });
  } catch (error) {
    console.error('Supplier delete error:', error);
    res.status(500).json({ error: 'Failed to delete supplier.' });
  }
});

// Reports (Daily, Weekly, Monthly, Yearly)
router.get('/reports', requireFeature('reports'), async (req: AuthRequest, res: Response) => {
  try {
    const userId = req.authContext!.profile.id;
    const period = typeof req.query.period === 'string' ? req.query.period : 'monthly';
    const scope = typeof req.query.scope === 'string' ? req.query.scope : 'all';

    const conditions = [eq(transactions.userId, userId)];
    if (scope === 'personal' || scope === 'business') {
      conditions.push(eq(transactions.scope, scope));
    }

    const txRows = await db
      .select()
      .from(transactions)
      .where(and(...conditions))
      .orderBy(desc(transactions.transactionDate));

    const buckets = new Map<string, { label: string; income: number; expense: number; net: number; count: number }>();

    for (const tx of txRows) {
      const dateStr = tx.transactionDate;
      let key = dateStr;
      if (period === 'monthly') {
        key = dateStr.slice(0, 7); // YYYY-MM
      } else if (period === 'yearly') {
        key = dateStr.slice(0, 4); // YYYY
      } else if (period === 'weekly') {
        const d = new Date(dateStr + 'T00:00:00Z');
        const jan1 = new Date(Date.UTC(d.getUTCFullYear(), 0, 1));
        const week = Math.ceil(((d.getTime() - jan1.getTime()) / 86400000 + jan1.getUTCDay() + 1) / 7);
        key = `${d.getUTCFullYear()}-W${String(week).padStart(2, '0')}`;
      }

      const current = buckets.get(key) || { label: key, income: 0, expense: 0, net: 0, count: 0 };
      const amt = Number(tx.amount);
      if (tx.type === 'income' || tx.type === 'due_collection') {
        current.income += amt;
      } else if (tx.type === 'expense' || tx.type === 'supplier_payment') {
        current.expense += amt;
      }
      current.net = current.income - current.expense;
      current.count += 1;
      buckets.set(key, current);
    }

    res.json({
      period,
      scope,
      rows: Array.from(buckets.values()),
      transactions: txRows,
    });
  } catch (error) {
    console.error('Reports fetch error:', error);
    res.status(500).json({ error: 'Failed to generate report.' });
  }
});

export default router;
