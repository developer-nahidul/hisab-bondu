import {
  boolean,
  index,
  integer,
  jsonb,
  numeric,
  pgTable,
  serial,
  text,
  timestamp,
  uniqueIndex,
} from 'drizzle-orm/pg-core';

// 1. Roles (System & Custom RBAC)
export const roles = pgTable('roles', {
  id: serial('id').primaryKey(),
  slug: text('slug').notNull().unique(),
  nameEn: text('name_en').notNull(),
  nameBn: text('name_bn').notNull(),
  description: text('description').default(''),
  isSystem: boolean('is_system').notNull().default(false),
  priority: integer('priority').notNull().default(10),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

// 2. Profiles (Linked to Firebase Auth UID)
export const profiles = pgTable(
  'profiles',
  {
    id: serial('id').primaryKey(),
    uid: text('uid').notNull().unique(),
    email: text('email').notNull(),
    username: text('username').notNull().unique(),
    displayName: text('display_name').notNull(),
    bio: text('bio').default(''),
    avatarUrl: text('avatar_url').default(''),
    coverUrl: text('cover_url').default(''),
    businessName: text('business_name').default(''),
    phone: text('phone').default(''),
    accountType: text('account_type').notNull().default('personal'), // 'personal' | 'business'
    roleId: integer('role_id')
      .references(() => roles.id)
      .notNull(),
    status: text('status').notNull().default('active'), // 'active' | 'suspended'
    isVerified: boolean('is_verified').notNull().default(false),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [
    index('profiles_email_idx').on(table.email),
    index('profiles_role_idx').on(table.roleId),
  ]
);

// 3. Permission Definitions
export const permissions = pgTable('permissions', {
  id: serial('id').primaryKey(),
  key: text('key').notNull().unique(),
  nameEn: text('name_en').notNull(),
  nameBn: text('name_bn').notNull(),
  category: text('category').notNull().default('general'),
  description: text('description').default(''),
});

// 4. Role Permissions Matrix
export const rolePermissions = pgTable(
  'role_permissions',
  {
    id: serial('id').primaryKey(),
    roleId: integer('role_id')
      .references(() => roles.id, { onDelete: 'cascade' })
      .notNull(),
    permissionId: integer('permission_id')
      .references(() => permissions.id, { onDelete: 'cascade' })
      .notNull(),
    allowed: boolean('allowed').notNull().default(true),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('role_perm_unique_idx').on(table.roleId, table.permissionId),
  ]
);

// 5. Individual User Special Permissions
export const userPermissions = pgTable(
  'user_permissions',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id')
      .references(() => profiles.id, { onDelete: 'cascade' })
      .notNull(),
    permissionKey: text('permission_key').notNull(),
    allowed: boolean('allowed').notNull().default(true),
    updatedBy: integer('updated_by').references(() => profiles.id),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('user_perm_unique_idx').on(table.userId, table.permissionKey),
  ]
);

// 6. Feature Definitions (Owner Feature Management)
export const featureDefinitions = pgTable('feature_definitions', {
  id: serial('id').primaryKey(),
  key: text('key').notNull().unique(),
  nameEn: text('name_en').notNull(),
  nameBn: text('name_bn').notNull(),
  category: text('category').notNull(), // 'accounting' | 'social' | 'core'
  descriptionEn: text('description_en').default(''),
  descriptionBn: text('description_bn').default(''),
  sortOrder: integer('sort_order').notNull().default(0),
});

// 7. Global Feature Settings
export const globalFeatureSettings = pgTable('global_feature_settings', {
  id: serial('id').primaryKey(),
  featureKey: text('feature_key')
    .references(() => featureDefinitions.key, { onDelete: 'cascade' })
    .notNull()
    .unique(),
  enabled: boolean('enabled').notNull().default(true),
  updatedBy: integer('updated_by').references(() => profiles.id),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

// 8. Individual User Feature Overrides
export const userFeatureSettings = pgTable(
  'user_feature_settings',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id')
      .references(() => profiles.id, { onDelete: 'cascade' })
      .notNull(),
    featureKey: text('feature_key')
      .references(() => featureDefinitions.key, { onDelete: 'cascade' })
      .notNull(),
    enabled: boolean('enabled').notNull().default(true),
    updatedBy: integer('updated_by').references(() => profiles.id),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('user_feature_unique_idx').on(table.userId, table.featureKey),
  ]
);

// 9. Platform Global Settings
export const platformSettings = pgTable('platform_settings', {
  id: serial('id').primaryKey(),
  appName: text('app_name').notNull().default('Hisab Bondhu'),
  appNameBn: text('app_name_bn').notNull().default('হিসাব বন্ধু'),
  logoUrl: text('logo_url').default('/icon.svg'),
  defaultLanguage: text('default_language').notNull().default('en'),
  defaultTheme: text('default_theme').notNull().default('system'),
  registrationOpen: boolean('registration_open').notNull().default(true),
  maintenanceMode: boolean('maintenance_mode').notNull().default(false),
  notificationsEnabled: boolean('notifications_enabled').notNull().default(true),
  updatedBy: integer('updated_by').references(() => profiles.id),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

// 10. User Preferences (Language & Theme Sync)
export const userPreferences = pgTable('user_preferences', {
  id: serial('id').primaryKey(),
  userId: integer('user_id')
    .references(() => profiles.id, { onDelete: 'cascade' })
    .notNull()
    .unique(),
  language: text('language').notNull().default('en'), // 'en' | 'bn'
  theme: text('theme').notNull().default('system'), // 'light' | 'dark' | 'system'
  emailNotifications: boolean('email_notifications').notNull().default(true),
  pushNotifications: boolean('push_notifications').notNull().default(true),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

// 11. Immutable Audit Logs
export const auditLogs = pgTable(
  'audit_logs',
  {
    id: serial('id').primaryKey(),
    actorId: integer('actor_id').references(() => profiles.id),
    actorEmail: text('actor_email').notNull(),
    action: text('action').notNull(),
    targetType: text('target_type').notNull(),
    targetId: text('target_id').notNull(),
    featureKey: text('feature_key').default(''),
    previousValue: jsonb('previous_value'),
    newValue: jsonb('new_value'),
    metadata: jsonb('metadata'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    index('audit_logs_created_idx').on(table.createdAt),
    index('audit_logs_actor_idx').on(table.actorId),
  ]
);

// 12. Cash & Bank Accounts
export const accounts = pgTable(
  'accounts',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id')
      .references(() => profiles.id, { onDelete: 'cascade' })
      .notNull(),
    name: text('name').notNull(),
    accountType: text('account_type').notNull().default('cash'), // 'cash' | 'bank' | 'mobile_wallet'
    balance: numeric('balance', { precision: 14, scale: 2 }).notNull().default('0'),
    currency: text('currency').notNull().default('BDT'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [index('accounts_user_idx').on(table.userId)]
);

// 13. Customers (Business Management & Due Tracking)
export const customers = pgTable(
  'customers',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id')
      .references(() => profiles.id, { onDelete: 'cascade' })
      .notNull(),
    name: text('name').notNull(),
    phone: text('phone').default(''),
    email: text('email').default(''),
    address: text('address').default(''),
    totalDue: numeric('total_due', { precision: 14, scale: 2 }).notNull().default('0'),
    notes: text('notes').default(''),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [index('customers_user_idx').on(table.userId)]
);

// 14. Suppliers (Payables Tracking)
export const suppliers = pgTable(
  'suppliers',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id')
      .references(() => profiles.id, { onDelete: 'cascade' })
      .notNull(),
    name: text('name').notNull(),
    phone: text('phone').default(''),
    email: text('email').default(''),
    address: text('address').default(''),
    totalPayable: numeric('total_payable', { precision: 14, scale: 2 }).notNull().default('0'),
    notes: text('notes').default(''),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [index('suppliers_user_idx').on(table.userId)]
);

// 15. Accounting Transactions (Private to userId)
export const transactions = pgTable(
  'transactions',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id')
      .references(() => profiles.id, { onDelete: 'cascade' })
      .notNull(),
    type: text('type').notNull(), // 'income' | 'expense' | 'receivable' | 'payable' | 'due_collection' | 'supplier_payment'
    scope: text('scope').notNull().default('business'), // 'personal' | 'business'
    category: text('category').notNull(),
    amount: numeric('amount', { precision: 14, scale: 2 }).notNull(),
    accountId: integer('account_id').references(() => accounts.id, { onDelete: 'set null' }),
    customerId: integer('customer_id').references(() => customers.id, { onDelete: 'set null' }),
    supplierId: integer('supplier_id').references(() => suppliers.id, { onDelete: 'set null' }),
    paymentMethod: text('payment_method').notNull().default('cash'),
    description: text('description').default(''),
    transactionDate: text('transaction_date').notNull(), // YYYY-MM-DD
    referenceNo: text('reference_no').default(''),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [
    index('transactions_user_date_idx').on(table.userId, table.transactionDate),
    index('transactions_customer_idx').on(table.customerId),
    index('transactions_supplier_idx').on(table.supplierId),
  ]
);

// 16. Social Posts
export const posts = pgTable(
  'posts',
  {
    id: serial('id').primaryKey(),
    authorId: integer('author_id')
      .references(() => profiles.id, { onDelete: 'cascade' })
      .notNull(),
    content: text('content').notNull().default(''),
    mediaType: text('media_type').notNull().default('text'), // 'text' | 'image' | 'video'
    mediaUrl: text('media_url').default(''),
    originalPostId: integer('original_post_id'),
    visibility: text('visibility').notNull().default('public'),
    likesCount: integer('likes_count').notNull().default(0),
    commentsCount: integer('comments_count').notNull().default(0),
    sharesCount: integer('shares_count').notNull().default(0),
    repostsCount: integer('reposts_count').notNull().default(0),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [
    index('posts_author_idx').on(table.authorId),
    index('posts_created_idx').on(table.createdAt),
  ]
);

// 17. Comments & Replies
export const comments = pgTable(
  'comments',
  {
    id: serial('id').primaryKey(),
    postId: integer('post_id')
      .references(() => posts.id, { onDelete: 'cascade' })
      .notNull(),
    authorId: integer('author_id')
      .references(() => profiles.id, { onDelete: 'cascade' })
      .notNull(),
    parentId: integer('parent_id'),
    content: text('content').notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [index('comments_post_idx').on(table.postId)]
);

// 18. Likes
export const likes = pgTable(
  'likes',
  {
    id: serial('id').primaryKey(),
    postId: integer('post_id')
      .references(() => posts.id, { onDelete: 'cascade' })
      .notNull(),
    userId: integer('user_id')
      .references(() => profiles.id, { onDelete: 'cascade' })
      .notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [uniqueIndex('likes_post_user_idx').on(table.postId, table.userId)]
);

// 19. Shares & Reposts
export const shares = pgTable(
  'shares',
  {
    id: serial('id').primaryKey(),
    postId: integer('post_id')
      .references(() => posts.id, { onDelete: 'cascade' })
      .notNull(),
    userId: integer('user_id')
      .references(() => profiles.id, { onDelete: 'cascade' })
      .notNull(),
    shareType: text('share_type').notNull().default('share'), // 'share' | 'copy_link' | 'repost'
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [index('shares_post_idx').on(table.postId)]
);

// 20. Saved Posts (Favorites)
export const savedPosts = pgTable(
  'saved_posts',
  {
    id: serial('id').primaryKey(),
    postId: integer('post_id')
      .references(() => posts.id, { onDelete: 'cascade' })
      .notNull(),
    userId: integer('user_id')
      .references(() => profiles.id, { onDelete: 'cascade' })
      .notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [uniqueIndex('saved_post_user_idx').on(table.postId, table.userId)]
);

// 21. Follows
export const follows = pgTable(
  'follows',
  {
    id: serial('id').primaryKey(),
    followerId: integer('follower_id')
      .references(() => profiles.id, { onDelete: 'cascade' })
      .notNull(),
    followingId: integer('following_id')
      .references(() => profiles.id, { onDelete: 'cascade' })
      .notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [uniqueIndex('follows_pair_idx').on(table.followerId, table.followingId)]
);

// 22. Stories (24-Hour Expiration)
export const stories = pgTable(
  'stories',
  {
    id: serial('id').primaryKey(),
    authorId: integer('author_id')
      .references(() => profiles.id, { onDelete: 'cascade' })
      .notNull(),
    mediaType: text('media_type').notNull().default('image'), // 'image' | 'video' | 'text'
    mediaUrl: text('media_url').default(''),
    caption: text('caption').default(''),
    bgColor: text('bg_color').default('#065f46'),
    expiresAt: timestamp('expires_at').notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [index('stories_expires_idx').on(table.expiresAt)]
);

// 23. Story Views
export const storyViews = pgTable(
  'story_views',
  {
    id: serial('id').primaryKey(),
    storyId: integer('story_id')
      .references(() => stories.id, { onDelete: 'cascade' })
      .notNull(),
    viewerId: integer('viewer_id')
      .references(() => profiles.id, { onDelete: 'cascade' })
      .notNull(),
    viewedAt: timestamp('viewed_at').defaultNow().notNull(),
  },
  (table) => [uniqueIndex('story_views_unique_idx').on(table.storyId, table.viewerId)]
);

// 24. Reels / Short Videos
export const reels = pgTable(
  'reels',
  {
    id: serial('id').primaryKey(),
    authorId: integer('author_id')
      .references(() => profiles.id, { onDelete: 'cascade' })
      .notNull(),
    caption: text('caption').default(''),
    videoUrl: text('video_url').notNull(),
    thumbnailUrl: text('thumbnail_url').default(''),
    durationSeconds: integer('duration_seconds').notNull().default(15),
    likesCount: integer('likes_count').notNull().default(0),
    viewsCount: integer('views_count').notNull().default(0),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [index('reels_created_idx').on(table.createdAt)]
);

// 25. Reel Likes
export const reelLikes = pgTable(
  'reel_likes',
  {
    id: serial('id').primaryKey(),
    reelId: integer('reel_id')
      .references(() => reels.id, { onDelete: 'cascade' })
      .notNull(),
    userId: integer('user_id')
      .references(() => profiles.id, { onDelete: 'cascade' })
      .notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [uniqueIndex('reel_likes_unique_idx').on(table.reelId, table.userId)]
);

// 26. Direct Messages (Controlled by 'messaging' feature toggle)
export const messages = pgTable(
  'messages',
  {
    id: serial('id').primaryKey(),
    senderId: integer('sender_id')
      .references(() => profiles.id, { onDelete: 'cascade' })
      .notNull(),
    receiverId: integer('receiver_id')
      .references(() => profiles.id, { onDelete: 'cascade' })
      .notNull(),
    content: text('content').notNull(),
    isRead: boolean('is_read').notNull().default(false),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    index('messages_pair_idx').on(table.senderId, table.receiverId),
  ]
);

// 27. Notifications
export const notifications = pgTable(
  'notifications',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id')
      .references(() => profiles.id, { onDelete: 'cascade' })
      .notNull(),
    actorId: integer('actor_id').references(() => profiles.id, { onDelete: 'set null' }),
    type: text('type').notNull(), // 'like' | 'comment' | 'follow' | 'repost' | 'message' | 'admin'
    titleEn: text('title_en').notNull(),
    titleBn: text('title_bn').notNull(),
    entityId: text('entity_id').default(''),
    isRead: boolean('is_read').notNull().default(false),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [index('notifications_user_idx').on(table.userId)]
);

// 28. Moderation Reports
export const moderationReports = pgTable(
  'moderation_reports',
  {
    id: serial('id').primaryKey(),
    reporterId: integer('reporter_id')
      .references(() => profiles.id, { onDelete: 'cascade' })
      .notNull(),
    targetType: text('target_type').notNull(), // 'post' | 'user' | 'comment' | 'reel'
    targetId: integer('target_id').notNull(),
    reason: text('reason').notNull(),
    status: text('status').notNull().default('pending'), // 'pending' | 'reviewed' | 'resolved' | 'dismissed'
    reviewedBy: integer('reviewed_by').references(() => profiles.id),
    resolutionNote: text('resolution_note').default(''),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [index('mod_reports_status_idx').on(table.status)]
);
