import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import {
  ArrowDownLeft,
  ArrowUpRight,
  Building2,
  Download,
  FileSpreadsheet,
  FileText,
  Landmark,
  Pencil,
  Plus,
  Search,
  Trash2,
  Users,
  Wallet,
} from 'lucide-react';
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import * as XLSX from 'xlsx';
import { useAuth } from '../contexts/AuthContext';

interface SummaryData {
  totalIncome: number;
  totalExpense: number;
  netProfit: number;
  personalSummary: { income: number; expense: number; net: number };
  businessSummary: { income: number; expense: number; net: number };
  totalCashAndBank: number;
  totalReceivables: number;
  totalPayables: number;
  transactionsCount: number;
  categoryTotals: Record<string, { income: number; expense: number }>;
}

interface AccountRow {
  id: number;
  name: string;
  accountType: 'cash' | 'bank' | 'mobile_wallet';
  balance: string;
  currency: string;
}

interface PartyRow {
  id: number;
  name: string;
  phone: string;
  email: string;
  address: string;
  totalDue?: string;
  totalPayable?: string;
  notes: string;
}

interface TransactionRow {
  id: number;
  type: 'income' | 'expense' | 'receivable' | 'payable' | 'due_collection' | 'supplier_payment';
  scope: 'personal' | 'business';
  category: string;
  amount: string;
  accountId: number | null;
  customerId: number | null;
  supplierId: number | null;
  paymentMethod: string;
  description: string;
  transactionDate: string;
  referenceNo: string;
}

