import type {
  AIConversation,
  AppDatabasePayload,
  AppSettings,
  Asset,
  AssetModel,
  AttachmentRef,
  Client,
  ColorPaletteId,
  Incident,
  MaintenanceSchedule,
  Station,
  TechnicalDocument,
  TechnicianJournalEntry,
  WorkOrder,
} from '../types/ops';

export type SyncCollectionName =
  | 'clients'
  | 'stations'
  | 'assetModels'
  | 'assets'
  | 'incidents'
  | 'workOrders'
  | 'journalEntries'
  | 'maintenanceSchedules'
  | 'documents'
  | 'aiConversations'
  | 'settings';

export const MAX_FIRESTORE_DOC_BYTES = 750_000;

export const ALLOWED_MUTABLE_KEYS: Record<SyncCollectionName, string[]> = {
  clients: [
    'businessName',
    'businessCategory',
    'address',
    'city',
    'state',
    'zipCode',
    'country',
    'primaryContact',
    'contactPhone',
    'email',
    'notes',
    'active',
    'archived',
    'updatedAt',
  ],
  stations: [
    'clientId',
    'name',
    'zone',
    'stationType',
    'powerNetworkNotes',
    'notes',
    'archived',
    'updatedAt',
  ],
  assetModels: [
    'name',
    'category',
    'manufacturer',
    'model',
    'operatingSystem',
    'specs',
    'troubleshootingGuide',
    'archived',
    'updatedAt',
  ],
  assets: [
    'assetTag',
    'clientId',
    'name',
    'category',
    'manufacturer',
    'model',
    'serialNumber',
    'location',
    'stationName',
    'stationId',
    'modelId',
    'parentAssetId',
    'purchaseDate',
    'installDate',
    'warrantyExpiry',
    'operatingSystem',
    'softwareVersion',
    'firmwareVersion',
    'ipAddress',
    'macAddress',
    'specs',
    'status',
    'notes',
    'photos',
    'troubleshootingGuide',
    'archived',
    'updatedAt',
  ],
  incidents: [
    'clientId',
    'assetId',
    'title',
    'description',
    'reportedBy',
    'reportedAt',
    'detectedAt',
    'severity',
    'customerImpact',
    'symptoms',
    'diagnosticFindings',
    'suspectedCause',
    'confirmedRootCause',
    'rootCauseConfidence',
    'resolution',
    'recoveredAt',
    'status',
    'closureNotes',
    'checklist',
    'timeline',
    'attachments',
    'isDraftDiscovery',
    'archived',
    'updatedAt',
  ],
  workOrders: [
    'clientId',
    'incidentId',
    'incidentIds',
    'assetId',
    'title',
    'description',
    'reportedProblem',
    'priority',
    'assignedTechnician',
    'serviceType',
    'status',
    'startedAt',
    'endedAt',
    'timerRunningSince',
    'accumulatedSeconds',
    'diagnosticActivitiesSummary',
    'actionsPerformed',
    'partsUsed',
    'testResults',
    'finalResolution',
    'outstandingRecommendations',
    'internalNotes',
    'clientFacingNotes',
    'tasks',
    'activities',
    'attachments',
    'completedAt',
    'archived',
    'updatedAt',
  ],
  journalEntries: [
    'clientId',
    'visitDate',
    'visitType',
    'arrivalTime',
    'departureTime',
    'totalOnsiteMinutes',
    'generalActivities',
    'equipmentInspected',
    'incidentsInvestigated',
    'workOrdersCompleted',
    'observations',
    'followUpRequirements',
    'photos',
    'archived',
    'updatedAt',
  ],
  maintenanceSchedules: [
    'clientId',
    'assetId',
    'maintenanceType',
    'description',
    'frequency',
    'customDays',
    'lastCompletedDate',
    'nextDueDate',
    'checklist',
    'technicianNotes',
    'status',
    'archived',
    'updatedAt',
  ],
  documents: [
    'clientId',
    'assetId',
    'incidentId',
    'workOrderId',
    'title',
    'category',
    'manufacturer',
    'description',
    'contentText',
    'sourceUrl',
    'attachment',
    'isUnverifiedReference',
    'archived',
    'updatedAt',
  ],
  aiConversations: ['title', 'clientId', 'messages', 'updatedAt'],
  settings: [
    'technicianName',
    'businessName',
    'contactEmail',
    'contactPhone',
    'defaultClientId',
    'timeZone',
    'dateFormat',
    'theme',
    'colorPalette',
    'pinEnabled',
    'pinHash',
    'aiIncludeContext',
    'updatedAt',
  ],
};

