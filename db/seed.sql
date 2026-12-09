-- Idempotent SQL Seed Reference for Hisab Bondhu (হিসাব বন্ধু)

INSERT INTO roles (slug, name_en, name_bn, is_system, priority) VALUES
  ('owner', 'Owner / Super Admin', 'মালিক / সুপার অ্যাডমিন', TRUE, 100),
  ('admin', 'Admin', 'অ্যাডমিন', TRUE, 80),
  ('moderator', 'Moderator', 'মডারেটর', TRUE, 60),
  ('business_user', 'Business User', 'ব্যবসায়িক ব্যবহারকারী', TRUE, 40),
  ('personal_user', 'Personal User', 'ব্যক্তিগত ব্যবহারকারী', TRUE, 30),
  ('standard_user', 'Standard User', 'সাধারণ ব্যবহারকারী', TRUE, 20)
ON CONFLICT (slug) DO NOTHING;

INSERT INTO feature_definitions (key, name_en, name_bn, category, sort_order) VALUES
  ('accounting_module', 'Accounting Module', 'হিসাবরক্ষণ মডিউল', 'accounting', 1),
  ('income_tracking', 'Income Tracking', 'আয় সংরক্ষণ', 'accounting', 2),
  ('expense_tracking', 'Expense Tracking', 'ব্যয় সংরক্ষণ', 'accounting', 3),
  ('customer_management', 'Customer Management', 'গ্রাহক ব্যবস্থাপনা', 'accounting', 4),
  ('supplier_management', 'Supplier Management', 'সরবরাহকারী ব্যবস্থাপনা', 'accounting', 5),
  ('reports', 'Financial Reports & Export', 'আর্থিক প্রতিবেদন ও এক্সপোর্ট', 'accounting', 6),
  ('social_module', 'Social Networking', 'সামাজিক যোগাযোগ মডিউল', 'social', 7),
  ('posts', 'Posts', 'পোস্ট', 'social', 8),
  ('comments', 'Comments & Replies', 'মন্তব্য ও উত্তর', 'social', 9),
  ('likes', 'Likes', 'লাইক', 'social', 10),
  ('sharing', 'Sharing & Reposts', 'শেয়ার ও রিপোস্ট', 'social', 11),
  ('stories', 'Stories (24h)', 'স্টোরি (২৪ ঘণ্টা)', 'social', 12),
  ('reels', 'Reels / Short Videos', 'রিলস / শর্ট ভিডিও', 'social', 13),
  ('video_uploads', 'Video Uploads', 'ভিডিও আপলোড', 'social', 14),
  ('messaging', 'Direct Messaging', 'সরাসরি বার্তা', 'social', 15),
  ('notifications', 'Notifications', 'বিজ্ঞপ্তি', 'core', 16),
  ('user_search', 'User & Post Search', 'ব্যবহারকারী ও পোস্ট অনুসন্ধান', 'core', 17)
ON CONFLICT (key) DO NOTHING;

INSERT INTO global_feature_settings (feature_key, enabled)
SELECT key, TRUE FROM feature_definitions
ON CONFLICT (feature_key) DO NOTHING;
