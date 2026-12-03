import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildClonedStationBundle,
  calculateAverageResolutionHours,
  calculateElapsedSeconds,
  calculateMonthlyIncidentTrend,
  calculateOperationalMetrics,
  calculateRepeatIssueAssets,
  calculateStationHealth,
  computeDurationSecondsBetween,
  computeManualOnsiteSeconds,
  computeNextDueDate,
  deduplicateStations,
  deriveStationsToBackfill,
  evaluateMaintenanceStatus,
  formatDuration,
  getAssetAuditIssues,
  mergeCollectionSafely,
  removeIncidentAndUnlinkReferences,
  splitSecondsToHoursMinutes,
  validateBackupPayload,
} from './analytics';
import {generateNextReadableId} from './idGenerator';
import {
  buildPortalStationGroups,
  buildStationAssetGroups,
  formatAssetOptionLabel,
  formatPortalAssetOptionLabel,
  getAssetStationLabel,
  getPortalAssetStationLabel,
  resolvePortalStationKeyForAsset,
  resolveStationKeyForAsset,
} from './stationGrouping';
import type {Asset, Incident, MaintenanceSchedule, PortalAssetSummary, Station, WorkOrder} from '../types/ops';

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

test('docSearchHelpers extracts clean troubleshooting steps and validates external URLs', async () => {
  const {parseTroubleshootingStepsFromGuide, isSafeExternalUrl} = await import(
    './docSearchHelpers'
  );
  const sampleGuide = `
1. **Verify** 24V power supply LED is solid green on controller box.
2. Check USB-C data cable seating directly into PC motherboard rear port.
- Recalibrate zero deadzone inside SmartControl software.
- Short
1. Verify 24V power supply LED is solid green on controller box.
  `;
  const steps = parseTroubleshootingStepsFromGuide(sampleGuide);
  assert.deepEqual(steps, [
    'Verify 24V power supply LED is solid green on controller box.',
    'Check USB-C data cable seating directly into PC motherboard rear port.',
    'Recalibrate zero deadzone inside SmartControl software.',
  ]);

  assert.equal(isSafeExternalUrl('https://support.heusinkveld.com/manual.pdf'), true);
  assert.equal(isSafeExternalUrl('http://example.com/guide'), true);
  assert.equal(isSafeExternalUrl('javascript:alert(1)'), false);
  assert.equal(isSafeExternalUrl('data:text/html,<script>1</script>'), false);
  assert.equal(isSafeExternalUrl('not-a-url'), false);
});

