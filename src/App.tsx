import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  BarChart3,
  ChevronDown,
  Clock,
  LayoutDashboard,
  Plus,
  RefreshCw,
  Settings2,
  Shield,
  User,
  Users,
  WifiOff,
} from 'lucide-react';
import { AddExpenseView } from './components/AddExpenseView';
import { AdminView } from './components/AdminView';
import { AuthScreen } from './components/AuthScreen';
import { DashboardView } from './components/DashboardView';
import { GroupDetailsView } from './components/GroupDetailsView';
import { GroupsView } from './components/GroupsView';
import { HistoryView } from './components/HistoryView';
import { ProfileModal } from './components/ProfileModal';
import { PWAInstallButton } from './components/PWAInstallButton';
import { ReportsView } from './components/ReportsView';
import { AuthProvider, useAuth } from './context/AuthContext';
import { useGroupRealtime } from './hooks/useGroupRealtime';
import { useOnlineStatus } from './hooks/useOnlineStatus';
import { ApiError, apiRequest, NetworkError } from './lib/api';
import {
  enqueuePendingExpense,
  getCachedDashboard,
  getCachedGroups,
  getPendingExpenses,
  removePendingExpense,
  saveCachedDashboard,
  saveCachedGroups,
  updatePendingExpenseStatus,
} from './lib/offlineStore';
import {
  AppSection,
  ExpenseEntry,
  GroupDashboardData,
  GroupSummary,
  MemberContribution,
  PendingExpense,
} from './types';

function readInviteFromUrl(): string | null {
  try {
    const params = new URLSearchParams(window.location.search);
    const code = params.get('invite') || params.get('code');
    return code ? code.trim().toUpperCase() : null;
  } catch {
    return null;
  }
}

function clearInviteFromUrl() {
  try {
    const url = new URL(window.location.href);
    if (url.searchParams.has('invite') || url.searchParams.has('code')) {
      url.searchParams.delete('invite');
      url.searchParams.delete('code');
      window.history.replaceState({}, '', url.pathname + (url.search || ''));
    }
  } catch {
    // Ignore history error
  }
}

