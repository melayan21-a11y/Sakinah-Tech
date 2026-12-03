import React, {useState} from 'react';
import {
  AlertOctagon,
  ArrowRight,
  ArrowUpRight,
  BookOpen,
  Bot,
  CalendarClock,
  ChevronRight,
  ClipboardList,
  HardDrive,
  Plus,
  Wrench,
} from 'lucide-react';
import {StatusLabel} from '../components/StatusText';
import {useOps} from '../context/OpsContext';
import {
  calculateOperationalMetrics,
  calculateStationHealth,
  evaluateMaintenanceStatus,
  isIncidentOpen,
} from '../utils/analytics';
import {formatDateOnly, formatDateTime} from '../utils/exportHelpers';
import {getAssetStationLabel} from '../utils/stationGrouping';

interface DashboardViewProps {
  onQuickAddAsset: () => void;
  onQuickAddIncident: () => void;
  onQuickAddWorkOrder: () => void;
}

export const DashboardView: React.FC<DashboardViewProps> = ({
  onQuickAddAsset,
  onQuickAddIncident,
  onQuickAddWorkOrder,
}) => {
  const {
    db,
    activeClientId,
    setActiveTab,
    navigateToAsset,
    navigateToIncident,
    navigateToWorkOrder,
    navigateToMoreSubView,
    designLayout,
  } = useOps();

  const [workbenchQueueTab, setWorkbenchQueueTab] = useState<'all' | 'issues' | 'workOrders'>('all');

  const activeClient = db.clients.find((c) => c.id === activeClientId);
  const clientFilter = activeClientId || undefined;

  const metrics = calculateOperationalMetrics(
    db.assets,
    db.incidents,
    db.workOrders,
    db.maintenanceSchedules,
    clientFilter
  );

  const clientAssets = db.assets.filter(
    (a) => !a.archived && (!clientFilter || a.clientId === clientFilter)
  );
  const clientIncidents = db.incidents
    .filter((i) => !i.archived && (!clientFilter || i.clientId === clientFilter))
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  const clientWorkOrders = db.workOrders
    .filter((w) => !w.archived && (!clientFilter || w.clientId === clientFilter))
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  const clientMaintenance = db.maintenanceSchedules.filter(
    (m) => !m.archived && (!clientFilter || m.clientId === clientFilter)
  );

  const clientStations = (db.stations || []).filter(
    (s) => !s.archived && (!clientFilter || s.clientId === clientFilter)
  );

  const stations = calculateStationHealth(clientAssets, clientIncidents, clientStations);
  const openIncidentsList = clientIncidents.filter(isIncidentOpen);
  const activeWOsList = clientWorkOrders.filter(
    (w) => w.status !== 'Completed' && w.status !== 'Cancelled'
  );

  const operationalPct =
    metrics.totalAssets > 0
      ? Math.round((metrics.operationalAssets / metrics.totalAssets) * 100)
      : 0;
  const degradedPct =
    metrics.totalAssets > 0
      ? Math.round((metrics.degradedAssets / metrics.totalAssets) * 100)
      : 0;
  const offlinePct =
    metrics.totalAssets > 0
      ? Math.round((metrics.offlineAssets / metrics.totalAssets) * 100)
      : 0;

  const readinessBar = metrics.totalAssets > 0 && (
    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
      <div className="flex items-center gap-3 min-w-0 flex-1">
        <span className="font-kicker text-app-soft whitespace-nowrap">
          Fleet Readiness
        </span>
        <div className="flex-1 max-w-md h-1.5 rounded-full bg-app-surface-2 overflow-hidden flex">
          {metrics.operationalAssets > 0 && (
            <div className="h-full bg-emerald-500 transition-all" style={{width: `${operationalPct}%`}} />
          )}
          {metrics.degradedAssets > 0 && (
            <div className="h-full bg-amber-500 transition-all" style={{width: `${degradedPct}%`}} />
          )}
          {metrics.offlineAssets > 0 && (
            <div className="h-full bg-rose-500 transition-all" style={{width: `${offlinePct}%`}} />
          )}
        </div>
        <span className="text-xs font-mono-tabular font-bold text-app-text shrink-0">
          {operationalPct}%
        </span>
      </div>
      <div className="flex items-center gap-3 text-[11px] font-mono-tabular text-app-soft shrink-0">
        <span>{stations.length} stations</span>
        <span className="text-emerald-600 dark:text-emerald-400">
          {metrics.operationalAssets} operational
        </span>
        {metrics.degradedAssets > 0 && (
          <span className="text-amber-600 dark:text-amber-400">
            {metrics.degradedAssets} degraded
          </span>
        )}
        {metrics.offlineAssets > 0 && (
          <span className="text-rose-600 dark:text-rose-400">
            {metrics.offlineAssets} offline
          </span>
        )}
      </div>
    </div>
  );

  const discoveryBanner = clientAssets.length === 0 && (
    <section
      className={
        designLayout === 'tiles'
          ? 'rounded-xl border border-app-accent/45 bg-app-accent/10 p-4 sm:p-5'
          : 'border-y border-app-accent/40 bg-app-accent/5 py-4 px-1 sm:px-2'
      }
    >
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="space-y-1">
          <p className="font-kicker text-app-accent-text">Site Onboarding</p>
          <h2 className="text-base font-bold text-app-text">
            Contract Discovery: Build Physical Inventory
          </h2>
          <p className="text-xs sm:text-sm text-app-muted max-w-2xl">
            No verified hardware is registered yet for{' '}
            <span className="font-semibold text-app-text">
              {activeClient?.businessName || 'this workspace'}
            </span>
            . Use quick discovery templates (Sim Gaming PCs, Wheels/Pedals, VR Rigs, 4D Cinema, Laser Tag) during your site walkthrough.
          </p>
        </div>
        <button
          type="button"
          onClick={onQuickAddAsset}
          className="min-h-[42px] px-4 py-2 rounded-lg bg-app-accent text-app-accent-fg hover:bg-app-accent-hover text-xs sm:text-sm font-semibold inline-flex items-center gap-2 shrink-0 self-start sm:self-auto whitespace-nowrap transition-colors"
        >
          <span>Start Inventory Audit</span>
          <ArrowRight className="w-4 h-4" />
        </button>
      </div>
    </section>
  );

  const issueRows = (
    openIncidentsList.length === 0 ? (
      <div className="py-6 flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-app-soft">No open issues recorded.</p>
        <button
          type="button"
          onClick={onQuickAddIncident}
          className="min-h-[36px] px-3.5 rounded-lg border border-app-border text-xs font-semibold text-app-text hover:bg-app-surface-2/60 transition-colors"
        >
          Log First Issue
        </button>
      </div>
    ) : (
      <div className="divide-y divide-app-border/70">
        {openIncidentsList.slice(0, 6).map((inc) => {
          const asset = db.assets.find((a) => a.id === inc.assetId);
          const stationLabel = getAssetStationLabel(asset, db.stations);
          return (
            <button
              key={inc.id}
              type="button"
              onClick={() => navigateToIncident(inc.id)}
              className="group ops-canvas-row w-full min-h-[54px] py-3 px-1.5 text-left flex items-center justify-between gap-3"
            >
              <div className="min-w-0 flex-1">
                <p className="text-sm font-semibold text-app-text truncate group-hover:text-app-accent-text transition-colors">
                  {inc.title}
                </p>
                <p className="text-xs text-app-soft mt-0.5 font-mono-tabular truncate">
                  {inc.readableId} · {stationLabel ? `${stationLabel} · ` : ''}{asset ? asset.name : 'Asset unassigned'} ·{' '}
                  {formatDateTime(inc.reportedAt, db.settings.timeZone, db.settings.dateFormat)}
                </p>
              </div>
              <div className="shrink-0 flex items-center gap-2.5">
                <div className="flex flex-col items-end gap-0.5">
                  <StatusLabel status={inc.severity} />
                  <span className="text-[11px] text-app-soft">{inc.status}</span>
                </div>
                <ChevronRight className="w-4 h-4 text-app-soft/60 group-hover:text-app-text transition-colors hidden sm:block" />
              </div>
            </button>
          );
        })}
      </div>
    )
  );

  const workOrderRows = (
    clientWorkOrders.length === 0 ? (
      <div className="py-6 flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-app-soft">No work orders created yet.</p>
        <button
          type="button"
          onClick={onQuickAddWorkOrder}
          className="min-h-[36px] px-3.5 rounded-lg border border-app-border text-xs font-semibold text-app-text hover:bg-app-surface-2/60 transition-colors"
        >
          Create Work Order
        </button>
      </div>
    ) : (
      <div className="divide-y divide-app-border/70">
        {clientWorkOrders.slice(0, 6).map((wo) => {
          const asset = db.assets.find((a) => a.id === wo.assetId);
          const stationLabel = getAssetStationLabel(asset, db.stations);
          return (
            <button
              key={wo.id}
              type="button"
              onClick={() => navigateToWorkOrder(wo.id)}
              className="group ops-canvas-row w-full min-h-[54px] py-3 px-1.5 text-left flex items-center justify-between gap-3"
            >
              <div className="min-w-0 flex-1">
                <p className="text-sm font-semibold text-app-text truncate group-hover:text-app-accent-text transition-colors">
                  {wo.title}
                </p>
                <p className="text-xs text-app-soft mt-0.5 font-mono-tabular truncate">
                  {wo.readableId} · {wo.serviceType} · {stationLabel ? `${stationLabel} · ` : ''}{asset ? asset.name : 'General'}
                </p>
              </div>
              <div className="shrink-0 flex items-center gap-2.5">
                <StatusLabel status={wo.status} />
                <ChevronRight className="w-4 h-4 text-app-soft/60 group-hover:text-app-text transition-colors hidden sm:block" />
              </div>
            </button>
          );
        })}
      </div>
    )
  );

  const stationRows = (
    stations.length === 0 ? (
      <p className="py-6 text-sm text-app-soft">
        Create Stations or assign a Station name (e.g., "Sim Station 01") when adding assets to view grouped system readiness here.
      </p>
    ) : (
      <div className="divide-y divide-app-border/70">
        {stations.map((st) => {
          const okCount = st.assets.filter((a) => a.status === 'Operational').length;
          const okPct = st.assetCount > 0 ? Math.round((okCount / st.assetCount) * 100) : 0;
          return (
            <button
              key={st.stationId || st.stationName}
              type="button"
              onClick={() => {
                if (st.assets[0]) navigateToAsset(st.assets[0].id);
                else setActiveTab('assets');
              }}
              className="group ops-canvas-row w-full min-h-[52px] py-3 px-1.5 flex items-center justify-between gap-3 text-left"
            >
              <div className="min-w-0 flex-1 space-y-1">
                <p className="text-sm font-semibold text-app-text truncate group-hover:text-app-accent-text transition-colors">
                  {st.stationName}
                </p>
                <div className="flex items-center gap-2.5">
                  {st.assetCount > 0 && (
                    <div className="w-16 h-1.5 rounded-full bg-app-surface-2 overflow-hidden shrink-0">
                      <div
                        className={`h-full rounded-full ${
                          st.overallStatus === 'Offline'
                            ? 'bg-rose-500'
                            : st.overallStatus === 'Degraded'
                              ? 'bg-amber-500'
                              : 'bg-emerald-500'
                        }`}
                        style={{width: `${Math.max(12, okPct)}%`}}
                      />
                    </div>
                  )}
                  <p className="text-xs text-app-soft font-mono-tabular truncate">
                    {st.assetCount} asset{st.assetCount === 1 ? '' : 's'} · {st.openIncidentCount} issue{st.openIncidentCount === 1 ? '' : 's'}
                    {st.zone ? ` · ${st.zone}` : ''}
                  </p>
                </div>
              </div>
              <div className="shrink-0 flex items-center gap-2">
                <StatusLabel status={st.overallStatus} />
                <ChevronRight className="w-4 h-4 text-app-soft/60 group-hover:text-app-text transition-colors hidden sm:block" />
              </div>
            </button>
          );
        })}
      </div>
    )
  );

  const maintenanceRows = (
    clientMaintenance.length === 0 ? (
      <p className="py-6 text-sm text-app-soft">
        No recurring maintenance schedules set up yet. Add schedules once equipment inventory is verified.
      </p>
    ) : (
      <div className="divide-y divide-app-border/70">
        {clientMaintenance.slice(0, 6).map((m) => {
          const asset = db.assets.find((a) => a.id === m.assetId);
          const state = evaluateMaintenanceStatus(m);
          return (
            <button
              key={m.id}
              type="button"
              onClick={() => navigateToMoreSubView('maintenance')}
              className="group ops-canvas-row w-full min-h-[52px] py-3 px-1.5 flex items-center justify-between gap-3 text-left"
            >
              <div className="min-w-0 flex-1">
                <p className="text-sm font-semibold text-app-text truncate group-hover:text-app-accent-text transition-colors">
                  {m.maintenanceType}
                </p>
                <p className="text-xs text-app-soft mt-0.5 font-mono-tabular truncate">
                  {asset?.name || 'General'} · Due {formatDateOnly(m.nextDueDate, db.settings.timeZone, db.settings.dateFormat)}
                </p>
              </div>
              <div className="shrink-0 flex items-center gap-2">
                <StatusLabel status={state} />
                <ChevronRight className="w-4 h-4 text-app-soft/60 group-hover:text-app-text transition-colors hidden sm:block" />
              </div>
            </button>
          );
        })}
      </div>
    )
  );

  return (
    <div className="space-y-5 sm:space-y-6">
      {/* Workspace Header & Quick Actions */}
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-3.5">
        <div className="min-w-0">
          <p className="font-kicker text-app-soft truncate">
            {activeClient
              ? `${activeClient.readableId} · ${[activeClient.city, activeClient.state].filter(Boolean).join(', ') || 'Active Site'}`
              : 'All Active Client Sites'}
          </p>
          <h1 className="font-display text-xl sm:text-2xl lg:text-[28px] font-bold tracking-[-0.025em] text-app-text mt-1 truncate">
            {activeClient ? activeClient.businessName : 'Operations Overview'}
          </h1>
        </div>

        {/* Quick Actions: Crisp rail */}
        <div className="flex sm:flex-wrap gap-2 overflow-x-auto no-scrollbar -mx-3.5 px-3.5 sm:mx-0 sm:px-0 pb-0.5 sm:pb-0">
          <button
            type="button"
            onClick={onQuickAddAsset}
            className="min-h-[38px] sm:min-h-[40px] px-3.5 py-2 rounded-lg bg-app-accent text-app-accent-fg text-xs sm:text-[13px] font-semibold inline-flex items-center gap-1.5 hover:bg-app-accent-hover active:scale-[0.98] transition-all whitespace-nowrap shrink-0 shadow-sm"
          >
            <Plus className="w-4 h-4 shrink-0" />
            <span>Register Asset</span>
          </button>
          <button
            type="button"
            onClick={onQuickAddIncident}
            className="min-h-[38px] sm:min-h-[40px] px-3 py-2 rounded-lg border border-app-border bg-app-surface/70 text-xs sm:text-[13px] font-semibold text-app-text inline-flex items-center gap-1.5 hover:border-app-accent/70 hover:bg-app-surface transition-colors whitespace-nowrap shrink-0"
          >
            <AlertOctagon className="w-3.5 h-3.5 text-app-accent-text shrink-0" />
            <span>Log Issue</span>
          </button>
          <button
            type="button"
            onClick={onQuickAddWorkOrder}
            className="min-h-[38px] sm:min-h-[40px] px-3 py-2 rounded-lg border border-app-border bg-app-surface/70 text-xs sm:text-[13px] font-semibold text-app-text inline-flex items-center gap-1.5 hover:border-app-info/70 hover:bg-app-surface transition-colors whitespace-nowrap shrink-0"
          >
            <ClipboardList className="w-3.5 h-3.5 text-app-info shrink-0" />
            <span>Work Order</span>
          </button>
          <button
            type="button"
            onClick={() => navigateToMoreSubView('ai')}
            className="min-h-[38px] sm:min-h-[40px] px-3 py-2 rounded-lg border border-app-info/40 bg-app-info/10 text-xs sm:text-[13px] font-semibold text-app-text inline-flex items-center gap-1.5 hover:border-app-info transition-colors whitespace-nowrap shrink-0"
          >
            <Bot className="w-3.5 h-3.5 text-app-info shrink-0" />
            <span>AI Troubleshoot</span>
          </button>
          <button
            type="button"
            onClick={() => navigateToMoreSubView('journal')}
            className="min-h-[38px] sm:min-h-[40px] px-3 py-2 rounded-lg border border-app-border bg-app-surface/70 text-xs sm:text-[13px] font-semibold text-app-text inline-flex items-center gap-1.5 hover:border-app-accent/70 hover:bg-app-surface transition-colors whitespace-nowrap shrink-0"
          >
            <BookOpen className="w-3.5 h-3.5 text-app-soft shrink-0" />
            <span>Visit Note</span>
          </button>
        </div>
      </div>

      {/* ============================================================ */}
      {/* DIRECTION 1: EDITORIAL LEDGER (Zero Tiles · Open Hairline)  */}
      {/* ============================================================ */}
      {designLayout === 'editorial' && (
        <>
          {/* Unboxed KPI Strip on Open Canvas */}
          <section aria-label="Operational counts" className="border-y border-app-border">
            <div className="grid grid-cols-2 lg:grid-cols-4 divide-y lg:divide-y-0 lg:divide-x divide-app-border">
              <button
                type="button"
                onClick={() => setActiveTab('assets')}
                className="group text-left py-4 pr-4 sm:py-5 lg:px-5 lg:first:pl-0 hover:bg-app-surface/40 transition-colors border-r lg:border-r-0 border-app-border"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-kicker text-app-soft truncate">Registered Assets</span>
                  <ArrowUpRight className="w-3.5 h-3.5 text-app-info opacity-40 group-hover:opacity-100 transition-opacity shrink-0" />
                </div>
                <p className="font-display text-3xl sm:text-[34px] font-bold tabular-nums tracking-tight mt-1.5 text-app-text">
                  {metrics.totalAssets}
                </p>
                <p className="text-xs text-app-soft mt-1 font-mono-tabular truncate">
                  {metrics.operationalAssets} ok · {metrics.degradedAssets + metrics.offlineAssets} attention
                </p>
              </button>

              <button
                type="button"
                onClick={() => setActiveTab('incidents')}
                className="group text-left py-4 pl-4 sm:py-5 lg:px-5 hover:bg-app-surface/40 transition-colors"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-kicker text-app-soft truncate">Open Issues</span>
                  <ArrowUpRight className="w-3.5 h-3.5 text-app-accent-text opacity-40 group-hover:opacity-100 transition-opacity shrink-0" />
                </div>
                <p className="font-display text-3xl sm:text-[34px] font-bold tabular-nums tracking-tight mt-1.5 text-app-text">
                  {metrics.openIncidents}
                </p>
                <p className="text-xs text-app-soft mt-1 font-mono-tabular truncate">
                  {metrics.criticalIncidents} critical priority
                </p>
              </button>

              <button
                type="button"
                onClick={() => setActiveTab('workOrders')}
                className="group text-left py-4 pr-4 sm:py-5 lg:px-5 hover:bg-app-surface/40 transition-colors border-r lg:border-r-0 border-app-border"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-kicker text-app-soft truncate">Active Work Orders</span>
                  <ArrowUpRight className="w-3.5 h-3.5 text-app-info opacity-40 group-hover:opacity-100 transition-opacity shrink-0" />
                </div>
                <p className="font-display text-3xl sm:text-[34px] font-bold tabular-nums tracking-tight mt-1.5 text-app-text">
                  {metrics.activeWorkOrders}
                </p>
                <p className="text-xs text-app-soft mt-1 font-mono-tabular truncate">
                  {metrics.completedWorkOrders} completed
                </p>
              </button>

              <button
                type="button"
                onClick={() => navigateToMoreSubView('maintenance')}
                className="group text-left py-4 pl-4 sm:py-5 lg:px-5 lg:last:pr-0 hover:bg-app-surface/40 transition-colors"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-kicker text-app-soft truncate">Maintenance Due</span>
                  <ArrowUpRight className="w-3.5 h-3.5 text-app-accent-text opacity-40 group-hover:opacity-100 transition-opacity shrink-0" />
                </div>
                <p className="font-display text-3xl sm:text-[34px] font-bold tabular-nums tracking-tight mt-1.5 text-app-text">
                  {metrics.overdueMaintenance + metrics.upcomingMaintenance}
                </p>
                <p className="text-xs text-app-soft mt-1 font-mono-tabular truncate">
                  {metrics.overdueMaintenance} overdue · {metrics.upcomingMaintenance} upcoming
                </p>
              </button>
            </div>

            {metrics.totalAssets > 0 && (
              <div className="py-3 border-t border-app-border/75">{readinessBar}</div>
            )}
          </section>

          {discoveryBanner}

          {/* Unboxed Open Two-Column Ledger */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-x-12 gap-y-10 pt-1">
            <section>
              <div className="ops-rule-header">
                <div className="flex items-center gap-2 min-w-0">
                  <AlertOctagon className="w-4 h-4 text-app-accent-text shrink-0" />
                  <h2 className="text-sm sm:text-base font-bold text-app-text truncate">
                    Active Issues & Investigations
                  </h2>
                </div>
                <button
                  type="button"
                  onClick={() => setActiveTab('incidents')}
                  className="text-xs font-semibold text-app-accent-text hover:underline inline-flex items-center gap-0.5 shrink-0"
                >
                  <span>View All</span>
                  <ChevronRight className="w-3.5 h-3.5" />
                </button>
              </div>
              {issueRows}
            </section>

            <section>
              <div className="ops-rule-header">
                <div className="flex items-center gap-2 min-w-0">
                  <ClipboardList className="w-4 h-4 text-app-info shrink-0" />
                  <h2 className="text-sm sm:text-base font-bold text-app-text truncate">
                    Recent Work Orders
                  </h2>
                </div>
                <button
                  type="button"
                  onClick={() => setActiveTab('workOrders')}
                  className="text-xs font-semibold text-app-accent-text hover:underline inline-flex items-center gap-0.5 shrink-0"
                >
                  <span>View All</span>
                  <ChevronRight className="w-3.5 h-3.5" />
                </button>
              </div>
              {workOrderRows}
            </section>

            <section>
              <div className="ops-rule-header">
                <div className="flex items-center gap-2 min-w-0">
                  <HardDrive className="w-4 h-4 text-app-info shrink-0" />
                  <h2 className="text-sm sm:text-base font-bold text-app-text truncate">
                    Systems & Stations
                  </h2>
                </div>
                <button
                  type="button"
                  onClick={() => setActiveTab('assets')}
                  className="text-xs font-semibold text-app-accent-text hover:underline inline-flex items-center gap-0.5 shrink-0"
                >
                  <span>Inventory</span>
                  <ChevronRight className="w-3.5 h-3.5" />
                </button>
              </div>
              {stationRows}
            </section>

            <section>
              <div className="ops-rule-header">
                <div className="flex items-center gap-2 min-w-0">
                  <CalendarClock className="w-4 h-4 text-app-accent-text shrink-0" />
                  <h2 className="text-sm sm:text-base font-bold text-app-text truncate">
                    Maintenance Schedule
                  </h2>
                </div>
                <button
                  type="button"
                  onClick={() => navigateToMoreSubView('maintenance')}
                  className="text-xs font-semibold text-app-accent-text hover:underline inline-flex items-center gap-0.5 shrink-0"
                >
                  <span>Manage</span>
                  <ChevronRight className="w-3.5 h-3.5" />
                </button>
              </div>
              {maintenanceRows}
            </section>
          </div>
        </>
      )}

      {/* ============================================================ */}
      {/* DIRECTION 2: OPS WORKBENCH (Asymmetric Split + Live Queue)  */}
      {/* ============================================================ */}
      {designLayout === 'workbench' && (
        <div className="grid grid-cols-1 lg:grid-cols-[1.5fr_1fr] gap-8 lg:gap-0 border-t border-app-border pt-5">
          {/* Left Primary Operational Stream */}
          <div className="lg:pr-8 space-y-6 min-w-0">
            {/* Inline Telemetry Bar */}
            <section aria-label="Operational counts" className="space-y-3 pb-4 border-b border-app-border">
              <div className="flex flex-wrap items-baseline gap-x-8 gap-y-3">
                <button type="button" onClick={() => setActiveTab('assets')} className="text-left group">
                  <span className="font-kicker text-app-soft block">Assets</span>
                  <span className="font-display text-2xl font-bold tabular-nums text-app-text group-hover:text-app-info transition-colors">
                    {metrics.totalAssets}
                  </span>
                  <span className="text-[11px] font-mono-tabular text-app-soft ml-1.5">
                    ({metrics.operationalAssets} ok)
                  </span>
                </button>
                <button type="button" onClick={() => setActiveTab('incidents')} className="text-left group">
                  <span className="font-kicker text-app-soft block">Open Issues</span>
                  <span className="font-display text-2xl font-bold tabular-nums text-app-text group-hover:text-app-accent-text transition-colors">
                    {metrics.openIncidents}
                  </span>
                  <span className="text-[11px] font-mono-tabular text-app-soft ml-1.5">
                    ({metrics.criticalIncidents} crit)
                  </span>
                </button>
                <button type="button" onClick={() => setActiveTab('workOrders')} className="text-left group">
                  <span className="font-kicker text-app-soft block">Active WOs</span>
                  <span className="font-display text-2xl font-bold tabular-nums text-app-text group-hover:text-app-info transition-colors">
                    {metrics.activeWorkOrders}
                  </span>
                  <span className="text-[11px] font-mono-tabular text-app-soft ml-1.5">
                    ({metrics.completedWorkOrders} done)
                  </span>
                </button>
                <button type="button" onClick={() => navigateToMoreSubView('maintenance')} className="text-left group">
                  <span className="font-kicker text-app-soft block">Maintenance Due</span>
                  <span className="font-display text-2xl font-bold tabular-nums text-app-text group-hover:text-app-accent-text transition-colors">
                    {metrics.overdueMaintenance + metrics.upcomingMaintenance}
                  </span>
                  <span className="text-[11px] font-mono-tabular text-app-soft ml-1.5">
                    ({metrics.overdueMaintenance} overdue)
                  </span>
                </button>
              </div>
              {readinessBar}
            </section>

            {discoveryBanner}

            {/* Unified Workbench Operations Queue */}
            <section className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-app-border">
                <div className="inline-flex rounded-lg border border-app-border bg-app-surface/70 p-0.5">
                  <button
                    type="button"
                    onClick={() => setWorkbenchQueueTab('all')}
                    className={`min-h-[32px] px-3 rounded-md text-xs font-semibold transition-colors ${
                      workbenchQueueTab === 'all'
                        ? 'bg-app-accent text-app-accent-fg'
                        : 'text-app-soft hover:text-app-text'
                    }`}
                  >
                    Live Queue ({openIncidentsList.length + activeWOsList.length})
                  </button>
                  <button
                    type="button"
                    onClick={() => setWorkbenchQueueTab('issues')}
                    className={`min-h-[32px] px-3 rounded-md text-xs font-semibold transition-colors ${
                      workbenchQueueTab === 'issues'
                        ? 'bg-app-accent text-app-accent-fg'
                        : 'text-app-soft hover:text-app-text'
                    }`}
                  >
                    Issues ({openIncidentsList.length})
                  </button>
                  <button
                    type="button"
                    onClick={() => setWorkbenchQueueTab('workOrders')}
                    className={`min-h-[32px] px-3 rounded-md text-xs font-semibold transition-colors ${
                      workbenchQueueTab === 'workOrders'
                        ? 'bg-app-accent text-app-accent-fg'
                        : 'text-app-soft hover:text-app-text'
                    }`}
                  >
                    Work Orders ({clientWorkOrders.length})
                  </button>
                </div>

                <div className="flex items-center gap-3 text-xs font-semibold">
                  <button
                    type="button"
                    onClick={() => setActiveTab('incidents')}
                    className="text-app-accent-text hover:underline"
                  >
                    All Issues →
                  </button>
                  <button
                    type="button"
                    onClick={() => setActiveTab('workOrders')}
                    className="text-app-info hover:underline"
                  >
                    All WOs →
                  </button>
                </div>
              </div>

              {workbenchQueueTab === 'issues' && issueRows}
              {workbenchQueueTab === 'workOrders' && workOrderRows}
              {workbenchQueueTab === 'all' && (
                <div className="space-y-6">
                  <div>
                    <p className="font-kicker text-app-soft mb-1">Priority Issues</p>
                    {issueRows}
                  </div>
                  <div>
                    <p className="font-kicker text-app-soft mb-1">Recent Work Orders</p>
                    {workOrderRows}
                  </div>
                </div>
              )}
            </section>
          </div>

          {/* Right Persistent Station & Maintenance Rail */}
          <aside className="lg:border-l lg:border-app-border lg:pl-8 space-y-7 min-w-0">
            <section>
              <div className="ops-rule-header">
                <div className="flex items-center gap-2 min-w-0">
                  <HardDrive className="w-4 h-4 text-app-info shrink-0" />
                  <h2 className="text-sm font-bold text-app-text truncate">
                    Station Telemetry ({stations.length})
                  </h2>
                </div>
                <button
                  type="button"
                  onClick={() => setActiveTab('assets')}
                  className="text-xs font-semibold text-app-accent-text hover:underline shrink-0"
                >
                  Open Registry
                </button>
              </div>
              {stationRows}
            </section>

            <section>
              <div className="ops-rule-header">
                <div className="flex items-center gap-2 min-w-0">
                  <CalendarClock className="w-4 h-4 text-app-accent-text shrink-0" />
                  <h2 className="text-sm font-bold text-app-text truncate">
                    Upcoming Maintenance
                  </h2>
                </div>
                <button
                  type="button"
                  onClick={() => navigateToMoreSubView('maintenance')}
                  className="text-xs font-semibold text-app-accent-text hover:underline shrink-0"
                >
                  Schedule
                </button>
              </div>
              {clientMaintenance.length === 0 ? (
                <p className="py-5 text-sm text-app-soft">
                  No recurring maintenance schedules set up yet.
                </p>
              ) : (
                <div className="mt-4 border-l border-app-border pl-4 space-y-3.5">
                  {clientMaintenance.slice(0, 6).map((m) => {
                    const asset = db.assets.find((a) => a.id === m.assetId);
                    const state = evaluateMaintenanceStatus(m);
                    return (
                      <button
                        key={m.id}
                        type="button"
                        onClick={() => navigateToMoreSubView('maintenance')}
                        className="group w-full text-left flex items-start justify-between gap-2 hover:opacity-90"
                      >
                        <div className="min-w-0">
                          <p className="text-sm font-semibold text-app-text group-hover:text-app-accent-text transition-colors truncate">
                            {m.maintenanceType}
                          </p>
                          <p className="text-xs text-app-soft font-mono-tabular truncate">
                            {asset?.name || 'General'} · {formatDateOnly(m.nextDueDate, db.settings.timeZone, db.settings.dateFormat)}
                          </p>
                        </div>
                        <StatusLabel status={state} />
                      </button>
                    );
                  })}
                </div>
              )}
            </section>
          </aside>
        </div>
      )}

      {/* ============================================================ */}
      {/* DIRECTION 3: SWISS CANVAS (2-Col Bands + Station Units Only) */}
      {/* ============================================================ */}
      {designLayout === 'swiss' && (
        <div className="space-y-6">
          {/* Open Swiss Metric Band */}
          <section aria-label="Operational counts" className="border-y border-app-border py-4 space-y-3.5">
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 sm:gap-6">
              <button type="button" onClick={() => setActiveTab('assets')} className="text-left group">
                <p className="font-kicker text-app-soft">Registered Assets</p>
                <p className="font-display text-3xl font-bold tabular-nums mt-1 group-hover:text-app-info transition-colors">
                  {metrics.totalAssets}
                </p>
                <p className="text-xs text-app-soft font-mono-tabular">
                  {metrics.operationalAssets} ok · {metrics.degradedAssets + metrics.offlineAssets} attention
                </p>
              </button>
              <button type="button" onClick={() => setActiveTab('incidents')} className="text-left group">
                <p className="font-kicker text-app-soft">Open Issues</p>
                <p className="font-display text-3xl font-bold tabular-nums mt-1 group-hover:text-app-accent-text transition-colors">
                  {metrics.openIncidents}
                </p>
                <p className="text-xs text-app-soft font-mono-tabular">
                  {metrics.criticalIncidents} critical priority
                </p>
              </button>
              <button type="button" onClick={() => setActiveTab('workOrders')} className="text-left group">
                <p className="font-kicker text-app-soft">Active Work Orders</p>
                <p className="font-display text-3xl font-bold tabular-nums mt-1 group-hover:text-app-info transition-colors">
                  {metrics.activeWorkOrders}
                </p>
                <p className="text-xs text-app-soft font-mono-tabular">
                  {metrics.completedWorkOrders} completed
                </p>
              </button>
              <button type="button" onClick={() => navigateToMoreSubView('maintenance')} className="text-left group">
                <p className="font-kicker text-app-soft">Maintenance Due</p>
                <p className="font-display text-3xl font-bold tabular-nums mt-1 group-hover:text-app-accent-text transition-colors">
                  {metrics.overdueMaintenance + metrics.upcomingMaintenance}
                </p>
                <p className="text-xs text-app-soft font-mono-tabular">
                  {metrics.overdueMaintenance} overdue · {metrics.upcomingMaintenance} upcoming
                </p>
              </button>
            </div>
            {readinessBar}
          </section>

          {discoveryBanner}

          {/* Selective Tiles ONLY for Physical Station Hardware Units */}
          <section className="space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div>
                <p className="font-kicker text-app-soft">Physical Equipment Bays</p>
                <h2 className="text-base font-bold text-app-text">
                  Systems & Stations ({stations.length})
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setActiveTab('assets')}
                className="text-xs font-semibold text-app-accent-text hover:underline"
              >
                Full Inventory →
              </button>
            </div>

            {stations.length === 0 ? (
              <p className="text-sm text-app-soft py-2">
                Add Stations or assign a Station name when registering assets to inspect physical units here.
              </p>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                {stations.map((st) => {
                  const okCount = st.assets.filter((a) => a.status === 'Operational').length;
                  const okPct = st.assetCount > 0 ? Math.round((okCount / st.assetCount) * 100) : 0;
                  return (
                    <button
                      key={st.stationId || st.stationName}
                      type="button"
                      onClick={() => {
                        if (st.assets[0]) navigateToAsset(st.assets[0].id);
                        else setActiveTab('assets');
                      }}
                      className="ops-panel p-4 text-left hover:border-app-accent/70 transition-colors space-y-2.5"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <p className="text-sm font-bold text-app-text truncate">{st.stationName}</p>
                          {st.zone && <p className="text-[11px] text-app-soft truncate">{st.zone}</p>}
                        </div>
                        <StatusLabel status={st.overallStatus} />
                      </div>
                      {st.assetCount > 0 && (
                        <div className="w-full h-1.5 rounded-full bg-app-surface-2 overflow-hidden">
                          <div
                            className={`h-full rounded-full ${
                              st.overallStatus === 'Offline'
                                ? 'bg-rose-500'
                                : st.overallStatus === 'Degraded'
                                  ? 'bg-amber-500'
                                  : 'bg-emerald-500'
                            }`}
                            style={{width: `${Math.max(10, okPct)}%`}}
                          />
                        </div>
                      )}
                      <p className="text-xs font-mono-tabular text-app-soft">
                        {st.assetCount} asset{st.assetCount === 1 ? '' : 's'} · {st.openIncidentCount} open issue{st.openIncidentCount === 1 ? '' : 's'}
                      </p>
                    </button>
                  );
                })}
              </div>
            )}
          </section>

          {/* Swiss 2-Column Open Editorial Bands (No Boxes) */}
          <section className="grid grid-cols-1 md:grid-cols-[220px_1fr] gap-4 py-6 border-t border-app-border">
            <div className="space-y-1">
              <p className="font-kicker text-app-accent-text">Queue</p>
              <h2 className="text-base font-bold text-app-text">Active Issues</h2>
              <button
                type="button"
                onClick={() => setActiveTab('incidents')}
                className="text-xs font-semibold text-app-info hover:underline inline-flex items-center gap-0.5 pt-1"
              >
                <span>Open Queue</span>
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
            </div>
            <div>{issueRows}</div>
          </section>

          <section className="grid grid-cols-1 md:grid-cols-[220px_1fr] gap-4 py-6 border-t border-app-border">
            <div className="space-y-1">
              <p className="font-kicker text-app-info">Dispatch</p>
              <h2 className="text-base font-bold text-app-text">Work Orders</h2>
              <button
                type="button"
                onClick={() => setActiveTab('workOrders')}
                className="text-xs font-semibold text-app-info hover:underline inline-flex items-center gap-0.5 pt-1"
              >
                <span>All Work Orders</span>
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
            </div>
            <div>{workOrderRows}</div>
          </section>

          <section className="grid grid-cols-1 md:grid-cols-[220px_1fr] gap-4 py-6 border-t border-app-border">
            <div className="space-y-1">
              <p className="font-kicker text-app-soft">Preventive</p>
              <h2 className="text-base font-bold text-app-text">Maintenance</h2>
              <button
                type="button"
                onClick={() => navigateToMoreSubView('maintenance')}
                className="text-xs font-semibold text-app-info hover:underline inline-flex items-center gap-0.5 pt-1"
              >
                <span>Manage Schedules</span>
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
            </div>
            <div>{maintenanceRows}</div>
          </section>
        </div>
      )}

      {/* ============================================================ */}
      {/* DIRECTION 4: ORIGINAL PANELS (Comparison Baseline)           */}
      {/* ============================================================ */}
      {designLayout === 'tiles' && (
        <>
          <section aria-label="Operational counts" className="ops-panel overflow-hidden">
            <div className="grid grid-cols-2 lg:grid-cols-4 divide-y lg:divide-y-0 lg:divide-x divide-app-border">
              <button
                type="button"
                onClick={() => setActiveTab('assets')}
                className="group text-left p-4 sm:p-5 hover:bg-app-surface-2/40 transition-colors border-r lg:border-r-0 border-app-border"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-kicker text-app-soft truncate">Registered Assets</span>
                  <span className="flex items-center gap-1 text-app-info">
                    <HardDrive className="w-3.5 h-3.5 shrink-0" />
                    <ArrowUpRight className="w-3 h-3 opacity-0 group-hover:opacity-100 transition-opacity shrink-0" />
                  </span>
                </div>
                <p className="font-display text-2xl sm:text-3xl font-bold tabular-nums tracking-tight mt-2 text-app-text">
                  {metrics.totalAssets}
                </p>
                <p className="text-[11px] sm:text-xs text-app-soft mt-1 font-mono-tabular truncate">
                  {metrics.operationalAssets} ok · {metrics.degradedAssets + metrics.offlineAssets} attention
                </p>
              </button>

              <button
                type="button"
                onClick={() => setActiveTab('incidents')}
                className="group text-left p-4 sm:p-5 hover:bg-app-surface-2/40 transition-colors"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-kicker text-app-soft truncate">Open Issues</span>
                  <span className="flex items-center gap-1 text-app-accent-text">
                    <AlertOctagon className="w-3.5 h-3.5 shrink-0" />
                    <ArrowUpRight className="w-3 h-3 opacity-0 group-hover:opacity-100 transition-opacity shrink-0" />
                  </span>
                </div>
                <p className="font-display text-2xl sm:text-3xl font-bold tabular-nums tracking-tight mt-2 text-app-text">
                  {metrics.openIncidents}
                </p>
                <p className="text-[11px] sm:text-xs text-app-soft mt-1 font-mono-tabular truncate">
                  {metrics.criticalIncidents} critical priority
                </p>
              </button>

              <button
                type="button"
                onClick={() => setActiveTab('workOrders')}
                className="group text-left p-4 sm:p-5 hover:bg-app-surface-2/40 transition-colors border-r lg:border-r-0 border-app-border"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-kicker text-app-soft truncate">Active Work Orders</span>
                  <span className="flex items-center gap-1 text-app-info">
                    <Wrench className="w-3.5 h-3.5 shrink-0" />
                    <ArrowUpRight className="w-3 h-3 opacity-0 group-hover:opacity-100 transition-opacity shrink-0" />
                  </span>
                </div>
                <p className="font-display text-2xl sm:text-3xl font-bold tabular-nums tracking-tight mt-2 text-app-text">
                  {metrics.activeWorkOrders}
                </p>
                <p className="text-[11px] sm:text-xs text-app-soft mt-1 font-mono-tabular truncate">
                  {metrics.completedWorkOrders} completed
                </p>
              </button>

              <button
                type="button"
                onClick={() => navigateToMoreSubView('maintenance')}
                className="group text-left p-4 sm:p-5 hover:bg-app-surface-2/40 transition-colors"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-kicker text-app-soft truncate">Maintenance Due</span>
                  <span className="flex items-center gap-1 text-app-accent-text">
                    <CalendarClock className="w-3.5 h-3.5 shrink-0" />
                    <ArrowUpRight className="w-3 h-3 opacity-0 group-hover:opacity-100 transition-opacity shrink-0" />
                  </span>
                </div>
                <p className="font-display text-2xl sm:text-3xl font-bold tabular-nums tracking-tight mt-2 text-app-text">
                  {metrics.overdueMaintenance + metrics.upcomingMaintenance}
                </p>
                <p className="text-[11px] sm:text-xs text-app-soft mt-1 font-mono-tabular truncate">
                  {metrics.overdueMaintenance} overdue · {metrics.upcomingMaintenance} upcoming
                </p>
              </button>
            </div>
            {metrics.totalAssets > 0 && (
              <div className="px-4 sm:px-5 py-3 border-t border-app-border bg-app-surface-2/35">
                {readinessBar}
              </div>
            )}
          </section>

          {discoveryBanner}

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 sm:gap-5">
            <section className="ops-panel overflow-hidden flex flex-col">
              <div className="px-4 sm:px-5 py-3 border-b border-app-border bg-app-surface-2/35 flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <AlertOctagon className="w-4 h-4 text-app-accent-text shrink-0" />
                  <h2 className="text-sm sm:text-[15px] font-bold text-app-text truncate">
                    Active Issues & Investigations
                  </h2>
                </div>
                <button
                  type="button"
                  onClick={() => setActiveTab('incidents')}
                  className="text-xs font-semibold text-app-accent-text hover:underline inline-flex items-center gap-0.5 min-h-[32px] px-1.5 shrink-0"
                >
                  <span>View All</span>
                  <ChevronRight className="w-3.5 h-3.5" />
                </button>
              </div>
              <div className="px-3 sm:px-4">{issueRows}</div>
            </section>

            <section className="ops-panel overflow-hidden flex flex-col">
              <div className="px-4 sm:px-5 py-3 border-b border-app-border bg-app-surface-2/35 flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <ClipboardList className="w-4 h-4 text-app-info shrink-0" />
                  <h2 className="text-sm sm:text-[15px] font-bold text-app-text truncate">
                    Recent Work Orders
                  </h2>
                </div>
                <button
                  type="button"
                  onClick={() => setActiveTab('workOrders')}
                  className="text-xs font-semibold text-app-accent-text hover:underline inline-flex items-center gap-0.5 min-h-[32px] px-1.5 shrink-0"
                >
                  <span>View All</span>
                  <ChevronRight className="w-3.5 h-3.5" />
                </button>
              </div>
              <div className="px-3 sm:px-4">{workOrderRows}</div>
            </section>

            <section className="ops-panel overflow-hidden flex flex-col">
              <div className="px-4 sm:px-5 py-3 border-b border-app-border bg-app-surface-2/35 flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <HardDrive className="w-4 h-4 text-app-info shrink-0" />
                  <h2 className="text-sm sm:text-[15px] font-bold text-app-text truncate">
                    Systems & Stations
                  </h2>
                </div>
                <button
                  type="button"
                  onClick={() => setActiveTab('assets')}
                  className="text-xs font-semibold text-app-accent-text hover:underline inline-flex items-center gap-0.5 min-h-[32px] px-1.5 shrink-0"
                >
                  <span>Inventory</span>
                  <ChevronRight className="w-3.5 h-3.5" />
                </button>
              </div>
              <div className="px-3 sm:px-4">{stationRows}</div>
            </section>

            <section className="ops-panel overflow-hidden flex flex-col">
              <div className="px-4 sm:px-5 py-3 border-b border-app-border bg-app-surface-2/35 flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <CalendarClock className="w-4 h-4 text-app-accent-text shrink-0" />
                  <h2 className="text-sm sm:text-[15px] font-bold text-app-text truncate">
                    Maintenance Schedule
                  </h2>
                </div>
                <button
                  type="button"
                  onClick={() => navigateToMoreSubView('maintenance')}
                  className="text-xs font-semibold text-app-accent-text hover:underline inline-flex items-center gap-0.5 min-h-[32px] px-1.5 shrink-0"
                >
                  <span>Manage</span>
                  <ChevronRight className="w-3.5 h-3.5" />
                </button>
              </div>
              <div className="px-3 sm:px-4">{maintenanceRows}</div>
            </section>
          </div>
        </>
      )}
    </div>
  );
};
