import {
  Bookmark,
  Check,
  Copy,
  Film,
  Flag,
  Heart,
  Image as ImageIcon,
  MessageCircle,
  Plus,
  Repeat2,
  Search,
  Send,
  Share2,
  Trash2,
  UserCheck,
  UserPlus,
  Video,
  X,
} from 'lucide-react';
import React, { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useAuth } from '../contexts/AuthContext';

interface PostItem {
  id: number;
  authorId: number;
  content: string;
  mediaType: 'text' | 'image' | 'video';
  mediaUrl: string;
  originalPostId: number | null;
  likesCount: number;
  commentsCount: number;
  sharesCount: number;
  repostsCount: number;
  createdAt: string;
  authorName: string;
  authorUsername: string;
  authorAvatar: string;
  authorBusiness: string;
  authorVerified: boolean;
  isLiked?: boolean;
  isSaved?: boolean;
  isFollowingAuthor?: boolean;
  originalPost?: {
    id: number;
    content: string;
    mediaType: string;
    mediaUrl: string;
    authorName: string;
    authorUsername: string;
    authorAvatar: string;
  } | null;
}

interface StoryItem {
  id: number;
  authorId: number;
  mediaType: 'image' | 'video' | 'text';
  mediaUrl: string;
  caption: string;
  bgColor: string;
  expiresAt: string;
  authorName: string;
  authorUsername: string;
  authorAvatar: string;
}

interface ReelItem {
  id: number;
  authorId: number;
  caption: string;
  videoUrl: string;
  likesCount: number;
  viewsCount: number;
  authorName: string;
  authorUsername: string;
  authorAvatar: string;
}

interface CommentItem {
  id: number;
  postId: number;
  authorId: number;
  parentId: number | null;
  content: string;
  createdAt: string;
  authorName: string;
  authorUsername: string;
  authorAvatar: string;
}

