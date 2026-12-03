import type {
  AppDatabasePayload,
  Asset,
  AssetStatus,
  Incident,
  IncidentSeverity,
  MaintenanceFrequency,
  MaintenanceSchedule,
  Station,
  WorkOrder,
} from '../types/ops';
import {createUuid, generateNextReadableId} from './idGenerator';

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
  stationId?: string;
  stationName: string;
  zone?: string;
  stationType?: string;
  assetCount: number;
  operationalCount: number;
  attentionCount: number;
  overallStatus: AssetStatus;
  openIncidentCount: number;
  assets: Asset[];
}

const NETWORK_CHECK_CATEGORIES = new Set([
  'Gaming PCs',
  'VR Computers',
  'Network Equipment',
  'Racing Simulators',
]);

export function getAssetAuditIssues(asset: Asset): string[] {
  const missing: string[] = [];
  if (!asset.serialNumber?.trim()) missing.push('Missing Serial #');
  if (!asset.manufacturer?.trim() || !asset.model?.trim()) missing.push('Missing Make/Model');
  if (!asset.stationName?.trim() && !asset.stationId) missing.push('Unassigned Station');
  if (asset.status === 'Unknown') missing.push('Status Unknown');
  if (
    NETWORK_CHECK_CATEGORIES.has(asset.category) &&
    !asset.ipAddress?.trim() &&
    !asset.macAddress?.trim()
  ) {
    missing.push('Missing IP / MAC');
  }
  return missing;
}

export function normalizeStationKey(clientId: string, stationName: string): string {
  return `${clientId}::${stationName.trim().toLowerCase()}`;
}

export function deterministicStationId(clientId: string, stationName: string): string {
  const input = normalizeStationKey(clientId, stationName);
  let h1 = 0x811c9dc5;
  let h2 = 0x9e3779b9;
  for (let i = 0; i < input.length; i++) {
    const ch = input.charCodeAt(i);
    h1 ^= ch;
    h1 = Math.imul(h1, 0x01000193);
    h2 ^= ch + ((h2 << 6) + (h2 >> 2));
    h2 = Math.imul(h2, 0x85ebca6b);
  }
  const part1 = (h1 >>> 0).toString(16).padStart(8, '0');
  const part2 = (h2 >>> 0).toString(16).padStart(8, '0');
  return `STN-AUTO-${part1}${part2}`;
}

function countStationMetadataFields(st: Station): number {
  let count = 0;
  if (st.zone?.trim()) count++;
  if (st.stationType?.trim()) count++;
  if (st.powerNetworkNotes?.trim()) count++;
  if (st.notes?.trim()) count++;
  return count;
}

