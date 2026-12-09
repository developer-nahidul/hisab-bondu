import { eq } from 'drizzle-orm';
import { db } from './index.ts';
import {
  featureDefinitions,
  globalFeatureSettings,
  permissions,
  platformSettings,
  posts,
  profiles,
  rolePermissions,
  roles,
  stories,
  userPreferences,
} from './schema.ts';

export const SYSTEM_ROLES = [
  {
    slug: 'owner',
    nameEn: 'Owner / Super Admin',
    nameBn: 'মালিক / সুপার অ্যাডমিন',
    description: 'Full unrestricted control over platform, features, roles, users, and audit logs.',
    isSystem: true,
    priority: 100,
  },
  {
    slug: 'admin',
    nameEn: 'Admin',
    nameBn: 'অ্যাডমিন',
    description: 'Administrative oversight for user management, moderation, and platform configuration.',
    isSystem: true,
    priority: 80,
  },
  {
    slug: 'moderator',
    nameEn: 'Moderator',
    nameBn: 'মডারেটর',
    description: 'Reviews user reports and moderates public social content.',
    isSystem: true,
    priority: 60,
  },
  {
    slug: 'business_user',
    nameEn: 'Business User',
    nameBn: 'ব্যবসায়িক ব্যবহারকারী',
    description: 'Full access to business accounting, customers, suppliers, dues, and social networking.',
    isSystem: true,
    priority: 40,
  },
  {
    slug: 'personal_user',
    nameEn: 'Personal User',
    nameBn: 'ব্যক্তিগত ব্যবহারকারী',
    description: 'Personal finance tracking, cash/bank accounts, reports, and social networking.',
    isSystem: true,
    priority: 30,
  },
  {
    slug: 'standard_user',
    nameEn: 'Standard User',
    nameBn: 'সাধারণ ব্যবহারকারী',
    description: 'Standard platform member with configurable accounting and social permissions.',
    isSystem: true,
    priority: 20,
  },
];

