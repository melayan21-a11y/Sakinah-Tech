import test from 'node:test';
import assert from 'node:assert/strict';
import {
  calculateAverageResolutionHours,
  calculateElapsedSeconds,
  calculateMonthlyIncidentTrend,
  calculateOperationalMetrics,
  calculateRepeatIssueAssets,
  calculateStationHealth,
  computeNextDueDate,
  evaluateMaintenanceStatus,
  formatDuration,
  mergeCollectionSafely,
  validateBackupPayload,
} from './analytics';
import {generateNextReadableId} from './idGenerator';
import type {Asset, Incident, MaintenanceSchedule, WorkOrder} from '../types/ops';

const baseAsset = (overrides: Partial<Asset> = {}): Asset => ({
  id: 'a1',
  readableId: 'ASSET-0001',
  assetTag: '',
  clientId: 'c1',
  name: 'Sim PC 01',
  category: 'Gaming PCs',
  manufacturer: '',
  model: '',
  serialNumber: '',
  location: 'Sim Floor',
  stationName: 'Sim Station 01',
  purchaseDate: '',
  installDate: '',
  warrantyExpiry: '',
  operatingSystem: '',
  softwareVersion: '',
  firmwareVersion: '',
  ipAddress: '',
  macAddress: '',
  specs: '',
  status: 'Operational',
  notes: '',
  photos: [],
  archived: false,
  createdAt: '2026-11-01T10:00:00Z',
  updatedAt: '2026-11-01T10:00:00Z',
  ...overrides,
});

const baseIncident = (overrides: Partial<Incident> = {}): Incident => ({
  id: 'i1',
  readableId: 'INC-0001',
  clientId: 'c1',
  assetId: 'a1',
  title: 'Pedal fluctuation',
  description: 'Throttle spikes',
  reportedBy: 'Staff',
  reportedAt: '2026-11-20T18:00:00Z',
  detectedAt: '2026-11-20T18:00:00Z',
  severity: 'High',
  customerImpact: 'Rig unusable',
  symptoms: 'Constant 100%',
  diagnosticFindings: '',
  suspectedCause: 'USB hub noise',
  confirmedRootCause: '',
  rootCauseConfidence: 'Suspected',
  resolution: '',
  recoveredAt: '',
  status: 'Investigating',
  closureNotes: '',
  checklist: [],
  timeline: [],
  attachments: [],
  archived: false,
  createdAt: '2026-11-20T18:00:00Z',
  updatedAt: '2026-11-20T18:00:00Z',
  ...overrides,
});

test('generateNextReadableId increments sequentially without collisions', () => {
  assert.equal(generateNextReadableId('ASSET', []), 'ASSET-0001');
  assert.equal(generateNextReadableId('INC', ['INC-0001', 'INC-0004', 'OTHER-0099']), 'INC-0005');
});

test('calculateOperationalMetrics computes accurate counts from real records', () => {
  const assets = [
    baseAsset({id: 'a1', status: 'Operational'}),
    baseAsset({id: 'a2', status: 'Degraded'}),
    baseAsset({id: 'a3', status: 'Offline'}),
    baseAsset({id: 'a4', status: 'Unknown'}),
    baseAsset({id: 'a5', status: 'Operational', archived: true}),
  ];
  const incidents = [
    baseIncident({id: 'i1', status: 'New', severity: 'Critical'}),
    baseIncident({id: 'i2', status: 'Closed', severity: 'Low'}),
  ];
  const workOrders: WorkOrder[] = [
    {
      id: 'w1',
      readableId: 'WO-0001',
      clientId: 'c1',
      incidentId: 'i1',
      assetId: 'a1',
      title: 'Check throttle',
      description: '',
      reportedProblem: '',
      priority: 'High',
      assignedTechnician: 'Tech',
      serviceType: 'Onsite Discovery',
      status: 'In Progress',
      startedAt: '',
      endedAt: '',
      timerRunningSince: '',
      accumulatedSeconds: 1800,
      diagnosticActivitiesSummary: '',
      actionsPerformed: '',
      partsUsed: '',
      testResults: '',
      finalResolution: '',
      outstandingRecommendations: '',
      internalNotes: '',
      clientFacingNotes: '',
      activities: [],
      attachments: [],
      completedAt: '',
      archived: false,
      createdAt: '2026-11-21T10:00:00Z',
      updatedAt: '2026-11-21T10:00:00Z',
    },
  ];
  const schedules: MaintenanceSchedule[] = [
    {
      id: 'm1',
      readableId: 'MAINT-0001',
      clientId: 'c1',
      assetId: 'a1',
      maintenanceType: 'Dust clean',
      description: '',
      frequency: 'Monthly',
      lastCompletedDate: '',
      nextDueDate: '2026-11-20',
      checklist: [],
      technicianNotes: '',
      status: 'Scheduled',
      archived: false,
      createdAt: '2026-11-01T10:00:00Z',
      updatedAt: '2026-11-01T10:00:00Z',
    },
  ];

  const metrics = calculateOperationalMetrics(
    assets,
    incidents,
    workOrders,
    schedules,
    'c1',
    new Date('2026-11-27T12:00:00Z')
  );
  assert.equal(metrics.totalAssets, 4);
  assert.equal(metrics.operationalAssets, 1);
  assert.equal(metrics.degradedAssets, 1);
  assert.equal(metrics.offlineAssets, 1);
  assert.equal(metrics.unknownAssets, 1);
  assert.equal(metrics.openIncidents, 1);
  assert.equal(metrics.criticalIncidents, 1);
  assert.equal(metrics.activeWorkOrders, 1);
  assert.equal(metrics.overdueMaintenance, 1);
});