export function deduplicateStations(
  stations: Station[],
  assets: Asset[],
  nowIso: string = new Date().toISOString()
): {
  dedupedStations: Station[];
  removedStationIds: string[];
  updatedWinnerStations: Station[];
  updatedAssets: Asset[];
  mergedAssets: Asset[];
} {
  const archivedStations: Station[] = [];
  const groups = new Map<string, Station[]>();

  for (const st of stations) {
    if (st.archived) {
      archivedStations.push(st);
      continue;
    }
    const key = normalizeStationKey(st.clientId, st.name);
    const list = groups.get(key) ?? [];
    list.push(st);
    groups.set(key, list);
  }

  const activeAssetCountByStationId = new Map<string, number>();
  const totalAssetCountByStationId = new Map<string, number>();
  for (const asset of assets) {
    if (!asset.stationId) continue;
    totalAssetCountByStationId.set(
      asset.stationId,
      (totalAssetCountByStationId.get(asset.stationId) || 0) + 1
    );
    if (!asset.archived) {
      activeAssetCountByStationId.set(
        asset.stationId,
        (activeAssetCountByStationId.get(asset.stationId) || 0) + 1
      );
    }
  }

  const winnersByKey = new Map<string, Station>();
  const redirectStationId = new Map<string, Station>();
  const removedStationIds: string[] = [];
  const updatedWinnerStations: Station[] = [];
  const activeWinners: Station[] = [];

  for (const [key, candidates] of groups.entries()) {
    if (candidates.length === 1) {
      const only = candidates[0];
      winnersByKey.set(key, only);
      activeWinners.push(only);
      continue;
    }

    const sorted = [...candidates].sort((a, b) => {
      const activeDiff =
        (activeAssetCountByStationId.get(b.id) || 0) -
        (activeAssetCountByStationId.get(a.id) || 0);
      if (activeDiff !== 0) return activeDiff;

      const totalDiff =
        (totalAssetCountByStationId.get(b.id) || 0) -
        (totalAssetCountByStationId.get(a.id) || 0);
      if (totalDiff !== 0) return totalDiff;

      const metaDiff = countStationMetadataFields(b) - countStationMetadataFields(a);
      if (metaDiff !== 0) return metaDiff;

      const aIsManual = !a.id.startsWith('STN-AUTO-');
      const bIsManual = !b.id.startsWith('STN-AUTO-');
      if (aIsManual !== bIsManual) return aIsManual ? -1 : 1;

      const createdCmp = (a.createdAt || '').localeCompare(b.createdAt || '');
      if (createdCmp !== 0) return createdCmp;

      return a.id.localeCompare(b.id);
    });

    const baseWinner = sorted[0];
    let mergedZone = baseWinner.zone || '';
    let mergedType = baseWinner.stationType || '';
    let mergedPowerNotes = baseWinner.powerNetworkNotes || '';
    let mergedNotes = baseWinner.notes || '';
    let winnerChanged = false;

    for (let i = 1; i < sorted.length; i++) {
      const loser = sorted[i];
      removedStationIds.push(loser.id);
      if (!mergedZone.trim() && loser.zone?.trim()) {
        mergedZone = loser.zone.trim();
        winnerChanged = true;
      }
      if (!mergedType.trim() && loser.stationType?.trim()) {
        mergedType = loser.stationType.trim();
        winnerChanged = true;
      }
      if (!mergedPowerNotes.trim() && loser.powerNetworkNotes?.trim()) {
        mergedPowerNotes = loser.powerNetworkNotes.trim();
        winnerChanged = true;
      }
      if (!mergedNotes.trim() && loser.notes?.trim()) {
        mergedNotes = loser.notes.trim();
        winnerChanged = true;
      }
    }

    const winner: Station = winnerChanged
      ? {
          ...baseWinner,
          zone: mergedZone,
          stationType: mergedType,
          powerNetworkNotes: mergedPowerNotes,
          notes: mergedNotes,
          updatedAt: nowIso,
        }
      : baseWinner;

    if (winnerChanged) {
      updatedWinnerStations.push(winner);
    }

    for (let i = 1; i < sorted.length; i++) {
      redirectStationId.set(sorted[i].id, winner);
    }

    winnersByKey.set(key, winner);
    activeWinners.push(winner);
  }

  const updatedAssets: Asset[] = [];
  const mergedAssets = assets.map((asset) => {
    const redirected = asset.stationId ? redirectStationId.get(asset.stationId) : undefined;
    if (redirected) {
      const next: Asset = {
        ...asset,
        stationId: redirected.id,
        stationName: redirected.name,
        updatedAt: nowIso,
      };
      updatedAssets.push(next);
      return next;
    }

    if (!asset.archived && !asset.stationId && asset.stationName?.trim()) {
      const key = normalizeStationKey(asset.clientId, asset.stationName);
      const matchedWinner = winnersByKey.get(key);
      if (matchedWinner) {
        const next: Asset = {
          ...asset,
          stationId: matchedWinner.id,
          stationName: matchedWinner.name,
          updatedAt: nowIso,
        };
        updatedAssets.push(next);
        return next;
      }
    }

    return asset;
  });

  return {
    dedupedStations: [...activeWinners, ...archivedStations],
    removedStationIds,
    updatedWinnerStations,
    updatedAssets,
    mergedAssets,
  };
}

export function deriveStationsToBackfill(
  stations: Station[],
  assets: Asset[],
  nowIso: string = new Date().toISOString()
): {newStations: Station[]; updatedAssets: Asset[]} {
  const existingByKey = new Map<string, Station>();
  const usedIds = new Set(stations.map((s) => s.id));
  for (const st of stations) {
    if (st.archived) continue;
    const key = normalizeStationKey(st.clientId, st.name);
    if (!existingByKey.has(key)) {
      existingByKey.set(key, st);
    }
  }

  const usedReadableIds = stations.map((s) => s.readableId);
  const newStations: Station[] = [];
  const updatedAssets: Asset[] = [];

  for (const asset of assets) {
    if (asset.archived) continue;
    const trimmedName = (asset.stationName || '').trim();
    if (!trimmedName) continue;

    const key = normalizeStationKey(asset.clientId, trimmedName);
    let matchedStation = existingByKey.get(key);
    if (!matchedStation) {
      const readableId = generateNextReadableId('STN', usedReadableIds);
      usedReadableIds.push(readableId);
      const detId = deterministicStationId(asset.clientId, trimmedName);
      const safeId = usedIds.has(detId) ? createUuid() : detId;
      usedIds.add(safeId);
      matchedStation = {
        id: safeId,
        readableId,
        clientId: asset.clientId,
        name: trimmedName,
        zone: asset.location?.trim() || '',
        stationType: '',
        powerNetworkNotes: '',
        notes: '',
        archived: false,
        createdAt: nowIso,
        updatedAt: nowIso,
      };
      existingByKey.set(key, matchedStation);
      newStations.push(matchedStation);
    }

    if (!asset.stationId || asset.stationId !== matchedStation.id) {
      updatedAssets.push({
        ...asset,
        stationId: matchedStation.id,
        stationName: matchedStation.name,
        updatedAt: nowIso,
      });
    }
  }

  return {newStations, updatedAssets};
}

