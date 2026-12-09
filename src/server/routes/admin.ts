import { desc, eq, ilike, or, sql } from 'drizzle-orm';
import { Router, Response } from 'express';
import { z } from 'zod';
import { db } from '../../db/index.ts';
import {
  auditLogs,
  featureDefinitions,
  globalFeatureSettings,
  moderationReports,
  notifications,
  permissions,
  platformSettings,
  posts,
  profiles,
  rolePermissions,
  roles,
  userFeatureSettings,
  userPermissions,
} from '../../db/schema.ts';
import { buildAuthContext, getEffectiveUserFeatures } from '../../db/users.ts';
import { AuthRequest, requireAdmin, requireAuth } from '../../middleware/auth.ts';

const router = Router();

// Strictly require authentication + admin.access (or owner)
router.use(requireAuth, requireAdmin());

async function writeAuditLog(params: {
  actorId: number;
  actorEmail: string;
  action: string;
  targetType: string;
  targetId: string;
  featureKey?: string;
  previousValue?: unknown;
  newValue?: unknown;
  metadata?: unknown;
}) {
  await db.insert(auditLogs).values({
    actorId: params.actorId,
    actorEmail: params.actorEmail,
    action: params.action,
    targetType: params.targetType,
    targetId: params.targetId,
    featureKey: params.featureKey || '',
    previousValue: params.previousValue ?? null,
    newValue: params.newValue ?? null,
    metadata: params.metadata ?? null,
  });
}

// Platform Overview Statistics (Zero private accounting figures exposed!)
router.get('/overview', async (_req: AuthRequest, res: Response) => {
  try {
    const [{ totalUsers }] = await db.select({ totalUsers: sql<number>`count(*)::int` }).from(profiles);
    const [{ activeUsers }] = await db
      .select({ activeUsers: sql<number>`count(*)::int` })
      .from(profiles)
      .where(eq(profiles.status, 'active'));
    const [{ suspendedUsers }] = await db
      .select({ suspendedUsers: sql<number>`count(*)::int` })
      .from(profiles)
      .where(eq(profiles.status, 'suspended'));
    const [{ totalPosts }] = await db.select({ totalPosts: sql<number>`count(*)::int` }).from(posts);
    const [{ pendingReports }] = await db
      .select({ pendingReports: sql<number>`count(*)::int` })
      .from(moderationReports)
      .where(eq(moderationReports.status, 'pending'));

    const features = await db.select().from(globalFeatureSettings);
    const enabledFeatures = features.filter((f) => f.enabled).length;

    res.json({
      totalUsers,
      activeUsers,
      suspendedUsers,
      totalPosts,
      pendingReports,
      enabledFeatures,
      totalFeatures: features.length,
    });
  } catch (error) {
    console.error('Admin overview error:', error);
    res.status(500).json({ error: 'Failed to load platform statistics.' });
  }
});

// Feature Management (Global ON/OFF)
router.get('/features', async (_req: AuthRequest, res: Response) => {
  try {
    const rows = await db
      .select({
        key: featureDefinitions.key,
        nameEn: featureDefinitions.nameEn,
        nameBn: featureDefinitions.nameBn,
        category: featureDefinitions.category,
        descriptionEn: featureDefinitions.descriptionEn,
        descriptionBn: featureDefinitions.descriptionBn,
        sortOrder: featureDefinitions.sortOrder,
        enabled: globalFeatureSettings.enabled,
        updatedAt: globalFeatureSettings.updatedAt,
      })
      .from(featureDefinitions)
      .innerJoin(globalFeatureSettings, eq(featureDefinitions.key, globalFeatureSettings.featureKey))
      .orderBy(featureDefinitions.sortOrder);

    res.json(rows);
  } catch (error) {
    console.error('Admin features fetch error:', error);
    res.status(500).json({ error: 'Failed to load feature settings.' });
  }
});

