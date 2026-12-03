import React, {useState} from 'react';
import {Download, Smartphone, X} from 'lucide-react';
import {usePWAInstall} from '../hooks/usePWAInstall';

export const PWAInstallButton: React.FC<{compact?: boolean}> = ({compact = false}) => {
  const {isInstallable, isInstalled, isIOS, install} = usePWAInstall();
  const [showGuide, setShowGuide] = useState(false);

  if (isInstalled) {
    return null;
  }

  if (isInstallable) {
    return (
      <button
        type="button"
        onClick={install}
        className="inline-flex items-center justify-center gap-2 min-h-[44px] px-4 py-2 rounded-xl bg-app-accent text-app-accent-fg font-semibold text-sm hover:bg-app-accent-hover active:scale-[0.98] transition-all whitespace-nowrap shrink-0"
      >
        <Download className="w-4 h-4 shrink-0" />
        <span>{compact ? 'Install' : 'Install App'}</span>
      </button>
    );
  }

  if (isIOS || !compact) {
    return (
      <>
        <button
          type="button"
          onClick={() => setShowGuide(true)}
          className="inline-flex items-center justify-center gap-2 min-h-[44px] px-3.5 py-2 rounded-xl border border-app-border bg-app-surface text-app-text text-xs font-medium hover:bg-app-surface-2 transition-colors whitespace-nowrap shrink-0"
        >
          <Smartphone className="w-4 h-4 text-app-accent-text shrink-0" />
          <span>{isIOS ? 'Add to Home Screen' : 'Install as Mobile App'}</span>
        </button>

        {showGuide && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-4">
            <div className="w-full max-w-sm rounded-2xl bg-app-surface border border-app-border p-6 text-app-text shadow-2xl">
              <div className="flex items-center justify-between mb-3">
                <h3 className="text-base font-bold">Install Sakinah Tech</h3>
                <button
                  type="button"
                  onClick={() => setShowGuide(false)}
                  aria-label="Close install guide"
                  className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-lg text-app-soft hover:text-app-text"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
              {isIOS ? (
                <ol className="space-y-2 text-sm text-app-muted list-decimal list-inside">
                  <li>Tap the <strong>Share</strong> icon in Safari.</li>
                  <li>Scroll down and tap <strong>Add to Home Screen</strong>.</li>
                  <li>Launch Sakinah Tech directly from your home screen.</li>
                </ol>
              ) : (
                <ol className="space-y-2 text-sm text-app-muted list-decimal list-inside">
                  <li>Open this app in <strong>Chrome on Android</strong>.</li>
                  <li>Tap the browser menu (<strong>⋮</strong>) and choose <strong>Install app</strong> or <strong>Add to Home screen</strong>.</li>
                  <li>It runs full-screen offline with your local IndexedDB data.</li>
                </ol>
              )}
              <button
                type="button"
                onClick={() => setShowGuide(false)}
                className="mt-5 w-full min-h-[44px] rounded-xl bg-app-accent text-app-accent-fg font-semibold text-sm hover:bg-app-accent-hover"
              >
                Got it
              </button>
            </div>
          </div>
        )}
      </>
    );
  }

  return null;
};