function WorkspaceApp() {
  const { user, loading: authLoading, getToken, updateName, logout } = useAuth();
  const isOnline = useOnlineStatus();

  const [pendingInviteCode, setPendingInviteCode] = useState<string | null>(() =>
    readInviteFromUrl()
  );
  const [groups, setGroups] = useState<GroupSummary[]>([]);
  const [groupsLoading, setGroupsLoading] = useState<boolean>(false);
  const [activeGroupId, setActiveGroupId] = useState<number | null>(null);
  const [dashboard, setDashboard] = useState<GroupDashboardData | null>(null);
  const [dashboardLoading, setDashboardLoading] = useState<boolean>(false);
  const [section, setSection] = useState<AppSection>('dashboard');
  const [profileOpen, setProfileOpen] = useState<boolean>(false);
  const [globalError, setGlobalError] = useState<string | null>(null);
  const [syncNotice, setSyncNotice] = useState<string | null>(null);
  const [reportRefreshKey, setReportRefreshKey] = useState<number>(0);

  const [pendingExpenses, setPendingExpenses] = useState<PendingExpense[]>([]);
  const [syncingOffline, setSyncingOffline] = useState<boolean>(false);
  const [selectedPaidByUserId, setSelectedPaidByUserId] = useState<number | null>(null);
  const [adminToken, setAdminToken] = useState<string | null>(null);

  const noticeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const inviteHandledRef = useRef<boolean>(false);
  const syncInProgressRef = useRef<boolean>(false);

  const showNotice = useCallback((msg: string) => {
    setSyncNotice(msg);
    if (noticeTimerRef.current) clearTimeout(noticeTimerRef.current);
    noticeTimerRef.current = setTimeout(() => setSyncNotice(null), 3500);
  }, []);

  const refreshPendingQueue = useCallback(async () => {
    if (!user) {
      setPendingExpenses([]);
      return;
    }
    const items = await getPendingExpenses(user.id);
    setPendingExpenses(items);
  }, [user]);

  const loadGroups = useCallback(
    async (preferredGroupId?: number | null) => {
      if (!user) return;
      setGroupsLoading(true);
      setGlobalError(null);
      try {
        const token = await getToken();
        const res = await apiRequest<{ groups: GroupSummary[] }>('/api/groups', { token });
        setGroups(res.groups);
        await saveCachedGroups(user.id, res.groups);

        setActiveGroupId((prev) => {
          const targetId = preferredGroupId ?? prev;
          if (targetId && res.groups.some((g) => g.id === targetId)) {
            return targetId;
          }
          return res.groups[0]?.id ?? null;
        });

        if (res.groups.length === 0) {
          setDashboard(null);
          setSection('groups');
        }
      } catch (err) {
        if (err instanceof NetworkError || !navigator.onLine) {
          const cached = await getCachedGroups(user.id);
          if (cached) {
            setGroups(cached);
            setActiveGroupId((prev) => {
              const targetId = preferredGroupId ?? prev;
              if (targetId && cached.some((g) => g.id === targetId)) {
                return targetId;
              }
              return cached[0]?.id ?? null;
            });
          }
        } else {
          setGlobalError(err instanceof Error ? err.message : 'Failed to load groups.');
        }
      } finally {
        setGroupsLoading(false);
      }
    },
    [user, getToken]
  );

  const loadDashboard = useCallback(
    async (groupId: number, silent = false) => {
      if (!user) return;
      if (!silent) setDashboardLoading(true);
      setGlobalError(null);
      try {
        const token = await getToken();
        const data = await apiRequest<GroupDashboardData>(`/api/groups/${groupId}`, {
          token,
        });
        setDashboard(data);
        await saveCachedDashboard(user.id, groupId, data);
        setReportRefreshKey((k) => k + 1);
      } catch (err) {
        if (err instanceof NetworkError || !navigator.onLine) {
          const cached = await getCachedDashboard(user.id, groupId);
          if (cached) {
            setDashboard(cached);
          }
        } else {
          setGlobalError(err instanceof Error ? err.message : 'Failed to load group details.');
        }
      } finally {
        if (!silent) setDashboardLoading(false);
      }
    },
    [user, getToken]
  );

  const syncPendingExpenses = useCallback(
    async (manual = false) => {
      if (!user || syncInProgressRef.current) return;
      if (!navigator.onLine) {
        if (manual) showNotice('Still offline. Expenses will sync once internet connects.');
        return;
      }

      const items = await getPendingExpenses(user.id);
      const readyItems = items.filter((item) => item.status === 'pending' || manual);
      if (readyItems.length === 0) return;

      syncInProgressRef.current = true;
      setSyncingOffline(true);

      let syncedCount = 0;
      let hitNetworkFailure = false;

      try {
        const token = await getToken();
        for (const item of readyItems) {
          try {
            const body: Record<string, unknown> = {
              amount: item.amount,
              description: item.description,
              expenseDate: item.expenseDate,
              idempotencyKey: item.idempotencyKey,
            };
            if (user.isSpecial && item.paidByUserId !== user.id) {
              body.paidByUserId = item.paidByUserId;
            }
            await apiRequest(`/api/groups/${item.groupId}/expenses`, {
              method: 'POST',
              token,
              body,
            });
            await removePendingExpense(item.idempotencyKey);
            syncedCount += 1;
          } catch (err) {
            if (err instanceof NetworkError || !navigator.onLine) {
              hitNetworkFailure = true;
              break;
            }
            const msg =
              err instanceof ApiError ? err.message : 'Failed to sync expense.';
            await updatePendingExpenseStatus(item.idempotencyKey, 'failed', msg);
          }
        }

        await refreshPendingQueue();

        if (syncedCount > 0) {
          await loadGroups(activeGroupId);
          if (activeGroupId) {
            await loadDashboard(activeGroupId, true);
          }
          showNotice(
            `Synced ${syncedCount} offline ${syncedCount === 1 ? 'expense' : 'expenses'}.`
          );
        } else if (manual && hitNetworkFailure) {
          showNotice('Connection unavailable. Will retry automatically when online.');
        }
      } finally {
        syncInProgressRef.current = false;
        setSyncingOffline(false);
      }
    },
    [user, getToken, refreshPendingQueue, loadGroups, loadDashboard, activeGroupId, showNotice]
  );

  useEffect(() => {
    if (!user) {
      setGroups([]);
      setActiveGroupId(null);
      setDashboard(null);
      setPendingExpenses([]);
      setSelectedPaidByUserId(null);
      setAdminToken(null);
      inviteHandledRef.current = false;
      return;
    }

    setSelectedPaidByUserId(user.id);
    refreshPendingQueue();

    const bootstrap = async () => {
      if (pendingInviteCode && !inviteHandledRef.current && navigator.onLine) {
        inviteHandledRef.current = true;
        const code = pendingInviteCode;
        clearInviteFromUrl();
        try {
          const token = await getToken();
          const joined = await apiRequest<{
            group: { id: number; name: string };
            alreadyMember: boolean;
          }>('/api/groups/join', {
            method: 'POST',
            token,
            body: { inviteCode: code },
          });
          setPendingInviteCode(null);
          await loadGroups(joined.group.id);
          setSection('dashboard');
          showNotice(
            joined.alreadyMember
              ? `Opened ${joined.group.name}.`
              : `Joined ${joined.group.name}.`
          );
          return;
        } catch (err) {
          setGlobalError(err instanceof Error ? err.message : 'Invalid invitation link.');
          setPendingInviteCode(null);
        }
      }
      await loadGroups();
    };

    bootstrap();
  }, [user, pendingInviteCode, getToken, loadGroups, refreshPendingQueue, showNotice]);

  useEffect(() => {
    if (user && activeGroupId) {
      loadDashboard(activeGroupId);
    } else if (!activeGroupId) {
      setDashboard(null);
    }
  }, [user, activeGroupId, loadDashboard]);

  // Automatically sync pending expenses whenever connection is restored
  useEffect(() => {
    if (user && isOnline && pendingExpenses.some((p) => p.status === 'pending')) {
      syncPendingExpenses(false);
    }
  }, [user, isOnline, pendingExpenses, syncPendingExpenses]);

  useGroupRealtime({
    groupId: user && isOnline ? activeGroupId : null,
    getToken,
    onGroupEvent: (evt) => {
      if (activeGroupId) {
        loadDashboard(activeGroupId, true);
        loadGroups(activeGroupId);
        if (evt.actorId && user && evt.actorId !== user.id) {
          const actor = evt.actorName || 'A member';
          if (evt.event === 'expense:created') {
            showNotice(`${actor} recorded a new expense.`);
          } else if (evt.event === 'expense:updated') {
            showNotice(`${actor} updated an expense.`);
          } else if (evt.event === 'expense:deleted') {
            showNotice(`${actor} deleted an expense.`);
          } else if (evt.event === 'member:joined') {
            showNotice(`${actor} joined the group.`);
          }
        }
      }
    },
  });

  // Merge offline pending expenses for the active group into displayed dashboard
  const displayDashboard = useMemo<GroupDashboardData | null>(() => {
    if (!dashboard) return null;
    const groupPending = pendingExpenses.filter((p) => p.groupId === dashboard.group.id);
    if (groupPending.length === 0) return dashboard;

    let totalCents = Math.round(dashboard.totalSpending * 100);
    const memberTotals = new Map<number, { cents: number; count: number; base: MemberContribution }>();
    for (const r of dashboard.memberRanking) {
      memberTotals.set(r.userId, {
        cents: Math.round(r.totalPaid * 100),
        count: r.expenseCount,
        base: r,
      });
    }

    const pendingEntries: ExpenseEntry[] = groupPending.map((p, idx) => {
      const cents = Math.round(p.amount * 100);
      totalCents += cents;
      const existingMember = memberTotals.get(p.paidByUserId);
      if (existingMember) {
        existingMember.cents += cents;
        existingMember.count += 1;
      }

      return {
        id: -(idx + 1),
        groupId: p.groupId,
        paidBy: p.paidByUserId,
        paidByName: p.paidByName,
        amount: p.amount,
        description: p.description,
        expenseDate: p.expenseDate,
        createdAt: p.createdAt,
        updatedAt: p.idempotencyKey,
        pendingSync: true,
        pendingStatus: p.status,
        pendingError: p.errorMessage,
      };
    });

    const updatedRanking: MemberContribution[] = Array.from(memberTotals.values())
      .sort((a, b) => {
        if (b.cents !== a.cents) return b.cents - a.cents;
        return a.base.name.localeCompare(b.base.name);
      })
      .map((entry, idx) => ({
        ...entry.base,
        totalPaid: Math.round(entry.cents) / 100,
        expenseCount: entry.count,
        rank: idx + 1,
        sharePercent: totalCents > 0 ? Math.round((entry.cents / totalCents) * 1000) / 10 : 0,
      }));

    return {
      ...dashboard,
      totalSpending: Math.round(totalCents) / 100,
      expenseCount: dashboard.expenseCount + groupPending.length,
      memberRanking: updatedRanking,
      expenses: [...pendingEntries, ...dashboard.expenses],
    };
  }, [dashboard, pendingExpenses]);

  const handleCreateGroup = async (name: string) => {
    const token = await getToken();
    const res = await apiRequest<{ group: GroupSummary }>('/api/groups', {
      method: 'POST',
      token,
      body: { name },
    });
    await loadGroups(res.group.id);
    setSection('dashboard');
    showNotice(`Created ${res.group.name}.`);
  };

  const handleJoinGroup = async (inviteCode: string) => {
    const token = await getToken();
    const res = await apiRequest<{
      group: { id: number; name: string };
      alreadyMember: boolean;
    }>('/api/groups/join', {
      method: 'POST',
      token,
      body: { inviteCode },
    });
    await loadGroups(res.group.id);
    setSection('dashboard');
    return { groupName: res.group.name, alreadyMember: res.alreadyMember };
  };

  const handleLeaveGroup = async (groupId: number) => {
    const token = await getToken();
    await apiRequest('/api/groups/' + groupId + '/leave', {
      method: 'POST',
      token,
    });
    await loadGroups(null);
    setSection('groups');
    showNotice('You left the group.');
  };

  const handleSaveExpense = async (payload: {
    amount: number;
    description: string;
    expenseDate: string;
    idempotencyKey: string;
    paidByUserId: number;
    paidByName: string;
  }): Promise<{ queuedOffline: boolean }> => {
    if (!user || !activeGroupId) throw new Error('Select a group first.');
    const activeGroupObj = groups.find((g) => g.id === activeGroupId);

    const queueLocally = async () => {
      await enqueuePendingExpense({
        idempotencyKey: payload.idempotencyKey,
        ownerUserId: user.id,
        groupId: activeGroupId,
        groupName: activeGroupObj?.name || 'Group',
        paidByUserId: payload.paidByUserId,
        paidByName: payload.paidByName,
        amount: payload.amount,
        description: payload.description,
        expenseDate: payload.expenseDate,
        createdAt: new Date().toISOString(),
        status: 'pending',
      });
      await refreshPendingQueue();
    };

    if (!navigator.onLine) {
      await queueLocally();
      return { queuedOffline: true };
    }

    try {
      const token = await getToken();
      const body: Record<string, unknown> = {
        amount: payload.amount,
        description: payload.description,
        expenseDate: payload.expenseDate,
        idempotencyKey: payload.idempotencyKey,
      };
      if (user.isSpecial && payload.paidByUserId !== user.id) {
        body.paidByUserId = payload.paidByUserId;
      }

      await apiRequest(`/api/groups/${activeGroupId}/expenses`, {
        method: 'POST',
        token,
        body,
      });
      await Promise.all([loadDashboard(activeGroupId, true), loadGroups(activeGroupId)]);
      return { queuedOffline: false };
    } catch (err) {
      if (err instanceof NetworkError || !navigator.onLine) {
        await queueLocally();
        return { queuedOffline: true };
      }
      throw err;
    }
  };

  const handleUpdateExpense = async (
    expenseId: number,
    payload: { amount: number; description: string; expenseDate: string }
  ) => {
    if (!activeGroupId) return;
    const token = await getToken();
    await apiRequest(`/api/groups/${activeGroupId}/expenses/${expenseId}`, {
      method: 'PATCH',
      token,
      body: payload,
    });
    await Promise.all([loadDashboard(activeGroupId, true), loadGroups(activeGroupId)]);
    showNotice('Expense updated.');
  };

  const handleDeleteExpense = async (expenseId: number) => {
    if (!activeGroupId) return;
    const token = await getToken();
    await apiRequest(`/api/groups/${activeGroupId}/expenses/${expenseId}`, {
      method: 'DELETE',
      token,
    });
    await Promise.all([loadDashboard(activeGroupId, true), loadGroups(activeGroupId)]);
    showNotice('Expense deleted.');
  };

  const handleDiscardPending = async (idempotencyKey: string) => {
    await removePendingExpense(idempotencyKey);
    await refreshPendingQueue();
  };

  if (authLoading) {
    return (
      <div className="min-h-screen bg-white flex items-center justify-center">
        <div className="text-sm text-[#777777]">Loading Hisab...</div>
      </div>
    );
  }

  if (!user) {
    return <AuthScreen pendingInviteCode={pendingInviteCode} />;
  }

  const activeGroup = groups.find((g) => g.id === activeGroupId) ?? null;
  const isSpecialUser = Boolean(user.isSpecial);

  const navItems: Array<{
    id: AppSection;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
    requiresGroup?: boolean;
  }> = [
    { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard, requiresGroup: true },
    { id: 'add', label: 'Add Expense', icon: Plus, requiresGroup: true },
    { id: 'history', label: 'Expense History', icon: Clock, requiresGroup: true },
    { id: 'reports', label: 'Monthly Reports', icon: BarChart3, requiresGroup: true },
    { id: 'details', label: 'Group Details', icon: Settings2, requiresGroup: true },
    { id: 'groups', label: 'My Groups', icon: Users },
    { id: 'admin', label: 'Admin', icon: Shield },
  ];

  const handleNavigate = (target: AppSection) => {
    if (target !== 'groups' && target !== 'admin' && !activeGroupId) {
      setSection('groups');
      return;
    }
    if (target === 'add') {
      setSelectedPaidByUserId(user.id);
    }
    setSection(target);
    window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
  };

  const handleAddForMember = (memberUserId: number) => {
    setSelectedPaidByUserId(memberUserId);
    setSection('add');
    window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
  };

  return (
    <div className="min-h-screen bg-white text-[#111111] flex flex-col md:flex-row">
      {/* Desktop Left Sidebar */}
      <aside className="hidden md:flex md:w-64 md:flex-col md:fixed md:inset-y-0 border-r border-[#E5E5E5] bg-white px-5 py-6 justify-between">
        <div className="space-y-8">
          <div className="px-2">
            <span className="text-xl font-bold tracking-tight text-[#111111] whitespace-nowrap">
              Hisab
            </span>
          </div>

          {groups.length > 0 && (
            <div>
              <label
                htmlFor="desktop-group-switcher"
                className="block px-2 text-xs text-[#777777] mb-1.5"
              >
                Active Group
              </label>
              <div className="relative">
                <select
                  id="desktop-group-switcher"
                  value={activeGroupId ?? ''}
                  onChange={(e) => {
                    const nextId = Number(e.target.value);
                    if (nextId) {
                      setActiveGroupId(nextId);
                      if (section === 'groups') setSection('dashboard');
                    }
                  }}
                  className="w-full min-h-[44px] appearance-none pl-3 pr-9 rounded-xl border border-[#E5E5E5] bg-[#FAFAFA] text-sm font-medium text-[#111111] focus:outline-none focus:border-[#111111] truncate"
                >
                  {groups.map((g) => (
                    <option key={g.id} value={g.id}>
                      {g.name}
                    </option>
                  ))}
                </select>
                <ChevronDown className="w-4 h-4 text-[#777777] absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              </div>
            </div>
          )}

          <nav className="space-y-1" aria-label="Main navigation">
            {navItems.map((item) => {
              const Icon = item.icon;
              const disabled = Boolean(item.requiresGroup && !activeGroupId);
              const isActive = section === item.id;

              return (
                <button
                  key={item.id}
                  type="button"
                  disabled={disabled}
                  onClick={() => handleNavigate(item.id)}
                  className={`w-full min-h-[44px] px-3 rounded-xl text-sm font-medium flex items-center gap-3 transition-colors whitespace-nowrap ${
                    isActive
                      ? 'bg-[#111111] text-white'
                      : disabled
                      ? 'text-[#BBBBBB] cursor-not-allowed'
                      : 'text-[#555555] hover:text-[#111111] hover:bg-[#F5F5F5]'
                  }`}
                >
                  <Icon className="w-4 h-4 shrink-0" />
                  <span>{item.label}</span>
                </button>
              );
            })}
          </nav>
        </div>

        <div className="space-y-3">
          <PWAInstallButton />

          <button
            type="button"
            onClick={() => setProfileOpen(true)}
            className="w-full min-h-[48px] px-3 py-2 rounded-xl border border-[#E5E5E5] bg-white hover:bg-[#FAFAFA] transition-colors flex items-center gap-3 text-left"
          >
            <span className="w-8 h-8 rounded-full bg-[#111111] text-white text-xs font-semibold flex items-center justify-center shrink-0">
              {user.name.slice(0, 1).toUpperCase()}
            </span>
            <div className="min-w-0 flex-1">
              <p className="text-sm font-medium text-[#111111] truncate">{user.name}</p>
              <p className="text-xs text-[#777777] truncate">{user.email}</p>
            </div>
          </button>
        </div>
      </aside>

      {/* Mobile Sticky Top Header (48px) */}
      <header className="md:hidden sticky top-0 z-30 h-12 bg-white/95 backdrop-blur-md border-b border-[#E5E5E5] px-4 flex items-center justify-between gap-3">
        <div className="flex items-center gap-2 min-w-0">
          <span className="text-base font-bold tracking-tight text-[#111111] shrink-0">
            Hisab
          </span>
          {activeGroup && (
            <>
              <span className="text-[#CCCCCC]" aria-hidden="true">
                /
              </span>
              <button
                type="button"
                onClick={() => handleNavigate('groups')}
                className="text-sm font-medium text-[#111111] truncate max-w-[160px]"
              >
                {activeGroup.name}
              </button>
            </>
          )}
        </div>

        <div className="flex items-center gap-1 shrink-0">
          {activeGroup && (
            <button
              type="button"
              aria-label="Group details"
              onClick={() => handleNavigate('details')}
              className={`min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl ${
                section === 'details' ? 'text-[#111111]' : 'text-[#777777]'
              }`}
            >
              <Settings2 className="w-4 h-4" />
            </button>
          )}
          <button
            type="button"
            aria-label="Admin section"
            onClick={() => handleNavigate('admin')}
            className={`min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl ${
              section === 'admin' ? 'text-[#111111]' : 'text-[#777777]'
            }`}
          >
            <Shield className="w-4 h-4" />
          </button>
          <button
            type="button"
            aria-label="Account profile"
            onClick={() => setProfileOpen(true)}
            className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-[#111111]"
          >
            <User className="w-4 h-4" />
          </button>
        </div>
      </header>

      {/* Main Content Area */}
      <main className="flex-1 md:pl-64 pb-24 md:pb-12">
        <div className="max-w-4xl mx-auto px-4 sm:px-8 py-6 sm:py-10">
          {/* Offline / Pending Sync Status Bar */}
          {(!isOnline || pendingExpenses.length > 0) && (
            <div className="mb-6 border border-[#E5E5E5] bg-[#FAFAFA] rounded-xl px-4 py-3 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
              <div className="flex items-center gap-2.5 text-xs text-[#111111]">
                {!isOnline && <WifiOff className="w-4 h-4 shrink-0" />}
                <span>
                  {!isOnline
                    ? pendingExpenses.length > 0
                      ? `Offline · ${pendingExpenses.length} ${
                          pendingExpenses.length === 1 ? 'expense' : 'expenses'
                        } waiting to sync`
                      : 'Offline mode · You can still record expenses'
                    : `${pendingExpenses.length} ${
                        pendingExpenses.length === 1 ? 'expense' : 'expenses'
                      } queued for sync`}
                </span>
              </div>

              {isOnline && pendingExpenses.length > 0 && (
                <button
                  type="button"
                  disabled={syncingOffline}
                  onClick={() => syncPendingExpenses(true)}
                  className="min-h-[36px] px-3.5 rounded-lg bg-[#111111] text-white text-xs font-medium hover:bg-[#2A2A2A] transition-colors inline-flex items-center justify-center gap-1.5 whitespace-nowrap self-start sm:self-auto disabled:opacity-50"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${syncingOffline ? 'animate-spin' : ''}`} />
                  <span>{syncingOffline ? 'Syncing...' : 'Sync Now'}</span>
                </button>
              )}
            </div>
          )}

          {globalError && (
            <div
              role="alert"
              className="mb-6 border border-[#111111] bg-[#FAFAFA] rounded-xl px-4 py-3 text-sm text-[#111111] flex items-center justify-between gap-3"
            >
              <span>{globalError}</span>
              <button
                type="button"
                onClick={() => setGlobalError(null)}
                className="text-xs font-medium underline shrink-0"
              >
                Dismiss
              </button>
            </div>
          )}

          {syncNotice && (
            <div className="mb-6 border border-[#E5E5E5] bg-[#FAFAFA] rounded-xl px-4 py-2.5 text-xs font-medium text-[#111111]">
              {syncNotice}
            </div>
          )}

          {section === 'admin' ? (
            <AdminView
              getToken={getToken}
              adminToken={adminToken}
              onSetAdminToken={setAdminToken}
              currentUserId={user.id}
            />
          ) : section === 'groups' || !activeGroup ? (
            <GroupsView
              groups={groups}
              activeGroupId={activeGroupId}
              loading={groupsLoading}
              initialInviteCode={pendingInviteCode}
              onSelectGroup={(id) => {
                setActiveGroupId(id);
                setSection('dashboard');
              }}
              onCreateGroup={handleCreateGroup}
              onJoinGroup={handleJoinGroup}
            />
          ) : section === 'dashboard' ? (
            <DashboardView
              dashboard={displayDashboard}
              loading={dashboardLoading}
              currentUserId={user.id}
              isSpecialUser={isSpecialUser}
              onNavigate={handleNavigate}
              onAddForMember={handleAddForMember}
            />
          ) : section === 'add' ? (
            <AddExpenseView
              groupName={activeGroup.name}
              currentUserId={user.id}
              currentUserName={user.name}
              isSpecialUser={isSpecialUser}
              members={displayDashboard?.members ?? []}
              initialPaidByUserId={selectedPaidByUserId ?? user.id}
              isOnline={isOnline}
              onSaveExpense={handleSaveExpense}
              onDone={() => handleNavigate('dashboard')}
            />
          ) : section === 'history' ? (
            <HistoryView
              groupName={activeGroup.name}
              expenses={displayDashboard?.expenses ?? []}
              members={displayDashboard?.members ?? []}
              currentUserId={user.id}
              isSpecialUser={isSpecialUser}
              loading={dashboardLoading}
              onUpdateExpense={handleUpdateExpense}
              onDeleteExpense={handleDeleteExpense}
              onDiscardPending={handleDiscardPending}
              onGoToAdd={() => handleNavigate('add')}
            />
          ) : section === 'reports' ? (
            <ReportsView
              groupId={activeGroup.id}
              groupName={activeGroup.name}
              availableMonths={displayDashboard?.availableMonths ?? []}
              refreshKey={reportRefreshKey}
              getToken={getToken}
            />
          ) : (
            <GroupDetailsView
              dashboard={displayDashboard}
              currentUserId={user.id}
              isSpecialUser={isSpecialUser}
              onAddForMember={handleAddForMember}
              onLeaveGroup={handleLeaveGroup}
            />
          )}
        </div>
      </main>

      {/* Mobile Fixed Bottom Navigation Bar (64px) */}
      <nav
        aria-label="Mobile navigation"
        className="md:hidden fixed bottom-0 left-0 right-0 z-40 h-16 bg-white/95 backdrop-blur-md border-t border-[#E5E5E5] grid grid-cols-5 items-center"
      >
        {(
          [
            { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
            { id: 'groups', label: 'Groups', icon: Users },
            { id: 'add', label: 'Add', icon: Plus },
            { id: 'history', label: 'History', icon: Clock },
            { id: 'reports', label: 'Reports', icon: BarChart3 },
          ] as Array<{
            id: AppSection;
            label: string;
            icon: React.ComponentType<{ className?: string }>;
          }>
        ).map((tab) => {
          const Icon = tab.icon;
          const isActive = section === tab.id;
          const disabled = tab.id !== 'groups' && !activeGroupId;
          return (
            <button
              key={tab.id}
              type="button"
              disabled={disabled}
              onClick={() => handleNavigate(tab.id)}
              className={`min-h-[44px] flex flex-col items-center justify-center gap-0.5 transition-colors ${
                tab.id === 'add' && !disabled
                  ? 'text-[#111111]'
                  : isActive
                  ? 'text-[#111111]'
                  : disabled
                  ? 'text-[#CCCCCC]'
                  : 'text-[#777777]'
              }`}
            >
              {tab.id === 'add' ? (
                <span
                  className={`w-8 h-8 rounded-full flex items-center justify-center ${
                    disabled ? 'bg-[#E5E5E5] text-white' : 'bg-[#111111] text-white'
                  }`}
                >
                  <Icon className="w-4 h-4" />
                </span>
              ) : (
                <Icon className="w-5 h-5" />
              )}
              <span className="text-[10px] font-medium tracking-tight whitespace-nowrap">
                {tab.label}
              </span>
            </button>
          );
        })}
      </nav>

      {profileOpen && (
        <ProfileModal
          user={user}
          onClose={() => setProfileOpen(false)}
          onOpenAdmin={() => {
            setProfileOpen(false);
            handleNavigate('admin');
          }}
          onUpdateName={async (newName) => {
            await updateName(newName);
            if (activeGroupId) {
              await loadDashboard(activeGroupId, true);
            }
          }}
          onLogout={async () => {
            setProfileOpen(false);
            setAdminToken(null);
            await logout();
          }}
        />
      )}
    </div>
  );
}

export default function App() {
  return (
    <AuthProvider>
      <WorkspaceApp />
    </AuthProvider>
  );
}
