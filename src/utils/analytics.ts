import type {
  AppDatabasePayload,
  Asset,
  AssetStatus,
  Incident,
  IncidentSeverity,
  MaintenanceFrequency,
  MaintenanceSchedule,
  WorkOrder,
} from '../types/ops';

export interface OperationalMetrics {
  totalAssets: number;
  operationalAssets: number;
  degradedAssets: number;
  offlineAssets: number;
  maintenanceAssets: number;
  unknownAssets: number;
  openIncidents: number;
  criticalIncidents: number;
  activeWorkOrders: number;
  completedWorkOrders: number;
  overdueMaintenance: number;
  upcomingMaintenance: number;
}

export function isIncidentOpen(incident: Incident): boolean {
  return !incident.archived && incident.status !== 'Resolved' && incident.status !== 'Closed';
}

export function evaluateMaintenanceStatus(
  schedule: MaintenanceSchedule,
  referenceDate: Date = new Date()
): 'Overdue' | 'Due Soon' | 'Upcoming' | 'Completed' | 'Paused' {
  if (schedule.status === 'Paused') return 'Paused';
  if (schedule.status === 'Completed') return 'Completed';
  if (!schedule.nextDueDate) return 'Upcoming';

  const due = new Date(schedule.nextDueDate);
  if (Number.isNaN(due.getTime())) return 'Upcoming';

  const refDay = new Date(referenceDate.getFullYear(), referenceDate.getMonth(), referenceDate.getDate());
  const dueDay = new Date(due.getFullYear(), due.getMonth(), due.getDate());
  const diffDays = Math.round((dueDay.getTime() - refDay.getTime()) / (1000 * 60 * 60 * 24));

  if (diffDays < 0) return 'Overdue';
  if (diffDays <= 7) return 'Due Soon';
  return 'Upcoming';
}

export function computeNextDueDate(
  fromDateIso: string,
  frequency: MaintenanceFrequency,
  customDays = 30
): string {
  const base = fromDateIso ? new Date(fromDateIso) : new Date();
  const safeBase = Number.isNaN(base.getTime()) ? new Date() : new Date(base.getTime());

  switch (frequency) {
    case 'Weekly':
      safeBase.setDate(safeBase.getDate() + 7);
      break;
    case 'Monthly':
      safeBase.setMonth(safeBase.getMonth() + 1);
      break;
    case 'Quarterly':
      safeBase.setMonth(safeBase.getMonth() + 3);
      break;
    case 'Semiannual':
      safeBase.setMonth(safeBase.getMonth() + 6);
      break;
    case 'Annual':
      safeBase.setFullYear(safeBase.getFullYear() + 1);
      break;
    case 'Custom':
      safeBase.setDate(safeBase.getDate() + Math.max(1, customDays));
      break;
  }
  return safeBase.toISOString().slice(0, 10);
}

export function calculateOperationalMetrics(
  assets: Asset[],
  incidents: Incident[],
  workOrders: WorkOrder[],
  schedules: MaintenanceSchedule[],
  clientId?: string,
  referenceDate: Date = new Date()
): OperationalMetrics {
  const activeAssets = assets.filter((a) => !a.archived && (!clientId || a.clientId === clientId));
  const activeIncidents = incidents.filter((i) => !i.archived && (!clientId || i.clientId === clientId));
  const activeWOs = workOrders.filter((w) => !w.archived && (!clientId || w.clientId === clientId));
  const activeSchedules = schedules.filter((m) => !m.archived && (!clientId || m.clientId === clientId));

  let overdueMaintenance = 0;
  let upcomingMaintenance = 0;

  for (const s of activeSchedules) {
    const evalStatus = evaluateMaintenanceStatus(s, referenceDate);
    if (evalStatus === 'Overdue') overdueMaintenance++;
    else if (evalStatus === 'Due Soon' || evalStatus === 'Upcoming') upcomingMaintenance++;
  }

  return {
    totalAssets: activeAssets.length,
    operationalAssets: activeAssets.filter((a) => a.status === 'Operational').length,
    degradedAssets: activeAssets.filter((a) => a.status === 'Degraded').length,
    offlineAssets: activeAssets.filter((a) => a.status === 'Offline').length,
    maintenanceAssets: activeAssets.filter((a) => a.status === 'Under Maintenance').length,
    unknownAssets: activeAssets.filter((a) => a.status === 'Unknown').length,
    openIncidents: activeIncidents.filter(isIncidentOpen).length,
    criticalIncidents: activeIncidents.filter((i) => isIncidentOpen(i) && i.severity === 'Critical').length,
    activeWorkOrders: activeWOs.filter((w) => w.status === 'In Progress' || w.status === 'Scheduled').length,
    completedWorkOrders: activeWOs.filter((w) => w.status === 'Completed').length,
    overdueMaintenance,
    upcomingMaintenance,
  };
}