router.patch('/features/:featureKey', requireAdmin('admin.manage_features'), async (req: AuthRequest, res: Response) => {
  const featureKey = String(req.params.featureKey);
  const enabled = Boolean(req.body?.enabled);

  try {
    const [existing] = await db
      .select()
      .from(globalFeatureSettings)
      .where(eq(globalFeatureSettings.featureKey, featureKey))
      .limit(1);

    if (!existing) return res.status(404).json({ error: 'Feature definition not found.' });

    const [updated] = await db
      .update(globalFeatureSettings)
      .set({ enabled, updatedBy: req.authContext!.profile.id, updatedAt: new Date() })
      .where(eq(globalFeatureSettings.featureKey, featureKey))
      .returning();

    await writeAuditLog({
      actorId: req.authContext!.profile.id,
      actorEmail: req.authContext!.profile.email,
      action: enabled ? 'ENABLE_GLOBAL_FEATURE' : 'DISABLE_GLOBAL_FEATURE',
      targetType: 'global_feature',
      targetId: featureKey,
      featureKey,
      previousValue: { enabled: existing.enabled },
      newValue: { enabled },
    });

    res.json(updated);
  } catch (error) {
    console.error('Toggle global feature error:', error);
    res.status(500).json({ error: 'Failed to update global feature setting.' });
  }
});

// User Management (Search & List — No private accounting rows or passwords!)
router.get('/users', requireAdmin('admin.manage_users'), async (req: AuthRequest, res: Response) => {
  try {
    const search = typeof req.query.search === 'string' ? req.query.search.trim() : '';
    const conditions = search
      ? or(
          ilike(profiles.displayName, `%${search}%`),
          ilike(profiles.email, `%${search}%`),
          ilike(profiles.username, `%${search}%`),
          ilike(profiles.businessName, `%${search}%`)
        )
      : undefined;

    const rows = await db
      .select({
        id: profiles.id,
        uid: profiles.uid,
        email: profiles.email,
        username: profiles.username,
        displayName: profiles.displayName,
        avatarUrl: profiles.avatarUrl,
        businessName: profiles.businessName,
        accountType: profiles.accountType,
        status: profiles.status,
        isVerified: profiles.isVerified,
        roleId: profiles.roleId,
        roleSlug: roles.slug,
        roleNameEn: roles.nameEn,
        roleNameBn: roles.nameBn,
        createdAt: profiles.createdAt,
      })
      .from(profiles)
      .innerJoin(roles, eq(profiles.roleId, roles.id))
      .where(conditions)
      .orderBy(desc(profiles.createdAt))
      .limit(100);

    res.json(rows);
  } catch (error) {
    console.error('Admin users fetch error:', error);
    res.status(500).json({ error: 'Failed to load users.' });
  }
});

// Get Individual User Access & Permissions Matrix
router.get('/users/:id/access', requireAdmin('admin.manage_users'), async (req: AuthRequest, res: Response) => {
  const userId = Number(req.params.id);
  if (!Number.isInteger(userId)) return res.status(400).json({ error: 'Invalid user ID.' });
  try {
    const [target] = await db.select().from(profiles).where(eq(profiles.id, userId)).limit(1);
    if (!target) return res.status(404).json({ error: 'User not found.' });

    const ctx = await buildAuthContext(target);
    const featureMatrix = await getEffectiveUserFeatures(target.id);
    const userPerms = await db.select().from(userPermissions).where(eq(userPermissions.userId, target.id));

    res.json({
      user: {
        id: target.id,
        email: target.email,
        username: target.username,
        displayName: target.displayName,
        status: target.status,
        accountType: target.accountType,
        role: ctx.role,
      },
      effectivePermissions: ctx.permissions,
      userPermissionOverrides: userPerms,
      featureMatrix,
    });
  } catch (error) {
    console.error('Admin user access fetch error:', error);
    res.status(500).json({ error: 'Failed to load user access matrix.' });
  }
});

