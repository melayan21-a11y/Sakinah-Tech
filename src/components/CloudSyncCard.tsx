import React, {useState} from 'react';
import {
  AlertCircle,
  Cloud,
  CloudOff,
  Loader2,
  LogIn,
  LogOut,
  RefreshCw,
} from 'lucide-react';
import {useOps} from '../context/OpsContext';

export const CloudSyncButtonCompact: React.FC = () => {
  const {
    authReady,
    authUser,
    syncState,
    signInWithGoogle,
    syncNow,
    navigateToMoreSubView,
  } = useOps();
  const [busy, setBusy] = useState(false);

  const handleClick = async () => {
    if (!authReady || busy) return;
    if (!authUser) {
      navigateToMoreSubView('settings');
      return;
    }
    setBusy(true);
    try {
      await syncNow();
    } finally {
      setBusy(false);
    }
  };

  if (!authReady) {
    return null;
  }

  if (!authUser) {
    return (
      <button
        type="button"
        onClick={() => {
          setBusy(true);
          void signInWithGoogle().finally(() => setBusy(false));
        }}
        disabled={busy}
        title="Sign in with Google to sync between phone and PC"
        aria-label="Sign in to enable cloud sync"
        className="min-h-[36px] min-w-[36px] px-2.5 sm:px-3 rounded-lg border border-app-border bg-app-surface text-xs font-semibold text-app-text inline-flex items-center justify-center gap-1.5 hover:border-app-accent/70 hover:bg-app-surface-2/60 transition-colors whitespace-nowrap shrink-0"
      >
        {busy ? (
          <Loader2 className="w-3.5 h-3.5 text-app-accent-text animate-spin shrink-0" />
        ) : (
          <CloudOff className="w-3.5 h-3.5 text-app-soft shrink-0" />
        )}
        <span className="hidden sm:inline">Cloud Sync</span>
      </button>
    );
  }

  const label =
    syncState === 'syncing' || busy
      ? 'Syncing'
      : syncState === 'offline'
        ? 'Offline'
        : syncState === 'error'
          ? 'Sync Error'
          : 'Synced';

  const icon =
    syncState === 'syncing' || busy ? (
      <Loader2 className="w-3.5 h-3.5 text-app-accent-text animate-spin shrink-0" />
    ) : syncState === 'offline' ? (
      <CloudOff className="w-3.5 h-3.5 text-amber-500 shrink-0" />
    ) : syncState === 'error' ? (
      <AlertCircle className="w-3.5 h-3.5 text-rose-500 shrink-0" />
    ) : (
      <Cloud className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
    );

  return (
    <button
      type="button"
      onClick={handleClick}
      onDoubleClick={() => navigateToMoreSubView('settings')}
      title={`Signed in as ${authUser.email}. Click to sync now.`}
      aria-label={`Cloud sync status: ${label}`}
      className="min-h-[36px] min-w-[36px] px-2.5 sm:px-3 rounded-lg border border-app-border bg-app-surface text-xs font-semibold text-app-text inline-flex items-center justify-center gap-1.5 hover:border-app-accent/70 hover:bg-app-surface-2/60 transition-colors whitespace-nowrap shrink-0"
    >
      {icon}
      <span className="hidden sm:inline">{label}</span>
    </button>
  );
};

export const CloudSyncCard: React.FC<{compact?: boolean}> = ({compact = false}) => {
  const {
    authReady,
    authUser,
    syncState,
    lastSyncedAt,
    syncError,
    quotaUpgradeUrl,
    signInWithGoogle,
    signOutFromCloud,
    syncNow,
  } = useOps();
  const [busy, setBusy] = useState(false);

  const runAction = async (fn: () => Promise<void>) => {
    setBusy(true);
    try {
      await fn();
    } finally {
      setBusy(false);
    }
  };

  const formattedLastSync = lastSyncedAt
    ? new Date(lastSyncedAt).toLocaleTimeString([], {hour: '2-digit', minute: '2-digit'})
    : null;

  return (
    <section
      className={`ops-panel ${
        compact ? 'p-4 space-y-3' : 'p-5 space-y-4'
      }`}
    >
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="w-9 h-9 rounded-lg bg-app-accent/12 border border-app-accent/25 text-app-accent-text flex items-center justify-center shrink-0">
            {authUser ? <Cloud className="w-4 h-4" /> : <CloudOff className="w-4 h-4" />}
          </div>
          <div>
            <h2 className="text-sm sm:text-base font-bold text-app-text">Cloud Sync Across Phone & PC</h2>
            <p className="text-xs text-app-soft">
              {authUser
                ? `Real-time sync active for ${authUser.email}`
                : 'Sign in with Google to automatically sync equipment, issues, work orders & documents across devices.'}
            </p>
          </div>
        </div>
      </div>

      {syncError && (
        <div className="rounded-lg border border-rose-500/30 bg-rose-500/10 p-3 text-xs text-rose-600 dark:text-rose-400 space-y-1.5">
          <p className="font-semibold flex items-center gap-1.5">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{syncError}</span>
          </p>
          {quotaUpgradeUrl && (
            <a
              href={quotaUpgradeUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-block font-semibold text-app-info hover:underline break-all"
            >
              Open Firebase Console Database Quota Settings
            </a>
          )}
        </div>
      )}

      {!authReady ? (
        <div className="flex items-center gap-2 text-xs text-app-soft">
          <Loader2 className="w-4 h-4 animate-spin" />
          <span>Checking cloud session…</span>
        </div>
      ) : authUser ? (
        <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
          <div className="text-xs space-y-0.5">
            <p className="font-semibold text-app-text">
              {authUser.displayName}
            </p>
            <p className="text-app-soft">
              Status:{' '}
              <span className="font-semibold text-app-accent-text">
                {syncState === 'syncing'
                  ? 'Syncing…'
                  : syncState === 'offline'
                    ? 'Offline (changes saved locally)'
                    : syncState === 'error'
                      ? 'Sync paused'
                      : 'Synced'}
              </span>
              {formattedLastSync ? ` · Last synced ${formattedLastSync}` : ''}
            </p>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={busy || syncState === 'syncing'}
              onClick={() => runAction(syncNow)}
              className="min-h-[38px] px-3.5 rounded-lg bg-app-accent text-app-accent-fg text-xs font-semibold inline-flex items-center gap-1.5 disabled:opacity-60 hover:bg-app-accent-hover transition-colors"
            >
              {busy || syncState === 'syncing' ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <RefreshCw className="w-3.5 h-3.5" />
              )}
              <span>Sync Now</span>
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => runAction(signOutFromCloud)}
              className="min-h-[38px] px-3.5 rounded-lg border border-app-border text-xs font-semibold inline-flex items-center gap-1.5 hover:border-rose-500/50 transition-colors"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span>Sign Out</span>
            </button>
          </div>
        </div>
      ) : (
        <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
          <p className="text-xs text-app-soft">
            Currently running in local-only offline mode on this browser.
          </p>
          <button
            type="button"
            disabled={busy}
            onClick={() => runAction(signInWithGoogle)}
            className="min-h-[42px] px-4 rounded-lg bg-app-accent text-app-accent-fg text-xs font-semibold inline-flex items-center gap-2 disabled:opacity-60 hover:bg-app-accent-hover transition-colors"
          >
            {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <LogIn className="w-4 h-4" />}
            <span>Sign in with Google to Sync</span>
          </button>
        </div>
      )}
    </section>
  );
};
