import { Bell, Camera, CheckCheck, MessageSquare, Send } from 'lucide-react';
import React, { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useAuth } from '../contexts/AuthContext';
import { ThemeMode, useTheme } from '../contexts/ThemeContext';

export const MessagesView: React.FC = () => {
  const { t } = useTranslation();
  const { apiFetch, session } = useAuth();
  const [contacts, setContacts] = useState<any[]>([]);
  const [activePeer, setActivePeer] = useState<any | null>(null);
  const [thread, setThread] = useState<any[]>([]);
  const [text, setText] = useState('');

  useEffect(() => {
    apiFetch<any[]>('/api/social/conversations').then(setContacts).catch(() => {});
  }, [apiFetch]);

  const loadThread = useCallback(async (peerId: number) => {
    const rows = await apiFetch<any[]>(`/api/social/messages/${peerId}`);
    setThread(rows);
  }, [apiFetch]);

  useEffect(() => {
    if (!activePeer) return;
    loadThread(activePeer.id);
    const timer = setInterval(() => loadThread(activePeer.id), 6000);
    return () => clearInterval(timer);
  }, [activePeer, loadThread]);

  const sendMsg = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activePeer || !text.trim()) return;
    const msg = await apiFetch('/api/social/messages', {
      method: 'POST',
      body: JSON.stringify({ receiverId: activePeer.id, content: text.trim() }),
    });
    setThread((prev) => [...prev, msg]);
    setText('');
  };

  return (
    <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden grid grid-cols-1 md:grid-cols-3 min-h-[540px]">
      <div className="border-b md:border-b-0 md:border-r border-slate-200 dark:border-slate-800 p-4 space-y-2">
        <h2 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2 pb-2 border-b border-slate-100 dark:border-slate-800">
          <MessageSquare className="w-4 h-4 text-emerald-700" />
          <span>{t('social.messagesTitle')}</span>
        </h2>
        <div className="space-y-1 max-h-[440px] overflow-y-auto">
          {contacts.map((c) => (
            <button
              key={c.id}
              onClick={() => setActivePeer(c)}
              className={`w-full flex items-center gap-3 rounded-lg p-2.5 text-left transition-colors cursor-pointer ${
                activePeer?.id === c.id ? 'bg-emerald-50 dark:bg-emerald-950/50' : 'hover:bg-slate-50 dark:hover:bg-slate-800/60'
              }`}
            >
              <img
                src={c.avatarUrl || '/src/assets/images/avatar_founder_1796825070187.jpg'}
                alt={c.displayName}
                referrerPolicy="no-referrer"
                className="w-9 h-9 rounded-full object-cover"
              />
              <div className="min-w-0">
                <p className="text-sm font-semibold text-slate-900 dark:text-white truncate">{c.displayName}</p>
                <p className="text-xs text-slate-500 truncate">@{c.username}</p>
              </div>
            </button>
          ))}
        </div>
      </div>

      <div className="md:col-span-2 flex flex-col">
        {!activePeer ? (
          <div className="flex-1 flex items-center justify-center p-8 text-sm text-slate-500 dark:text-slate-400">
            {t('social.selectContact')}
          </div>
        ) : (
          <>
            <div className="p-4 border-b border-slate-200 dark:border-slate-800 flex items-center gap-3">
              <img
                src={activePeer.avatarUrl || '/src/assets/images/avatar_founder_1796825070187.jpg'}
                alt={activePeer.displayName}
                referrerPolicy="no-referrer"
                className="w-8 h-8 rounded-full object-cover"
              />
              <div>
                <p className="text-sm font-semibold text-slate-900 dark:text-white">{activePeer.displayName}</p>
                <p className="text-xs text-slate-500">@{activePeer.username}</p>
              </div>
            </div>

            <div className="flex-1 p-4 space-y-2.5 overflow-y-auto max-h-[400px]">
              {thread.map((m) => {
                const mine = m.senderId === session?.profile.id;
                return (
                  <div key={m.id} className={`flex ${mine ? 'justify-end' : 'justify-start'}`}>
                    <div
                      className={`max-w-[75%] rounded-2xl px-3.5 py-2 text-sm ${
                        mine
                          ? 'bg-emerald-700 text-white'
                          : 'bg-slate-100 dark:bg-slate-800 text-slate-900 dark:text-white'
                      }`}
                    >
                      {m.content}
                    </div>
                  </div>
                );
              })}
            </div>

            <form onSubmit={sendMsg} className="p-3 border-t border-slate-200 dark:border-slate-800 flex items-center gap-2">
              <input
                value={text}
                onChange={(e) => setText(e.target.value)}
                placeholder={t('social.typeMessage')}
                className="flex-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-white"
              />
              <button
                type="submit"
                className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-700 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-800 cursor-pointer"
              >
                <Send className="w-3.5 h-3.5" />
                <span>{t('social.send')}</span>
              </button>
            </form>
          </>
        )}
      </div>
    </div>
  );
};

