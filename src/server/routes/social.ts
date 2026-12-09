import { and, desc, eq, gt, ilike, inArray, or, sql } from 'drizzle-orm';
import { Router, Response } from 'express';
import { z } from 'zod';
import { db } from '../../db/index.ts';
import {
  comments,
  follows,
  globalFeatureSettings,
  likes,
  messages,
  moderationReports,
  notifications,
  posts,
  profiles,
  reelLikes,
  reels,
  savedPosts,
  shares,
  stories,
  storyViews,
} from '../../db/schema.ts';
import { ensureSeeded } from '../../db/seed.ts';
import { AuthRequest, optionalAuth, requireAuth, requireFeature } from '../../middleware/auth.ts';

const router = Router();

async function assertPublicSocialEnabled(): Promise<boolean> {
  await ensureSeeded();
  const rows = await db.select().from(globalFeatureSettings);
  const map: Record<string, boolean> = {};
  for (const r of rows) map[r.featureKey] = r.enabled;
  return map.social_module !== false;
}

const createPostSchema = z.object({
  content: z.string().max(4000).default(''),
  mediaType: z.enum(['text', 'image', 'video']).default('text'),
  mediaUrl: z.string().max(500).optional().default(''),
  visibility: z.enum(['public', 'followers']).default('public'),
});

// Public / Authenticated Feed
router.get('/feed', optionalAuth, async (req: AuthRequest, res: Response) => {
  try {
    const globalSocial = await assertPublicSocialEnabled();
    if (!globalSocial) {
      return res.status(403).json({
        error: 'Social networking is currently disabled by the platform owner.',
        code: 'FEATURE_DISABLED_GLOBALLY',
        featureKey: 'social_module',
      });
    }

    if (req.authContext && req.authContext.features.social_module === false) {
      return res.status(403).json({
        error: 'Your social networking access is currently disabled.',
        code: 'FEATURE_DISABLED_FOR_USER',
        featureKey: 'social_module',
      });
    }

    const viewerId = req.authContext?.profile.id || null;
    const filter = typeof req.query.filter === 'string' ? req.query.filter : 'all';
    const search = typeof req.query.search === 'string' ? req.query.search.trim() : '';

    let followingIds: number[] = [];
    if (viewerId) {
      const fRows = await db.select().from(follows).where(eq(follows.followerId, viewerId));
      followingIds = fRows.map((f) => f.followingId);
    }

    const conditions = [];
    if (filter === 'following' && viewerId) {
      const targetIds = [...followingIds, viewerId];
      conditions.push(inArray(posts.authorId, targetIds));
    }
    if (search) {
      conditions.push(ilike(posts.content, `%${search}%`));
    }

    const postRows = await db
      .select({
        id: posts.id,
        authorId: posts.authorId,
        content: posts.content,
        mediaType: posts.mediaType,
        mediaUrl: posts.mediaUrl,
        originalPostId: posts.originalPostId,
        visibility: posts.visibility,
        likesCount: posts.likesCount,
        commentsCount: posts.commentsCount,
        sharesCount: posts.sharesCount,
        repostsCount: posts.repostsCount,
        createdAt: posts.createdAt,
        authorName: profiles.displayName,
        authorUsername: profiles.username,
        authorAvatar: profiles.avatarUrl,
        authorBusiness: profiles.businessName,
        authorVerified: profiles.isVerified,
      })
      .from(posts)
      .innerJoin(profiles, eq(posts.authorId, profiles.id))
      .where(conditions.length > 0 ? and(...conditions) : undefined)
      .orderBy(desc(posts.createdAt))
      .limit(50);

    let likedSet = new Set<number>();
    let savedSet = new Set<number>();
    if (viewerId && postRows.length > 0) {
      const postIds = postRows.map((p) => p.id);
      const userLikes = await db
        .select()
        .from(likes)
        .where(and(eq(likes.userId, viewerId), inArray(likes.postId, postIds)));
      likedSet = new Set(userLikes.map((l) => l.postId));

      const userSaves = await db
        .select()
        .from(savedPosts)
        .where(and(eq(savedPosts.userId, viewerId), inArray(savedPosts.postId, postIds)));
      savedSet = new Set(userSaves.map((s) => s.postId));
    }

    // Fetch original posts for reposts
    const originalIds = postRows.map((p) => p.originalPostId).filter((id): id is number => Boolean(id));
    const originalsMap = new Map<number, any>();
    if (originalIds.length > 0) {
      const origRows = await db
        .select({
          id: posts.id,
          content: posts.content,
          mediaType: posts.mediaType,
          mediaUrl: posts.mediaUrl,
          createdAt: posts.createdAt,
          authorName: profiles.displayName,
          authorUsername: profiles.username,
          authorAvatar: profiles.avatarUrl,
        })
        .from(posts)
        .innerJoin(profiles, eq(posts.authorId, profiles.id))
        .where(inArray(posts.id, originalIds));
      for (const o of origRows) originalsMap.set(o.id, o);
    }

    const enriched = postRows.map((p) => ({
      ...p,
      isLiked: likedSet.has(p.id),
      isSaved: savedSet.has(p.id),
      isFollowingAuthor: followingIds.includes(p.authorId),
      originalPost: p.originalPostId ? originalsMap.get(p.originalPostId) || null : null,
    }));

    res.json(enriched);
  } catch (error) {
    console.error('Social feed error:', error);
    res.status(500).json({ error: 'Failed to load feed.' });
  }
});