export function buildClonedStationBundle(params: {
  sourceAssets: Asset[];
  existingStations: Station[];
  existingAssets: Asset[];
  clientId: string;
  targetName: string;
  targetZone?: string;
  sourceStation?: Station;
  nowIso?: string;
}): {station: Station; assets: Asset[]} {
  const now = params.nowIso || new Date().toISOString();
  const cleanName = params.targetName.trim() || 'Cloned Station';
  const stationReadableId = generateNextReadableId(
    'STN',
    params.existingStations.map((s) => s.readableId)
  );
  const station: Station = {
    id: createUuid(),
    readableId: stationReadableId,
    clientId: params.clientId,
    name: cleanName,
    zone: (params.targetZone ?? params.sourceStation?.zone ?? '').trim(),
    stationType: params.sourceStation?.stationType || '',
    powerNetworkNotes: params.sourceStation?.powerNetworkNotes || '',
    notes: params.sourceStation?.notes || '',
    archived: false,
    createdAt: now,
    updatedAt: now,
  };

  const usedAssetReadableIds = params.existingAssets.map((a) => a.readableId);
  const assets: Asset[] = params.sourceAssets.map((src) => {
    const readableId = generateNextReadableId('ASSET', usedAssetReadableIds);
    usedAssetReadableIds.push(readableId);
    return {
      ...src,
      id: createUuid(),
      readableId,
      clientId: params.clientId,
      stationId: station.id,
      stationName: station.name,
      location: station.zone || src.location,
      assetTag: '',
      serialNumber: '',
      ipAddress: '',
      macAddress: '',
      status: src.status === 'Retired' ? 'Operational' : src.status,
      photos: [],
      archived: false,
      createdAt: now,
      updatedAt: now,
    };
  });

  return {station, assets};
}

