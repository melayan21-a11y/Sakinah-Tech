import type {User} from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  type DocumentData,
  type Unsubscribe,
} from 'firebase/firestore';
import {OperationType, firestoreDb, handleFirestoreError} from '../firebase';
import type {
  AIConversation,
  AppDatabasePayload,
  AppSettings,
  Asset,
  AssetModel,
  AttachmentRef,
  Client,
  Incident,
  MaintenanceSchedule,
  Station,
  TechnicalDocument,
  TechnicianJournalEntry,
  WorkOrder,
} from '../types/ops';
import {deduplicateStations} from '../utils/analytics';
import {
  ALLOWED_MUTABLE_KEYS,
  isUntouchedInitialSeed,
  sanitizeFirestoreId,
  sanitizeRecordForFirestore,
  unifyUntouchedSeedWithRemote,
  type SyncCollectionName,
} from './firestoreSanitizer';

export {type SyncCollectionName};

export interface RemoteTracker {
  remoteIds: Record<SyncCollectionName, Set<string>>;
  terminalIds: {
    incidents: Set<string>;
    workOrders: Set<string>;
  };
}

export function createEmptyRemoteTracker(): RemoteTracker {
  return {
    remoteIds: {
      clients: new Set(),
      stations: new Set(),
      assetModels: new Set(),
      assets: new Set(),
      incidents: new Set(),
      workOrders: new Set(),
      journalEntries: new Set(),
      maintenanceSchedules: new Set(),
      documents: new Set(),
      aiConversations: new Set(),
      settings: new Set(),
    },
    terminalIds: {
      incidents: new Set(),
      workOrders: new Set(),
    },
  };
}

function timestampToIso(value: unknown, fallback: string): string {
  if (typeof value === 'string' && value.trim()) {
    return value;
  }
  if (value && typeof value === 'object' && 'toDate' in value && typeof (value as {toDate: unknown}).toDate === 'function') {
    try {
      return (value as {toDate: () => Date}).toDate().toISOString();
    } catch {
      return fallback;
    }
  }
  return fallback;
}

function fromFirestoreData<T extends Record<string, unknown>>(raw: DocumentData): T {
  const now = new Date().toISOString();
  const copy: Record<string, unknown> = {...raw};
  delete copy.ownerId;
  if ('createdAt' in copy) {
    copy.createdAt = timestampToIso(copy.createdAt, now);
  }
  if ('updatedAt' in copy) {
    copy.updatedAt = timestampToIso(copy.updatedAt, now);
  }
  return copy as T;
}

function parseTimeMs(iso?: string): number {
  if (!iso) return 0;
  const ms = Date.parse(iso);
  return Number.isFinite(ms) ? ms : 0;
}

function preserveLocalBinaryAttachments<T extends {id: string}>(
  collectionName: SyncCollectionName,
  remoteRec: T,
  localExisting: T | undefined
): T {
  if (!localExisting) return remoteRec;

  if (collectionName === 'documents') {
    const rDoc = remoteRec as unknown as TechnicalDocument;
    const lDoc = localExisting as unknown as TechnicalDocument;
    if (
      rDoc.attachment &&
      !rDoc.attachment.dataUrl &&
      lDoc.attachment &&
      lDoc.attachment.id === rDoc.attachment.id &&
      lDoc.attachment.dataUrl
    ) {
      return {
        ...remoteRec,
        attachment: {
          ...rDoc.attachment,
          dataUrl: lDoc.attachment.dataUrl,
        },
      };
    }
  }

  for (const field of ['photos', 'attachments'] as const) {
    const rArr = (remoteRec as Record<string, unknown>)[field] as AttachmentRef[] | undefined;
    const lArr = (localExisting as Record<string, unknown>)[field] as AttachmentRef[] | undefined;
    if (Array.isArray(rArr) && Array.isArray(lArr)) {
      const localMap = new Map(lArr.map((a) => [a.id, a]));
      const mergedArr = rArr.map((att) => {
        if (!att.dataUrl) {
          const localAtt = localMap.get(att.id);
          if (localAtt?.dataUrl) {
            return {...att, dataUrl: localAtt.dataUrl};
          }
        }
        return att;
      });
      (remoteRec as Record<string, unknown>)[field] = mergedArr;
    }
  }

  return remoteRec;
}

