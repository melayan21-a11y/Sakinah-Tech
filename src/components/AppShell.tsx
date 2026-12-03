import React, {useState} from 'react';
import {
  AlertOctagon,
  BarChart3,
  BookOpen,
  Bot,
  Building2,
  CalendarClock,
  ClipboardList,
  Columns2,
  DatabaseBackup,
  FileText,
  HardDrive,
  LayoutDashboard,
  Menu,
  QrCode,
  Settings,
} from 'lucide-react';
import {useOps} from '../context/OpsContext';
import type {MoreSubView, PrimaryTab} from '../types/ops';
import {OfflineIndicator} from './OfflineIndicator';
import {CloudSyncButtonCompact} from './CloudSyncCard';
import {LayoutDemoBar} from './LayoutDemoBar';
import {PWAInstallButton} from './PWAInstallButton';
import {QRScannerModal} from './QRCodeModal';
import {SakinahWordmark} from './SakinahLogo';

export const AppShell: React.FC<{children: React.ReactNode}> = ({children}) => {
  const {
    db,
    activeClientId,
    setActiveClientId,
    activeTab,
    setActiveTab,
    moreSubView,
    setMoreSubView,
    navigateToAsset,
    navigateToMoreSubView,
    setSelectedAssetId,
    setSelectedIncidentId,
    setSelectedWorkOrderId,
    designLayout,
    showLayoutCompare,
    setShowLayoutCompare,
  } = useOps();

  const [showScanner, setShowScanner] = useState(false);

  const clientAssets = db.assets.filter(
    (a) => !a.archived && (!activeClientId || a.clientId === activeClientId)
  );

  const handlePrimaryTab = (tab: PrimaryTab) => {
    setActiveTab(tab);
    if (tab === 'assets') setSelectedAssetId(null);
    if (tab === 'incidents') setSelectedIncidentId(null);
    if (tab === 'workOrders') setSelectedWorkOrderId(null);
    if (tab === 'more') setMoreSubView('menu');
  };

  const primaryNav: Array<{id: PrimaryTab; label: string; icon: React.ComponentType<{className?: string}>}> = [
    {id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard},
    {id: 'assets', label: 'Assets', icon: HardDrive},
    {id: 'incidents', label: 'Issues', icon: AlertOctagon},
    {id: 'workOrders', label: 'Work Orders', icon: ClipboardList},
    {id: 'more', label: 'More', icon: Menu},
  ];

  const secondaryNav: Array<{id: MoreSubView; label: string; icon: React.ComponentType<{className?: string}>}> = [
    {id: 'trending', label: 'Trending & Reports', icon: BarChart3},
    {id: 'ai', label: 'AI Assistant', icon: Bot},
    {id: 'journal', label: 'Tech Journal', icon: BookOpen},
    {id: 'maintenance', label: 'Maintenance', icon: CalendarClock},
    {id: 'documents', label: 'Tech Documents', icon: FileText},
    {id: 'clients', label: 'Clients', icon: Building2},
    {id: 'backup', label: 'Backup & Export', icon: DatabaseBackup},
    {id: 'settings', label: 'Settings & About', icon: Settings},
  ];

  return (
    <div className="min-h-screen flex flex-col lg:flex-row bg-app-bg text-app-text">
      {/* Desktop Left Architectural Rail */}
      <aside className="hidden lg:flex lg:flex-col lg:w-64 lg:fixed lg:inset-y-0 border-r border-app-border bg-app-sidebar z-30">
        <div className="px-5 h-16 flex items-center border-b border-app-border/80">
          <SakinahWordmark size="md" />
        </div>

        <nav aria-label="Main navigation" className="flex-1 overflow-y-auto px-3 py-4 space-y-6">
          <div>
            <p className="px-3 mb-2 font-kicker text-app-soft">
              Core Operations
            </p>
            <div className="space-y-0.5">
              {primaryNav
                .filter((item) => item.id !== 'more')
                .map((item) => {
                  const Icon = item.icon;
                  const active = activeTab === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => handlePrimaryTab(item.id)}
                      className={`group relative w-full min-h-[40px] flex items-center gap-3 px-3 py-2 rounded-lg text-[13px] transition-all whitespace-nowrap ${
                        active
                          ? designLayout === 'tiles'
                            ? 'bg-app-surface-2/90 text-app-text font-semibold shadow-[inset_0_0_0_1px_var(--app-border)]'
                            : 'bg-app-surface-2/65 text-app-text font-semibold'
                          : 'text-app-muted font-medium hover:bg-app-surface-2/40 hover:text-app-text'
                      }`}
                    >
                      {active && (
                        <span
                          aria-hidden="true"
                          className="absolute left-0 top-1/2 -translate-y-1/2 w-[3px] h-5 rounded-r-full bg-app-accent"
                        />
                      )}
                      <Icon
                        className={`w-4 h-4 shrink-0 transition-colors ${
                          active
                            ? 'text-app-accent-text'
                            : 'text-app-soft group-hover:text-app-text'
                        }`}
                      />
                      <span>{item.label}</span>
                    </button>
                  );
                })}
            </div>
          </div>

          <div>
            <p className="px-3 mb-2 font-kicker text-app-soft">
              Field Modules
            </p>
            <div className="space-y-0.5">
              {secondaryNav.map((item) => {
                const Icon = item.icon;
                const active = activeTab === 'more' && moreSubView === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => navigateToMoreSubView(item.id)}
                    className={`group relative w-full min-h-[38px] flex items-center gap-3 px-3 py-1.5 rounded-lg text-[13px] transition-all whitespace-nowrap ${
                      active
                        ? designLayout === 'tiles'
                          ? 'bg-app-surface-2/90 text-app-text font-semibold shadow-[inset_0_0_0_1px_var(--app-border)]'
                          : 'bg-app-surface-2/65 text-app-text font-semibold'
                        : 'text-app-muted font-medium hover:bg-app-surface-2/40 hover:text-app-text'
                    }`}
                  >
                    {active && (
                      <span
                        aria-hidden="true"
                        className="absolute left-0 top-1/2 -translate-y-1/2 w-[3px] h-5 rounded-r-full bg-app-accent"
                      />
                    )}
                    <Icon
                      className={`w-4 h-4 shrink-0 transition-colors ${
                        active
                          ? 'text-app-accent-text'
                          : 'text-app-soft group-hover:text-app-text'
                      }`}
                    />
                    <span>{item.label}</span>
                  </button>
                );
              })}
            </div>
          </div>
        </nav>

        <div className="p-3.5 border-t border-app-border/80 space-y-2.5 bg-app-surface/40">
          <PWAInstallButton />
          <p className="text-[11px] text-app-soft leading-snug px-1">
            Monitor · Diagnose · Resolve · Document
          </p>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col lg:pl-64 min-h-screen">
        <OfflineIndicator />

        {/* Sleek Frosted Top Bar (52px mobile, zero overlap at 390px) */}
        <header className="sticky top-0 z-20 h-[52px] lg:h-[56px] px-3 sm:px-6 flex items-center justify-between gap-2 sm:gap-3 border-b border-app-border/85 bg-app-bg/85 backdrop-blur-xl">
          <div className="flex items-center gap-2 sm:gap-3 flex-1 min-w-0">
            <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
              <span className="font-kicker text-app-soft whitespace-nowrap">Site</span>
              <span aria-hidden="true" className="text-app-border">/</span>
            </div>

            <select
              aria-label="Select active client"
              value={activeClientId}
              onChange={(e) => setActiveClientId(e.target.value)}
              className="min-h-[36px] w-full max-w-[215px] sm:max-w-[260px] min-w-0 rounded-lg border border-app-border bg-app-surface px-2.5 py-1 text-xs sm:text-[13px] font-semibold text-app-text truncate focus:outline-none focus:ring-2 focus:ring-app-accent/60 hover:border-app-soft/60 transition-colors"
            >
              {db.clients
                .filter((c) => !c.archived)
                .map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.businessName}
                  </option>
                ))}
              <option value="">All Clients</option>
            </select>
          </div>

          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setShowLayoutCompare(!showLayoutCompare)}
              aria-pressed={showLayoutCompare}
              aria-label="Compare layout designs"
              className={`min-h-[36px] min-w-[36px] px-2.5 sm:px-3 rounded-lg border text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap shrink-0 ${
                showLayoutCompare
                  ? 'border-app-accent bg-app-accent/12 text-app-accent-text'
                  : 'border-app-border bg-app-surface text-app-text hover:border-app-accent/70 hover:bg-app-surface-2/60'
              }`}
            >
              <Columns2 className="w-3.5 h-3.5 shrink-0" />
              <span className="hidden sm:inline">Layouts</span>
            </button>
            <CloudSyncButtonCompact />
            <button
              type="button"
              onClick={() => setShowScanner(true)}
              aria-label="Scan or lookup asset QR"
              className="min-h-[36px] min-w-[36px] px-2.5 sm:px-3 rounded-lg border border-app-border bg-app-surface text-xs font-semibold text-app-text inline-flex items-center justify-center gap-1.5 hover:border-app-accent/70 hover:bg-app-surface-2/60 transition-colors whitespace-nowrap shrink-0"
            >
              <QrCode className="w-3.5 h-3.5 text-app-accent-text shrink-0" />
              <span className="hidden sm:inline">QR Scan</span>
            </button>
          </div>
        </header>

        {/* Scrollable Workspace */}
        <main className="flex-1 w-full max-w-[1320px] mx-auto px-3.5 sm:px-6 lg:px-8 py-4 sm:py-6 pb-24 lg:pb-10">
          {/* Mobile Brand Masthead (editorial open-canvas lockup, non-sticky) */}
          <div className="lg:hidden flex items-end justify-between gap-4 pb-3.5 mb-4 border-b border-app-border/80">
            <button
              type="button"
              onClick={() => handlePrimaryTab('dashboard')}
              aria-label="Sakinah Tech — Return to Dashboard"
              className="text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-app-accent rounded-lg"
            >
              <SakinahWordmark size="masthead" />
            </button>
            <div className="text-right shrink-0 pb-0.5">
              <p className="text-[10px] font-semibold uppercase tracking-[0.1em] text-app-soft whitespace-nowrap">
                Sakinah Systems
              </p>
              <p className="text-[11px] text-app-muted whitespace-nowrap mt-0.5">
                Clarity through technology
              </p>
            </div>
          </div>

          <LayoutDemoBar />
          {children}
        </main>

        {/* Mobile Bottom Tab Bar */}
        <nav
          aria-label="Mobile navigation"
          className="lg:hidden fixed bottom-0 left-0 right-0 z-30 bg-app-sidebar/92 backdrop-blur-xl border-t border-app-border/90 pb-safe"
        >
          <div className="grid grid-cols-5 h-16 items-stretch">
            {primaryNav.map((item) => {
              const Icon = item.icon;
              const active = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => handlePrimaryTab(item.id)}
                  className={`relative min-h-[48px] flex flex-col items-center justify-center gap-1 px-1 transition-colors ${
                    active ? 'text-app-accent-text font-semibold' : 'text-app-soft'
                  }`}
                >
                  {active && (
                    <span
                      aria-hidden="true"
                      className="absolute top-0 left-1/2 -translate-x-1/2 w-7 h-[2px] rounded-full bg-app-accent"
                    />
                  )}
                  <span
                    className={`w-8 h-6 rounded-md flex items-center justify-center transition-colors ${
                      active ? 'bg-app-accent/14' : ''
                    }`}
                  >
                    <Icon className="w-[18px] h-[18px] shrink-0" />
                  </span>
                  <span className="text-[11px] leading-none whitespace-nowrap">{item.label}</span>
                </button>
              );
            })}
          </div>
        </nav>
      </div>

      {showScanner && (
        <QRScannerModal
          assets={clientAssets}
          onSelectAsset={(assetId) => navigateToAsset(assetId)}
          onClose={() => setShowScanner(false)}
        />
      )}
    </div>
  );
};