// Create Post
router.post('/posts', requireAuth, requireFeature('social_module', 'social.access'), requireFeature('posts', 'social.post'), async (req: AuthRequest, res: Response) => {
  const parsed = createPostSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: 'Invalid post payload.' });
  if (!parsed.data.content.trim() && !parsed.data.mediaUrl) {
    return res.status(400).json({ error: 'Post content or media is required.' });
  }

  const ctx = req.authContext!;
  if (parsed.data.mediaType === 'video' && ctx.features.video_uploads === false) {
    return res.status(403).json({
      error: 'Video uploads are disabled.',
      code: 'FEATURE_DISABLED',
      featureKey: 'video_uploads',
    });
  }

  try {
    const [created] = await db
      .insert(posts)
      .values({
        authorId: ctx.profile.id,
        content: parsed.data.content.trim(),
        mediaType: parsed.data.mediaType,
        mediaUrl: parsed.data.mediaUrl,
        visibility: parsed.data.visibility,
      })
      .returning();
    res.status(201).json(created);
  } catch (error) {
    console.error('Create post error:', error);
    res.status(500).json({ error: 'Failed to publish post.' });
  }
});

// Delete Post
router.delete('/posts/:id', requireAuth, async (req: AuthRequest, res: Response) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id)) return res.status(400).json({ error: 'Invalid post ID.' });
  try {
    const ctx = req.authContext!;
    const [existing] = await db.select().from(posts).where(eq(posts.id, id)).limit(1);
    if (!existing) return res.status(404).json({ error: 'Post not found.' });

    const isAdminOrMod = ctx.role.slug === 'owner' || ctx.role.slug === 'admin' || ctx.role.slug === 'moderator';
    if (existing.authorId !== ctx.profile.id && !isAdminOrMod) {
      return res.status(403).json({ error: 'You cannot delete this post.' });
    }

    await db.delete(posts).where(eq(posts.id, id));
    res.json({ ok: true });
  } catch (error) {
    console.error('Delete post error:', error);
    res.status(500).json({ error: 'Failed to delete post.' });
  }
});