export const FEATURE_CATALOG = [
  {
    key: 'accounting_module',
    nameEn: 'Accounting Module',
    nameBn: 'হিসাবরক্ষণ মডিউল',
    category: 'accounting',
    descriptionEn: 'Master switch for personal and small-business accounting.',
    descriptionBn: 'ব্যক্তিগত ও ক্ষুদ্র ব্যবসায়িক হিসাবরক্ষণের মূল নিয়ন্ত্রণ।',
    sortOrder: 1,
  },
  {
    key: 'income_tracking',
    nameEn: 'Income Tracking',
    nameBn: 'আয় সংরক্ষণ',
    category: 'accounting',
    descriptionEn: 'Record and categorize personal and business income.',
    descriptionBn: 'ব্যক্তিগত ও ব্যবসায়িক আয় সংরক্ষণ ও শ্রেণিবিন্যাস।',
    sortOrder: 2,
  },
  {
    key: 'expense_tracking',
    nameEn: 'Expense Tracking',
    nameBn: 'ব্যয় সংরক্ষণ',
    category: 'accounting',
    descriptionEn: 'Track daily, weekly, and monthly expenses.',
    descriptionBn: 'দৈনিক, সাপ্তাহিক ও মাসিক ব্যয়ের হিসাব রাখা।',
    sortOrder: 3,
  },
  {
    key: 'customer_management',
    nameEn: 'Customer Management',
    nameBn: 'গ্রাহক ব্যবস্থাপনা',
    category: 'accounting',
    descriptionEn: 'Manage customer profiles, dues, and receivables.',
    descriptionBn: 'গ্রাহকের তথ্য, বাকি ও পাওনা হিসাব পরিচালনা।',
    sortOrder: 4,
  },
  {
    key: 'supplier_management',
    nameEn: 'Supplier Management',
    nameBn: 'সরবরাহকারী ব্যবস্থাপনা',
    category: 'accounting',
    descriptionEn: 'Manage suppliers and payable balances.',
    descriptionBn: 'সরবরাহকারীর তালিকা ও দেনার হিসাব পরিচালনা।',
    sortOrder: 5,
  },
  {
    key: 'reports',
    nameEn: 'Financial Reports & Export',
    nameBn: 'আর্থিক প্রতিবেদন ও এক্সপোর্ট',
    category: 'accounting',
    descriptionEn: 'Profit & loss summaries, PDF and Excel exports.',
    descriptionBn: 'লাভ-ক্ষতি প্রতিবেদন এবং পিডিএফ ও এক্সেল ডাউনলোড।',
    sortOrder: 6,
  },
  {
    key: 'social_module',
    nameEn: 'Social Networking',
    nameBn: 'সামাজিক যোগাযোগ মডিউল',
    category: 'social',
    descriptionEn: 'Master switch for the community social network.',
    descriptionBn: 'কমিউনিটি সামাজিক যোগাযোগ মাধ্যমের মূল নিয়ন্ত্রণ।',
    sortOrder: 7,
  },
  {
    key: 'posts',
    nameEn: 'Posts',
    nameBn: 'পোস্ট',
    category: 'social',
    descriptionEn: 'Create text, image, and video community posts.',
    descriptionBn: 'টেক্সট, ছবি ও ভিডিও পোস্ট প্রকাশ করা।',
    sortOrder: 8,
  },
  {
    key: 'comments',
    nameEn: 'Comments & Replies',
    nameBn: 'মন্তব্য ও উত্তর',
    category: 'social',
    descriptionEn: 'Comment and reply on community posts.',
    descriptionBn: 'পোস্টে মন্তব্য এবং উত্তর দেওয়া।',
    sortOrder: 9,
  },
  {
    key: 'likes',
    nameEn: 'Likes',
    nameBn: 'লাইক',
    category: 'social',
    descriptionEn: 'Like or unlike posts and reels.',
    descriptionBn: 'পোস্ট ও রিলসে লাইক দেওয়া।',
    sortOrder: 10,
  },
  {
    key: 'sharing',
    nameEn: 'Sharing & Reposts',
    nameBn: 'শেয়ার ও রিপোস্ট',
    category: 'social',
    descriptionEn: 'Share posts, copy links, save favorites, and repost.',
    descriptionBn: 'পোস্ট শেয়ার, লিংক কপি, সংরক্ষণ ও রিপোস্ট করা।',
    sortOrder: 11,
  },
  {
    key: 'stories',
    nameEn: 'Stories (24h)',
    nameBn: 'স্টোরি (২৪ ঘণ্টা)',
    category: 'social',
    descriptionEn: 'Publish and view 24-hour expiring stories.',
    descriptionBn: '২৪ ঘণ্টা মেয়াদী স্টোরি প্রকাশ ও দেখা।',
    sortOrder: 12,
  },
  {
    key: 'reels',
    nameEn: 'Reels / Short Videos',
    nameBn: 'রিলস / শর্ট ভিডিও',
    category: 'social',
    descriptionEn: 'Watch and publish vertical short videos.',
    descriptionBn: 'সংক্ষিপ্ত ভিডিও রিলস দেখা ও প্রকাশ করা।',
    sortOrder: 13,
  },
  {
    key: 'video_uploads',
    nameEn: 'Video Uploads',
    nameBn: 'ভিডিও আপলোড',
    category: 'social',
    descriptionEn: 'Allow uploading video files to posts, stories, and reels.',
    descriptionBn: 'পোস্ট, স্টোরি ও রিলসে ভিডিও আপলোডের অনুমতি।',
    sortOrder: 14,
  },
  {
    key: 'messaging',
    nameEn: 'Direct Messaging',
    nameBn: 'সরাসরি বার্তা',
    category: 'social',
    descriptionEn: 'One-to-one messaging between community members.',
    descriptionBn: 'ব্যবহারকারীদের মধ্যে সরাসরি বার্তা আদান-প্রদান।',
    sortOrder: 15,
  },
  {
    key: 'notifications',
    nameEn: 'Notifications',
    nameBn: 'বিজ্ঞপ্তি',
    category: 'core',
    descriptionEn: 'Activity alerts for likes, comments, follows, and admin updates.',
    descriptionBn: 'লাইক, মন্তব্য, ফলো এবং প্রশাসনিক বিজ্ঞপ্তি।',
    sortOrder: 16,
  },
  {
    key: 'user_search',
    nameEn: 'User & Post Search',
    nameBn: 'ব্যবহারকারী ও পোস্ট অনুসন্ধান',
    category: 'core',
    descriptionEn: 'Search directory of community profiles and posts.',
    descriptionBn: 'ব্যবহারকারী এবং পোস্ট খুঁজে পাওয়ার সুবিধা।',
    sortOrder: 17,
  },
];