// Change User Role
router.patch('/users/:id/role', requireAdmin('admin.manage_users'), async (req: AuthRequest, res: Response) => {
  const userId = Number(req.params.id);
  const roleId = Number(req.body?.roleId);
  if (!Number.isInteger(userId) || !Number.isInteger(roleId)) {
    return res.status(400).json({ error: 'Valid userId and roleId required.' });
  }

  try {
    const [target] = await db.select().from(profiles).where(eq(profiles.id, userId)).limit(1);
    if (!target) return res.status(404).json({ error: 'User not found.' });

    const [currentRole] = await db.select().from(roles).where(eq(roles.id, target.roleId)).limit(1);
    const [nextRole] = await db.select().from(roles).where(eq(roles.id, roleId)).limit(1);
    if (!nextRole) return res.status(404).json({ error: 'Target role not found.' });

    // Security guardrails: cannot change owner role, cannot promote to owner, and only owner can assign admin
    if (currentRole?.slug === 'owner' || nextRole.slug === 'owner') {
      return res.status(403).json({ error: 'Owner role assignment cannot be altered via API.' });
    }
    if (nextRole.slug === 'admin' && req.authContext!.role.slug !== 'owner') {
      return res.status(403).json({ error: 'Only the Owner can assign the Admin role.' });
    }

    await db.update(profiles).set({ roleId: nextRole.id, updatedAt: new Date() }).where(eq(profiles.id, userId));

    await writeAuditLog({
      actorId: req.authContext!.profile.id,
      actorEmail: req.authContext!.profile.email,
      action: 'CHANGE_USER_ROLE',
      targetType: 'user',
      targetId: String(userId),
      previousValue: { role: currentRole?.slug, email: target.email },
      newValue: { role: nextRole.slug, email: target.email },
    });

    res.json({ ok: true, role: nextRole });
  } catch (error) {
    console.error('Change role error:', error);
    res.status(500).json({ error: 'Failed to change user role.' });
  }
});

// Suspend / Reactivate User Account
router.patch('/users/:id/status', requireAdmin('admin.manage_users'), async (req: AuthRequest, res: Response) => {
  const userId = Number(req.params.id);
  const status = req.body?.status === 'suspended' ? 'suspended' : req.body?.status === 'active' ? 'active' : null;
  if (!Number.isInteger(userId) || !status) return res.status(400).json({ error: 'Invalid status update.' });

  try {
    const [target] = await db.select().from(profiles).where(eq(profiles.id, userId)).limit(1);
    if (!target) return res.status(404).json({ error: 'User not found.' });
    const [targetRole] = await db.select().from(roles).where(eq(roles.id, target.roleId)).limit(1);

    if (targetRole?.slug === 'owner' || target.id === req.authContext!.profile.id) {
      return res.status(403).json({ error: 'Cannot suspend the owner or your own active account.' });
    }

    await db.update(profiles).set({ status, updatedAt: new Date() }).where(eq(profiles.id, userId));

    await writeAuditLog({
      actorId: req.authContext!.profile.id,
      actorEmail: req.authContext!.profile.email,
      action: status === 'suspended' ? 'SUSPEND_USER' : 'REACTIVATE_USER',
      targetType: 'user',
      targetId: String(userId),
      previousValue: { status: target.status, email: target.email },
      newValue: { status, email: target.email },
    });

    res.json({ ok: true, status });
  } catch (error) {
    console.error('User status error:', error);
    res.status(500).json({ error: 'Failed to update user status.' });
  }
});

// Individual User Feature Control
router.patch('/users/:id/features', requireAdmin('admin.manage_users'), async (req: AuthRequest, res: Response) => {
  const userId = Number(req.params.id);
  const featureKey = typeof req.body?.featureKey === 'string' ? req.body.featureKey : '';
  const enabled = Boolean(req.body?.enabled);

  if (!Number.isInteger(userId) || !featureKey) {
    return res.status(400).json({ error: 'Valid userId and featureKey required.' });
  }

  try {
    const [target] = await db.select().from(profiles).where(eq(profiles.id, userId)).limit(1);
    if (!target) return res.status(404).json({ error: 'User not found.' });

    const existing = await db
      .select()
      .from(userFeatureSettings)
      .where(sql`${userFeatureSettings.userId} = ${userId} AND ${userFeatureSettings.featureKey} = ${featureKey}`)
      .limit(1);

    const prevEnabled = existing[0] ? existing[0].enabled : true;

    await db
      .insert(userFeatureSettings)
      .values({
        userId,
        featureKey,
        enabled,
        updatedBy: req.authContext!.profile.id,
        updatedAt: new Date(),
      })
      .onConflictDoUpdate({
        target: [userFeatureSettings.userId, userFeatureSettings.featureKey],
        set: { enabled, updatedBy: req.authContext!.profile.id, updatedAt: new Date() },
      });

    await writeAuditLog({
      actorId: req.authContext!.profile.id,
      actorEmail: req.authContext!.profile.email,
      action: enabled ? 'ENABLE_USER_FEATURE' : 'DISABLE_USER_FEATURE',
      targetType: 'user_feature',
      targetId: `${userId}:${featureKey}`,
      featureKey,
      previousValue: { enabled: prevEnabled, userEmail: target.email },
      newValue: { enabled, userEmail: target.email },
    });

    await db.insert(notifications).values({
      userId,
      actorId: req.authContext!.profile.id,
      type: 'admin',
      titleEn: `Feature "${featureKey}" was ${enabled ? 'enabled' : 'disabled'} for your account`,
      titleBn: `আপনার অ্যাকাউন্টের জন্য "${featureKey}" ফিচারটি ${enabled ? 'চালু' : 'বন্ধ'} করা হয়েছে`,
      entityId: featureKey,
    });

    res.json({ ok: true, featureKey, enabled });
  } catch (error) {
    console.error('Update user feature error:', error);
    res.status(500).json({ error: 'Failed to update user feature.' });
  }
});