// Like / Unlike Post
router.post('/posts/:id/like', requireAuth, requireFeature('social_module'), requireFeature('likes'), async (req: AuthRequest, res: Response) => {
  const postId = Number(req.params.id);
  if (!Number.isInteger(postId)) return res.status(400).json({ error: 'Invalid post ID.' });
  try {
    const userId = req.authContext!.profile.id;
    const [post] = await db.select().from(posts).where(eq(posts.id, postId)).limit(1);
    if (!post) return res.status(404).json({ error: 'Post not found.' });

    const existing = await db
      .select()
      .from(likes)
      .where(and(eq(likes.postId, postId), eq(likes.userId, userId)))
      .limit(1);

    let liked = false;
    if (existing.length > 0) {
      await db.delete(likes).where(eq(likes.id, existing[0].id));
      await db
        .update(posts)
        .set({ likesCount: sql`GREATEST(0, ${posts.likesCount} - 1)` })
        .where(eq(posts.id, postId));
      liked = false;
    } else {
      await db.insert(likes).values({ postId, userId }).onConflictDoNothing();
      await db.update(posts).set({ likesCount: sql`${posts.likesCount} + 1` }).where(eq(posts.id, postId));
      liked = true;

      if (post.authorId !== userId) {
        await db.insert(notifications).values({
          userId: post.authorId,
          actorId: userId,
          type: 'like',
          titleEn: `${req.authContext!.profile.displayName} liked your post`,
          titleBn: `${req.authContext!.profile.displayName} আপনার পোস্টে লাইক দিয়েছেন`,
          entityId: String(postId),
        });
      }
    }

    res.json({ liked });
  } catch (error) {
    console.error('Like toggle error:', error);
    res.status(500).json({ error: 'Failed to update like.' });
  }
});

// Comments & Replies
router.get('/posts/:id/comments', optionalAuth, async (req: AuthRequest, res: Response) => {
  const postId = Number(req.params.id);
  if (!Number.isInteger(postId)) return res.status(400).json({ error: 'Invalid post ID.' });
  try {
    const globalSocial = await assertPublicSocialEnabled();
    if (!globalSocial) return res.status(403).json({ error: 'Social module disabled.', code: 'FEATURE_DISABLED' });

    const rows = await db
      .select({
        id: comments.id,
        postId: comments.postId,
        authorId: comments.authorId,
        parentId: comments.parentId,
        content: comments.content,
        createdAt: comments.createdAt,
        authorName: profiles.displayName,
        authorUsername: profiles.username,
        authorAvatar: profiles.avatarUrl,
      })
      .from(comments)
      .innerJoin(profiles, eq(comments.authorId, profiles.id))
      .where(eq(comments.postId, postId))
      .orderBy(comments.createdAt);

    res.json(rows);
  } catch (error) {
    console.error('Comments fetch error:', error);
    res.status(500).json({ error: 'Failed to load comments.' });
  }
});

router.post('/posts/:id/comments', requireAuth, requireFeature('social_module'), requireFeature('comments'), async (req: AuthRequest, res: Response) => {
  const postId = Number(req.params.id);
  if (!Number.isInteger(postId)) return res.status(400).json({ error: 'Invalid post ID.' });
  const content = typeof req.body?.content === 'string' ? req.body.content.trim() : '';
  const parentId = req.body?.parentId ? Number(req.body.parentId) : null;
  if (!content || content.length > 1500) return res.status(400).json({ error: 'Valid comment required.' });

  try {
    const userId = req.authContext!.profile.id;
    const [post] = await db.select().from(posts).where(eq(posts.id, postId)).limit(1);
    if (!post) return res.status(404).json({ error: 'Post not found.' });

    const [created] = await db
      .insert(comments)
      .values({ postId, authorId: userId, parentId, content })
      .returning();

    await db.update(posts).set({ commentsCount: sql`${posts.commentsCount} + 1` }).where(eq(posts.id, postId));

    if (post.authorId !== userId) {
      await db.insert(notifications).values({
        userId: post.authorId,
        actorId: userId,
        type: 'comment',
        titleEn: `${req.authContext!.profile.displayName} commented on your post`,
        titleBn: `${req.authContext!.profile.displayName} আপনার পোস্টে মন্তব্য করেছেন`,
        entityId: String(postId),
      });
    }

    res.status(201).json({
      ...created,
      authorName: req.authContext!.profile.displayName,
      authorUsername: req.authContext!.profile.username,
      authorAvatar: req.authContext!.profile.avatarUrl,
    });
  } catch (error) {
    console.error('Create comment error:', error);
    res.status(500).json({ error: 'Failed to post comment.' });
  }
});