function clampStr(val: unknown, maxLen: number, fallback = ''): string {
  const s = typeof val === 'string' ? val : fallback;
  return s.length > maxLen ? s.slice(0, maxLen) : s;
}

function clampNonEmpty(val: unknown, maxLen: number, fallback: string): string {
  const s = clampStr(val, maxLen, fallback).trim();
  return s.length >= 1 ? s : fallback.slice(0, maxLen);
}

export function sanitizeFirestoreId(raw: unknown, fallback = 'record'): string {
  const base = typeof raw === 'string' ? raw.trim() : '';
  const cleaned = base.replace(/[^a-zA-Z0-9_\-]/g, '-').slice(0, 128);
  return cleaned.length >= 1 ? cleaned : fallback;
}

function stripUndefinedDeep<T>(value: T): T {
  if (Array.isArray(value)) {
    return value.map((item) => stripUndefinedDeep(item)) as unknown as T;
  }
  if (value && typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (v !== undefined) {
        out[k] = stripUndefinedDeep(v);
      }
    }
    return out as T;
  }
  return value;
}

function sanitizeAttachments(list: unknown, maxCount = 10): AttachmentRef[] {
  if (!Array.isArray(list)) return [];
  return list
    .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === 'object'))
    .slice(0, maxCount)
    .map((item) => ({
      id: sanitizeFirestoreId(item.id, 'att'),
      name: clampStr(item.name, 240, 'attachment'),
      mimeType: clampStr(item.mimeType, 120, 'application/octet-stream'),
      dataUrl: typeof item.dataUrl === 'string' ? item.dataUrl : '',
      addedAt: clampStr(item.addedAt, 64, ''),
    }));
}

function estimateJsonBytes(obj: unknown): number {
  const str = JSON.stringify(obj);
  if (typeof TextEncoder !== 'undefined') {
    return new TextEncoder().encode(str).length;
  }
  return str.length;
}

function enforcePayloadByteCap(
  collectionName: SyncCollectionName,
  payload: Record<string, unknown>
): Record<string, unknown> {
  if (estimateJsonBytes(payload) <= MAX_FIRESTORE_DOC_BYTES) {
    return payload;
  }

  const copy: Record<string, unknown> = {...payload};

  if (collectionName === 'documents' && copy.attachment && typeof copy.attachment === 'object') {
    const att = {...(copy.attachment as Record<string, unknown>)};
    if (typeof att.dataUrl === 'string' && att.dataUrl.length > 0) {
      att.dataUrl = '';
      copy.attachment = att;
      const existingContent = typeof copy.contentText === 'string' ? copy.contentText : '';
      const hasUrl = typeof copy.sourceUrl === 'string' && copy.sourceUrl.length > 0;
      const note = `\n\n[Large attachment "${typeof att.name === 'string' ? att.name : 'file'}" stored on original device${
        hasUrl ? '; source link preserved for download.' : '.'
      }]`;
      if (!existingContent.includes('[Large attachment')) {
        copy.contentText = clampStr(existingContent + note, 50000);
      }
    }
  }

  for (const arrayField of ['photos', 'attachments'] as const) {
    if (Array.isArray(copy[arrayField]) && estimateJsonBytes(copy) > MAX_FIRESTORE_DOC_BYTES) {
      const items = (copy[arrayField] as AttachmentRef[]).map((item) => ({...item}));
      // Strip largest dataUrls first until within budget
      const indicesBySize = items
        .map((item, idx) => ({idx, len: (item.dataUrl || '').length}))
        .sort((a, b) => b.len - a.len);
      for (const entry of indicesBySize) {
        if (estimateJsonBytes({...copy, [arrayField]: items}) <= MAX_FIRESTORE_DOC_BYTES) break;
        items[entry.idx].dataUrl = '';
      }
      copy[arrayField] = items;
    }
  }

  return copy;
}

