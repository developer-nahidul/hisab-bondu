import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { eq } from 'drizzle-orm';
import { Router, Response } from 'express';
import multer from 'multer';
import { z } from 'zod';
import { db } from '../../db/index.ts';
import {
  featureDefinitions,
  globalFeatureSettings,
  platformSettings,
  profiles,
  userPreferences,
} from '../../db/schema.ts';
import { ensureSeeded } from '../../db/seed.ts';
import { AuthRequest, optionalAuth, requireAuth } from '../../middleware/auth.ts';

const router = Router();

const UPLOADS_DIR = path.resolve(process.cwd(), 'uploads');
if (!fs.existsSync(UPLOADS_DIR)) {
  fs.mkdirSync(UPLOADS_DIR, { recursive: true });
}

const ALLOWED_MIME: Record<string, string> = {
  'image/jpeg': '.jpg',
  'image/png': '.png',
  'image/webp': '.webp',
  'image/gif': '.gif',
  'video/mp4': '.mp4',
  'video/webm': '.webm',
};

const storage = multer.diskStorage({
  destination: (_req, _file, cb) => {
    cb(null, UPLOADS_DIR);
  },
  filename: (_req, file, cb) => {
    const ext = ALLOWED_MIME[file.mimetype] || '.bin';
    const safeName = `${Date.now()}-${crypto.randomUUID()}${ext}`;
    cb(null, safeName);
  },
});

const upload = multer({
  storage,
  limits: { fileSize: 25 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    if (!ALLOWED_MIME[file.mimetype]) {
      return cb(new Error('Unsupported file type. Allowed: JPG, PNG, WebP, GIF, MP4, WebM.'));
    }
    cb(null, true);
  },
});

// Public + Authenticated Bootstrap (Platform metadata & global features)
router.get('/bootstrap', optionalAuth, async (req: AuthRequest, res: Response) => {
  try {
    await ensureSeeded();
    const [platform] = await db.select().from(platformSettings).limit(1);
    const defs = await db.select().from(featureDefinitions).orderBy(featureDefinitions.sortOrder);
    const globals = await db.select().from(globalFeatureSettings);

    const globalFeatures: Record<string, boolean> = {};
    for (const g of globals) globalFeatures[g.featureKey] = g.enabled;

    res.json({
      platform,
      featureDefinitions: defs,
      globalFeatures,
      auth: req.authContext || null,
    });
  } catch (error) {
    console.error('Bootstrap error:', error);
    res.status(500).json({ error: 'Failed to load application configuration.' });
  }
});

// Authenticated Current User Context
router.get('/me', requireAuth, async (req: AuthRequest, res: Response) => {
  res.json(req.authContext);
});

const updateProfileSchema = z.object({
  displayName: z.string().min(2).max(60),
  username: z
    .string()
    .min(3)
    .max(30)
    .regex(/^[a-zA-Z0-9_]+$/),
  bio: z.string().max(400).optional().default(''),
  businessName: z.string().max(100).optional().default(''),
  phone: z.string().max(30).optional().default(''),
  accountType: z.enum(['personal', 'business']).default('personal'),
  avatarUrl: z.string().max(500).optional(),
  coverUrl: z.string().max(500).optional(),
});

router.patch('/me/profile', requireAuth, async (req: AuthRequest, res: Response) => {
  const parsed = updateProfileSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: 'Invalid profile details.', details: parsed.error.flatten() });
  }

  try {
    const userId = req.authContext!.profile.id;
    const [updated] = await db
      .update(profiles)
      .set({
        displayName: parsed.data.displayName.trim(),
        username: parsed.data.username.trim().toLowerCase(),
        bio: parsed.data.bio.trim(),
        businessName: parsed.data.businessName.trim(),
        phone: parsed.data.phone.trim(),
        accountType: parsed.data.accountType,
        ...(parsed.data.avatarUrl !== undefined ? { avatarUrl: parsed.data.avatarUrl } : {}),
        ...(parsed.data.coverUrl !== undefined ? { coverUrl: parsed.data.coverUrl } : {}),
        updatedAt: new Date(),
      })
      .where(eq(profiles.id, userId))
      .returning();

    res.json(updated);
  } catch (error: any) {
    if (error?.code === '23505') {
      return res.status(409).json({ error: 'This username is already taken.' });
    }
    console.error('Update profile error:', error);
    res.status(500).json({ error: 'Failed to update profile.' });
  }
});

const prefSchema = z.object({
  language: z.enum(['en', 'bn']).optional(),
  theme: z.enum(['light', 'dark', 'system']).optional(),
  emailNotifications: z.boolean().optional(),
  pushNotifications: z.boolean().optional(),
});

router.patch('/me/preferences', requireAuth, async (req: AuthRequest, res: Response) => {
  const parsed = prefSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: 'Invalid preferences.' });

  try {
    const userId = req.authContext!.profile.id;
    const current = req.authContext!.preferences;

    const [updated] = await db
      .insert(userPreferences)
      .values({
        userId,
        language: parsed.data.language || current.language,
        theme: parsed.data.theme || current.theme,
        emailNotifications: parsed.data.emailNotifications ?? current.emailNotifications,
        pushNotifications: parsed.data.pushNotifications ?? current.pushNotifications,
        updatedAt: new Date(),
      })
      .onConflictDoUpdate({
        target: userPreferences.userId,
        set: {
          language: parsed.data.language || current.language,
          theme: parsed.data.theme || current.theme,
          emailNotifications: parsed.data.emailNotifications ?? current.emailNotifications,
          pushNotifications: parsed.data.pushNotifications ?? current.pushNotifications,
          updatedAt: new Date(),
        },
      })
      .returning();

    res.json(updated);
  } catch (error) {
    console.error('Preferences update error:', error);
    res.status(500).json({ error: 'Failed to save preferences.' });
  }
});

// Secure Media Upload Endpoint
router.post('/upload', requireAuth, (req: AuthRequest, res: Response) => {
  upload.single('file')(req, res, (err: any) => {
    if (err) {
      return res.status(400).json({ error: err.message || 'File upload failed.' });
    }
    if (!req.file) {
      return res.status(400).json({ error: 'No file provided.' });
    }

    const isVideo = req.file.mimetype.startsWith('video/');
    const ctx = req.authContext!;
    if (isVideo && (ctx.features.video_uploads === false || (!ctx.permissions['social.upload_video'] && ctx.role.slug !== 'owner'))) {
      // Remove uploaded video file immediately if user lacks permission
      const resolved = path.resolve(UPLOADS_DIR, req.file.filename);
      if (resolved.startsWith(UPLOADS_DIR + path.sep) && fs.existsSync(resolved)) {
        fs.unlinkSync(resolved);
      }
      return res.status(403).json({
        error: 'Video uploads are disabled for your account.',
        code: 'FEATURE_DISABLED',
        featureKey: 'video_uploads',
      });
    }

    res.status(201).json({
      url: `/uploads/${req.file.filename}`,
      mediaType: isVideo ? 'video' : 'image',
      mimeType: req.file.mimetype,
      size: req.file.size,
    });
  });
});

export default router;
