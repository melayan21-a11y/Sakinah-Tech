import React from 'react';
import {
  AlertOctagon,
  ArrowRight,
  BookOpen,
  Bot,
  CalendarClock,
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
  } = useOps();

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

  const stations = calculateStationHealth(clientAssets, clientIncidents);
  const openIncidentsList = clientIncidents.filter(isIncidentOpen);

  return (
    <div className="space-y-6">
      {/* Workspace Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div>
          <p className="text-xs font-medium text-[#64787B] dark:text-[#9EB0B3]">
            {activeClient
              ? `${activeClient.readableId} · ${[activeClient.city, activeClient.state].filter(Boolean).join(', ')}`
              : 'All Active Clients'}
          </p>
          <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-[#091819] dark:text-[#ECEAE2] mt-0.5">
            {activeClient ? activeClient.businessName : 'Operations Overview'}
          </h1>
        </div>

        {/* Quick Actions */}
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={onQuickAddAsset}
            className="min-h-[44px] px-3.5 py-2 rounded-xl bg-[#D8A842] text-[#091819] text-xs sm:text-sm font-semibold inline-flex items-center gap-1.5 hover:bg-[#e3b859] active:scale-[0.98] transition-all whitespace-nowrap"
          >
            <Plus className="w-4 h-4 shrink-0" />
            <span>Register Asset</span>
          </button>
          <button
            type="button"
            onClick={onQuickAddIncident}
            className="min-h-[44px] px-3.5 py-2 rounded-xl border border-[#DFDDD4] dark:border-[#213F45] bg-white dark:bg-[#102326] text-xs sm:text-sm font-semibold text-[#091819] dark:text-[#ECEAE2] inline-flex items-center gap-1.5 hover:border-[#D8A842] transition-colors whitespace-nowrap"
          >
            <AlertOctagon className="w-4 h-4 text-[#D8A842] shrink-0" />
            <span>Log Issue</span>
          </button>
          <button
            type="button"
            onClick={onQuickAddWorkOrder}
            className="min-h-[44px] px-3.5 py-2 rounded-xl border border-[#DFDDD4] dark:border-[#213F45] bg-white dark:bg-[#102326] text-xs sm:text-sm font-semibold text-[#091819] dark:text-[#ECEAE2] inline-flex items-center gap-1.5 hover:border-[#36A9E1] transition-colors whitespace-nowrap"
          >
            <ClipboardList className="w-4 h-4 text-[#36A9E1] shrink-0" />
            <span>Work Order</span>
          </button>
          <button
            type="button"
            onClick={() => navigateToMoreSubView('ai')}
            className="min-h-[44px] px-3.5 py-2 rounded-xl border border-[#36A9E1]/50 bg-[#36A9E1]/10 text-xs sm:text-sm font-semibold text-[#091819] dark:text-[#ECEAE2] inline-flex items-center gap-1.5 hover:border-[#36A9E1] transition-colors whitespace-nowrap"
          >
            <Bot className="w-4 h-4 text-[#36A9E1] shrink-0" />
            <span>AI Troubleshoot</span>
          </button>
          <button
            type="button"
            onClick={() => navigateToMoreSubView('journal')}
            className="min-h-[44px] px-3.5 py-2 rounded-xl border border-[#DFDDD4] dark:border-[#213F45] bg-white dark:bg-[#102326] text-xs sm:text-sm font-semibold text-[#091819] dark:text-[#ECEAE2] inline-flex items-center gap-1.5 hover:border-[#D8A842] transition-colors whitespace-nowrap"
          >
            <BookOpen className="w-4 h-4 text-[#9EB0B3] shrink-0" />
            <span>Visit Note</span>
          </button>
        </div>
      </div>

      {/* Real Database Operational KPI Grid */}
      <section aria-label="Operational counts" className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <button
          type="button"
          onClick={() => setActiveTab('assets')}
          className="text-left rounded-2xl border border-[#DFDDD4] dark:border-[#213F45] bg-white dark:bg-[#102326] p-4 hover:border-[#D8A842] transition-colors"
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-[#64787B] dark:text-[#9EB0B3]">
              Registered Assets
            </span>
            <HardDrive className="w-4 h-4 text-[#36A9E1]" />
          </div>
          <p className="text-2xl sm:text-3xl font-bold tabular-nums mt-2 text-[#091819] dark:text-[#ECEAE2]">
            {metrics.totalAssets}
          </p>
          <p className="text-xs text-[#64787B] dark:text-[#9EB0B3] mt-1 tabular-nums">
            {metrics.operationalAssets} operational · {metrics.degradedAssets + metrics.offlineAssets} attention
          </p>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('incidents')}
          className="text-left rounded-2xl border border-[#DFDDD4] dark:border-[#213F45] bg-white dark:bg-[#102326] p-4 hover:border-[#D8A842] transition-colors"
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-[#64787B] dark:text-[#9EB0B3]">
              Open Issues
            </span>
            <AlertOctagon className="w-4 h-4 text-[#D8A842]" />
          </div>
          <p className="text-2xl sm:text-3xl font-bold tabular-nums mt-2 text-[#091819] dark:text-[#ECEAE2]">
            {metrics.openIncidents}
          </p>
          <p className="text-xs text-[#64787B] dark:text-[#9EB0B3] mt-1 tabular-nums">
            {metrics.criticalIncidents} critical priority
          </p>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('workOrders')}
          className="text-left rounded-2xl border border-[#DFDDD4] dark:border-[#213F45] bg-white dark:bg-[#102326] p-4 hover:border-[#D8A842] transition-colors"
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-[#64787B] dark:text-[#9EB0B3]">
              Active Work Orders
            </span>
            <Wrench className="w-4 h-4 text-[#36A9E1]" />
          </div>
          <p className="text-2xl sm:text-3xl font-bold tabular-nums mt-2 text-[#091819] dark:text-[#ECEAE2]">
            {metrics.activeWorkOrders}
          </p>
          <p className="text-xs text-[#64787B] dark:text-[#9EB0B3] mt-1 tabular-nums">
            {metrics.completedWorkOrders} completed
          </p>
        </button>

        <button
          type="button"
          onClick={() => navigateToMoreSubView('maintenance')}
          className="text-left rounded-2xl border border-[#DFDDD4] dark:border-[#213F45] bg-white dark:bg-[#102326] p-4 hover:border-[#D8A842] transition-colors"
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-[#64787B] dark:text-[#9EB0B3]">
              Maintenance Due
            </span>
            <CalendarClock className="w-4 h-4 text-[#D8A842]" />
          </div>
          <p className="text-2xl sm:text-3xl font-bold tabular-nums mt-2 text-[#091819] dark:text-[#ECEAE2]">
            {metrics.overdueMaintenance + metrics.upcomingMaintenance}
          </p>
          <p className="text-xs text-[#64787B] dark:text-[#9EB0B3] mt-1 tabular-nums">
            {metrics.overdueMaintenance} overdue · {metrics.upcomingMaintenance} upcoming
          </p>
        </button>
      </section>

      {/* Discovery Guidance Banner if no assets registered yet */}
      {clientAssets.length === 0 && (
        <section className="rounded-2xl border border-[#D8A842]/45 bg-[#D8A842]/10 dark:bg-[#102326] p-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="space-y-1">
              <h2 className="text-base font-bold text-[#091819] dark:text-[#ECEAE2]">
                Contract Discovery: Build Physical Inventory
              </h2>
              <p className="text-sm text-[#526568] dark:text-[#9EB0B3] max-w-2xl">
                No verified hardware is registered yet for{' '}
                <span className="font-semibold text-[#091819] dark:text-[#ECEAE2]">
                  {activeClient?.businessName || 'this workspace'}
                </span>
                . Use quick discovery templates (Sim Gaming PCs, Wheels/Pedals, VR Rigs, 4D Cinema, Laser Tag) during your site walkthrough.
              </p>
            </div>
            <button
              type="button"
              onClick={onQuickAddAsset}
              className="min-h-[44px] px-4 py-2 rounded-xl bg-[#D8A842] text-[#091819] text-sm font-semibold inline-flex items-center gap-2 shrink-0 self-start sm:self-auto"
            >
              <span>Start Inventory Audit</span>
              <ArrowRight className="w-4 h-4" />
            </button>
          </div>
        </section>
      )}

      {/* Main Two-Column Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Open Issues / Troubleshooting */}
        <section className="rounded-2xl border border-[#DFDDD4] dark:border-[#213F45] bg-white dark:bg-[#102326] p-5">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-base font-bold text-[#091819] dark:text-[#ECEAE2]">
              Active Issues & Investigations
            </h2>
            <button
              type="button"
              onClick={() => setActiveTab('incidents')}
              className="text-xs font-semibold text-[#B8861E] dark:text-[#D8A842] hover:underline min-h-[36px] px-2"
            >
              View All
            </button>
          </div>

          {openIncidentsList.length === 0 ? (
            <div className="py-8 text-center">
              <p className="text-sm text-[#64787B] dark:text-[#9EB0B3]">
                No open issues recorded.
              </p>
              <button
                type="button"
                onClick={onQuickAddIncident}
                className="mt-3 min-h-[44px] px-4 rounded-xl border border-[#DFDDD4] dark:border-[#213F45] text-xs font-semibold text-[#091819] dark:text-[#ECEAE2]"
              >
                Log First Issue
              </button>
            </div>
          ) : (
            <div className="divide-y divide-[#DFDDD4] dark:divide-[#213F45]">
              {openIncidentsList.slice(0, 5).map((inc) => {
                const asset = db.assets.find((a) => a.id === inc.assetId);
                return (
                  <button
                    key={inc.id}
                    type="button"
                    onClick={() => navigateToIncident(inc.id)}
                    className="w-full min-h-[56px] py-3 text-left flex items-start justify-between gap-3 hover:bg-black/[0.02] dark:hover:bg-white/[0.02] transition-colors"
                  >
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-[#091819] dark:text-[#ECEAE2] truncate">
                        {inc.title}
                      </p>
                      <p className="text-xs text-[#64787B] dark:text-[#9EB0B3] mt-1 font-mono-tabular">
                        {inc.readableId} · {asset ? asset.name : 'Asset unassigned'} ·{' '}
                        {formatDateTime(inc.reportedAt, db.settings.timeZone, db.settings.dateFormat)}
                      </p>
                    </div>
                    <div className="shrink-0 flex flex-col items-end gap-1">
                      <StatusLabel status={inc.severity} />
                      <span className="text-[11px] text-[#64787B] dark:text-[#9EB0B3]">
                        {inc.status}
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </section>

        {/* Recent Work Orders */}
        <section className="rounded-2xl border border-[#DFDDD4] dark:border-[#213F45] bg-white dark:bg-[#102326] p-5">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-base font-bold text-[#091819] dark:text-[#ECEAE2]">
              Recent Work Orders
            </h2>
            <button
              type="button"
              onClick={() => setActiveTab('workOrders')}
              className="text-xs font-semibold text-[#B8861E] dark:text-[#D8A842] hover:underline min-h-[36px] px-2"
            >
              View All
            </button>
          </div>

          {clientWorkOrders.length === 0 ? (
            <div className="py-8 text-center">
              <p className="text-sm text-[#64787B] dark:text-[#9EB0B3]">
                No work orders created yet.
              </p>
              <button
                type="button"
                onClick={onQuickAddWorkOrder}
                className="mt-3 min-h-[44px] px-4 rounded-xl border border-[#DFDDD4] dark:border-[#213F45] text-xs font-semibold text-[#091819] dark:text-[#ECEAE2]"
              >
                Create Work Order
              </button>
            </div>
          ) : (
            <div className="divide-y divide-[#DFDDD4] dark:divide-[#213F45]">
              {clientWorkOrders.slice(0, 5).map((wo) => {
                const asset = db.assets.find((a) => a.id === wo.assetId);
                return (
                  <button
                    key={wo.id}
                    type="button"
                    onClick={() => navigateToWorkOrder(wo.id)}
                    className="w-full min-h-[56px] py-3 text-left flex items-start justify-between gap-3 hover:bg-black/[0.02] dark:hover:bg-white/[0.02] transition-colors"
                  >
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-[#091819] dark:text-[#ECEAE2] truncate">
                        {wo.title}
                      </p>
                      <p className="text-xs text-[#64787B] dark:text-[#9EB0B3] mt-1 font-mono-tabular">
                        {wo.readableId} · {wo.serviceType} · {asset ? asset.name : 'General'}
                      </p>
                    </div>
                    <div className="shrink-0">
                      <StatusLabel status={wo.status} />
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </section>

        {/* Stations / Systems Health Roll-up */}
        <section className="rounded-2xl border border-[#DFDDD4] dark:border-[#213F45] bg-white dark:bg-[#102326] p-5">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-base font-bold text-[#091819] dark:text-[#ECEAE2]">
              Systems & Stations
            </h2>
            <button
              type="button"
              onClick={() => setActiveTab('assets')}
              className="text-xs font-semibold text-[#B8861E] dark:text-[#D8A842] hover:underline min-h-[36px] px-2"
            >
              Inventory
            </button>
          </div>

          {stations.length === 0 ? (
            <p className="py-6 text-sm text-[#64787B] dark:text-[#9EB0B3]">
              Assign a Station name (e.g., "Sim Station 01") when adding assets to view grouped system readiness here.
            </p>
          ) : (
            <div className="divide-y divide-[#DFDDD4] dark:divide-[#213F45]">
              {stations.map((st) => (
                <button
                  key={st.stationName}
                  type="button"
                  onClick={() => {
                    if (st.assets[0]) navigateToAsset(st.assets[0].id);
                  }}
                  className="w-full min-h-[52px] py-2.5 flex items-center justify-between text-left"
                >
                  <div>
                    <p className="text-sm font-semibold text-[#091819] dark:text-[#ECEAE2]">
                      {st.stationName}
                    </p>
                    <p className="text-xs text-[#64787B] dark:text-[#9EB0B3] tabular-nums">
                      {st.assetCount} linked assets · {st.openIncidentCount} open issues
                    </p>
                  </div>
                  <StatusLabel status={st.overallStatus} />
                </button>
              ))}
            </div>
          )}
        </section>

        {/* Upcoming / Overdue Maintenance */}
        <section className="rounded-2xl border border-[#DFDDD4] dark:border-[#213F45] bg-white dark:bg-[#102326] p-5">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-base font-bold text-[#091819] dark:text-[#ECEAE2]">
              Maintenance Schedule
            </h2>
            <button
              type="button"
              onClick={() => navigateToMoreSubView('maintenance')}
              className="text-xs font-semibold text-[#B8861E] dark:text-[#D8A842] hover:underline min-h-[36px] px-2"
            >
              Manage
            </button>
          </div>

          {clientMaintenance.length === 0 ? (
            <p className="py-6 text-sm text-[#64787B] dark:text-[#9EB0B3]">
              No recurring maintenance schedules set up yet. Add schedules once equipment inventory is verified.
            </p>
          ) : (
            <div className="divide-y divide-[#DFDDD4] dark:divide-[#213F45]">
              {clientMaintenance.slice(0, 5).map((m) => {
                const asset = db.assets.find((a) => a.id === m.assetId);
                const state = evaluateMaintenanceStatus(m);
                return (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => navigateToMoreSubView('maintenance')}
                    className="w-full min-h-[52px] py-2.5 flex items-center justify-between text-left"
                  >
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-[#091819] dark:text-[#ECEAE2] truncate">
                        {m.maintenanceType}
                      </p>
                      <p className="text-xs text-[#64787B] dark:text-[#9EB0B3] font-mono-tabular">
                        {asset?.name || 'General'} · Due {formatDateOnly(m.nextDueDate, db.settings.timeZone, db.settings.dateFormat)}
                      </p>
                    </div>
                    <StatusLabel status={state} />
                  </button>
                );
              })}
            </div>
          )}
        </section>
      </div>
    </div>
  );
};
