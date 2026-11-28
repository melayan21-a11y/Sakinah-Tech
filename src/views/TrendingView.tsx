import React, {useMemo, useState} from 'react';
import {ArrowLeft, BarChart3, Bot, FileText, Repeat, ShieldAlert} from 'lucide-react';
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
  const {db, activeClientId, navigateToAsset, openPdfPreview, launchAiAssistant} = useOps();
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
      `sakinah-ops-trending-${new Date().toISOString().slice(0, 10)}.pdf`,
      'Operations & Trending Summary Report'
    );
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          {onBack && (
            <button
              type="button"
              onClick={onBack}
              aria-label="Back to More menu"
              className="lg:hidden min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl border border-[#DFDDD4] dark:border-[#213F45] bg-white dark:bg-[#102326]"
            >
              <ArrowLeft className="w-5 h-5" />
            </button>
          )}
          <div>
            <h1 className="text-xl sm:text-2xl font-bold">Issue Tracking & Trending</h1>
            <p className="text-xs text-[#64787B] dark:text-[#9EB0B3]">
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
            className="min-h-[44px] px-3.5 rounded-xl border border-[#36A9E1] text-[#36A9E1] text-xs font-semibold inline-flex items-center gap-1.5"
          >
            <Bot className="w-4 h-4" />
            <span>AI Trend Insights</span>
          </button>
          <select
            aria-label="Select month range"
            value={monthsRange}
            onChange={(e) => setMonthsRange(Number(e.target.value))}
            className="min-h-[44px] px-3 rounded-xl border border-[#DFDDD4] dark:border-[#213F45] bg-white dark:bg-[#102326] text-xs font-semibold"
          >
            <option value={3}>Last 3 Months</option>
            <option value={6}>Last 6 Months</option>
            <option value={12}>Last 12 Months</option>
          </select>
          <button
            type="button"
            onClick={handleExportMonthlyPdf}
            className="min-h-[44px] px-4 rounded-xl bg-[#D8A842] text-[#091819] text-xs sm:text-sm font-semibold inline-flex items-center gap-1.5"
          >
            <FileText className="w-4 h-4" />
            <span>Monthly PDF</span>
          </button>
        </div>
      </div>

      {/* Real KPI Row */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="rounded-2xl border border-[#DFDDD4] dark:border-[#213F45] bg-white dark:bg-[#102326] p-4">
          <p className="text-xs text-[#64787B] dark:text-[#9EB0B3]">Total Issues Logged</p>
          <p className="text-2xl font-bold tabular-nums mt-1">{clientIncidents.length}</p>
        </div>
        <div className="rounded-2xl border border-[#DFDDD4] dark:border-[#213F45] bg-white dark:bg-[#102326] p-4">
          <p className="text-xs text-[#64787B] dark:text-[#9EB0B3]">Work Orders Completed</p>
          <p className="text-2xl font-bold tabular-nums mt-1">{completedWOs}</p>
        </div>
        <div className="rounded-2xl border border-[#DFDDD4] dark:border-[#213F45] bg-white dark:bg-[#102326] p-4">
          <p className="text-xs text-[#64787B] dark:text-[#9EB0B3]">Avg Resolution Time</p>
          <p className="text-2xl font-bold tabular-nums mt-1">
            {avgResolutionHours !== null ? `${avgResolutionHours}h` : 'Insufficient data'}
          </p>
        </div>
        <div className="rounded-2xl border border-[#DFDDD4] dark:border-[#213F45] bg-white dark:bg-[#102326] p-4">
          <p className="text-xs text-[#64787B] dark:text-[#9EB0B3]">Tracked Labor</p>
          <p className="text-2xl font-bold tabular-nums mt-1">{totalLaborMins} min</p>
        </div>
      </div>

      {/* Charts & Breakdown */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <section className="rounded-2xl border border-[#DFDDD4] dark:border-[#213F45] bg-white dark:bg-[#102326] p-5">
          <div className="flex items-center gap-2 mb-4">
            <BarChart3 className="w-4 h-4 text-[#D8A842]" />
            <h2 className="text-base font-bold">Monthly Incident Volume</h2>
          </div>
          <div className="h-44 flex items-end justify-between gap-2 pt-4">
            {monthlyTrend.map((bucket) => {
              const pct = Math.round((bucket.count / maxMonthCount) * 100);
              return (
                <div key={bucket.monthKey} className="flex-1 flex flex-col items-center gap-1.5 h-full justify-end">
                  <span className="text-xs font-mono-tabular font-semibold">{bucket.count}</span>
                  <div className="w-full max-w-[36px] bg-[#F6F5F0] dark:bg-[#091819] rounded-t-lg h-28 flex items-end overflow-hidden">
                    <div
                      className="w-full bg-[#D8A842] rounded-t-lg transition-all"
                      style={{height: `${bucket.count === 0 ? 4 : Math.max(12, pct)}%`}}
                    />
                  </div>
                  <span className="text-[11px] text-[#64787B] dark:text-[#9EB0B3] whitespace-nowrap">
                    {bucket.label}
                  </span>
                </div>
              );
            })}
          </div>
        </section>

        <section className="rounded-2xl border border-[#DFDDD4] dark:border-[#213F45] bg-white dark:bg-[#102326] p-5">
          <div className="flex items-center gap-2 mb-4">
            <ShieldAlert className="w-4 h-4 text-[#36A9E1]" />
            <h2 className="text-base font-bold">Severity Distribution</h2>
          </div>
          <div className="space-y-3">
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
                    ? 'bg-[#D8A842]'
                    : sev === 'Medium'
                      ? 'bg-[#36A9E1]'
                      : 'bg-emerald-500';
              return (
                <div key={sev} className="space-y-1">
                  <div className="flex justify-between text-xs font-semibold">
                    <span>{sev}</span>
                    <span className="font-mono-tabular">
                      {count} ({pct}%)
                    </span>
                  </div>
                  <div className="h-2.5 rounded-full bg-[#F6F5F0] dark:bg-[#091819] overflow-hidden">
                    <div className={`h-full ${barColor} rounded-full`} style={{width: `${pct}%`}} />
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      </div>

      {/* Repeat Issue Equipment */}
      <section className="rounded-2xl border border-[#DFDDD4] dark:border-[#213F45] bg-white dark:bg-[#102326] p-5">
        <div className="flex items-center gap-2 mb-3">
          <Repeat className="w-4 h-4 text-[#D8A842]" />
          <h2 className="text-base font-bold">Assets with Repeat Issues</h2>
        </div>
        {repeatAssets.length === 0 ? (
          <p className="text-sm text-[#64787B] dark:text-[#9EB0B3]">
            Link incidents to registered assets to track failure frequency and repeat equipment trouble spots.
          </p>
        ) : (
          <div className="divide-y divide-[#DFDDD4] dark:divide-[#213F45]">
            {repeatAssets.map((item) => (
              <button
                key={item.assetId}
                type="button"
                onClick={() => navigateToAsset(item.assetId)}
                className="w-full min-h-[52px] py-2.5 flex items-center justify-between text-left"
              >
                <div>
                  <p className="text-sm font-semibold">{item.assetName}</p>
                  <p className="text-xs text-[#64787B] dark:text-[#9EB0B3] font-mono-tabular">
                    {item.readableId}
                  </p>
                </div>
                <div className="text-right font-mono-tabular">
                  <p className="text-sm font-bold">{item.incidentCount} issues</p>
                  <p className="text-xs text-[#D8A842]">{item.openCount} open</p>
                </div>
              </button>
            ))}
          </div>
        )}
      </section>
    </div>
  );
};