export const NotificationsView: React.FC = () => {
  const { t, i18n } = useTranslation();
  const { apiFetch } = useAuth();
  const [items, setItems] = useState<any[]>([]);

  const load = useCallback(async () => {
    const rows = await apiFetch<any[]>('/api/social/notifications');
    setItems(rows);
  }, [apiFetch]);

  useEffect(() => {
    load();
  }, [load]);

  const markRead = async () => {
    await apiFetch('/api/social/notifications/read', { method: 'POST' });
    setItems((prev) => prev.map((n) => ({ ...n, isRead: true })));
  };

  return (
    <div className="max-w-2xl mx-auto rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
      <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-3">
        <h2 className="text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
          <Bell className="w-4 h-4 text-emerald-700" />
          <span>{t('social.notificationsTitle')}</span>
        </h2>
        <button onClick={markRead} className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-700 dark:text-emerald-400 cursor-pointer">
          <CheckCheck className="w-4 h-4" />
          <span>{t('social.markAllRead')}</span>
        </button>
      </div>

      {items.length === 0 ? (
        <p className="py-8 text-center text-sm text-slate-500">{t('social.noNotifications')}</p>
      ) : (
        <div className="divide-y divide-slate-100 dark:divide-slate-800">
          {items.map((n) => (
            <div key={n.id} className={`py-3 flex items-center justify-between text-sm ${!n.isRead ? 'font-semibold' : ''}`}>
              <p className="text-slate-800 dark:text-slate-200">{i18n.language === 'bn' ? n.titleBn : n.titleEn}</p>
              <span className="text-xs text-slate-400 ml-3 shrink-0">{new Date(n.createdAt).toLocaleDateString()}</span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};

export const ProfileSettingsView: React.FC = () => {
  const { t, i18n } = useTranslation();
  const { session, apiFetch, refreshSession, syncLanguage, syncTheme } = useAuth();
  const { theme } = useTheme();

  const [form, setForm] = useState({
    displayName: session?.profile.displayName || '',
    username: session?.profile.username || '',
    businessName: session?.profile.businessName || '',
    phone: session?.profile.phone || '',
    accountType: session?.profile.accountType || 'personal',
    bio: session?.profile.bio || '',
    avatarUrl: session?.profile.avatarUrl || '',
    coverUrl: session?.profile.coverUrl || '',
  });
  const [savedMsg, setSavedMsg] = useState<string | null>(null);

  const uploadPhoto = async (file: File, field: 'avatarUrl' | 'coverUrl') => {
    const fd = new FormData();
    fd.append('file', file);
    const res = await apiFetch<{ url: string }>('/api/upload', { method: 'POST', body: fd });
    setForm((prev) => ({ ...prev, [field]: res.url }));
  };

  const saveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    await apiFetch('/api/me/profile', {
      method: 'PATCH',
      body: JSON.stringify(form),
    });
    await refreshSession();
    setSavedMsg(t('app.save'));
    setTimeout(() => setSavedMsg(null), 2500);
  };

  return (
    <div className="max-w-2xl mx-auto space-y-6">
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
        <div className="relative h-40 bg-slate-200 dark:bg-slate-800">
          <img
            src={form.coverUrl || '/src/assets/images/cover_community_banner_1796825069032.jpg'}
            alt="Cover"
            referrerPolicy="no-referrer"
            className="w-full h-full object-cover"
          />
          <label className="absolute bottom-3 right-3 inline-flex items-center gap-1.5 rounded-lg bg-black/70 px-3 py-1.5 text-xs font-medium text-white cursor-pointer">
            <Camera className="w-3.5 h-3.5" />
            <span>{t('social.changeCover')}</span>
            <input type="file" accept="image/*" className="hidden" onChange={(e) => e.target.files?.[0] && uploadPhoto(e.target.files[0], 'coverUrl')} />
          </label>
        </div>

        <form onSubmit={saveProfile} className="p-6 space-y-4">
          <div className="flex items-end gap-4 -mt-12">
            <div className="relative">
              <img
                src={form.avatarUrl || '/src/assets/images/avatar_founder_1796825070187.jpg'}
                alt={form.displayName}
                referrerPolicy="no-referrer"
                className="w-20 h-20 rounded-full object-cover border-4 border-white dark:border-slate-900"
              />
              <label className="absolute bottom-0 right-0 rounded-full bg-emerald-700 p-1.5 text-white cursor-pointer">
                <Camera className="w-3 h-3" />
                <input type="file" accept="image/*" className="hidden" onChange={(e) => e.target.files?.[0] && uploadPhoto(e.target.files[0], 'avatarUrl')} />
              </label>
            </div>
            <div>
              <h2 className="text-lg font-bold text-slate-900 dark:text-white">{session?.profile.displayName}</h2>
              <p className="text-xs text-slate-500">
                {session?.profile.email} · {i18n.language === 'bn' ? session?.role.nameBn : session?.role.nameEn}
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2">
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">{t('social.displayName')}</label>
              <input
                required
                value={form.displayName}
                onChange={(e) => setForm({ ...form, displayName: e.target.value })}
                className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-white"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">{t('social.username')}</label>
              <input
                required
                value={form.username}
                onChange={(e) => setForm({ ...form, username: e.target.value })}
                className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-white"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">{t('social.businessName')}</label>
              <input
                value={form.businessName}
                onChange={(e) => setForm({ ...form, businessName: e.target.value })}
                className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-white"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">{t('social.accountType')}</label>
              <select
                value={form.accountType}
                onChange={(e) => setForm({ ...form, accountType: e.target.value as any })}
                className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-white"
              >
                <option value="personal">{t('accounting.personal')}</option>
                <option value="business">{t('accounting.business')}</option>
              </select>
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">{t('social.bio')}</label>
            <textarea
              rows={2}
              value={form.bio}
              onChange={(e) => setForm({ ...form, bio: e.target.value })}
              className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-white"
            />
          </div>

          <div className="flex items-center justify-between pt-2">
            {savedMsg ? <span className="text-xs font-semibold text-emerald-700 dark:text-emerald-400">{savedMsg} ✓</span> : <span />}
            <button type="submit" className="rounded-lg bg-emerald-700 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-800 cursor-pointer">
              {t('app.save')}
            </button>
          </div>
        </form>
      </div>

      {/* Synced Language & Theme Preferences */}
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 grid grid-cols-1 sm:grid-cols-2 gap-4">
        <div>
          <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-2">{t('admin.defaultLang')}</label>
          <div className="inline-flex rounded-lg bg-slate-100 dark:bg-slate-800 p-1">
            {(['en', 'bn'] as const).map((lng) => (
              <button
                key={lng}
                onClick={() => syncLanguage(lng)}
                className={`px-3 py-1.5 text-xs font-semibold rounded-md cursor-pointer ${
                  i18n.language === lng ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm' : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                {lng === 'en' ? 'English' : 'বাংলা'}
              </button>
            ))}
          </div>
        </div>
        <div>
          <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-2">{t('admin.defaultTheme')}</label>
          <div className="inline-flex rounded-lg bg-slate-100 dark:bg-slate-800 p-1">
            {(['light', 'dark', 'system'] as ThemeMode[]).map((m) => (
              <button
                key={m}
                onClick={() => syncTheme(m)}
                className={`px-3 py-1.5 text-xs font-semibold rounded-md cursor-pointer ${
                  theme === m ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm' : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                {t(`theme.${m}`)}
              </button>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};