// Share / Copy Link / Repost
router.post('/posts/:id/share', requireAuth, requireFeature('social_module'), requireFeature('sharing'), async (req: AuthRequest, res: Response) => {
  const postId = Number(req.params.id);
  if (!Number.isInteger(postId)) return res.status(400).json({ error: 'Invalid post ID.' });
  const shareType = ['share', 'copy_link', 'repost'].includes(req.body?.shareType) ? req.body.shareType : 'share';
  const note = typeof req.body?.content === 'string' ? req.body.content.trim() : '';

  try {
    const userId = req.authContext!.profile.id;
    const [targetPost] = await db.select().from(posts).where(eq(posts.id, postId)).limit(1);
    if (!targetPost) return res.status(404).json({ error: 'Post not found.' });

    await db.insert(shares).values({ postId, userId, shareType });

    if (shareType === 'repost') {
      await db.insert(posts).values({
        authorId: userId,
        content: note || '',
        mediaType: 'text',
        originalPostId: targetPost.originalPostId || targetPost.id,
        visibility: 'public',
      });
      await db.update(posts).set({ repostsCount: sql`${posts.repostsCount} + 1` }).where(eq(posts.id, postId));
    } else {
      await db.update(posts).set({ sharesCount: sql`${posts.sharesCount} + 1` }).where(eq(posts.id, postId));
    }

    res.json({ ok: true, shareType });
  } catch (error) {
    console.error('Share error:', error);
    res.status(500).json({ error: 'Failed to process share.' });
  }
});

// Save / Unsave Post
router.post('/posts/:id/save', requireAuth, requireFeature('social_module'), requireFeature('sharing'), async (req: AuthRequest, res: Response) => {
  const postId = Number(req.params.id);
  if (!Number.isInteger(postId)) return res.status(400).json({ error: 'Invalid post ID.' });
  try {
    const userId = req.authContext!.profile.id;
    const existing = await db
      .select()
      .from(savedPosts)
      .where(and(eq(savedPosts.postId, postId), eq(savedPosts.userId, userId)))
      .limit(1);
    if (existing.length > 0) {
      await db.delete(savedPosts).where(eq(savedPosts.id, existing[0].id));
      return res.json({ saved: false });
    }
    await db.insert(savedPosts).values({ postId, userId }).onConflictDoNothing();
    res.json({ saved: true });
  } catch (error) {
    console.error('Save post error:', error);
    res.status(500).json({ error: 'Failed to save post.' });
  }
});

router.get('/saved', requireAuth, requireFeature('social_module'), requireFeature('sharing'), async (req: AuthRequest, res: Response) => {
  try {
    const userId = req.authContext!.profile.id;
    const rows = await db
      .select({
        id: posts.id,
        authorId: posts.authorId,
        content: posts.content,
        mediaType: posts.mediaType,
        mediaUrl: posts.mediaUrl,
        likesCount: posts.likesCount,
        commentsCount: posts.commentsCount,
        sharesCount: posts.sharesCount,
        repostsCount: posts.repostsCount,
        createdAt: posts.createdAt,
        authorName: profiles.displayName,
        authorUsername: profiles.username,
        authorAvatar: profiles.avatarUrl,
      })
      .from(savedPosts)
      .innerJoin(posts, eq(savedPosts.postId, posts.id))
      .innerJoin(profiles, eq(posts.authorId, profiles.id))
      .where(eq(savedPosts.userId, userId))
      .orderBy(desc(savedPosts.createdAt));

    res.json(rows.map((r) => ({ ...r, isSaved: true })));
  } catch (error) {
    console.error('Saved posts error:', error);
    res.status(500).json({ error: 'Failed to load saved posts.' });
  }
});

