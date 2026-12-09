import { and, eq } from 'drizzle-orm';
import { db } from './index.ts';
import {
  accounts,
  globalFeatureSettings,
  permissions,
  platformSettings,
  profiles,
  rolePermissions,
  roles,
  userFeatureSettings,
  userPermissions,
  userPreferences,
} from './schema.ts';
import { ensureSeeded } from './seed.ts';

const DEFAULT_OWNER_EMAIL = 'ninahidul2@gmail.com';

export function isOwnerEmail(email: string): boolean {
  const configured = (process.env.OWNER_EMAIL || DEFAULT_OWNER_EMAIL).trim().toLowerCase();
  return email.trim().toLowerCase() === configured;
}

export async function getOrCreateProfile(
  uid: string,
  email: string,
  displayName?: string,
  photoUrl?: string
) {
  await ensureSeeded();

  try {
    const existing = await db.select().from(profiles).where(eq(profiles.uid, uid)).limit(1);
    if (existing.length > 0) {
      // Ensure configured owner always retains owner role if promoted via OWNER_EMAIL
      if (isOwnerEmail(email)) {
        const ownerRole = await db.select().from(roles).where(eq(roles.slug, 'owner')).limit(1);
        if (ownerRole[0] && existing[0].roleId !== ownerRole[0].id) {
          const updated = await db
            .update(profiles)
            .set({ roleId: ownerRole[0].id, status: 'active', isVerified: true, updatedAt: new Date() })
            .where(eq(profiles.id, existing[0].id))
            .returning();
          return updated[0];
        }
      }
      return existing[0];
    }

    // Check registration setting for non-owners
    const [settings] = await db.select().from(platformSettings).limit(1);
    const ownerAccount = isOwnerEmail(email);
    if (settings && !settings.registrationOpen && !ownerAccount) {
      throw new Error('REGISTRATION_CLOSED');
    }

    const targetSlug = ownerAccount ? 'owner' : 'standard_user';
    const [targetRole] = await db.select().from(roles).where(eq(roles.slug, targetSlug)).limit(1);
    if (!targetRole) {
      throw new Error('Default role missing in database.');
    }

    const cleanBase = (email.split('@')[0] || 'member').replace(/[^a-zA-Z0-9_]/g, '_').toLowerCase().slice(0, 18);
    const suffix = uid.slice(-5).toLowerCase().replace(/[^a-z0-9]/g, 'x');
    const username = `${cleanBase}_${suffix}`;
    const safeDisplayName = (displayName || email.split('@')[0] || 'User').slice(0, 60);

    const inserted = await db
      .insert(profiles)
      .values({
        uid,
        email,
        username,
        displayName: safeDisplayName,
        avatarUrl: photoUrl || '/src/assets/images/avatar_founder_1796825070187.jpg',
        coverUrl: '/src/assets/images/cover_community_banner_1796825069032.jpg',
        accountType: ownerAccount ? 'business' : 'personal',
        roleId: targetRole.id,
        status: 'active',
        isVerified: ownerAccount,
      })
      .onConflictDoUpdate({
        target: profiles.uid,
        set: { email, updatedAt: new Date() },
      })
      .returning();

    const profile = inserted[0];

    // Create default user preferences & default cash account
    await db
      .insert(userPreferences)
      .values({
        userId: profile.id,
        language: settings?.defaultLanguage || 'en',
        theme: settings?.defaultTheme || 'system',
      })
      .onConflictDoNothing();

    const existingAccounts = await db.select().from(accounts).where(eq(accounts.userId, profile.id)).limit(1);
    if (existingAccounts.length === 0) {
      await db.insert(accounts).values([
        { userId: profile.id, name: 'Cash Wallet', accountType: 'cash', balance: '0', currency: 'BDT' },
        { userId: profile.id, name: 'Bank Account', accountType: 'bank', balance: '0', currency: 'BDT' },
      ]);
    }

    return profile;
  } catch (error: any) {
    if (error?.message === 'REGISTRATION_CLOSED') {
      throw error;
    }
    console.error('Failed to get or create profile:', error);
    throw new Error('Failed to load user profile.', { cause: error });
  }
}

export interface EffectiveAuthContext {
  profile: typeof profiles.$inferSelect;
  role: typeof roles.$inferSelect;
  permissions: Record<string, boolean>;
  features: Record<string, boolean>;
  globalFeatures: Record<string, boolean>;
  userFeatureOverrides: Record<string, boolean>;
  preferences: { language: string; theme: string; emailNotifications: boolean; pushNotifications: boolean };
  platform: typeof platformSettings.$inferSelect;
}

