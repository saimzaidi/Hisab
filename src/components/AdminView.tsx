import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Lock, RefreshCw, Search, Shield, Users } from 'lucide-react';
import { ApiError, apiRequest } from '../lib/api';
import { formatExpenseTime, formatPKR } from '../lib/format';
import { AdminOverviewData } from '../types';

interface AdminViewProps {
  getToken: () => Promise<string | null>;
  adminToken: string | null;
  onSetAdminToken: (token: string | null) => void;
  currentUserId: number;
}

function formatJoinedDate(iso: string): string {
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return iso;
  return new Intl.DateTimeFormat('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  }).format(dt);
}

export function AdminView({
  getToken,
  adminToken,
  onSetAdminToken,
  currentUserId,
}: AdminViewProps) {
  const [checkingStatus, setCheckingStatus] = useState(true);
  const [configured, setConfigured] = useState(true);
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [overview, setOverview] = useState<AdminOverviewData | null>(null);
  const [loadingOverview, setLoadingOverview] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [providerFilter, setProviderFilter] = useState<'all' | 'Google' | 'Email'>('all');

  const fetchOverview = useCallback(
    async (activeAdminToken: string) => {
      setLoadingOverview(true);
      setError(null);
      try {
        const token = await getToken();
        const data = await apiRequest<AdminOverviewData>('/api/admin/overview', {
          token,
          headers: { 'X-Admin-Token': activeAdminToken },
        });
        setOverview(data);
      } catch (err) {
        if (err instanceof ApiError && (err.status === 401 || err.status === 403)) {
          onSetAdminToken(null);
          setOverview(null);
        }
        setError(err instanceof Error ? err.message : 'Failed to load admin overview.');
      } finally {
        setLoadingOverview(false);
      }
    },
    [getToken, onSetAdminToken]
  );

  useEffect(() => {
    let active = true;
    const init = async () => {
      setCheckingStatus(true);
      setError(null);
      try {
        const token = await getToken();
        const headers: Record<string, string> = {};
        if (adminToken) {
          headers['X-Admin-Token'] = adminToken;
        }
        const status = await apiRequest<{ configured: boolean; unlocked: boolean }>(
          '/api/admin/status',
          { token, headers }
        );
        if (!active) return;
        setConfigured(status.configured);
        if (adminToken && status.unlocked) {
          await fetchOverview(adminToken);
        } else if (adminToken && !status.unlocked) {
          onSetAdminToken(null);
          setOverview(null);
        }
      } catch (err) {
        if (!active) return;
        setError(err instanceof Error ? err.message : 'Unable to check admin status.');
      } finally {
        if (active) setCheckingStatus(false);
      }
    };

    init();
    return () => {
      active = false;
    };
  }, [getToken, adminToken, onSetAdminToken, fetchOverview]);

  const handleUnlock = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!password) {
      setError('Please enter the admin password.');
      return;
    }
    setSubmitting(true);
    try {
      const token = await getToken();
      const res = await apiRequest<{ adminToken: string }>('/api/admin/unlock', {
        method: 'POST',
        token,
        body: { password },
      });
      setPassword('');
      onSetAdminToken(res.adminToken);
      await fetchOverview(res.adminToken);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Incorrect admin password.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleClaim = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (password.length < 6) {
      setError('Admin password must be at least 6 characters.');
      return;
    }
    if (password !== confirmPassword) {
      setError('Passwords do not match.');
      return;
    }
    setSubmitting(true);
    try {
      const token = await getToken();
      const res = await apiRequest<{ adminToken: string }>('/api/admin/claim', {
        method: 'POST',
        token,
        body: { password },
      });
      setConfigured(true);
      setPassword('');
      setConfirmPassword('');
      onSetAdminToken(res.adminToken);
      await fetchOverview(res.adminToken);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save admin password.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleLock = () => {
    onSetAdminToken(null);
    setOverview(null);
    setPassword('');
    setError(null);
  };

  const filteredUsers = useMemo(() => {
    if (!overview) return [];
    const q = searchQuery.trim().toLowerCase();
    return overview.users.filter((u) => {
      if (providerFilter !== 'all' && u.authProvider !== providerFilter) {
        return false;
      }
      if (!q) return true;
      return (
        u.name.toLowerCase().includes(q) ||
        u.email.toLowerCase().includes(q)
      );
    });
  }, [overview, searchQuery, providerFilter]);

  if (checkingStatus) {
    return (
      <div className="max-w-md mx-auto py-12">
        <div className="border border-[#E5E5E5] rounded-2xl p-6 text-sm text-[#777777]">
          Checking admin access...
        </div>
      </div>
    );
  }

  if (!configured && !adminToken) {
    return (
      <div className="max-w-md mx-auto py-6 sm:py-10">
        <div className="border border-[#E5E5E5] rounded-2xl bg-white p-6 sm:p-8 space-y-6">
          <div className="space-y-2">
            <div className="w-10 h-10 rounded-xl border border-[#E5E5E5] flex items-center justify-center">
              <Shield className="w-5 h-5 text-[#111111]" />
            </div>
            <h1 className="text-2xl font-semibold tracking-tight text-[#111111]">
              Set Up Admin Password
            </h1>
            <p className="text-sm text-[#777777] leading-relaxed">
              Create your admin password to protect member account counts and sign-up details.
            </p>
          </div>

          <form onSubmit={handleClaim} className="space-y-4">
            <div>
              <label htmlFor="admin-claim-password" className="block text-xs text-[#777777] mb-1.5">
                Admin Password
              </label>
              <input
                id="admin-claim-password"
                type="password"
                autoComplete="new-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Minimum 6 characters"
                disabled={submitting}
                className="w-full min-h-[48px] px-3.5 rounded-xl border border-[#E5E5E5] bg-white text-base text-[#111111] placeholder:text-[#A3A3A3] focus:outline-none focus:border-[#111111]"
              />
            </div>

            <div>
              <label htmlFor="admin-claim-confirm" className="block text-xs text-[#777777] mb-1.5">
                Confirm Admin Password
              </label>
              <input
                id="admin-claim-confirm"
                type="password"
                autoComplete="new-password"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                placeholder="Re-enter admin password"
                disabled={submitting}
                className="w-full min-h-[48px] px-3.5 rounded-xl border border-[#E5E5E5] bg-white text-base text-[#111111] placeholder:text-[#A3A3A3] focus:outline-none focus:border-[#111111]"
              />
            </div>

            {error && (
              <div
                role="alert"
                className="border border-[#111111] bg-[#FAFAFA] rounded-xl px-4 py-3 text-sm text-[#111111]"
              >
                {error}
              </div>
            )}

            <button
              type="submit"
              disabled={submitting}
              className="w-full min-h-[48px] rounded-xl bg-[#111111] text-white text-sm font-medium hover:bg-[#2A2A2A] transition-colors disabled:opacity-50"
            >
              {submitting ? 'Saving...' : 'Save & Open Admin'}
            </button>
          </form>
        </div>
      </div>
    );
  }

  if (!adminToken) {
    return (
      <div className="max-w-md mx-auto py-6 sm:py-10">
        <div className="border border-[#E5E5E5] rounded-2xl bg-white p-6 sm:p-8 space-y-6">
          <div className="space-y-2">
            <div className="w-10 h-10 rounded-xl border border-[#E5E5E5] flex items-center justify-center">
              <Lock className="w-5 h-5 text-[#111111]" />
            </div>
            <h1 className="text-2xl font-semibold tracking-tight text-[#111111]">
              Admin Access
            </h1>
            <p className="text-sm text-[#777777] leading-relaxed">
              Enter the admin password to view how many accounts have been created and who has joined Hisab.
            </p>
          </div>

          <form onSubmit={handleUnlock} className="space-y-4">
            <div>
              <label htmlFor="admin-password" className="block text-xs text-[#777777] mb-1.5">
                Admin Password
              </label>
              <input
                id="admin-password"
                type="password"
                autoComplete="current-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Enter admin password"
                disabled={submitting}
                className="w-full min-h-[48px] px-3.5 rounded-xl border border-[#E5E5E5] bg-white text-base text-[#111111] placeholder:text-[#A3A3A3] focus:outline-none focus:border-[#111111]"
              />
            </div>

            {error && (
              <div
                role="alert"
                className="border border-[#111111] bg-[#FAFAFA] rounded-xl px-4 py-3 text-sm text-[#111111]"
              >
                {error}
              </div>
            )}

            <button
              type="submit"
              disabled={submitting}
              className="w-full min-h-[48px] rounded-xl bg-[#111111] text-white text-sm font-medium hover:bg-[#2A2A2A] transition-colors disabled:opacity-50"
            >
              {submitting ? 'Verifying...' : 'Unlock Admin'}
            </button>
          </form>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-10">
      <section className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-4 border-b border-[#E5E5E5] pb-6">
        <div>
          <p className="text-xs text-[#777777] mb-1.5">Admin Section</p>
          <h1 className="text-2xl sm:text-3xl font-semibold tracking-tight text-[#111111]">
            People & App Overview
          </h1>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            disabled={loadingOverview}
            onClick={() => fetchOverview(adminToken)}
            className="min-h-[44px] px-4 rounded-xl border border-[#E5E5E5] bg-white text-sm font-medium text-[#111111] hover:border-[#111111] transition-colors inline-flex items-center gap-2 disabled:opacity-50"
          >
            <RefreshCw className={`w-4 h-4 ${loadingOverview ? 'animate-spin' : ''}`} />
            <span>Refresh</span>
          </button>
          <button
            type="button"
            onClick={handleLock}
            className="min-h-[44px] px-4 rounded-xl bg-[#111111] text-white text-sm font-medium hover:bg-[#2A2A2A] transition-colors inline-flex items-center gap-2"
          >
            <Lock className="w-4 h-4" />
            <span>Lock</span>
          </button>
        </div>
      </section>

      {error && (
        <div
          role="alert"
          className="border border-[#111111] bg-[#FAFAFA] rounded-xl px-4 py-3 text-sm text-[#111111]"
        >
          {error}
        </div>
      )}

      {loadingOverview && !overview ? (
        <div className="space-y-6 animate-pulse">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="h-24 bg-[#F7F7F7] rounded-2xl border border-[#E5E5E5]" />
            <div className="h-24 bg-[#F7F7F7] rounded-2xl border border-[#E5E5E5]" />
            <div className="h-24 bg-[#F7F7F7] rounded-2xl border border-[#E5E5E5]" />
            <div className="h-24 bg-[#F7F7F7] rounded-2xl border border-[#E5E5E5]" />
          </div>
          <div className="h-64 bg-[#F7F7F7] rounded-2xl border border-[#E5E5E5]" />
        </div>
      ) : overview ? (
        <>
          {/* Summary KPI Grid */}
          <section className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="border border-[#E5E5E5] rounded-2xl p-4 sm:p-5 bg-white">
              <p className="text-xs text-[#777777]">Accounts Created</p>
              <p className="mt-2 text-2xl sm:text-3xl font-semibold tracking-tight text-[#111111] tabular-nums">
                {overview.summary.totalUsers}
              </p>
              <p className="mt-1.5 text-xs text-[#777777] tabular-nums">
                {overview.summary.googleUsers} Google · {overview.summary.emailUsers} Email
              </p>
            </div>

            <div className="border border-[#E5E5E5] rounded-2xl p-4 sm:p-5 bg-white">
              <p className="text-xs text-[#777777]">Joined Last 7 Days</p>
              <p className="mt-2 text-2xl sm:text-3xl font-semibold tracking-tight text-[#111111] tabular-nums">
                {overview.summary.recentSignups7d}
              </p>
              <p className="mt-1.5 text-xs text-[#777777]">Recent sign-ups</p>
            </div>

            <div className="border border-[#E5E5E5] rounded-2xl p-4 sm:p-5 bg-white">
              <p className="text-xs text-[#777777]">Total Groups</p>
              <p className="mt-2 text-2xl sm:text-3xl font-semibold tracking-tight text-[#111111] tabular-nums">
                {overview.summary.totalGroups}
              </p>
              <p className="mt-1.5 text-xs text-[#777777] tabular-nums">
                {overview.summary.totalExpenses} expenses logged
              </p>
            </div>

            <div className="border border-[#E5E5E5] rounded-2xl p-4 sm:p-5 bg-white">
              <p className="text-xs text-[#777777]">Total Recorded</p>
              <p className="mt-2 text-2xl sm:text-3xl font-semibold tracking-tight text-[#111111] tabular-nums truncate">
                {formatPKR(overview.summary.totalVolume)}
              </p>
              <p className="mt-1.5 text-xs text-[#777777]">Across all groups</p>
            </div>
          </section>

          {/* Registered Users Directory */}
          <section className="space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
              <div>
                <h2 className="text-lg font-semibold text-[#111111] flex items-center gap-2">
                  <Users className="w-4 h-4" />
                  <span>People Joined ({filteredUsers.length})</span>
                </h2>
                <p className="text-xs text-[#777777] mt-0.5">
                  Every account registered on Hisab, newest first.
                </p>
              </div>

              <div className="flex flex-col sm:flex-row gap-2 sm:items-center">
                <div className="relative">
                  <Search className="w-4 h-4 text-[#777777] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="search"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Search name or email..."
                    aria-label="Search registered users"
                    className="w-full sm:w-56 min-h-[40px] pl-9 pr-3 rounded-xl border border-[#E5E5E5] bg-white text-sm text-[#111111] placeholder:text-[#A3A3A3] focus:outline-none focus:border-[#111111]"
                  />
                </div>

                <div className="grid grid-cols-3 p-1 bg-[#F5F5F5] rounded-xl">
                  {(['all', 'Google', 'Email'] as const).map((opt) => (
                    <button
                      key={opt}
                      type="button"
                      onClick={() => setProviderFilter(opt)}
                      className={`min-h-[32px] px-2.5 rounded-lg text-xs font-medium transition-colors ${
                        providerFilter === opt
                          ? 'bg-white text-[#111111] border border-[#E5E5E5]'
                          : 'text-[#777777] hover:text-[#111111]'
                      }`}
                    >
                      {opt === 'all' ? 'All' : opt}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {filteredUsers.length === 0 ? (
              <div className="border border-[#E5E5E5] rounded-2xl p-6 text-sm text-[#777777]">
                No matching accounts found.
              </div>
            ) : (
              <div className="border border-[#E5E5E5] rounded-2xl bg-white divide-y divide-[#E5E5E5] overflow-hidden">
                {filteredUsers.map((person) => (
                  <div
                    key={person.id}
                    className="p-4 sm:px-5 sm:py-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="text-sm font-semibold text-[#111111]">
                          {person.name}
                        </span>
                        {person.id === currentUserId && (
                          <span className="text-xs text-[#777777]">(You)</span>
                        )}
                        <span className="text-xs text-[#777777]">·</span>
                        <span className="text-xs text-[#777777]">{person.authProvider}</span>
                      </div>
                      <p className="text-xs text-[#777777] truncate mt-0.5">{person.email}</p>
                      <p className="text-xs text-[#777777] mt-1 tabular-nums">
                        Joined {formatJoinedDate(person.createdAt)}
                        {formatExpenseTime(person.createdAt)
                          ? ` at ${formatExpenseTime(person.createdAt)}`
                          : ''}
                      </p>
                    </div>

                    <div className="flex items-center sm:flex-col sm:items-end justify-between gap-1 shrink-0">
                      <span className="text-sm font-semibold text-[#111111] tabular-nums">
                        {formatPKR(person.totalSpent)}
                      </span>
                      <span className="text-xs text-[#777777] tabular-nums">
                        {person.groupsJoined} {person.groupsJoined === 1 ? 'group' : 'groups'} ·{' '}
                        {person.expensesPaidCount}{' '}
                        {person.expensesPaidCount === 1 ? 'expense' : 'expenses'}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>

          {/* Groups Summary */}
          <section className="space-y-4">
            <div>
              <h2 className="text-lg font-semibold text-[#111111]">
                Groups Overview ({overview.groups.length})
              </h2>
              <p className="text-xs text-[#777777] mt-0.5">
                All expense groups created across the app.
              </p>
            </div>

            {overview.groups.length === 0 ? (
              <div className="border border-[#E5E5E5] rounded-2xl p-6 text-sm text-[#777777]">
                No groups created yet.
              </div>
            ) : (
              <div className="border border-[#E5E5E5] rounded-2xl bg-white divide-y divide-[#E5E5E5] overflow-hidden">
                {overview.groups.map((grp) => (
                  <div
                    key={grp.id}
                    className="p-4 sm:px-5 sm:py-4 flex items-center justify-between gap-4"
                  >
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-[#111111] truncate">{grp.name}</p>
                      <p className="text-xs text-[#777777] mt-0.5 tabular-nums">
                        Created {formatJoinedDate(grp.createdAt)} · {grp.memberCount}{' '}
                        {grp.memberCount === 1 ? 'member' : 'members'}
                      </p>
                    </div>
                    <div className="text-right shrink-0">
                      <p className="text-sm font-semibold text-[#111111] tabular-nums">
                        {formatPKR(grp.totalSpending)}
                      </p>
                      <p className="text-xs text-[#777777] tabular-nums">
                        {grp.expenseCount} {grp.expenseCount === 1 ? 'expense' : 'expenses'}
                      </p>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>
        </>
      ) : null}
    </div>
  );
}
