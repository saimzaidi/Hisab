import React, { useState } from 'react';
import { Plus, UserPlus, ChevronRight } from 'lucide-react';
import { GroupSummary } from '../types';
import { formatPKR } from '../lib/format';

interface GroupsViewProps {
  groups: GroupSummary[];
  activeGroupId: number | null;
  loading: boolean;
  initialInviteCode?: string | null;
  onSelectGroup: (groupId: number) => void;
  onCreateGroup: (name: string) => Promise<void>;
  onJoinGroup: (inviteCode: string) => Promise<{ groupName: string; alreadyMember: boolean }>;
}

export function GroupsView({
  groups,
  activeGroupId,
  loading,
  initialInviteCode,
  onSelectGroup,
  onCreateGroup,
  onJoinGroup,
}: GroupsViewProps) {
  const [groupName, setGroupName] = useState('');
  const [inviteInput, setInviteInput] = useState(initialInviteCode || '');
  const [creating, setCreating] = useState(false);
  const [joining, setJoining] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);
  const [joinError, setJoinError] = useState<string | null>(null);
  const [joinMessage, setJoinMessage] = useState<string | null>(null);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreateError(null);
    if (!groupName.trim()) {
      setCreateError('Please enter a group name.');
      return;
    }
    setCreating(true);
    try {
      await onCreateGroup(groupName.trim());
      setGroupName('');
    } catch (err) {
      setCreateError(err instanceof Error ? err.message : 'Failed to create group.');
    } finally {
      setCreating(false);
    }
  };

  const handleJoin = async (e: React.FormEvent) => {
    e.preventDefault();
    setJoinError(null);
    setJoinMessage(null);
    if (!inviteInput.trim()) {
      setJoinError('Please enter an invitation code or link.');
      return;
    }
    setJoining(true);
    try {
      const res = await onJoinGroup(inviteInput.trim());
      setInviteInput('');
      setJoinMessage(
        res.alreadyMember
          ? `Opened ${res.groupName} (you are already a member).`
          : `Joined ${res.groupName}.`
      );
    } catch (err) {
      setJoinError(err instanceof Error ? err.message : 'Could not join group.');
    } finally {
      setJoining(false);
    }
  };

  return (
    <div className="space-y-10">
      <section className="border-b border-[#E5E5E5] pb-6">
        <p className="text-xs text-[#777777] mb-1.5">Groups</p>
        <h1 className="text-2xl sm:text-3xl font-semibold tracking-tight text-[#111111]">
          My Groups
        </h1>
      </section>

      {/* Create & Join Forms */}
      <section className="grid grid-cols-1 md:grid-cols-2 gap-6">
        <form
          onSubmit={handleCreate}
          className="border border-[#E5E5E5] rounded-2xl p-6 bg-white flex flex-col justify-between space-y-4"
        >
          <div>
            <h2 className="text-base font-semibold text-[#111111]">Create a New Group</h2>
            <p className="mt-1 text-xs text-[#777777]">
              Start a shared ledger for a trip, hostel flat, or friend circle.
            </p>
            <div className="mt-4">
              <label htmlFor="new-group-name" className="block text-xs text-[#777777] mb-1.5">
                Group Name
              </label>
              <input
                id="new-group-name"
                type="text"
                value={groupName}
                onChange={(e) => setGroupName(e.target.value)}
                placeholder="e.g. University Friends"
                disabled={creating}
                className="w-full min-h-[44px] px-3.5 rounded-xl border border-[#E5E5E5] bg-white text-sm text-[#111111] placeholder:text-[#A3A3A3] focus:outline-none focus:border-[#111111]"
              />
            </div>
            {createError && (
              <p className="mt-2.5 text-xs text-[#111111] font-medium">{createError}</p>
            )}
          </div>

          <button
            type="submit"
            disabled={creating}
            className="w-full min-h-[44px] px-4 py-2.5 rounded-xl bg-[#111111] text-white text-sm font-medium hover:bg-[#2A2A2A] transition-colors inline-flex items-center justify-center gap-2 disabled:opacity-50"
          >
            <Plus className="w-4 h-4" />
            <span>{creating ? 'Creating...' : 'Create Group'}</span>
          </button>
        </form>

        <form
          onSubmit={handleJoin}
          className="border border-[#E5E5E5] rounded-2xl p-6 bg-white flex flex-col justify-between space-y-4"
        >
          <div>
            <h2 className="text-base font-semibold text-[#111111]">Join Existing Group</h2>
            <p className="mt-1 text-xs text-[#777777]">
              Paste an invitation link or 8-character group code shared by a friend.
            </p>
            <div className="mt-4">
              <label htmlFor="join-invite-code" className="block text-xs text-[#777777] mb-1.5">
                Invitation Code or Link
              </label>
              <input
                id="join-invite-code"
                type="text"
                value={inviteInput}
                onChange={(e) => setInviteInput(e.target.value)}
                placeholder="e.g. XK49MP2B"
                disabled={joining}
                className="w-full min-h-[44px] px-3.5 rounded-xl border border-[#E5E5E5] bg-white text-sm font-mono text-[#111111] placeholder:font-sans placeholder:text-[#A3A3A3] focus:outline-none focus:border-[#111111]"
              />
            </div>
            {joinError && (
              <p className="mt-2.5 text-xs text-[#111111] font-medium">{joinError}</p>
            )}
            {joinMessage && (
              <p className="mt-2.5 text-xs text-[#111111] font-medium">{joinMessage}</p>
            )}
          </div>

          <button
            type="submit"
            disabled={joining}
            className="w-full min-h-[44px] px-4 py-2.5 rounded-xl border border-[#111111] bg-white text-[#111111] text-sm font-medium hover:bg-[#FAFAFA] transition-colors inline-flex items-center justify-center gap-2 disabled:opacity-50"
          >
            <UserPlus className="w-4 h-4" />
            <span>{joining ? 'Joining...' : 'Join Group'}</span>
          </button>
        </form>
      </section>

      {/* Group List */}
      <section>
        <div className="flex items-baseline justify-between mb-4">
          <h2 className="text-lg font-semibold tracking-tight text-[#111111]">
            Your Groups
          </h2>
          <span className="text-xs text-[#777777] tabular-nums">
            {groups.length} {groups.length === 1 ? 'group' : 'groups'}
          </span>
        </div>

        {loading ? (
          <div className="space-y-3 animate-pulse">
            <div className="h-20 bg-[#F7F7F7] rounded-2xl border border-[#E5E5E5]" />
            <div className="h-20 bg-[#F7F7F7] rounded-2xl border border-[#E5E5E5]" />
          </div>
        ) : groups.length === 0 ? (
          <div className="border border-[#E5E5E5] rounded-2xl p-8 text-center bg-white">
            <p className="text-sm font-medium text-[#111111]">You have not joined any groups yet</p>
            <p className="mt-1 text-xs text-[#777777]">
              Create a new group above or join one using an invitation code.
            </p>
          </div>
        ) : (
          <div className="border border-[#E5E5E5] rounded-2xl divide-y divide-[#E5E5E5] bg-white overflow-hidden">
            {groups.map((g) => {
              const isActive = g.id === activeGroupId;
              return (
                <button
                  key={g.id}
                  type="button"
                  onClick={() => onSelectGroup(g.id)}
                  className={`w-full min-h-[72px] px-5 py-4 sm:px-6 text-left flex items-center justify-between gap-4 transition-colors ${
                    isActive ? 'bg-[#FAFAFA]' : 'bg-white hover:bg-[#FAFAFA]'
                  }`}
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="text-base font-semibold text-[#111111] truncate">
                        {g.name}
                      </span>
                      {isActive && (
                        <span className="text-xs text-[#777777] shrink-0">· Active</span>
                      )}
                    </div>
                    <p className="mt-1 text-xs text-[#777777] tabular-nums">
                      {g.memberCount} {g.memberCount === 1 ? 'member' : 'members'}
                      <span aria-hidden="true"> · </span>
                      {g.expenseCount} {g.expenseCount === 1 ? 'expense' : 'expenses'}
                      <span aria-hidden="true"> · </span>
                      Code <span className="font-mono">{g.inviteCode}</span>
                    </p>
                  </div>

                  <div className="flex items-center gap-3 shrink-0">
                    <div className="text-right">
                      <p className="text-sm sm:text-base font-semibold text-[#111111] tabular-nums">
                        {formatPKR(g.totalSpending)}
                      </p>
                    </div>
                    <ChevronRight className="w-4 h-4 text-[#777777]" />
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
