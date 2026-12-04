import React, { useEffect, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { apiRequest } from '../lib/api';
import { formatMonthLabel, formatPKR, getCurrentMonthString } from '../lib/format';
import { MonthlyReportData } from '../types';

interface ReportsViewProps {
  groupId: number;
  groupName: string;
  availableMonths: string[];
  refreshKey: number;
  getToken: () => Promise<string | null>;
}

interface ChartTooltipProps {
  active?: boolean;
  payload?: Array<{
    value?: number;
    payload?: { fullName: string; totalPaid: number; expenseCount: number };
  }>;
}

function CustomChartTooltip({ active, payload }: ChartTooltipProps) {
  if (!active || !payload || !payload[0] || !payload[0].payload) {
    return null;
  }
  const item = payload[0].payload;
  return (
    <div className="bg-[#111111] text-white px-3.5 py-2.5 rounded-xl text-xs">
      <p className="font-medium">{item.fullName}</p>
      <p className="mt-1 font-mono tabular-nums text-sm font-semibold">
        {formatPKR(item.totalPaid)}
      </p>
      <p className="mt-0.5 text-[#A3A3A3] tabular-nums">
        {item.expenseCount} {item.expenseCount === 1 ? 'expense' : 'expenses'}
      </p>
    </div>
  );
}

export function ReportsView({
  groupId,
  groupName,
  availableMonths,
  refreshKey,
  getToken,
}: ReportsViewProps) {
  const defaultMonth = availableMonths[0] || getCurrentMonthString();
  const [selectedMonth, setSelectedMonth] = useState<string>(defaultMonth);
  const [report, setReport] = useState<MonthlyReportData | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!availableMonths.includes(selectedMonth) && availableMonths.length > 0) {
      setSelectedMonth(availableMonths[0]);
    }
  }, [availableMonths, selectedMonth]);

  useEffect(() => {
    let cancelled = false;
    const fetchReport = async () => {
      setLoading(true);
      setError(null);
      try {
        const token = await getToken();
        if (!token) return;
        const data = await apiRequest<MonthlyReportData>(
          `/api/groups/${groupId}/reports?month=${encodeURIComponent(selectedMonth)}`,
          { token }
        );
        if (!cancelled) {
          setReport(data);
        }
      } catch (err) {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : 'Failed to load monthly report.');
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    };

    fetchReport();
    return () => {
      cancelled = true;
    };
  }, [groupId, selectedMonth, refreshKey, getToken]);

  const monthOptions =
    availableMonths.length > 0 ? availableMonths : [getCurrentMonthString()];

  const chartData =
    report?.memberRanking.map((m) => ({
      shortName: m.name.split(' ')[0] || m.name,
      fullName: m.name,
      totalPaid: m.totalPaid,
      expenseCount: m.expenseCount,
    })) ?? [];

  const monthlyTopSpender =
    report && report.memberRanking.length > 0 && report.memberRanking[0].totalPaid > 0
      ? report.memberRanking[0]
      : null;

  return (
    <div className="space-y-10">
      <section className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-4 border-b border-[#E5E5E5] pb-6">
        <div>
          <p className="text-xs text-[#777777] mb-1.5">{groupName}</p>
          <h1 className="text-2xl sm:text-3xl font-semibold tracking-tight text-[#111111]">
            Monthly Reports
          </h1>
        </div>

        <div className="flex items-center gap-2">
          <label htmlFor="report-month-select" className="text-xs text-[#777777] whitespace-nowrap">
            Month
          </label>
          <select
            id="report-month-select"
            value={selectedMonth}
            onChange={(e) => setSelectedMonth(e.target.value)}
            className="min-h-[44px] px-3.5 rounded-xl border border-[#E5E5E5] bg-white text-sm font-medium text-[#111111] focus:outline-none focus:border-[#111111]"
          >
            {monthOptions.map((m) => (
              <option key={m} value={m}>
                {formatMonthLabel(m)}
              </option>
            ))}
          </select>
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

      {loading && !report ? (
        <div className="space-y-6 animate-pulse">
          <div className="h-28 bg-[#F7F7F7] rounded-2xl border border-[#E5E5E5]" />
          <div className="h-64 bg-[#F7F7F7] rounded-2xl border border-[#E5E5E5]" />
        </div>
      ) : report ? (
        <>
          {/* Monthly KPI Summary */}
          <section className="border border-[#E5E5E5] rounded-2xl p-6 bg-white">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-6">
              <div>
                <p className="text-xs text-[#777777]">
                  Total in {formatMonthLabel(report.month)}
                </p>
                <p className="mt-1.5 text-3xl font-semibold tracking-tight text-[#111111] tabular-nums">
                  {formatPKR(report.totalSpending)}
                </p>
              </div>
              <div className="sm:border-l sm:border-[#E5E5E5] sm:pl-6">
                <p className="text-xs text-[#777777]">Recorded Expenses</p>
                <p className="mt-1.5 text-3xl font-semibold tracking-tight text-[#111111] tabular-nums">
                  {report.expenseCount}
                </p>
              </div>
              <div className="sm:border-l sm:border-[#E5E5E5] sm:pl-6">
                <p className="text-xs text-[#777777]">Top Spender</p>
                <p className="mt-1.5 text-xl sm:text-2xl font-semibold tracking-tight text-[#111111] truncate">
                  {monthlyTopSpender ? monthlyTopSpender.name : 'No spending'}
                </p>
              </div>
            </div>
          </section>

          {/* Simple Monochrome Bar Chart */}
          <section className="border border-[#E5E5E5] rounded-2xl p-6 bg-white">
            <div className="flex items-baseline justify-between mb-6">
              <h2 className="text-base font-semibold text-[#111111]">
                Member Contributions — {formatMonthLabel(report.month)}
              </h2>
              <span className="text-xs text-[#777777]">PKR</span>
            </div>

            {report.expenseCount === 0 ? (
              <div className="py-12 text-center">
                <p className="text-sm text-[#777777]">
                  No expenses recorded for {formatMonthLabel(report.month)}.
                </p>
              </div>
            ) : (
              <div className="h-64 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart
                    data={chartData}
                    margin={{ top: 8, right: 8, left: 0, bottom: 4 }}
                  >
                    <CartesianGrid
                      strokeDasharray="3 3"
                      vertical={false}
                      stroke="#E5E5E5"
                    />
                    <XAxis
                      dataKey="shortName"
                      axisLine={false}
                      tickLine={false}
                      tick={{ fill: '#777777', fontSize: 12 }}
                    />
                    <YAxis
                      axisLine={false}
                      tickLine={false}
                      width={64}
                      tick={{ fill: '#777777', fontSize: 12 }}
                      tickFormatter={(val: number) =>
                        val >= 1000 ? `${(val / 1000).toFixed(val % 1000 === 0 ? 0 : 1)}k` : String(val)
                      }
                    />
                    <Tooltip
                      cursor={{ fill: '#F5F5F5' }}
                      content={<CustomChartTooltip />}
                    />
                    <Bar
                      dataKey="totalPaid"
                      fill="#111111"
                      radius={[6, 6, 0, 0]}
                      maxBarSize={56}
                    />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            )}
          </section>

          {/* Monthly Member Ranking */}
          <section>
            <div className="flex items-baseline justify-between mb-4">
              <h2 className="text-lg font-semibold tracking-tight text-[#111111]">
                {formatMonthLabel(report.month)} Ranking
              </h2>
              <span className="text-xs text-[#777777] tabular-nums">
                {formatPKR(report.totalSpending)} total
              </span>
            </div>

            <div className="border border-[#E5E5E5] rounded-2xl divide-y divide-[#E5E5E5] bg-white overflow-hidden">
              {report.memberRanking.map((member) => {
                const isLeader =
                  monthlyTopSpender !== null &&
                  member.totalPaid === monthlyTopSpender.totalPaid;
                return (
                  <div
                    key={member.userId}
                    className={`px-5 py-4 sm:px-6 flex items-center justify-between gap-4 ${
                      isLeader ? 'bg-[#FAFAFA]' : 'bg-white'
                    }`}
                  >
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
                        <p className="text-sm sm:text-base font-medium text-[#111111] truncate">
                          {member.name}
                        </p>
                        <p className="text-xs text-[#777777] tabular-nums">
                          {member.expenseCount}{' '}
                          {member.expenseCount === 1 ? 'expense' : 'expenses'}
                          {report.totalSpending > 0 && ` · ${member.sharePercent}%`}
                        </p>
                      </div>
                    </div>

                    <p className="text-sm sm:text-base font-semibold text-[#111111] tabular-nums shrink-0">
                      {formatPKR(member.totalPaid)}
                    </p>
                  </div>
                );
              })}
            </div>
          </section>

          {/* All-Time Contribution Ranking */}
          <section className="pt-2">
            <div className="flex items-baseline justify-between mb-4">
              <h2 className="text-lg font-semibold tracking-tight text-[#111111]">
                All-Time Ranking
              </h2>
              <span className="text-xs text-[#777777] tabular-nums">
                {formatPKR(report.allTimeTotal)} overall
              </span>
            </div>

            <div className="border border-[#E5E5E5] rounded-2xl divide-y divide-[#E5E5E5] bg-white overflow-hidden">
              {report.allTimeRanking.map((member) => {
                const isTopAllTime =
                  report.allTimeTotal > 0 &&
                  member.totalPaid === report.allTimeRanking[0]?.totalPaid;
                return (
                  <div
                    key={member.userId}
                    className={`px-5 py-4 sm:px-6 flex items-center justify-between gap-4 ${
                      isTopAllTime ? 'bg-[#FAFAFA]' : 'bg-white'
                    }`}
                  >
                    <div className="flex items-center gap-3.5 min-w-0">
                      <span
                        className={`w-7 h-7 rounded-lg flex items-center justify-center text-xs font-mono tabular-nums shrink-0 ${
                          isTopAllTime
                            ? 'bg-[#111111] text-white font-semibold'
                            : 'border border-[#E5E5E5] text-[#777777]'
                        }`}
                      >
                        {member.rank}
                      </span>
                      <div className="min-w-0">
                        <p className="text-sm sm:text-base font-medium text-[#111111] truncate">
                          {member.name}
                        </p>
                        <p className="text-xs text-[#777777] tabular-nums">
                          {member.expenseCount}{' '}
                          {member.expenseCount === 1 ? 'expense' : 'expenses'}
                          {report.allTimeTotal > 0 && ` · ${member.sharePercent}%`}
                        </p>
                      </div>
                    </div>

                    <p className="text-sm sm:text-base font-semibold text-[#111111] tabular-nums shrink-0">
                      {formatPKR(member.totalPaid)}
                    </p>
                  </div>
                );
              })}
            </div>
          </section>
        </>
      ) : null}
    </div>
  );
}