export interface StationSummary {
  stationName: string;
  assetCount: number;
  overallStatus: AssetStatus;
  openIncidentCount: number;
  assets: Asset[];
}

export function calculateStationHealth(assets: Asset[], incidents: Incident[]): StationSummary[] {
  const activeAssets = assets.filter((a) => !a.archived && a.stationName.trim() !== '');
  const grouped = new Map<string, Asset[]>();

  for (const asset of activeAssets) {
    const key = asset.stationName.trim();
    const list = grouped.get(key) ?? [];
    list.push(asset);
    grouped.set(key, list);
  }

  const results: StationSummary[] = [];
  for (const [stationName, stationAssets] of grouped.entries()) {
    const assetIds = new Set(stationAssets.map((a) => a.id));
    const openIncidentCount = incidents.filter(
      (inc) => isIncidentOpen(inc) && assetIds.has(inc.assetId)
    ).length;

    let overallStatus: AssetStatus = 'Operational';
    if (stationAssets.some((a) => a.status === 'Offline')) overallStatus = 'Offline';
    else if (stationAssets.some((a) => a.status === 'Degraded') || openIncidentCount > 0)
      overallStatus = 'Degraded';
    else if (stationAssets.some((a) => a.status === 'Under Maintenance'))
      overallStatus = 'Under Maintenance';
    else if (stationAssets.every((a) => a.status === 'Unknown')) overallStatus = 'Unknown';

    results.push({
      stationName,
      assetCount: stationAssets.length,
      overallStatus,
      openIncidentCount,
      assets: stationAssets,
    });
  }

  return results.sort((a, b) => a.stationName.localeCompare(b.stationName));
}

export function calculateElapsedSeconds(workOrder: WorkOrder, nowMs: number = Date.now()): number {
  const base = Math.max(0, workOrder.accumulatedSeconds || 0);
  if (!workOrder.timerRunningSince) return base;
  const startedMs = new Date(workOrder.timerRunningSince).getTime();
  if (Number.isNaN(startedMs)) return base;
  const delta = Math.max(0, Math.floor((nowMs - startedMs) / 1000));
  return base + delta;
}