test('sanitizeRecordForFirestore enforces blueprint limits, strips undefined, and caps large binary PDFs', async () => {
  const {sanitizeRecordForFirestore, isUntouchedInitialSeed, MAX_FIRESTORE_DOC_BYTES} =
    await import('../db/firestoreSanitizer');

  const hugeBase64 = 'data:application/pdf;base64,' + 'A'.repeat(850_000);
  const sanitizedDoc = sanitizeRecordForFirestore(
    'documents',
    {
      id: 'doc 123!',
      readableId: 'DOC-0009',
      clientId: 'missing-client-id',
      assetId: 'asset-1',
      incidentId: '',
      workOrderId: '',
      title: 'A'.repeat(400),
      category: 'Manufacturer Manual',
      manufacturer: 'Heusinkveld',
      contentText: 'Initial extracted text.',
      sourceUrl: 'https://heusinkveld.com/manual.pdf',
      attachment: {
        id: 'att-1',
        name: 'manual.pdf',
        mimeType: 'application/pdf',
        dataUrl: hugeBase64,
        addedAt: '2026-11-28T08:00:00Z',
      },
      archived: false,
      extraUnknownField: 'should-not-exist',
      undefField: undefined,
    },
    'user_uid_1',
    new Set(['valid-client-1'])
  );

  assert.equal(sanitizedDoc.id, 'doc-123-');
  assert.equal(sanitizedDoc.ownerId, 'user_uid_1');
  assert.equal(sanitizedDoc.clientId, '');
  assert.equal((sanitizedDoc.title as string).length, 300);
  assert.equal('extraUnknownField' in sanitizedDoc, false);
  assert.equal('undefField' in sanitizedDoc, false);

  const att = sanitizedDoc.attachment as {name: string; dataUrl: string};
  assert.equal(att.name, 'manual.pdf');
  assert.equal(att.dataUrl, '');
  assert.match(sanitizedDoc.contentText as string, /source link preserved/i);
  assert.ok(JSON.stringify(sanitizedDoc).length < MAX_FIRESTORE_DOC_BYTES);

  const seedLike = {
    schemaVersion: 1,
    exportedAt: '2026-11-28T00:00:00Z',
    clients: [
      {
        id: 'c1',
        readableId: 'CLIENT-0001',
        businessName: 'NXGN Entertainment',
        businessCategory: 'Gaming',
        address: '',
        city: 'Edgewater',
        state: 'NJ',
        zipCode: '',
        country: 'USA',
        primaryContact: '',
        contactPhone: '',
        email: '',
        notes: '',
        active: true,
        archived: false,
        createdAt: '2026-11-28T00:00:00Z',
        updatedAt: '2026-11-28T00:00:00Z',
      },
    ],
    stations: [],
    assetModels: [],
    assets: [],
    incidents: [
      baseIncident({
        id: 'i1',
        status: 'New',
        isDraftDiscovery: true,
        createdAt: '2026-11-28T00:00:00Z',
        updatedAt: '2026-11-28T00:00:00Z',
        checklist: [{id: 's1', instruction: 'Test', sourceLabel: 'Mfg', completed: false, observation: ''}],
      }),
    ],
    workOrders: [],
    journalEntries: [],
    maintenanceSchedules: [],
    documents: [
      {
        id: 'd1',
        readableId: 'DOC-0001',
        clientId: 'c1',
        assetId: '',
        incidentId: 'i1',
        workOrderId: '',
        title: 'Heusinkveld',
        category: 'Manufacturer Support Email' as const,
        manufacturer: 'Heusinkveld',
        description: '',
        contentText: 'notes',
        archived: false,
        createdAt: '2026-11-28T00:00:00Z',
        updatedAt: '2026-11-28T00:00:00Z',
      },
    ],
    aiConversations: [],
    settings: {
      id: 'app-settings',
      technicianName: 'Lead Technician',
      businessName: 'Sakinah Systems',
      contactEmail: '',
      contactPhone: '',
      defaultClientId: 'c1',
      timeZone: 'America/New_York',
      dateFormat: 'MM/DD/YYYY' as const,
      theme: 'dark' as const,
      pinEnabled: false,
      pinHash: '',
      aiIncludeContext: true,
    },
  };

  assert.equal(isUntouchedInitialSeed(seedLike), true);
  assert.equal(isUntouchedInitialSeed({...seedLike, assets: [baseAsset()]}), false);
  assert.equal(
    isUntouchedInitialSeed({
      ...seedLike,
      clients: [{...seedLike.clients[0], updatedAt: '2026-11-28T01:00:00Z'}],
    }),
    false
  );

  const {unifyUntouchedSeedWithRemote} = await import('../db/firestoreSanitizer');
  const phoneLocalWithAssets = {
    ...seedLike,
    assets: [baseAsset({id: 'phone-asset-1', clientId: 'c1'})],
    workOrders: [
      {
        id: 'wo-phone-1',
        readableId: 'WO-0001',
        clientId: 'c1',
        incidentId: 'i1',
        incidentIds: ['i1'],
        assetId: 'phone-asset-1',
        title: 'Phone test WO',
        description: '',
        reportedProblem: '',
        priority: 'High' as const,
        assignedTechnician: 'Tech',
        serviceType: 'Troubleshooting' as const,
        status: 'Draft' as const,
        startedAt: '',
        endedAt: '',
        timerRunningSince: '',
        accumulatedSeconds: 0,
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
        createdAt: '2026-11-28T00:00:00Z',
        updatedAt: '2026-11-28T00:00:00Z',
      },
    ],
  };
  const remoteClient = {...seedLike.clients[0], id: 'pc-client-uuid'};
  const remoteInc = baseIncident({id: 'pc-inc-uuid', isDraftDiscovery: true});
  const remoteDoc = {...seedLike.documents[0], id: 'pc-doc-uuid'};

  const unified = unifyUntouchedSeedWithRemote(
    phoneLocalWithAssets,
    [remoteClient],
    [remoteInc],
    [remoteDoc]
  );

  assert.equal(unified.clients.length, 0);
  assert.equal(unified.assets[0].clientId, 'pc-client-uuid');
  assert.equal(unified.workOrders[0].clientId, 'pc-client-uuid');
  assert.equal(unified.workOrders[0].incidentId, 'pc-inc-uuid');
  assert.deepEqual(unified.workOrders[0].incidentIds, ['pc-inc-uuid']);
  assert.equal(unified.settings.defaultClientId, 'pc-client-uuid');
});

