import React, { useState } from 'react';
import { Check } from 'lucide-react';
import { formatPKR, getTodayDateString } from '../lib/format';

interface AddExpenseViewProps {
  groupName: string;
  currentUserName: string;
  onSaveExpense: (payload: {
    amount: number;
    description: string;
    expenseDate: string;
    idempotencyKey: string;
  }) => Promise<void>;
  onDone: () => void;
}

const QUICK_DESCRIPTIONS = [
  'Petrol',
  'Chai',
  'Lunch',
  'Dinner',
  'Snacks',
  'Parking',
  'Tickets',
];

function newIdempotencyKey(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

export function AddExpenseView({
  groupName,
  currentUserName,
  onSaveExpense,
  onDone,
}: AddExpenseViewProps) {
  const [amountInput, setAmountInput] = useState('');
  const [description, setDescription] = useState('');
  const [expenseDate, setExpenseDate] = useState(getTodayDateString());
  const [idempotencyKey, setIdempotencyKey] = useState<string>(newIdempotencyKey);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [savedNotice, setSavedNotice] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    setError(null);
    setSavedNotice(null);

    const parsedAmount = Number(amountInput);
    if (!amountInput.trim() || !Number.isFinite(parsedAmount) || parsedAmount <= 0) {
      setError('Please enter a valid amount greater than Rs. 0.');
      return;
    }
    if (!description.trim()) {
      setError('Please enter a short description for this expense.');
      return;
    }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(expenseDate)) {
      setError('Please select a valid date.');
      return;
    }

    setSubmitting(true);
    try {
      await onSaveExpense({
        amount: Math.round(parsedAmount * 100) / 100,
        description: description.trim(),
        expenseDate,
        idempotencyKey,
      });

      const savedAmount = formatPKR(Math.round(parsedAmount * 100) / 100);
      const savedDesc = description.trim();
      setSavedNotice(`Saved ${savedAmount} for ${savedDesc}.`);
      setAmountInput('');
      setDescription('');
      setExpenseDate(getTodayDateString());
      setIdempotencyKey(newIdempotencyKey());
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save expense.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="max-w-xl space-y-8">
      <section className="border-b border-[#E5E5E5] pb-6">
        <p className="text-xs text-[#777777] mb-1.5">{groupName}</p>
        <h1 className="text-2xl sm:text-3xl font-semibold tracking-tight text-[#111111]">
          Add Expense
        </h1>
      </section>

      {savedNotice && (
        <div className="border border-[#111111] rounded-2xl p-4 bg-[#FAFAFA] flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <span className="w-6 h-6 rounded-full bg-[#111111] text-white flex items-center justify-center shrink-0">
              <Check className="w-3.5 h-3.5" />
            </span>
            <p className="text-sm font-medium text-[#111111]">{savedNotice}</p>
          </div>
          <button
            type="button"
            onClick={onDone}
            className="min-h-[40px] px-3.5 rounded-xl border border-[#E5E5E5] bg-white text-xs font-medium text-[#111111] hover:border-[#111111] transition-colors whitespace-nowrap self-start sm:self-auto"
          >
            View Dashboard
          </button>
        </div>
      )}

      <form onSubmit={handleSubmit} className="space-y-6">
        {/* Amount */}
        <div>
          <label htmlFor="expense-amount" className="block text-xs font-medium text-[#777777] mb-2">
            Amount (PKR)
          </label>
          <div className="relative flex items-center">
            <span className="absolute left-4 text-lg font-medium text-[#777777] select-none pointer-events-none">
              Rs.
            </span>
            <input
              id="expense-amount"
              type="number"
              inputMode="decimal"
              step="0.01"
              min="0.01"
              autoFocus
              value={amountInput}
              onChange={(e) => {
                setAmountInput(e.target.value);
                if (savedNotice) setSavedNotice(null);
              }}
              placeholder="0"
              disabled={submitting}
              className="w-full min-h-[60px] pl-14 pr-4 rounded-2xl border border-[#E5E5E5] bg-white text-3xl font-semibold text-[#111111] tabular-nums placeholder:text-[#CCCCCC] focus:outline-none focus:border-[#111111] transition-colors"
            />
          </div>
        </div>

        {/* Description */}
        <div>
          <label
            htmlFor="expense-description"
            className="block text-xs font-medium text-[#777777] mb-2"
          >
            Description
          </label>
          <input
            id="expense-description"
            type="text"
            maxLength={140}
            value={description}
            onChange={(e) => {
              setDescription(e.target.value);
              if (savedNotice) setSavedNotice(null);
            }}
            placeholder="Petrol, Chai, Lunch, Dinner..."
            disabled={submitting}
            className="w-full min-h-[48px] px-4 rounded-xl border border-[#E5E5E5] bg-white text-base text-[#111111] placeholder:text-[#A3A3A3] focus:outline-none focus:border-[#111111] transition-colors"
          />

          <div className="mt-2.5 flex flex-wrap gap-2">
            {QUICK_DESCRIPTIONS.map((item) => (
              <button
                key={item}
                type="button"
                disabled={submitting}
                onClick={() => setDescription(item)}
                className={`min-h-[36px] px-3 rounded-lg border text-xs font-medium transition-colors whitespace-nowrap ${
                  description === item
                    ? 'border-[#111111] bg-[#111111] text-white'
                    : 'border-[#E5E5E5] bg-white text-[#777777] hover:text-[#111111] hover:border-[#111111]'
                }`}
              >
                {item}
              </button>
            ))}
          </div>
        </div>

        {/* Paid by & Date */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="border border-[#E5E5E5] rounded-xl px-4 py-3 bg-[#FAFAFA]">
            <p className="text-xs text-[#777777]">Paid by</p>
            <p className="mt-1 text-base font-medium text-[#111111] truncate">
              {currentUserName}
            </p>
          </div>

          <div>
            <label htmlFor="expense-date" className="block text-xs font-medium text-[#777777] mb-1.5">
              Date
            </label>
            <input
              id="expense-date"
              type="date"
              value={expenseDate}
              onChange={(e) => setExpenseDate(e.target.value)}
              disabled={submitting}
              className="w-full min-h-[48px] px-4 rounded-xl border border-[#E5E5E5] bg-white text-base text-[#111111] tabular-nums focus:outline-none focus:border-[#111111] transition-colors"
            />
          </div>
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
          className="w-full min-h-[52px] rounded-2xl bg-[#111111] text-white text-base font-medium hover:bg-[#2A2A2A] active:scale-[0.99] transition-all disabled:opacity-50"
        >
          {submitting ? 'Saving Expense...' : 'Save Expense'}
        </button>
      </form>
    </div>
  );
}
