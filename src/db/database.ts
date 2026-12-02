import {openDB, type DBSchema, type IDBPDatabase, type StoreNames} from 'idb';
import type {
  AIConversation,
  AppDatabasePayload,
  AppSettings,
  Asset,
  AssetModel,
  Client,
  Incident,
  MaintenanceSchedule,
  Station,
  TechnicalDocument,
  TechnicianJournalEntry,
  WorkOrder,
} from '../types/ops';
import {createUuid} from '../utils/idGenerator';

interface SakinahOpsDB extends DBSchema {
  clients: {key: string; value: Client};
  stations: {key: string; value: Station};
  assetModels: {key: string; value: AssetModel};
  assets: {key: string; value: Asset};
  incidents: {key: string; value: Incident};
  workOrders: {key: string; value: WorkOrder};
  journalEntries: {key: string; value: TechnicianJournalEntry};
  maintenanceSchedules: {key: string; value: MaintenanceSchedule};
  documents: {key: string; value: TechnicalDocument};
  aiConversations: {key: string; value: AIConversation};
  settings: {key: string; value: AppSettings};
}

const DB_NAME = 'sakinah-ops-db';
const DB_VERSION = 2;

let dbPromise: Promise<IDBPDatabase<SakinahOpsDB>> | null = null;

export function getDb(): Promise<IDBPDatabase<SakinahOpsDB>> {
  if (!dbPromise) {
    dbPromise = openDB<SakinahOpsDB>(DB_NAME, DB_VERSION, {
      upgrade(db) {
        if (!db.objectStoreNames.contains('clients')) {
          db.createObjectStore('clients', {keyPath: 'id'});
        }
        if (!db.objectStoreNames.contains('stations')) {
          db.createObjectStore('stations', {keyPath: 'id'});
        }
        if (!db.objectStoreNames.contains('assetModels')) {
          db.createObjectStore('assetModels', {keyPath: 'id'});
        }
        if (!db.objectStoreNames.contains('assets')) {
          db.createObjectStore('assets', {keyPath: 'id'});
        }
        if (!db.objectStoreNames.contains('incidents')) {
          db.createObjectStore('incidents', {keyPath: 'id'});
        }
        if (!db.objectStoreNames.contains('workOrders')) {
          db.createObjectStore('workOrders', {keyPath: 'id'});
        }
        if (!db.objectStoreNames.contains('journalEntries')) {
          db.createObjectStore('journalEntries', {keyPath: 'id'});
        }
        if (!db.objectStoreNames.contains('maintenanceSchedules')) {
          db.createObjectStore('maintenanceSchedules', {keyPath: 'id'});
        }
        if (!db.objectStoreNames.contains('documents')) {
          db.createObjectStore('documents', {keyPath: 'id'});
        }
        if (!db.objectStoreNames.contains('aiConversations')) {
          db.createObjectStore('aiConversations', {keyPath: 'id'});
        }
        if (!db.objectStoreNames.contains('settings')) {
          db.createObjectStore('settings', {keyPath: 'id'});
        }
      },
    });
  }
  return dbPromise;
}