test('removeIncidentAndUnlinkReferences removes target issue and unlinks work orders, journals, and documents', () => {
  const payload = {
    schemaVersion: 1,
    exportedAt: '2026-11-28T00:00:00Z',
    clients: [],
    stations: [],
    assetModels: [],
    assets: [],
    incidents: [baseIncident({id: 'inc-dup'}), baseIncident({id: 'inc-keep', readableId: 'INC-0002'})],
    workOrders: [
      {
        id: 'wo-1',
        readableId: 'WO-0001',
        clientId: 'c1',
        incidentId: 'inc-dup',
        incidentIds: ['inc-dup', 'inc-keep'],
        assetId: 'a1',
        title: 'Multi-issue WO',
        description: '',
        reportedProblem: '',
        priority: 'High' as const,
        assignedTechnician: 'Tech',
        serviceType: 'Troubleshooting' as const,
        status: 'In Progress' as const,
        startedAt: '',
        endedAt: '',
        timerRunningSince: '',
        accumulatedSeconds: 0,
        diagnosticActivitiesSummary: '',
        actionsPerformed: '',
        partsUsed: '',
        testResults: '',
        finalResolution: '',
        outstandingRecommendations: '',
        internalNotes: '',
        clientFacingNotes: '',
        tasks: [
          {id: 't1', title: 'Task 1', incidentId: 'inc-dup', status: 'Pending' as const, notes: '', resolutionNote: ''},
          {id: 't2', title: 'Task 2', incidentId: 'inc-keep', status: 'Resolved' as const, notes: '', resolutionNote: ''},
        ],
        activities: [
          {
            id: 'act-1',
            readableId: 'ACT-0001',
            workOrderId: 'wo-1',
            assetId: 'a1',
            incidentId: 'inc-dup',
            category: 'Inspection' as const,
            description: 'Checked',
            timestamp: '2026-11-28T00:00:00Z',
            durationMinutes: 5,
            observation: '',
            result: '',
          },
        ],
        attachments: [],
        completedAt: '',
        archived: false,
        createdAt: '2026-11-28T00:00:00Z',
        updatedAt: '2026-11-28T00:00:00Z',
      },
    ],
    journalEntries: [
      {
        id: 'j1',
        readableId: 'VISIT-0001',
        clientId: 'c1',
        visitDate: '2026-11-28',
        visitType: 'Onsite Support' as const,
        arrivalTime: '',
        departureTime: '',
        totalOnsiteMinutes: 30,
        generalActivities: '',
        equipmentInspected: [],
        incidentsInvestigated: ['inc-dup', 'inc-keep'],
        workOrdersCompleted: [],
        observations: '',
        followUpRequirements: '',
        photos: [],
        archived: false,
        createdAt: '2026-11-28T00:00:00Z',
        updatedAt: '2026-11-28T00:00:00Z',
      },
    ],
    maintenanceSchedules: [],
    documents: [
      {
        id: 'doc-1',
        readableId: 'DOC-0001',
        clientId: 'c1',
        assetId: '',
        incidentId: 'inc-dup',
        workOrderId: '',
        title: 'Doc',
        category: 'Other' as const,
        manufacturer: '',
        description: '',
        contentText: '',
        archived: false,
        createdAt: '2026-11-28T00:00:00Z',
        updatedAt: '2026-11-28T00:00:00Z',
      },
    ],
    aiConversations: [],
    settings: {
      id: 'app-settings',
      technicianName: 'Tech',
      businessName: 'Biz',
      contactEmail: '',
      contactPhone: '',
      defaultClientId: 'c1',
      timeZone: 'America/New_York',
      dateFormat: 'MM/DD/YYYY' as const,
      theme: 'dark' as const,
      pinEnabled: false,
      pinHash: '',
      aiIncludeContext: true,
    },
  };

  const {nextDb, updatedWorkOrders, updatedJournals, updatedDocuments} =
    removeIncidentAndUnlinkReferences(payload, 'inc-dup', '2026-11-28T01:00:00Z');

  assert.deepEqual(nextDb.incidents.map((i) => i.id), ['inc-keep']);
  assert.equal(updatedWorkOrders.length, 1);
  assert.equal(updatedWorkOrders[0].incidentId, 'inc-keep');
  assert.deepEqual(updatedWorkOrders[0].incidentIds, ['inc-keep']);
  assert.equal(updatedWorkOrders[0].tasks?.[0].incidentId, undefined);
  assert.equal(updatedWorkOrders[0].tasks?.[1].incidentId, 'inc-keep');
  assert.equal(updatedWorkOrders[0].activities[0].incidentId, undefined);
  assert.equal(updatedJournals.length, 1);
  assert.deepEqual(updatedJournals[0].incidentsInvestigated, ['inc-keep']);
  assert.equal(updatedDocuments.length, 1);
  assert.equal(updatedDocuments[0].incidentId, '');
});