// Individual Special Permission Grant / Revoke
router.patch('/users/:id/permissions', requireAdmin('admin.manage_users'), async (req: AuthRequest, res: Response) => {
  const userId = Number(req.params.id);
  const permissionKey = typeof req.body?.permissionKey === 'string' ? req.body.permissionKey : '';
  const allowed = Boolean(req.body?.allowed);

  if (!Number.isInteger(userId) || !permissionKey) {
    return res.status(400).json({ error: 'Valid userId and permissionKey required.' });
  }

  // Only Owner can grant admin.* permissions individually
  if (permissionKey.startsWith('admin.') && req.authContext!.role.slug !== 'owner') {
    return res.status(403).json({ error: 'Only the Owner can grant administrative permissions.' });
  }

  try {
    const [target] = await db.select().from(profiles).where(eq(profiles.id, userId)).limit(1);
    if (!target) return res.status(404).json({ error: 'User not found.' });

    const existing = await db
      .select()
      .from(userPermissions)
      .where(sql`${userPermissions.userId} = ${userId} AND ${userPermissions.permissionKey} = ${permissionKey}`)
      .limit(1);

    await db
      .insert(userPermissions)
      .values({
        userId,
        permissionKey,
        allowed,
        updatedBy: req.authContext!.profile.id,
        updatedAt: new Date(),
      })
      .onConflictDoUpdate({
        target: [userPermissions.userId, userPermissions.permissionKey],
        set: { allowed, updatedBy: req.authContext!.profile.id, updatedAt: new Date() },
      });

    await writeAuditLog({
      actorId: req.authContext!.profile.id,
      actorEmail: req.authContext!.profile.email,
      action: allowed ? 'GRANT_USER_PERMISSION' : 'REVOKE_USER_PERMISSION',
      targetType: 'user_permission',
      targetId: `${userId}:${permissionKey}`,
      previousValue: { allowed: existing[0]?.allowed ?? null, userEmail: target.email },
      newValue: { allowed, userEmail: target.email },
    });

    res.json({ ok: true, permissionKey, allowed });
  } catch (error) {
    console.error('Update user permission error:', error);
    res.status(500).json({ error: 'Failed to update user permission.' });
  }
});

// Roles & Custom Role Creation
router.get('/roles', async (_req: AuthRequest, res: Response) => {
  try {
    const allRoles = await db.select().from(roles).orderBy(desc(roles.priority));
    const allPerms = await db.select().from(permissions).orderBy(permissions.id);
    const rpRows = await db.select().from(rolePermissions);

    const roleWithPerms = allRoles.map((r) => {
      const assignedIds = new Set(rpRows.filter((rp) => rp.roleId === r.id && rp.allowed).map((rp) => rp.permissionId));
      return {
        ...r,
        permissions: allPerms.filter((p) => assignedIds.has(p.id)).map((p) => p.key),
      };
    });

    res.json({ roles: roleWithPerms, allPermissions: allPerms });
  } catch (error) {
    console.error('Roles fetch error:', error);
    res.status(500).json({ error: 'Failed to load roles.' });
  }
});

const createRoleSchema = z.object({
  nameEn: z.string().min(2).max(60),
  nameBn: z.string().min(2).max(60),
  description: z.string().max(240).optional().default(''),
  permissionKeys: z.array(z.string()).default([]),
});