export function createInitialSeedData(): AppDatabasePayload {
  const now = new Date().toISOString();
  const nxgnClientId = createUuid();
  const draftIncidentId = createUuid();
  const docId = createUuid();

  const nxgnClient: Client = {
    id: nxgnClientId,
    readableId: 'CLIENT-0001',
    businessName: 'NXGN Entertainment',
    businessCategory: 'Gaming and entertainment',
    address: '',
    city: 'Edgewater',
    state: 'New Jersey',
    zipCode: '',
    country: 'USA',
    primaryContact: '',
    contactPhone: '',
    email: '',
    notes:
      'Discovery phase workspace. Equipment groups expected onsite: 4 simulator racing gaming PCs, racing simulators/peripherals, VR gaming experiences, 4D interactive movie experience, and laser tag equipment. Verified asset details to be populated during physical audit.',
    active: true,
    archived: false,
    createdAt: now,
    updatedAt: now,
  };

  const heusinkveldDoc: TechnicalDocument = {
    id: docId,
    readableId: 'DOC-0001',
    clientId: nxgnClientId,
    assetId: '',
    incidentId: draftIncidentId,
    workOrderId: '',
    title: 'Heusinkveld Ultimate+ Support Troubleshooting Suggestions',
    category: 'Manufacturer Support Email',
    manufacturer: 'Heusinkveld',
    description:
      'Manufacturer-provided diagnostic suggestions for throttle pedal input instability. Unverified reference until onsite inspection.',
    contentText: `Manufacturer Support Suggestions (Unconfirmed Findings):\n- Test the throttle pedal in the clutch port on the controller box\n- Perform SmartControl recalibration\n- Inspect the load cell spring and mechanical assembly\n- Bypass any USB hubs (connect controller directly to PC motherboard USB)\n- Test with a different shielded USB Type-A to Type-B cable\n- Monitor SmartControl output for rapid fluctuations or constant 100% load-cell input`,
    isUnverifiedReference: true,
    archived: false,
    createdAt: now,
    updatedAt: now,
  };

  const draftIncident: Incident = {
    id: draftIncidentId,
    readableId: 'INC-0001',
    clientId: nxgnClientId,
    assetId: '',
    title: 'Heusinkveld Ultimate+ Throttle Pedal Investigation (Draft)',
    description:
      'Discovery-phase draft investigation logged prior to physical inspection. Link to specific pedal asset once inventoried onsite.',
    reportedBy: 'Client Discovery Intake',
    reportedAt: now,
    detectedAt: now,
    severity: 'High',
    customerImpact: 'Reported throttle input anomaly on racing simulator pedal set (pending onsite verification).',
    symptoms:
      'Pending physical observation. Watch for rapid signal fluctuations or constant 100% load-cell input during test.',
    diagnosticFindings: '',
    suspectedCause: 'Pending physical inspection (USB cable/hub interference, calibration drift, or load-cell hardware).',
    confirmedRootCause: '',
    rootCauseConfidence: 'Unverified',
    resolution: '',
    recoveredAt: '',
    status: 'New',
    closureNotes: '',
    checklist: [
      {
        id: createUuid(),
        instruction: 'Test the throttle pedal in the clutch port',
        sourceLabel: 'Manufacturer Suggestion (Unconfirmed)',
        completed: false,
        observation: '',
      },
      {
        id: createUuid(),
        instruction: 'Check for rapid fluctuations or constant 100% load-cell input in SmartControl',
        sourceLabel: 'Manufacturer Suggestion (Unconfirmed)',
        completed: false,
        observation: '',
      },
      {
        id: createUuid(),
        instruction: 'Bypass USB hubs and connect directly to PC USB port',
        sourceLabel: 'Manufacturer Suggestion (Unconfirmed)',
        completed: false,
        observation: '',
      },
      {
        id: createUuid(),
        instruction: 'Test with a different USB Type-A to Type-B cable',
        sourceLabel: 'Manufacturer Suggestion (Unconfirmed)',
        completed: false,
        observation: '',
      },
      {
        id: createUuid(),
        instruction: 'Inspect the load cell spring assembly',
        sourceLabel: 'Manufacturer Suggestion (Unconfirmed)',
        completed: false,
        observation: '',
      },
      {
        id: createUuid(),
        instruction: 'Run pedal recalibration and verify sustained response',
        sourceLabel: 'Manufacturer Suggestion (Unconfirmed)',
        completed: false,
        observation: '',
      },
    ],
    timeline: [
      {
        id: createUuid(),
        actor: 'Technician',
        previousStatus: null,
        newStatus: 'New',
        timestamp: now,
        notes: 'Draft discovery incident created with manufacturer support checklist. Fault not yet verified or resolved.',
      },
    ],
    attachments: [],
    isDraftDiscovery: true,
    archived: false,
    createdAt: now,
    updatedAt: now,
  };

  const settings: AppSettings = {
    id: 'app-settings',
    technicianName: 'Lead Technician',
    businessName: 'Sakinah Systems',
    contactEmail: '',
    contactPhone: '',
    defaultClientId: nxgnClientId,
    timeZone: 'America/New_York',
    dateFormat: 'MM/DD/YYYY',
    theme: 'dark',
    colorPalette: 'slate',
    pinEnabled: false,
    pinHash: '',
    aiIncludeContext: true,
  };

  return {
    schemaVersion: 2,
    exportedAt: now,
    clients: [nxgnClient],
    stations: [],
    assetModels: [],
    assets: [],
    incidents: [draftIncident],
    workOrders: [],
    journalEntries: [],
    maintenanceSchedules: [],
    documents: [heusinkveldDoc],
    aiConversations: [],
    settings,
  };
}