export async function ensureUserProfile(user: User): Promise<void> {
  const uid = sanitizeFirestoreId(user.uid, '');
  if (!uid) return;
  const path = `users/${uid}`;
  const userRef = doc(firestoreDb, 'users', uid);

  let exists = false;
  try {
    const snap = await getDoc(userRef);
    exists = snap.exists();
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }

  const nowIso = new Date().toISOString();
  if (!exists) {
    try {
      await setDoc(userRef, {
        uid,
        ownerId: uid,
        email: (user.email || '').slice(0, 320),
        displayName: (user.displayName || '').slice(0, 200),
        lastSyncedAt: nowIso,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, path);
    }
  } else {
    try {
      await updateDoc(userRef, {
        email: (user.email || '').slice(0, 320),
        displayName: (user.displayName || '').slice(0, 200),
        lastSyncedAt: nowIso,
        updatedAt: serverTimestamp(),
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, path);
    }
  }
}

export async function upsertCloudRecord(
  uid: string,
  collectionName: SyncCollectionName,
  record: unknown,
  tracker: RemoteTracker,
  options?: {
    validClientIds?: Set<string>;
    fallbackClientRecord?: Client;
  }
): Promise<void> {
  const safeUid = sanitizeFirestoreId(uid, '');
  if (!safeUid) return;

  const sanitized = sanitizeRecordForFirestore(
    collectionName,
    record,
    safeUid,
    options?.validClientIds
  );
  const docId = String(sanitized.id);
  const path = `users/${safeUid}/${collectionName}/${docId}`;

  // Ensure parent client exists remotely before writing a child collection doc
  if (
    collectionName !== 'clients' &&
    collectionName !== 'assetModels' &&
    collectionName !== 'aiConversations' &&
    collectionName !== 'settings' &&
    typeof sanitized.clientId === 'string' &&
    sanitized.clientId.length > 0 &&
    !tracker.remoteIds.clients.has(sanitized.clientId) &&
    options?.fallbackClientRecord
  ) {
    await upsertCloudRecord(safeUid, 'clients', options.fallbackClientRecord, tracker);
  }

  const ref = doc(firestoreDb, 'users', safeUid, collectionName, docId);
  let existsRemotely = tracker.remoteIds[collectionName].has(docId);

  if (!existsRemotely) {
    try {
      const snap = await getDoc(ref);
      existsRemotely = snap.exists();
      if (existsRemotely) {
        tracker.remoteIds[collectionName].add(docId);
        const remoteStatus = snap.data()?.status;
        if (collectionName === 'incidents' && remoteStatus === 'Closed') {
          tracker.terminalIds.incidents.add(docId);
        }
        if (collectionName === 'workOrders' && remoteStatus === 'Cancelled') {
          tracker.terminalIds.workOrders.add(docId);
        }
      }
    } catch (error) {
      handleFirestoreError(error, OperationType.GET, path);
    }
  }

  if (
    existsRemotely &&
    ((collectionName === 'incidents' && tracker.terminalIds.incidents.has(docId)) ||
      (collectionName === 'workOrders' && tracker.terminalIds.workOrders.has(docId)))
  ) {
    return;
  }

  if (!existsRemotely) {
    try {
      await setDoc(ref, {
        ...sanitized,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      tracker.remoteIds[collectionName].add(docId);
      if (collectionName === 'incidents' && sanitized.status === 'Closed') {
        tracker.terminalIds.incidents.add(docId);
      }
      if (collectionName === 'workOrders' && sanitized.status === 'Cancelled') {
        tracker.terminalIds.workOrders.add(docId);
      }
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, path);
    }
  } else {
    const allowedKeys = ALLOWED_MUTABLE_KEYS[collectionName];
    const updatePayload: Record<string, unknown> = {
      updatedAt: serverTimestamp(),
    };
    for (const key of allowedKeys) {
      if (key === 'updatedAt') continue;
      if (key in sanitized && sanitized[key] !== undefined) {
        updatePayload[key] = sanitized[key];
      }
    }
    try {
      await updateDoc(ref, updatePayload);
      if (collectionName === 'incidents' && sanitized.status === 'Closed') {
        tracker.terminalIds.incidents.add(docId);
      }
      if (collectionName === 'workOrders' && sanitized.status === 'Cancelled') {
        tracker.terminalIds.workOrders.add(docId);
      }
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, path);
    }
  }
}

export async function deleteCloudRecord(
  uid: string,
  collectionName: SyncCollectionName,
  docId: string,
  tracker: RemoteTracker
): Promise<void> {
  const safeUid = sanitizeFirestoreId(uid, '');
  const safeDocId = sanitizeFirestoreId(docId, '');
  if (!safeUid || !safeDocId) return;
  const path = `users/${safeUid}/${collectionName}/${safeDocId}`;
  try {
    await deleteDoc(doc(firestoreDb, 'users', safeUid, collectionName, safeDocId));
    tracker.remoteIds[collectionName].delete(safeDocId);
    if (collectionName === 'incidents') tracker.terminalIds.incidents.delete(safeDocId);
    if (collectionName === 'workOrders') tracker.terminalIds.workOrders.delete(safeDocId);
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

async function fetchRemoteCollection<T extends Record<string, unknown>>(
  uid: string,
  collectionName: SyncCollectionName
): Promise<T[]> {
  const path = `users/${uid}/${collectionName}`;
  const q = query(collection(firestoreDb, 'users', uid, collectionName), where('ownerId', '==', uid));
  try {
    const snap = await getDocs(q);
    return snap.docs.map((d) => fromFirestoreData<T>(d.data({serverTimestamps: 'estimate'})));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

function mergeTwoLists<T extends {id: string; updatedAt?: string}>(
  collectionName: SyncCollectionName,
  localList: T[],
  remoteList: T[]
): {merged: T[]; toPush: T[]} {
  const localMap = new Map(localList.map((item) => [item.id, item]));
  const remoteMap = new Map(remoteList.map((item) => [item.id, item]));
  const allIds = new Set([...localMap.keys(), ...remoteMap.keys()]);

  const merged: T[] = [];
  const toPush: T[] = [];

  for (const id of allIds) {
    const localItem = localMap.get(id);
    const remoteItem = remoteMap.get(id);

    if (localItem && !remoteItem) {
      merged.push(localItem);
      toPush.push(localItem);
    } else if (!localItem && remoteItem) {
      merged.push(remoteItem);
    } else if (localItem && remoteItem) {
      const localMs = parseTimeMs(localItem.updatedAt);
      const remoteMs = parseTimeMs(remoteItem.updatedAt);
      if (localMs > remoteMs + 2000) {
        merged.push(localItem);
        toPush.push(localItem);
      } else {
        merged.push(preserveLocalBinaryAttachments(collectionName, remoteItem, localItem));
      }
    }
  }

  return {merged, toPush};
}

export async function syncWorkspaceWithCloud(
  user: User,
  localDb: AppDatabasePayload,
  tracker: RemoteTracker
): Promise<AppDatabasePayload> {
  const uid = sanitizeFirestoreId(user.uid, '');
  if (!uid) return localDb;

  await ensureUserProfile(user);

  const [
    remoteClients,
    remoteStations,
    remoteAssetModels,
    remoteAssets,
    remoteIncidents,
    remoteWorkOrders,
    remoteJournals,
    remoteMaintenance,
    remoteDocuments,
    remoteAiConvs,
    remoteSettingsList,
  ] = await Promise.all([
    fetchRemoteCollection<Client & Record<string, unknown>>(uid, 'clients'),
    fetchRemoteCollection<Station & Record<string, unknown>>(uid, 'stations'),
    fetchRemoteCollection<AssetModel & Record<string, unknown>>(uid, 'assetModels'),
    fetchRemoteCollection<Asset & Record<string, unknown>>(uid, 'assets'),
    fetchRemoteCollection<Incident & Record<string, unknown>>(uid, 'incidents'),
    fetchRemoteCollection<WorkOrder & Record<string, unknown>>(uid, 'workOrders'),
    fetchRemoteCollection<TechnicianJournalEntry & Record<string, unknown>>(uid, 'journalEntries'),
    fetchRemoteCollection<MaintenanceSchedule & Record<string, unknown>>(uid, 'maintenanceSchedules'),
    fetchRemoteCollection<TechnicalDocument & Record<string, unknown>>(uid, 'documents'),
    fetchRemoteCollection<AIConversation & Record<string, unknown>>(uid, 'aiConversations'),
    fetchRemoteCollection<AppSettings & Record<string, unknown>>(uid, 'settings'),
  ]);

  // Populate tracker with remote IDs and terminal status locks
  for (const c of remoteClients) tracker.remoteIds.clients.add(c.id);
  for (const s of remoteStations) tracker.remoteIds.stations.add(s.id);
  for (const m of remoteAssetModels) tracker.remoteIds.assetModels.add(m.id);
  for (const a of remoteAssets) tracker.remoteIds.assets.add(a.id);
  for (const inc of remoteIncidents) {
    tracker.remoteIds.incidents.add(inc.id);
    if (inc.status === 'Closed') tracker.terminalIds.incidents.add(inc.id);
  }
  for (const wo of remoteWorkOrders) {
    tracker.remoteIds.workOrders.add(wo.id);
    if (wo.status === 'Cancelled') tracker.terminalIds.workOrders.add(wo.id);
  }
  for (const j of remoteJournals) tracker.remoteIds.journalEntries.add(j.id);
  for (const m of remoteMaintenance) tracker.remoteIds.maintenanceSchedules.add(m.id);
  for (const d of remoteDocuments) tracker.remoteIds.documents.add(d.id);
  for (const ai of remoteAiConvs) tracker.remoteIds.aiConversations.add(ai.id);
  for (const s of remoteSettingsList) tracker.remoteIds.settings.add(s.id);

  // Seed deduplication: if remote account already has data and this device only holds the default initial seed,
  // adopt cloud records without uploading duplicate seed items.
  const adoptCloudOverSeed = remoteClients.length > 0 && isUntouchedInitialSeed(localDb);

  if (adoptCloudOverSeed) {
    const mergedSettings: AppSettings = remoteSettingsList[0]
      ? {
          ...localDb.settings,
          ...remoteSettingsList[0],
          defaultClientId: remoteClients.some((c) => c.id === remoteSettingsList[0].defaultClientId)
            ? remoteSettingsList[0].defaultClientId
            : remoteClients[0]?.id || '',
        }
      : {
          ...localDb.settings,
          defaultClientId: remoteClients[0]?.id || '',
        };

    if (remoteSettingsList.length === 0) {
      await upsertCloudRecord(uid, 'settings', mergedSettings, tracker);
    }

    const remoteDedup = deduplicateStations(remoteStations, remoteAssets);
    if (
      remoteDedup.removedStationIds.length > 0 ||
      remoteDedup.updatedWinnerStations.length > 0 ||
      remoteDedup.updatedAssets.length > 0
    ) {
      const adoptValidClientIds = new Set(remoteClients.map((c) => c.id));
      await Promise.all([
        ...remoteDedup.updatedWinnerStations.map((s) =>
          upsertCloudRecord(uid, 'stations', s, tracker, {validClientIds: adoptValidClientIds})
        ),
        ...remoteDedup.updatedAssets.map((a) =>
          upsertCloudRecord(uid, 'assets', a, tracker, {validClientIds: adoptValidClientIds})
        ),
        ...remoteDedup.removedStationIds.map((dupId) =>
          deleteCloudRecord(uid, 'stations', dupId, tracker)
        ),
      ]);
    }

    return {
      ...localDb,
      exportedAt: new Date().toISOString(),
      clients: remoteClients,
      stations: remoteDedup.dedupedStations,
      assetModels: remoteAssetModels,
      assets: remoteDedup.mergedAssets,
      incidents: remoteIncidents,
      workOrders: remoteWorkOrders,
      journalEntries: remoteJournals,
      maintenanceSchedules: remoteMaintenance,
      documents: remoteDocuments,
      aiConversations: remoteAiConvs,
      settings: mergedSettings,
    };
  }

  const normalizedLocalDb =
    remoteClients.length > 0
      ? unifyUntouchedSeedWithRemote(
          localDb,
          remoteClients,
          remoteIncidents,
          remoteDocuments
        )
      : localDb;

  const clientMerge = mergeTwoLists('clients', normalizedLocalDb.clients, remoteClients);
  const validClientIds = new Set(clientMerge.merged.map((c) => c.id));

  // Push clients FIRST sequentially so parentClientExists succeeds on child collections
  for (const c of clientMerge.toPush) {
    await upsertCloudRecord(uid, 'clients', c, tracker);
  }

  const stationMerge = mergeTwoLists('stations', normalizedLocalDb.stations || [], remoteStations);
  const modelMerge = mergeTwoLists('assetModels', normalizedLocalDb.assetModels || [], remoteAssetModels);
  const assetMerge = mergeTwoLists('assets', normalizedLocalDb.assets, remoteAssets);
  const incidentMerge = mergeTwoLists('incidents', normalizedLocalDb.incidents, remoteIncidents);
  const woMerge = mergeTwoLists('workOrders', normalizedLocalDb.workOrders, remoteWorkOrders);
  const journalMerge = mergeTwoLists(
    'journalEntries',
    normalizedLocalDb.journalEntries,
    remoteJournals
  );
  const maintMerge = mergeTwoLists(
    'maintenanceSchedules',
    normalizedLocalDb.maintenanceSchedules,
    remoteMaintenance
  );
  const docMerge = mergeTwoLists('documents', normalizedLocalDb.documents, remoteDocuments);
  const aiMerge = mergeTwoLists(
    'aiConversations',
    normalizedLocalDb.aiConversations,
    remoteAiConvs
  );

  const stationDedup = deduplicateStations(stationMerge.merged, assetMerge.merged);
  const removedStationSet = new Set(stationDedup.removedStationIds);

  const stationsToPushMap = new Map<string, Station>();
  for (const s of stationMerge.toPush) {
    if (!removedStationSet.has(s.id)) stationsToPushMap.set(s.id, s);
  }
  for (const s of stationDedup.updatedWinnerStations) {
    stationsToPushMap.set(s.id, s);
  }

  const assetsToPushMap = new Map<string, Asset>();
  for (const a of assetMerge.toPush) assetsToPushMap.set(a.id, a);
  for (const a of stationDedup.updatedAssets) assetsToPushMap.set(a.id, a);

  const remoteSettings = remoteSettingsList[0];
  let mergedSettings = normalizedLocalDb.settings;
  let pushSettings = false;
  if (!remoteSettings) {
    pushSettings = true;
  } else {
    const localSettingsMs = parseTimeMs(normalizedLocalDb.settings.updatedAt);
    const remoteSettingsMs = parseTimeMs(remoteSettings.updatedAt);
    if (localSettingsMs > remoteSettingsMs + 2000) {
      pushSettings = true;
    } else {
      mergedSettings = {...normalizedLocalDb.settings, ...remoteSettings};
    }
  }

  await Promise.all([
    ...Array.from(stationsToPushMap.values()).map((s) =>
      upsertCloudRecord(uid, 'stations', s, tracker, {validClientIds})
    ),
    ...stationDedup.removedStationIds.map((dupId) =>
      deleteCloudRecord(uid, 'stations', dupId, tracker)
    ),
    ...modelMerge.toPush.map((m) => upsertCloudRecord(uid, 'assetModels', m, tracker)),
    ...Array.from(assetsToPushMap.values()).map((a) =>
      upsertCloudRecord(uid, 'assets', a, tracker, {validClientIds})
    ),
    ...incidentMerge.toPush.map((i) => upsertCloudRecord(uid, 'incidents', i, tracker, {validClientIds})),
    ...woMerge.toPush.map((w) => upsertCloudRecord(uid, 'workOrders', w, tracker, {validClientIds})),
    ...journalMerge.toPush.map((j) =>
      upsertCloudRecord(uid, 'journalEntries', j, tracker, {validClientIds})
    ),
    ...maintMerge.toPush.map((m) =>
      upsertCloudRecord(uid, 'maintenanceSchedules', m, tracker, {validClientIds})
    ),
    ...docMerge.toPush.map((d) => upsertCloudRecord(uid, 'documents', d, tracker, {validClientIds})),
    ...aiMerge.toPush.map((ai) =>
      upsertCloudRecord(uid, 'aiConversations', ai, tracker, {validClientIds})
    ),
    ...(pushSettings ? [upsertCloudRecord(uid, 'settings', mergedSettings, tracker)] : []),
  ]);

  return {
    ...normalizedLocalDb,
    exportedAt: new Date().toISOString(),
    clients: clientMerge.merged,
    stations: stationDedup.dedupedStations,
    assetModels: modelMerge.merged,
    assets: stationDedup.mergedAssets,
    incidents: incidentMerge.merged,
    workOrders: woMerge.merged,
    journalEntries: journalMerge.merged,
    maintenanceSchedules: maintMerge.merged,
    documents: docMerge.merged,
    aiConversations: aiMerge.merged,
    settings: mergedSettings,
  };
}

export interface RealtimeSyncCallbacks {
  onCollectionSnapshot: (
    collectionName: SyncCollectionName,
    records: Record<string, unknown>[],
    removedIds: string[]
  ) => void;
  onSyncActivity: () => void;
  onError: (error: unknown) => void;
}

export function startRealtimeCloudSync(
  uid: string,
  tracker: RemoteTracker,
  callbacks: RealtimeSyncCallbacks
): Unsubscribe {
  const safeUid = sanitizeFirestoreId(uid, '');
  if (!safeUid) return () => {};

  const collections: SyncCollectionName[] = [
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
  ];

  const unsubscribers = collections.map((colName) => {
    const path = `users/${safeUid}/${colName}`;
    const q = query(
      collection(firestoreDb, 'users', safeUid, colName),
      where('ownerId', '==', safeUid)
    );

    return onSnapshot(
      q,
      (snapshot) => {
        if (snapshot.metadata.hasPendingWrites) {
          return;
        }
        const docs = snapshot.docs.map((d) =>
          fromFirestoreData<Record<string, unknown>>(d.data({serverTimestamps: 'estimate'}))
        );

        tracker.remoteIds[colName] = new Set(snapshot.docs.map((d) => d.id));
        if (colName === 'incidents') {
          tracker.terminalIds.incidents = new Set(
            snapshot.docs.filter((d) => d.data()?.status === 'Closed').map((d) => d.id)
          );
        }
        if (colName === 'workOrders') {
          tracker.terminalIds.workOrders = new Set(
            snapshot.docs.filter((d) => d.data()?.status === 'Cancelled').map((d) => d.id)
          );
        }

        const removedIds = snapshot
          .docChanges()
          .filter((ch) => ch.type === 'removed')
          .map((ch) => ch.doc.id);

        callbacks.onCollectionSnapshot(colName, docs, removedIds);
        callbacks.onSyncActivity();
      },
      (error) => {
        try {
          handleFirestoreError(error, OperationType.GET, path);
        } catch (structuredErr) {
          callbacks.onError(structuredErr);
        }
      }
    );
  });

  return () => {
    for (const unsub of unsubscribers) {
      unsub();
    }
  };
}