test('manual onsite time helpers convert hours/minutes, split seconds, and validate arrival/departure ranges', () => {
  assert.equal(computeManualOnsiteSeconds(1, 30), 5400);
  assert.equal(computeManualOnsiteSeconds(0, 90), 5400);
  assert.equal(computeManualOnsiteSeconds(-2, -15), 0);

  assert.deepEqual(splitSecondsToHoursMinutes(5400), {hours: 1, minutes: 30});
  assert.deepEqual(splitSecondsToHoursMinutes(0), {hours: 0, minutes: 0});

  assert.equal(
    computeDurationSecondsBetween('2026-11-28T09:15', '2026-11-28T11:00'),
    6300
  );
  assert.equal(
    computeDurationSecondsBetween('2026-11-28T11:00', '2026-11-28T09:15'),
    null
  );
  assert.equal(computeDurationSecondsBetween('', '2026-11-28T11:00'), null);
});

test('getAssetAuditIssues identifies missing serial, make/model, station, unknown status, and network info', () => {
  const incompletePc = baseAsset({
    id: 'pc-audit',
    category: 'Gaming PCs',
    manufacturer: '',
    model: '',
    serialNumber: '',
    stationName: '',
    stationId: '',
    ipAddress: '',
    macAddress: '',
    status: 'Unknown',
  });
  assert.deepEqual(getAssetAuditIssues(incompletePc), [
    'Missing Serial #',
    'Missing Make/Model',
    'Unassigned Station',
    'Status Unknown',
    'Missing IP / MAC',
  ]);

  const completePeripheral = baseAsset({
    id: 'pedals-ok',
    category: 'Pedals',
    manufacturer: 'Heusinkveld',
    model: 'Sprint',
    serialNumber: 'SN-12345',
    stationName: 'Sim Bay 01',
    ipAddress: '',
    macAddress: '',
    status: 'Operational',
  });
  assert.deepEqual(getAssetAuditIssues(completePeripheral), []);
});

test('deriveStationsToBackfill creates normalized STN records from stationName without duplicating existing stations', () => {
  const existingStation: Station = {
    id: 'stn-1',
    readableId: 'STN-0001',
    clientId: 'c1',
    name: 'Sim Station 01',
    zone: 'Sim Floor',
    stationType: 'Racing Simulator',
    powerNetworkNotes: '',
    notes: '',
    archived: false,
    createdAt: '2026-11-01T10:00:00Z',
    updatedAt: '2026-11-01T10:00:00Z',
  };

  const assets = [
    baseAsset({id: 'a1', clientId: 'c1', stationName: 'sim station 01'}),
    baseAsset({id: 'a2', clientId: 'c1', stationName: 'VR Arena Bay 01', location: 'VR Zone'}),
    baseAsset({id: 'a3', clientId: 'c1', stationName: 'VR Arena Bay 01', location: 'VR Zone'}),
    baseAsset({id: 'a4', clientId: 'c1', stationName: ''}),
  ];

  const {newStations, updatedAssets} = deriveStationsToBackfill(
    [existingStation],
    assets,
    '2026-12-01T10:00:00Z'
  );

  assert.equal(newStations.length, 1);
  assert.equal(newStations[0].readableId, 'STN-0002');
  assert.equal(newStations[0].name, 'VR Arena Bay 01');
  assert.equal(newStations[0].zone, 'VR Zone');

  assert.equal(updatedAssets.length, 3);
  assert.equal(updatedAssets[0].stationId, 'stn-1');
  assert.equal(updatedAssets[0].stationName, 'Sim Station 01');
  assert.equal(updatedAssets[1].stationId, newStations[0].id);
  assert.equal(updatedAssets[2].stationId, newStations[0].id);
});