const formatBDT = (val: number | string) => {
  const num = Number(val) || 0;
  return `৳${num.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
};

export const AccountingModule: React.FC = () => {
  const { t } = useTranslation();
  const { apiFetch, hasFeature, hasPermission } = useAuth();

  const [tab, setTab] = useState<'dashboard' | 'transactions' | 'customers' | 'suppliers' | 'accounts' | 'reports'>('dashboard');
  const [scope, setScope] = useState<'all' | 'personal' | 'business'>('all');
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [summary, setSummary] = useState<SummaryData | null>(null);
  const [transactions, setTransactions] = useState<TransactionRow[]>([]);
  const [accounts, setAccounts] = useState<AccountRow[]>([]);
  const [customers, setCustomers] = useState<PartyRow[]>([]);
  const [suppliers, setSuppliers] = useState<PartyRow[]>([]);

  // Filters
  const [txSearch, setTxSearch] = useState('');
  const [txTypeFilter, setTxTypeFilter] = useState('all');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');

  // Reports state
  const [reportPeriod, setReportPeriod] = useState<'daily' | 'weekly' | 'monthly' | 'yearly'>('monthly');
  const [reportRows, setReportRows] = useState<{ label: string; income: number; expense: number; net: number; count: number }[]>([]);

  // Modals
  const [showTxModal, setShowTxModal] = useState(false);
  const [editingTx, setEditingTx] = useState<TransactionRow | null>(null);
  const [txForm, setTxForm] = useState({
    type: 'income' as TransactionRow['type'],
    scope: 'business' as 'personal' | 'business',
    category: 'Sales',
    amount: '',
    accountId: '',
    customerId: '',
    supplierId: '',
    paymentMethod: 'cash',
    description: '',
    transactionDate: new Date().toISOString().slice(0, 10),
    referenceNo: '',
  });

  const [showPartyModal, setShowPartyModal] = useState<'customer' | 'supplier' | null>(null);
  const [partyForm, setPartyForm] = useState({
    name: '',
    phone: '',
    email: '',
    address: '',
    initialBalance: '0',
    notes: '',
  });

  const [showAccountModal, setShowAccountModal] = useState(false);
  const [accountForm, setAccountForm] = useState({
    name: '',
    accountType: 'cash' as 'cash' | 'bank' | 'mobile_wallet',
    balance: '0',
  });

  const [historyParty, setHistoryParty] = useState<{ kind: 'customer' | 'supplier'; party: PartyRow; txs: TransactionRow[] } | null>(null);

  const canWrite = hasPermission('accounting.write');
  const canExport = hasPermission('accounting.export');

  const allowedTypes = useMemo(() => {
    const list: TransactionRow['type'][] = [];
    if (hasFeature('income_tracking')) list.push('income');
    if (hasFeature('expense_tracking')) list.push('expense');
    if (hasFeature('customer_management')) list.push('receivable', 'due_collection');
    if (hasFeature('supplier_management')) list.push('payable', 'supplier_payment');
    return list;
  }, [hasFeature]);

  const loadAll = useCallback(async () => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const qs = new URLSearchParams();
      if (scope !== 'all') qs.set('scope', scope);
      if (startDate) qs.set('startDate', startDate);
      if (endDate) qs.set('endDate', endDate);

      const txQs = new URLSearchParams(qs);
      if (txTypeFilter !== 'all') txQs.set('type', txTypeFilter);
      if (txSearch.trim()) txQs.set('search', txSearch.trim());

      const [sumRes, txRes, acctRes] = await Promise.all([
        apiFetch<SummaryData>(`/api/accounting/summary?${qs.toString()}`),
        apiFetch<TransactionRow[]>(`/api/accounting/transactions?${txQs.toString()}`),
        apiFetch<AccountRow[]>('/api/accounting/accounts'),
      ]);
      setSummary(sumRes);
      setTransactions(txRes);
      setAccounts(acctRes);

      if (hasFeature('customer_management')) {
        const custRes = await apiFetch<PartyRow[]>('/api/accounting/customers');
        setCustomers(custRes);
      }
      if (hasFeature('supplier_management')) {
        const suppRes = await apiFetch<PartyRow[]>('/api/accounting/suppliers');
        setSuppliers(suppRes);
      }
      if (hasFeature('reports')) {
        const repRes = await apiFetch<{ rows: typeof reportRows }>(`/api/accounting/reports?period=${reportPeriod}&scope=${scope}`);
        setReportRows(repRes.rows);
      }
    } catch (err: any) {
      setErrorMsg(err?.message || 'Failed to load accounting data.');
    } finally {
      setLoading(false);
    }
  }, [apiFetch, scope, startDate, endDate, txTypeFilter, txSearch, hasFeature, reportPeriod]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const openNewTx = (preset?: Partial<typeof txForm>) => {
    const defaultType = preset?.type || allowedTypes[0] || 'income';
    setEditingTx(null);
    setTxForm({
      type: defaultType,
      scope: scope === 'personal' ? 'personal' : 'business',
      category: defaultType === 'income' ? 'Sales' : defaultType === 'expense' ? 'Operations' : 'Ledger',
      amount: '',
      accountId: accounts[0] ? String(accounts[0].id) : '',
      customerId: '',
      supplierId: '',
      paymentMethod: 'cash',
      description: '',
      transactionDate: new Date().toISOString().slice(0, 10),
      referenceNo: '',
      ...preset,
    });
    setShowTxModal(true);
  };

  const openEditTx = (tx: TransactionRow) => {
    setEditingTx(tx);
    setTxForm({
      type: tx.type,
      scope: tx.scope,
      category: tx.category,
      amount: String(tx.amount),
      accountId: tx.accountId ? String(tx.accountId) : '',
      customerId: tx.customerId ? String(tx.customerId) : '',
      supplierId: tx.supplierId ? String(tx.supplierId) : '',
      paymentMethod: tx.paymentMethod,
      description: tx.description,
      transactionDate: tx.transactionDate,
      referenceNo: tx.referenceNo,
    });
    setShowTxModal(true);
  };

  const submitTx = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    try {
      const payload = {
        ...txForm,
        amount: Number(txForm.amount),
        accountId: txForm.accountId ? Number(txForm.accountId) : null,
        customerId: txForm.customerId ? Number(txForm.customerId) : null,
        supplierId: txForm.supplierId ? Number(txForm.supplierId) : null,
      };
      if (editingTx) {
        await apiFetch(`/api/accounting/transactions/${editingTx.id}`, {
          method: 'PATCH',
          body: JSON.stringify(payload),
        });
      } else {
        await apiFetch('/api/accounting/transactions', {
          method: 'POST',
          body: JSON.stringify(payload),
        });
      }
      setShowTxModal(false);
      await loadAll();
    } catch (err: any) {
      setErrorMsg(err?.message || 'Could not save transaction.');
    }
  };

  const deleteTx = async (id: number) => {
    try {
      await apiFetch(`/api/accounting/transactions/${id}`, { method: 'DELETE' });
      await loadAll();
    } catch (err: any) {
      setErrorMsg(err?.message || 'Could not delete transaction.');
    }
  };

  const submitParty = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!showPartyModal) return;
    try {
      const endpoint = showPartyModal === 'customer' ? '/api/accounting/customers' : '/api/accounting/suppliers';
      await apiFetch(endpoint, {
        method: 'POST',
        body: JSON.stringify({
          name: partyForm.name,
          phone: partyForm.phone,
          email: partyForm.email,
          address: partyForm.address,
          notes: partyForm.notes,
          initialBalance: Number(partyForm.initialBalance || 0),
        }),
      });
      setShowPartyModal(null);
      setPartyForm({ name: '', phone: '', email: '', address: '', initialBalance: '0', notes: '' });
      await loadAll();
    } catch (err: any) {
      setErrorMsg(err?.message || 'Could not save record.');
    }
  };

  const submitAccount = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiFetch('/api/accounting/accounts', {
        method: 'POST',
        body: JSON.stringify({
          name: accountForm.name,
          accountType: accountForm.accountType,
          balance: Number(accountForm.balance || 0),
        }),
      });
      setShowAccountModal(false);
      setAccountForm({ name: '', accountType: 'cash', balance: '0' });
      await loadAll();
    } catch (err: any) {
      setErrorMsg(err?.message || 'Could not save account.');
    }
  };

  const viewPartyHistory = async (kind: 'customer' | 'supplier', party: PartyRow) => {
    try {
      const txs = await apiFetch<TransactionRow[]>(
        `/api/accounting/${kind === 'customer' ? 'customers' : 'suppliers'}/${party.id}/transactions`
      );
      setHistoryParty({ kind, party, txs });
    } catch (err: any) {
      setErrorMsg(err?.message || 'Failed to load history.');
    }
  };

  const exportPDF = () => {
    const doc = new jsPDF();
    doc.setFontSize(16);
    doc.text('Hisab Bondhu - Financial Report', 14, 18);
    doc.setFontSize(10);
    doc.text(`Scope: ${scope.toUpperCase()} | Period: ${reportPeriod.toUpperCase()} | Generated: ${new Date().toISOString().slice(0, 10)}`, 14, 26);

    autoTable(doc, {
      startY: 32,
      head: [['Period', 'Income (BDT)', 'Expense (BDT)', 'Net Profit/Loss (BDT)', 'Entries']],
      body: reportRows.map((r) => [
        r.label,
        r.income.toFixed(2),
        r.expense.toFixed(2),
        r.net.toFixed(2),
        String(r.count),
      ]),
    });

    const finalY = (doc as any).lastAutoTable?.finalY || 80;
    autoTable(doc, {
      startY: finalY + 10,
      head: [['Date', 'Type', 'Scope', 'Category', 'Amount (BDT)', 'Note']],
      body: transactions.slice(0, 100).map((tx) => [
        tx.transactionDate,
        tx.type,
        tx.scope,
        tx.category,
        Number(tx.amount).toFixed(2),
        tx.description || '-',
      ]),
    });

    doc.save(`hisab-bondhu-report-${reportPeriod}.pdf`);
  };

  const exportExcel = () => {
    const wb = XLSX.utils.book_new();
    const summarySheet = XLSX.utils.json_to_sheet(
      reportRows.map((r) => ({
        Period: r.label,
        Income_BDT: r.income,
        Expense_BDT: r.expense,
        Net_Profit_BDT: r.net,
        Entries: r.count,
      }))
    );
    const txSheet = XLSX.utils.json_to_sheet(
      transactions.map((tx) => ({
        Date: tx.transactionDate,
        Type: tx.type,
        Scope: tx.scope,
        Category: tx.category,
        Amount_BDT: Number(tx.amount),
        Payment_Method: tx.paymentMethod,
        Reference: tx.referenceNo,
        Description: tx.description,
      }))
    );
    XLSX.utils.book_append_sheet(wb, summarySheet, 'Period Summary');
    XLSX.utils.book_append_sheet(wb, txSheet, 'Transactions');
    XLSX.writeFile(wb, `hisab-bondhu-ledger-${reportPeriod}.xlsx`);
  };

  const visibleTabs = [
    { id: 'dashboard', label: t('accounting.tabs.dashboard'), show: true },
    { id: 'transactions', label: t('accounting.tabs.transactions'), show: true },
    { id: 'customers', label: t('accounting.tabs.customers'), show: hasFeature('customer_management') },
    { id: 'suppliers', label: t('accounting.tabs.suppliers'), show: hasFeature('supplier_management') },
    { id: 'accounts', label: t('accounting.tabs.accounts'), show: true },
    { id: 'reports', label: t('accounting.tabs.reports'), show: hasFeature('reports') },
  ].filter((x) => x.show);

  return (
    <div className="space-y-6">
      {/* Header & Scope Bar */}
      <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4 border-b border-slate-200 dark:border-slate-800 pb-5">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white">{t('accounting.title')}</h1>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">{t('accounting.privacyNote')}</p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          {/* Scope Segmented Control */}
          <div className="inline-flex items-center rounded-lg bg-slate-100 dark:bg-slate-800/80 p-1">
            {(['all', 'business', 'personal'] as const).map((s) => (
              <button
                key={s}
                onClick={() => setScope(s)}
                className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  scope === s
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                {s === 'all' ? t('accounting.both') : s === 'business' ? t('accounting.business') : t('accounting.personal')}
              </button>
            ))}
          </div>

          {canWrite && allowedTypes.length > 0 && (
            <button
              onClick={() => openNewTx()}
              className="inline-flex items-center gap-2 rounded-lg bg-emerald-700 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-800 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>{t('accounting.addTransaction')}</span>
            </button>
          )}
        </div>
      </div>

      {/* Sub-navigation tabs */}
      <div className="flex items-center gap-1 overflow-x-auto pb-1 border-b border-slate-200 dark:border-slate-800">
        {visibleTabs.map((item) => (
          <button
            key={item.id}
            onClick={() => setTab(item.id as any)}
            className={`px-3.5 py-2 text-sm font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              tab === item.id
                ? 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-300'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800/50'
            }`}
          >
            {item.label}
          </button>
        ))}
      </div>

      {errorMsg && (
        <div className="rounded-xl border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/40 px-4 py-3 text-sm text-red-700 dark:text-red-300">
          {errorMsg}
        </div>
      )}

      {/* TAB: DASHBOARD */}
      {tab === 'dashboard' && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-4">
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
              <div className="flex items-center justify-between text-xs font-medium text-slate-500 dark:text-slate-400">
                <span>{t('accounting.totalIncome')}</span>
                <ArrowDownLeft className="w-4 h-4 text-emerald-600" />
              </div>
              <p className="mt-2 text-2xl font-bold font-mono tabular-nums text-emerald-700 dark:text-emerald-400">
                {loading ? '...' : formatBDT(summary?.totalIncome || 0)}
              </p>
            </div>

            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
              <div className="flex items-center justify-between text-xs font-medium text-slate-500 dark:text-slate-400">
                <span>{t('accounting.totalExpense')}</span>
                <ArrowUpRight className="w-4 h-4 text-rose-600" />
              </div>
              <p className="mt-2 text-2xl font-bold font-mono tabular-nums text-rose-600 dark:text-rose-400">
                {loading ? '...' : formatBDT(summary?.totalExpense || 0)}
              </p>
            </div>

            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
              <div className="flex items-center justify-between text-xs font-medium text-slate-500 dark:text-slate-400">
                <span>{t('accounting.netProfit')}</span>
                <Landmark className="w-4 h-4 text-slate-500" />
              </div>
              <p
                className={`mt-2 text-2xl font-bold font-mono tabular-nums ${
                  (summary?.netProfit || 0) >= 0
                    ? 'text-slate-900 dark:text-white'
                    : 'text-rose-600 dark:text-rose-400'
                }`}
              >
                {loading ? '...' : formatBDT(summary?.netProfit || 0)}
              </p>
            </div>

            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
              <div className="flex items-center justify-between text-xs font-medium text-slate-500 dark:text-slate-400">
                <span>{t('accounting.cashAndBank')}</span>
                <Wallet className="w-4 h-4 text-emerald-700" />
              </div>
              <p className="mt-2 text-2xl font-bold font-mono tabular-nums text-slate-900 dark:text-white">
                {loading ? '...' : formatBDT(summary?.totalCashAndBank || 0)}
              </p>
            </div>

            {hasFeature('customer_management') && (
              <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
                <div className="flex items-center justify-between text-xs font-medium text-slate-500 dark:text-slate-400">
                  <span>{t('accounting.receivables')}</span>
                  <Users className="w-4 h-4 text-amber-600" />
                </div>
                <p className="mt-2 text-2xl font-bold font-mono tabular-nums text-amber-700 dark:text-amber-400">
                  {loading ? '...' : formatBDT(summary?.totalReceivables || 0)}
                </p>
              </div>
            )}

            {hasFeature('supplier_management') && (
              <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
                <div className="flex items-center justify-between text-xs font-medium text-slate-500 dark:text-slate-400">
                  <span>{t('accounting.payables')}</span>
                  <Building2 className="w-4 h-4 text-slate-500" />
                </div>
                <p className="mt-2 text-2xl font-bold font-mono tabular-nums text-slate-900 dark:text-white">
                  {loading ? '...' : formatBDT(summary?.totalPayables || 0)}
                </p>
              </div>
            )}
          </div>

          {/* Personal vs Business Split */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
              <h3 className="text-sm font-semibold text-slate-900 dark:text-white">{t('accounting.business')}</h3>
              <div className="mt-4 grid grid-cols-3 gap-4 text-sm">
                <div>
                  <span className="text-xs text-slate-500 dark:text-slate-400">{t('accounting.totalIncome')}</span>
                  <p className="mt-1 font-mono font-semibold tabular-nums text-emerald-700 dark:text-emerald-400">
                    {formatBDT(summary?.businessSummary.income || 0)}
                  </p>
                </div>
                <div>
                  <span className="text-xs text-slate-500 dark:text-slate-400">{t('accounting.totalExpense')}</span>
                  <p className="mt-1 font-mono font-semibold tabular-nums text-rose-600 dark:text-rose-400">
                    {formatBDT(summary?.businessSummary.expense || 0)}
                  </p>
                </div>
                <div>
                  <span className="text-xs text-slate-500 dark:text-slate-400">{t('accounting.netProfit')}</span>
                  <p className="mt-1 font-mono font-semibold tabular-nums text-slate-900 dark:text-white">
                    {formatBDT(summary?.businessSummary.net || 0)}
                  </p>
                </div>
              </div>
            </div>

            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
              <h3 className="text-sm font-semibold text-slate-900 dark:text-white">{t('accounting.personal')}</h3>
              <div className="mt-4 grid grid-cols-3 gap-4 text-sm">
                <div>
                  <span className="text-xs text-slate-500 dark:text-slate-400">{t('accounting.totalIncome')}</span>
                  <p className="mt-1 font-mono font-semibold tabular-nums text-emerald-700 dark:text-emerald-400">
                    {formatBDT(summary?.personalSummary.income || 0)}
                  </p>
                </div>
                <div>
                  <span className="text-xs text-slate-500 dark:text-slate-400">{t('accounting.totalExpense')}</span>
                  <p className="mt-1 font-mono font-semibold tabular-nums text-rose-600 dark:text-rose-400">
                    {formatBDT(summary?.personalSummary.expense || 0)}
                  </p>
                </div>
                <div>
                  <span className="text-xs text-slate-500 dark:text-slate-400">{t('accounting.netProfit')}</span>
                  <p className="mt-1 font-mono font-semibold tabular-nums text-slate-900 dark:text-white">
                    {formatBDT(summary?.personalSummary.net || 0)}
                  </p>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* TAB: TRANSACTIONS */}
      {tab === 'transactions' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center gap-3">
            <div className="relative flex-1 min-w-[220px]">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                value={txSearch}
                onChange={(e) => setTxSearch(e.target.value)}
                placeholder={t('app.search')}
                className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 pl-9 pr-3 py-2 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-emerald-600"
              />
            </div>

            <select
              value={txTypeFilter}
              onChange={(e) => setTxTypeFilter(e.target.value)}
              className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-sm text-slate-900 dark:text-white"
            >
              <option value="all">{t('app.all')}</option>
              <option value="income">{t('accounting.txTypes.income')}</option>
              <option value="expense">{t('accounting.txTypes.expense')}</option>
              <option value="receivable">{t('accounting.txTypes.receivable')}</option>
              <option value="due_collection">{t('accounting.txTypes.due_collection')}</option>
              <option value="payable">{t('accounting.txTypes.payable')}</option>
              <option value="supplier_payment">{t('accounting.txTypes.supplier_payment')}</option>
            </select>

            <input
              type="date"
              value={startDate}
              onChange={(e) => setStartDate(e.target.value)}
              className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-sm text-slate-900 dark:text-white"
            />
            <input
              type="date"
              value={endDate}
              onChange={(e) => setEndDate(e.target.value)}
              className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-sm text-slate-900 dark:text-white"
            />
          </div>

          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-x-auto">
            {transactions.length === 0 ? (
              <div className="p-10 text-center">
                <p className="text-sm text-slate-500 dark:text-slate-400">{t('accounting.noTransactions')}</p>
                {canWrite && allowedTypes.length > 0 && (
                  <button
                    onClick={() => openNewTx()}
                    className="mt-4 inline-flex items-center gap-2 rounded-lg bg-emerald-700 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-800 cursor-pointer"
                  >
                    <Plus className="w-4 h-4" />
                    <span>{t('accounting.addFirstTx')}</span>
                  </button>
                )}
              </div>
            ) : (
              <table className="w-full text-left text-sm">
                <thead className="border-b border-slate-200 dark:border-slate-800 text-xs text-slate-500 dark:text-slate-400">
                  <tr>
                    <th className="px-4 py-3 font-medium">{t('accounting.date')}</th>
                    <th className="px-4 py-3 font-medium">{t('accounting.type')}</th>
                    <th className="px-4 py-3 font-medium">{t('accounting.scope')}</th>
                    <th className="px-4 py-3 font-medium">{t('accounting.category')}</th>
                    <th className="px-4 py-3 font-medium">{t('accounting.description')}</th>
                    <th className="px-4 py-3 font-medium text-right">{t('accounting.amount')}</th>
                    {canWrite && <th className="px-4 py-3 font-medium text-right">{t('app.actions')}</th>}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                  {transactions.map((tx) => {
                    const isPositive = tx.type === 'income' || tx.type === 'due_collection';
                    return (
                      <tr key={tx.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                        <td className="px-4 py-3 font-mono text-xs tabular-nums text-slate-600 dark:text-slate-300 whitespace-nowrap">
                          {tx.transactionDate}
                        </td>
                        <td className="px-4 py-3 text-xs font-medium text-slate-800 dark:text-slate-200 whitespace-nowrap">
                          {t(`accounting.txTypes.${tx.type}`)}
                        </td>
                        <td className="px-4 py-3 text-xs text-slate-500 dark:text-slate-400">
                          {tx.scope === 'business' ? t('accounting.business') : t('accounting.personal')}
                        </td>
                        <td className="px-4 py-3 text-slate-800 dark:text-slate-200">{tx.category}</td>
                        <td className="px-4 py-3 text-slate-500 dark:text-slate-400 max-w-xs truncate">
                          {tx.description || '-'}
                        </td>
                        <td
                          className={`px-4 py-3 text-right font-mono font-semibold tabular-nums whitespace-nowrap ${
                            isPositive ? 'text-emerald-700 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'
                          }`}
                        >
                          {isPositive ? '+' : '-'}
                          {formatBDT(tx.amount)}
                        </td>
                        {canWrite && (
                          <td className="px-4 py-3 text-right whitespace-nowrap">
                            <button
                              onClick={() => openEditTx(tx)}
                              className="p-1.5 text-slate-500 hover:text-slate-900 dark:hover:text-white cursor-pointer"
                              aria-label={t('app.edit')}
                            >
                              <Pencil className="w-3.5 h-3.5" />
                            </button>
                            <button
                              onClick={() => deleteTx(tx.id)}
                              className="p-1.5 text-slate-500 hover:text-rose-600 cursor-pointer ml-1"
                              aria-label={t('app.delete')}
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </td>
                        )}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            )}
          </div>
        </div>
      )}

      {/* TAB: CUSTOMERS & DUES */}
      {tab === 'customers' && hasFeature('customer_management') && (
        <div className="space-y-4">
          <div className="flex justify-end">
            <button
              onClick={() => setShowPartyModal('customer')}
              className="inline-flex items-center gap-2 rounded-lg bg-emerald-700 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-800 cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>{t('accounting.addCustomer')}</span>
            </button>
          </div>

          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-slate-200 dark:border-slate-800 text-xs text-slate-500 dark:text-slate-400">
                <tr>
                  <th className="px-4 py-3 font-medium">{t('accounting.customerName')}</th>
                  <th className="px-4 py-3 font-medium">{t('accounting.phone')}</th>
                  <th className="px-4 py-3 font-medium">{t('accounting.address')}</th>
                  <th className="px-4 py-3 font-medium text-right">{t('accounting.totalDue')}</th>
                  <th className="px-4 py-3 font-medium text-right">{t('app.actions')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                {customers.map((c) => (
                  <tr key={c.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                    <td className="px-4 py-3 font-medium text-slate-900 dark:text-white">{c.name}</td>
                    <td className="px-4 py-3 font-mono text-xs text-slate-600 dark:text-slate-300">{c.phone || '-'}</td>
                    <td className="px-4 py-3 text-slate-500 dark:text-slate-400">{c.address || '-'}</td>
                    <td className="px-4 py-3 text-right font-mono font-semibold tabular-nums text-amber-700 dark:text-amber-400">
                      {formatBDT(c.totalDue || 0)}
                    </td>
                    <td className="px-4 py-3 text-right whitespace-nowrap space-x-2">
                      <button
                        onClick={() => openNewTx({ type: 'due_collection', customerId: String(c.id), category: 'Due Collection' })}
                        className="text-xs font-semibold text-emerald-700 dark:text-emerald-400 hover:underline cursor-pointer"
                      >
                        {t('accounting.txTypes.due_collection')}
                      </button>
                      <button
                        onClick={() => viewPartyHistory('customer', c)}
                        className="text-xs font-medium text-slate-600 dark:text-slate-300 hover:underline cursor-pointer"
                      >
                        {t('accounting.viewHistory')}
                      </button>
                    </td>
                  </tr>
                ))}
                {customers.length === 0 && (
                  <tr>
                    <td colSpan={5} className="px-4 py-8 text-center text-sm text-slate-500 dark:text-slate-400">
                      {t('accounting.noTransactions')}
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB: SUPPLIERS & PAYABLES */}
      {tab === 'suppliers' && hasFeature('supplier_management') && (
        <div className="space-y-4">
          <div className="flex justify-end">
            <button
              onClick={() => setShowPartyModal('supplier')}
              className="inline-flex items-center gap-2 rounded-lg bg-emerald-700 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-800 cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>{t('accounting.addSupplier')}</span>
            </button>
          </div>

          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-slate-200 dark:border-slate-800 text-xs text-slate-500 dark:text-slate-400">
                <tr>
                  <th className="px-4 py-3 font-medium">{t('accounting.supplierName')}</th>
                  <th className="px-4 py-3 font-medium">{t('accounting.phone')}</th>
                  <th className="px-4 py-3 font-medium">{t('accounting.address')}</th>
                  <th className="px-4 py-3 font-medium text-right">{t('accounting.totalPayable')}</th>
                  <th className="px-4 py-3 font-medium text-right">{t('app.actions')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                {suppliers.map((s) => (
                  <tr key={s.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                    <td className="px-4 py-3 font-medium text-slate-900 dark:text-white">{s.name}</td>
                    <td className="px-4 py-3 font-mono text-xs text-slate-600 dark:text-slate-300">{s.phone || '-'}</td>
                    <td className="px-4 py-3 text-slate-500 dark:text-slate-400">{s.address || '-'}</td>
                    <td className="px-4 py-3 text-right font-mono font-semibold tabular-nums text-rose-600 dark:text-rose-400">
                      {formatBDT(s.totalPayable || 0)}
                    </td>
                    <td className="px-4 py-3 text-right whitespace-nowrap space-x-2">
                      <button
                        onClick={() => openNewTx({ type: 'supplier_payment', supplierId: String(s.id), category: 'Supplier Payment' })}
                        className="text-xs font-semibold text-emerald-700 dark:text-emerald-400 hover:underline cursor-pointer"
                      >
                        {t('accounting.txTypes.supplier_payment')}
                      </button>
                      <button
                        onClick={() => viewPartyHistory('supplier', s)}
                        className="text-xs font-medium text-slate-600 dark:text-slate-300 hover:underline cursor-pointer"
                      >
                        {t('accounting.viewHistory')}
                      </button>
                    </td>
                  </tr>
                ))}
                {suppliers.length === 0 && (
                  <tr>
                    <td colSpan={5} className="px-4 py-8 text-center text-sm text-slate-500 dark:text-slate-400">
                      {t('accounting.noTransactions')}
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB: CASH & BANK ACCOUNTS */}
      {tab === 'accounts' && (
        <div className="space-y-4">
          <div className="flex justify-end">
            <button
              onClick={() => setShowAccountModal(true)}
              className="inline-flex items-center gap-2 rounded-lg bg-emerald-700 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-800 cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>{t('accounting.addAccount')}</span>
            </button>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {accounts.map((a) => (
              <div key={a.id} className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
                <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
                  <span>{a.accountType === 'cash' ? t('accounting.cash') : a.accountType === 'bank' ? t('accounting.bank') : t('accounting.mobileWallet')}</span>
                  <Wallet className="w-4 h-4 text-emerald-700" />
                </div>
                <h4 className="mt-1 text-base font-semibold text-slate-900 dark:text-white">{a.name}</h4>
                <p className="mt-3 text-xl font-bold font-mono tabular-nums text-slate-900 dark:text-white">
                  {formatBDT(a.balance)}
                </p>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* TAB: REPORTS & EXPORT */}
      {tab === 'reports' && hasFeature('reports') && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="inline-flex items-center rounded-lg bg-slate-100 dark:bg-slate-800 p-1">
              {(['daily', 'weekly', 'monthly', 'yearly'] as const).map((p) => (
                <button
                  key={p}
                  onClick={() => setReportPeriod(p)}
                  className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    reportPeriod === p
                      ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm'
                      : 'text-slate-600 dark:text-slate-400'
                  }`}
                >
                  {t(`accounting.${p}`)}
                </button>
              ))}
            </div>

            {canExport && (
              <div className="flex items-center gap-2">
                <button
                  onClick={exportPDF}
                  className="inline-flex items-center gap-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3.5 py-2 text-xs font-semibold text-slate-800 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
                >
                  <FileText className="w-4 h-4 text-rose-600" />
                  <span>{t('accounting.exportPdf')}</span>
                </button>
                <button
                  onClick={exportExcel}
                  className="inline-flex items-center gap-2 rounded-lg bg-emerald-700 px-3.5 py-2 text-xs font-semibold text-white hover:bg-emerald-800 cursor-pointer"
                >
                  <FileSpreadsheet className="w-4 h-4" />
                  <span>{t('accounting.exportExcel')}</span>
                </button>
              </div>
            )}
          </div>

          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-slate-200 dark:border-slate-800 text-xs text-slate-500 dark:text-slate-400">
                <tr>
                  <th className="px-4 py-3 font-medium">{t('accounting.periodLabel')}</th>
                  <th className="px-4 py-3 font-medium text-right">{t('accounting.totalIncome')}</th>
                  <th className="px-4 py-3 font-medium text-right">{t('accounting.totalExpense')}</th>
                  <th className="px-4 py-3 font-medium text-right">{t('accounting.netProfit')}</th>
                  <th className="px-4 py-3 font-medium text-right">{t('accounting.entriesCount')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                {reportRows.map((r) => (
                  <tr key={r.label}>
                    <td className="px-4 py-3 font-mono text-xs font-medium text-slate-900 dark:text-white">{r.label}</td>
                    <td className="px-4 py-3 text-right font-mono tabular-nums text-emerald-700 dark:text-emerald-400">
                      {formatBDT(r.income)}
                    </td>
                    <td className="px-4 py-3 text-right font-mono tabular-nums text-rose-600 dark:text-rose-400">
                      {formatBDT(r.expense)}
                    </td>
                    <td className="px-4 py-3 text-right font-mono font-semibold tabular-nums text-slate-900 dark:text-white">
                      {formatBDT(r.net)}
                    </td>
                    <td className="px-4 py-3 text-right font-mono tabular-nums text-slate-500">{r.count}</td>
                  </tr>
                ))}
                {reportRows.length === 0 && (
                  <tr>
                    <td colSpan={5} className="px-4 py-8 text-center text-sm text-slate-500 dark:text-slate-400">
                      {t('accounting.noTransactions')}
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* MODAL: ADD / EDIT TRANSACTION */}
      {showTxModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-sm">
          <form
            onSubmit={submitTx}
            className="w-full max-w-lg rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 shadow-xl space-y-4 max-h-[90vh] overflow-y-auto"
          >
            <h3 className="text-lg font-bold text-slate-900 dark:text-white">
              {editingTx ? t('accounting.editTransaction') : t('accounting.addTransaction')}
            </h3>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">{t('accounting.type')}</label>
                <select
                  value={txForm.type}
                  onChange={(e) => setTxForm({ ...txForm, type: e.target.value as any })}
                  className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-white"
                >
                  {allowedTypes.map((tp) => (
                    <option key={tp} value={tp}>
                      {t(`accounting.txTypes.${tp}`)}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">{t('accounting.scope')}</label>
                <select
                  value={txForm.scope}
                  onChange={(e) => setTxForm({ ...txForm, scope: e.target.value as any })}
                  className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-white"
                >
                  <option value="business">{t('accounting.business')}</option>
                  <option value="personal">{t('accounting.personal')}</option>
                </select>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">{t('accounting.category')}</label>
                <input
                  required
                  value={txForm.category}
                  onChange={(e) => setTxForm({ ...txForm, category: e.target.value })}
                  className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-white"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">{t('accounting.amount')}</label>
                <input
                  required
                  type="number"
                  step="0.01"
                  min="0.01"
                  value={txForm.amount}
                  onChange={(e) => setTxForm({ ...txForm, amount: e.target.value })}
                  className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm font-mono text-slate-900 dark:text-white"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">{t('accounting.account')}</label>
                <select
                  value={txForm.accountId}
                  onChange={(e) => setTxForm({ ...txForm, accountId: e.target.value })}
                  className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-white"
                >
                  <option value="">--</option>
                  {accounts.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">{t('accounting.date')}</label>
                <input
                  required
                  type="date"
                  value={txForm.transactionDate}
                  onChange={(e) => setTxForm({ ...txForm, transactionDate: e.target.value })}
                  className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-white"
                />
              </div>
            </div>

            {(txForm.type === 'receivable' || txForm.type === 'due_collection') && (
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">{t('accounting.customer')}</label>
                <select
                  required
                  value={txForm.customerId}
                  onChange={(e) => setTxForm({ ...txForm, customerId: e.target.value })}
                  className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-white"
                >
                  <option value="">-- Select --</option>
                  {customers.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name} ({formatBDT(c.totalDue || 0)})
                    </option>
                  ))}
                </select>
              </div>
            )}

            {(txForm.type === 'payable' || txForm.type === 'supplier_payment') && (
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">{t('accounting.supplier')}</label>
                <select
                  required
                  value={txForm.supplierId}
                  onChange={(e) => setTxForm({ ...txForm, supplierId: e.target.value })}
                  className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-white"
                >
                  <option value="">-- Select --</option>
                  {suppliers.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name} ({formatBDT(s.totalPayable || 0)})
                    </option>
                  ))}
                </select>
              </div>
            )}

            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">{t('accounting.description')}</label>
              <textarea
                rows={2}
                value={txForm.description}
                onChange={(e) => setTxForm({ ...txForm, description: e.target.value })}
                className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-white"
              />
            </div>

            <div className="flex items-center justify-end gap-3 pt-2">
              <button
                type="button"
                onClick={() => setShowTxModal(false)}
                className="rounded-lg border border-slate-200 dark:border-slate-700 px-4 py-2 text-xs font-semibold text-slate-700 dark:text-slate-300 cursor-pointer"
              >
                {t('app.cancel')}
              </button>
              <button
                type="submit"
                className="rounded-lg bg-emerald-700 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-800 cursor-pointer"
              >
                {t('app.save')}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* MODAL: ADD CUSTOMER OR SUPPLIER */}
      {showPartyModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-sm">
          <form
            onSubmit={submitParty}
            className="w-full max-w-md rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 shadow-xl space-y-4"
          >
            <h3 className="text-lg font-bold text-slate-900 dark:text-white">
              {showPartyModal === 'customer' ? t('accounting.addCustomer') : t('accounting.addSupplier')}
            </h3>
            <input
              required
              placeholder={showPartyModal === 'customer' ? t('accounting.customerName') : t('accounting.supplierName')}
              value={partyForm.name}
              onChange={(e) => setPartyForm({ ...partyForm, name: e.target.value })}
              className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-white"
            />
            <input
              placeholder={t('accounting.phone')}
              value={partyForm.phone}
              onChange={(e) => setPartyForm({ ...partyForm, phone: e.target.value })}
              className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-white"
            />
            <input
              placeholder={t('accounting.address')}
              value={partyForm.address}
              onChange={(e) => setPartyForm({ ...partyForm, address: e.target.value })}
              className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-white"
            />
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                {showPartyModal === 'customer' ? t('accounting.initialDue') : t('accounting.initialPayable')}
              </label>
              <input
                type="number"
                step="0.01"
                min="0"
                value={partyForm.initialBalance}
                onChange={(e) => setPartyForm({ ...partyForm, initialBalance: e.target.value })}
                className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm font-mono text-slate-900 dark:text-white"
              />
            </div>
            <div className="flex justify-end gap-3 pt-2">
              <button
                type="button"
                onClick={() => setShowPartyModal(null)}
                className="rounded-lg border border-slate-200 dark:border-slate-700 px-4 py-2 text-xs font-semibold text-slate-700 dark:text-slate-300 cursor-pointer"
              >
                {t('app.cancel')}
              </button>
              <button
                type="submit"
                className="rounded-lg bg-emerald-700 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-800 cursor-pointer"
              >
                {t('app.save')}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* MODAL: ADD ACCOUNT */}
      {showAccountModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-sm">
          <form
            onSubmit={submitAccount}
            className="w-full max-w-md rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 shadow-xl space-y-4"
          >
            <h3 className="text-lg font-bold text-slate-900 dark:text-white">{t('accounting.addAccount')}</h3>
            <input
              required
              placeholder={t('accounting.accountName')}
              value={accountForm.name}
              onChange={(e) => setAccountForm({ ...accountForm, name: e.target.value })}
              className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-white"
            />
            <select
              value={accountForm.accountType}
              onChange={(e) => setAccountForm({ ...accountForm, accountType: e.target.value as any })}
              className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-white"
            >
              <option value="cash">{t('accounting.cash')}</option>
              <option value="bank">{t('accounting.bank')}</option>
              <option value="mobile_wallet">{t('accounting.mobileWallet')}</option>
            </select>
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                {t('accounting.openingBalance')}
              </label>
              <input
                type="number"
                step="0.01"
                value={accountForm.balance}
                onChange={(e) => setAccountForm({ ...accountForm, balance: e.target.value })}
                className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm font-mono text-slate-900 dark:text-white"
              />
            </div>
            <div className="flex justify-end gap-3 pt-2">
              <button
                type="button"
                onClick={() => setShowAccountModal(false)}
                className="rounded-lg border border-slate-200 dark:border-slate-700 px-4 py-2 text-xs font-semibold text-slate-700 dark:text-slate-300 cursor-pointer"
              >
                {t('app.cancel')}
              </button>
              <button
                type="submit"
                className="rounded-lg bg-emerald-700 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-800 cursor-pointer"
              >
                {t('app.save')}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* MODAL: PARTY LEDGER HISTORY */}
      {historyParty && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-sm">
          <div className="w-full max-w-lg rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 shadow-xl space-y-4 max-h-[85vh] overflow-y-auto">
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-bold text-slate-900 dark:text-white">{historyParty.party.name}</h3>
              <button onClick={() => setHistoryParty(null)} className="text-xs font-semibold text-slate-500 cursor-pointer">
                {t('app.close')}
              </button>
            </div>
            {historyParty.txs.length === 0 ? (
              <p className="text-sm text-slate-500">{t('accounting.noTransactions')}</p>
            ) : (
              <div className="divide-y divide-slate-100 dark:divide-slate-800">
                {historyParty.txs.map((tx) => (
                  <div key={tx.id} className="py-3 flex items-center justify-between text-sm">
                    <div>
                      <p className="font-medium text-slate-900 dark:text-white">{t(`accounting.txTypes.${tx.type}`)}</p>
                      <p className="text-xs text-slate-500">
                        {tx.transactionDate} {tx.description ? `· ${tx.description}` : ''}
                      </p>
                    </div>
                    <span className="font-mono font-semibold tabular-nums text-slate-900 dark:text-white">
                      {formatBDT(tx.amount)}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