export function calculateStationHealth(
  assets: Asset[],
  incidents: Incident[],
  stations: Station[] = []
): StationSummary[] {
  const activeAssets = assets.filter((a) => !a.archived);
  const stationById = new Map<string, Station>();
  const grouped = new Map<string, {station?: Station; stationName: string; assets: Asset[]}>();

  for (const st of stations) {
    if (st.archived) continue;
    stationById.set(st.id, st);
    const key = `norm:${normalizeStationKey(st.clientId, st.name)}`;
    if (!grouped.has(key)) {
      grouped.set(key, {station: st, stationName: st.name, assets: []});
    }
  }

  for (const asset of activeAssets) {
    const linked = asset.stationId ? stationById.get(asset.stationId) : undefined;
    if (linked) {
      const bucket = grouped.get(`norm:${normalizeStationKey(linked.clientId, linked.name)}`);
      if (bucket) {
        bucket.assets.push(asset);
        continue;
      }
    }
    const trimmedName = asset.stationName.trim();
    if (!trimmedName) continue;
    const key = `norm:${normalizeStationKey(asset.clientId, trimmedName)}`;
    const bucket = grouped.get(key) ?? {stationName: trimmedName, assets: []};
    bucket.assets.push(asset);
    grouped.set(key, bucket);
  }

  const results: StationSummary[] = [];
  for (const group of grouped.values()) {
    const stationAssets = group.assets;
    if (stationAssets.length === 0 && !group.station) continue;
    const assetIds = new Set(stationAssets.map((a) => a.id));
    const openIncidentCount = incidents.filter(
      (inc) => isIncidentOpen(inc) && assetIds.has(inc.assetId)
    ).length;

    let overallStatus: AssetStatus = 'Operational';
    if (stationAssets.length === 0) overallStatus = 'Unknown';
    else if (stationAssets.some((a) => a.status === 'Offline')) overallStatus = 'Offline';
    else if (stationAssets.some((a) => a.status === 'Degraded') || openIncidentCount > 0)
      overallStatus = 'Degraded';
    else if (stationAssets.some((a) => a.status === 'Under Maintenance'))
      overallStatus = 'Under Maintenance';
    else if (stationAssets.every((a) => a.status === 'Unknown')) overallStatus = 'Unknown';

    results.push({
      stationId: group.station?.id,
      stationName: group.stationName,
      zone: group.station?.zone,
      stationType: group.station?.stationType,
      assetCount: stationAssets.length,
      operationalCount: stationAssets.filter((a) => a.status === 'Operational').length,
      attentionCount: stationAssets.filter(
        (a) => a.status === 'Degraded' || a.status === 'Offline' || a.status === 'Under Maintenance'
      ).length,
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

export function splitSecondsToHoursMinutes(totalSeconds: number): {
  hours: number;
  minutes: number;
} {
  const safeMinutes = Math.max(0, Math.round((totalSeconds || 0) / 60));
  return {
    hours: Math.floor(safeMinutes / 60),
    minutes: safeMinutes % 60,
  };
}

export function computeManualOnsiteSeconds(hours: number, minutes: number): number {
  const safeHours = Number.isFinite(hours) ? Math.max(0, hours) : 0;
  const safeMinutes = Number.isFinite(minutes) ? Math.max(0, minutes) : 0;
  return Math.max(0, Math.round(safeHours * 3600 + safeMinutes * 60));
}

export function computeDurationSecondsBetween(
  startDateTime: string,
  endDateTime: string
): number | null {
  if (!startDateTime || !endDateTime) return null;
  const startMs = new Date(startDateTime).getTime();
  const endMs = new Date(endDateTime).getTime();
  if (Number.isNaN(startMs) || Number.isNaN(endMs) || endMs < startMs) {
    return null;
  }
  return Math.floor((endMs - startMs) / 1000);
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

export function removeIncidentAndUnlinkReferences(
  db: AppDatabasePayload,
  incidentId: string,
  nowIso: string = new Date().toISOString()
): {
  nextDb: AppDatabasePayload;
  updatedWorkOrders: WorkOrder[];
  updatedJournals: AppDatabasePayload['journalEntries'];
  updatedDocuments: AppDatabasePayload['documents'];
} {
  const updatedWorkOrders: WorkOrder[] = [];
  const nextWorkOrders = db.workOrders.map((wo) => {
    const linkedInIds = isIncidentLinkedToWorkOrder(wo, incidentId);
    const linkedInTasks = Array.isArray(wo.tasks) && wo.tasks.some((t) => t.incidentId === incidentId);
    const linkedInActs = wo.activities.some((a) => a.incidentId === incidentId);
    if (!linkedInIds && !linkedInTasks && !linkedInActs) {
      return wo;
    }
    const nextIncidentIds = getWorkOrderIncidentIds(wo).filter((id) => id !== incidentId);
    const nextTasks = Array.isArray(wo.tasks)
      ? wo.tasks.map((t) => (t.incidentId === incidentId ? {...t, incidentId: undefined} : t))
      : wo.tasks;
    const nextActivities = wo.activities.map((a) =>
      a.incidentId === incidentId ? {...a, incidentId: undefined} : a
    );
    const updated: WorkOrder = {
      ...wo,
      incidentId: nextIncidentIds[0] || '',
      incidentIds: nextIncidentIds,
      tasks: nextTasks,
      activities: nextActivities,
      updatedAt: nowIso,
    };
    updatedWorkOrders.push(updated);
    return updated;
  });

  const updatedJournals: AppDatabasePayload['journalEntries'] = [];
  const nextJournals = db.journalEntries.map((j) => {
    if (!j.incidentsInvestigated.includes(incidentId)) return j;
    const updated = {
      ...j,
      incidentsInvestigated: j.incidentsInvestigated.filter((id) => id !== incidentId),
      updatedAt: nowIso,
    };
    updatedJournals.push(updated);
    return updated;
  });

  const updatedDocuments: AppDatabasePayload['documents'] = [];
  const nextDocuments = db.documents.map((d) => {
    if (d.incidentId !== incidentId) return d;
    const updated = {
      ...d,
      incidentId: '',
      updatedAt: nowIso,
    };
    updatedDocuments.push(updated);
    return updated;
  });

  return {
    nextDb: {
      ...db,
      incidents: db.incidents.filter((i) => i.id !== incidentId),
      workOrders: nextWorkOrders,
      journalEntries: nextJournals,
      documents: nextDocuments,
    },
    updatedWorkOrders,
    updatedJournals,
    updatedDocuments,
  };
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
    stations: number;
    assetModels: number;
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
      error: 'Missing required Sakinah Tech backup fields (schemaVersion, clients, assets).',
    };
  }
  return {
    valid: true,
    summary: {
      clients: obj.clients.length,
      stations: Array.isArray(obj.stations) ? obj.stations.length : 0,
      assetModels: Array.isArray(obj.assetModels) ? obj.assetModels.length : 0,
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