test('buildClonedStationBundle clones station hardware specs while clearing unit-unique serials/IPs/tags', () => {
  const sourceStation: Station = {
    id: 'stn-1',
    readableId: 'STN-0001',
    clientId: 'c1',
    name: 'Sim Bay 01',
    zone: 'Zone A',
    stationType: 'Racing Sim',
    powerNetworkNotes: '20A circuit',
    notes: 'Standard rig layout',
    archived: false,
    createdAt: '2026-11-01T10:00:00Z',
    updatedAt: '2026-11-01T10:00:00Z',
  };
  const sourceAssets = [
    baseAsset({
      id: 'a1',
      readableId: 'ASSET-0001',
      assetTag: 'BAY1-PC',
      serialNumber: 'SN-UNIQUE-1',
      ipAddress: '10.0.1.10',
      macAddress: 'AA:BB:CC:00:00:01',
      manufacturer: 'Custom',
      model: 'RTX-4080',
      status: 'Retired',
    }),
  ];

  const bundle = buildClonedStationBundle({
    sourceAssets,
    existingStations: [sourceStation],
    existingAssets: sourceAssets,
    clientId: 'c1',
    targetName: 'Sim Bay 02',
    targetZone: 'Zone B',
    sourceStation,
    nowIso: '2026-12-01T12:00:00Z',
  });

  assert.equal(bundle.station.readableId, 'STN-0002');
  assert.equal(bundle.station.name, 'Sim Bay 02');
  assert.equal(bundle.station.zone, 'Zone B');
  assert.equal(bundle.station.stationType, 'Racing Sim');

  assert.equal(bundle.assets.length, 1);
  assert.equal(bundle.assets[0].readableId, 'ASSET-0002');
  assert.equal(bundle.assets[0].stationId, bundle.station.id);
  assert.equal(bundle.assets[0].stationName, 'Sim Bay 02');
  assert.equal(bundle.assets[0].location, 'Zone B');
  assert.equal(bundle.assets[0].manufacturer, 'Custom');
  assert.equal(bundle.assets[0].model, 'RTX-4080');
  assert.equal(bundle.assets[0].assetTag, '');
  assert.equal(bundle.assets[0].serialNumber, '');
  assert.equal(bundle.assets[0].ipAddress, '');
  assert.equal(bundle.assets[0].macAddress, '');
  assert.equal(bundle.assets[0].status, 'Operational');
});

test('calculateStationHealth preserves explicit Station records even when empty and merges linked assets', () => {
  const emptyStation: Station = {
    id: 'stn-empty',
    readableId: 'STN-0002',
    clientId: 'c1',
    name: 'Bay 02 (Empty)',
    zone: 'South Wing',
    stationType: 'VR Arena',
    powerNetworkNotes: '',
    notes: '',
    archived: false,
    createdAt: '2026-11-01T10:00:00Z',
    updatedAt: '2026-11-01T10:00:00Z',
  };
  const activeStation: Station = {
    id: 'stn-1',
    readableId: 'STN-0001',
    clientId: 'c1',
    name: 'Bay 01',
    zone: 'Main Floor',
    stationType: 'Racing Sim',
    powerNetworkNotes: '',
    notes: '',
    archived: false,
    createdAt: '2026-11-01T10:00:00Z',
    updatedAt: '2026-11-01T10:00:00Z',
  };

  const summary = calculateStationHealth(
    [baseAsset({id: 'a1', stationId: 'stn-1', stationName: 'Bay 01', status: 'Operational'})],
    [],
    [emptyStation, activeStation]
  );

  assert.equal(summary.length, 2);
  assert.equal(summary[0].stationName, 'Bay 01');
  assert.equal(summary[0].assetCount, 1);
  assert.equal(summary[0].overallStatus, 'Operational');
  assert.equal(summary[1].stationName, 'Bay 02 (Empty)');
  assert.equal(summary[1].assetCount, 0);
  assert.equal(summary[1].overallStatus, 'Unknown');
});