// Stories (24h expiration)
router.get('/stories', optionalAuth, async (req: AuthRequest, res: Response) => {
  try {
    const globalSocial = await assertPublicSocialEnabled();
    if (!globalSocial) return res.status(403).json({ error: 'Social module disabled.', code: 'FEATURE_DISABLED' });
    if (req.authContext && req.authContext.features.stories === false) {
      return res.status(403).json({ error: 'Stories are disabled.', code: 'FEATURE_DISABLED', featureKey: 'stories' });
    }

    const rows = await db
      .select({
        id: stories.id,
        authorId: stories.authorId,
        mediaType: stories.mediaType,
        mediaUrl: stories.mediaUrl,
        caption: stories.caption,
        bgColor: stories.bgColor,
        expiresAt: stories.expiresAt,
        createdAt: stories.createdAt,
        authorName: profiles.displayName,
        authorUsername: profiles.username,
        authorAvatar: profiles.avatarUrl,
      })
      .from(stories)
      .innerJoin(profiles, eq(stories.authorId, profiles.id))
      .where(gt(stories.expiresAt, new Date()))
      .orderBy(desc(stories.createdAt));

    res.json(rows);
  } catch (error) {
    console.error('Stories fetch error:', error);
    res.status(500).json({ error: 'Failed to load stories.' });
  }
});

router.post('/stories', requireAuth, requireFeature('social_module'), requireFeature('stories'), async (req: AuthRequest, res: Response) => {
  const mediaType = ['image', 'video', 'text'].includes(req.body?.mediaType) ? req.body.mediaType : 'text';
  const mediaUrl = typeof req.body?.mediaUrl === 'string' ? req.body.mediaUrl : '';
  const caption = typeof req.body?.caption === 'string' ? req.body.caption.trim().slice(0, 300) : '';
  const bgColor = typeof req.body?.bgColor === 'string' ? req.body.bgColor : '#065f46';

  if (mediaType === 'video' && req.authContext!.features.video_uploads === false) {
    return res.status(403).json({ error: 'Video uploads are disabled.', code: 'FEATURE_DISABLED', featureKey: 'video_uploads' });
  }
  if (!caption && !mediaUrl) return res.status(400).json({ error: 'Caption or media required for story.' });

  try {
    const expiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000);
    const [created] = await db
      .insert(stories)
      .values({
        authorId: req.authContext!.profile.id,
        mediaType,
        mediaUrl,
        caption,
        bgColor,
        expiresAt,
      })
      .returning();
    res.status(201).json(created);
  } catch (error) {
    console.error('Create story error:', error);
    res.status(500).json({ error: 'Failed to create story.' });
  }
});

router.post('/stories/:id/view', requireAuth, requireFeature('stories'), async (req: AuthRequest, res: Response) => {
  const storyId = Number(req.params.id);
  if (!Number.isInteger(storyId)) return res.status(400).json({ error: 'Invalid story ID.' });
  try {
    await db
      .insert(storyViews)
      .values({ storyId, viewerId: req.authContext!.profile.id })
      .onConflictDoNothing();
    const views = await db
      .select({
        viewerId: storyViews.viewerId,
        viewedAt: storyViews.viewedAt,
        displayName: profiles.displayName,
        username: profiles.username,
        avatarUrl: profiles.avatarUrl,
      })
      .from(storyViews)
      .innerJoin(profiles, eq(storyViews.viewerId, profiles.id))
      .where(eq(storyViews.storyId, storyId));
    res.json({ count: views.length, viewers: views });
  } catch (error) {
    console.error('Story view error:', error);
    res.status(500).json({ error: 'Failed to record story view.' });
  }
});

// Reels / Short Videos
router.get('/reels', optionalAuth, async (req: AuthRequest, res: Response) => {
  try {
    const globalSocial = await assertPublicSocialEnabled();
    if (!globalSocial) return res.status(403).json({ error: 'Social module disabled.', code: 'FEATURE_DISABLED' });
    if (req.authContext && req.authContext.features.reels === false) {
      return res.status(403).json({ error: 'Reels are disabled.', code: 'FEATURE_DISABLED', featureKey: 'reels' });
    }

    const rows = await db
      .select({
        id: reels.id,
        authorId: reels.authorId,
        caption: reels.caption,
        videoUrl: reels.videoUrl,
        thumbnailUrl: reels.thumbnailUrl,
        durationSeconds: reels.durationSeconds,
        likesCount: reels.likesCount,
        viewsCount: reels.viewsCount,
        createdAt: reels.createdAt,
        authorName: profiles.displayName,
        authorUsername: profiles.username,
        authorAvatar: profiles.avatarUrl,
      })
      .from(reels)
      .innerJoin(profiles, eq(reels.authorId, profiles.id))
      .orderBy(desc(reels.createdAt))
      .limit(30);

    res.json(rows);
  } catch (error) {
    console.error('Reels fetch error:', error);
    res.status(500).json({ error: 'Failed to load reels.' });
  }
});

