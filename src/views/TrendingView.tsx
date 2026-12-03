import React, {useMemo, useState} from 'react';
import {ArrowLeft, BarChart3, Bot, ChevronRight, FileText, Repeat, ShieldAlert} from 'lucide-react';
import {useOps} from '../context/OpsContext';
import {
  calculateAverageResolutionHours,
  calculateMonthlyIncidentTrend,
  calculateRepeatIssueAssets,
  calculateSeverityDistribution,
  calculateTotalLaborMinutes,
} from '../utils/analytics';
import {generateMonthlySummaryPdf} from '../utils/pdfGenerator';

export const TrendingView: React.FC<{onBack?: () => void}> = ({onBack}) => {
  const {db, activeClientId, navigateToAsset, openPdfPreview, launchAiAssistant, designLayout} = useOps();
  const [monthsRange, setMonthsRange] = useState<number>(6);

  const clientAssets = useMemo(
    () => db.assets.filter((a) => !a.archived && (!activeClientId || a.clientId === activeClientId)),
    [db.assets, activeClientId]
  );
  const clientIncidents = useMemo(
    () => db.incidents.filter((i) => !i.archived && (!activeClientId || i.clientId === activeClientId)),
    [db.incidents, activeClientId]
  );
  const clientWorkOrders = useMemo(
    () => db.workOrders.filter((w) => !w.archived && (!activeClientId || w.clientId === activeClientId)),
    [db.workOrders, activeClientId]
  );

  const monthlyTrend = useMemo(
    () => calculateMonthlyIncidentTrend(clientIncidents, monthsRange),
    [clientIncidents, monthsRange]
  );
  const maxMonthCount = Math.max(1, ...monthlyTrend.map((m) => m.count));

  const severityDist = useMemo(
    () => calculateSeverityDistribution(clientIncidents),
    [clientIncidents]
  );
  const repeatAssets = useMemo(
    () => calculateRepeatIssueAssets(clientIncidents, clientAssets),
    [clientIncidents, clientAssets]
  );
  const avgResolutionHours = useMemo(
    () => calculateAverageResolutionHours(clientIncidents),
    [clientIncidents]
  );
  const totalLaborMins = useMemo(
    () => calculateTotalLaborMinutes(clientWorkOrders),
    [clientWorkOrders]
  );
  const completedWOs = clientWorkOrders.filter((w) => w.status === 'Completed').length;

  const handleExportMonthlyPdf = () => {
    const client = db.clients.find((c) => c.id === activeClientId);
    const blob = generateMonthlySummaryPdf(
      client,
      clientAssets,
      clientIncidents,
      clientWorkOrders,
      db.settings
    );
    openPdfPreview(
      blob,
      `sakinah-tech-trending-${new Date().toISOString().slice(0, 10)}.pdf`,
      'Operations & Trending Summary Report'
    );
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="flex items-center gap-3">
          {onBack && (
            <button
              type="button"
              onClick={onBack}
              aria-label="Back to More menu"
              className="lg:hidden min-h-[40px] min-w-[40px] flex items-center justify-center rounded-lg border border-app-border bg-app-surface hover:bg-app-surface-2 transition-colors"
            >
              <ArrowLeft className="w-4 h-4" />
            </button>
          )}
          <div>
            <p className="font-kicker text-app-accent-text mb-1">Reliability Telemetry</p>
            <h1 className="text-xl sm:text-2xl font-bold tracking-tight">Issue Tracking & Trending</h1>
            <p className="text-xs text-app-soft mt-0.5">
              Calculated strictly from verified incident, work order, and asset timestamps
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() =>
              launchAiAssistant(
                `Analyze recurring operational trends across our ${clientIncidents.length} logged issues, ${clientWorkOrders.length} work orders, and ${repeatAssets.length} repeat-issue assets, and highlight priority discovery checks.`,
                'trend_analysis'
              )
            }
            className="min-h-[38px] px-3.5 rounded-lg border border-app-info/40 bg-app-info/10 text-app-info text-xs font-semibold inline-flex items-center gap-1.5 hover:bg-app-info/15 transition-colors"
          >
            <Bot className="w-4 h-4" />
            <span>AI Trend Insights</span>
          </button>
          <select
            aria-label="Select month range"
            value={monthsRange}
            onChange={(e) => setMonthsRange(Number(e.target.value))}
            className="min-h-[38px] px-3 rounded-lg border border-app-border bg-app-surface text-xs font-semibold"
          >
            <option value={3}>Last 3 Months</option>
            <option value={6}>Last 6 Months</option>
            <option value={12}>Last 12 Months</option>
          </select>
          <button
            type="button"
            onClick={handleExportMonthlyPdf}
            className="min-h-[38px] px-4 rounded-lg bg-app-accent hover:bg-app-accent-hover text-app-accent-fg text-xs font-semibold inline-flex items-center gap-1.5 transition-colors"
          >
            <FileText className="w-4 h-4" />
            <span>Monthly PDF</span>
          </button>
        </div>
      </div>

      {/* Unified KPI Ledger */}
      <div className={designLayout === 'tiles' ? 'ops-panel overflow-hidden' : 'border-y border-app-border'}>
        <div className="grid grid-cols-2 lg:grid-cols-4 divide-y lg:divide-y-0 lg:divide-x divide-app-border">
          <div className={designLayout === 'tiles' ? 'p-4 sm:p-5' : 'py-4 sm:py-5 pr-4'}>
            <p className="font-kicker text-app-soft">Total Issues Logged</p>
            <p className="font-display text-2xl sm:text-3xl font-bold tabular-nums mt-2 tracking-tight">
              {clientIncidents.length}
            </p>
            <p className="text-[11px] text-app-soft mt-1">All recorded incidents</p>
          </div>
          <div className={designLayout === 'tiles' ? 'p-4 sm:p-5 border-l border-app-border lg:border-l-0' : 'py-4 sm:py-5 pl-4 lg:px-6 border-l border-app-border lg:border-l-0'}>
            <p className="font-kicker text-app-soft">WOs Completed</p>
            <p className="font-display text-2xl sm:text-3xl font-bold tabular-nums mt-2 tracking-tight text-emerald-600 dark:text-emerald-400">
              {completedWOs}
            </p>
            <p className="text-[11px] text-app-soft mt-1">Closed service visits</p>
          </div>
          <div className={designLayout === 'tiles' ? 'p-4 sm:p-5' : 'py-4 sm:py-5 pr-4 lg:px-6'}>
            <p className="font-kicker text-app-soft">Avg Resolution</p>
            <p className="font-display text-2xl sm:text-3xl font-bold tabular-nums mt-2 tracking-tight text-app-accent-text">
              {avgResolutionHours !== null ? `${avgResolutionHours}h` : '—'}
            </p>
            <p className="text-[11px] text-app-soft mt-1">
              {avgResolutionHours !== null ? 'Mean time to resolve' : 'Insufficient closed data'}
            </p>
          </div>
          <div className={designLayout === 'tiles' ? 'p-4 sm:p-5 border-l border-app-border lg:border-l-0' : 'py-4 sm:py-5 pl-4 lg:pl-6 border-l border-app-border lg:border-l-0'}>
            <p className="font-kicker text-app-soft">Tracked Labor</p>
            <p className="font-display text-2xl sm:text-3xl font-bold tabular-nums mt-2 tracking-tight text-app-info">
              {totalLaborMins} min
            </p>
            <p className="text-[11px] text-app-soft mt-1">Logged onsite duration</p>
          </div>
        </div>
      </div>

      {/* Charts & Breakdown */}
      <div className={designLayout === 'tiles' ? 'grid grid-cols-1 lg:grid-cols-2 gap-5' : 'grid grid-cols-1 lg:grid-cols-2 gap-8'}>
        <section className={designLayout === 'tiles' ? 'ops-panel overflow-hidden flex flex-col' : 'flex flex-col'}>
          <div className={designLayout === 'tiles' ? 'px-4 sm:px-5 py-3 border-b border-app-border bg-app-surface-2/35 flex items-center justify-between gap-2' : 'ops-rule-header'}>
            <div className="flex items-center gap-2">
              <BarChart3 className="w-4 h-4 text-app-accent-text" />
              <h2 className="text-sm font-bold">Monthly Incident Volume</h2>
            </div>
            <span className="text-[11px] font-mono-tabular text-app-soft">
              {monthsRange}M Window
            </span>
          </div>
          <div className={designLayout === 'tiles' ? 'p-4 sm:p-5 relative' : 'py-4 relative'}>
            <div className="h-44 flex items-end justify-between gap-2 pt-4 relative border-b border-app-border pb-2">
              {monthlyTrend.map((bucket) => {
                const pct = Math.round((bucket.count / maxMonthCount) * 100);
                return (
                  <div key={bucket.monthKey} className="flex-1 flex flex-col items-center gap-1.5 h-full justify-end">
                    <span className="text-[11px] font-mono-tabular font-semibold text-app-text">
                      {bucket.count}
                    </span>
                    <div className="w-full max-w-[34px] bg-app-surface-2/70 rounded-t-md h-28 flex items-end overflow-hidden border border-b-0 border-app-border/60">
                      <div
                        className="w-full bg-gradient-to-t from-app-accent to-app-accent-hover rounded-t-sm transition-all duration-300"
                        style={{height: `${bucket.count === 0 ? 4 : Math.max(12, pct)}%`}}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
            <div className="flex items-center justify-between gap-2 pt-2">
              {monthlyTrend.map((bucket) => (
                <span key={`${bucket.monthKey}-lbl`} className="flex-1 text-center text-[11px] font-mono-tabular text-app-soft whitespace-nowrap truncate">
                  {bucket.label}
                </span>
              ))}
            </div>
          </div>
        </section>

        <section className={designLayout === 'tiles' ? 'ops-panel overflow-hidden flex flex-col' : 'flex flex-col'}>
          <div className={designLayout === 'tiles' ? 'px-4 sm:px-5 py-3 border-b border-app-border bg-app-surface-2/35 flex items-center justify-between gap-2' : 'ops-rule-header'}>
            <div className="flex items-center gap-2">
              <ShieldAlert className="w-4 h-4 text-app-info" />
              <h2 className="text-sm font-bold">Severity Distribution</h2>
            </div>
            <span className="text-[11px] font-mono-tabular text-app-soft">
              {clientIncidents.length} total
            </span>
          </div>
          <div className={designLayout === 'tiles' ? 'p-4 sm:p-5 space-y-4' : 'py-4 space-y-4'}>
            {(['Critical', 'High', 'Medium', 'Low'] as const).map((sev) => {
              const count = severityDist[sev];
              const pct =
                clientIncidents.length > 0
                  ? Math.round((count / clientIncidents.length) * 100)
                  : 0;
              const barColor =
                sev === 'Critical'
                  ? 'bg-rose-500'
                  : sev === 'High'
                    ? 'bg-app-accent'
                    : sev === 'Medium'
                      ? 'bg-app-info'
                      : 'bg-emerald-500';
              return (
                <div key={sev} className="space-y-1.5">
                  <div className="flex justify-between text-xs font-semibold">
                    <span>{sev}</span>
                    <span className="font-mono-tabular text-app-soft">
                      <span className="text-app-text">{count}</span> ({pct}%)
                    </span>
                  </div>
                  <div className="h-2 rounded-full bg-app-surface-2 overflow-hidden">
                    <div className={`h-full ${barColor} rounded-full transition-all duration-300`} style={{width: `${pct}%`}} />
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      </div>

      {/* Repeat Issue Equipment */}
      <section className={designLayout === 'tiles' ? 'ops-panel overflow-hidden' : designLayout === 'swiss' ? 'border-t border-app-border pt-6 grid grid-cols-1 lg:grid-cols-[220px_1fr] gap-4 lg:gap-8' : 'border-t border-app-border pt-5'}>
        {designLayout === 'swiss' ? (
          <div>
            <p className="font-kicker text-app-accent-text">Recurring Hardware</p>
            <h2 className="font-display text-base font-bold mt-1">Assets with Repeat Issues</h2>
            <p className="text-xs font-mono-tabular text-app-soft mt-1">{repeatAssets.length} flagged</p>
          </div>
        ) : (
          <div className={designLayout === 'tiles' ? 'px-4 sm:px-5 py-3 border-b border-app-border bg-app-surface-2/35 flex items-center justify-between gap-2' : 'ops-rule-header'}>
            <div className="flex items-center gap-2">
              <Repeat className="w-4 h-4 text-app-accent-text" />
              <h2 className="text-sm font-bold">Assets with Repeat Issues</h2>
            </div>
            <span className="text-[11px] font-mono-tabular text-app-soft">
              {repeatAssets.length} flagged
            </span>
          </div>
        )}
        <div>
          {repeatAssets.length === 0 ? (
            <p className={designLayout === 'tiles' ? 'p-5 text-sm text-app-soft' : 'py-4 text-sm text-app-soft'}>
              Link incidents to registered assets to track failure frequency and repeat equipment trouble spots.
            </p>
          ) : (
            <div className="divide-y divide-app-border">
              {repeatAssets.map((item) => (
                <button
                  key={item.assetId}
                  type="button"
                  onClick={() => navigateToAsset(item.assetId)}
                  className={designLayout === 'tiles' ? 'group w-full min-h-[54px] px-4 sm:px-5 py-3 flex items-center justify-between gap-3 text-left hover:bg-app-surface-2/40 transition-colors' : 'group ops-canvas-row w-full min-h-[54px] px-1 py-3 flex items-center justify-between gap-3 text-left'}
                >
                  <div className="min-w-0">
                    <p className="text-sm font-semibold truncate group-hover:text-app-accent-text transition-colors">
                      {item.assetName}
                    </p>
                    <p className="text-xs text-app-soft font-mono-tabular mt-0.5">
                      {item.readableId}
                    </p>
                  </div>
                  <div className="flex items-center gap-3 shrink-0">
                    <div className="text-right font-mono-tabular">
                      <p className="text-sm font-bold">{item.incidentCount} issues</p>
                      <p className="text-xs text-app-accent-text">{item.openCount} open</p>
                    </div>
                    <ChevronRight className="w-4 h-4 text-app-soft group-hover:text-app-text transition-colors" />
                  </div>
                </button>
              ))}
            </div>
          )}
        </div>
      </section>
    </div>
  );
};
