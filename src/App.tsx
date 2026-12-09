import {
  Bell,
  BookOpen,
  Globe,
  LayoutDashboard,
  LogIn,
  LogOut,
  MessageSquare,
  Monitor,
  Moon,
  Shield,
  Sun,
  User,
  Users,
} from 'lucide-react';
import React, { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { AccountingModule } from './components/AccountingModule';
import { AdminPanel } from './components/AdminPanel';
import { OfflineIndicator, PWAInstallButton } from './components/PWAControls';
import { MessagesView, NotificationsView, ProfileSettingsView } from './components/SocialExtras';
import { SocialModule } from './components/SocialModule';
import { useAuth } from './contexts/AuthContext';
import { ThemeMode, useTheme } from './contexts/ThemeContext';

type AppView = 'overview' | 'accounting' | 'social' | 'messages' | 'notifications' | 'profile' | 'admin';

function parseViewFromUrl(): AppView {
  const params = new URLSearchParams(window.location.search);
  const v = params.get('view');
  if (v === 'accounting' || v === 'social' || v === 'messages' || v === 'notifications' || v === 'profile' || v === 'admin') {
    return v;
  }
  return 'overview';
}

export default function App() {
  const { t, i18n } = useTranslation();
  const {
    session,
    platform,
    loading,
    authError,
    signInWithGoogle,
    logout,
    hasFeature,
    isAdmin,
    syncLanguage,
    syncTheme,
  } = useAuth();
  const { theme } = useTheme();

  const [view, setViewState] = useState<AppView>(() => parseViewFromUrl());

  const navigate = (next: AppView) => {
    setViewState(next);
    const url = new URL(window.location.href);
    if (next === 'overview') url.searchParams.delete('view');
    else url.searchParams.set('view', next);
    window.history.pushState({}, '', url.toString());
  };

  useEffect(() => {
    const onPop = () => setViewState(parseViewFromUrl());
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);

  const appBrand = i18n.language === 'bn' ? platform?.appNameBn || t('app.name') : platform?.appName || t('app.name');

  const ThemeCycleIcon = theme === 'dark' ? Moon : theme === 'light' ? Sun : Monitor;
  const nextThemeMode: ThemeMode = theme === 'light' ? 'dark' : theme === 'dark' ? 'system' : 'light';

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-stone-50 dark:bg-slate-950 text-slate-600 dark:text-slate-300 text-sm">
        {t('app.loading')}
      </div>
    );
  }

  // Suspended or Maintenance full-screen safeguards
  if (authError === 'SUSPENDED') {
    return (
      <div className="min-h-screen flex items-center justify-center bg-stone-50 dark:bg-slate-950 p-6">
        <div className="max-w-md w-full rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-8 text-center space-y-4">
          <h1 className="text-xl font-bold text-rose-600">{t('app.suspendedTitle')}</h1>
          <p className="text-sm text-slate-600 dark:text-slate-300">{t('app.suspendedDesc')}</p>
          <button onClick={logout} className="rounded-lg bg-slate-900 dark:bg-white text-white dark:text-slate-900 px-4 py-2 text-xs font-semibold cursor-pointer">
            {t('app.signOut')}
          </button>
        </div>
      </div>
    );
  }

  if (authError === 'MAINTENANCE') {
    return (
      <div className="min-h-screen flex items-center justify-center bg-stone-50 dark:bg-slate-950 p-6">
        <div className="max-w-md w-full rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-8 text-center space-y-4">
          <h1 className="text-xl font-bold text-amber-600">{t('app.maintenanceTitle')}</h1>
          <p className="text-sm text-slate-600 dark:text-slate-300">{t('app.maintenanceDesc')}</p>
        </div>
      </div>
    );
  }

  // Unauthenticated Landing + Community Preview
  if (!session) {
    return (
      <div className="min-h-screen bg-stone-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100">
        <OfflineIndicator />

        {/* Clean 3-Zone Top Bar Contract */}
        <header className="sticky top-0 z-30 border-b border-slate-200 dark:border-slate-800 bg-white/90 dark:bg-slate-950/90 backdrop-blur-md">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-8">
            <a href="/" className="text-lg font-extrabold tracking-tight text-slate-900 dark:text-white whitespace-nowrap shrink-0">
              {appBrand}
            </a>

            <nav className="hidden md:flex items-center gap-6 text-sm font-medium text-slate-600 dark:text-slate-300">
              <a href="#features" className="hover:text-slate-900 dark:hover:text-white transition-colors whitespace-nowrap shrink-0">
                {t('nav.overview')}
              </a>
              <a href="#accounting" className="hover:text-slate-900 dark:hover:text-white transition-colors whitespace-nowrap shrink-0">
                {t('nav.accounting')}
              </a>
              <a href="#community" className="hover:text-slate-900 dark:hover:text-white transition-colors whitespace-nowrap shrink-0">
                {t('nav.social')}
              </a>
              <a href="#governance" className="hover:text-slate-900 dark:hover:text-white transition-colors whitespace-nowrap shrink-0">
                {t('nav.admin')}
              </a>
            </nav>

            <div className="shrink-0">
              <button
                onClick={signInWithGoogle}
                className="inline-flex items-center gap-2 rounded-lg bg-emerald-700 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-800 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <LogIn className="w-3.5 h-3.5" />
                <span>{t('app.signIn')}</span>
              </button>
            </div>
          </div>
        </header>

        {/* Below-header Utility Toolbar (Language, Theme, PWA Install) */}
        <div className="border-b border-slate-200/70 dark:border-slate-800/70 bg-stone-100/70 dark:bg-slate-900/40">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 py-2 flex flex-wrap items-center justify-between gap-3">
            <p className="text-xs text-slate-500 dark:text-slate-400">{t('app.tagline')}</p>
            <div className="flex items-center gap-2">
              <button
                onClick={() => syncLanguage(i18n.language === 'en' ? 'bn' : 'en')}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer whitespace-nowrap shrink-0"
              >
                <Globe className="w-3.5 h-3.5 text-emerald-700" />
                <span>{i18n.language === 'en' ? 'বাংলা' : 'English'}</span>
              </button>
              <button
                onClick={() => syncTheme(nextThemeMode)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer whitespace-nowrap shrink-0"
              >
                <ThemeCycleIcon className="w-3.5 h-3.5 text-slate-600 dark:text-slate-300" />
                <span>{t(`theme.${theme}`)}</span>
              </button>
              <PWAInstallButton />
            </div>
          </div>
        </div>

        {/* Hero Section */}
        <section id="features" className="max-w-7xl mx-auto px-4 sm:px-6 py-12 lg:py-16">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-stretch">
            <div className="lg:col-span-6 flex flex-col justify-center space-y-6">
              <h1 className="text-3xl sm:text-4xl lg:text-5xl font-extrabold tracking-tight text-slate-900 dark:text-white leading-tight [text-wrap:balance]">
                {t('landing.heroTitle')}
              </h1>
              <p className="text-base text-slate-600 dark:text-slate-300 leading-relaxed max-w-xl">
                {t('landing.heroSubtitle')}
              </p>
              <div className="flex flex-wrap items-center gap-3">
                <button
                  onClick={signInWithGoogle}
                  className="inline-flex items-center gap-2 rounded-xl bg-emerald-700 px-5 py-3 text-sm font-semibold text-white hover:bg-emerald-800 transition-colors cursor-pointer whitespace-nowrap shrink-0"
                >
                  <LogIn className="w-4 h-4" />
                  <span>{t('landing.getStarted')}</span>
                </button>
                <a
                  href="#community"
                  className="inline-flex items-center gap-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-5 py-3 text-sm font-semibold text-slate-800 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0"
                >
                  <span>{t('landing.exploreFeed')}</span>
                </a>
              </div>
              {authError && (
                <p className="text-xs font-medium text-rose-600">{authError}</p>
              )}
            </div>

            <div className="lg:col-span-6">
              <div className="h-full min-h-[280px] rounded-2xl overflow-hidden border border-slate-200 dark:border-slate-800 bg-slate-100 dark:bg-slate-900">
                <img
                  src="/src/assets/images/hero_ledger_workspace_1796825068890.jpg"
                  alt="Hisab Bondhu workspace"
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover"
                />
              </div>
            </div>
          </div>

          {/* 3-Column Platform Pillars */}
          <div className="mt-12 grid grid-cols-1 md:grid-cols-3 gap-5">
            <div id="accounting" className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-2">
              <h2 className="text-base font-bold text-slate-900 dark:text-white">{t('landing.pillar1Title')}</h2>
              <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed">{t('landing.pillar1Desc')}</p>
            </div>
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-2">
              <h2 className="text-base font-bold text-slate-900 dark:text-white">{t('landing.pillar2Title')}</h2>
              <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed">{t('landing.pillar2Desc')}</p>
            </div>
            <div id="governance" className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-2">
              <h2 className="text-base font-bold text-slate-900 dark:text-white">{t('landing.pillar3Title')}</h2>
              <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed">{t('landing.pillar3Desc')}</p>
            </div>
          </div>
        </section>

        {/* Public Social Preview */}
        {hasFeature('social_module') && (
          <section id="community" className="max-w-7xl mx-auto px-4 sm:px-6 pb-20 pt-4">
            <div className="border-t border-slate-200 dark:border-slate-800 pt-10">
              <h2 className="text-xl font-bold text-slate-900 dark:text-white mb-6 text-center">{t('social.title')}</h2>
              <SocialModule onRequireSignIn={signInWithGoogle} />
            </div>
          </section>
        )}
      </div>
    );
  }

  // Authenticated Application Workspace
  const navItems: { id: AppView; label: string; icon: any; visible: boolean }[] = [
    { id: 'overview', label: t('nav.overview'), icon: LayoutDashboard, visible: true },
    { id: 'accounting', label: t('nav.accounting'), icon: BookOpen, visible: hasFeature('accounting_module') },
    { id: 'social', label: t('nav.social'), icon: Users, visible: hasFeature('social_module') },
    { id: 'messages', label: t('nav.messages'), icon: MessageSquare, visible: hasFeature('social_module') && hasFeature('messaging') },
    { id: 'notifications', label: t('nav.notifications'), icon: Bell, visible: hasFeature('notifications') },
    { id: 'profile', label: t('nav.profile'), icon: User, visible: true },
    { id: 'admin', label: t('nav.admin'), icon: Shield, visible: isAdmin },
  ];

  const visibleNav = navItems.filter((n) => n.visible);
  const currentAllowed = visibleNav.some((n) => n.id === view);

  return (
    <div className="min-h-screen bg-stone-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 flex">
      <OfflineIndicator />

      {/* Desktop Left Sidebar (260px) */}
      <aside className="hidden lg:flex lg:flex-col lg:w-64 lg:fixed lg:inset-y-0 border-r border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
        <div className="h-16 px-5 flex items-center border-b border-slate-200 dark:border-slate-800">
          <button onClick={() => navigate('overview')} className="text-lg font-extrabold tracking-tight text-slate-900 dark:text-white cursor-pointer whitespace-nowrap">
            {appBrand}
          </button>
        </div>

        <nav className="flex-1 p-3 space-y-1 overflow-y-auto">
          {visibleNav.map((item) => {
            const Icon = item.icon;
            const active = view === item.id;
            return (
              <button
                key={item.id}
                onClick={() => navigate(item.id)}
                className={`w-full flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-sm font-medium transition-colors cursor-pointer ${
                  active
                    ? 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-300 font-semibold'
                    : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800/60 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                <span className="truncate">{item.label}</span>
              </button>
            );
          })}
        </nav>

        {/* Sidebar Controls: Language, Theme, PWA, Sign Out */}
        <div className="p-4 border-t border-slate-200 dark:border-slate-800 space-y-3">
          <div className="flex items-center gap-2">
            <button
              onClick={() => syncLanguage(i18n.language === 'en' ? 'bn' : 'en')}
              className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-700 px-2.5 py-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
            >
              <Globe className="w-3.5 h-3.5 text-emerald-700" />
              <span>{i18n.language === 'en' ? 'বাংলা' : 'English'}</span>
            </button>
            <button
              onClick={() => syncTheme(nextThemeMode)}
              className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-700 px-2.5 py-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
            >
              <ThemeCycleIcon className="w-3.5 h-3.5" />
              <span>{t(`theme.${theme}`)}</span>
            </button>
          </div>

          <PWAInstallButton />

          <div className="flex items-center justify-between gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
            <button onClick={() => navigate('profile')} className="flex items-center gap-2.5 min-w-0 text-left cursor-pointer">
              <img
                src={session.profile.avatarUrl || '/src/assets/images/avatar_founder_1796825070187.jpg'}
                alt={session.profile.displayName}
                referrerPolicy="no-referrer"
                className="w-8 h-8 rounded-full object-cover shrink-0"
              />
              <div className="min-w-0">
                <p className="text-xs font-semibold text-slate-900 dark:text-white truncate">{session.profile.displayName}</p>
                <p className="text-[11px] text-slate-500 truncate">
                  {i18n.language === 'bn' ? session.role.nameBn : session.role.nameEn}
                </p>
              </div>
            </button>
            <button
              onClick={logout}
              className="p-2 rounded-lg text-slate-400 hover:text-rose-600 cursor-pointer shrink-0"
              title={t('app.signOut')}
            >
              <LogOut className="w-4 h-4" />
            </button>
          </div>
        </div>
      </aside>

      {/* Main Content Viewport */}
      <div className="flex-1 lg:pl-64 flex flex-col min-w-0">
        {/* Mobile Top Bar (compact <= 52px) */}
        <header className="lg:hidden sticky top-0 z-30 h-13 px-4 border-b border-slate-200 dark:border-slate-800 bg-white/90 dark:bg-slate-950/90 backdrop-blur-md flex items-center justify-between gap-3">
          <button onClick={() => navigate('overview')} className="text-base font-extrabold text-slate-900 dark:text-white truncate">
            {appBrand}
          </button>
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              onClick={() => syncLanguage(i18n.language === 'en' ? 'bn' : 'en')}
              className="min-h-[36px] px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold cursor-pointer"
            >
              {i18n.language === 'en' ? 'বাংলা' : 'EN'}
            </button>
            <button
              onClick={() => syncTheme(nextThemeMode)}
              className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-lg border border-slate-200 dark:border-slate-700 cursor-pointer"
              aria-label="Theme"
            >
              <ThemeCycleIcon className="w-4 h-4" />
            </button>
            <PWAInstallButton compact />
          </div>
        </header>

        <main className="flex-1 max-w-6xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-6 pb-24 lg:pb-10">
          {!currentAllowed ? (
            <div className="max-w-lg mx-auto my-12 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-8 text-center space-y-4">
              <h2 className="text-lg font-bold text-slate-900 dark:text-white">{t('app.featureDisabledTitle')}</h2>
              <p className="text-sm text-slate-600 dark:text-slate-400">{t('app.featureDisabledDesc')}</p>
              <button
                onClick={() => navigate('overview')}
                className="rounded-lg bg-emerald-700 px-4 py-2 text-xs font-semibold text-white cursor-pointer"
              >
                {t('app.backToHome')}
              </button>
            </div>
          ) : view === 'overview' ? (
            <div className="space-y-6">
              <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 flex flex-col md:flex-row md:items-center justify-between gap-4">
                <div>
                  <h1 className="text-2xl font-bold text-slate-900 dark:text-white">
                    {session.profile.displayName}
                  </h1>
                  <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                    {i18n.language === 'bn' ? session.role.nameBn : session.role.nameEn} · @{session.profile.username}
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  {hasFeature('accounting_module') && (
                    <button
                      onClick={() => navigate('accounting')}
                      className="rounded-lg bg-emerald-700 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-800 cursor-pointer"
                    >
                      {t('nav.accounting')}
                    </button>
                  )}
                  {hasFeature('social_module') && (
                    <button
                      onClick={() => navigate('social')}
                      className="rounded-lg border border-slate-200 dark:border-slate-700 px-4 py-2 text-xs font-semibold text-slate-800 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
                    >
                      {t('nav.social')}
                    </button>
                  )}
                  {isAdmin && (
                    <button
                      onClick={() => navigate('admin')}
                      className="rounded-lg bg-slate-900 dark:bg-white text-white dark:text-slate-900 px-4 py-2 text-xs font-semibold cursor-pointer"
                    >
                      {t('nav.admin')}
                    </button>
                  )}
                </div>
              </div>

              {hasFeature('accounting_module') && <AccountingModule />}
              {!hasFeature('accounting_module') && hasFeature('social_module') && <SocialModule />}
            </div>
          ) : view === 'accounting' ? (
            <AccountingModule />
          ) : view === 'social' ? (
            <SocialModule />
          ) : view === 'messages' ? (
            <MessagesView />
          ) : view === 'notifications' ? (
            <NotificationsView />
          ) : view === 'profile' ? (
            <ProfileSettingsView />
          ) : view === 'admin' ? (
            <AdminPanel />
          ) : null}
        </main>
      </div>

      {/* Mobile Fixed Bottom Navigation Bar */}
      <nav className="lg:hidden fixed bottom-0 left-0 right-0 z-40 h-16 bg-white/95 dark:bg-slate-900/95 backdrop-blur-md border-t border-slate-200 dark:border-slate-800 flex items-center justify-around px-1">
        {visibleNav.slice(0, 5).map((item) => {
          const Icon = item.icon;
          const active = view === item.id;
          return (
            <button
              key={item.id}
              onClick={() => navigate(item.id)}
              className={`min-h-[44px] min-w-[44px] flex flex-col items-center justify-center px-2 rounded-lg cursor-pointer ${
                active ? 'text-emerald-700 dark:text-emerald-400 font-semibold' : 'text-slate-500 dark:text-slate-400'
              }`}
            >
              <Icon className="w-5 h-5" />
              <span className="text-[10px] mt-0.5 truncate max-w-[62px]">{item.label}</span>
            </button>
          );
        })}
      </nav>
    </div>
  );
}