router.post('/reels', requireAuth, requireFeature('social_module'), requireFeature('reels'), requireFeature('video_uploads', 'social.upload_video'), async (req: AuthRequest, res: Response) => {
  const videoUrl = typeof req.body?.videoUrl === 'string' ? req.body.videoUrl.trim() : '';
  const caption = typeof req.body?.caption === 'string' ? req.body.caption.trim().slice(0, 400) : '';
  if (!videoUrl) return res.status(400).json({ error: 'Video URL is required for a reel.' });

  try {
    const [created] = await db
      .insert(reels)
      .values({
        authorId: req.authContext!.profile.id,
        caption,
        videoUrl,
        thumbnailUrl: req.body?.thumbnailUrl || '',
        durationSeconds: Number(req.body?.durationSeconds) || 15,
      })
      .returning();
    res.status(201).json(created);
  } catch (error) {
    console.error('Create reel error:', error);
    res.status(500).json({ error: 'Failed to publish reel.' });
  }
});

router.post('/reels/:id/like', requireAuth, requireFeature('reels'), requireFeature('likes'), async (req: AuthRequest, res: Response) => {
  const reelId = Number(req.params.id);
  if (!Number.isInteger(reelId)) return res.status(400).json({ error: 'Invalid reel ID.' });
  try {
    const userId = req.authContext!.profile.id;
    const existing = await db
      .select()
      .from(reelLikes)
      .where(and(eq(reelLikes.reelId, reelId), eq(reelLikes.userId, userId)))
      .limit(1);
    if (existing.length > 0) {
      await db.delete(reelLikes).where(eq(reelLikes.id, existing[0].id));
      await db.update(reels).set({ likesCount: sql`GREATEST(0, ${reels.likesCount} - 1)` }).where(eq(reels.id, reelId));
      return res.json({ liked: false });
    }
    await db.insert(reelLikes).values({ reelId, userId }).onConflictDoNothing();
    await db.update(reels).set({ likesCount: sql`${reels.likesCount} + 1` }).where(eq(reels.id, reelId));
    res.json({ liked: true });
  } catch (error) {
    console.error('Reel like error:', error);
    res.status(500).json({ error: 'Failed to update reel like.' });
  }
});

// Follow / Unfollow + Followers & Following Lists
router.post('/follow/:targetUserId', requireAuth, requireFeature('social_module'), async (req: AuthRequest, res: Response) => {
  const targetUserId = Number(req.params.targetUserId);
  const followerId = req.authContext!.profile.id;
  if (!Number.isInteger(targetUserId) || targetUserId === followerId) {
    return res.status(400).json({ error: 'Invalid follow target.' });
  }
  try {
    const existing = await db
      .select()
      .from(follows)
      .where(and(eq(follows.followerId, followerId), eq(follows.followingId, targetUserId)))
      .limit(1);
    if (existing.length > 0) {
      await db.delete(follows).where(eq(follows.id, existing[0].id));
      return res.json({ following: false });
    }
    await db.insert(follows).values({ followerId, followingId: targetUserId }).onConflictDoNothing();
    await db.insert(notifications).values({
      userId: targetUserId,
      actorId: followerId,
      type: 'follow',
      titleEn: `${req.authContext!.profile.displayName} started following you`,
      titleBn: `${req.authContext!.profile.displayName} আপনাকে ফলো করেছেন`,
      entityId: String(followerId),
    });
    res.json({ following: true });
  } catch (error) {
    console.error('Follow toggle error:', error);
    res.status(500).json({ error: 'Failed to update follow status.' });
  }
});