router.post('/roles', requireAdmin('admin.manage_roles'), async (req: AuthRequest, res: Response) => {
  const parsed = createRoleSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: 'Invalid role definition.' });

  try {
    const slug =
      'custom_' +
      parsed.data.nameEn
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '_')
        .replace(/^_|_$/g, '')
        .slice(0, 30) +
      '_' +
      Date.now().toString().slice(-4);

    // Non-owner cannot create a role with admin.* permissions
    const safePermKeys =
      req.authContext!.role.slug === 'owner'
        ? parsed.data.permissionKeys
        : parsed.data.permissionKeys.filter((k) => !k.startsWith('admin.'));

    const [created] = await db
      .insert(roles)
      .values({
        slug,
        nameEn: parsed.data.nameEn,
        nameBn: parsed.data.nameBn,
        description: parsed.data.description,
        isSystem: false,
        priority: 25,
      })
      .returning();

    const allPerms = await db.select().from(permissions);
    const permIdByKey = new Map(allPerms.map((p) => [p.key, p.id]));

    for (const key of safePermKeys) {
      const pId = permIdByKey.get(key);
      if (pId) {
        await db.insert(rolePermissions).values({ roleId: created.id, permissionId: pId, allowed: true }).onConflictDoNothing();
      }
    }

    await writeAuditLog({
      actorId: req.authContext!.profile.id,
      actorEmail: req.authContext!.profile.email,
      action: 'CREATE_CUSTOM_ROLE',
      targetType: 'role',
      targetId: created.slug,
      newValue: { nameEn: created.nameEn, permissionKeys: safePermKeys },
    });

    res.status(201).json({ ...created, permissions: safePermKeys });
  } catch (error) {
    console.error('Create role error:', error);
    res.status(500).json({ error: 'Failed to create custom role.' });
  }
});

router.patch('/roles/:id/permissions', requireAdmin('admin.manage_roles'), async (req: AuthRequest, res: Response) => {
  const roleId = Number(req.params.id);
  const permissionKeys: string[] = Array.isArray(req.body?.permissionKeys) ? req.body.permissionKeys : [];
  if (!Number.isInteger(roleId)) return res.status(400).json({ error: 'Invalid role ID.' });

  try {
    const [targetRole] = await db.select().from(roles).where(eq(roles.id, roleId)).limit(1);
    if (!targetRole) return res.status(404).json({ error: 'Role not found.' });
    if (targetRole.slug === 'owner') return res.status(403).json({ error: 'Owner permissions are immutable.' });

    const safeKeys =
      req.authContext!.role.slug === 'owner'
        ? permissionKeys
        : permissionKeys.filter((k) => !k.startsWith('admin.'));

    await db.delete(rolePermissions).where(eq(rolePermissions.roleId, roleId));
    const allPerms = await db.select().from(permissions);
    const permIdByKey = new Map(allPerms.map((p) => [p.key, p.id]));
    for (const key of safeKeys) {
      const pId = permIdByKey.get(key);
      if (pId) {
        await db.insert(rolePermissions).values({ roleId, permissionId: pId, allowed: true });
      }
    }

    await writeAuditLog({
      actorId: req.authContext!.profile.id,
      actorEmail: req.authContext!.profile.email,
      action: 'UPDATE_ROLE_PERMISSIONS',
      targetType: 'role',
      targetId: targetRole.slug,
      newValue: { permissionKeys: safeKeys },
    });

    res.json({ ok: true, permissionKeys: safeKeys });
  } catch (error) {
    console.error('Update role permissions error:', error);
    res.status(500).json({ error: 'Failed to update role permissions.' });
  }
});

// Platform Global Settings
router.get('/settings', async (_req: AuthRequest, res: Response) => {
  try {
    const [row] = await db.select().from(platformSettings).limit(1);
    res.json(row);
  } catch (error) {
    console.error('Platform settings fetch error:', error);
    res.status(500).json({ error: 'Failed to load platform settings.' });
  }
});

const settingsSchema = z.object({
  appName: z.string().min(2).max(60),
  appNameBn: z.string().min(2).max(60),
  logoUrl: z.string().max(300).optional().default('/icon.svg'),
  defaultLanguage: z.enum(['en', 'bn']),
  defaultTheme: z.enum(['light', 'dark', 'system']),
  registrationOpen: z.boolean(),
  maintenanceMode: z.boolean(),
  notificationsEnabled: z.boolean(),
});

