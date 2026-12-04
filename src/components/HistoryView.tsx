import React, { useMemo, useState } from 'react';
import { Pencil, Trash2, Search, Plus } from 'lucide-react';
import { ExpenseEntry, GroupMember } from '../types';
import { formatExpenseDate, formatExpenseTime, formatPKR } from '../lib/format';

interface HistoryViewProps {
  groupName: string;
  expenses: ExpenseEntry[];
  members: GroupMember[];
  currentUserId: number;
  isSpecialUser: boolean;
  loading: boolean;
  onUpdateExpense: (
    expenseId: number,
    payload: { amount: number; description: string; expenseDate: string }
  ) => Promise<void>;
  onDeleteExpense: (expenseId: number) => Promise<void>;
  onDiscardPending?: (idempotencyKey: string) => Promise<void>;
  onGoToAdd: () => void;
}

export function HistoryView({
  groupName,
  expenses,
  members,
  currentUserId,
  isSpecialUser,
  loading,
  onUpdateExpense,
  onDeleteExpense,
  onDiscardPending,
  onGoToAdd,
}: HistoryViewProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [memberFilter, setMemberFilter] = useState<string>('all');
  const [editingId, setEditingId] = useState<number | null>(null);
  const [editAmount, setEditAmount] = useState('');
  const [editDesc, setEditDesc] = useState('');
  const [editDate, setEditDate] = useState('');
  const [savingEdit, setSavingEdit] = useState(false);
  const [deletingId, setDeletingId] = useState<number | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<number | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const filteredExpenses = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return expenses.filter((exp) => {
      if (memberFilter !== 'all' && String(exp.paidBy) !== memberFilter) {
        return false;
      }
      if (
        q &&
        !exp.description.toLowerCase().includes(q) &&
        !exp.paidByName.toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [expenses, searchQuery, memberFilter]);

  const startEdit = (exp: ExpenseEntry) => {
    setActionError(null);
    setConfirmDeleteId(null);
    setEditingId(exp.id);
    setEditAmount(String(exp.amount));
    setEditDesc(exp.description);
    setEditDate(exp.expenseDate);
  };

  const handleSaveEdit = async (e: React.FormEvent, expenseId: number) => {
    e.preventDefault();
    setActionError(null);
    const parsed = Number(editAmount);
    if (!Number.isFinite(parsed) || parsed <= 0) {
      setActionError('Amount must be greater than Rs. 0.');
      return;
    }
    if (!editDesc.trim()) {
      setActionError('Description is required.');
      return;
    }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(editDate)) {
      setActionError('Please enter a valid date.');
      return;
    }

    setSavingEdit(true);
    try {
      await onUpdateExpense(expenseId, {
        amount: Math.round(parsed * 100) / 100,
        description: editDesc.trim(),
        expenseDate: editDate,
      });
      setEditingId(null);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Failed to update expense.');
    } finally {
      setSavingEdit(false);
    }
  };

  const handleDelete = async (expenseId: number) => {
    setActionError(null);
    setDeletingId(expenseId);
    try {
      await onDeleteExpense(expenseId);
      setConfirmDeleteId(null);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Failed to delete expense.');
    } finally {
      setDeletingId(null);
    }
  };

  const filteredTotal = useMemo(
    () => filteredExpenses.reduce((sum, e) => sum + e.amount, 0),
    [filteredExpenses]
  );

  return (
    <div className="space-y-8">
      <section className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-4 border-b border-[#E5E5E5] pb-6">
        <div>
          <p className="text-xs text-[#777777] mb-1.5">{groupName}</p>
          <h1 className="text-2xl sm:text-3xl font-semibold tracking-tight text-[#111111]">
            Expense History
          </h1>
        </div>
        <button
          type="button"
          onClick={onGoToAdd}
          className="min-h-[44px] px-4 py-2 rounded-xl bg-[#111111] text-white text-sm font-medium hover:bg-[#2A2A2A] transition-colors inline-flex items-center justify-center gap-2 whitespace-nowrap shrink-0"
        >
          <Plus className="w-4 h-4" />
          <span>Add Expense</span>
        </button>
      </section>

      {/* Filter Controls */}
      {expenses.length > 0 && (
        <section className="flex flex-col sm:flex-row gap-3">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-[#777777] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search expenses or members..."
              className="w-full min-h-[44px] pl-10 pr-3.5 rounded-xl border border-[#E5E5E5] bg-white text-sm text-[#111111] placeholder:text-[#A3A3A3] focus:outline-none focus:border-[#111111]"
            />
          </div>

          <select
            aria-label="Filter by member"
            value={memberFilter}
            onChange={(e) => setMemberFilter(e.target.value)}
            className="min-h-[44px] px-3.5 rounded-xl border border-[#E5E5E5] bg-white text-sm text-[#111111] focus:outline-none focus:border-[#111111]"
          >
            <option value="all">All Members</option>
            {members.map((m) => (
              <option key={m.userId} value={String(m.userId)}>
                {m.name}
              </option>
            ))}
          </select>
        </section>
      )}

      {actionError && (
        <div
          role="alert"
          className="border border-[#111111] bg-[#FAFAFA] rounded-xl px-4 py-3 text-sm text-[#111111]"
        >
          {actionError}
        </div>
      )}

      {/* Chronological Expense List */}
      {loading ? (
        <div className="space-y-3 animate-pulse">
          <div className="h-16 bg-[#F7F7F7] rounded-xl" />
          <div className="h-16 bg-[#F7F7F7] rounded-xl" />
          <div className="h-16 bg-[#F7F7F7] rounded-xl" />
        </div>
      ) : expenses.length === 0 ? (
        <div className="border border-[#E5E5E5] rounded-2xl p-10 text-center bg-white">
          <p className="text-sm font-medium text-[#111111]">No expenses recorded yet</p>
          <p className="mt-1 text-xs text-[#777777]">
            Recorded expenses will appear here in chronological order.
          </p>
          <button
            type="button"
            onClick={onGoToAdd}
            className="mt-5 min-h-[44px] px-5 py-2.5 rounded-xl bg-[#111111] text-white text-sm font-medium hover:bg-[#2A2A2A] transition-colors inline-flex items-center gap-2"
          >
            <Plus className="w-4 h-4" />
            <span>Add First Expense</span>
          </button>
        </div>
      ) : filteredExpenses.length === 0 ? (
        <div className="border border-[#E5E5E5] rounded-2xl p-8 text-center bg-white">
          <p className="text-sm text-[#777777]">No matching expenses found.</p>
        </div>
      ) : (
        <div className="space-y-3">
          <div className="flex items-center justify-between text-xs text-[#777777] px-1">
            <span className="tabular-nums">
              Showing {filteredExpenses.length}{' '}
              {filteredExpenses.length === 1 ? 'entry' : 'entries'}
            </span>
            <span className="tabular-nums font-medium text-[#111111]">
              Total: {formatPKR(filteredTotal)}
            </span>
          </div>

          <div className="border border-[#E5E5E5] rounded-2xl divide-y divide-[#E5E5E5] bg-white overflow-hidden">
            {filteredExpenses.map((exp) => {
              const canModify = !exp.pendingSync && (exp.paidBy === currentUserId || isSpecialUser);
              const isEditing = editingId === exp.id;
              const isConfirmingDelete = confirmDeleteId === exp.id;

              if (isEditing) {
                return (
                  <form
                    key={exp.id}
                    onSubmit={(e) => handleSaveEdit(e, exp.id)}
                    className="p-5 bg-[#FAFAFA] space-y-4"
                  >
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                      <div>
                        <label className="block text-xs text-[#777777] mb-1">Amount (PKR)</label>
                        <input
                          type="number"
                          inputMode="decimal"
                          step="0.01"
                          min="0.01"
                          value={editAmount}
                          onChange={(e) => setEditAmount(e.target.value)}
                          disabled={savingEdit}
                          className="w-full min-h-[44px] px-3 rounded-xl border border-[#E5E5E5] bg-white text-sm font-medium tabular-nums focus:outline-none focus:border-[#111111]"
                        />
                      </div>
                      <div>
                        <label className="block text-xs text-[#777777] mb-1">Description</label>
                        <input
                          type="text"
                          maxLength={140}
                          value={editDesc}
                          onChange={(e) => setEditDesc(e.target.value)}
                          disabled={savingEdit}
                          className="w-full min-h-[44px] px-3 rounded-xl border border-[#E5E5E5] bg-white text-sm focus:outline-none focus:border-[#111111]"
                        />
                      </div>
                      <div>
                        <label className="block text-xs text-[#777777] mb-1">Date</label>
                        <input
                          type="date"
                          value={editDate}
                          onChange={(e) => setEditDate(e.target.value)}
                          disabled={savingEdit}
                          className="w-full min-h-[44px] px-3 rounded-xl border border-[#E5E5E5] bg-white text-sm tabular-nums focus:outline-none focus:border-[#111111]"
                        />
                      </div>
                    </div>

                    <div className="flex items-center justify-end gap-2">
                      <button
                        type="button"
                        disabled={savingEdit}
                        onClick={() => setEditingId(null)}
                        className="min-h-[40px] px-4 rounded-xl border border-[#E5E5E5] bg-white text-xs font-medium text-[#111111]"
                      >
                        Cancel
                      </button>
                      <button
                        type="submit"
                        disabled={savingEdit}
                        className="min-h-[40px] px-4 rounded-xl bg-[#111111] text-white text-xs font-medium hover:bg-[#2A2A2A] disabled:opacity-50"
                      >
                        {savingEdit ? 'Saving...' : 'Save Changes'}
                      </button>
                    </div>
                  </form>
                );
              }

              return (
                <div
                  key={exp.pendingSync ? `pending-${exp.createdAt}-${exp.description}` : exp.id}
                  className={`px-5 py-4 sm:px-6 ${exp.pendingSync ? 'bg-[#FAFAFA]' : 'bg-white'}`}
                >
                  <div className="flex items-start sm:items-center justify-between gap-4">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <p className="text-sm sm:text-base font-medium text-[#111111]">
                          {exp.description}
                        </p>
                        {exp.pendingSync && (
                          <span className="text-xs text-[#777777] shrink-0">
                            · {exp.pendingStatus === 'failed' ? 'Sync failed' : 'Pending sync'}
                          </span>
                        )}
                      </div>
                      <p className="mt-1 text-xs text-[#777777] tabular-nums">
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
                      {exp.pendingError && (
                        <p className="mt-1 text-xs text-[#111111]">{exp.pendingError}</p>
                      )}
                    </div>

                    <div className="flex items-center gap-3 shrink-0">
                      <p className="text-sm sm:text-base font-semibold text-[#111111] tabular-nums">
                        {formatPKR(exp.amount)}
                      </p>

                      {exp.pendingSync && exp.pendingError && onDiscardPending && (
                        <button
                          type="button"
                          onClick={() => onDiscardPending(exp.updatedAt)}
                          className="min-h-[36px] px-2.5 rounded-lg border border-[#E5E5E5] bg-white text-xs font-medium text-[#111111]"
                        >
                          Remove
                        </button>
                      )}

                      {canModify && !isConfirmingDelete && (
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            aria-label={`Edit ${exp.description}`}
                            onClick={() => startEdit(exp)}
                            className="min-h-[44px] min-w-[44px] rounded-xl flex items-center justify-center text-[#777777] hover:text-[#111111] hover:bg-[#F5F5F5] transition-colors"
                          >
                            <Pencil className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            aria-label={`Delete ${exp.description}`}
                            onClick={() => {
                              setEditingId(null);
                              setConfirmDeleteId(exp.id);
                            }}
                            className="min-h-[44px] min-w-[44px] rounded-xl flex items-center justify-center text-[#777777] hover:text-[#111111] hover:bg-[#F5F5F5] transition-colors"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      )}
                    </div>
                  </div>

                  {canModify && isConfirmingDelete && (
                    <div className="mt-3 pt-3 border-t border-[#E5E5E5] flex items-center justify-between gap-3">
                      <span className="text-xs text-[#777777]">Delete this expense entry?</span>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          disabled={deletingId === exp.id}
                          onClick={() => setConfirmDeleteId(null)}
                          className="min-h-[36px] px-3 rounded-lg border border-[#E5E5E5] bg-white text-xs font-medium text-[#111111]"
                        >
                          Cancel
                        </button>
                        <button
                          type="button"
                          disabled={deletingId === exp.id}
                          onClick={() => handleDelete(exp.id)}
                          className="min-h-[36px] px-3 rounded-lg bg-[#111111] text-white text-xs font-medium hover:bg-[#2A2A2A] disabled:opacity-50"
                        >
                          {deletingId === exp.id ? 'Deleting...' : 'Confirm Delete'}
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