export const SocialModule: React.FC<{ onRequireSignIn?: () => void }> = ({ onRequireSignIn }) => {
  const { t } = useTranslation();
  const { session, apiFetch, hasFeature, hasPermission, isAdmin } = useAuth();

  const [tab, setTab] = useState<'all' | 'following' | 'saved' | 'reels'>('all');
  const [posts, setPosts] = useState<PostItem[]>([]);
  const [stories, setStories] = useState<StoryItem[]>([]);
  const [reels, setReels] = useState<ReelItem[]>([]);
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState<{ users: any[]; posts: any[] } | null>(null);
  const [loading, setLoading] = useState(true);
  const [toast, setToast] = useState<string | null>(null);

  // Composer state
  const [composerText, setComposerText] = useState('');
  const [composerMediaUrl, setComposerMediaUrl] = useState('');
  const [composerMediaType, setComposerMediaType] = useState<'text' | 'image' | 'video'>('text');
  const [uploading, setUploading] = useState(false);

  // Comments Drawer
  const [activeCommentsPostId, setActiveCommentsPostId] = useState<number | null>(null);
  const [commentsList, setCommentsList] = useState<CommentItem[]>([]);
  const [commentInput, setCommentInput] = useState('');
  const [replyToId, setReplyToId] = useState<number | null>(null);

  // Story Viewer & Creator
  const [viewingStory, setViewingStory] = useState<StoryItem | null>(null);
  const [storyViewers, setStoryViewers] = useState<any[]>([]);
  const [showStoryModal, setShowStoryModal] = useState(false);
  const [storyForm, setStoryForm] = useState({ caption: '', mediaUrl: '', mediaType: 'text' as 'text' | 'image' | 'video', bgColor: '#065f46' });

  // Reel Creator
  const [showReelModal, setShowReelModal] = useState(false);
  const [reelForm, setReelForm] = useState({ caption: '', videoUrl: '' });

  // Public Profile Modal
  const [viewingProfile, setViewingProfile] = useState<any | null>(null);

  // Report Modal
  const [reportingPostId, setReportingPostId] = useState<number | null>(null);
  const [reportReason, setReportReason] = useState('');

  const showToast = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(null), 2600);
  };

  const loadFeed = useCallback(async () => {
    setLoading(true);
    try {
      if (tab === 'saved' && session) {
        const saved = await apiFetch<PostItem[]>('/api/social/saved');
        setPosts(saved);
      } else if (tab === 'reels' && hasFeature('reels')) {
        const reelRows = await apiFetch<ReelItem[]>('/api/social/reels');
        setReels(reelRows);
      } else {
        const qs = tab === 'following' ? '?filter=following' : '';
        const feedRows = await apiFetch<PostItem[]>(`/api/social/feed${qs}`);
        setPosts(feedRows);
      }

      if (hasFeature('stories')) {
        const storyRows = await apiFetch<StoryItem[]>('/api/social/stories');
        setStories(storyRows);
      }
    } catch (err: any) {
      console.error('Feed load error:', err);
    } finally {
      setLoading(false);
    }
  }, [apiFetch, tab, session, hasFeature]);

  useEffect(() => {
    loadFeed();
  }, [loadFeed]);

  const handleSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!searchQuery.trim()) {
      setSearchResults(null);
      return;
    }
    if (!session) {
      onRequireSignIn?.();
      return;
    }
    try {
      const res = await apiFetch<{ users: any[]; posts: any[] }>(`/api/social/search?q=${encodeURIComponent(searchQuery.trim())}`);
      setSearchResults(res);
    } catch (err: any) {
      showToast(err?.message || 'Search failed.');
    }
  };

  const handleFileUpload = async (file: File, target: 'post' | 'story' | 'reel') => {
    if (!session) {
      onRequireSignIn?.();
      return;
    }
    setUploading(true);
    try {
      const fd = new FormData();
      fd.append('file', file);
      const res = await apiFetch<{ url: string; mediaType: 'image' | 'video' }>('/api/upload', {
        method: 'POST',
        body: fd,
      });
      if (target === 'post') {
        setComposerMediaUrl(res.url);
        setComposerMediaType(res.mediaType);
      } else if (target === 'story') {
        setStoryForm((prev) => ({ ...prev, mediaUrl: res.url, mediaType: res.mediaType }));
      } else {
        setReelForm((prev) => ({ ...prev, videoUrl: res.url }));
      }
    } catch (err: any) {
      showToast(err?.message || 'Upload failed.');
    } finally {
      setUploading(false);
    }
  };

  const publishPost = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!session) {
      onRequireSignIn?.();
      return;
    }
    if (!composerText.trim() && !composerMediaUrl) return;
    try {
      await apiFetch('/api/social/posts', {
        method: 'POST',
        body: JSON.stringify({
          content: composerText.trim(),
          mediaType: composerMediaUrl ? composerMediaType : 'text',
          mediaUrl: composerMediaUrl,
        }),
      });
      setComposerText('');
      setComposerMediaUrl('');
      setComposerMediaType('text');
      await loadFeed();
    } catch (err: any) {
      showToast(err?.message || 'Could not publish post.');
    }
  };

  const toggleLike = async (postId: number) => {
    if (!session) return onRequireSignIn?.();
    try {
      const res = await apiFetch<{ liked: boolean }>(`/api/social/posts/${postId}/like`, { method: 'POST' });
      setPosts((prev) =>
        prev.map((p) =>
          p.id === postId
            ? { ...p, isLiked: res.liked, likesCount: Math.max(0, p.likesCount + (res.liked ? 1 : -1)) }
            : p
        )
      );
    } catch (err: any) {
      showToast(err?.message || 'Action unavailable.');
    }
  };

  const openComments = async (postId: number) => {
    if (activeCommentsPostId === postId) {
      setActiveCommentsPostId(null);
      return;
    }
    setActiveCommentsPostId(postId);
    setReplyToId(null);
    try {
      const rows = await apiFetch<CommentItem[]>(`/api/social/posts/${postId}/comments`);
      setCommentsList(rows);
    } catch {
      setCommentsList([]);
    }
  };

  const submitComment = async (e: React.FormEvent, postId: number) => {
    e.preventDefault();
    if (!session) return onRequireSignIn?.();
    if (!commentInput.trim()) return;
    try {
      const created = await apiFetch<CommentItem>(`/api/social/posts/${postId}/comments`, {
        method: 'POST',
        body: JSON.stringify({ content: commentInput.trim(), parentId: replyToId }),
      });
      setCommentsList((prev) => [...prev, created]);
      setCommentInput('');
      setReplyToId(null);
      setPosts((prev) => prev.map((p) => (p.id === postId ? { ...p, commentsCount: p.commentsCount + 1 } : p)));
    } catch (err: any) {
      showToast(err?.message || 'Could not post comment.');
    }
  };

  const handleShare = async (postId: number, shareType: 'copy_link' | 'repost' | 'share') => {
    if (shareType === 'copy_link') {
      const url = `${window.location.origin}/?post=${postId}`;
      await navigator.clipboard?.writeText(url).catch(() => {});
      showToast(t('social.linkCopied'));
    }
    if (!session) {
      if (shareType !== 'copy_link') onRequireSignIn?.();
      return;
    }
    try {
      await apiFetch(`/api/social/posts/${postId}/share`, {
        method: 'POST',
        body: JSON.stringify({ shareType }),
      });
      if (shareType === 'repost') {
        await loadFeed();
      } else {
        setPosts((prev) => prev.map((p) => (p.id === postId ? { ...p, sharesCount: p.sharesCount + 1 } : p)));
      }
    } catch (err: any) {
      showToast(err?.message || 'Share failed.');
    }
  };

  const toggleSave = async (postId: number) => {
    if (!session) return onRequireSignIn?.();
    try {
      const res = await apiFetch<{ saved: boolean }>(`/api/social/posts/${postId}/save`, { method: 'POST' });
      setPosts((prev) => prev.map((p) => (p.id === postId ? { ...p, isSaved: res.saved } : p)));
    } catch (err: any) {
      showToast(err?.message || 'Could not save post.');
    }
  };

  const toggleFollow = async (targetUserId: number) => {
    if (!session) return onRequireSignIn?.();
    try {
      const res = await apiFetch<{ following: boolean }>(`/api/social/follow/${targetUserId}`, { method: 'POST' });
      setPosts((prev) => prev.map((p) => (p.authorId === targetUserId ? { ...p, isFollowingAuthor: res.following } : p)));
      if (viewingProfile?.profile?.id === targetUserId) {
        openPublicProfile(viewingProfile.profile.username);
      }
    } catch (err: any) {
      showToast(err?.message || 'Follow action failed.');
    }
  };

  const openPublicProfile = async (username: string) => {
    try {
      const data = await apiFetch(`/api/social/users/${encodeURIComponent(username)}`);
      setViewingProfile(data);
    } catch (err: any) {
      showToast(err?.message || 'Could not load profile.');
    }
  };

  const openStory = async (story: StoryItem) => {
    setViewingStory(story);
    setStoryViewers([]);
    if (session) {
      try {
        const res = await apiFetch<{ viewers: any[] }>(`/api/social/stories/${story.id}/view`, { method: 'POST' });
        setStoryViewers(res.viewers || []);
      } catch {
        // Ignore view logging failure
      }
    }
  };

  const publishStory = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiFetch('/api/social/stories', {
        method: 'POST',
        body: JSON.stringify(storyForm),
      });
      setShowStoryModal(false);
      setStoryForm({ caption: '', mediaUrl: '', mediaType: 'text', bgColor: '#065f46' });
      await loadFeed();
    } catch (err: any) {
      showToast(err?.message || 'Failed to publish story.');
    }
  };

  const publishReel = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiFetch('/api/social/reels', {
        method: 'POST',
        body: JSON.stringify(reelForm),
      });
      setShowReelModal(false);
      setReelForm({ caption: '', videoUrl: '' });
      setTab('reels');
      await loadFeed();
    } catch (err: any) {
      showToast(err?.message || 'Failed to publish reel.');
    }
  };

  const submitReport = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!reportingPostId || !reportReason.trim()) return;
    try {
      await apiFetch('/api/social/reports', {
        method: 'POST',
        body: JSON.stringify({ targetType: 'post', targetId: reportingPostId, reason: reportReason.trim() }),
      });
      setReportingPostId(null);
      setReportReason('');
      showToast('Report submitted for review.');
    } catch (err: any) {
      showToast(err?.message || 'Failed to submit report.');
    }
  };

  return (
    <div className="max-w-3xl mx-auto space-y-6">
      {toast && (
        <div className="fixed top-20 right-4 z-50 rounded-xl bg-slate-900 dark:bg-white text-white dark:text-slate-900 px-4 py-2.5 text-xs font-semibold shadow-lg">
          {toast}
        </div>
      )}

      {/* Top Search & Tabs */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="inline-flex items-center rounded-lg bg-slate-100 dark:bg-slate-800/80 p-1 overflow-x-auto">
          <button
            onClick={() => setTab('all')}
            className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              tab === 'all' ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm' : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            {t('social.feedAll')}
          </button>
          {session && (
            <button
              onClick={() => setTab('following')}
              className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                tab === 'following' ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm' : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              {t('social.feedFollowing')}
            </button>
          )}
          {session && hasFeature('sharing') && (
            <button
              onClick={() => setTab('saved')}
              className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                tab === 'saved' ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm' : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              {t('social.feedSaved')}
            </button>
          )}
          {hasFeature('reels') && (
            <button
              onClick={() => setTab('reels')}
              className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                tab === 'reels' ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm' : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              {t('social.feedReels')}
            </button>
          )}
        </div>

        {hasFeature('user_search') && (
          <form onSubmit={handleSearch} className="relative flex-1 sm:max-w-xs">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              value={searchQuery}
              onChange={(e) => {
                setSearchQuery(e.target.value);
                if (!e.target.value.trim()) setSearchResults(null);
              }}
              placeholder={t('social.searchPlaceholder')}
              className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 pl-9 pr-3 py-1.5 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-emerald-600"
            />
          </form>
        )}
      </div>

      {/* Search Results Drawer */}
      {searchResults && (
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-xs font-semibold text-slate-500 uppercase tracking-wider">{t('app.search')}</h3>
            <button onClick={() => setSearchResults(null)} className="text-xs text-slate-500 cursor-pointer">
              <X className="w-4 h-4" />
            </button>
          </div>
          {searchResults.users.length > 0 && (
            <div className="space-y-2">
              {searchResults.users.map((u) => (
                <button
                  key={u.id}
                  onClick={() => openPublicProfile(u.username)}
                  className="w-full flex items-center gap-3 p-2 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-800 text-left cursor-pointer"
                >
                  <img
                    src={u.avatarUrl || '/src/assets/images/avatar_founder_1796825070187.jpg'}
                    alt={u.displayName}
                    referrerPolicy="no-referrer"
                    className="w-9 h-9 rounded-full object-cover"
                  />
                  <div>
                    <p className="text-sm font-semibold text-slate-900 dark:text-white">{u.displayName}</p>
                    <p className="text-xs text-slate-500">
                      @{u.username} {u.businessName ? `· ${u.businessName}` : ''}
                    </p>
                  </div>
                </button>
              ))}
            </div>
          )}
          {searchResults.users.length === 0 && searchResults.posts.length === 0 && (
            <p className="text-sm text-slate-500">{t('social.noPosts')}</p>
          )}
        </div>
      )}

      {/* Stories Strip (24h expiration) */}
      {hasFeature('stories') && tab !== 'reels' && (
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
          <div className="flex items-center justify-between mb-3">
            <h2 className="text-xs font-semibold text-slate-500 dark:text-slate-400">{t('social.storiesTitle')}</h2>
          </div>
          <div className="flex items-center gap-3 overflow-x-auto pb-1">
            {session && hasPermission('social.post') && (
              <button
                onClick={() => setShowStoryModal(true)}
                className="flex flex-col items-center gap-1.5 shrink-0 cursor-pointer group"
              >
                <div className="w-16 h-16 rounded-2xl border-2 border-dashed border-emerald-600/60 dark:border-emerald-500/60 flex items-center justify-center bg-emerald-50/60 dark:bg-emerald-950/30 group-hover:bg-emerald-100/70 transition-colors">
                  <Plus className="w-5 h-5 text-emerald-700 dark:text-emerald-400" />
                </div>
                <span className="text-xs font-medium text-slate-700 dark:text-slate-300 max-w-[68px] truncate">
                  {t('social.addStory')}
                </span>
              </button>
            )}

            {stories.map((st) => (
              <button
                key={st.id}
                onClick={() => openStory(st)}
                className="flex flex-col items-center gap-1.5 shrink-0 cursor-pointer"
              >
                <div className="w-16 h-16 rounded-2xl p-0.5 ring-2 ring-emerald-600 overflow-hidden bg-slate-100 dark:bg-slate-800">
                  {st.mediaUrl && st.mediaType === 'image' ? (
                    <img src={st.mediaUrl} alt={st.authorName} referrerPolicy="no-referrer" className="w-full h-full object-cover rounded-[14px]" />
                  ) : (
                    <div
                      className="w-full h-full rounded-[14px] flex items-center justify-center p-1 text-[10px] font-semibold text-white text-center leading-tight"
                      style={{ backgroundColor: st.bgColor || '#065f46' }}
                    >
                      {st.caption.slice(0, 20)}
                    </div>
                  )}
                </div>
                <span className="text-xs text-slate-700 dark:text-slate-300 max-w-[68px] truncate">{st.authorName}</span>
              </button>
            ))}
          </div>
        </div>
      )}

      {/* REELS TAB */}
      {tab === 'reels' && hasFeature('reels') ? (
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-bold text-slate-900 dark:text-white">{t('social.reelsTitle')}</h2>
            {session && hasFeature('video_uploads') && hasPermission('social.upload_video') && (
              <button
                onClick={() => setShowReelModal(true)}
                className="inline-flex items-center gap-2 rounded-lg bg-emerald-700 px-3.5 py-2 text-xs font-semibold text-white hover:bg-emerald-800 cursor-pointer"
              >
                <Film className="w-4 h-4" />
                <span>{t('social.addReel')}</span>
              </button>
            )}
          </div>

          {reels.length === 0 ? (
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-10 text-center text-sm text-slate-500">
              {t('social.noPosts')}
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              {reels.map((r) => (
                <div key={r.id} className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-black overflow-hidden relative">
                  <video src={r.videoUrl} controls playsInline className="w-full aspect-[9/14] object-cover bg-slate-950" />
                  <div className="p-4 bg-white dark:bg-slate-900 flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-slate-900 dark:text-white truncate">{r.authorName}</p>
                      <p className="text-xs text-slate-500 truncate">{r.caption}</p>
                    </div>
                    {hasFeature('likes') && (
                      <button
                        onClick={async () => {
                          if (!session) return onRequireSignIn?.();
                          const res = await apiFetch<{ liked: boolean }>(`/api/social/reels/${r.id}/like`, { method: 'POST' });
                          setReels((prev) =>
                            prev.map((x) =>
                              x.id === r.id ? { ...x, likesCount: Math.max(0, x.likesCount + (res.liked ? 1 : -1)) } : x
                            )
                          );
                        }}
                        className="inline-flex items-center gap-1.5 text-xs font-semibold text-rose-600 cursor-pointer shrink-0"
                      >
                        <Heart className="w-4 h-4" />
                        <span className="tabular-nums">{r.likesCount}</span>
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      ) : (
        <>
          {/* Post Composer */}
          {session && hasFeature('posts') && hasPermission('social.post') && tab !== 'saved' && (
            <form
              onSubmit={publishPost}
              className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-3"
            >
              <div className="flex items-start gap-3">
                <img
                  src={session.profile.avatarUrl || '/src/assets/images/avatar_founder_1796825070187.jpg'}
                  alt={session.profile.displayName}
                  referrerPolicy="no-referrer"
                  className="w-10 h-10 rounded-full object-cover shrink-0"
                />
                <textarea
                  rows={3}
                  value={composerText}
                  onChange={(e) => setComposerText(e.target.value)}
                  placeholder={t('social.composerPlaceholder')}
                  className="w-full resize-none rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 p-3 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-emerald-600"
                />
              </div>

              {composerMediaUrl && (
                <div className="relative rounded-xl overflow-hidden border border-slate-200 dark:border-slate-700">
                  {composerMediaType === 'video' ? (
                    <video src={composerMediaUrl} controls className="w-full max-h-72 bg-black" />
                  ) : (
                    <img src={composerMediaUrl} alt="Upload preview" referrerPolicy="no-referrer" className="w-full max-h-72 object-cover" />
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      setComposerMediaUrl('');
                      setComposerMediaType('text');
                    }}
                    className="absolute top-2 right-2 rounded-full bg-black/70 p-1.5 text-white cursor-pointer"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              )}

              <div className="flex items-center justify-between pt-1">
                <div className="flex items-center gap-2">
                  <label className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-700 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer">
                    <ImageIcon className="w-4 h-4 text-emerald-700" />
                    <span>{t('social.uploadImage')}</span>
                    <input
                      type="file"
                      accept="image/jpeg,image/png,image/webp,image/gif"
                      className="hidden"
                      onChange={(e) => e.target.files?.[0] && handleFileUpload(e.target.files[0], 'post')}
                    />
                  </label>

                  {hasFeature('video_uploads') && hasPermission('social.upload_video') && (
                    <label className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-700 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer">
                      <Video className="w-4 h-4 text-sky-600" />
                      <span>{t('social.uploadVideo')}</span>
                      <input
                        type="file"
                        accept="video/mp4,video/webm"
                        className="hidden"
                        onChange={(e) => e.target.files?.[0] && handleFileUpload(e.target.files[0], 'post')}
                      />
                    </label>
                  )}
                </div>

                <button
                  type="submit"
                  disabled={uploading || (!composerText.trim() && !composerMediaUrl)}
                  className="inline-flex items-center gap-2 rounded-lg bg-emerald-700 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-800 disabled:opacity-50 cursor-pointer"
                >
                  <Send className="w-3.5 h-3.5" />
                  <span>{uploading ? t('app.loading') : t('social.publishPost')}</span>
                </button>
              </div>
            </form>
          )}

          {/* Feed Posts */}
          {loading ? (
            <div className="space-y-4">
              {[1, 2].map((n) => (
                <div key={n} className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 h-44 animate-pulse" />
              ))}
            </div>
          ) : posts.length === 0 ? (
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-10 text-center text-sm text-slate-500 dark:text-slate-400">
              {t('social.noPosts')}
            </div>
          ) : (
            <div className="space-y-4">
              {posts.map((post) => (
                <article
                  key={post.id}
                  className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3"
                >
                  {/* Author Header */}
                  <div className="flex items-start justify-between gap-3">
                    <button
                      onClick={() => openPublicProfile(post.authorUsername)}
                      className="flex items-center gap-3 text-left cursor-pointer"
                    >
                      <img
                        src={post.authorAvatar || '/src/assets/images/avatar_founder_1796825070187.jpg'}
                        alt={post.authorName}
                        referrerPolicy="no-referrer"
                        className="w-10 h-10 rounded-full object-cover shrink-0"
                      />
                      <div>
                        <div className="flex items-center gap-1.5">
                          <span className="text-sm font-semibold text-slate-900 dark:text-white hover:underline">
                            {post.authorName}
                          </span>
                          {post.authorVerified && <Check className="w-3.5 h-3.5 text-emerald-600" />}
                        </div>
                        <p className="text-xs text-slate-500 dark:text-slate-400">
                          @{post.authorUsername}
                          {post.authorBusiness ? ` · ${post.authorBusiness}` : ''}
                          {' · '}
                          {new Date(post.createdAt).toLocaleDateString()}
                        </p>
                      </div>
                    </button>

                    <div className="flex items-center gap-2 shrink-0">
                      {session && post.authorId !== session.profile.id && (
                        <button
                          onClick={() => toggleFollow(post.authorId)}
                          className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-semibold transition-colors cursor-pointer ${
                            post.isFollowingAuthor
                              ? 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300'
                              : 'bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-400'
                          }`}
                        >
                          {post.isFollowingAuthor ? <UserCheck className="w-3.5 h-3.5" /> : <UserPlus className="w-3.5 h-3.5" />}
                          <span>{post.isFollowingAuthor ? t('social.following') : t('social.follow')}</span>
                        </button>
                      )}

                      {session && (post.authorId === session.profile.id || isAdmin) && (
                        <button
                          onClick={async () => {
                            await apiFetch(`/api/social/posts/${post.id}`, { method: 'DELETE' });
                            setPosts((prev) => prev.filter((x) => x.id !== post.id));
                          }}
                          className="p-1.5 text-slate-400 hover:text-rose-600 cursor-pointer"
                          aria-label={t('app.delete')}
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      )}
                    </div>
                  </div>

                  {/* Body Text (Never auto-translated) */}
                  {post.content && (
                    <p className="text-[15px] leading-relaxed text-slate-800 dark:text-slate-200 whitespace-pre-wrap">
                      {post.content}
                    </p>
                  )}

                  {/* Repost Embed */}
                  {post.originalPost && (
                    <div className="rounded-xl border border-slate-200 dark:border-slate-700/80 bg-slate-50 dark:bg-slate-950/60 p-3.5 space-y-2">
                      <p className="text-xs text-slate-500">
                        {t('social.repostedFrom')} @{post.originalPost.authorUsername}
                      </p>
                      <p className="text-sm text-slate-800 dark:text-slate-200">{post.originalPost.content}</p>
                      {post.originalPost.mediaUrl && post.originalPost.mediaType === 'image' && (
                        <img
                          src={post.originalPost.mediaUrl}
                          alt="Repost media"
                          referrerPolicy="no-referrer"
                          className="w-full max-h-64 object-cover rounded-lg"
                        />
                      )}
                    </div>
                  )}

                  {/* Media Attachment */}
                  {post.mediaUrl && (
                    <div className="rounded-xl overflow-hidden border border-slate-200 dark:border-slate-800 bg-slate-100 dark:bg-slate-950">
                      {post.mediaType === 'video' ? (
                        <video src={post.mediaUrl} controls playsInline className="w-full max-h-96 bg-black" />
                      ) : (
                        <img
                          src={post.mediaUrl}
                          alt="Post visual"
                          referrerPolicy="no-referrer"
                          className="w-full max-h-[420px] object-cover"
                        />
                      )}
                    </div>
                  )}

                  {/* Action Bar */}
                  <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100 dark:border-slate-800/80 text-xs">
                    <div className="flex items-center gap-4">
                      {hasFeature('likes') && (
                        <button
                          onClick={() => toggleLike(post.id)}
                          className={`inline-flex items-center gap-1.5 font-medium cursor-pointer ${
                            post.isLiked ? 'text-rose-600' : 'text-slate-600 dark:text-slate-400 hover:text-rose-600'
                          }`}
                        >
                          <Heart className={`w-4 h-4 ${post.isLiked ? 'fill-current' : ''}`} />
                          <span className="tabular-nums">{post.likesCount}</span>
                        </button>
                      )}

                      {hasFeature('comments') && (
                        <button
                          onClick={() => openComments(post.id)}
                          className="inline-flex items-center gap-1.5 font-medium text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white cursor-pointer"
                        >
                          <MessageCircle className="w-4 h-4" />
                          <span className="tabular-nums">{post.commentsCount}</span>
                        </button>
                      )}

                      {hasFeature('sharing') && (
                        <>
                          <button
                            onClick={() => handleShare(post.id, 'repost')}
                            className="inline-flex items-center gap-1.5 font-medium text-slate-600 dark:text-slate-400 hover:text-emerald-700 cursor-pointer"
                          >
                            <Repeat2 className="w-4 h-4" />
                            <span className="tabular-nums">{post.repostsCount}</span>
                          </button>
                          <button
                            onClick={() => handleShare(post.id, 'copy_link')}
                            className="inline-flex items-center gap-1.5 font-medium text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white cursor-pointer"
                            title={t('social.copyLink')}
                          >
                            <Copy className="w-3.5 h-3.5" />
                            <span>{t('social.copyLink')}</span>
                          </button>
                          <button
                            onClick={() => handleShare(post.id, 'share')}
                            className="inline-flex items-center gap-1.5 font-medium text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white cursor-pointer"
                          >
                            <Share2 className="w-3.5 h-3.5" />
                            <span className="tabular-nums">{post.sharesCount}</span>
                          </button>
                        </>
                      )}
                    </div>

                    <div className="flex items-center gap-3">
                      {hasFeature('sharing') && (
                        <button
                          onClick={() => toggleSave(post.id)}
                          className={`inline-flex items-center gap-1 font-medium cursor-pointer ${
                            post.isSaved ? 'text-emerald-700 dark:text-emerald-400' : 'text-slate-500 hover:text-slate-900 dark:hover:text-white'
                          }`}
                        >
                          <Bookmark className={`w-4 h-4 ${post.isSaved ? 'fill-current' : ''}`} />
                          <span>{post.isSaved ? t('social.savedPost') : t('social.savePost')}</span>
                        </button>
                      )}
                      {session && (
                        <button
                          onClick={() => setReportingPostId(post.id)}
                          className="text-slate-400 hover:text-amber-600 cursor-pointer"
                          title={t('social.report')}
                        >
                          <Flag className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>

                  {/* Comments Drawer */}
                  {activeCommentsPostId === post.id && hasFeature('comments') && (
                    <div className="pt-3 border-t border-slate-100 dark:border-slate-800 space-y-3">
                      {commentsList.map((c) => (
                        <div key={c.id} className={`flex items-start gap-2.5 text-sm ${c.parentId ? 'ml-7' : ''}`}>
                          <img
                            src={c.authorAvatar || '/src/assets/images/avatar_founder_1796825070187.jpg'}
                            alt={c.authorName}
                            referrerPolicy="no-referrer"
                            className="w-7 h-7 rounded-full object-cover shrink-0 mt-0.5"
                          />
                          <div className="flex-1 rounded-lg bg-slate-50 dark:bg-slate-800/60 px-3 py-2">
                            <div className="flex items-center justify-between">
                              <span className="text-xs font-semibold text-slate-900 dark:text-white">{c.authorName}</span>
                              {session && (
                                <button
                                  onClick={() => setReplyToId(c.id)}
                                  className="text-[11px] font-medium text-emerald-700 dark:text-emerald-400 cursor-pointer"
                                >
                                  {t('social.reply')}
                                </button>
                              )}
                            </div>
                            <p className="mt-0.5 text-xs text-slate-700 dark:text-slate-200">{c.content}</p>
                          </div>
                        </div>
                      ))}

                      {session && (
                        <form onSubmit={(e) => submitComment(e, post.id)} className="flex items-center gap-2">
                          <input
                            value={commentInput}
                            onChange={(e) => setCommentInput(e.target.value)}
                            placeholder={replyToId ? `${t('social.reply')}...` : t('social.writeComment')}
                            className="flex-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-1.5 text-xs text-slate-900 dark:text-white"
                          />
                          <button
                            type="submit"
                            className="rounded-lg bg-emerald-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-800 cursor-pointer"
                          >
                            {t('social.send')}
                          </button>
                        </form>
                      )}
                    </div>
                  )}
                </article>
              ))}
            </div>
          )}
        </>
      )}

      {/* STORY VIEWER MODAL */}
      {viewingStory && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm">
          <div className="w-full max-w-sm rounded-2xl overflow-hidden bg-slate-900 text-white relative">
            <div className="flex items-center justify-between p-4 bg-gradient-to-b from-black/70 to-transparent absolute top-0 left-0 right-0 z-10">
              <div className="flex items-center gap-2.5">
                <img
                  src={viewingStory.authorAvatar || '/src/assets/images/avatar_founder_1796825070187.jpg'}
                  alt={viewingStory.authorName}
                  referrerPolicy="no-referrer"
                  className="w-8 h-8 rounded-full object-cover"
                />
                <span className="text-xs font-semibold">{viewingStory.authorName}</span>
              </div>
              <button onClick={() => setViewingStory(null)} className="p-1.5 rounded-full bg-black/40 cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>

            {viewingStory.mediaUrl && viewingStory.mediaType === 'video' ? (
              <video src={viewingStory.mediaUrl} controls autoPlay className="w-full aspect-[9/16] object-cover" />
            ) : viewingStory.mediaUrl ? (
              <img src={viewingStory.mediaUrl} alt={viewingStory.caption} referrerPolicy="no-referrer" className="w-full aspect-[9/16] object-cover" />
            ) : (
              <div
                className="w-full aspect-[9/16] flex items-center justify-center p-8 text-center text-lg font-bold"
                style={{ backgroundColor: viewingStory.bgColor || '#065f46' }}
              >
                {viewingStory.caption}
              </div>
            )}

            <div className="p-4 bg-slate-950/90 space-y-1">
              {viewingStory.caption && viewingStory.mediaUrl && <p className="text-sm">{viewingStory.caption}</p>}
              <p className="text-xs text-slate-400">
                {storyViewers.length} {t('social.viewsCount')}
              </p>
            </div>
          </div>
        </div>
      )}

      {/* CREATE STORY MODAL */}
      {showStoryModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-sm">
          <form
            onSubmit={publishStory}
            className="w-full max-w-md rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-4"
          >
            <h3 className="text-base font-bold text-slate-900 dark:text-white">{t('social.addStory')}</h3>
            <textarea
              rows={3}
              value={storyForm.caption}
              onChange={(e) => setStoryForm({ ...storyForm, caption: e.target.value })}
              placeholder={t('social.storyCaption')}
              className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 p-3 text-sm text-slate-900 dark:text-white"
            />
            <div className="flex items-center gap-3">
              <label className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-700 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-300 cursor-pointer">
                <ImageIcon className="w-4 h-4 text-emerald-700" />
                <span>{t('social.uploadImage')}</span>
                <input
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={(e) => e.target.files?.[0] && handleFileUpload(e.target.files[0], 'story')}
                />
              </label>
              <input
                type="color"
                value={storyForm.bgColor}
                onChange={(e) => setStoryForm({ ...storyForm, bgColor: e.target.value })}
                className="w-9 h-8 rounded cursor-pointer"
              />
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowStoryModal(false)}
                className="rounded-lg border border-slate-200 dark:border-slate-700 px-4 py-2 text-xs font-semibold cursor-pointer"
              >
                {t('app.cancel')}
              </button>
              <button type="submit" className="rounded-lg bg-emerald-700 px-4 py-2 text-xs font-semibold text-white cursor-pointer">
                {t('social.publishStory')}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* CREATE REEL MODAL */}
      {showReelModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-sm">
          <form
            onSubmit={publishReel}
            className="w-full max-w-md rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-4"
          >
            <h3 className="text-base font-bold text-slate-900 dark:text-white">{t('social.addReel')}</h3>
            <label className="block rounded-xl border-2 border-dashed border-slate-300 dark:border-slate-700 p-6 text-center cursor-pointer hover:border-emerald-600">
              <Video className="w-6 h-6 mx-auto text-emerald-700" />
              <span className="mt-2 block text-xs font-medium text-slate-600 dark:text-slate-300">
                {uploading ? t('app.loading') : reelForm.videoUrl ? 'Video Ready' : t('social.uploadVideo')}
              </span>
              <input
                type="file"
                accept="video/mp4,video/webm"
                className="hidden"
                onChange={(e) => e.target.files?.[0] && handleFileUpload(e.target.files[0], 'reel')}
              />
            </label>
            <input
              value={reelForm.caption}
              onChange={(e) => setReelForm({ ...reelForm, caption: e.target.value })}
              placeholder={t('social.reelCaption')}
              className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-white"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowReelModal(false)}
                className="rounded-lg border border-slate-200 dark:border-slate-700 px-4 py-2 text-xs font-semibold cursor-pointer"
              >
                {t('app.cancel')}
              </button>
              <button
                type="submit"
                disabled={!reelForm.videoUrl}
                className="rounded-lg bg-emerald-700 px-4 py-2 text-xs font-semibold text-white disabled:opacity-50 cursor-pointer"
              >
                {t('social.publishPost')}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* PUBLIC PROFILE MODAL */}
      {viewingProfile && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-sm">
          <div className="w-full max-w-xl rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden shadow-xl max-h-[90vh] overflow-y-auto">
            <div className="relative h-36 bg-slate-200 dark:bg-slate-800">
              <img
                src={viewingProfile.profile.coverUrl || '/src/assets/images/cover_community_banner_1796825069032.jpg'}
                alt="Cover"
                referrerPolicy="no-referrer"
                className="w-full h-full object-cover"
              />
              <button
                onClick={() => setViewingProfile(null)}
                className="absolute top-3 right-3 rounded-full bg-black/60 p-1.5 text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-6 space-y-4">
              <div className="flex items-end justify-between -mt-12">
                <img
                  src={viewingProfile.profile.avatarUrl || '/src/assets/images/avatar_founder_1796825070187.jpg'}
                  alt={viewingProfile.profile.displayName}
                  referrerPolicy="no-referrer"
                  className="w-20 h-20 rounded-full object-cover border-4 border-white dark:border-slate-900"
                />
                {session && session.profile.id !== viewingProfile.profile.id && (
                  <button
                    onClick={() => toggleFollow(viewingProfile.profile.id)}
                    className="rounded-lg bg-emerald-700 px-4 py-2 text-xs font-semibold text-white cursor-pointer"
                  >
                    {viewingProfile.isFollowing ? t('social.following') : t('social.follow')}
                  </button>
                )}
              </div>
              <div>
                <h3 className="text-lg font-bold text-slate-900 dark:text-white">{viewingProfile.profile.displayName}</h3>
                <p className="text-xs text-slate-500">
                  @{viewingProfile.profile.username}
                  {viewingProfile.profile.businessName ? ` · ${viewingProfile.profile.businessName}` : ''}
                </p>
                {viewingProfile.profile.bio && (
                  <p className="mt-2 text-sm text-slate-700 dark:text-slate-300">{viewingProfile.profile.bio}</p>
                )}
              </div>

              <div className="flex items-center gap-6 text-xs text-slate-600 dark:text-slate-400 border-y border-slate-100 dark:border-slate-800 py-3">
                <span>
                  <strong className="text-slate-900 dark:text-white tabular-nums">{viewingProfile.followers.length}</strong>{' '}
                  {t('social.followers')}
                </span>
                <span>
                  <strong className="text-slate-900 dark:text-white tabular-nums">{viewingProfile.following.length}</strong>{' '}
                  {t('social.following')}
                </span>
              </div>

              <div className="space-y-3">
                {viewingProfile.posts.map((p: any) => (
                  <div key={p.id} className="rounded-xl border border-slate-100 dark:border-slate-800 p-3 text-sm text-slate-800 dark:text-slate-200">
                    {p.content}
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* REPORT MODAL */}
      {reportingPostId && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-sm">
          <form
            onSubmit={submitReport}
            className="w-full max-w-md rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-4"
          >
            <h3 className="text-base font-bold text-slate-900 dark:text-white">{t('social.report')}</h3>
            <textarea
              required
              rows={3}
              value={reportReason}
              onChange={(e) => setReportReason(e.target.value)}
              placeholder={t('social.reportReason')}
              className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 p-3 text-sm text-slate-900 dark:text-white"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setReportingPostId(null)}
                className="rounded-lg border border-slate-200 dark:border-slate-700 px-4 py-2 text-xs font-semibold cursor-pointer"
              >
                {t('app.cancel')}
              </button>
              <button type="submit" className="rounded-lg bg-amber-600 px-4 py-2 text-xs font-semibold text-white cursor-pointer">
                {t('social.submitReport')}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