export function sanitizeRecordForFirestore(
  collectionName: SyncCollectionName,
  rawRecord: unknown,
  ownerId: string,
  validClientIds?: Set<string>
): Record<string, unknown> {
  const rec = (rawRecord && typeof rawRecord === 'object' ? rawRecord : {}) as Record<string, unknown>;
  const safeOwnerId = sanitizeFirestoreId(ownerId, 'owner');
  const safeId = sanitizeFirestoreId(rec.id, 'record');

  const resolveClientId = (cid: unknown): string => {
    const s = clampStr(cid, 128, '');
    if (!s) return '';
    const cleaned = sanitizeFirestoreId(s, '');
    if (validClientIds && !validClientIds.has(cleaned)) {
      return '';
    }
    return cleaned;
  };

  let out: Record<string, unknown>;

  switch (collectionName) {
    case 'clients': {
      const c = rec as Partial<Client>;
      out = {
        id: safeId,
        ownerId: safeOwnerId,
        readableId: clampNonEmpty(c.readableId, 32, 'CLIENT-0001'),
        businessName: clampNonEmpty(c.businessName, 200, 'Untitled Client'),
        businessCategory: clampStr(c.businessCategory, 200),
        address: clampStr(c.address, 400),
        city: clampStr(c.city, 120),
        state: clampStr(c.state, 120),
        zipCode: clampStr(c.zipCode, 32),
        country: clampStr(c.country, 120),
        primaryContact: clampStr(c.primaryContact, 200),
        contactPhone: clampStr(c.contactPhone, 64),
        email: clampStr(c.email, 320),
        notes: clampStr(c.notes, 10000),
        active: typeof c.active === 'boolean' ? c.active : true,
        archived: Boolean(c.archived),
      };
      break;
    }

    case 'stations': {
      const st = rec as Partial<Station>;
      out = {
        id: safeId,
        ownerId: safeOwnerId,
        readableId: clampNonEmpty(st.readableId, 32, 'STN-0001'),
        clientId: resolveClientId(st.clientId),
        name: clampNonEmpty(st.name, 200, 'Untitled Station'),
        zone: clampStr(st.zone, 200),
        stationType: clampStr(st.stationType, 200),
        powerNetworkNotes: clampStr(st.powerNetworkNotes, 5000),
        notes: clampStr(st.notes, 15000),
        archived: Boolean(st.archived),
      };
      break;
    }

    case 'assetModels': {
      const mdl = rec as Partial<AssetModel>;
      const guide = Array.isArray(mdl.troubleshootingGuide)
        ? mdl.troubleshootingGuide
            .filter((g) => Boolean(g && typeof g === 'object'))
            .slice(0, 30)
            .map((g) => ({
              id: sanitizeFirestoreId(g.id, 'step'),
              instruction: clampStr(g.instruction, 1000),
              sourceLabel: clampStr(g.sourceLabel, 240),
              completed: Boolean(g.completed),
              observation: clampStr(g.observation, 2000),
            }))
        : [];
      out = {
        id: safeId,
        ownerId: safeOwnerId,
        readableId: clampNonEmpty(mdl.readableId, 32, 'MDL-0001'),
        name: clampNonEmpty(mdl.name, 240, 'Untitled Hardware Model'),
        category: clampNonEmpty(mdl.category, 80, 'Other Equipment'),
        manufacturer: clampStr(mdl.manufacturer, 200),
        model: clampStr(mdl.model, 200),
        operatingSystem: clampStr(mdl.operatingSystem, 200),
        specs: clampStr(mdl.specs, 15000),
        troubleshootingGuide: guide,
        archived: Boolean(mdl.archived),
      };
      break;
    }

    case 'assets': {
      const a = rec as Partial<Asset>;
      const allowedStatuses = [
        'Operational',
        'Degraded',
        'Offline',
        'Under Maintenance',
        'Retired',
        'Unknown',
      ];
      const guide = Array.isArray(a.troubleshootingGuide)
        ? a.troubleshootingGuide
            .filter((g) => Boolean(g && typeof g === 'object'))
            .slice(0, 30)
            .map((g) => ({
              id: sanitizeFirestoreId(g.id, 'step'),
              instruction: clampStr(g.instruction, 1000),
              sourceLabel: clampStr(g.sourceLabel, 240),
              completed: Boolean(g.completed),
              observation: clampStr(g.observation, 2000),
            }))
        : [];
      out = {
        id: safeId,
        ownerId: safeOwnerId,
        readableId: clampNonEmpty(a.readableId, 32, 'ASSET-0001'),
        assetTag: clampStr(a.assetTag, 120),
        clientId: resolveClientId(a.clientId),
        name: clampNonEmpty(a.name, 240, 'Untitled Equipment'),
        category: clampNonEmpty(a.category, 80, 'Other Equipment'),
        manufacturer: clampStr(a.manufacturer, 200),
        model: clampStr(a.model, 200),
        serialNumber: clampStr(a.serialNumber, 200),
        location: clampStr(a.location, 240),
        stationName: clampStr(a.stationName, 200),
        stationId: clampStr(a.stationId, 128),
        modelId: clampStr(a.modelId, 128),
        parentAssetId: clampStr(a.parentAssetId, 128),
        purchaseDate: clampStr(a.purchaseDate, 40),
        installDate: clampStr(a.installDate, 40),
        warrantyExpiry: clampStr(a.warrantyExpiry, 40),
        operatingSystem: clampStr(a.operatingSystem, 200),
        softwareVersion: clampStr(a.softwareVersion, 200),
        firmwareVersion: clampStr(a.firmwareVersion, 200),
        ipAddress: clampStr(a.ipAddress, 100),
        macAddress: clampStr(a.macAddress, 100),
        specs: clampStr(a.specs, 15000),
        status: allowedStatuses.includes(String(a.status)) ? a.status : 'Unknown',
        notes: clampStr(a.notes, 15000),
        photos: sanitizeAttachments(a.photos, 10),
        troubleshootingGuide: guide,
        archived: Boolean(a.archived),
      };
      break;
    }

    case 'incidents': {
      const inc = rec as Partial<Incident>;
      const severities = ['Critical', 'High', 'Medium', 'Low'];
      const confidences = ['Unverified', 'Suspected', 'Likely', 'Confirmed'];
      const statuses = ['New', 'Investigating', 'Monitoring', 'Resolved', 'Closed'];
      const checklist = Array.isArray(inc.checklist)
        ? inc.checklist
            .filter((s) => Boolean(s && typeof s === 'object'))
            .slice(0, 30)
            .map((s) => ({
              id: sanitizeFirestoreId(s.id, 'step'),
              instruction: clampStr(s.instruction, 1000),
              sourceLabel: clampStr(s.sourceLabel, 240),
              completed: Boolean(s.completed),
              observation: clampStr(s.observation, 2000),
            }))
        : [];
      const timeline = Array.isArray(inc.timeline)
        ? inc.timeline
            .filter((t) => Boolean(t && typeof t === 'object'))
            .slice(0, 50)
            .map((t) => ({
              id: sanitizeFirestoreId(t.id, 'tl'),
              actor: clampStr(t.actor, 160),
              previousStatus: t.previousStatus ?? null,
              newStatus: statuses.includes(String(t.newStatus)) ? t.newStatus : 'New',
              timestamp: clampStr(t.timestamp, 64),
              notes: clampStr(t.notes, 2000),
            }))
        : [];

      out = {
        id: safeId,
        ownerId: safeOwnerId,
        readableId: clampNonEmpty(inc.readableId, 32, 'INC-0001'),
        clientId: resolveClientId(inc.clientId),
        assetId: clampStr(inc.assetId, 128),
        title: clampNonEmpty(inc.title, 300, 'Untitled Issue'),
        description: clampStr(inc.description, 15000),
        reportedBy: clampStr(inc.reportedBy, 200),
        reportedAt: clampStr(inc.reportedAt, 64),
        detectedAt: clampStr(inc.detectedAt, 64),
        severity: severities.includes(String(inc.severity)) ? inc.severity : 'Medium',
        customerImpact: clampStr(inc.customerImpact, 5000),
        symptoms: clampStr(inc.symptoms, 15000),
        diagnosticFindings: clampStr(inc.diagnosticFindings, 15000),
        suspectedCause: clampStr(inc.suspectedCause, 15000),
        confirmedRootCause: clampStr(inc.confirmedRootCause, 15000),
        rootCauseConfidence: confidences.includes(String(inc.rootCauseConfidence))
          ? inc.rootCauseConfidence
          : 'Unverified',
        resolution: clampStr(inc.resolution, 15000),
        recoveredAt: clampStr(inc.recoveredAt, 64),
        status: statuses.includes(String(inc.status)) ? inc.status : 'New',
        closureNotes: clampStr(inc.closureNotes, 10000),
        checklist,
        timeline,
        attachments: sanitizeAttachments(inc.attachments, 10),
        isDraftDiscovery: Boolean(inc.isDraftDiscovery),
        archived: Boolean(inc.archived),
      };
      break;
    }

    case 'workOrders': {
      const wo = rec as Partial<WorkOrder>;
      const priorities = ['Critical', 'High', 'Medium', 'Low'];
      const statuses = ['Draft', 'Scheduled', 'In Progress', 'On Hold', 'Completed', 'Cancelled'];
      const incidentIds = Array.isArray(wo.incidentIds)
        ? wo.incidentIds
            .filter((id): id is string => typeof id === 'string' && id.trim().length > 0)
            .slice(0, 30)
            .map((id) => clampStr(id, 128))
        : [];
      const tasks = Array.isArray(wo.tasks)
        ? wo.tasks
            .filter((t) => Boolean(t && typeof t === 'object'))
            .slice(0, 40)
            .map((t) => ({
              id: sanitizeFirestoreId(t.id, 'task'),
              title: clampStr(t.title, 300),
              assetId: clampStr(t.assetId, 128),
              incidentId: clampStr(t.incidentId, 128),
              status: t.status || 'Pending',
              notes: clampStr(t.notes, 4000),
              resolutionNote: clampStr(t.resolutionNote, 4000),
              completedAt: clampStr(t.completedAt, 64),
            }))
        : [];
      const activities = Array.isArray(wo.activities)
        ? wo.activities
            .filter((a) => Boolean(a && typeof a === 'object'))
            .slice(0, 60)
            .map((a) => ({
              id: sanitizeFirestoreId(a.id, 'act'),
              readableId: clampNonEmpty(a.readableId, 32, 'ACT-0001'),
              workOrderId: safeId,
              assetId: clampStr(a.assetId, 128),
              incidentId: clampStr(a.incidentId, 128),
              taskId: clampStr(a.taskId, 128),
              category: clampNonEmpty(a.category, 80, 'Other'),
              description: clampStr(a.description, 4000),
              timestamp: clampStr(a.timestamp, 64),
              durationMinutes:
                typeof a.durationMinutes === 'number' && a.durationMinutes >= 0
                  ? a.durationMinutes
                  : 0,
              observation: clampStr(a.observation, 4000),
              result: clampStr(a.result, 2000),
            }))
        : [];

      out = {
        id: safeId,
        ownerId: safeOwnerId,
        readableId: clampNonEmpty(wo.readableId, 32, 'WO-0001'),
        clientId: resolveClientId(wo.clientId),
        incidentId: clampStr(wo.incidentId, 128),
        incidentIds,
        assetId: clampStr(wo.assetId, 128),
        title: clampNonEmpty(wo.title, 300, 'Untitled Work Order'),
        description: clampStr(wo.description, 15000),
        reportedProblem: clampStr(wo.reportedProblem, 15000),
        priority: priorities.includes(String(wo.priority)) ? wo.priority : 'Medium',
        assignedTechnician: clampStr(wo.assignedTechnician, 200),
        serviceType: clampNonEmpty(wo.serviceType, 80, 'Troubleshooting'),
        status: statuses.includes(String(wo.status)) ? wo.status : 'Draft',
        startedAt: clampStr(wo.startedAt, 64),
        endedAt: clampStr(wo.endedAt, 64),
        timerRunningSince: clampStr(wo.timerRunningSince, 64),
        accumulatedSeconds:
          typeof wo.accumulatedSeconds === 'number' && Number.isFinite(wo.accumulatedSeconds)
            ? Math.max(0, Math.floor(wo.accumulatedSeconds))
            : 0,
        diagnosticActivitiesSummary: clampStr(wo.diagnosticActivitiesSummary, 15000),
        actionsPerformed: clampStr(wo.actionsPerformed, 15000),
        partsUsed: clampStr(wo.partsUsed, 10000),
        testResults: clampStr(wo.testResults, 15000),
        finalResolution: clampStr(wo.finalResolution, 15000),
        outstandingRecommendations: clampStr(wo.outstandingRecommendations, 10000),
        internalNotes: clampStr(wo.internalNotes, 15000),
        clientFacingNotes: clampStr(wo.clientFacingNotes, 15000),
        tasks,
        activities,
        attachments: sanitizeAttachments(wo.attachments, 10),
        completedAt: clampStr(wo.completedAt, 64),
        archived: Boolean(wo.archived),
      };
      break;
    }

    case 'journalEntries': {
      const j = rec as Partial<TechnicianJournalEntry>;
      const visitTypes = ['Onsite Discovery', 'Onsite Support', 'Remote Review', 'Inspection'];
      const clampIdArr = (arr: unknown) =>
        Array.isArray(arr)
          ? arr
              .filter((x): x is string => typeof x === 'string')
              .slice(0, 40)
              .map((x) => clampStr(x, 128))
          : [];
      out = {
        id: safeId,
        ownerId: safeOwnerId,
        readableId: clampNonEmpty(j.readableId, 32, 'VISIT-0001'),
        clientId: resolveClientId(j.clientId),
        visitDate: clampStr(j.visitDate, 40),
        visitType: visitTypes.includes(String(j.visitType)) ? j.visitType : 'Onsite Support',
        arrivalTime: clampStr(j.arrivalTime, 32),
        departureTime: clampStr(j.departureTime, 32),
        totalOnsiteMinutes:
          typeof j.totalOnsiteMinutes === 'number' && Number.isFinite(j.totalOnsiteMinutes)
            ? Math.max(0, Math.floor(j.totalOnsiteMinutes))
            : 0,
        generalActivities: clampStr(j.generalActivities, 15000),
        equipmentInspected: clampIdArr(j.equipmentInspected),
        incidentsInvestigated: clampIdArr(j.incidentsInvestigated),
        workOrdersCompleted: clampIdArr(j.workOrdersCompleted),
        observations: clampStr(j.observations, 15000),
        followUpRequirements: clampStr(j.followUpRequirements, 10000),
        photos: sanitizeAttachments(j.photos, 10),
        archived: Boolean(j.archived),
      };
      break;
    }

    case 'maintenanceSchedules': {
      const m = rec as Partial<MaintenanceSchedule>;
      const freqs = ['Weekly', 'Monthly', 'Quarterly', 'Semiannual', 'Annual', 'Custom'];
      const statuses = ['Scheduled', 'Completed', 'Paused'];
      const checklist = Array.isArray(m.checklist)
        ? m.checklist
            .filter((item) => Boolean(item && typeof item === 'object'))
            .slice(0, 30)
            .map((item) => ({
              id: sanitizeFirestoreId(item.id, 'chk'),
              item: clampStr(item.item, 1000),
              checked: Boolean(item.checked),
            }))
        : [];
      out = {
        id: safeId,
        ownerId: safeOwnerId,
        readableId: clampNonEmpty(m.readableId, 32, 'MAINT-0001'),
        clientId: resolveClientId(m.clientId),
        assetId: clampStr(m.assetId, 128),
        maintenanceType: clampNonEmpty(m.maintenanceType, 300, 'Scheduled Maintenance'),
        description: clampStr(m.description, 10000),
        frequency: freqs.includes(String(m.frequency)) ? m.frequency : 'Monthly',
        customDays:
          typeof m.customDays === 'number' && Number.isFinite(m.customDays) && m.customDays >= 0
            ? Math.floor(m.customDays)
            : 0,
        lastCompletedDate: clampStr(m.lastCompletedDate, 40),
        nextDueDate: clampStr(m.nextDueDate, 40),
        checklist,
        technicianNotes: clampStr(m.technicianNotes, 10000),
        status: statuses.includes(String(m.status)) ? m.status : 'Scheduled',
        archived: Boolean(m.archived),
      };
      break;
    }

    case 'documents': {
      const d = rec as Partial<TechnicalDocument>;
      out = {
        id: safeId,
        ownerId: safeOwnerId,
        readableId: clampNonEmpty(d.readableId, 32, 'DOC-0001'),
        clientId: resolveClientId(d.clientId),
        assetId: clampStr(d.assetId, 128),
        incidentId: clampStr(d.incidentId, 128),
        workOrderId: clampStr(d.workOrderId, 128),
        title: clampNonEmpty(d.title, 300, 'Technical Document'),
        category: clampNonEmpty(d.category, 80, 'Other'),
        manufacturer: clampStr(d.manufacturer, 200),
        description: clampStr(d.description, 5000),
        contentText: clampStr(d.contentText, 50000),
        sourceUrl: clampStr(d.sourceUrl, 2048),
        isUnverifiedReference: Boolean(d.isUnverifiedReference),
        archived: Boolean(d.archived),
      };
      if (d.attachment && typeof d.attachment === 'object') {
        out.attachment = {
          id: sanitizeFirestoreId(d.attachment.id, 'att'),
          name: clampStr(d.attachment.name, 240, 'document'),
          mimeType: clampStr(d.attachment.mimeType, 120, 'application/octet-stream'),
          dataUrl: typeof d.attachment.dataUrl === 'string' ? d.attachment.dataUrl : '',
          addedAt: clampStr(d.attachment.addedAt, 64, ''),
        };
      }
      break;
    }

    case 'aiConversations': {
      const ai = rec as Partial<AIConversation>;
      const messages = Array.isArray(ai.messages)
        ? ai.messages
            .filter((msg) => Boolean(msg && typeof msg === 'object'))
            .slice(-60)
            .map((msg) => ({
              id: sanitizeFirestoreId(msg.id, 'msg'),
              role: msg.role === 'assistant' ? 'assistant' : 'user',
              content: clampStr(msg.content, 12000),
              mode: clampStr(msg.mode, 64),
              timestamp: clampStr(msg.timestamp, 64),
              attachedTo: clampStr(msg.attachedTo, 128),
              sources: Array.isArray(msg.sources)
                ? msg.sources
                    .filter((s) => Boolean(s && typeof s === 'object'))
                    .slice(0, 10)
                    .map((s) => ({
                      title: clampStr(s.title, 200),
                      uri: clampStr(s.uri, 1000),
                    }))
                : [],
              modelUsed: clampStr(msg.modelUsed, 80),
            }))
        : [];
      out = {
        id: safeId,
        ownerId: safeOwnerId,
        title: clampStr(ai.title, 200, 'AI Consultation'),
        clientId: resolveClientId(ai.clientId),
        messages,
      };
      break;
    }

    case 'settings': {
      const s = rec as Partial<AppSettings>;
      const allowedPalettes: ColorPaletteId[] = ['sakinah', 'slate', 'cobalt', 'carbon', 'graphite'];
      const colorPalette: ColorPaletteId = allowedPalettes.includes(s.colorPalette as ColorPaletteId)
        ? (s.colorPalette as ColorPaletteId)
        : 'sakinah';
      out = {
        id: safeId || 'app-settings',
        ownerId: safeOwnerId,
        technicianName: clampStr(s.technicianName, 200, 'Lead Technician'),
        businessName: clampStr(s.businessName, 200, 'Sakinah Systems'),
        contactEmail: clampStr(s.contactEmail, 320),
        contactPhone: clampStr(s.contactPhone, 64),
        defaultClientId: clampStr(s.defaultClientId, 128),
        timeZone: clampNonEmpty(s.timeZone, 100, 'America/New_York'),
        dateFormat: s.dateFormat === 'YYYY-MM-DD' ? 'YYYY-MM-DD' : 'MM/DD/YYYY',
        theme: s.theme === 'light' ? 'light' : 'dark',
        colorPalette,
        pinEnabled: Boolean(s.pinEnabled),
        pinHash: clampStr(s.pinHash, 256),
        aiIncludeContext: typeof s.aiIncludeContext === 'boolean' ? s.aiIncludeContext : true,
      };
      break;
    }
  }

  return enforcePayloadByteCap(collectionName, stripUndefinedDeep(out));
}

