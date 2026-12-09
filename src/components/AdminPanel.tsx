import {
  Activity,
  Ban,
  CheckCircle2,
  FileClock,
  Flag,
  Lock,
  Plus,
  Search,
  Settings2,
  ShieldCheck,
  Sliders,
  UserCog,
  Users,
  X,
} from 'lucide-react';
import React, { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useAuth } from '../contexts/AuthContext';

export const AdminPanel: React.FC = () => {
  const { t, i18n } = useTranslation();
  const { apiFetch, refreshSession, hasPermission, isOwner } = useAuth();

  const [tab, setTab] = useState<'overview' | 'features' | 'users' | 'roles' | 'reports' | 'settings' | 'audit'>('overview');
  const [overview, setOverview] = useState<any>(null);
  const [features, setFeatures] = useState<any[]>([]);
  const [users, setUsers] = useState<any[]>([]);
  const [userSearch, setUserSearch] = useState('');
  const [rolesData, setRolesData] = useState<{ roles: any[]; allPermissions: any[] }>({ roles: [], allPermissions: [] });
  const [reports, setReports] = useState<any[]>([]);
  const [settingsForm, setSettingsForm] = useState<any>(null);
  const [auditLogs, setAuditLogs] = useState<any[]>([]);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  // Selected user for individual permissions & feature overrides
  const [selectedUserAccess, setSelectedUserAccess] = useState<any | null>(null);

  // Custom role modal
  const [showRoleModal, setShowRoleModal] = useState(false);
  const [roleForm, setRoleForm] = useState({ nameEn: '', nameBn: '', description: '', permissionKeys: [] as string[] });

  const notify = (msg: string) => {
    setFeedback(msg);
    setTimeout(() => setFeedback(null), 2500);
  };

  const loadTab = useCallback(async () => {
    setErrorMsg(null);
    try {
      const [ov, feat] = await Promise.all([
        apiFetch('/api/admin/overview'),
        apiFetch<any[]>('/api/admin/features'),
      ]);
      setOverview(ov);
      setFeatures(feat);

      if (hasPermission('admin.manage_users')) {
        const uRows = await apiFetch<any[]>(`/api/admin/users?search=${encodeURIComponent(userSearch.trim())}`);
        setUsers(uRows);
      }
      const rData = await apiFetch<{ roles: any[]; allPermissions: any[] }>('/api/admin/roles');
      setRolesData(rData);

      if (hasPermission('admin.moderate')) {
        const repRows = await apiFetch<any[]>('/api/admin/reports');
        setReports(repRows);
      }
      if (hasPermission('admin.manage_settings')) {
        const plat = await apiFetch('/api/admin/settings');
        setSettingsForm(plat);
      }
      if (hasPermission('admin.view_audit_logs')) {
        const logs = await apiFetch<any[]>('/api/admin/audit-logs');
        setAuditLogs(logs);
      }
    } catch (err: any) {
      setErrorMsg(err?.message || 'Failed to load administrative controls.');
    }
  }, [apiFetch, hasPermission, userSearch]);

  useEffect(() => {
    loadTab();
  }, [loadTab]);

  const toggleGlobalFeature = async (featureKey: string, enabled: boolean) => {
    try {
      await apiFetch(`/api/admin/features/${featureKey}`, {
        method: 'PATCH',
        body: JSON.stringify({ enabled }),
      });
      await refreshSession();
      await loadTab();
      notify(`${featureKey}: ${enabled ? t('app.enabled') : t('app.disabled')}`);
    } catch (err: any) {
      setErrorMsg(err?.message || 'Failed to toggle feature.');
    }
  };

  const openUserAccess = async (userId: number) => {
    try {
      const data = await apiFetch(`/api/admin/users/${userId}/access`);
      setSelectedUserAccess(data);
    } catch (err: any) {
      setErrorMsg(err?.message || 'Failed to load user access.');
    }
  };

  const changeUserRole = async (userId: number, roleId: number) => {
    try {
      await apiFetch(`/api/admin/users/${userId}/role`, {
        method: 'PATCH',
        body: JSON.stringify({ roleId }),
      });
      await openUserAccess(userId);
      await loadTab();
      notify(t('app.save'));
    } catch (err: any) {
      setErrorMsg(err?.message || 'Cannot change role.');
    }
  };

  const toggleUserStatus = async (userId: number, nextStatus: 'active' | 'suspended') => {
    try {
      await apiFetch(`/api/admin/users/${userId}/status`, {
        method: 'PATCH',
        body: JSON.stringify({ status: nextStatus }),
      });
      await loadTab();
      if (selectedUserAccess?.user?.id === userId) {
        await openUserAccess(userId);
      }
      notify(nextStatus === 'suspended' ? t('app.suspended') : t('app.active'));
    } catch (err: any) {
      setErrorMsg(err?.message || 'Failed to update status.');
    }
  };

  const toggleUserFeature = async (userId: number, featureKey: string, enabled: boolean) => {
    try {
      await apiFetch(`/api/admin/users/${userId}/features`, {
        method: 'PATCH',
        body: JSON.stringify({ featureKey, enabled }),
      });
      await openUserAccess(userId);
      await refreshSession();
      notify(`${featureKey}: ${enabled ? t('app.enabled') : t('app.disabled')}`);
    } catch (err: any) {
      setErrorMsg(err?.message || 'Failed to update user feature.');
    }
  };

  const toggleUserPerm = async (userId: number, permissionKey: string, allowed: boolean) => {
    try {
      await apiFetch(`/api/admin/users/${userId}/permissions`, {
        method: 'PATCH',
        body: JSON.stringify({ permissionKey, allowed }),
      });
      await openUserAccess(userId);
      await refreshSession();
      notify(`${permissionKey}: ${allowed ? t('app.enabled') : t('app.disabled')}`);
    } catch (err: any) {
      setErrorMsg(err?.message || 'Failed to update user permission.');
    }
  };

  const createCustomRole = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiFetch('/api/admin/roles', {
        method: 'POST',
        body: JSON.stringify(roleForm),
      });
      setShowRoleModal(false);
      setRoleForm({ nameEn: '', nameBn: '', description: '', permissionKeys: [] });
      await loadTab();
      notify(t('app.save'));
    } catch (err: any) {
      setErrorMsg(err?.message || 'Failed to create role.');
    }
  };

  const savePlatformSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiFetch('/api/admin/settings', {
        method: 'PATCH',
        body: JSON.stringify({
          appName: settingsForm.appName,
          appNameBn: settingsForm.appNameBn,
          logoUrl: settingsForm.logoUrl || '/icon.svg',
          defaultLanguage: settingsForm.defaultLanguage,
          defaultTheme: settingsForm.defaultTheme,
          registrationOpen: Boolean(settingsForm.registrationOpen),
          maintenanceMode: Boolean(settingsForm.maintenanceMode),
          notificationsEnabled: Boolean(settingsForm.notificationsEnabled),
        }),
      });
      await refreshSession();
      await loadTab();
      notify(t('app.save'));
    } catch (err: any) {
      setErrorMsg(err?.message || 'Failed to save platform settings.');
    }
  };

  const resolveReport = async (id: number, status: 'resolved' | 'dismissed', deletePost = false) => {
    try {
      await apiFetch(`/api/admin/reports/${id}`, {
        method: 'PATCH',
        body: JSON.stringify({ status, deletePost }),
      });
      await loadTab();
      notify(status);
    } catch (err: any) {
      setErrorMsg(err?.message || 'Failed to update report.');
    }
  };

  const tabs = [
    { id: 'overview', label: t('admin.tabs.overview'), icon: Activity, show: true },
    { id: 'features', label: t('admin.tabs.features'), icon: Sliders, show: hasPermission('admin.manage_features') || isOwner },
    { id: 'users', label: t('admin.tabs.users'), icon: Users, show: hasPermission('admin.manage_users') },
    { id: 'roles', label: t('admin.tabs.roles'), icon: ShieldCheck, show: hasPermission('admin.manage_roles') || isOwner },
    { id: 'reports', label: t('admin.tabs.reports'), icon: Flag, show: hasPermission('admin.moderate') },
    { id: 'settings', label: t('admin.tabs.settings'), icon: Settings2, show: hasPermission('admin.manage_settings') },
    { id: 'audit', label: t('admin.tabs.audit'), icon: FileClock, show: hasPermission('admin.view_audit_logs') },
  ].filter((x) => x.show);

  return (
    <div className="space-y-6">
      {/* Admin Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-slate-200 dark:border-slate-800 pb-5">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white">{t('admin.title')}</h1>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">{t('admin.subtitle')}</p>
        </div>
        {feedback && (
          <div className="rounded-lg bg-emerald-700 px-3.5 py-2 text-xs font-semibold text-white whitespace-nowrap shrink-0">
            {feedback}
          </div>
        )}
      </div>

      {/* Privacy Banner */}
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/80 px-4 py-3 flex items-center gap-3 text-xs text-slate-600 dark:text-slate-300">
        <Lock className="w-4 h-4 text-emerald-700 shrink-0" />
        <span>{t('admin.privacyBanner')}</span>
      </div>

      {/* Tabs */}
      <div className="flex items-center gap-1 overflow-x-auto pb-1 border-b border-slate-200 dark:border-slate-800">
        {tabs.map((item) => {
          const Icon = item.icon;
          return (
            <button
              key={item.id}
              onClick={() => setTab(item.id as any)}
              className={`inline-flex items-center gap-2 px-3.5 py-2 text-sm font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                tab === item.id
                  ? 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-300'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800/60'
              }`}
            >
              <Icon className="w-4 h-4" />
              <span>{item.label}</span>
            </button>
          );
        })}
      </div>

      {errorMsg && (
        <div className="rounded-xl border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/40 px-4 py-3 text-sm text-red-700 dark:text-red-300">
          {errorMsg}
        </div>
      )}

      {/* TAB: OVERVIEW */}
      {tab === 'overview' && overview && (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
            <span className="text-xs text-slate-500">{t('admin.stats.totalUsers')}</span>
            <p className="mt-2 text-2xl font-bold font-mono tabular-nums text-slate-900 dark:text-white">{overview.totalUsers}</p>
          </div>
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
            <span className="text-xs text-slate-500">{t('admin.stats.activeUsers')}</span>
            <p className="mt-2 text-2xl font-bold font-mono tabular-nums text-emerald-700 dark:text-emerald-400">{overview.activeUsers}</p>
          </div>
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
            <span className="text-xs text-slate-500">{t('admin.stats.suspendedUsers')}</span>
            <p className="mt-2 text-2xl font-bold font-mono tabular-nums text-rose-600 dark:text-rose-400">{overview.suspendedUsers}</p>
          </div>
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
            <span className="text-xs text-slate-500">{t('admin.stats.totalPosts')}</span>
            <p className="mt-2 text-2xl font-bold font-mono tabular-nums text-slate-900 dark:text-white">{overview.totalPosts}</p>
          </div>
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
            <span className="text-xs text-slate-500">{t('admin.stats.pendingReports')}</span>
            <p className="mt-2 text-2xl font-bold font-mono tabular-nums text-amber-600">{overview.pendingReports}</p>
          </div>
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
            <span className="text-xs text-slate-500">{t('admin.stats.enabledFeatures')}</span>
            <p className="mt-2 text-2xl font-bold font-mono tabular-nums text-slate-900 dark:text-white">
              {overview.enabledFeatures} / {overview.totalFeatures}
            </p>
          </div>
        </div>
      )}

      {/* TAB: FEATURE MANAGEMENT / ফিচার নিয়ন্ত্রণ */}
      {tab === 'features' && (
        <div className="space-y-4">
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
            <h2 className="text-base font-bold text-slate-900 dark:text-white">{t('admin.globalFeaturesTitle')}</h2>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">{t('admin.globalFeaturesDesc')}</p>

            <div className="mt-5 divide-y divide-slate-100 dark:divide-slate-800">
              {features.map((f) => (
                <div key={f.key} className="py-3.5 flex items-center justify-between gap-4">
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="text-sm font-semibold text-slate-900 dark:text-white">
                        {i18n.language === 'bn' ? f.nameBn : f.nameEn}
                      </span>
                      <span className="text-xs text-slate-400">· {f.category}</span>
                    </div>
                    <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                      {i18n.language === 'bn' ? f.descriptionBn : f.descriptionEn}
                    </p>
                  </div>

                  <button
                    onClick={() => toggleGlobalFeature(f.key, !f.enabled)}
                    className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      f.enabled
                        ? 'bg-emerald-700 text-white hover:bg-emerald-800'
                        : 'bg-slate-200 dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-300 dark:hover:bg-slate-700'
                    }`}
                  >
                    {f.enabled ? t('app.enabled') : t('app.disabled')}
                  </button>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* TAB: USERS & INDIVIDUAL PERMISSIONS */}
      {tab === 'users' && (
        <div className="space-y-4">
          <div className="relative max-w-md">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              value={userSearch}
              onChange={(e) => setUserSearch(e.target.value)}
              placeholder={t('admin.userSearchPlaceholder')}
              className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 pl-9 pr-3 py-2 text-sm text-slate-900 dark:text-white"
            />
          </div>

          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-slate-200 dark:border-slate-800 text-xs text-slate-500 dark:text-slate-400">
                <tr>
                  <th className="px-4 py-3 font-medium">User</th>
                  <th className="px-4 py-3 font-medium">{t('admin.roleAssignment')}</th>
                  <th className="px-4 py-3 font-medium">{t('app.status')}</th>
                  <th className="px-4 py-3 font-medium text-right">{t('app.actions')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {users.map((u) => (
                  <tr key={u.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-3">
                        <img
                          src={u.avatarUrl || '/src/assets/images/avatar_founder_1796825070187.jpg'}
                          alt={u.displayName}
                          referrerPolicy="no-referrer"
                          className="w-9 h-9 rounded-full object-cover"
                        />
                        <div>
                          <p className="font-semibold text-slate-900 dark:text-white">{u.displayName}</p>
                          <p className="text-xs text-slate-500">
                            {u.email} · @{u.username}
                          </p>
                        </div>
                      </div>
                    </td>
                    <td className="px-4 py-3 text-xs font-medium text-slate-700 dark:text-slate-300">
                      {i18n.language === 'bn' ? u.roleNameBn : u.roleNameEn}
                    </td>
                    <td className="px-4 py-3 text-xs font-semibold">
                      <span className={u.status === 'active' ? 'text-emerald-700 dark:text-emerald-400' : 'text-rose-600'}>
                        {u.status === 'active' ? t('app.active') : t('app.suspended')}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-right whitespace-nowrap space-x-2">
                      <button
                        onClick={() => openUserAccess(u.id)}
                        className="inline-flex items-center gap-1 rounded-lg border border-slate-200 dark:border-slate-700 px-3 py-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                      >
                        <UserCog className="w-3.5 h-3.5" />
                        <span>{t('admin.manageAccess')}</span>
                      </button>
                      {u.roleSlug !== 'owner' && (
                        <button
                          onClick={() => toggleUserStatus(u.id, u.status === 'active' ? 'suspended' : 'active')}
                          className={`inline-flex items-center gap-1 rounded-lg px-3 py-1.5 text-xs font-semibold cursor-pointer ${
                            u.status === 'active'
                              ? 'bg-rose-50 dark:bg-rose-950/50 text-rose-700 dark:text-rose-400'
                              : 'bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-400'
                          }`}
                        >
                          {u.status === 'active' ? <Ban className="w-3.5 h-3.5" /> : <CheckCircle2 className="w-3.5 h-3.5" />}
                          <span>{u.status === 'active' ? t('admin.suspend') : t('admin.reactivate')}</span>
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB: ROLES & CUSTOM ROLES */}
      {tab === 'roles' && (
        <div className="space-y-4">
          <div className="flex justify-end">
            <button
              onClick={() => setShowRoleModal(true)}
              className="inline-flex items-center gap-2 rounded-lg bg-emerald-700 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-800 cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>{t('admin.createRole')}</span>
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {rolesData.roles.map((r) => (
              <div key={r.id} className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3">
                <div className="flex items-center justify-between">
                  <div>
                    <h3 className="text-base font-bold text-slate-900 dark:text-white">
                      {i18n.language === 'bn' ? r.nameBn : r.nameEn}
                    </h3>
                    <p className="text-xs text-slate-500">{r.slug} · {r.isSystem ? 'System' : 'Custom'}</p>
                  </div>
                </div>
                <p className="text-xs text-slate-600 dark:text-slate-400">{r.description}</p>
                <div className="pt-2 border-t border-slate-100 dark:border-slate-800">
                  <p className="text-xs font-semibold text-slate-700 dark:text-slate-300 mb-2">{t('admin.permissionsMatrix')}</p>
                  <div className="flex flex-wrap gap-1.5">
                    {rolesData.allPermissions.map((perm) => {
                      const active = r.permissions.includes(perm.key);
                      const disabled = r.slug === 'owner' || (!isOwner && perm.key.startsWith('admin.'));
                      return (
                        <button
                          key={perm.key}
                          disabled={disabled}
                          onClick={async () => {
                            const nextPerms = active
                              ? r.permissions.filter((k: string) => k !== perm.key)
                              : [...r.permissions, perm.key];
                            await apiFetch(`/api/admin/roles/${r.id}/permissions`, {
                              method: 'PATCH',
                              body: JSON.stringify({ permissionKeys: nextPerms }),
                            });
                            await loadTab();
                          }}
                          className={`px-2.5 py-1 rounded-md text-[11px] font-medium border transition-colors cursor-pointer disabled:opacity-60 ${
                            active
                              ? 'bg-emerald-700 border-emerald-700 text-white'
                              : 'bg-white dark:bg-slate-950 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-400'
                          }`}
                        >
                          {i18n.language === 'bn' ? perm.nameBn : perm.nameEn}
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* TAB: MODERATION REPORTS */}
      {tab === 'reports' && (
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 divide-y divide-slate-100 dark:divide-slate-800">
          {reports.length === 0 ? (
            <p className="p-8 text-center text-sm text-slate-500">{t('admin.noReports')}</p>
          ) : (
            reports.map((rep) => (
              <div key={rep.id} className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <p className="text-sm font-semibold text-slate-900 dark:text-white">
                    {rep.targetType} #{rep.targetId} · {rep.status}
                  </p>
                  <p className="text-xs text-slate-600 dark:text-slate-300 mt-0.5">{rep.reason}</p>
                  <p className="text-xs text-slate-400 mt-0.5">
                    {rep.reporterName} ({rep.reporterEmail})
                  </p>
                </div>
                {rep.status === 'pending' && (
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      onClick={() => resolveReport(rep.id, 'resolved', false)}
                      className="rounded-lg bg-emerald-700 px-3 py-1.5 text-xs font-semibold text-white cursor-pointer"
                    >
                      {t('admin.resolve')}
                    </button>
                    {rep.targetType === 'post' && (
                      <button
                        onClick={() => resolveReport(rep.id, 'resolved', true)}
                        className="rounded-lg bg-rose-600 px-3 py-1.5 text-xs font-semibold text-white cursor-pointer"
                      >
                        {t('admin.resolveAndDelete')}
                      </button>
                    )}
                    <button
                      onClick={() => resolveReport(rep.id, 'dismissed', false)}
                      className="rounded-lg border border-slate-200 dark:border-slate-700 px-3 py-1.5 text-xs font-semibold cursor-pointer"
                    >
                      {t('admin.dismiss')}
                    </button>
                  </div>
                )}
              </div>
            ))
          )}
        </div>
      )}

      {/* TAB: PLATFORM SETTINGS */}
      {tab === 'settings' && settingsForm && (
        <form
          onSubmit={savePlatformSettings}
          className="max-w-2xl rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-5"
        >
          <h2 className="text-base font-bold text-slate-900 dark:text-white">{t('admin.platformSettingsTitle')}</h2>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">{t('admin.appNameEn')}</label>
              <input
                required
                value={settingsForm.appName}
                onChange={(e) => setSettingsForm({ ...settingsForm, appName: e.target.value })}
                className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-white"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">{t('admin.appNameBn')}</label>
              <input
                required
                value={settingsForm.appNameBn}
                onChange={(e) => setSettingsForm({ ...settingsForm, appNameBn: e.target.value })}
                className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-white"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">{t('admin.defaultLang')}</label>
              <select
                value={settingsForm.defaultLanguage}
                onChange={(e) => setSettingsForm({ ...settingsForm, defaultLanguage: e.target.value })}
                className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-white"
              >
                <option value="en">English</option>
                <option value="bn">বাংলা</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">{t('admin.defaultTheme')}</label>
              <select
                value={settingsForm.defaultTheme}
                onChange={(e) => setSettingsForm({ ...settingsForm, defaultTheme: e.target.value })}
                className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-white"
              >
                <option value="system">{t('theme.system')}</option>
                <option value="light">{t('theme.light')}</option>
                <option value="dark">{t('theme.dark')}</option>
              </select>
            </div>
          </div>

          <div className="space-y-3 pt-2 border-t border-slate-100 dark:border-slate-800">
            <label className="flex items-center justify-between text-sm text-slate-800 dark:text-slate-200 cursor-pointer">
              <span>{t('admin.registrationOpen')}</span>
              <input
                type="checkbox"
                checked={Boolean(settingsForm.registrationOpen)}
                onChange={(e) => setSettingsForm({ ...settingsForm, registrationOpen: e.target.checked })}
                className="w-4 h-4 accent-emerald-700"
              />
            </label>
            <label className="flex items-center justify-between text-sm text-slate-800 dark:text-slate-200 cursor-pointer">
              <span>{t('admin.maintenanceMode')}</span>
              <input
                type="checkbox"
                checked={Boolean(settingsForm.maintenanceMode)}
                onChange={(e) => setSettingsForm({ ...settingsForm, maintenanceMode: e.target.checked })}
                className="w-4 h-4 accent-amber-600"
              />
            </label>
            <label className="flex items-center justify-between text-sm text-slate-800 dark:text-slate-200 cursor-pointer">
              <span>{t('admin.notificationsEnabled')}</span>
              <input
                type="checkbox"
                checked={Boolean(settingsForm.notificationsEnabled)}
                onChange={(e) => setSettingsForm({ ...settingsForm, notificationsEnabled: e.target.checked })}
                className="w-4 h-4 accent-emerald-700"
              />
            </label>
          </div>

          <button type="submit" className="rounded-lg bg-emerald-700 px-5 py-2.5 text-xs font-semibold text-white hover:bg-emerald-800 cursor-pointer">
            {t('admin.saveSettings')}
          </button>
        </form>
      )}

      {/* TAB: IMMUTABLE AUDIT LOGS */}
      {tab === 'audit' && (
        <div className="space-y-3">
          <div>
            <h2 className="text-base font-bold text-slate-900 dark:text-white">{t('admin.auditTitle')}</h2>
            <p className="text-xs text-slate-500">{t('admin.auditDesc')}</p>
          </div>

          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-200 dark:border-slate-800 text-slate-500">
                <tr>
                  <th className="px-4 py-3 font-medium">{t('admin.timestamp')}</th>
                  <th className="px-4 py-3 font-medium">{t('admin.actor')}</th>
                  <th className="px-4 py-3 font-medium">{t('admin.action')}</th>
                  <th className="px-4 py-3 font-medium">{t('admin.target')}</th>
                  <th className="px-4 py-3 font-medium">{t('admin.change')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {auditLogs.map((log) => (
                  <tr key={log.id}>
                    <td className="px-4 py-3 font-mono tabular-nums text-slate-500 whitespace-nowrap">
                      {new Date(log.createdAt).toLocaleString()}
                    </td>
                    <td className="px-4 py-3 text-slate-800 dark:text-slate-200">{log.actorEmail}</td>
                    <td className="px-4 py-3 font-semibold text-slate-900 dark:text-white">{log.action}</td>
                    <td className="px-4 py-3 font-mono text-slate-600 dark:text-slate-300">
                      {log.targetType}: {log.targetId}
                    </td>
                    <td className="px-4 py-3 font-mono text-slate-500 max-w-md truncate">
                      {JSON.stringify(log.previousValue)} {'->'} {JSON.stringify(log.newValue)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* MODAL: INDIVIDUAL USER ACCESS & FEATURE MATRIX */}
      {selectedUserAccess && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-sm">
          <div className="w-full max-w-2xl rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 shadow-xl space-y-5 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-3">
              <div>
                <h3 className="text-lg font-bold text-slate-900 dark:text-white">{t('admin.userAccessTitle')}</h3>
                <p className="text-xs text-slate-500">
                  {selectedUserAccess.user.displayName} ({selectedUserAccess.user.email})
                </p>
              </div>
              <button onClick={() => setSelectedUserAccess(null)} className="p-1.5 text-slate-500 cursor-pointer">
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Role Selector */}
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                {t('admin.roleAssignment')}
              </label>
              <select
                disabled={selectedUserAccess.user.role.slug === 'owner'}
                value={selectedUserAccess.user.role.id}
                onChange={(e) => changeUserRole(selectedUserAccess.user.id, Number(e.target.value))}
                className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-white disabled:opacity-60"
              >
                {rolesData.roles.map((r) => (
                  <option key={r.id} value={r.id} disabled={r.slug === 'owner' || (r.slug === 'admin' && !isOwner)}>
                    {i18n.language === 'bn' ? r.nameBn : r.nameEn}
                  </option>
                ))}
              </select>
            </div>

            {/* Individual Feature Controls (Global vs User vs Effective) */}
            <div>
              <h4 className="text-xs font-semibold text-slate-700 dark:text-slate-300 mb-2">
                {t('admin.individualFeatures')}
              </h4>
              <div className="rounded-xl border border-slate-200 dark:border-slate-800 divide-y divide-slate-100 dark:divide-slate-800">
                {features.map((f) => {
                  const state = selectedUserAccess.featureMatrix[f.key] || { global: true, user: true, effective: true };
                  return (
                    <div key={f.key} className="px-4 py-2.5 flex items-center justify-between gap-3 text-xs">
                      <div>
                        <span className="font-medium text-slate-900 dark:text-white">
                          {i18n.language === 'bn' ? f.nameBn : f.nameEn}
                        </span>
                        <span className="ml-2 text-slate-400">
                          {t('admin.globalLabel')}: {state.global ? 'ON' : 'OFF'} · {t('admin.effectiveLabel')}:{' '}
                          <strong className={state.effective ? 'text-emerald-700 dark:text-emerald-400' : 'text-rose-600'}>
                            {state.effective ? 'ON' : 'OFF'}
                          </strong>
                        </span>
                      </div>

                      <button
                        onClick={() => toggleUserFeature(selectedUserAccess.user.id, f.key, !state.user)}
                        className={`px-3 py-1 rounded-md font-semibold cursor-pointer ${
                          state.user
                            ? 'bg-emerald-700 text-white'
                            : 'bg-slate-200 dark:bg-slate-800 text-slate-700 dark:text-slate-300'
                        }`}
                      >
                        {t('admin.userLabel')}: {state.user ? t('app.enabled') : t('app.disabled')}
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Special Granular Permissions */}
            <div>
              <h4 className="text-xs font-semibold text-slate-700 dark:text-slate-300 mb-2">
                {t('admin.specialPermissions')}
              </h4>
              <div className="flex flex-wrap gap-2">
                {rolesData.allPermissions.map((p) => {
                  const active = Boolean(selectedUserAccess.effectivePermissions[p.key]);
                  const disabled = !isOwner && p.key.startsWith('admin.');
                  return (
                    <button
                      key={p.key}
                      disabled={disabled}
                      onClick={() => toggleUserPerm(selectedUserAccess.user.id, p.key, !active)}
                      className={`px-3 py-1.5 rounded-lg text-xs font-medium border cursor-pointer disabled:opacity-50 ${
                        active
                          ? 'bg-emerald-700 border-emerald-700 text-white'
                          : 'bg-white dark:bg-slate-950 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                      }`}
                    >
                      {i18n.language === 'bn' ? p.nameBn : p.nameEn}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* MODAL: CREATE CUSTOM ROLE */}
      {showRoleModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-sm">
          <form
            onSubmit={createCustomRole}
            className="w-full max-w-lg rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-4"
          >
            <h3 className="text-base font-bold text-slate-900 dark:text-white">{t('admin.createRole')}</h3>
            <div className="grid grid-cols-2 gap-3">
              <input
                required
                placeholder={t('admin.roleNameEn')}
                value={roleForm.nameEn}
                onChange={(e) => setRoleForm({ ...roleForm, nameEn: e.target.value })}
                className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-white"
              />
              <input
                required
                placeholder={t('admin.roleNameBn')}
                value={roleForm.nameBn}
                onChange={(e) => setRoleForm({ ...roleForm, nameBn: e.target.value })}
                className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-white"
              />
            </div>
            <input
              placeholder={t('admin.roleDesc')}
              value={roleForm.description}
              onChange={(e) => setRoleForm({ ...roleForm, description: e.target.value })}
              className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-white"
            />
            <div className="flex flex-wrap gap-2">
              {rolesData.allPermissions.map((p) => {
                const checked = roleForm.permissionKeys.includes(p.key);
                const disabled = !isOwner && p.key.startsWith('admin.');
                return (
                  <button
                    type="button"
                    key={p.key}
                    disabled={disabled}
                    onClick={() =>
                      setRoleForm((prev) => ({
                        ...prev,
                        permissionKeys: checked ? prev.permissionKeys.filter((k) => k !== p.key) : [...prev.permissionKeys, p.key],
                      }))
                    }
                    className={`px-2.5 py-1 rounded-md text-xs font-medium border cursor-pointer disabled:opacity-50 ${
                      checked ? 'bg-emerald-700 border-emerald-700 text-white' : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    {i18n.language === 'bn' ? p.nameBn : p.nameEn}
                  </button>
                );
              })}
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowRoleModal(false)}
                className="rounded-lg border border-slate-200 dark:border-slate-700 px-4 py-2 text-xs font-semibold cursor-pointer"
              >
                {t('app.cancel')}
              </button>
              <button type="submit" className="rounded-lg bg-emerald-700 px-4 py-2 text-xs font-semibold text-white cursor-pointer">
                {t('app.save')}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