export const PERMISSION_CATALOG = [
  { key: 'accounting.access', nameEn: 'Access Accounting', nameBn: 'হিসাবরক্ষণ ব্যবহার', category: 'accounting' },
  { key: 'accounting.write', nameEn: 'Create & Edit Entries', nameBn: 'হিসাব যোগ ও সম্পাদনা', category: 'accounting' },
  { key: 'accounting.export', nameEn: 'Export PDF & Excel', nameBn: 'পিডিএফ ও এক্সেল এক্সপোর্ট', category: 'accounting' },
  { key: 'social.access', nameEn: 'Access Social Network', nameBn: 'সামাজিক নেটওয়ার্ক ব্যবহার', category: 'social' },
  { key: 'social.post', nameEn: 'Publish Posts & Stories', nameBn: 'পোস্ট ও স্টোরি প্রকাশ', category: 'social' },
  { key: 'social.upload_video', nameEn: 'Upload Videos & Reels', nameBn: 'ভিডিও ও রিলস আপলোড', category: 'social' },
  { key: 'social.message', nameEn: 'Send Direct Messages', nameBn: 'সরাসরি বার্তা পাঠানো', category: 'social' },
  { key: 'admin.access', nameEn: 'Access Admin Panel', nameBn: 'অ্যাডমিন প্যানেল প্রবেশ', category: 'admin' },
  { key: 'admin.manage_features', nameEn: 'Manage Feature Toggles', nameBn: 'ফিচার নিয়ন্ত্রণ', category: 'admin' },
  { key: 'admin.manage_users', nameEn: 'Manage Users & Permissions', nameBn: 'ব্যবহারকারী ও অনুমতি ব্যবস্থাপনা', category: 'admin' },
  { key: 'admin.manage_roles', nameEn: 'Create & Edit Roles', nameBn: 'রোল তৈরি ও সম্পাদনা', category: 'admin' },
  { key: 'admin.view_audit_logs', nameEn: 'View Audit Logs', nameBn: 'অডিট লগ দেখা', category: 'admin' },
  { key: 'admin.moderate', nameEn: 'Moderate Reports', nameBn: 'রিপোর্ট মডারেশন', category: 'admin' },
  { key: 'admin.manage_settings', nameEn: 'Platform Settings', nameBn: 'প্ল্যাটফর্ম সেটিংস', category: 'admin' },
];

let seedPromise: Promise<void> | null = null;
let seeded = false;

