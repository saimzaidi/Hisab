import React, { useState } from 'react';
import { Copy, Check, LogOut, Plus } from 'lucide-react';
import { GroupDashboardData } from '../types';
import { formatExpenseDate, formatPKR } from '../lib/format';

interface GroupDetailsViewProps {
  dashboard: GroupDashboardData | null;
  currentUserId: number;
  isSpecialUser: boolean;
  onAddForMember: (memberUserId: number) => void;
  onLeaveGroup: (groupId: number) => Promise<void>;
}

export function GroupDetailsView({
  dashboard,
  currentUserId,
  isSpecialUser,
  onAddForMember,
  onLeaveGroup,
}: GroupDetailsViewProps) {
  const [copiedField, setCopiedField] = useState<'code' | 'link' | null>(null);
  const [confirmingLeave, setConfirmingLeave] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!dashboard) return null;

  const inviteLink = `${window.location.origin}/?invite=${dashboard.group.inviteCode}`;
  const memberSpendMap = new Map<number, number>();
  for (const r of dashboard.memberRanking) {
    memberSpendMap.set(r.userId, r.totalPaid);
  }

  const copyText = async (value: string, field: 'code' | 'link') => {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedField(field);
      setTimeout(() => setCopiedField(null), 2000);
    } catch {
      setError('Could not copy automatically. Please select and copy manually.');
    }
  };

  const handleLeave = async () => {
    setError(null);
    setLeaving(true);
    try {
      await onLeaveGroup(dashboard.group.id);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to leave group.');
      setLeaving(false);
    }
  };

  return (
    <div className="space-y-10">
      <section className="border-b border-[#E5E5E5] pb-6">
        <p className="text-xs text-[#777777] mb-1.5">Group Settings & Members</p>
        <h1 className="text-2xl sm:text-3xl font-semibold tracking-tight text-[#111111]">
          {dashboard.group.name}
        </h1>
      </section>

      {/* Invite Friends */}
      <section className="border border-[#E5E5E5] rounded-2xl p-6 bg-white space-y-5">
        <div>
          <h2 className="text-base font-semibold text-[#111111]">Invite Friends</h2>
          <p className="mt-1 text-xs text-[#777777]">
            Share this code or link so friends can join {dashboard.group.name} and record expenses.
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="border border-[#E5E5E5] rounded-xl p-4 bg-[#FAFAFA] flex items-center justify-between gap-3">
            <div className="min-w-0">
              <p className="text-xs text-[#777777]">Group Code</p>
              <p className="mt-1 text-lg font-mono font-semibold tracking-wider text-[#111111]">
                {dashboard.group.inviteCode}
              </p>
            </div>
            <button
              type="button"
              onClick={() => copyText(dashboard.group.inviteCode, 'code')}
              className="min-h-[44px] px-3.5 rounded-xl border border-[#E5E5E5] bg-white text-xs font-medium text-[#111111] hover:bg-[#F5F5F5] transition-colors inline-flex items-center gap-1.5 shrink-0 whitespace-nowrap"
            >
              {copiedField === 'code' ? (
                <>
                  <Check className="w-3.5 h-3.5" />
                  <span>Copied</span>
                </>
              ) : (
                <>
                  <Copy className="w-3.5 h-3.5" />
                  <span>Copy Code</span>
                </>
              )}
            </button>
          </div>

          <div className="border border-[#E5E5E5] rounded-xl p-4 bg-[#FAFAFA] flex items-center justify-between gap-3">
            <div className="min-w-0">
              <p className="text-xs text-[#777777]">Shareable Invite Link</p>
              <p className="mt-1 text-xs font-mono text-[#111111] truncate">{inviteLink}</p>
            </div>
            <button
              type="button"
              onClick={() => copyText(inviteLink, 'link')}
              className="min-h-[44px] px-3.5 rounded-xl bg-[#111111] text-white text-xs font-medium hover:bg-[#2A2A2A] transition-colors inline-flex items-center gap-1.5 shrink-0 whitespace-nowrap"
            >
              {copiedField === 'link' ? (
                <>
                  <Check className="w-3.5 h-3.5" />
                  <span>Copied</span>
                </>
              ) : (
                <>
                  <Copy className="w-3.5 h-3.5" />
                  <span>Copy Link</span>
                </>
              )}
            </button>
          </div>
        </div>
      </section>

      {/* Member Directory */}
      <section>
        <div className="flex items-baseline justify-between mb-4">
          <h2 className="text-lg font-semibold tracking-tight text-[#111111]">Members</h2>
          <span className="text-xs text-[#777777] tabular-nums">
            {dashboard.members.length}{' '}
            {dashboard.members.length === 1 ? 'member' : 'members'}
          </span>
        </div>

        <div className="border border-[#E5E5E5] rounded-2xl divide-y divide-[#E5E5E5] bg-white overflow-hidden">
          {dashboard.members.map((m) => {
            const totalSpent = memberSpendMap.get(m.userId) ?? 0;
            const joinedStr = m.joinedAt.slice(0, 10);
            return (
              <div
                key={m.userId}
                className="px-5 py-4 sm:px-6 flex items-center justify-between gap-4"
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="text-sm sm:text-base font-medium text-[#111111] truncate">
                      {m.name}
                    </span>
                    {m.userId === currentUserId && (
                      <span className="text-xs text-[#777777] shrink-0">· You</span>
                    )}
                  </div>
                  <p className="mt-0.5 text-xs text-[#777777] truncate">
                    {m.email}
                    <span aria-hidden="true"> · </span>
                    Joined {formatExpenseDate(joinedStr)}
                  </p>
                </div>

                <div className="flex items-center gap-3 shrink-0">
                  {isSpecialUser && (
                    <button
                      type="button"
                      onClick={() => onAddForMember(m.userId)}
                      className="min-h-[36px] px-2.5 rounded-lg border border-[#E5E5E5] bg-white text-xs font-medium text-[#111111] hover:border-[#111111] transition-colors inline-flex items-center gap-1 whitespace-nowrap"
                    >
                      <Plus className="w-3 h-3" />
                      <span>Add Expense</span>
                    </button>
                  )}
                  <div className="text-right">
                    <p className="text-xs text-[#777777]">Total Paid</p>
                    <p className="text-sm font-semibold text-[#111111] tabular-nums">
                      {formatPKR(totalSpent)}
                    </p>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* Leave Group */}
      <section className="border-t border-[#E5E5E5] pt-8">
        {error && (
          <div className="mb-4 border border-[#111111] rounded-xl px-4 py-3 text-sm text-[#111111]">
            {error}
          </div>
        )}

        {!confirmingLeave ? (
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
            <div>
              <h3 className="text-sm font-semibold text-[#111111]">Leave Group</h3>
              <p className="text-xs text-[#777777] mt-0.5">
                You will no longer see {dashboard.group.name} or be able to record expenses here.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setConfirmingLeave(true)}
              className="min-h-[44px] px-4 py-2 rounded-xl border border-[#E5E5E5] text-sm font-medium text-[#111111] hover:border-[#111111] transition-colors inline-flex items-center justify-center gap-2 shrink-0 whitespace-nowrap"
            >
              <LogOut className="w-4 h-4" />
              <span>Leave Group</span>
            </button>
          </div>
        ) : (
          <div className="border border-[#111111] rounded-2xl p-5 bg-[#FAFAFA] flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
            <p className="text-sm text-[#111111]">
              Are you sure you want to leave <span className="font-semibold">{dashboard.group.name}</span>?
            </p>
            <div className="flex items-center gap-3 shrink-0">
              <button
                type="button"
                disabled={leaving}
                onClick={() => setConfirmingLeave(false)}
                className="min-h-[44px] px-4 rounded-xl border border-[#E5E5E5] bg-white text-sm font-medium text-[#111111]"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={leaving}
                onClick={handleLeave}
                className="min-h-[44px] px-4 rounded-xl bg-[#111111] text-white text-sm font-medium hover:bg-[#2A2A2A] disabled:opacity-50"
              >
                {leaving ? 'Leaving...' : 'Confirm Leave'}
              </button>
            </div>
          </div>
        )}
      </section>
    </div>
  );
}