test('validateBackupPayload counts stations and assetModels cleanly including legacy backups', () => {
  const modern = validateBackupPayload({
    schemaVersion: 2,
    clients: [{id: 'c1'}],
    stations: [{id: 's1'}, {id: 's2'}],
    assetModels: [{id: 'm1'}],
    assets: [{id: 'a1'}],
  });
  assert.equal(modern.valid, true);
  assert.equal(modern.summary?.stations, 2);
  assert.equal(modern.summary?.assetModels, 1);

  const legacy = validateBackupPayload({
    schemaVersion: 1,
    clients: [{id: 'c1'}],
    assets: [],
  });
  assert.equal(legacy.valid, true);
  assert.equal(legacy.summary?.stations, 0);
  assert.equal(legacy.summary?.assetModels, 0);
});

test('sanitizeRecordForFirestore sanitizes stations, assetModels, asset stationId/modelId, and settings colorPalette', async () => {
  const {sanitizeRecordForFirestore} = await import('../db/firestoreSanitizer');

  const st = sanitizeRecordForFirestore(
    'stations',
    {
      id: 'stn 1',
      readableId: 'STN-0001',
      clientId: 'c1',
      name: 'Sim Bay 01',
      zone: 'Main Floor',
      stationType: 'Racing Sim',
      powerNetworkNotes: '20A breaker',
      notes: '',
      archived: false,
    },
    'uid-1',
    new Set(['c1'])
  );
  assert.equal(st.id, 'stn-1');
  assert.equal(st.clientId, 'c1');
  assert.equal(st.name, 'Sim Bay 01');

  const mdl = sanitizeRecordForFirestore(
    'assetModels',
    {
      id: 'mdl 1',
      readableId: 'MDL-0001',
      name: 'Standard Sim PC',
      category: 'Gaming PCs',
      manufacturer: 'Custom',
      model: 'RTX 4080',
      operatingSystem: 'Windows 11',
      specs: '64GB RAM',
      archived: false,
    },
    'uid-1'
  );
  assert.equal(mdl.id, 'mdl-1');
  assert.equal(mdl.name, 'Standard Sim PC');

  const asset = sanitizeRecordForFirestore(
    'assets',
    {
      id: 'a1',
      readableId: 'ASSET-0001',
      clientId: 'c1',
      name: 'Bay 1 PC',
      category: 'Gaming PCs',
      stationId: 'stn-1',
      modelId: 'mdl-1',
      status: 'Operational',
    },
    'uid-1',
    new Set(['c1'])
  );
  assert.equal(asset.stationId, 'stn-1');
  assert.equal(asset.modelId, 'mdl-1');

  const validPaletteSettings = sanitizeRecordForFirestore(
    'settings',
    {id: 'app-settings', theme: 'light', colorPalette: 'slate'},
    'uid-1'
  );
  assert.equal(validPaletteSettings.colorPalette, 'slate');
  assert.equal(validPaletteSettings.theme, 'light');

  const invalidPaletteSettings = sanitizeRecordForFirestore(
    'settings',
    {id: 'app-settings', theme: 'dark', colorPalette: 'unknown-theme'},
    'uid-1'
  );
  assert.equal(invalidPaletteSettings.colorPalette, 'sakinah');
});

