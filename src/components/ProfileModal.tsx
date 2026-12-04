import React, { useState } from 'react';
import { X, LogOut, Shield } from 'lucide-react';
import { UserProfile } from '../types';
import { PWAInstallButton } from './PWAInstallButton';

interface ProfileModalProps {
  user: UserProfile;
  onClose: () => void;
  onOpenAdmin: () => void;
  onUpdateName: (name: string) => Promise<void>;
  onLogout: () => Promise<void>;
}

export function ProfileModal({
  user,
  onClose,
  onOpenAdmin,
  onUpdateName,
  onLogout,
}: ProfileModalProps) {
  const [name, setName] = useState(user.name);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSaved(false);
    if (!name.trim()) {
      setError('Name cannot be empty.');
      return;
    }
    setSaving(true);
    try {
      await onUpdateName(name.trim());
      setSaved(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update name.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/40 flex items-end sm:items-center justify-center p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="profile-modal-title"
    >
      <div className="w-full sm:max-w-md bg-white rounded-t-3xl sm:rounded-2xl border border-[#E5E5E5] p-6 space-y-6">
        <div className="flex items-center justify-between">
          <h2 id="profile-modal-title" className="text-lg font-semibold text-[#111111]">
            Account Profile
          </h2>
          <button
            type="button"
            aria-label="Close profile dialog"
            onClick={onClose}
            className="min-h-[44px] min-w-[44px] -mr-2 rounded-xl flex items-center justify-center text-[#777777] hover:text-[#111111]"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSave} className="space-y-4">
          <div>
            <label htmlFor="profile-name" className="block text-xs text-[#777777] mb-1.5">
              Display Name
            </label>
            <input
              id="profile-name"
              type="text"
              maxLength={80}
              value={name}
              onChange={(e) => {
                setName(e.target.value);
                setSaved(false);
              }}
              disabled={saving}
              className="w-full min-h-[48px] px-3.5 rounded-xl border border-[#E5E5E5] bg-white text-base text-[#111111] focus:outline-none focus:border-[#111111]"
            />
          </div>

          <div className="border border-[#E5E5E5] rounded-xl px-3.5 py-3 bg-[#FAFAFA]">
            <p className="text-xs text-[#777777]">Email</p>
            <p className="mt-0.5 text-sm text-[#111111] truncate">{user.email}</p>
          </div>

          {error && <p className="text-xs font-medium text-[#111111]">{error}</p>}
          {saved && <p className="text-xs font-medium text-[#111111]">Profile name updated.</p>}

          <button
            type="submit"
            disabled={saving}
            className="w-full min-h-[48px] rounded-xl bg-[#111111] text-white text-sm font-medium hover:bg-[#2A2A2A] transition-colors disabled:opacity-50"
          >
            {saving ? 'Saving...' : 'Save Profile'}
          </button>
        </form>

        <div className="pt-4 border-t border-[#E5E5E5] space-y-3">
          <PWAInstallButton />

          <button
            type="button"
            onClick={onOpenAdmin}
            className="w-full min-h-[44px] rounded-xl border border-[#E5E5E5] bg-white text-sm font-medium text-[#111111] hover:border-[#111111] transition-colors inline-flex items-center justify-center gap-2"
          >
            <Shield className="w-4 h-4" />
            <span>Admin Section</span>
          </button>

          <button
            type="button"
            onClick={onLogout}
            className="w-full min-h-[44px] rounded-xl border border-[#E5E5E5] bg-white text-sm font-medium text-[#111111] hover:border-[#111111] transition-colors inline-flex items-center justify-center gap-2"
          >
            <LogOut className="w-4 h-4" />
            <span>Log Out</span>
          </button>
        </div>
      </div>
    </div>
  );
}
