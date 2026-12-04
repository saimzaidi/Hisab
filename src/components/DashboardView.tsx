import React from 'react';
import { Plus, ArrowRight } from 'lucide-react';
import { GroupDashboardData, AppSection } from '../types';
import { formatExpenseDate, formatExpenseTime, formatPKR } from '../lib/format';

interface DashboardViewProps {
  dashboard: GroupDashboardData | null;
  loading: boolean;
  currentUserId: number;
  isSpecialUser: boolean;
  onNavigate: (section: AppSection) => void;
  onAddForMember: (memberUserId: number) => void;
}

export function DashboardView({
  dashboard,
  loading,
  currentUserId,
  isSpecialUser,
  onNavigate,
  onAddForMember,
}: DashboardViewProps) {
  if (loading) {
    return (
      <div className="space-y-8 animate-pulse">
        <div className="h-8 w-48 bg-[#F2F2F2] rounded-lg" />
        <div className="h-32 w-full bg-[#F7F7F7] rounded-2xl border border-[#E5E5E5]" />
        <div className="space-y-3">
          <div className="h-14 bg-[#F7F7F7] rounded-xl" />
          <div className="h-14 bg-[#F7F7F7] rounded-xl" />
          <div className="h-14 bg-[#F7F7F7] rounded-xl" />
        </div>
      </div>
    );
  }

  if (!dashboard) {
    return null;
  }

  const maxSpend = dashboard.memberRanking.reduce(
    (max, item) => (item.totalPaid > max ? item.totalPaid : max),
    0
  );
  const topSpender =
    dashboard.memberRanking.length > 0 && dashboard.memberRanking[0].totalPaid > 0
      ? dashboard.memberRanking[0]
      : null;
  const recentExpenses = dashboard.expenses.slice(0, 5);

  return (
    <div className="space-y-10">
      {/* Group Header & Primary Action */}
      <section className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-4 border-b border-[#E5E5E5] pb-6">
        <div>
          <div className="flex items-center gap-2 text-xs text-[#777777] mb-1.5">
            <span>Group Dashboard</span>
            <span aria-hidden="true">·</span>
            <span className="tabular-nums">
              {dashboard.memberCount} {dashboard.memberCount === 1 ? 'member' : 'members'}
            </span>
            <span aria-hidden="true">·</span>
            <span className="tabular-nums">
              {dashboard.expenseCount} {dashboard.expenseCount === 1 ? 'expense' : 'expenses'}
            </span>
          </div>
          <h1 className="text-2xl sm:text-3xl font-semibold tracking-tight text-[#111111]">
            {dashboard.group.name}
          </h1>
        </div>

        <button
          type="button"
          onClick={() => onNavigate('add')}
          className="min-h-[44px] px-5 py-2.5 rounded-xl bg-[#111111] text-white text-sm font-medium hover:bg-[#2A2A2A] active:scale-[0.98] transition-all inline-flex items-center justify-center gap-2 whitespace-nowrap shrink-0"
        >
          <Plus className="w-4 h-4" />
          <span>Add Expense</span>
        </button>
      </section>

      {/* Hero Total Metric & Summary Strip */}
      <section className="border border-[#E5E5E5] rounded-2xl p-6 sm:p-8 bg-white">
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6 md:gap-8 items-end">
          <div className="md:col-span-2">
            <p className="text-xs text-[#777777] mb-2">Total Group Spending</p>
            <p className="text-4xl sm:text-5xl font-semibold tracking-tight text-[#111111] tabular-nums">
              {formatPKR(dashboard.totalSpending)}
            </p>
          </div>

          <div className="grid grid-cols-2 md:grid-cols-1 gap-4 pt-4 md:pt-0 border-t md:border-t-0 md:border-l border-[#E5E5E5] md:pl-8">
            <div>
              <p className="text-xs text-[#777777]">Top Spender</p>
              <p className="mt-1 text-base font-medium text-[#111111] truncate">
                {topSpender ? topSpender.name : 'No spending yet'}
              </p>
            </div>
            <div>
              <p className="text-xs text-[#777777]">Recorded Entries</p>
              <p className="mt-1 text-base font-medium text-[#111111] tabular-nums">
                {dashboard.expenseCount}
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* Member Contributions Ranking */}
      <section>
        <div className="flex items-baseline justify-between mb-4">
          <h2 className="text-lg font-semibold tracking-tight text-[#111111]">
            Member Contributions
          </h2>
          <span className="text-xs text-[#777777]">Ranked highest to lowest</span>
        </div>

        {dashboard.memberRanking.length === 0 ? (
          <div className="border border-[#E5E5E5] rounded-2xl p-8 text-center">
            <p className="text-sm text-[#777777]">No members in this group yet.</p>
          </div>
        ) : (
          <div className="border border-[#E5E5E5] rounded-2xl divide-y divide-[#E5E5E5] overflow-hidden bg-white">
            {dashboard.memberRanking.map((member) => {
              const isLeader = topSpender !== null && member.totalPaid === topSpender.totalPaid;
              const barWidth = maxSpend > 0 ? Math.max((member.totalPaid / maxSpend) * 100, 0) : 0;
              const isYou = member.userId === currentUserId;

              return (
                <div
                  key={member.userId}
                  className={`px-5 py-4 sm:px-6 transition-colors ${
                    isLeader ? 'bg-[#FAFAFA]' : 'bg-white'
                  }`}
                >
                  <div className="flex items-center justify-between gap-4">
                    <div className="flex items-center gap-3.5 min-w-0">
                      <span
                        className={`w-7 h-7 rounded-lg flex items-center justify-center text-xs font-mono tabular-nums shrink-0 ${
                          isLeader
                            ? 'bg-[#111111] text-white font-semibold'
                            : 'border border-[#E5E5E5] text-[#777777]'
                        }`}
                      >
                        {member.rank}
                      </span>

                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span
                            className={`text-sm sm:text-base truncate ${
                              isLeader ? 'font-semibold text-[#111111]' : 'font-medium text-[#111111]'
                            }`}
                          >
                            {member.name}
                          </span>
                          {isYou && (
                            <span className="text-xs text-[#777777] shrink-0">· You</span>
                          )}
                          {isLeader && (
                            <span className="text-xs font-medium text-[#111111] shrink-0">
                              · Highest spender
                            </span>
                          )}
                        </div>
                        <p className="text-xs text-[#777777] tabular-nums mt-0.5">
                          {member.expenseCount}{' '}
                          {member.expenseCount === 1 ? 'expense' : 'expenses'}
                          {dashboard.totalSpending > 0 && (
                            <>
                              <span aria-hidden="true"> · </span>
                              {member.sharePercent}% of total
                            </>
                          )}
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center gap-3 shrink-0">
                      {isSpecialUser && member.isCurrentMember && (
                        <button
                          type="button"
                          onClick={() => onAddForMember(member.userId)}
                          className="min-h-[36px] px-2.5 rounded-lg border border-[#E5E5E5] bg-white text-xs font-medium text-[#111111] hover:border-[#111111] transition-colors inline-flex items-center gap-1 whitespace-nowrap"
                        >
                          <Plus className="w-3 h-3" />
                          <span>Add</span>
                        </button>
                      )}
                      <p
                        className={`text-base sm:text-lg tabular-nums ${
                          isLeader ? 'font-semibold text-[#111111]' : 'font-medium text-[#111111]'
                        }`}
                      >
                        {formatPKR(member.totalPaid)}
                      </p>
                    </div>
                  </div>

                  {/* Minimalist monochrome contribution bar */}
                  <div className="mt-3 h-1 w-full bg-[#EFEFEF] rounded-full overflow-hidden">
                    <div
                      className={`h-full rounded-full transition-all duration-300 ${
                        isLeader ? 'bg-[#111111]' : 'bg-[#888888]'
                      }`}
                      style={{ width: `${barWidth}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Recent Expenses */}
      <section>
        <div className="flex items-center justify-between mb-4">
          <h2 className="text-lg font-semibold tracking-tight text-[#111111]">
            Recent Expenses
          </h2>
          {dashboard.expenses.length > 0 && (
            <button
              type="button"
              onClick={() => onNavigate('history')}
              className="min-h-[40px] px-2 text-sm text-[#777777] hover:text-[#111111] transition-colors inline-flex items-center gap-1 whitespace-nowrap"
            >
              <span>View all</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          )}
        </div>

        {recentExpenses.length === 0 ? (
          <div className="border border-[#E5E5E5] rounded-2xl p-8 text-center bg-white">
            <p className="text-sm font-medium text-[#111111]">No expenses recorded yet</p>
            <p className="mt-1 text-xs text-[#777777]">
              Add the first expense to start tracking member spending in {dashboard.group.name}.
            </p>
            <button
              type="button"
              onClick={() => onNavigate('add')}
              className="mt-5 min-h-[44px] px-5 py-2.5 rounded-xl bg-[#111111] text-white text-sm font-medium hover:bg-[#2A2A2A] transition-colors inline-flex items-center gap-2 whitespace-nowrap"
            >
              <Plus className="w-4 h-4" />
              <span>Record First Expense</span>
            </button>
          </div>
        ) : (
          <div className="border border-[#E5E5E5] rounded-2xl divide-y divide-[#E5E5E5] bg-white">
            {recentExpenses.map((exp) => (
              <div
                key={exp.pendingSync ? `pending-${exp.createdAt}-${exp.description}` : exp.id}
                className="px-5 py-4 sm:px-6 flex items-center justify-between gap-4"
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <p className="text-sm sm:text-base font-medium text-[#111111] truncate">
                      {exp.description}
                    </p>
                    {exp.pendingSync && (
                      <span className="text-xs text-[#777777] shrink-0">· Pending sync</span>
                    )}
                  </div>
                  <p className="mt-0.5 text-xs text-[#777777] tabular-nums">
                    Paid by {exp.paidByName}
                    <span aria-hidden="true"> · </span>
                    {formatExpenseDate(exp.expenseDate)}
                    {formatExpenseTime(exp.createdAt) && (
                      <>
                        <span aria-hidden="true"> · </span>
                        {formatExpenseTime(exp.createdAt)}
                      </>
                    )}
                  </p>
                </div>

                <p className="text-sm sm:text-base font-semibold text-[#111111] tabular-nums shrink-0">
                  {formatPKR(exp.amount)}
                </p>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