export async function buildAuthContext(profile: typeof profiles.$inferSelect): Promise<EffectiveAuthContext> {
  try {
    const [roleRow] = await db.select().from(roles).where(eq(roles.id, profile.roleId)).limit(1);
    const role = roleRow || {
      id: profile.roleId,
      slug: 'standard_user',
      nameEn: 'Standard User',
      nameBn: 'সাধারণ ব্যবহারকারী',
      description: '',
      isSystem: true,
      priority: 20,
      createdAt: new Date(),
    };

    const rolePermsRows = await db
      .select({ key: permissions.key, allowed: rolePermissions.allowed })
      .from(rolePermissions)
      .innerJoin(permissions, eq(rolePermissions.permissionId, permissions.id))
      .where(eq(rolePermissions.roleId, role.id));

    const userPermsRows = await db
      .select()
      .from(userPermissions)
      .where(eq(userPermissions.userId, profile.id));

    const permMap: Record<string, boolean> = {};
    for (const rp of rolePermsRows) {
      permMap[rp.key] = rp.allowed;
    }
    for (const up of userPermsRows) {
      permMap[up.permissionKey] = up.allowed;
    }
    if (role.slug === 'owner') {
      // Owner always retains all permissions
      const allPerms = await db.select().from(permissions);
      for (const p of allPerms) {
        permMap[p.key] = true;
      }
    }

    const globalRows = await db.select().from(globalFeatureSettings);
    const globalFeatures: Record<string, boolean> = {};
    for (const gf of globalRows) {
      globalFeatures[gf.featureKey] = gf.enabled;
    }

    const userFeatRows = await db
      .select()
      .from(userFeatureSettings)
      .where(eq(userFeatureSettings.userId, profile.id));
    const userFeatureOverrides: Record<string, boolean> = {};
    for (const uf of userFeatRows) {
      userFeatureOverrides[uf.featureKey] = uf.enabled;
    }

    // Effective feature = Global Enabled AND Individual Enabled (unless undefined -> true)
    // Note: Even Owner honors global toggle visibility unless inspecting Admin Panel,
    // wait: prompt says "A user should only access a feature if global availability and their individual permissions both allow it."
    const features: Record<string, boolean> = {};
    for (const [key, gEnabled] of Object.entries(globalFeatures)) {
      const uEnabled = userFeatureOverrides[key] !== undefined ? userFeatureOverrides[key] : true;
      features[key] = Boolean(gEnabled && uEnabled);
    }

    // Enforce parent module inheritance
    if (features.accounting_module === false) {
      for (const k of ['income_tracking', 'expense_tracking', 'customer_management', 'supplier_management', 'reports']) {
        features[k] = false;
      }
    }
    if (features.social_module === false) {
      for (const k of ['posts', 'comments', 'likes', 'sharing', 'stories', 'reels', 'video_uploads', 'messaging']) {
        features[k] = false;
      }
    }

    const [prefRow] = await db
      .select()
      .from(userPreferences)
      .where(eq(userPreferences.userId, profile.id))
      .limit(1);

    const [platRow] = await db.select().from(platformSettings).limit(1);

    return {
      profile,
      role,
      permissions: permMap,
      features,
      globalFeatures,
      userFeatureOverrides,
      preferences: prefRow || {
        language: platRow?.defaultLanguage || 'en',
        theme: platRow?.defaultTheme || 'system',
        emailNotifications: true,
        pushNotifications: true,
      },
      platform: platRow || {
        id: 1,
        appName: 'Hisab Bondhu',
        appNameBn: 'হিসাব বন্ধু',
        logoUrl: '/icon.svg',
        defaultLanguage: 'en',
        defaultTheme: 'system',
        registrationOpen: true,
        maintenanceMode: false,
        notificationsEnabled: true,
        updatedBy: null,
        updatedAt: new Date(),
      },
    };
  } catch (error) {
    console.error('Failed to build auth context:', error);
    throw new Error('Failed to verify user permissions.', { cause: error });
  }
}

export async function getEffectiveUserFeatures(userId: number) {
  const globalRows = await db.select().from(globalFeatureSettings);
  const userRows = await db.select().from(userFeatureSettings).where(eq(userFeatureSettings.userId, userId));
  const uMap: Record<string, boolean> = {};
  for (const r of userRows) uMap[r.featureKey] = r.enabled;

  const result: Record<string, { global: boolean; user: boolean; effective: boolean }> = {};
  for (const g of globalRows) {
    const u = uMap[g.featureKey] !== undefined ? uMap[g.featureKey] : true;
    result[g.featureKey] = {
      global: g.enabled,
      user: u,
      effective: g.enabled && u,
    };
  }
  return result;
}