router.patch('/settings', requireAdmin('admin.manage_settings'), async (req: AuthRequest, res: Response) => {
  const parsed = settingsSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: 'Invalid platform settings.' });

  try {
    const [existing] = await db.select().from(platformSettings).limit(1);
    if (!existing) return res.status(404).json({ error: 'Settings row missing.' });

    const [updated] = await db
      .update(platformSettings)
      .set({
        ...parsed.data,
        updatedBy: req.authContext!.profile.id,
        updatedAt: new Date(),
      })
      .where(eq(platformSettings.id, existing.id))
      .returning();

    await writeAuditLog({
      actorId: req.authContext!.profile.id,
      actorEmail: req.authContext!.profile.email,
      action: 'UPDATE_PLATFORM_SETTINGS',
      targetType: 'platform_settings',
      targetId: String(existing.id),
      previousValue: {
        appName: existing.appName,
        defaultLanguage: existing.defaultLanguage,
        defaultTheme: existing.defaultTheme,
        registrationOpen: existing.registrationOpen,
        maintenanceMode: existing.maintenanceMode,
      },
      newValue: parsed.data,
    });

    res.json(updated);
  } catch (error) {
    console.error('Platform settings update error:', error);
    res.status(500).json({ error: 'Failed to save platform settings.' });
  }
});

// Moderation Reports
router.get('/reports', requireAdmin('admin.moderate'), async (_req: AuthRequest, res: Response) => {
  try {
    const rows = await db
      .select({
        id: moderationReports.id,
        reporterId: moderationReports.reporterId,
        targetType: moderationReports.targetType,
        targetId: moderationReports.targetId,
        reason: moderationReports.reason,
        status: moderationReports.status,
        resolutionNote: moderationReports.resolutionNote,
        createdAt: moderationReports.createdAt,
        reporterName: profiles.displayName,
        reporterEmail: profiles.email,
      })
      .from(moderationReports)
      .innerJoin(profiles, eq(moderationReports.reporterId, profiles.id))
      .orderBy(desc(moderationReports.createdAt))
      .limit(100);
    res.json(rows);
  } catch (error) {
    console.error('Moderation reports error:', error);
    res.status(500).json({ error: 'Failed to load reports.' });
  }
});

router.patch('/reports/:id', requireAdmin('admin.moderate'), async (req: AuthRequest, res: Response) => {
  const id = Number(req.params.id);
  const status = ['reviewed', 'resolved', 'dismissed'].includes(req.body?.status) ? req.body.status : null;
  const resolutionNote = typeof req.body?.resolutionNote === 'string' ? req.body.resolutionNote.slice(0, 300) : '';
  const deletePost = Boolean(req.body?.deletePost);
  if (!Number.isInteger(id) || !status) return res.status(400).json({ error: 'Invalid report update.' });

  try {
    const [existing] = await db.select().from(moderationReports).where(eq(moderationReports.id, id)).limit(1);
    if (!existing) return res.status(404).json({ error: 'Report not found.' });

    if (deletePost && existing.targetType === 'post') {
      await db.delete(posts).where(eq(posts.id, existing.targetId));
    }

    const [updated] = await db
      .update(moderationReports)
      .set({
        status,
        resolutionNote,
        reviewedBy: req.authContext!.profile.id,
        updatedAt: new Date(),
      })
      .where(eq(moderationReports.id, id))
      .returning();

    await writeAuditLog({
      actorId: req.authContext!.profile.id,
      actorEmail: req.authContext!.profile.email,
      action: 'RESOLVE_MODERATION_REPORT',
      targetType: 'moderation_report',
      targetId: String(id),
      previousValue: { status: existing.status },
      newValue: { status, deletePost },
    });

    res.json(updated);
  } catch (error) {
    console.error('Report resolve error:', error);
    res.status(500).json({ error: 'Failed to update report.' });
  }
});

// Immutable Audit Logs
router.get('/audit-logs', requireAdmin('admin.view_audit_logs'), async (_req: AuthRequest, res: Response) => {
  try {
    const rows = await db.select().from(auditLogs).orderBy(desc(auditLogs.createdAt)).limit(200);
    res.json(rows);
  } catch (error) {
    console.error('Audit logs fetch error:', error);
    res.status(500).json({ error: 'Failed to load audit logs.' });
  }
});

export default router;