test('deduplicateStations keeps asset-linked station, merges metadata, removes empty duplicate, and preserves distinct clients', () => {
  const emptyEarlier: Station = {
    id: 'stn-phone-empty',
    readableId: 'STN-0001',
    clientId: 'c1',
    name: 'Sim Station 01',
    zone: 'Bay 1',
    stationType: '',
    powerNetworkNotes: '20A circuit',
    notes: '',
    archived: false,
    createdAt: '2026-11-01T10:00:00Z',
    updatedAt: '2026-11-01T10:00:00Z',
  };
  const assetBearingLater: Station = {
    id: 'stn-pc-full',
    readableId: 'STN-0002',
    clientId: 'c1',
    name: 'sim station 01 ',
    zone: '',
    stationType: 'Racing Sim',
    powerNetworkNotes: '',
    notes: 'Primary rig',
    archived: false,
    createdAt: '2026-11-02T10:00:00Z',
    updatedAt: '2026-11-02T10:00:00Z',
  };
  const otherClientStation: Station = {
    id: 'stn-other-client',
    readableId: 'STN-0003',
    clientId: 'c2',
    name: 'Sim Station 01',
    zone: 'Annex',
    stationType: 'Racing Sim',
    powerNetworkNotes: '',
    notes: '',
    archived: false,
    createdAt: '2026-11-03T10:00:00Z',
    updatedAt: '2026-11-03T10:00:00Z',
  };

  const assets = [
    baseAsset({id: 'a1', clientId: 'c1', stationId: 'stn-pc-full', stationName: 'sim station 01'}),
    baseAsset({id: 'a2', clientId: 'c1', stationId: 'stn-pc-full', stationName: 'sim station 01'}),
    baseAsset({id: 'a3', clientId: 'c2', stationId: 'stn-other-client', stationName: 'Sim Station 01'}),
  ];

  const res = deduplicateStations(
    [emptyEarlier, assetBearingLater, otherClientStation],
    assets,
    '2026-12-01T12:00:00Z'
  );

  assert.equal(res.dedupedStations.length, 2);
  assert.deepEqual(res.removedStationIds, ['stn-phone-empty']);
  const c1Winner = res.dedupedStations.find((s) => s.clientId === 'c1');
  assert.ok(c1Winner);
  assert.equal(c1Winner.id, 'stn-pc-full');
  assert.equal(c1Winner.zone, 'Bay 1');
  assert.equal(c1Winner.powerNetworkNotes, '20A circuit');
  assert.equal(c1Winner.stationType, 'Racing Sim');
  assert.equal(res.updatedWinnerStations.length, 1);
  assert.equal(res.mergedAssets.filter((a) => a.stationId === 'stn-pc-full').length, 2);
});

test('deriveStationsToBackfill generates identical deterministic station IDs across independent devices', () => {
  const deviceAAssets = [baseAsset({id: 'a1', clientId: 'c1', stationName: 'VR Arena 01'})];
  const deviceBAssets = [baseAsset({id: 'a1', clientId: 'c1', stationName: ' vr arena 01 '})];

  const runA = deriveStationsToBackfill([], deviceAAssets, '2026-12-01T10:00:00Z');
  const runB = deriveStationsToBackfill([], deviceBAssets, '2026-12-01T10:00:00Z');

  assert.equal(runA.newStations.length, 1);
  assert.equal(runB.newStations.length, 1);
  assert.equal(runA.newStations[0].id, runB.newStations[0].id);
  assert.match(runA.newStations[0].id, /^STN-AUTO-[0-9a-f]{16}$/);
});