// Public User Profile + Posts + Followers/Following (No private accounting data!)
router.get('/users/:username', optionalAuth, async (req: AuthRequest, res: Response) => {
  try {
    const username = String(req.params.username);
    const [target] = await db
      .select({
        id: profiles.id,
        username: profiles.username,
        displayName: profiles.displayName,
        bio: profiles.bio,
        avatarUrl: profiles.avatarUrl,
        coverUrl: profiles.coverUrl,
        businessName: profiles.businessName,
        accountType: profiles.accountType,
        isVerified: profiles.isVerified,
        createdAt: profiles.createdAt,
      })
      .from(profiles)
      .where(eq(profiles.username, username))
      .limit(1);

    if (!target) return res.status(404).json({ error: 'Profile not found.' });

    const followerRows = await db
      .select({
        id: profiles.id,
        username: profiles.username,
        displayName: profiles.displayName,
        avatarUrl: profiles.avatarUrl,
      })
      .from(follows)
      .innerJoin(profiles, eq(follows.followerId, profiles.id))
      .where(eq(follows.followingId, target.id));

    const followingRows = await db
      .select({
        id: profiles.id,
        username: profiles.username,
        displayName: profiles.displayName,
        avatarUrl: profiles.avatarUrl,
      })
      .from(follows)
      .innerJoin(profiles, eq(follows.followingId, profiles.id))
      .where(eq(follows.followerId, target.id));

    const userPosts = await db
      .select()
      .from(posts)
      .where(eq(posts.authorId, target.id))
      .orderBy(desc(posts.createdAt))
      .limit(30);

    const viewerId = req.authContext?.profile.id;
    const isFollowing = viewerId ? followerRows.some((f) => f.id === viewerId) : false;

    res.json({
      profile: target,
      followers: followerRows,
      following: followingRows,
      posts: userPosts.map((p) => ({
        ...p,
        authorName: target.displayName,
        authorUsername: target.username,
        authorAvatar: target.avatarUrl,
      })),
      isFollowing,
    });
  } catch (error) {
    console.error('Public profile fetch error:', error);
    res.status(500).json({ error: 'Failed to load profile.' });
  }
});

// Search Users & Posts
router.get('/search', requireAuth, requireFeature('user_search'), async (req: AuthRequest, res: Response) => {
  const q = typeof req.query.q === 'string' ? req.query.q.trim() : '';
  if (!q) return res.json({ users: [], posts: [] });
  try {
    const users = await db
      .select({
        id: profiles.id,
        username: profiles.username,
        displayName: profiles.displayName,
        businessName: profiles.businessName,
        avatarUrl: profiles.avatarUrl,
        bio: profiles.bio,
        isVerified: profiles.isVerified,
      })
      .from(profiles)
      .where(
        and(
          eq(profiles.status, 'active'),
          or(
            ilike(profiles.displayName, `%${q}%`),
            ilike(profiles.username, `%${q}%`),
            ilike(profiles.businessName, `%${q}%`)
          )!
        )
      )
      .limit(20);

    const matchingPosts = await db
      .select({
        id: posts.id,
        content: posts.content,
        mediaType: posts.mediaType,
        mediaUrl: posts.mediaUrl,
        createdAt: posts.createdAt,
        authorName: profiles.displayName,
        authorUsername: profiles.username,
        authorAvatar: profiles.avatarUrl,
      })
      .from(posts)
      .innerJoin(profiles, eq(posts.authorId, profiles.id))
      .where(ilike(posts.content, `%${q}%`))
      .orderBy(desc(posts.createdAt))
      .limit(20);

    res.json({ users, posts: matchingPosts });
  } catch (error) {
    console.error('Search error:', error);
    res.status(500).json({ error: 'Search failed.' });
  }
});

// Direct Messaging (gated by 'messaging')
router.get('/conversations', requireAuth, requireFeature('social_module'), requireFeature('messaging', 'social.message'), async (req: AuthRequest, res: Response) => {
  try {
    const userId = req.authContext!.profile.id;
    const members = await db
      .select({
        id: profiles.id,
        username: profiles.username,
        displayName: profiles.displayName,
        avatarUrl: profiles.avatarUrl,
        businessName: profiles.businessName,
      })
      .from(profiles)
      .where(and(eq(profiles.status, 'active'), sql`${profiles.id} != ${userId}`))
      .limit(30);
    res.json(members);
  } catch (error) {
    console.error('Conversations fetch error:', error);
    res.status(500).json({ error: 'Failed to load contacts.' });
  }
});