export async function loadDatabase(): Promise<AppDatabasePayload> {
  const db = await getDb();
  const [
    clients,
    stations,
    assetModels,
    assets,
    incidents,
    workOrders,
    journalEntries,
    maintenanceSchedules,
    documents,
    aiConversations,
    settingsList,
  ] = await Promise.all([
    db.getAll('clients'),
    db.getAll('stations'),
    db.getAll('assetModels'),
    db.getAll('assets'),
    db.getAll('incidents'),
    db.getAll('workOrders'),
    db.getAll('journalEntries'),
    db.getAll('maintenanceSchedules'),
    db.getAll('documents'),
    db.getAll('aiConversations'),
    db.getAll('settings'),
  ]);

  if (clients.length === 0 && settingsList.length === 0) {
    const seed = createInitialSeedData();
    await saveEntireDatabase(seed);
    return seed;
  }

  const rawSettings = settingsList[0];
  const settings: AppSettings = rawSettings
    ? {
        ...rawSettings,
        colorPalette: rawSettings.colorPalette || 'sakinah',
      }
    : {
        id: 'app-settings',
        technicianName: 'Lead Technician',
        businessName: 'Sakinah Systems',
        contactEmail: '',
        contactPhone: '',
        defaultClientId: clients[0]?.id ?? '',
        timeZone: 'America/New_York',
        dateFormat: 'MM/DD/YYYY',
        theme: 'dark',
        colorPalette: 'slate',
        pinEnabled: false,
        pinHash: '',
        aiIncludeContext: true,
      };

  return {
    schemaVersion: 2,
    exportedAt: new Date().toISOString(),
    clients,
    stations: stations || [],
    assetModels: assetModels || [],
    assets,
    incidents,
    workOrders,
    journalEntries,
    maintenanceSchedules,
    documents,
    aiConversations,
    settings,
  };
}

export async function saveEntireDatabase(data: AppDatabasePayload): Promise<void> {
  const db = await getDb();
  const tx = db.transaction(
    [
      'clients',
      'stations',
      'assetModels',
      'assets',
      'incidents',
      'workOrders',
      'journalEntries',
      'maintenanceSchedules',
      'documents',
      'aiConversations',
      'settings',
    ],
    'readwrite'
  );

  await Promise.all([
    tx.objectStore('clients').clear(),
    tx.objectStore('stations').clear(),
    tx.objectStore('assetModels').clear(),
    tx.objectStore('assets').clear(),
    tx.objectStore('incidents').clear(),
    tx.objectStore('workOrders').clear(),
    tx.objectStore('journalEntries').clear(),
    tx.objectStore('maintenanceSchedules').clear(),
    tx.objectStore('documents').clear(),
    tx.objectStore('aiConversations').clear(),
    tx.objectStore('settings').clear(),
  ]);

  for (const c of data.clients || []) await tx.objectStore('clients').put(c);
  for (const s of data.stations || []) await tx.objectStore('stations').put(s);
  for (const m of data.assetModels || []) await tx.objectStore('assetModels').put(m);
  for (const a of data.assets || []) await tx.objectStore('assets').put(a);
  for (const i of data.incidents || []) await tx.objectStore('incidents').put(i);
  for (const w of data.workOrders || []) await tx.objectStore('workOrders').put(w);
  for (const j of data.journalEntries || []) await tx.objectStore('journalEntries').put(j);
  for (const m of data.maintenanceSchedules || []) await tx.objectStore('maintenanceSchedules').put(m);
  for (const d of data.documents || []) await tx.objectStore('documents').put(d);
  for (const ai of data.aiConversations || []) await tx.objectStore('aiConversations').put(ai);
  await tx.objectStore('settings').put(data.settings);
  await tx.done;
}

export async function putRecord<StoreName extends StoreNames<SakinahOpsDB>>(
  store: StoreName,
  value: SakinahOpsDB[StoreName]['value']
): Promise<void> {
  const db = await getDb();
  await db.put(store, value);
}

export async function deleteRecord<StoreName extends StoreNames<SakinahOpsDB>>(
  store: StoreName,
  key: string
): Promise<void> {
  const db = await getDb();
  await db.delete(store, key);
}
