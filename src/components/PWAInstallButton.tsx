import React, { useState } from 'react';
import { Smartphone, X } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';

interface PWAInstallButtonProps {
  compact?: boolean;
}

export function PWAInstallButton({ compact = false }: PWAInstallButtonProps) {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showGuide, setShowGuide] = useState(false);

  if (isInstalled) {
    return null;
  }

  const handleClick = async () => {
    if (isInstallable) {
      await install();
    } else {
      setShowGuide(true);
    }
  };

  return (
    <>
      <button
        type="button"
        onClick={handleClick}
        className={
          compact
            ? 'min-h-[40px] px-3 rounded-xl border border-[#E5E5E5] bg-white text-xs font-medium text-[#111111] hover:border-[#111111] transition-colors inline-flex items-center gap-1.5 whitespace-nowrap shrink-0'
            : 'w-full min-h-[44px] px-3 rounded-xl border border-[#E5E5E5] bg-white text-xs font-medium text-[#111111] hover:border-[#111111] transition-colors flex items-center justify-center gap-2 whitespace-nowrap'
        }
      >
        <Smartphone className="w-3.5 h-3.5 shrink-0" />
        <span>Add to Home Screen</span>
      </button>

      {showGuide && (
        <div
          className="fixed inset-0 z-50 bg-black/40 flex items-end sm:items-center justify-center p-0 sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="pwa-guide-title"
        >
          <div className="w-full sm:max-w-sm bg-white rounded-t-3xl sm:rounded-2xl border border-[#E5E5E5] p-6 space-y-5">
            <div className="flex items-center justify-between">
              <h3 id="pwa-guide-title" className="text-base font-semibold text-[#111111]">
                Add Hisab Icon to Home Screen
              </h3>
              <button
                type="button"
                aria-label="Close"
                onClick={() => setShowGuide(false)}
                className="min-h-[44px] min-w-[44px] -mr-2 rounded-xl flex items-center justify-center text-[#777777] hover:text-[#111111]"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {isIOS ? (
              <ol className="space-y-3 text-sm text-[#111111]">
                <li>
                  1. Open this site in <span className="font-semibold">Safari</span> on your iPhone.
                </li>
                <li>
                  2. Tap the <span className="font-semibold">Share</span> icon at the bottom of Safari.
                </li>
                <li>
                  3. Scroll down and tap <span className="font-semibold">Add to Home Screen</span>, then tap <span className="font-semibold">Add</span>.
                </li>
              </ol>
            ) : (
              <ol className="space-y-3 text-sm text-[#111111]">
                <li>
                  1. Open the browser menu (<span className="font-semibold">⋮</span>) in the top-right corner of Chrome.
                </li>
                <li>
                  2. Tap <span className="font-semibold">Add to Home screen</span> (if asked, choose <span className="font-semibold">Create shortcut</span>).
                </li>
                <li>
                  3. Tap <span className="font-semibold">Add</span> to place the <span className="font-semibold">Hisab</span> icon on your Home Screen.
                </li>
              </ol>
            )}

            <p className="text-xs text-[#777777] leading-relaxed">
              The icon opens Hisab directly in your browser so sign-in and offline expenses work reliably.
            </p>

            <button
              type="button"
              onClick={() => setShowGuide(false)}
              className="w-full min-h-[44px] rounded-xl bg-[#111111] text-white text-sm font-medium hover:bg-[#2A2A2A] transition-colors"
            >
              Done
            </button>
          </div>
        </div>
      )}
    </>
  );
}
