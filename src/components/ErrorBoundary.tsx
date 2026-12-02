import React from 'react';
import {AlertTriangle, RefreshCw} from 'lucide-react';
import {firebaseConfig} from '../firebase';

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
  isQuotaError: boolean;
  isFreeReadQuotaError: boolean;
}

export class ErrorBoundary extends React.Component<
  {children: React.ReactNode},
  ErrorBoundaryState
> {
  constructor(props: {children: React.ReactNode}) {
    super(props);
    this.state = {
      hasError: false,
      message: '',
      isQuotaError: false,
      isFreeReadQuotaError: false,
    };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    let rawMessage = error.message || 'An unexpected application error occurred.';
    try {
      const parsed = JSON.parse(rawMessage) as {error?: string; path?: string; operationType?: string};
      if (parsed && typeof parsed.error === 'string') {
        rawMessage = parsed.path
          ? `${parsed.error} (${parsed.operationType || 'sync'} on ${parsed.path})`
          : parsed.error;
      }
    } catch {
      // Standard Error message
    }

    const lower = rawMessage.toLowerCase();
    const isQuotaError = lower.includes('quota exceeded');
    const isFreeReadQuotaError = rawMessage.includes(
      "Quota exceeded for quota metric 'Free daily read units per project (free tier database)'"
    );

    return {
      hasError: true,
      message: rawMessage,
      isQuotaError,
      isFreeReadQuotaError,
    };
  }

  componentDidCatch(error: Error, errorInfo: React.ErrorInfo): void {
    console.error('Application ErrorBoundary caught error:', error, errorInfo);
  }

  render(): React.ReactNode {
    if (!this.state.hasError) {
      return this.props.children;
    }

    const quotaConsoleUrl = `https://console.firebase.google.com/project/${firebaseConfig.projectId}/firestore/databases/${firebaseConfig.firestoreDatabaseId}/data?openUpgradeDialog=true`;

    return (
      <div className="min-h-screen flex items-center justify-center bg-app-bg text-app-text p-6">
        <div className="max-w-md w-full rounded-2xl border border-app-border bg-app-surface p-6 space-y-4">
          <div className="flex items-center gap-3 text-app-accent-text">
            <AlertTriangle className="w-6 h-6 shrink-0" />
            <h1 className="text-lg font-bold">
              {this.state.isQuotaError ? 'Cloud Sync Quota Reached' : 'Workspace Recovery'}
            </h1>
          </div>

          <p className="text-sm text-app-muted leading-relaxed">
            {this.state.isQuotaError
              ? 'Your daily free-tier Firestore quota has been reached. Quota resets tomorrow, and your local IndexedDB workspace remains safe on this device.'
              : this.state.message}
          </p>

          {this.state.isFreeReadQuotaError && (
            <a
              href={quotaConsoleUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="block text-xs font-semibold text-app-info hover:underline break-all"
            >
              Open Firebase Console Database Quota Settings
            </a>
          )}

          <button
            type="button"
            onClick={() => window.location.reload()}
            className="w-full min-h-[44px] rounded-xl bg-app-accent text-app-accent-fg hover:bg-app-accent-hover text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors"
          >
            <RefreshCw className="w-4 h-4" />
            <span>Reload Workspace</span>
          </button>
        </div>
      </div>
    );
  }
}