export async function ensureSeeded(): Promise<void> {
  if (seeded) return;
  if (seedPromise) return seedPromise;

  seedPromise = (async () => {
    try {
      // 1. Seed Roles
      const roleMap: Record<string, number> = {};
      for (const r of SYSTEM_ROLES) {
        const existing = await db.select().from(roles).where(eq(roles.slug, r.slug)).limit(1);
        if (existing.length > 0) {
          roleMap[r.slug] = existing[0].id;
        } else {
          const inserted = await db.insert(roles).values(r).onConflictDoNothing().returning();
          if (inserted.length > 0) {
            roleMap[r.slug] = inserted[0].id;
          } else {
            const refetch = await db.select().from(roles).where(eq(roles.slug, r.slug)).limit(1);
            if (refetch[0]) roleMap[r.slug] = refetch[0].id;
          }
        }
      }

      // 2. Seed Permissions
      const permMap: Record<string, number> = {};
      for (const p of PERMISSION_CATALOG) {
        const existing = await db.select().from(permissions).where(eq(permissions.key, p.key)).limit(1);
        if (existing.length > 0) {
          permMap[p.key] = existing[0].id;
        } else {
          const inserted = await db.insert(permissions).values(p).onConflictDoNothing().returning();
          if (inserted.length > 0) {
            permMap[p.key] = inserted[0].id;
          } else {
            const refetch = await db.select().from(permissions).where(eq(permissions.key, p.key)).limit(1);
            if (refetch[0]) permMap[p.key] = refetch[0].id;
          }
        }
      }

      // 3. Seed Role-Permission defaults if empty
      const existingRP = await db.select().from(rolePermissions).limit(1);
      if (existingRP.length === 0) {
        const roleDefaults: Record<string, string[]> = {
          owner: PERMISSION_CATALOG.map((p) => p.key),
          admin: [
            'accounting.access', 'accounting.write', 'accounting.export',
            'social.access', 'social.post', 'social.upload_video', 'social.message',
            'admin.access', 'admin.manage_users', 'admin.view_audit_logs', 'admin.moderate', 'admin.manage_settings',
          ],
          moderator: [
            'accounting.access', 'accounting.write', 'accounting.export',
            'social.access', 'social.post', 'social.message',
            'admin.access', 'admin.moderate',
          ],
          business_user: [
            'accounting.access', 'accounting.write', 'accounting.export',
            'social.access', 'social.post', 'social.upload_video', 'social.message',
          ],
          personal_user: [
            'accounting.access', 'accounting.write', 'accounting.export',
            'social.access', 'social.post', 'social.message',
          ],
          standard_user: [
            'accounting.access', 'accounting.write', 'accounting.export',
            'social.access', 'social.post', 'social.message',
          ],
        };

        for (const [slug, keys] of Object.entries(roleDefaults)) {
          const roleId = roleMap[slug];
          if (!roleId) continue;
          for (const key of keys) {
            const permId = permMap[key];
            if (!permId) continue;
            await db.insert(rolePermissions).values({ roleId, permissionId: permId, allowed: true }).onConflictDoNothing();
          }
        }
      }

      // 4. Seed Feature Definitions & Global Feature Settings
      for (const f of FEATURE_CATALOG) {
        await db.insert(featureDefinitions).values(f).onConflictDoNothing();
        await db
          .insert(globalFeatureSettings)
          .values({ featureKey: f.key, enabled: true })
          .onConflictDoNothing();
      }

      // 5. Seed Platform Settings
      const existingSettings = await db.select().from(platformSettings).limit(1);
      if (existingSettings.length === 0) {
        await db.insert(platformSettings).values({
          appName: 'Hisab Bondhu',
          appNameBn: 'হিসাব বন্ধু',
          logoUrl: '/icon.svg',
          defaultLanguage: 'en',
          defaultTheme: 'system',
          registrationOpen: true,
          maintenanceMode: false,
          notificationsEnabled: true,
        });
      }

      // 6. Seed Community Showcase Profiles & Initial Public Posts/Stories (Only if zero posts exist)
      const existingPosts = await db.select().from(posts).limit(1);
      if (existingPosts.length === 0 && roleMap.business_user) {
        const communitySeed = await db
          .insert(profiles)
          .values({
            uid: 'community_showcase_1',
            email: 'community@hisabbondhu.local',
            username: 'dhaka_craft_house',
            displayName: 'Tariq Mahmud',
            businessName: 'Dhaka Craft House',
            bio: 'Handloom textiles & small-business bookkeeping tips in Bangla and English.',
            avatarUrl: '/src/assets/images/avatar_founder_1796825070187.jpg',
            coverUrl: '/src/assets/images/cover_community_banner_1796825069032.jpg',
            accountType: 'business',
            roleId: roleMap.business_user,
            status: 'active',
            isVerified: true,
          })
          .onConflictDoNothing()
          .returning();

        const authorId =
          communitySeed[0]?.id ??
          (await db.select().from(profiles).where(eq(profiles.uid, 'community_showcase_1')).limit(1))[0]?.id;

        if (authorId) {
          await db
            .insert(userPreferences)
            .values({ userId: authorId, language: 'bn', theme: 'light' })
            .onConflictDoNothing();

          await db.insert(posts).values([
            {
              authorId,
              content:
                'আজকের দোকানের সব বিক্রয় ও বাকি আদায় হিসাব বন্ধুতে সুন্দরভাবে গুছিয়ে রাখলাম। প্রতিদিনের ক্যাশ ও ব্যাংক ব্যালেন্স একসাথে দেখা গেলে ব্যবসা পরিচালনা অনেক সহজ হয়!',
              mediaType: 'image',
              mediaUrl: '/src/assets/images/post_artisan_shop_1796825068812.jpg',
              visibility: 'public',
              likesCount: 14,
              commentsCount: 0,
              sharesCount: 2,
              repostsCount: 1,
            },
            {
              authorId,
              content:
                'Small business tip: Always separate personal expenses from shop inventory payables. Monthly P&L reports make supplier negotiations far clearer.',
              mediaType: 'image',
              mediaUrl: '/src/assets/images/hero_ledger_workspace_1796825068890.jpg',
              visibility: 'public',
              likesCount: 9,
              commentsCount: 0,
              sharesCount: 1,
              repostsCount: 0,
            },
          ]);

          const tomorrow = new Date(Date.now() + 24 * 60 * 60 * 1000);
          await db.insert(stories).values({
            authorId,
            mediaType: 'image',
            mediaUrl: '/src/assets/images/story_morning_coffee_1796825068046.jpg',
            caption: 'Morning ledger review & tea before opening the shop.',
            bgColor: '#065f46',
            expiresAt: tomorrow,
          });
        }
      }

      seeded = true;
    } catch (error) {
      seedPromise = null;
      console.error('Database seed failed:', error);
      throw new Error('Failed to initialize platform baseline data.', { cause: error });
    }
  })();

  return seedPromise;
}