test('calculateStationHealth rolls up degraded/offline status across station components', () => {
  const assets = [
    baseAsset({id: 'a1', stationName: 'Sim Station 01', status: 'Operational'}),
    baseAsset({id: 'a2', stationName: 'Sim Station 01', status: 'Degraded'}),
    baseAsset({id: 'a3', stationName: 'Sim Station 02', status: 'Offline'}),
  ];
  const stations = calculateStationHealth(assets, []);
  assert.equal(stations.length, 2);
  assert.equal(stations[0].overallStatus, 'Degraded');
  assert.equal(stations[1].overallStatus, 'Offline');
});

test('timer elapsed and duration formatting never fabricate negative or invalid time', () => {
  const wo = {
    accumulatedSeconds: 90,
    timerRunningSince: '2026-11-27T10:00:00Z',
  } as WorkOrder;
  const now = new Date('2026-11-27T10:01:30Z').getTime();
  assert.equal(calculateElapsedSeconds(wo, now), 180);
  assert.equal(formatDuration(180), '00:03:00');
});

test('average resolution hours returns null when no valid resolved timestamps exist', () => {
  assert.equal(calculateAverageResolutionHours([baseIncident()]), null);
  const resolved = baseIncident({
    status: 'Resolved',
    reportedAt: '2026-11-20T10:00:00Z',
    recoveredAt: '2026-11-20T12:30:00Z',
  });
  assert.equal(calculateAverageResolutionHours([resolved]), 2.5);
});

test('trending and repeat issue calculations rank assets and monthly buckets', () => {
  const assets = [baseAsset({id: 'a1', readableId: 'ASSET-0001', name: 'Pedals'})];
  const incidents = [
    baseIncident({id: 'i1', assetId: 'a1', reportedAt: '2026-11-05T10:00:00Z'}),
    baseIncident({id: 'i2', assetId: 'a1', reportedAt: '2026-11-12T10:00:00Z', status: 'Resolved'}),
  ];
  const repeats = calculateRepeatIssueAssets(incidents, assets);
  assert.equal(repeats[0].incidentCount, 2);
  assert.equal(repeats[0].openCount, 1);

  const trend = calculateMonthlyIncidentTrend(incidents, 3, new Date('2026-11-27T12:00:00Z'));
  assert.equal(trend.length, 3);
  assert.equal(trend[2].count, 2);
});

test('maintenance due evaluation and next due computation', () => {
  const sched = {
    status: 'Scheduled',
    nextDueDate: '2026-11-29',
  } as MaintenanceSchedule;
  assert.equal(evaluateMaintenanceStatus(sched, new Date('2026-11-27T12:00:00Z')), 'Due Soon');
  assert.equal(computeNextDueDate('2026-11-27', 'Weekly'), '2026-12-04');
});

test('backup validation and merge conflict handling preserve newer records', () => {
  assert.equal(validateBackupPayload(null).valid, false);
  const existing = [{id: '1', updatedAt: '2026-11-27T12:00:00Z', val: 'newer'}];
  const incoming = [
    {id: '1', updatedAt: '2026-11-26T12:00:00Z', val: 'older'},
    {id: '2', updatedAt: '2026-11-27T10:00:00Z', val: 'new-item'},
  ];
  const res = mergeCollectionSafely(existing, incoming, 'keep_newer');
  assert.equal(res.added, 1);
  assert.equal(res.skipped, 1);
  assert.equal(res.merged.find((x) => x.id === '1')?.val, 'newer');
});

test('multi-issue work order linking deduplicates legacy incidentId and incidentIds', async () => {
  const {getWorkOrderIncidentIds, isIncidentLinkedToWorkOrder, summarizeWorkOrderTasks} =
    await import('./analytics');
  const legacyWo = {incidentId: 'inc-1'} as WorkOrder;
  assert.deepEqual(getWorkOrderIncidentIds(legacyWo), ['inc-1']);
  assert.equal(isIncidentLinkedToWorkOrder(legacyWo, 'inc-1'), true);
  assert.equal(isIncidentLinkedToWorkOrder(legacyWo, 'inc-2'), false);

  const multiWo = {
    incidentId: 'inc-1',
    incidentIds: ['inc-1', 'inc-2', 'inc-3'],
    tasks: [
      {id: 't1', title: 'Test throttle', status: 'Resolved', notes: '', resolutionNote: 'Replaced USB'},
      {id: 't2', title: 'Update VR firmware', status: 'In Progress', notes: '', resolutionNote: ''},
      {id: 't3', title: 'Mount fan bracket', status: 'Pending', notes: '', resolutionNote: ''},
    ],
  } as WorkOrder;
  assert.deepEqual(getWorkOrderIncidentIds(multiWo), ['inc-1', 'inc-2', 'inc-3']);
  assert.equal(isIncidentLinkedToWorkOrder(multiWo, 'inc-2'), true);
  const summary = summarizeWorkOrderTasks(multiWo);
  assert.deepEqual(summary, {
    total: 3,
    resolved: 1,
    pending: 1,
    inProgress: 1,
    blocked: 0,
  });
});
