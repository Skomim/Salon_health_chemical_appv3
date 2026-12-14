import React, { useState } from 'react';
import { Download, WifiOff } from 'lucide-react';
import { useOnlineStatus, usePWAInstall } from '../hooks/usePWAInstall';

export const PWAInstallButton: React.FC = () => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  if (isInstalled) return null;

  if (isInstallable) {
    return (
      <button
        type="button"
        onClick={() => void install()}
        className="inline-flex items-center gap-1.5 min-h-[40px] px-3 py-1.5 rounded-lg border border-[#0F5A5F] bg-[#EEF6F6] text-xs font-medium text-[#0F5A5F] hover:bg-[#DFEEEE] whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0F5A5F] print:hidden"
      >
        <Download className="h-3.5 w-3.5" aria-hidden="true" />
        <span>Install app</span>
      </button>
    );
  }

  if (isIOS) {
    return (
      <>
        <button
          type="button"
          onClick={() => setShowIOSGuide(true)}
          className="inline-flex items-center gap-1.5 min-h-[40px] px-3 py-1.5 rounded-lg border border-[#D8D1C5] bg-white text-xs font-medium text-[#182026] hover:bg-[#FAF8F4] whitespace-nowrap shrink-0 print:hidden"
        >
          <Download className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Add to Home</span>
        </button>

        {showIOSGuide && (
          <div
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4"
            role="dialog"
            aria-modal="true"
            aria-labelledby="ios-install-heading"
          >
            <div className="w-full max-w-sm rounded-xl border border-[#E5E0D6] bg-white p-6 space-y-3 shadow-lg">
              <h3
                id="ios-install-heading"
                className="text-base font-semibold text-[#182026]"
              >
                Install on iPhone or iPad
              </h3>
              <ol className="list-decimal pl-5 space-y-1.5 text-sm text-[#374151]">
                <li>
                  Tap the <strong>Share</strong> button in Safari.
                </li>
                <li>
                  Scroll down and tap <strong>Add to Home Screen</strong>.
                </li>
                <li>
                  Open the installed icon and keep your database kit saved on
                  this device for offline use.
                </li>
              </ol>
              <button
                type="button"
                onClick={() => setShowIOSGuide(false)}
                className="w-full min-h-[44px] rounded-lg bg-[#0F5A5F] text-sm font-medium text-white hover:bg-[#0B4549]"
              >
                Close
              </button>
            </div>
          </div>
        )}
      </>
    );
  }

  return null;
};

export const OfflineBanner: React.FC = () => {
  const isOnline = useOnlineStatus();
  if (isOnline) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className="bg-[#FDF6EC] border-b border-[#E4C79B] px-4 py-2 text-xs text-[#6B3F0E] print:hidden"
    >
      <div className="mx-auto max-w-5xl flex items-center gap-2">
        <WifiOff className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
        <span>
          Offline mode — local searches continue using your imported database on
          this device. External PubChem and PubMed links require a connection.
        </span>
      </div>
    </div>
  );
};
