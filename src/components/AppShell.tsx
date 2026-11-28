import React, {useState} from 'react';
import {
  AlertOctagon,
  BarChart3,
  BookOpen,
  Bot,
  Building2,
  CalendarClock,
  ClipboardList,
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
import {PWAInstallButton} from './PWAInstallButton';
import {QRScannerModal} from './QRCodeModal';
import {SakinahMark, SakinahWordmark} from './SakinahLogo';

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
    <div className="min-h-screen flex flex-col lg:flex-row bg-[#F6F5F0] dark:bg-[#091819] text-[#091819] dark:text-[#ECEAE2]">
      {/* Desktop Left Sidebar */}
      <aside className="hidden lg:flex lg:flex-col lg:w-64 lg:fixed lg:inset-y-0 border-r border-[#DFDDD4] dark:border-[#213F45] bg-white dark:bg-[#0C1D20] z-30">
        <div className="px-5 py-5 border-b border-[#DFDDD4] dark:border-[#213F45]">
          <SakinahWordmark size="md" />
        </div>

        <nav aria-label="Main navigation" className="flex-1 overflow-y-auto px-3 py-4 space-y-6">
          <div className="space-y-1">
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
                    className={`w-full min-h-[44px] flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-sm font-medium transition-colors whitespace-nowrap ${
                      active
                        ? 'bg-[#D8A842] text-[#091819] font-semibold'
                        : 'text-[#526568] dark:text-[#9EB0B3] hover:bg-black/5 dark:hover:bg-white/5 hover:text-[#091819] dark:hover:text-[#ECEAE2]'
                    }`}
                  >
                    <Icon className="w-4 h-4 shrink-0" />
                    <span>{item.label}</span>
                  </button>
                );
              })}
          </div>

          <div>
            <p className="px-3.5 mb-2 text-xs font-semibold text-[#64787B] dark:text-[#7A9195]">
              Operations Modules
            </p>
            <div className="space-y-1">
              {secondaryNav.map((item) => {
                const Icon = item.icon;
                const active = activeTab === 'more' && moreSubView === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => navigateToMoreSubView(item.id)}
                    className={`w-full min-h-[44px] flex items-center gap-3 px-3.5 py-2 rounded-xl text-sm font-medium transition-colors whitespace-nowrap ${
                      active
                        ? 'bg-[#152E32] dark:bg-[#173236] text-[#D8A842] font-semibold border border-[#D8A842]/40'
                        : 'text-[#526568] dark:text-[#9EB0B3] hover:bg-black/5 dark:hover:bg-white/5 hover:text-[#091819] dark:hover:text-[#ECEAE2]'
                    }`}
                  >
                    <Icon className="w-4 h-4 shrink-0" />
                    <span>{item.label}</span>
                  </button>
                );
              })}
            </div>
          </div>
        </nav>

        <div className="p-4 border-t border-[#DFDDD4] dark:border-[#213F45] space-y-3">
          <PWAInstallButton />
          <p className="text-[11px] text-[#64787B] dark:text-[#7A9195] leading-snug">
            Monitor. Diagnose. Resolve. Document.
          </p>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col lg:pl-64 min-h-screen">
        <OfflineIndicator />

        {/* Compact Top Bar (<=52px on mobile) */}
        <header className="sticky top-0 z-20 h-[52px] px-3 sm:px-6 flex items-center justify-between gap-3 border-b border-[#DFDDD4] dark:border-[#213F45] bg-white/95 dark:bg-[#0C1D20]/95 backdrop-blur-md">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="lg:hidden flex items-center gap-2 shrink-0">
              <SakinahMark size={30} className="rounded-lg ring-1 ring-[#E4E2D8]/15" />
              <span className="text-sm font-bold tracking-tight whitespace-nowrap">
                Sakinah Ops
              </span>
            </div>

            <div className="hidden lg:block text-sm font-semibold text-[#526568] dark:text-[#9EB0B3] whitespace-nowrap">
              Workspace:
            </div>

            <select
              aria-label="Select active client"
              value={activeClientId}
              onChange={(e) => setActiveClientId(e.target.value)}
              className="min-h-[38px] max-w-[175px] sm:max-w-[260px] rounded-xl border border-[#DFDDD4] dark:border-[#213F45] bg-[#F6F5F0] dark:bg-[#091819] px-2.5 py-1 text-xs sm:text-sm font-semibold text-[#091819] dark:text-[#ECEAE2] truncate focus:outline-none focus:ring-2 focus:ring-[#D8A842]"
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

          <div className="flex items-center gap-2 shrink-0">
            <div className="lg:hidden">
              <PWAInstallButton compact />
            </div>
            <button
              type="button"
              onClick={() => setShowScanner(true)}
              aria-label="Scan or lookup asset QR"
              className="min-h-[40px] min-w-[40px] px-3 rounded-xl border border-[#DFDDD4] dark:border-[#213F45] bg-[#F6F5F0] dark:bg-[#102326] text-xs font-semibold text-[#091819] dark:text-[#ECEAE2] inline-flex items-center gap-1.5 hover:border-[#D8A842] transition-colors whitespace-nowrap"
            >
              <QrCode className="w-4 h-4 text-[#D8A842] shrink-0" />
              <span className="hidden sm:inline">QR Scan</span>
            </button>
          </div>
        </header>

        {/* Scrollable Workspace */}
        <main className="flex-1 w-full max-w-7xl mx-auto px-3 sm:px-6 py-4 sm:py-6 pb-24 lg:pb-8">
          {children}
        </main>

        {/* Mobile Bottom Tab Bar (5 primary destinations) */}
        <nav
          aria-label="Mobile navigation"
          className="lg:hidden fixed bottom-0 left-0 right-0 z-30 bg-white/95 dark:bg-[#0C1D20]/95 backdrop-blur-md border-t border-[#DFDDD4] dark:border-[#213F45] pb-safe"
        >
          <div className="grid grid-cols-5 h-16 items-center">
            {primaryNav.map((item) => {
              const Icon = item.icon;
              const active = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => handlePrimaryTab(item.id)}
                  className={`min-h-[48px] flex flex-col items-center justify-center gap-1 px-1 transition-colors ${
                    active
                      ? 'text-[#B8861E] dark:text-[#D8A842] font-semibold'
                      : 'text-[#64787B] dark:text-[#9EB0B3]'
                  }`}
                >
                  <Icon className="w-5 h-5 shrink-0" />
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