router.get('/messages/:peerId', requireAuth, requireFeature('social_module'), requireFeature('messaging', 'social.message'), async (req: AuthRequest, res: Response) => {
  const peerId = Number(req.params.peerId);
  if (!Number.isInteger(peerId)) return res.status(400).json({ error: 'Invalid user ID.' });
  try {
    const userId = req.authContext!.profile.id;
    const rows = await db
      .select()
      .from(messages)
      .where(
        or(
          and(eq(messages.senderId, userId), eq(messages.receiverId, peerId)),
          and(eq(messages.senderId, peerId), eq(messages.receiverId, userId))
        )!
      )
      .orderBy(messages.createdAt);

    await db
      .update(messages)
      .set({ isRead: true })
      .where(and(eq(messages.senderId, peerId), eq(messages.receiverId, userId), eq(messages.isRead, false)));

    res.json(rows);
  } catch (error) {
    console.error('Messages fetch error:', error);
    res.status(500).json({ error: 'Failed to load messages.' });
  }
});

router.post('/messages', requireAuth, requireFeature('social_module'), requireFeature('messaging', 'social.message'), async (req: AuthRequest, res: Response) => {
  const receiverId = Number(req.body?.receiverId);
  const content = typeof req.body?.content === 'string' ? req.body.content.trim() : '';
  if (!Number.isInteger(receiverId) || !content || content.length > 2000) {
    return res.status(400).json({ error: 'Invalid message.' });
  }
  try {
    const userId = req.authContext!.profile.id;
    const [created] = await db
      .insert(messages)
      .values({ senderId: userId, receiverId, content })
      .returning();

    await db.insert(notifications).values({
      userId: receiverId,
      actorId: userId,
      type: 'message',
      titleEn: `New message from ${req.authContext!.profile.displayName}`,
      titleBn: `${req.authContext!.profile.displayName} আপনাকে বার্তা পাঠিয়েছেন`,
      entityId: String(userId),
    });

    res.status(201).json(created);
  } catch (error) {
    console.error('Send message error:', error);
    res.status(500).json({ error: 'Failed to send message.' });
  }
});

// Notifications
router.get('/notifications', requireAuth, requireFeature('notifications'), async (req: AuthRequest, res: Response) => {
  try {
    const userId = req.authContext!.profile.id;
    const rows = await db
      .select()
      .from(notifications)
      .where(eq(notifications.userId, userId))
      .orderBy(desc(notifications.createdAt))
      .limit(40);
    res.json(rows);
  } catch (error) {
    console.error('Notifications fetch error:', error);
    res.status(500).json({ error: 'Failed to load notifications.' });
  }
});

router.post('/notifications/read', requireAuth, requireFeature('notifications'), async (req: AuthRequest, res: Response) => {
  try {
    const userId = req.authContext!.profile.id;
    await db.update(notifications).set({ isRead: true }).where(eq(notifications.userId, userId));
    res.json({ ok: true });
  } catch (error) {
    console.error('Notifications read error:', error);
    res.status(500).json({ error: 'Failed to mark notifications read.' });
  }
});

// Submit Moderation Report
router.post('/reports', requireAuth, async (req: AuthRequest, res: Response) => {
  const targetType = ['post', 'user', 'comment', 'reel'].includes(req.body?.targetType) ? req.body.targetType : null;
  const targetId = Number(req.body?.targetId);
  const reason = typeof req.body?.reason === 'string' ? req.body.reason.trim().slice(0, 500) : '';
  if (!targetType || !Number.isInteger(targetId) || !reason) {
    return res.status(400).json({ error: 'Valid report reason and target required.' });
  }
  try {
    const [created] = await db
      .insert(moderationReports)
      .values({
        reporterId: req.authContext!.profile.id,
        targetType,
        targetId,
        reason,
      })
      .returning();
    res.status(201).json(created);
  } catch (error) {
    console.error('Report submit error:', error);
    res.status(500).json({ error: 'Failed to submit report.' });
  }
});

export default router;