test('stationGrouping groups assets by stationId and normalized stationName and formats hardware-first labels', () => {
  const stations: Station[] = [
    {
      id: 'stn-sim-1',
      readableId: 'STN-0001',
      clientId: 'c1',
      name: 'Sim Station 01',
      zone: 'Bay A',
      stationType: 'Sim Rig',
      powerNetworkNotes: '',
      notes: '',
      archived: false,
      createdAt: '2026-12-01T00:00:00Z',
      updatedAt: '2026-12-01T00:00:00Z',
    },
  ];
  const assets: Asset[] = [
    baseAsset({
      id: 'a1',
      readableId: 'ASSET-0001',
      clientId: 'c1',
      name: 'DD1 Steering Base',
      category: 'Racing Wheels',
      model: 'Podium DD1',
      stationId: 'stn-sim-1',
      stationName: 'Sim Station 01',
    }),
    baseAsset({
      id: 'a2',
      readableId: 'ASSET-0002',
      clientId: 'c1',
      name: 'Hydraulic Pedals',
      category: 'Pedals',
      model: '',
      stationId: '',
      stationName: 'sim station 01',
    }),
    baseAsset({
      id: 'a3',
      readableId: 'ASSET-0003',
      clientId: 'c1',
      name: 'Vive Pro 2',
      category: 'VR Headsets',
      model: 'Vive Pro 2',
      stationId: '',
      stationName: 'VR Zone',
    }),
    baseAsset({
      id: 'a4',
      readableId: 'ASSET-0004',
      clientId: 'c1',
      name: 'Spare Router',
      category: 'Network Equipment',
      model: 'UDM Pro',
      stationId: '',
      stationName: '',
    }),
  ];

  const grouped = buildStationAssetGroups(assets, stations, 'c1');
  assert.equal(grouped.scopedAssets.length, 4);
  assert.equal(grouped.stationsList.length, 2);
  assert.equal(grouped.stationsList[0].label, 'Sim Station 01');
  assert.equal(grouped.stationsList[0].assets.length, 2);
  assert.equal(grouped.stationsList[1].label, 'VR Zone');
  assert.equal(grouped.stationsList[1].assets.length, 1);
  assert.equal(grouped.unassignedAssets.length, 1);

  assert.equal(resolveStationKeyForAsset(assets, stations, 'a2', 'c1'), 'stn-sim-1');
  assert.equal(resolveStationKeyForAsset(assets, stations, 'a3', 'c1'), 'name:vr zone');
  assert.equal(resolveStationKeyForAsset(assets, stations, 'a4', 'c1'), 'UNASSIGNED');
  assert.equal(resolveStationKeyForAsset(assets, stations, '', 'c1'), 'ALL');

  assert.equal(
    formatAssetOptionLabel(assets[0]),
    'DD1 Steering Base — Racing Wheels (Podium DD1) · ASSET-0001'
  );
  assert.equal(
    formatAssetOptionLabel(assets[1]),
    'Hydraulic Pedals — Pedals · ASSET-0002'
  );
  assert.equal(getAssetStationLabel(assets[0], stations), 'Sim Station 01');
  assert.equal(getAssetStationLabel(assets[3], stations), '');
});

test('portal station grouping organizes equipment by stationName and formats client-friendly labels', () => {
  const portalAssets: PortalAssetSummary[] = [
    {
      id: 'pa-1',
      readableId: 'ASSET-0001',
      name: 'DD1 Steering Base',
      category: 'Racing Wheels',
      location: 'Bay 1',
      stationName: 'Sim Station 01',
      status: 'Operational',
    },
    {
      id: 'pa-2',
      readableId: 'ASSET-0002',
      name: 'Hydraulic Pedals',
      category: 'Pedals',
      location: 'Bay 1',
      stationName: 'sim station 01',
      status: 'Degraded',
    },
    {
      id: 'pa-3',
      readableId: 'ASSET-0003',
      name: 'Lobby Router',
      category: 'Network Equipment',
      location: 'Front Desk',
      stationName: '',
      status: 'Operational',
    },
  ];

  const grouped = buildPortalStationGroups(portalAssets);
  assert.equal(grouped.allAssets.length, 3);
  assert.equal(grouped.stationsList.length, 1);
  assert.equal(grouped.stationsList[0].label, 'Sim Station 01');
  assert.equal(grouped.stationsList[0].assets.length, 2);
  assert.equal(grouped.otherAssets.length, 1);

  assert.equal(resolvePortalStationKeyForAsset(portalAssets, 'pa-2'), 'name:sim station 01');
  assert.equal(resolvePortalStationKeyForAsset(portalAssets, 'pa-3'), 'UNASSIGNED');
  assert.equal(resolvePortalStationKeyForAsset(portalAssets, ''), 'ALL');

  assert.equal(
    formatPortalAssetOptionLabel(portalAssets[0]),
    'DD1 Steering Base (Racing Wheels)'
  );
  assert.equal(getPortalAssetStationLabel(portalAssets, 'pa-1'), 'Sim Station 01');
  assert.equal(getPortalAssetStationLabel(portalAssets, 'pa-3'), 'Front Desk');
});