export function isUntouchedInitialSeed(localDb: AppDatabasePayload): boolean {
  if (localDb.clients.length !== 1) return false;
  const seedClient = localDb.clients[0];
  if (
    seedClient.businessName !== 'NXGN Entertainment' ||
    seedClient.readableId !== 'CLIENT-0001' ||
    seedClient.archived ||
    seedClient.createdAt !== seedClient.updatedAt
  ) {
    return false;
  }
  if (
    (localDb.stations?.length ?? 0) > 0 ||
    (localDb.assetModels?.length ?? 0) > 0 ||
    localDb.assets.length > 0 ||
    localDb.workOrders.length > 0 ||
    localDb.journalEntries.length > 0 ||
    localDb.maintenanceSchedules.length > 0 ||
    localDb.aiConversations.length > 0
  ) {
    return false;
  }
  if (localDb.incidents.length !== 1) return false;
  const inc = localDb.incidents[0];
  if (
    !inc.isDraftDiscovery ||
    inc.status !== 'New' ||
    inc.archived ||
    inc.createdAt !== inc.updatedAt
  ) {
    return false;
  }
  const untouchedChecklist = (inc.checklist || []).every(
    (step) => !step.completed && !step.observation.trim()
  );
  if (!untouchedChecklist) return false;

  if (localDb.documents.length !== 1) return false;
  const doc = localDb.documents[0];
  if (doc.readableId !== 'DOC-0001' || doc.archived || doc.createdAt !== doc.updatedAt) {
    return false;
  }
  if (localDb.settings.updatedAt) {
    return false;
  }
  return true;
}