export function formatDuration(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const hrs = Math.floor(safe / 3600);
  const mins = Math.floor((safe % 3600) / 60);
  const secs = safe % 60;
  return `${String(hrs).padStart(2, '0')}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function getWorkOrderIncidentIds(
  wo: Pick<WorkOrder, 'incidentId' | 'incidentIds'>
): string[] {
  const seen = new Set<string>();
  const result: string[] = [];
  if (Array.isArray(wo.incidentIds)) {
    for (const id of wo.incidentIds) {
      if (id && !seen.has(id)) {
        seen.add(id);
        result.push(id);
      }
    }
  }
  if (wo.incidentId && !seen.has(wo.incidentId)) {
    seen.add(wo.incidentId);
    result.push(wo.incidentId);
  }
  return result;
}

export function isIncidentLinkedToWorkOrder(
  wo: Pick<WorkOrder, 'incidentId' | 'incidentIds'>,
  incidentId: string
): boolean {
  if (!incidentId) return false;
  return getWorkOrderIncidentIds(wo).includes(incidentId);
}

export function summarizeWorkOrderTasks(
  wo: Pick<WorkOrder, 'tasks'>
): {
  total: number;
  resolved: number;
  pending: number;
  inProgress: number;
  blocked: number;
} {
  const tasks = Array.isArray(wo.tasks) ? wo.tasks : [];
  let resolved = 0;
  let pending = 0;
  let inProgress = 0;
  let blocked = 0;
  for (const t of tasks) {
    if (t.status === 'Resolved') resolved++;
    else if (t.status === 'In Progress') inProgress++;
    else if (t.status === 'Blocked') blocked++;
    else pending++;
  }
  return {
    total: tasks.length,
    resolved,
    pending,
    inProgress,
    blocked,
  };
}

export function calculateMonthlyIncidentTrend(
  incidents: Incident[],
  monthsBack = 6,
  referenceDate: Date = new Date()
): Array<{monthKey: string; label: string; count: number}> {
  const active = incidents.filter((i) => !i.archived);
  const buckets: Array<{monthKey: string; label: string; count: number}> = [];

  for (let offset = monthsBack - 1; offset >= 0; offset--) {
    const d = new Date(referenceDate.getFullYear(), referenceDate.getMonth() - offset, 1);
    const monthKey = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
    const label = d.toLocaleDateString('en-US', {month: 'short', year: '2-digit'});
    const count = active.filter((inc) => {
      const dateStr = inc.reportedAt || inc.createdAt;
      return dateStr.startsWith(monthKey);
    }).length;
    buckets.push({monthKey, label, count});
  }
  return buckets;
}

export function calculateSeverityDistribution(
  incidents: Incident[]
): Record<IncidentSeverity, number> {
  const dist: Record<IncidentSeverity, number> = {
    Critical: 0,
    High: 0,
    Medium: 0,
    Low: 0,
  };
  for (const inc of incidents) {
    if (!inc.archived && dist[inc.severity] !== undefined) {
      dist[inc.severity]++;
    }
  }
  return dist;
}

export function calculateRepeatIssueAssets(
  incidents: Incident[],
  assets: Asset[]
): Array<{assetId: string; readableId: string; assetName: string; incidentCount: number; openCount: number}> {
  const assetMap = new Map(assets.map((a) => [a.id, a]));
  const counts = new Map<string, {total: number; open: number}>();

  for (const inc of incidents) {
    if (inc.archived || !inc.assetId) continue;
    const prev = counts.get(inc.assetId) ?? {total: 0, open: 0};
    prev.total++;
    if (isIncidentOpen(inc)) prev.open++;
    counts.set(inc.assetId, prev);
  }

  return Array.from(counts.entries())
    .map(([assetId, stats]) => {
      const asset = assetMap.get(assetId);
      return {
        assetId,
        readableId: asset?.readableId ?? 'Unlinked',
        assetName: asset?.name ?? 'Removed Asset',
        incidentCount: stats.total,
        openCount: stats.open,
      };
    })
    .sort((a, b) => b.incidentCount - a.incidentCount);
}

export function calculateAverageResolutionHours(incidents: Incident[]): number | null {
  const durations: number[] = [];
  for (const inc of incidents) {
    if (inc.archived) continue;
    if ((inc.status === 'Resolved' || inc.status === 'Closed') && inc.reportedAt && inc.recoveredAt) {
      const start = new Date(inc.reportedAt).getTime();
      const end = new Date(inc.recoveredAt).getTime();
      if (!Number.isNaN(start) && !Number.isNaN(end) && end >= start) {
        durations.push((end - start) / (1000 * 60 * 60));
      }
    }
  }
  if (durations.length === 0) return null;
  const avg = durations.reduce((acc, v) => acc + v, 0) / durations.length;
  return Math.round(avg * 10) / 10;
}

export function calculateTotalLaborMinutes(workOrders: WorkOrder[], clientId?: string): number {
  let totalSeconds = 0;
  for (const wo of workOrders) {
    if (wo.archived) continue;
    if (clientId && wo.clientId !== clientId) continue;
    totalSeconds += Math.max(0, wo.accumulatedSeconds || 0);
  }
  return Math.round(totalSeconds / 60);
}

export interface BackupValidationResult {
  valid: boolean;
  error?: string;
  summary?: {
    clients: number;
    assets: number;
    incidents: number;
    workOrders: number;
    journalEntries: number;
    maintenanceSchedules: number;
    documents: number;
  };
}

export function validateBackupPayload(raw: unknown): BackupValidationResult {
  if (!raw || typeof raw !== 'object') {
    return {valid: false, error: 'Backup file is not a valid JSON object.'};
  }
  const obj = raw as Partial<AppDatabasePayload>;
  if (typeof obj.schemaVersion !== 'number' || !Array.isArray(obj.clients) || !Array.isArray(obj.assets)) {
    return {
      valid: false,
      error: 'Missing required Sakinah Ops backup fields (schemaVersion, clients, assets).',
    };
  }
  return {
    valid: true,
    summary: {
      clients: obj.clients.length,
      assets: obj.assets.length,
      incidents: Array.isArray(obj.incidents) ? obj.incidents.length : 0,
      workOrders: Array.isArray(obj.workOrders) ? obj.workOrders.length : 0,
      journalEntries: Array.isArray(obj.journalEntries) ? obj.journalEntries.length : 0,
      maintenanceSchedules: Array.isArray(obj.maintenanceSchedules) ? obj.maintenanceSchedules.length : 0,
      documents: Array.isArray(obj.documents) ? obj.documents.length : 0,
    },
  };
}

export function mergeCollectionSafely<T extends {id: string; updatedAt: string}>(
  existing: T[],
  incoming: T[],
  strategy: 'skip_existing' | 'keep_newer'
): {merged: T[]; added: number; updated: number; skipped: number} {
  const map = new Map(existing.map((item) => [item.id, item]));
  let added = 0;
  let updated = 0;
  let skipped = 0;

  for (const item of incoming) {
    const current = map.get(item.id);
    if (!current) {
      map.set(item.id, item);
      added++;
      continue;
    }
    if (strategy === 'skip_existing') {
      skipped++;
      continue;
    }
    const curTime = new Date(current.updatedAt).getTime();
    const incTime = new Date(item.updatedAt).getTime();
    if (!Number.isNaN(incTime) && (Number.isNaN(curTime) || incTime > curTime)) {
      map.set(item.id, item);
      updated++;
    } else {
      skipped++;
    }
  }

  return {
    merged: Array.from(map.values()),
    added,
    updated,
    skipped,
  };
}
