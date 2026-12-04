import React, { useState } from 'react';
import { useAuth } from '../context/AuthContext';
import { PWAInstallButton } from './PWAInstallButton';

interface AuthScreenProps {
  pendingInviteCode: string | null;
}

export function AuthScreen({ pendingInviteCode }: AuthScreenProps) {
  const { signInWithGoogle, loginWithEmail, signupWithEmail, authError } = useAuth();
  const [mode, setMode] = useState<'login' | 'signup'>('login');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const displayedError = error || authError;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (mode === 'signup' && !name.trim()) {
      setError('Please enter your full name.');
      return;
    }
    if (!email.trim()) {
      setError('Please enter your email address.');
      return;
    }
    if (password.length < 8) {
      setError('Password must be at least 8 characters.');
      return;
    }

    setSubmitting(true);
    try {
      if (mode === 'signup') {
        await signupWithEmail(name.trim(), email.trim(), password);
      } else {
        await loginWithEmail(email.trim(), password);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Authentication failed.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleGoogleSignIn = async () => {
    setError(null);
    setSubmitting(true);
    try {
      await signInWithGoogle();
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Google sign-in failed.';
      if (!msg.includes('popup-closed-by-user')) {
        setError(msg);
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-white text-[#111111] flex flex-col justify-between px-4 py-8 sm:px-6">
      <header className="max-w-md w-full mx-auto flex items-center justify-between pt-2 gap-3">
        <span className="text-xl font-bold tracking-tight">Hisab</span>
        <PWAInstallButton compact />
      </header>

      <main className="max-w-md w-full mx-auto my-auto py-8">
        <div className="mb-8">
          <h1 className="text-3xl font-semibold tracking-tight text-[#111111]">
            {mode === 'login' ? 'Sign in to your groups' : 'Create your account'}
          </h1>
          <p className="mt-2 text-sm text-[#777777] leading-relaxed">
            Record who paid, remember how much they paid, and see who spent the most.
          </p>
        </div>

        {pendingInviteCode && (
          <div className="mb-6 border border-[#E5E5E5] rounded-xl p-4 bg-[#FAFAFA]">
            <p className="text-xs text-[#777777]">Group invitation detected</p>
            <p className="mt-1 text-sm font-medium text-[#111111]">
              Sign in or create an account to join group{' '}
              <span className="font-mono">{pendingInviteCode}</span>
            </p>
          </div>
        )}

        <div className="grid grid-cols-2 p-1 bg-[#F5F5F5] rounded-xl mb-6">
          <button
            type="button"
            onClick={() => {
              setMode('login');
              setError(null);
            }}
            className={`min-h-[44px] rounded-lg text-sm font-medium transition-colors whitespace-nowrap ${
              mode === 'login'
                ? 'bg-white text-[#111111] border border-[#E5E5E5]'
                : 'text-[#777777] hover:text-[#111111]'
            }`}
          >
            Log In
          </button>
          <button
            type="button"
            onClick={() => {
              setMode('signup');
              setError(null);
            }}
            className={`min-h-[44px] rounded-lg text-sm font-medium transition-colors whitespace-nowrap ${
              mode === 'signup'
                ? 'bg-white text-[#111111] border border-[#E5E5E5]'
                : 'text-[#777777] hover:text-[#111111]'
            }`}
          >
            Sign Up
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          {mode === 'signup' && (
            <div>
              <label htmlFor="auth-name" className="block text-xs font-medium text-[#777777] mb-1.5">
                Full Name
              </label>
              <input
                id="auth-name"
                type="text"
                autoComplete="name"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g. Ahmed Raza"
                disabled={submitting}
                className="w-full min-h-[48px] px-3.5 rounded-xl border border-[#E5E5E5] bg-white text-[#111111] text-base placeholder:text-[#A3A3A3] focus:outline-none focus:border-[#111111] transition-colors"
              />
            </div>
          )}

          <div>
            <label htmlFor="auth-email" className="block text-xs font-medium text-[#777777] mb-1.5">
              Email
            </label>
            <input
              id="auth-email"
              type="email"
              autoComplete="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="name@example.com"
              disabled={submitting}
              className="w-full min-h-[48px] px-3.5 rounded-xl border border-[#E5E5E5] bg-white text-[#111111] text-base placeholder:text-[#A3A3A3] focus:outline-none focus:border-[#111111] transition-colors"
            />
          </div>

          <div>
            <label htmlFor="auth-password" className="block text-xs font-medium text-[#777777] mb-1.5">
              Password
            </label>
            <input
              id="auth-password"
              type="password"
              autoComplete={mode === 'signup' ? 'new-password' : 'current-password'}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Minimum 8 characters"
              disabled={submitting}
              className="w-full min-h-[48px] px-3.5 rounded-xl border border-[#E5E5E5] bg-white text-[#111111] text-base placeholder:text-[#A3A3A3] focus:outline-none focus:border-[#111111] transition-colors"
            />
          </div>

          {displayedError && (
            <div
              role="alert"
              className="border border-[#111111] bg-[#FAFAFA] rounded-xl px-4 py-3 text-sm text-[#111111]"
            >
              {displayedError}
            </div>
          )}

          <button
            type="submit"
            disabled={submitting}
            className="w-full min-h-[48px] rounded-xl bg-[#111111] text-white text-sm font-medium hover:bg-[#2A2A2A] active:scale-[0.99] transition-all disabled:opacity-50"
          >
            {submitting
              ? 'Please wait...'
              : mode === 'login'
              ? 'Log In'
              : 'Create Account'}
          </button>
        </form>

        <div className="my-6 flex items-center gap-3">
          <div className="h-px flex-1 bg-[#E5E5E5]" />
          <span className="text-xs text-[#777777]">or</span>
          <div className="h-px flex-1 bg-[#E5E5E5]" />
        </div>

        <button
          type="button"
          onClick={handleGoogleSignIn}
          disabled={submitting}
          className="w-full min-h-[48px] rounded-xl border border-[#E5E5E5] bg-white text-[#111111] text-sm font-medium hover:bg-[#FAFAFA] active:scale-[0.99] transition-all flex items-center justify-center gap-2.5 disabled:opacity-50"
        >
          <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true">
            <path
              fill="#111111"
              d="M21.35 11.1h-9.17v2.73h6.51c-.33 3.81-3.5 5.44-6.5 5.44C8.36 19.27 5 16.25 5 12c0-4.1 3.2-7.27 7.2-7.27c3.09 0 4.9 1.97 4.9 1.97L19 4.72S16.56 2 12.1 2C6.42 2 2.03 6.8 2.03 12c0 5.05 4.13 10 10.22 10c5.35 0 9.25-3.67 9.25-9.09c0-1.15-.15-1.81-.15-1.81"
            />
          </svg>
          <span>Continue with Google</span>
        </button>
      </main>

      <footer className="max-w-md w-full mx-auto pb-2 text-xs text-[#777777]">
        Each member maintains their own account so every recorded payment is accurately attributed.
      </footer>
    </div>
  );
}