export function unifyUntouchedSeedWithRemote(
  localDb: AppDatabasePayload,
  remoteClients: Client[],
  remoteIncidents: Incident[],
  remoteDocuments: TechnicalDocument[]
): AppDatabasePayload {
  const remoteSeedClient = remoteClients.find(
    (c) => c.readableId === 'CLIENT-0001' && c.businessName === 'NXGN Entertainment'
  );
  const localSeedClient = localDb.clients.find(
    (c) =>
      c.readableId === 'CLIENT-0001' &&
      c.businessName === 'NXGN Entertainment' &&
      c.createdAt === c.updatedAt
  );

  if (!remoteSeedClient || !localSeedClient || remoteSeedClient.id === localSeedClient.id) {
    return localDb;
  }

  const oldCid = localSeedClient.id;
  const newCid = remoteSeedClient.id;
  const swapClientId = <T extends {clientId: string}>(rec: T): T =>
    rec.clientId === oldCid ? {...rec, clientId: newCid} : rec;

  const remoteSeedInc = remoteIncidents.find(
    (i) => i.readableId === 'INC-0001' && i.isDraftDiscovery
  );
  const localSeedInc = localDb.incidents.find(
    (i) =>
      i.readableId === 'INC-0001' &&
      i.isDraftDiscovery &&
      i.createdAt === i.updatedAt &&
      (i.checklist || []).every((s) => !s.completed && !s.observation.trim())
  );

  const oldIncId = localSeedInc && remoteSeedInc && localSeedInc.id !== remoteSeedInc.id ? localSeedInc.id : null;
  const newIncId = oldIncId && remoteSeedInc ? remoteSeedInc.id : null;

  const remoteSeedDoc = remoteDocuments.find((d) => d.readableId === 'DOC-0001');
  const localSeedDoc = localDb.documents.find(
    (d) => d.readableId === 'DOC-0001' && d.createdAt === d.updatedAt
  );
  const dropLocalSeedDocId =
    localSeedDoc && remoteSeedDoc && localSeedDoc.id !== remoteSeedDoc.id ? localSeedDoc.id : null;

  return {
    ...localDb,
    clients: localDb.clients.filter((c) => c.id !== oldCid),
    stations: (localDb.stations || []).map(swapClientId),
    assets: localDb.assets.map(swapClientId),
    incidents: localDb.incidents
      .filter((i) => i.id !== oldIncId)
      .map(swapClientId),
    workOrders: localDb.workOrders.map((wo) => {
      const next = swapClientId(wo);
      if (!oldIncId || !newIncId) return next;
      const mappedIds = Array.isArray(next.incidentIds)
        ? next.incidentIds.map((id) => (id === oldIncId ? newIncId : id))
        : undefined;
      return {
        ...next,
        incidentId: next.incidentId === oldIncId ? newIncId : next.incidentId,
        ...(mappedIds ? {incidentIds: mappedIds} : {}),
      };
    }),
    journalEntries: localDb.journalEntries.map(swapClientId),
    maintenanceSchedules: localDb.maintenanceSchedules.map(swapClientId),
    documents: localDb.documents
      .filter((d) => d.id !== dropLocalSeedDocId)
      .map(swapClientId),
    aiConversations: localDb.aiConversations.map(swapClientId),
    settings:
      localDb.settings.defaultClientId === oldCid
        ? {...localDb.settings, defaultClientId: newCid}
        : localDb.settings,
  };
}

