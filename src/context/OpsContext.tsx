import React, {createContext, useCallback, useContext, useEffect, useRef, useState} from 'react';
import {
  onAuthStateChanged,
  signInWithPopup,
  signOut,
  type Unsubscribe,
  type User,
} from 'firebase/auth';
import {
  createInitialSeedData,
  deleteRecord,
  loadDatabase,
  putRecord,
  saveEntireDatabase,
} from '../db/database';
import {
  createEmptyRemoteTracker,
  deleteCloudRecord,
  startRealtimeCloudSync,
  syncWorkspaceWithCloud,
  upsertCloudRecord,
  type RemoteTracker,
  type SyncCollectionName,
} from '../db/firestoreSync';
import {
  convertPortalAssetActionToAsset,
  createPortalInviteRecord,
  convertPortalTicketToIncident,
  deletePortalMirrorForClient,
  deletePortalTicketIfExists,
  fetchMyPortalInvites,
  fetchTechnicianPortalAssetActions,
  fetchTechnicianPortalInvites,
  markPortalAssetActionProcessed,
  normalizePortalEmail,
  parsePortalClientParam,
  revokePortalInviteRecord,
  subscribeClientPortalSite,
  subscribeClientPortalTickets,
  subscribeTechnicianPortalAssetActions,
  subscribeTechnicianPortalTickets,
  submitClientPortalAssetAdd,
  submitClientPortalAssetRemove,
  submitClientPortalTicket,
  syncClientPortalSite,
  syncFullPortalForClient,
  syncPortalTicketFromIncident,
} from '../db/portalSync';
import {auth, firebaseConfig, googleProvider} from '../firebase';
import type {
  AIConversation,
  AppDatabasePayload,
  AppSettings,
  Asset,
  AssetCategory,
  AssetModel,
  AssetStatus,
  AttachmentRef,
  Client,
  DesignLayoutMode,
  Incident,
  IncidentSeverity,
  IncidentStatus,
  MaintenanceSchedule,
  MoreSubView,
  PortalAssetAction,
  PortalInvite,
  PortalSite,
  PortalTicket,
  PrimaryTab,
  Station,
  TechnicalDocument,
  TechnicianJournalEntry,
  WorkOrder,
  WorkOrderActivity,
} from '../types/ops';
import {
  buildClonedStationBundle,
  deduplicateStations,
  deriveStationsToBackfill,
  deterministicStationId,
  normalizeStationKey,
  removeIncidentAndUnlinkReferences,
} from '../utils/analytics';
import {createUuid, generateNextReadableId} from '../utils/idGenerator';

interface PdfPreviewState {
  blob: Blob;
  filename: string;
  title: string;
}

export type CloudSyncState = 'local' | 'syncing' | 'synced' | 'offline' | 'error';

export interface CloudAuthUserSummary {
  uid: string;
  email: string;
  displayName: string;
  photoURL: string;
}

interface OpsContextValue {
  loading: boolean;
  db: AppDatabasePayload;
  activeClientId: string;
  setActiveClientId: (id: string) => void;
  activeTab: PrimaryTab;
  setActiveTab: (tab: PrimaryTab) => void;
  moreSubView: MoreSubView;
  setMoreSubView: (sub: MoreSubView) => void;
  selectedAssetId: string | null;
  setSelectedAssetId: (id: string | null) => void;
  selectedIncidentId: string | null;
  setSelectedIncidentId: (id: string | null) => void;
  selectedWorkOrderId: string | null;
  setSelectedWorkOrderId: (id: string | null) => void;
  pdfPreview: PdfPreviewState | null;
  openPdfPreview: (blob: Blob, filename: string, title: string) => void;
  closePdfPreview: () => void;
  aiLaunch: {prompt: string; mode: string; seq: number} | null;
  launchAiAssistant: (prompt: string, mode?: string) => void;
  designLayout: DesignLayoutMode;
  setDesignLayout: (layout: DesignLayoutMode) => void;
  showLayoutCompare: boolean;
  setShowLayoutCompare: (show: boolean) => void;

  // Cloud Sync & Auth
  authReady: boolean;
  authUser: CloudAuthUserSummary | null;
  syncState: CloudSyncState;
  lastSyncedAt: string | null;
  syncError: string | null;
  quotaUpgradeUrl: string | null;
  signInWithGoogle: () => Promise<void>;
  signOutFromCloud: () => Promise<void>;
  syncNow: () => Promise<void>;

  // Client Portal
  isPortalLinkMode: boolean;
  portalLinkClientId: string;
  portalAccessChecking: boolean;
  exitPortalLinkMode: () => void;
  isClientPortalUser: boolean;
  portalInvites: PortalInvite[];
  portalSitesByClient: Record<string, PortalSite>;
  portalTickets: PortalTicket[];
  activePortalClientId: string;
  setActivePortalClientId: (clientId: string) => void;
  previewClientPortalId: string | null;
  setPreviewClientPortalId: (clientId: string | null) => void;
  inviteClientPortalUser: (
    clientId: string,
    email: string,
    contactName: string
  ) => Promise<PortalInvite>;
  revokeClientPortalInvite: (inviteId: string) => Promise<void>;
  submitClientPortalIssue: (input: {
    clientId: string;
    title: string;
    assetId: string;
    severity: IncidentSeverity;
    symptoms: string;
    description: string;
    customerImpact: string;
    attachments: AttachmentRef[];
  }) => Promise<void>;
  addClientPortalAsset: (input: {
    clientId: string;
    name: string;
    category: AssetCategory;
    stationName: string;
    location: string;
  }) => Promise<void>;
  removeClientPortalAsset: (input: {
    clientId: string;
    assetId: string;
  }) => Promise<void>;

  // Navigation helpers
  navigateToAsset: (assetId: string) => void;
  navigateToIncident: (incidentId: string) => void;
  navigateToWorkOrder: (workOrderId: string) => void;
  navigateToMoreSubView: (sub: MoreSubView) => void;

  // Client CRUD
  saveClient: (
    client: Omit<Client, 'id' | 'readableId' | 'createdAt' | 'updatedAt'> & {id?: string}
  ) => Promise<Client>;
  deleteClient: (clientId: string, mergeIntoClientId?: string) => Promise<void>;

  // Station & Hardware Model CRUD
  saveStation: (
    station: Omit<Station, 'id' | 'readableId' | 'createdAt' | 'updatedAt'> & {id?: string}
  ) => Promise<Station>;
  deleteStation: (stationId: string) => Promise<void>;
  cloneStationWithAssets: (input: {
    sourceStationId?: string;
    sourceStationName?: string;
    clientId: string;
    targetName: string;
    targetZone?: string;
    sourceAssetIds: string[];
  }) => Promise<{station: Station; assets: Asset[]}>;
  saveAssetModel: (
    model: Omit<AssetModel, 'id' | 'readableId' | 'createdAt' | 'updatedAt'> & {id?: string},
    syncLinkedAssets?: boolean
  ) => Promise<AssetModel>;
  deleteAssetModel: (modelId: string) => Promise<void>;

  // Asset CRUD
  saveAsset: (
    asset: Omit<Asset, 'id' | 'readableId' | 'createdAt' | 'updatedAt'> & {id?: string}
  ) => Promise<Asset>;
  bulkUpdateAssets: (
    assetIds: string[],
    patch: {
      stationId?: string;
      stationName?: string;
      location?: string;
      status?: AssetStatus;
      archived?: boolean;
    }
  ) => Promise<void>;
  toggleArchiveAsset: (assetId: string) => Promise<void>;

  // Incident CRUD
  saveIncident: (
    incident: Omit<Incident, 'id' | 'readableId' | 'createdAt' | 'updatedAt'> & {id?: string}
  ) => Promise<Incident>;
  transitionIncidentStatus: (
    incidentId: string,
    newStatus: IncidentStatus,
    notes: string,
    actor?: string
  ) => Promise<void>;
  deleteIncident: (incidentId: string) => Promise<void>;

  // Work Order CRUD
  saveWorkOrder: (
    wo: Omit<WorkOrder, 'id' | 'readableId' | 'createdAt' | 'updatedAt'> & {id?: string}
  ) => Promise<WorkOrder>;
  addWorkOrderActivity: (
    workOrderId: string,
    activity: Omit<WorkOrderActivity, 'id' | 'readableId' | 'workOrderId'>
  ) => Promise<void>;
  toggleWorkOrderTimer: (workOrderId: string, action: 'start' | 'pause' | 'stop') => Promise<void>;

  // Journal, Maintenance, Documents, AI, Settings
  saveJournalEntry: (
    entry: Omit<TechnicianJournalEntry, 'id' | 'readableId' | 'createdAt' | 'updatedAt'> & {
      id?: string;
    }
  ) => Promise<TechnicianJournalEntry>;
  saveMaintenanceSchedule: (
    sched: Omit<MaintenanceSchedule, 'id' | 'readableId' | 'createdAt' | 'updatedAt'> & {
      id?: string;
    }
  ) => Promise<MaintenanceSchedule>;
  saveDocument: (
    doc: Omit<TechnicalDocument, 'id' | 'readableId' | 'createdAt' | 'updatedAt'> & {id?: string}
  ) => Promise<TechnicalDocument>;
  deleteDocument: (docId: string) => Promise<void>;
  saveAIConversation: (conv: AIConversation) => Promise<void>;
  updateSettings: (partial: Partial<AppSettings>) => Promise<void>;
  restoreDatabase: (nextData: AppDatabasePayload) => Promise<void>;
  resetWorkspace: () => Promise<void>;
}

const OpsContext = createContext<OpsContextValue | null>(null);

function parseTimestampMs(iso?: string): number {
  if (!iso) return 0;
  const ms = Date.parse(iso);
  return Number.isFinite(ms) ? ms : 0;
}

function classifyCloudError(err: unknown): {
  isOffline: boolean;
  isQuota: boolean;
  isFreeReadQuota: boolean;
  message: string;
} {
  let raw = err instanceof Error ? err.message : String(err);
  try {
    const parsed = JSON.parse(raw) as {error?: string};
    if (parsed && typeof parsed.error === 'string') {
      raw = parsed.error;
    }
  } catch {
    // Plain error message
  }
  const lower = raw.toLowerCase();
  const isOffline =
    (typeof navigator !== 'undefined' && !navigator.onLine) ||
    lower.includes('client is offline') ||
    lower.includes('network error') ||
    lower.includes('failed to get document because the client is offline');
  const isQuota = lower.includes('quota exceeded');
  const isFreeReadQuota = raw.includes(
    "Quota exceeded for quota metric 'Free daily read units per project (free tier database)'"
  );
  return {isOffline, isQuota, isFreeReadQuota, message: raw};
}

function mergeSnapshotIntoLocalArray<T extends {id: string; updatedAt?: string}>(
  collectionName: SyncCollectionName,
  localItems: T[],
  remoteItems: T[],
  removedIds: string[]
): {nextItems: T[]; recordsToPersistLocally: T[]} {
  const removedSet = new Set(removedIds);
  const localMap = new Map(localItems.map((item) => [item.id, item]));
  const remoteMap = new Map(remoteItems.map((item) => [item.id, item]));

  const nextMap = new Map<string, T>();
  const recordsToPersistLocally: T[] = [];

  for (const [id, localItem] of localMap.entries()) {
    if (removedSet.has(id) && !remoteMap.has(id)) {
      continue;
    }
    if (!remoteMap.has(id)) {
      // Keep unsynced local records unless explicitly deleted in snapshot diff
      nextMap.set(id, localItem);
    }
  }

  for (const [id, remoteItem] of remoteMap.entries()) {
    const localItem = localMap.get(id);
    if (!localItem) {
      nextMap.set(id, remoteItem);
      recordsToPersistLocally.push(remoteItem);
      continue;
    }
    const localMs = parseTimestampMs(localItem.updatedAt);
    const remoteMs = parseTimestampMs(remoteItem.updatedAt);
    if (localMs > remoteMs + 2500) {
      nextMap.set(id, localItem);
    } else {
      let mergedItem = remoteItem;
      if (collectionName === 'documents') {
        const rDoc = remoteItem as unknown as TechnicalDocument;
        const lDoc = localItem as unknown as TechnicalDocument;
        if (
          rDoc.attachment &&
          !rDoc.attachment.dataUrl &&
          lDoc.attachment &&
          lDoc.attachment.id === rDoc.attachment.id &&
          lDoc.attachment.dataUrl
        ) {
          mergedItem = {
            ...remoteItem,
            attachment: {...rDoc.attachment, dataUrl: lDoc.attachment.dataUrl},
          };
        }
      } else {
        for (const field of ['photos', 'attachments'] as const) {
          const rArr = (remoteItem as Record<string, unknown>)[field] as AttachmentRef[] | undefined;
          const lArr = (localItem as Record<string, unknown>)[field] as AttachmentRef[] | undefined;
          if (Array.isArray(rArr) && Array.isArray(lArr)) {
            const localAttMap = new Map(lArr.map((a) => [a.id, a]));
            const restored = rArr.map((att) =>
              !att.dataUrl && localAttMap.get(att.id)?.dataUrl
                ? {...att, dataUrl: localAttMap.get(att.id)!.dataUrl}
                : att
            );
            mergedItem = {...mergedItem, [field]: restored};
          }
        }
      }
      nextMap.set(id, mergedItem);
      recordsToPersistLocally.push(mergedItem);
    }
  }

  return {
    nextItems: Array.from(nextMap.values()),
    recordsToPersistLocally,
  };
}

export const OpsProvider: React.FC<{children: React.ReactNode}> = ({children}) => {
  const [loading, setLoading] = useState(true);
  const [db, setDb] = useState<AppDatabasePayload>(() => createInitialSeedData());
  const dbRef = useRef<AppDatabasePayload>(db);
  dbRef.current = db;

  const [activeClientId, setActiveClientId] = useState<string>('');
  const activeClientIdRef = useRef<string>(activeClientId);
  activeClientIdRef.current = activeClientId;

  const [activeTab, setActiveTab] = useState<PrimaryTab>('dashboard');
  const [moreSubView, setMoreSubView] = useState<MoreSubView>('menu');
  const [selectedAssetId, setSelectedAssetId] = useState<string | null>(null);
  const [selectedIncidentId, setSelectedIncidentId] = useState<string | null>(null);
  const [selectedWorkOrderId, setSelectedWorkOrderId] = useState<string | null>(null);
  const [pdfPreview, setPdfPreview] = useState<PdfPreviewState | null>(null);
  const [aiLaunch, setAiLaunch] = useState<{prompt: string; mode: string; seq: number} | null>(null);
  const [designLayout, setDesignLayoutState] = useState<DesignLayoutMode>(() => {
    try {
      const saved = localStorage.getItem('sakinah_design_layout');
      if (saved === 'editorial' || saved === 'workbench' || saved === 'swiss' || saved === 'tiles') {
        return saved;
      }
    } catch {
      // Ignore storage access errors
    }
    return 'editorial';
  });
  const [showLayoutCompare, setShowLayoutCompareState] = useState<boolean>(() => {
    try {
      const saved = localStorage.getItem('sakinah_layout_compare_open');
      if (saved === 'false') return false;
    } catch {
      // Ignore storage access errors
    }
    return true;
  });

  const setDesignLayout = useCallback((layout: DesignLayoutMode) => {
    setDesignLayoutState(layout);
    try {
      localStorage.setItem('sakinah_design_layout', layout);
    } catch {
      // Ignore storage access errors
    }
  }, []);

  const setShowLayoutCompare = useCallback((show: boolean) => {
    setShowLayoutCompareState(show);
    try {
      localStorage.setItem('sakinah_layout_compare_open', show ? 'true' : 'false');
    } catch {
      // Ignore storage access errors
    }
  }, []);

  // Firebase Auth + Cloud Sync State
  const [authReady, setAuthReady] = useState(false);
  const [authUser, setAuthUser] = useState<CloudAuthUserSummary | null>(null);
  const firebaseUserRef = useRef<User | null>(null);
  const [syncState, setSyncState] = useState<CloudSyncState>('local');
  const [lastSyncedAt, setLastSyncedAt] = useState<string | null>(null);
  const [syncError, setSyncError] = useState<string | null>(null);
  const [quotaUpgradeUrl, setQuotaUpgradeUrl] = useState<string | null>(null);
  const quotaBlockedRef = useRef(false);

  const remoteTrackerRef = useRef<RemoteTracker>(createEmptyRemoteTracker());
  const realtimeUnsubRef = useRef<Unsubscribe | null>(null);
  const portalUnsubsRef = useRef<Unsubscribe[]>([]);
  const syncQueueRef = useRef<Promise<void>>(Promise.resolve());

  // Client Portal State
  const initialPortalParam =
    typeof window !== 'undefined'
      ? parsePortalClientParam(window.location.search)
      : {isPortalMode: false, preferredClientId: ''};
  const [isPortalLinkMode, setIsPortalLinkMode] = useState(initialPortalParam.isPortalMode);
  const [portalLinkClientId, setPortalLinkClientId] = useState(
    initialPortalParam.preferredClientId
  );
  const portalLinkClientIdRef = useRef(portalLinkClientId);
  portalLinkClientIdRef.current = portalLinkClientId;
  const [portalAccessChecking, setPortalAccessChecking] = useState(false);

  const exitPortalLinkMode = useCallback(() => {
    setIsPortalLinkMode(false);
    setPortalLinkClientId('');
    if (typeof window !== 'undefined') {
      try {
        const url = new URL(window.location.href);
        url.searchParams.delete('portal');
        const nextUrl = `${url.pathname}${url.search}${url.hash}`;
        window.history.replaceState({}, '', nextUrl);
      } catch {
        // Ignore URL rewrite errors
      }
    }
  }, []);

  const [isClientPortalUser, setIsClientPortalUser] = useState(false);
  const isClientPortalUserRef = useRef(false);
  isClientPortalUserRef.current = isClientPortalUser;

  const [portalInvites, setPortalInvites] = useState<PortalInvite[]>([]);
  const portalInvitesRef = useRef<PortalInvite[]>([]);
  portalInvitesRef.current = portalInvites;

  const [portalSitesByClient, setPortalSitesByClient] = useState<Record<string, PortalSite>>({});
  const portalSitesRef = useRef<Record<string, PortalSite>>({});
  portalSitesRef.current = portalSitesByClient;

  const [portalTickets, setPortalTickets] = useState<PortalTicket[]>([]);
  const [activePortalClientId, setActivePortalClientId] = useState('');
  const [previewClientPortalId, setPreviewClientPortalId] = useState<string | null>(null);
  const deletedIncidentIdsRef = useRef<Set<string>>(new Set());
  const processedAssetActionIdsRef = useRef<Set<string>>(new Set());

  // Promise resolving once local IndexedDB is loaded
  const localLoadPromiseRef = useRef<Promise<AppDatabasePayload> | null>(null);

  useEffect(() => {
    let mounted = true;
    const loadPromise = loadDatabase()
      .then(async (loaded) => {
        let currentStations = loaded.stations || [];
        let currentAssets = loaded.assets;

        const initialDedup = deduplicateStations(currentStations, currentAssets);
        let changedLocally = false;
        if (
          initialDedup.removedStationIds.length > 0 ||
          initialDedup.updatedWinnerStations.length > 0 ||
          initialDedup.updatedAssets.length > 0
        ) {
          changedLocally = true;
          currentStations = initialDedup.dedupedStations;
          currentAssets = initialDedup.mergedAssets;
          for (const dupId of initialDedup.removedStationIds) {
            await deleteRecord('stations', dupId);
          }
          for (const st of initialDedup.updatedWinnerStations) {
            await putRecord('stations', st);
          }
          for (const a of initialDedup.updatedAssets) {
            await putRecord('assets', a);
          }
        }

        const {newStations, updatedAssets} = deriveStationsToBackfill(
          currentStations,
          currentAssets
        );
        if (newStations.length > 0 || updatedAssets.length > 0) {
          changedLocally = true;
          const assetMap = new Map(updatedAssets.map((a) => [a.id, a]));
          currentStations = [...currentStations, ...newStations];
          currentAssets = currentAssets.map((a) => assetMap.get(a.id) ?? a);
          for (const st of newStations) await putRecord('stations', st);
          for (const a of updatedAssets) await putRecord('assets', a);
        }

        const normalized = changedLocally
          ? {
              ...loaded,
              stations: currentStations,
              assets: currentAssets,
            }
          : loaded;
        if (mounted) {
          setDb(normalized);
          dbRef.current = normalized;
          const initialClient = normalized.settings.defaultClientId || normalized.clients[0]?.id || '';
          setActiveClientId(initialClient);
          setLoading(false);
        }
        return normalized;
      })
      .catch(() => {
        if (mounted) setLoading(false);
        return dbRef.current;
      });
    localLoadPromiseRef.current = loadPromise;
    return () => {
      mounted = false;
    };
  }, []);

  useEffect(() => {
    const root = document.documentElement;
    if (db.settings.theme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    root.dataset.palette = db.settings.colorPalette || 'sakinah';
    root.dataset.layout = designLayout;
  }, [db.settings.theme, db.settings.colorPalette, designLayout]);

  const handleCloudError = useCallback((err: unknown) => {
    const info = classifyCloudError(err);
    if (info.isOffline) {
      setSyncState('offline');
      setSyncError(null);
      return;
    }
    if (info.isQuota) {
      quotaBlockedRef.current = true;
      setSyncState('error');
      setSyncError(
        'Daily free-tier Firestore quota exceeded. Quota resets tomorrow; your changes stay safely saved locally on this device.'
      );
      if (info.isFreeReadQuota) {
        setQuotaUpgradeUrl(
          `https://console.firebase.google.com/project/${firebaseConfig.projectId}/firestore/databases/${firebaseConfig.firestoreDatabaseId}/data?openUpgradeDialog=true`
        );
      }
      return;
    }
    setSyncState('error');
    setSyncError(info.message);
  }, []);

  const applyRemoteSnapshot = useCallback(
    (
      collectionName: SyncCollectionName,
      remoteRecords: Record<string, unknown>[],
      removedIds: string[]
    ) => {
      for (const id of removedIds) {
        void deleteRecord(collectionName, id);
      }

      let toPersist: Array<{col: SyncCollectionName; rec: unknown}> = [];
      let dedupRemovedStationIds: string[] = [];

      setDb((prev) => {
        if (collectionName === 'settings') {
          const remoteSettings = remoteRecords[0] as unknown as AppSettings | undefined;
          if (!remoteSettings) return prev;
          const localMs = parseTimestampMs(prev.settings.updatedAt);
          const remoteMs = parseTimestampMs(remoteSettings.updatedAt);
          if (localMs > remoteMs + 2500) {
            return prev;
          }
          const nextSettings = {...prev.settings, ...remoteSettings};
          toPersist = [{col: 'settings', rec: nextSettings}];
          return {...prev, settings: nextSettings};
        }

        const currentArr = prev[collectionName] as Array<{id: string; updatedAt?: string}>;
        const incomingArr = remoteRecords as Array<{id: string; updatedAt?: string}>;
        const {nextItems, recordsToPersistLocally} = mergeSnapshotIntoLocalArray(
          collectionName,
          currentArr,
          incomingArr,
          removedIds
        );
        toPersist = recordsToPersistLocally.map((rec) => ({col: collectionName, rec}));

        if (collectionName === 'stations' || collectionName === 'assets') {
          const nextStationsCandidate =
            collectionName === 'stations' ? (nextItems as Station[]) : prev.stations || [];
          const nextAssetsCandidate =
            collectionName === 'assets' ? (nextItems as Asset[]) : prev.assets;
          const dedup = deduplicateStations(nextStationsCandidate, nextAssetsCandidate);
          if (
            dedup.removedStationIds.length > 0 ||
            dedup.updatedWinnerStations.length > 0 ||
            dedup.updatedAssets.length > 0
          ) {
            dedupRemovedStationIds = dedup.removedStationIds;
            const removedSet = new Set(dedup.removedStationIds);
            toPersist = toPersist.filter(
              (entry) =>
                !(entry.col === 'stations' && removedSet.has((entry.rec as Station).id))
            );
            for (const st of dedup.updatedWinnerStations) {
              toPersist.push({col: 'stations', rec: st});
            }
            for (const a of dedup.updatedAssets) {
              toPersist.push({col: 'assets', rec: a});
            }
            return {
              ...prev,
              stations: dedup.dedupedStations,
              assets: dedup.mergedAssets,
            };
          }
        }

        return {
          ...prev,
          [collectionName]: nextItems,
        };
      });

      for (const entry of toPersist) {
        void putRecord(entry.col, entry.rec as never);
      }
      for (const dupId of dedupRemovedStationIds) {
        void deleteRecord('stations', dupId);
        const user = firebaseUserRef.current;
        if (user && user.emailVerified && !quotaBlockedRef.current && navigator.onLine) {
          void deleteCloudRecord(user.uid, 'stations', dupId, remoteTrackerRef.current).catch(
            () => {}
          );
        }
      }

      if (collectionName === 'clients' && remoteRecords.length > 0) {
        const remoteClients = remoteRecords as unknown as Client[];
        const currentActive = activeClientIdRef.current;
        const allKnownClients = dbRef.current.clients;
        if (currentActive && !allKnownClients.some((c) => c.id === currentActive)) {
          setActiveClientId(remoteClients[0].id);
        }
      }
    },
    []
  );

  const runInitialAndManualSync = useCallback(
    async (user: User, localSnapshot: AppDatabasePayload) => {
      if (quotaBlockedRef.current) return;
      if (typeof navigator !== 'undefined' && !navigator.onLine) {
        setSyncState('offline');
        return;
      }

      setSyncState('syncing');
      setSyncError(null);
      try {
        const syncedDb = await syncWorkspaceWithCloud(user, localSnapshot, remoteTrackerRef.current);
        await saveEntireDatabase(syncedDb);
        dbRef.current = syncedDb;
        setDb(syncedDb);

        const preferredClient =
          syncedDb.clients.find((c) => c.id === activeClientIdRef.current)?.id ||
          syncedDb.settings.defaultClientId ||
          syncedDb.clients[0]?.id ||
          '';
        setActiveClientId(preferredClient);

        setSyncState('synced');
        setLastSyncedAt(new Date().toISOString());
      } catch (err) {
        handleCloudError(err);
      }
    },
    [handleCloudError]
  );

  const clearPortalListeners = useCallback(() => {
    for (const unsub of portalUnsubsRef.current) {
      unsub();
    }
    portalUnsubsRef.current = [];
  }, []);

  const importPortalTicketsIntoTechnicianWorkspace = useCallback(
    (user: User, tickets: PortalTicket[]) => {
      if (isClientPortalUserRef.current || !user.emailVerified) return;
      const currentDb = dbRef.current;
      const newIncidents: Incident[] = [];

      for (const ticket of tickets) {
        if (ticket.archived) continue;
        if (deletedIncidentIdsRef.current.has(ticket.id)) continue;
        if (currentDb.incidents.some((i) => i.id === ticket.id)) continue;
        if (!currentDb.clients.some((c) => c.id === ticket.clientId)) continue;
        newIncidents.push(convertPortalTicketToIncident(ticket));
      }

      if (newIncidents.length === 0) return;

      for (const inc of newIncidents) {
        void putRecord('incidents', inc);
      }

      setDb((prev) => {
        const deduped = newIncidents.filter((ni) => !prev.incidents.some((i) => i.id === ni.id));
        if (deduped.length === 0) return prev;
        const next = {
          ...prev,
          incidents: [...deduped, ...prev.incidents],
        };
        dbRef.current = next;
        return next;
      });

      const validClientIds = new Set(currentDb.clients.map((c) => c.id));
      for (const inc of newIncidents) {
        const fallbackClientRecord = currentDb.clients.find((c) => c.id === inc.clientId);
        syncQueueRef.current = syncQueueRef.current
          .catch(() => {})
          .then(() =>
            upsertCloudRecord(user.uid, 'incidents', inc, remoteTrackerRef.current, {
              validClientIds,
              fallbackClientRecord,
            })
          )
          .catch(handleCloudError);
      }
    },
    [handleCloudError]
  );

  const processClientPortalAssetActions = useCallback(
    async (user: User, actions: PortalAssetAction[], resyncPortalSites = true) => {
      if (isClientPortalUserRef.current || !user.emailVerified || actions.length === 0) return;

      const unprocessed = actions.filter(
        (act) => !act.processed && !processedAssetActionIdsRef.current.has(act.id)
      );
      if (unprocessed.length === 0) return;

      for (const act of unprocessed) {
        processedAssetActionIdsRef.current.add(act.id);
      }

      const currentDb = dbRef.current;
      let nextStations = [...(currentDb.stations || [])];
      let nextAssets = [...currentDb.assets];
      const newStationsToPush: Station[] = [];
      const changedAssetsToPush: Asset[] = [];
      const affectedClientIds = new Set<string>();
      const actionIdsToMark: string[] = [];
      const now = new Date().toISOString();

      for (const act of unprocessed) {
        actionIdsToMark.push(act.id);
        const clientExists = currentDb.clients.some((c) => c.id === act.clientId);
        if (!clientExists) continue;

        if (act.action === 'add') {
          if (nextAssets.some((a) => a.id === act.assetId)) {
            affectedClientIds.add(act.clientId);
            continue;
          }

          let resolvedStationId = '';
          let resolvedStationName = (act.assetSummary.stationName || '').trim();
          if (resolvedStationName) {
            const key = normalizeStationKey(act.clientId, resolvedStationName);
            const matchedStation = nextStations.find(
              (s) => !s.archived && normalizeStationKey(s.clientId, s.name) === key
            );
            if (matchedStation) {
              resolvedStationId = matchedStation.id;
              resolvedStationName = matchedStation.name;
            } else {
              const detId = deterministicStationId(act.clientId, resolvedStationName);
              const idUsed = nextStations.some((s) => s.id === detId);
              const createdStation: Station = {
                id: idUsed ? createUuid() : detId,
                readableId: generateNextReadableId(
                  'STN',
                  nextStations.map((s) => s.readableId)
                ),
                clientId: act.clientId,
                name: resolvedStationName,
                zone: (act.assetSummary.location || '').trim(),
                stationType: '',
                powerNetworkNotes: '',
                notes: '',
                archived: false,
                createdAt: now,
                updatedAt: now,
              };
              resolvedStationId = createdStation.id;
              nextStations = [...nextStations, createdStation];
              newStationsToPush.push(createdStation);
              await putRecord('stations', createdStation);
            }
          }

          const readableId = generateNextReadableId(
            'ASSET',
            nextAssets.map((a) => a.readableId)
          );
          const importedAsset = convertPortalAssetActionToAsset(act, {
            readableId,
            stationId: resolvedStationId,
            stationName: resolvedStationName,
          });
          nextAssets = [importedAsset, ...nextAssets];
          changedAssetsToPush.push(importedAsset);
          await putRecord('assets', importedAsset);
          affectedClientIds.add(act.clientId);
        } else if (act.action === 'remove') {
          const idx = nextAssets.findIndex((a) => a.id === act.assetId);
          if (idx >= 0 && !nextAssets[idx].archived) {
            const target = nextAssets[idx];
            const actorLabel = act.actorName || act.actorEmail || 'Client Portal';
            const removalNote = `Removed via Client Portal by ${actorLabel}.`;
            const archivedAsset: Asset = {
              ...target,
              archived: true,
              status: 'Retired',
              notes: target.notes ? `${target.notes}\n${removalNote}` : removalNote,
              updatedAt: now,
            };
            nextAssets = nextAssets.map((a) => (a.id === archivedAsset.id ? archivedAsset : a));
            changedAssetsToPush.push(archivedAsset);
            await putRecord('assets', archivedAsset);
            affectedClientIds.add(act.clientId);
          }
        }
      }

      let latestDb = currentDb;
      if (newStationsToPush.length > 0 || changedAssetsToPush.length > 0) {
        const addedIds = new Set(changedAssetsToPush.map((a) => a.id));
        const changedMap = new Map(changedAssetsToPush.map((a) => [a.id, a]));
        const updatedExistingNow = currentDb.assets.map((a) => changedMap.get(a.id) ?? a);
        const newlyAddedNow = changedAssetsToPush.filter(
          (ca) => !currentDb.assets.some((pa) => pa.id === ca.id)
        );
        const existingStationIds = new Set((currentDb.stations || []).map((s) => s.id));
        latestDb = {
          ...currentDb,
          stations: [
            ...(currentDb.stations || []),
            ...newStationsToPush.filter((st) => !existingStationIds.has(st.id)),
          ],
          assets: [
            ...newlyAddedNow,
            ...updatedExistingNow.filter((a) => !addedIds.has(a.id) || changedMap.has(a.id)),
          ],
        };
        dbRef.current = latestDb;

        setDb((prev) => {
          const updatedExisting = prev.assets.map((a) => changedMap.get(a.id) ?? a);
          const newlyAdded = changedAssetsToPush.filter(
            (ca) => !prev.assets.some((pa) => pa.id === ca.id)
          );
          const prevStationIds = new Set((prev.stations || []).map((s) => s.id));
          const mergedStations = [
            ...(prev.stations || []),
            ...newStationsToPush.filter((st) => !prevStationIds.has(st.id)),
          ];
          const next = {
            ...prev,
            stations: mergedStations,
            assets: [
              ...newlyAdded,
              ...updatedExisting.filter((a) => !addedIds.has(a.id) || changedMap.has(a.id)),
            ],
          };
          dbRef.current = next;
          return next;
        });

        const validClientIds = new Set(latestDb.clients.map((c) => c.id));
        for (const st of newStationsToPush) {
          const fallbackClientRecord = latestDb.clients.find((c) => c.id === st.clientId);
          syncQueueRef.current = syncQueueRef.current
            .catch(() => {})
            .then(() =>
              upsertCloudRecord(user.uid, 'stations', st, remoteTrackerRef.current, {
                validClientIds,
                fallbackClientRecord,
              })
            )
            .catch(handleCloudError);
        }
        for (const assetRec of changedAssetsToPush) {
          const fallbackClientRecord = latestDb.clients.find((c) => c.id === assetRec.clientId);
          syncQueueRef.current = syncQueueRef.current
            .catch(() => {})
            .then(() =>
              upsertCloudRecord(user.uid, 'assets', assetRec, remoteTrackerRef.current, {
                validClientIds,
                fallbackClientRecord,
              })
            )
            .catch(handleCloudError);
        }
      }

      for (const actionId of actionIdsToMark) {
        void markPortalAssetActionProcessed(actionId).catch(() => {});
      }

      if (resyncPortalSites && affectedClientIds.size > 0) {
        for (const cid of affectedClientIds) {
          const invitesForClient = portalInvitesRef.current.filter(
            (i) => i.active && i.clientId === cid
          );
          const clientRec = latestDb.clients.find((c) => c.id === cid);
          if (clientRec && invitesForClient.length > 0) {
            const emails = invitesForClient.map((i) => i.contactEmail);
            syncQueueRef.current = syncQueueRef.current
              .catch(() => {})
              .then(() =>
                syncClientPortalSite({
                  ownerUid: user.uid,
                  client: clientRec,
                  assets: latestDb.assets,
                  settings: latestDb.settings,
                  authorizedEmails: emails,
                })
              )
              .catch(handleCloudError);
          }
        }
      }
    },
    [handleCloudError]
  );

  useEffect(() => {
    let active = true;
    const unsubAuth = onAuthStateChanged(auth, async (user) => {
      if (!active) return;

      if (realtimeUnsubRef.current) {
        realtimeUnsubRef.current();
        realtimeUnsubRef.current = null;
      }
      clearPortalListeners();

      firebaseUserRef.current = user;
      setAuthReady(true);

      if (!user) {
        remoteTrackerRef.current = createEmptyRemoteTracker();
        processedAssetActionIdsRef.current.clear();
        setAuthUser(null);
        setPortalAccessChecking(false);
        setIsClientPortalUser(false);
        setPortalInvites([]);
        setPortalSitesByClient({});
        setPortalTickets([]);
        setActivePortalClientId('');
        setPreviewClientPortalId(null);
        setSyncState('local');
        setSyncError(null);
        return;
      }

      setAuthUser({
        uid: user.uid,
        email: user.email || '',
        displayName: user.displayName || user.email || 'Authenticated User',
        photoURL: user.photoURL || '',
      });
      setPortalAccessChecking(true);

      if (localLoadPromiseRef.current) {
        await localLoadPromiseRef.current;
      }
      if (!active) return;

      // Detect whether this signed-in Google user is an invited Client Portal user
      let externalInvites: PortalInvite[] = [];
      if (user.emailVerified && user.email) {
        try {
          const allMyInvites = await fetchMyPortalInvites(user.email);
          externalInvites = allMyInvites.filter((inv) => inv.active && inv.ownerId !== user.uid);
        } catch (err) {
          // Proceed carefully; if permissions/offline prevented lookup, fall back to standard check
          void err;
        }
      }
      if (!active) return;
      setPortalAccessChecking(false);

      if (externalInvites.length > 0) {
        const preferredPortalId = portalLinkClientIdRef.current;
        setIsClientPortalUser(true);
        setPreviewClientPortalId(null);
        setPortalInvites(externalInvites);
        setActivePortalClientId((prev) =>
          preferredPortalId && externalInvites.some((i) => i.clientId === preferredPortalId)
            ? preferredPortalId
            : prev && externalInvites.some((i) => i.clientId === prev)
              ? prev
              : externalInvites[0].clientId
        );
        setSyncState('syncing');
        setSyncError(null);

        const uniqueClientIds = Array.from(new Set(externalInvites.map((i) => i.clientId)));
        const unsubs: Unsubscribe[] = uniqueClientIds.map((cid) =>
          subscribeClientPortalSite(
            cid,
            (site) => {
              setPortalSitesByClient((prev) => {
                const next = {...prev};
                if (site) next[cid] = site;
                else delete next[cid];
                return next;
              });
              setSyncState('synced');
              setLastSyncedAt(new Date().toISOString());
            },
            handleCloudError
          )
        );

        unsubs.push(
          subscribeClientPortalTickets(
            user.email || '',
            (tickets) => {
              setPortalTickets(tickets);
              setSyncState('synced');
              setLastSyncedAt(new Date().toISOString());
            },
            handleCloudError
          )
        );
        portalUnsubsRef.current = unsubs;
        return;
      }

      // Standard Technician Owner Mode
      setIsClientPortalUser(false);
      setPortalSitesByClient({});
      setPortalTickets([]);

      // Read live IndexedDB so items created during this session before signing in are preserved
      const baseLocalDb = await loadDatabase();
      if (!active) return;

      await runInitialAndManualSync(user, baseLocalDb);
      if (!active || !user.emailVerified) return;

      realtimeUnsubRef.current = startRealtimeCloudSync(user.uid, remoteTrackerRef.current, {
        onCollectionSnapshot: applyRemoteSnapshot,
        onSyncActivity: () => {
          setSyncState('synced');
          setLastSyncedAt(new Date().toISOString());
        },
        onError: handleCloudError,
      });

      // Load technician's Client Portal invitations & process pending client asset actions BEFORE syncing portalSites
      try {
        const ownedInvites = await fetchTechnicianPortalInvites(user.uid);
        if (!active) return;
        setPortalInvites(ownedInvites);
        portalInvitesRef.current = ownedInvites;

        try {
          const pendingAssetActions = await fetchTechnicianPortalAssetActions(user.uid);
          if (!active) return;
          if (pendingAssetActions.length > 0) {
            await processClientPortalAssetActions(user, pendingAssetActions, false);
          }
        } catch {
          // Non-fatal if offline or no pending actions
        }

        // Refresh portal site mirrors for clients that have active invites
        const invitedClientIds = Array.from(
          new Set(ownedInvites.filter((i) => i.active).map((i) => i.clientId))
        );
        for (const cid of invitedClientIds) {
          const clientRec = dbRef.current.clients.find((c) => c.id === cid);
          if (!clientRec) continue;
          const emails = ownedInvites
            .filter((i) => i.active && i.clientId === cid)
            .map((i) => i.contactEmail);
          void syncFullPortalForClient({
            ownerUid: user.uid,
            client: clientRec,
            assets: dbRef.current.assets,
            incidents: dbRef.current.incidents,
            settings: dbRef.current.settings,
            authorizedEmails: emails,
          }).catch(() => {});
        }
      } catch {
        // Non-fatal if offline
      }

      const techPortalUnsub = subscribeTechnicianPortalTickets(
        user.uid,
        (tickets) => importPortalTicketsIntoTechnicianWorkspace(user, tickets),
        handleCloudError
      );
      const techAssetActionsUnsub = subscribeTechnicianPortalAssetActions(
        user.uid,
        (actions) => {
          void processClientPortalAssetActions(user, actions, true);
        },
        handleCloudError
      );
      portalUnsubsRef.current = [techPortalUnsub, techAssetActionsUnsub];
    });

    return () => {
      active = false;
      unsubAuth();
      if (realtimeUnsubRef.current) {
        realtimeUnsubRef.current();
        realtimeUnsubRef.current = null;
      }
      clearPortalListeners();
    };
  }, [
    applyRemoteSnapshot,
    clearPortalListeners,
    handleCloudError,
    importPortalTicketsIntoTechnicianWorkspace,
    processClientPortalAssetActions,
    runInitialAndManualSync,
  ]);

  // Re-sync automatically when device returns online
  useEffect(() => {
    const onOnline = () => {
      const user = firebaseUserRef.current;
      if (user && !quotaBlockedRef.current && !isClientPortalUserRef.current) {
        void runInitialAndManualSync(user, dbRef.current);
      }
    };
    const onOffline = () => {
      if (firebaseUserRef.current) {
        setSyncState('offline');
      }
    };
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, [runInitialAndManualSync]);

  const syncPortalClientIfInvited = useCallback(
    (clientId: string, updatedDb?: AppDatabasePayload) => {
      const user = firebaseUserRef.current;
      if (!user || !user.emailVerified || isClientPortalUserRef.current || quotaBlockedRef.current) {
        return;
      }
      const invitesForClient = portalInvitesRef.current.filter(
        (i) => i.active && i.clientId === clientId
      );
      if (invitesForClient.length === 0) return;

      const snapshot = updatedDb || dbRef.current;
      const clientRec = snapshot.clients.find((c) => c.id === clientId);
      if (!clientRec) return;

      const emails = invitesForClient.map((i) => i.contactEmail);
      syncQueueRef.current = syncQueueRef.current
        .catch(() => {})
        .then(() =>
          syncClientPortalSite({
            ownerUid: user.uid,
            client: clientRec,
            assets: snapshot.assets,
            settings: snapshot.settings,
            authorizedEmails: emails,
          })
        )
        .catch(handleCloudError);
    },
    [handleCloudError]
  );

  const syncPortalIncidentIfInvited = useCallback(
    (incident: Incident, updatedDb?: AppDatabasePayload) => {
      const user = firebaseUserRef.current;
      if (!user || !user.emailVerified || isClientPortalUserRef.current || quotaBlockedRef.current) {
        return;
      }
      const invitesForClient = portalInvitesRef.current.filter(
        (i) => i.active && i.clientId === incident.clientId
      );
      if (invitesForClient.length === 0) return;

      const snapshot = updatedDb || dbRef.current;
      const emails = invitesForClient.map((i) => i.contactEmail);
      syncQueueRef.current = syncQueueRef.current
        .catch(() => {})
        .then(() =>
          syncPortalTicketFromIncident({
            ownerUid: user.uid,
            incident,
            assets: snapshot.assets,
            authorizedEmails: emails,
          })
        )
        .catch(handleCloudError);
    },
    [handleCloudError]
  );

  const pushRecordToCloudIfSignedIn = useCallback(
    (collectionName: SyncCollectionName, record: unknown) => {
      const user = firebaseUserRef.current;
      if (!user || !user.emailVerified || quotaBlockedRef.current || isClientPortalUserRef.current) {
        return;
      }
      if (typeof navigator !== 'undefined' && !navigator.onLine) {
        setSyncState('offline');
        return;
      }

      const validClientIds = new Set(dbRef.current.clients.map((c) => c.id));
      const recordObj = record as {clientId?: string};
      const fallbackClientRecord = recordObj?.clientId
        ? dbRef.current.clients.find((c) => c.id === recordObj.clientId)
        : undefined;

      setSyncState('syncing');
      syncQueueRef.current = syncQueueRef.current
        .catch(() => {})
        .then(() =>
          upsertCloudRecord(user.uid, collectionName, record, remoteTrackerRef.current, {
            validClientIds,
            fallbackClientRecord,
          })
        )
        .then(() => {
          setSyncState('synced');
          setLastSyncedAt(new Date().toISOString());
          setSyncError(null);
        })
        .catch(handleCloudError);
    },
    [handleCloudError]
  );

  const signInWithGoogle = useCallback(async () => {
    setSyncError(null);
    quotaBlockedRef.current = false;
    setQuotaUpgradeUrl(null);
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Sign-in cancelled or blocked.';
      setSyncState('error');
      setSyncError(msg);
    }
  }, []);

  const signOutFromCloud = useCallback(async () => {
    if (realtimeUnsubRef.current) {
      realtimeUnsubRef.current();
      realtimeUnsubRef.current = null;
    }
    clearPortalListeners();
    await signOut(auth);
    remoteTrackerRef.current = createEmptyRemoteTracker();
    processedAssetActionIdsRef.current.clear();
    setAuthUser(null);
    setIsClientPortalUser(false);
    setPortalInvites([]);
    setPortalSitesByClient({});
    setPortalTickets([]);
    setActivePortalClientId('');
    setPreviewClientPortalId(null);
    setSyncState('local');
    setSyncError(null);
  }, [clearPortalListeners]);

  const syncNow = useCallback(async () => {
    const user = firebaseUserRef.current;
    if (!user || isClientPortalUserRef.current) return;
    quotaBlockedRef.current = false;
    await syncQueueRef.current.catch(() => {});
    const liveLocal = await loadDatabase();
    await runInitialAndManualSync(user, liveLocal);
  }, [runInitialAndManualSync]);

  const openPdfPreview = useCallback((blob: Blob, filename: string, title: string) => {
    setPdfPreview({blob, filename, title});
  }, []);

  const closePdfPreview = useCallback(() => {
    setPdfPreview(null);
  }, []);

  const navigateToAsset = useCallback((assetId: string) => {
    setSelectedAssetId(assetId);
    setActiveTab('assets');
  }, []);

  const navigateToIncident = useCallback((incidentId: string) => {
    setSelectedIncidentId(incidentId);
    setActiveTab('incidents');
  }, []);

  const navigateToWorkOrder = useCallback((workOrderId: string) => {
    setSelectedWorkOrderId(workOrderId);
    setActiveTab('workOrders');
  }, []);

  const navigateToMoreSubView = useCallback((sub: MoreSubView) => {
    setMoreSubView(sub);
    setActiveTab('more');
  }, []);

  const launchAiAssistant = useCallback((prompt: string, mode = 'troubleshoot') => {
    setAiLaunch((prev) => ({prompt, mode, seq: (prev?.seq ?? 0) + 1}));
    setMoreSubView('ai');
    setActiveTab('more');
  }, []);

  const saveClient: OpsContextValue['saveClient'] = async (input) => {
    const now = new Date().toISOString();
    const existing = input.id ? db.clients.find((c) => c.id === input.id) : undefined;
    const record: Client = existing
      ? {...existing, ...input, id: existing.id, readableId: existing.readableId, updatedAt: now}
      : {
          ...input,
          id: createUuid(),
          readableId: generateNextReadableId(
            'CLIENT',
            db.clients.map((c) => c.readableId)
          ),
          createdAt: now,
          updatedAt: now,
        };
    await putRecord('clients', record);
    let nextDbSnapshot = dbRef.current;
    setDb((prev) => {
      const next = {
        ...prev,
        clients: existing
          ? prev.clients.map((c) => (c.id === record.id ? record : c))
          : [...prev.clients, record],
      };
      dbRef.current = next;
      nextDbSnapshot = next;
      return next;
    });
    pushRecordToCloudIfSignedIn('clients', record);
    syncPortalClientIfInvited(record.id, nextDbSnapshot);
    return record;
  };

  const deleteClient: OpsContextValue['deleteClient'] = async (clientId, mergeIntoClientId) => {
    const current = dbRef.current;
    const remainingClients = current.clients.filter((c) => c.id !== clientId);
    if (remainingClients.length === 0) {
      throw new Error('At least one client workspace is required.');
    }

    const targetClientId =
      mergeIntoClientId && remainingClients.some((c) => c.id === mergeIntoClientId)
        ? mergeIntoClientId
        : '';
    const now = new Date().toISOString();

    const updatedStations = (current.stations || [])
      .filter((s) => s.clientId === clientId)
      .map((s) => ({...s, clientId: targetClientId, updatedAt: now}));
    const updatedAssets = current.assets.filter((a) => a.clientId === clientId).map((a) => ({...a, clientId: targetClientId, updatedAt: now}));
    const updatedIncidents = current.incidents.filter((i) => i.clientId === clientId).map((i) => ({...i, clientId: targetClientId, updatedAt: now}));
    const updatedWorkOrders = current.workOrders.filter((w) => w.clientId === clientId).map((w) => ({...w, clientId: targetClientId, updatedAt: now}));
    const updatedJournals = current.journalEntries.filter((j) => j.clientId === clientId).map((j) => ({...j, clientId: targetClientId, updatedAt: now}));
    const updatedMaint = current.maintenanceSchedules.filter((m) => m.clientId === clientId).map((m) => ({...m, clientId: targetClientId, updatedAt: now}));
    const updatedDocs = current.documents.filter((d) => d.clientId === clientId).map((d) => ({...d, clientId: targetClientId, updatedAt: now}));
    const updatedAi = current.aiConversations.filter((c) => c.clientId === clientId).map((c) => ({...c, clientId: targetClientId, updatedAt: now}));

    const swapByMap = <T extends {id: string}>(all: T[], changed: T[]): T[] => {
      if (changed.length === 0) return all;
      const map = new Map(changed.map((x) => [x.id, x]));
      return all.map((x) => map.get(x.id) ?? x);
    };

    const nextSettings: AppSettings =
      current.settings.defaultClientId === clientId
        ? {
            ...current.settings,
            defaultClientId: targetClientId || remainingClients[0].id,
            createdAt: current.settings.createdAt || now,
            updatedAt: now,
          }
        : current.settings;

    const nextDb: AppDatabasePayload = {
      ...current,
      clients: remainingClients,
      stations: swapByMap(current.stations || [], updatedStations),
      assets: swapByMap(current.assets, updatedAssets),
      incidents: swapByMap(current.incidents, updatedIncidents),
      workOrders: swapByMap(current.workOrders, updatedWorkOrders),
      journalEntries: swapByMap(current.journalEntries, updatedJournals),
      maintenanceSchedules: swapByMap(current.maintenanceSchedules, updatedMaint),
      documents: swapByMap(current.documents, updatedDocs),
      aiConversations: swapByMap(current.aiConversations, updatedAi),
      settings: nextSettings,
    };

    for (const r of updatedStations) await putRecord('stations', r);
    for (const r of updatedAssets) await putRecord('assets', r);
    for (const r of updatedIncidents) await putRecord('incidents', r);
    for (const r of updatedWorkOrders) await putRecord('workOrders', r);
    for (const r of updatedJournals) await putRecord('journalEntries', r);
    for (const r of updatedMaint) await putRecord('maintenanceSchedules', r);
    for (const r of updatedDocs) await putRecord('documents', r);
    for (const r of updatedAi) await putRecord('aiConversations', r);
    if (nextSettings !== current.settings) {
      await putRecord('settings', nextSettings);
    }
    await deleteRecord('clients', clientId);

    dbRef.current = nextDb;
    setDb(nextDb);

    if (activeClientIdRef.current === clientId) {
      setActiveClientId(targetClientId || remainingClients[0].id);
    }

    for (const r of updatedStations) pushRecordToCloudIfSignedIn('stations', r);
    for (const r of updatedAssets) pushRecordToCloudIfSignedIn('assets', r);
    for (const r of updatedIncidents) pushRecordToCloudIfSignedIn('incidents', r);
    for (const r of updatedWorkOrders) pushRecordToCloudIfSignedIn('workOrders', r);
    for (const r of updatedJournals) pushRecordToCloudIfSignedIn('journalEntries', r);
    for (const r of updatedMaint) pushRecordToCloudIfSignedIn('maintenanceSchedules', r);
    for (const r of updatedDocs) pushRecordToCloudIfSignedIn('documents', r);
    for (const r of updatedAi) pushRecordToCloudIfSignedIn('aiConversations', r);
    if (nextSettings !== current.settings) {
      pushRecordToCloudIfSignedIn('settings', nextSettings);
    }

    const user = firebaseUserRef.current;
    if (user && user.emailVerified && !quotaBlockedRef.current) {
      if (typeof navigator !== 'undefined' && !navigator.onLine) {
        setSyncState('offline');
        return;
      }
      const invitesForDeleted = portalInvitesRef.current.filter((i) => i.clientId === clientId);
      const remainingInvites = portalInvitesRef.current.filter((i) => i.clientId !== clientId);
      portalInvitesRef.current = remainingInvites;
      setPortalInvites(remainingInvites);

      const deletedTicketIds = current.incidents
        .filter((i) => i.clientId === clientId)
        .map((i) => i.id);

      syncQueueRef.current = syncQueueRef.current
        .catch(() => {})
        .then(async () => {
          await deletePortalMirrorForClient(
            clientId,
            invitesForDeleted,
            deletedTicketIds,
            user.uid
          );
          await deleteCloudRecord(user.uid, 'clients', clientId, remoteTrackerRef.current);
          if (targetClientId) {
            const targetInvites = remainingInvites.filter(
              (i) => i.active && i.clientId === targetClientId
            );
            const targetClient = nextDb.clients.find((c) => c.id === targetClientId);
            if (targetClient && targetInvites.length > 0) {
              await syncFullPortalForClient({
                ownerUid: user.uid,
                client: targetClient,
                assets: nextDb.assets,
                incidents: nextDb.incidents,
                settings: nextDb.settings,
                authorizedEmails: targetInvites.map((i) => i.contactEmail),
              });
            }
          }
        })
        .then(() => {
          setSyncState('synced');
          setLastSyncedAt(new Date().toISOString());
        })
        .catch(handleCloudError);
    }
  };

  const saveStation: OpsContextValue['saveStation'] = async (input) => {
    const now = new Date().toISOString();
    const current = dbRef.current;
    const normalizedTargetKey = normalizeStationKey(input.clientId, input.name);
    const existing = input.id
      ? (current.stations || []).find((s) => s.id === input.id)
      : (current.stations || []).find(
          (s) => !s.archived && normalizeStationKey(s.clientId, s.name) === normalizedTargetKey
        );
    const record: Station = existing
      ? {
          ...existing,
          ...input,
          name: input.name.trim(),
          zone: input.id ? input.zone : input.zone.trim() || existing.zone,
          stationType: input.id
            ? input.stationType
            : input.stationType.trim() || existing.stationType,
          powerNetworkNotes: input.id
            ? input.powerNetworkNotes
            : input.powerNetworkNotes.trim() || existing.powerNetworkNotes,
          notes: input.id ? input.notes : input.notes.trim() || existing.notes,
          id: existing.id,
          readableId: existing.readableId,
          updatedAt: now,
        }
      : {
          ...input,
          name: input.name.trim(),
          id: createUuid(),
          readableId: generateNextReadableId(
            'STN',
            (current.stations || []).map((s) => s.readableId)
          ),
          createdAt: now,
          updatedAt: now,
        };

    await putRecord('stations', record);

    const affectedAssets: Asset[] = [];
    if (existing) {
      const oldKey = normalizeStationKey(existing.clientId, existing.name);
      for (const a of current.assets) {
        const matchesId = a.stationId === record.id;
        const matchesLegacyName =
          !a.stationId && normalizeStationKey(a.clientId, a.stationName || '') === oldKey;
        if (matchesId || matchesLegacyName) {
          const nextZone = record.zone.trim();
          const shouldSyncLocation =
            Boolean(nextZone) && (!a.location.trim() || a.location.trim() === existing.zone.trim());
          if (
            a.stationName !== record.name ||
            a.stationId !== record.id ||
            (shouldSyncLocation && a.location !== nextZone)
          ) {
            affectedAssets.push({
              ...a,
              stationId: record.id,
              stationName: record.name,
              location: shouldSyncLocation ? nextZone : a.location,
              updatedAt: now,
            });
          }
        }
      }
      for (const a of affectedAssets) {
        await putRecord('assets', a);
      }
    }

    const changedAssetMap = new Map(affectedAssets.map((a) => [a.id, a]));
    let nextDbSnapshot = dbRef.current;
    setDb((prev) => {
      const prevStations = prev.stations || [];
      const next = {
        ...prev,
        stations: existing
          ? prevStations.map((s) => (s.id === record.id ? record : s))
          : [...prevStations, record],
        assets:
          affectedAssets.length > 0
            ? prev.assets.map((a) => changedAssetMap.get(a.id) ?? a)
            : prev.assets,
      };
      dbRef.current = next;
      nextDbSnapshot = next;
      return next;
    });

    pushRecordToCloudIfSignedIn('stations', record);
    for (const a of affectedAssets) {
      pushRecordToCloudIfSignedIn('assets', a);
    }
    if (affectedAssets.length > 0) {
      syncPortalClientIfInvited(record.clientId, nextDbSnapshot);
    }
    return record;
  };

  const deleteStation: OpsContextValue['deleteStation'] = async (stationId) => {
    const current = dbRef.current;
    const target = (current.stations || []).find((s) => s.id === stationId);
    if (!target) return;
    const now = new Date().toISOString();

    const unlinkedAssets = current.assets
      .filter(
        (a) =>
          a.stationId === stationId ||
          normalizeStationKey(a.clientId, a.stationName || '') ===
            normalizeStationKey(target.clientId, target.name)
      )
      .map((a) => ({
        ...a,
        stationId: '',
        stationName: '',
        updatedAt: now,
      }));

    for (const a of unlinkedAssets) {
      await putRecord('assets', a);
    }
    await deleteRecord('stations', stationId);

    const changedMap = new Map(unlinkedAssets.map((a) => [a.id, a]));
    let nextDbSnapshot = current;
    setDb((prev) => {
      const next = {
        ...prev,
        stations: (prev.stations || []).filter((s) => s.id !== stationId),
        assets: prev.assets.map((a) => changedMap.get(a.id) ?? a),
      };
      dbRef.current = next;
      nextDbSnapshot = next;
      return next;
    });

    for (const a of unlinkedAssets) {
      pushRecordToCloudIfSignedIn('assets', a);
    }
    if (unlinkedAssets.length > 0) {
      syncPortalClientIfInvited(target.clientId, nextDbSnapshot);
    }

    const user = firebaseUserRef.current;
    if (user && user.emailVerified && !quotaBlockedRef.current) {
      if (typeof navigator !== 'undefined' && !navigator.onLine) {
        setSyncState('offline');
        return;
      }
      syncQueueRef.current = syncQueueRef.current
        .catch(() => {})
        .then(() => deleteCloudRecord(user.uid, 'stations', stationId, remoteTrackerRef.current))
        .then(() => {
          setSyncState('synced');
          setLastSyncedAt(new Date().toISOString());
        })
        .catch(handleCloudError);
    }
  };

  const cloneStationWithAssets: OpsContextValue['cloneStationWithAssets'] = async ({
    sourceStationId,
    sourceStationName,
    clientId,
    targetName,
    targetZone,
    sourceAssetIds,
  }) => {
    const current = dbRef.current;
    const sourceStation = sourceStationId
      ? (current.stations || []).find((s) => s.id === sourceStationId)
      : (current.stations || []).find(
          (s) =>
            s.clientId === clientId &&
            s.name.trim().toLowerCase() === (sourceStationName || '').trim().toLowerCase()
        );
    const idSet = new Set(sourceAssetIds);
    const sourceAssets = current.assets.filter((a) => !a.archived && idSet.has(a.id));

    const {station, assets} = buildClonedStationBundle({
      sourceAssets,
      existingStations: current.stations || [],
      existingAssets: current.assets,
      clientId,
      targetName,
      targetZone,
      sourceStation,
    });

    await putRecord('stations', station);
    for (const a of assets) {
      await putRecord('assets', a);
    }

    let nextDbSnapshot = current;
    setDb((prev) => {
      const next = {
        ...prev,
        stations: [...(prev.stations || []), station],
        assets: [...assets, ...prev.assets],
      };
      dbRef.current = next;
      nextDbSnapshot = next;
      return next;
    });

    pushRecordToCloudIfSignedIn('stations', station);
    for (const a of assets) {
      pushRecordToCloudIfSignedIn('assets', a);
    }
    syncPortalClientIfInvited(clientId, nextDbSnapshot);
    return {station, assets};
  };

  const saveAssetModel: OpsContextValue['saveAssetModel'] = async (input, syncLinkedAssets = false) => {
    const now = new Date().toISOString();
    const current = dbRef.current;
    const existing = input.id
      ? (current.assetModels || []).find((m) => m.id === input.id)
      : undefined;
    const record: AssetModel = existing
      ? {
          ...existing,
          ...input,
          id: existing.id,
          readableId: existing.readableId,
          updatedAt: now,
        }
      : {
          ...input,
          id: createUuid(),
          readableId: generateNextReadableId(
            'MDL',
            (current.assetModels || []).map((m) => m.readableId)
          ),
          createdAt: now,
          updatedAt: now,
        };

    await putRecord('assetModels', record);

    const updatedLinkedAssets: Asset[] = [];
    if (existing && syncLinkedAssets) {
      for (const a of current.assets) {
        if (a.modelId === record.id) {
          const updated: Asset = {
            ...a,
            category: record.category,
            manufacturer: record.manufacturer,
            model: record.model,
            operatingSystem: record.operatingSystem || a.operatingSystem,
            specs: record.specs || a.specs,
            troubleshootingGuide:
              record.troubleshootingGuide && record.troubleshootingGuide.length > 0
                ? record.troubleshootingGuide
                : a.troubleshootingGuide,
            updatedAt: now,
          };
          updatedLinkedAssets.push(updated);
          await putRecord('assets', updated);
        }
      }
    }

    const updatedAssetMap = new Map(updatedLinkedAssets.map((a) => [a.id, a]));
    setDb((prev) => {
      const prevModels = prev.assetModels || [];
      const next = {
        ...prev,
        assetModels: existing
          ? prevModels.map((m) => (m.id === record.id ? record : m))
          : [...prevModels, record],
        assets:
          updatedLinkedAssets.length > 0
            ? prev.assets.map((a) => updatedAssetMap.get(a.id) ?? a)
            : prev.assets,
      };
      dbRef.current = next;
      return next;
    });

    pushRecordToCloudIfSignedIn('assetModels', record);
    for (const a of updatedLinkedAssets) {
      pushRecordToCloudIfSignedIn('assets', a);
    }
    return record;
  };

  const deleteAssetModel: OpsContextValue['deleteAssetModel'] = async (modelId) => {
    const current = dbRef.current;
    const now = new Date().toISOString();
    const unlinkedAssets = current.assets
      .filter((a) => a.modelId === modelId)
      .map((a) => ({...a, modelId: '', updatedAt: now}));

    for (const a of unlinkedAssets) {
      await putRecord('assets', a);
    }
    await deleteRecord('assetModels', modelId);

    const changedMap = new Map(unlinkedAssets.map((a) => [a.id, a]));
    setDb((prev) => {
      const next = {
        ...prev,
        assetModels: (prev.assetModels || []).filter((m) => m.id !== modelId),
        assets: prev.assets.map((a) => changedMap.get(a.id) ?? a),
      };
      dbRef.current = next;
      return next;
    });

    for (const a of unlinkedAssets) {
      pushRecordToCloudIfSignedIn('assets', a);
    }

    const user = firebaseUserRef.current;
    if (user && user.emailVerified && !quotaBlockedRef.current) {
      if (typeof navigator !== 'undefined' && !navigator.onLine) {
        setSyncState('offline');
        return;
      }
      syncQueueRef.current = syncQueueRef.current
        .catch(() => {})
        .then(() => deleteCloudRecord(user.uid, 'assetModels', modelId, remoteTrackerRef.current))
        .then(() => {
          setSyncState('synced');
          setLastSyncedAt(new Date().toISOString());
        })
        .catch(handleCloudError);
    }
  };

  const saveAsset: OpsContextValue['saveAsset'] = async (input) => {
    const now = new Date().toISOString();
    const current = dbRef.current;
    const existing = input.id ? current.assets.find((a) => a.id === input.id) : undefined;

    let resolvedStationId = input.stationId || '';
    let resolvedStationName = (input.stationName || '').trim();
    let createdStation: Station | null = null;

    if (resolvedStationId) {
      const matched = (current.stations || []).find((s) => s.id === resolvedStationId);
      if (matched) {
        resolvedStationName = matched.name;
      } else {
        resolvedStationId = '';
      }
    }
    if (!resolvedStationId && resolvedStationName) {
      const key = normalizeStationKey(input.clientId, resolvedStationName);
      const matchedByName = (current.stations || []).find(
        (s) => !s.archived && normalizeStationKey(s.clientId, s.name) === key
      );
      if (matchedByName) {
        resolvedStationId = matchedByName.id;
        resolvedStationName = matchedByName.name;
      } else {
        const detId = deterministicStationId(input.clientId, resolvedStationName);
        const idUsed = (current.stations || []).some((s) => s.id === detId);
        createdStation = {
          id: idUsed ? createUuid() : detId,
          readableId: generateNextReadableId(
            'STN',
            (current.stations || []).map((s) => s.readableId)
          ),
          clientId: input.clientId,
          name: resolvedStationName,
          zone: (input.location || '').trim(),
          stationType: '',
          powerNetworkNotes: '',
          notes: '',
          archived: false,
          createdAt: now,
          updatedAt: now,
        };
        resolvedStationId = createdStation.id;
        await putRecord('stations', createdStation);
      }
    }

    const record: Asset = existing
      ? {
          ...existing,
          ...input,
          stationId: resolvedStationId,
          stationName: resolvedStationName,
          id: existing.id,
          readableId: existing.readableId,
          updatedAt: now,
        }
      : {
          ...input,
          stationId: resolvedStationId,
          stationName: resolvedStationName,
          id: createUuid(),
          readableId: generateNextReadableId(
            'ASSET',
            current.assets.map((a) => a.readableId)
          ),
          createdAt: now,
          updatedAt: now,
        };
    await putRecord('assets', record);
    let nextDbSnapshot = dbRef.current;
    setDb((prev) => {
      const next = {
        ...prev,
        stations: createdStation ? [...(prev.stations || []), createdStation] : prev.stations || [],
        assets: existing
          ? prev.assets.map((a) => (a.id === record.id ? record : a))
          : [record, ...prev.assets],
      };
      dbRef.current = next;
      nextDbSnapshot = next;
      return next;
    });
    if (createdStation) {
      pushRecordToCloudIfSignedIn('stations', createdStation);
    }
    pushRecordToCloudIfSignedIn('assets', record);
    syncPortalClientIfInvited(record.clientId, nextDbSnapshot);
    return record;
  };

  const bulkUpdateAssets: OpsContextValue['bulkUpdateAssets'] = async (assetIds, patch) => {
    const idSet = new Set(assetIds);
    if (idSet.size === 0) return;
    const now = new Date().toISOString();
    const current = dbRef.current;

    let resolvedStationId = patch.stationId;
    let resolvedStationName = patch.stationName?.trim();
    const newStationsToSave: Station[] = [];

    if (patch.stationId) {
      const st = (current.stations || []).find((s) => s.id === patch.stationId);
      if (st) {
        resolvedStationName = st.name;
      }
    } else if (patch.stationName !== undefined && resolvedStationName) {
      const firstAsset = current.assets.find((a) => idSet.has(a.id));
      const targetClientId = firstAsset?.clientId || '';
      const key = normalizeStationKey(targetClientId, resolvedStationName);
      const existingSt = (current.stations || []).find(
        (s) => !s.archived && normalizeStationKey(s.clientId, s.name) === key
      );
      if (existingSt) {
        resolvedStationId = existingSt.id;
        resolvedStationName = existingSt.name;
      } else {
        const created: Station = {
          id: createUuid(),
          readableId: generateNextReadableId(
            'STN',
            (current.stations || []).map((s) => s.readableId)
          ),
          clientId: targetClientId,
          name: resolvedStationName,
          zone: patch.location?.trim() || '',
          stationType: '',
          powerNetworkNotes: '',
          notes: '',
          archived: false,
          createdAt: now,
          updatedAt: now,
        };
        resolvedStationId = created.id;
        newStationsToSave.push(created);
        await putRecord('stations', created);
      }
    }

    const updatedAssets: Asset[] = [];
    const affectedClients = new Set<string>();

    for (const a of current.assets) {
      if (!idSet.has(a.id)) continue;
      const nextAsset: Asset = {
        ...a,
        ...(resolvedStationId !== undefined ? {stationId: resolvedStationId} : {}),
        ...(resolvedStationName !== undefined ? {stationName: resolvedStationName} : {}),
        ...(patch.location !== undefined ? {location: patch.location} : {}),
        ...(patch.status !== undefined ? {status: patch.status} : {}),
        ...(patch.archived !== undefined
          ? {
              archived: patch.archived,
              status: patch.archived ? 'Retired' : a.status,
            }
          : {}),
        updatedAt: now,
      };
      updatedAssets.push(nextAsset);
      if (nextAsset.clientId) affectedClients.add(nextAsset.clientId);
      await putRecord('assets', nextAsset);
    }

    const changedMap = new Map(updatedAssets.map((a) => [a.id, a]));
    let nextDbSnapshot = current;
    setDb((prev) => {
      const next = {
        ...prev,
        stations:
          newStationsToSave.length > 0
            ? [...(prev.stations || []), ...newStationsToSave]
            : prev.stations || [],
        assets: prev.assets.map((a) => changedMap.get(a.id) ?? a),
      };
      dbRef.current = next;
      nextDbSnapshot = next;
      return next;
    });

    for (const st of newStationsToSave) {
      pushRecordToCloudIfSignedIn('stations', st);
    }
    for (const a of updatedAssets) {
      pushRecordToCloudIfSignedIn('assets', a);
    }
    for (const cid of affectedClients) {
      syncPortalClientIfInvited(cid, nextDbSnapshot);
    }
  };

  const toggleArchiveAsset = async (assetId: string) => {
    const target = db.assets.find((a) => a.id === assetId);
    if (!target) return;
    const updated: Asset = {
      ...target,
      archived: !target.archived,
      status: !target.archived ? 'Retired' : target.status,
      updatedAt: new Date().toISOString(),
    };
    await putRecord('assets', updated);
    let nextDbSnapshot = dbRef.current;
    setDb((prev) => {
      const next = {
        ...prev,
        assets: prev.assets.map((a) => (a.id === assetId ? updated : a)),
      };
      dbRef.current = next;
      nextDbSnapshot = next;
      return next;
    });
    pushRecordToCloudIfSignedIn('assets', updated);
    syncPortalClientIfInvited(updated.clientId, nextDbSnapshot);
  };

  const saveIncident: OpsContextValue['saveIncident'] = async (input) => {
    const now = new Date().toISOString();
    const existing = input.id ? db.incidents.find((i) => i.id === input.id) : undefined;
    const record: Incident = existing
      ? {...existing, ...input, id: existing.id, readableId: existing.readableId, updatedAt: now}
      : {
          ...input,
          id: createUuid(),
          readableId: generateNextReadableId(
            'INC',
            db.incidents.map((i) => i.readableId)
          ),
          timeline:
            input.timeline && input.timeline.length > 0
              ? input.timeline
              : [
                  {
                    id: createUuid(),
                    actor: db.settings.technicianName || 'Technician',
                    previousStatus: null,
                    newStatus: input.status,
                    timestamp: now,
                    notes: 'Incident logged.',
                  },
                ],
          createdAt: now,
          updatedAt: now,
        };
    await putRecord('incidents', record);
    let nextDbSnapshot = dbRef.current;
    setDb((prev) => {
      const next = {
        ...prev,
        incidents: existing
          ? prev.incidents.map((i) => (i.id === record.id ? record : i))
          : [record, ...prev.incidents],
      };
      dbRef.current = next;
      nextDbSnapshot = next;
      return next;
    });
    pushRecordToCloudIfSignedIn('incidents', record);
    syncPortalIncidentIfInvited(record, nextDbSnapshot);
    return record;
  };

  const transitionIncidentStatus = async (
    incidentId: string,
    newStatus: IncidentStatus,
    notes: string,
    actor?: string
  ) => {
    const target = db.incidents.find((i) => i.id === incidentId);
    if (!target) return;
    const now = new Date().toISOString();
    const entry = {
      id: createUuid(),
      actor: actor || db.settings.technicianName || 'Technician',
      previousStatus: target.status,
      newStatus,
      timestamp: now,
      notes: notes.trim() || `Status changed from ${target.status} to ${newStatus}.`,
    };
    const updated: Incident = {
      ...target,
      status: newStatus,
      recoveredAt: newStatus === 'Resolved' && !target.recoveredAt ? now : target.recoveredAt,
      timeline: [...target.timeline, entry],
      updatedAt: now,
    };
    await putRecord('incidents', updated);
    let nextDbSnapshot = dbRef.current;
    setDb((prev) => {
      const next = {
        ...prev,
        incidents: prev.incidents.map((i) => (i.id === incidentId ? updated : i)),
      };
      dbRef.current = next;
      nextDbSnapshot = next;
      return next;
    });
    pushRecordToCloudIfSignedIn('incidents', updated);
    syncPortalIncidentIfInvited(updated, nextDbSnapshot);
  };

  const deleteIncident: OpsContextValue['deleteIncident'] = async (incidentId) => {
    const current = dbRef.current;
    if (!current.incidents.some((i) => i.id === incidentId)) return;

    deletedIncidentIdsRef.current.add(incidentId);
    const now = new Date().toISOString();
    const {nextDb, updatedWorkOrders, updatedJournals, updatedDocuments} =
      removeIncidentAndUnlinkReferences(current, incidentId, now);

    for (const wo of updatedWorkOrders) await putRecord('workOrders', wo);
    for (const j of updatedJournals) await putRecord('journalEntries', j);
    for (const d of updatedDocuments) await putRecord('documents', d);
    await deleteRecord('incidents', incidentId);

    dbRef.current = nextDb;
    setDb(nextDb);
    setSelectedIncidentId((prev) => (prev === incidentId ? null : prev));

    for (const wo of updatedWorkOrders) pushRecordToCloudIfSignedIn('workOrders', wo);
    for (const j of updatedJournals) pushRecordToCloudIfSignedIn('journalEntries', j);
    for (const d of updatedDocuments) pushRecordToCloudIfSignedIn('documents', d);

    const user = firebaseUserRef.current;
    if (user && user.emailVerified && !quotaBlockedRef.current) {
      if (typeof navigator !== 'undefined' && !navigator.onLine) {
        setSyncState('offline');
        return;
      }
      syncQueueRef.current = syncQueueRef.current
        .catch(() => {})
        .then(async () => {
          await deletePortalTicketIfExists(incidentId);
          await deleteCloudRecord(user.uid, 'incidents', incidentId, remoteTrackerRef.current);
        })
        .then(() => {
          setSyncState('synced');
          setLastSyncedAt(new Date().toISOString());
        })
        .catch(handleCloudError);
    }
  };

  const saveWorkOrder: OpsContextValue['saveWorkOrder'] = async (input) => {
    const now = new Date().toISOString();
    const existing = input.id ? db.workOrders.find((w) => w.id === input.id) : undefined;
    const rawIds = [
      ...(Array.isArray(input.incidentIds) ? input.incidentIds : []),
      ...(input.incidentId ? [input.incidentId] : []),
    ].filter(Boolean);
    const normalizedIncidentIds = Array.from(new Set(rawIds));
    const primaryIncidentId = normalizedIncidentIds[0] || '';
    const normalizedTasks = Array.isArray(input.tasks) ? input.tasks : existing?.tasks || [];

    const record: WorkOrder = existing
      ? {
          ...existing,
          ...input,
          incidentId: primaryIncidentId,
          incidentIds: normalizedIncidentIds,
          tasks: normalizedTasks,
          id: existing.id,
          readableId: existing.readableId,
          updatedAt: now,
        }
      : {
          ...input,
          incidentId: primaryIncidentId,
          incidentIds: normalizedIncidentIds,
          tasks: normalizedTasks,
          id: createUuid(),
          readableId: generateNextReadableId(
            'WO',
            db.workOrders.map((w) => w.readableId)
          ),
          createdAt: now,
          updatedAt: now,
        };
    await putRecord('workOrders', record);
    setDb((prev) => {
      const next = {
        ...prev,
        workOrders: existing
          ? prev.workOrders.map((w) => (w.id === record.id ? record : w))
          : [record, ...prev.workOrders],
      };
      dbRef.current = next;
      return next;
    });
    pushRecordToCloudIfSignedIn('workOrders', record);
    return record;
  };

  const addWorkOrderActivity: OpsContextValue['addWorkOrderActivity'] = async (
    workOrderId,
    actInput
  ) => {
    const target = db.workOrders.find((w) => w.id === workOrderId);
    if (!target) return;
    const readableId = generateNextReadableId(
      'ACT',
      target.activities.map((a) => a.readableId)
    );
    const activity: WorkOrderActivity = {
      ...actInput,
      id: createUuid(),
      readableId,
      workOrderId,
    };
    const updated: WorkOrder = {
      ...target,
      activities: [...target.activities, activity],
      updatedAt: new Date().toISOString(),
    };
    await putRecord('workOrders', updated);
    setDb((prev) => {
      const next = {
        ...prev,
        workOrders: prev.workOrders.map((w) => (w.id === workOrderId ? updated : w)),
      };
      dbRef.current = next;
      return next;
    });
    pushRecordToCloudIfSignedIn('workOrders', updated);
  };

  const toggleWorkOrderTimer = async (workOrderId: string, action: 'start' | 'pause' | 'stop') => {
    const target = db.workOrders.find((w) => w.id === workOrderId);
    if (!target) return;
    const nowIso = new Date().toISOString();
    const nowMs = Date.now();

    let accumulatedSeconds = target.accumulatedSeconds || 0;
    if (target.timerRunningSince) {
      const startMs = new Date(target.timerRunningSince).getTime();
      if (!Number.isNaN(startMs)) {
        accumulatedSeconds += Math.max(0, Math.floor((nowMs - startMs) / 1000));
      }
    }

    const updated: WorkOrder = {
      ...target,
      accumulatedSeconds,
      timerRunningSince: action === 'start' ? nowIso : '',
      startedAt: action === 'start' && !target.startedAt ? nowIso : target.startedAt,
      endedAt: action === 'stop' ? nowIso : target.endedAt,
      status:
        action === 'start' &&
        (target.status === 'Draft' || target.status === 'Scheduled' || target.status === 'On Hold')
          ? 'In Progress'
          : action === 'pause' && target.status === 'In Progress'
            ? 'On Hold'
            : target.status,
      updatedAt: nowIso,
    };

    await putRecord('workOrders', updated);
    setDb((prev) => {
      const next = {
        ...prev,
        workOrders: prev.workOrders.map((w) => (w.id === workOrderId ? updated : w)),
      };
      dbRef.current = next;
      return next;
    });
    pushRecordToCloudIfSignedIn('workOrders', updated);
  };

  const saveJournalEntry: OpsContextValue['saveJournalEntry'] = async (input) => {
    const now = new Date().toISOString();
    const existing = input.id ? db.journalEntries.find((j) => j.id === input.id) : undefined;
    const record: TechnicianJournalEntry = existing
      ? {...existing, ...input, id: existing.id, readableId: existing.readableId, updatedAt: now}
      : {
          ...input,
          id: createUuid(),
          readableId: generateNextReadableId(
            'VISIT',
            db.journalEntries.map((j) => j.readableId)
          ),
          createdAt: now,
          updatedAt: now,
        };
    await putRecord('journalEntries', record);
    setDb((prev) => {
      const next = {
        ...prev,
        journalEntries: existing
          ? prev.journalEntries.map((j) => (j.id === record.id ? record : j))
          : [record, ...prev.journalEntries],
      };
      dbRef.current = next;
      return next;
    });
    pushRecordToCloudIfSignedIn('journalEntries', record);
    return record;
  };

  const saveMaintenanceSchedule: OpsContextValue['saveMaintenanceSchedule'] = async (input) => {
    const now = new Date().toISOString();
    const existing = input.id ? db.maintenanceSchedules.find((m) => m.id === input.id) : undefined;
    const record: MaintenanceSchedule = existing
      ? {...existing, ...input, id: existing.id, readableId: existing.readableId, updatedAt: now}
      : {
          ...input,
          id: createUuid(),
          readableId: generateNextReadableId(
            'MAINT',
            db.maintenanceSchedules.map((m) => m.readableId)
          ),
          createdAt: now,
          updatedAt: now,
        };
    await putRecord('maintenanceSchedules', record);
    setDb((prev) => {
      const next = {
        ...prev,
        maintenanceSchedules: existing
          ? prev.maintenanceSchedules.map((m) => (m.id === record.id ? record : m))
          : [record, ...prev.maintenanceSchedules],
      };
      dbRef.current = next;
      return next;
    });
    pushRecordToCloudIfSignedIn('maintenanceSchedules', record);
    return record;
  };

  const saveDocument: OpsContextValue['saveDocument'] = async (input) => {
    const now = new Date().toISOString();
    const existing = input.id ? db.documents.find((d) => d.id === input.id) : undefined;
    const record: TechnicalDocument = existing
      ? {...existing, ...input, id: existing.id, readableId: existing.readableId, updatedAt: now}
      : {
          ...input,
          id: createUuid(),
          readableId: generateNextReadableId(
            'DOC',
            db.documents.map((d) => d.readableId)
          ),
          createdAt: now,
          updatedAt: now,
        };
    await putRecord('documents', record);
    setDb((prev) => {
      const next = {
        ...prev,
        documents: existing
          ? prev.documents.map((d) => (d.id === record.id ? record : d))
          : [record, ...prev.documents],
      };
      dbRef.current = next;
      return next;
    });
    pushRecordToCloudIfSignedIn('documents', record);
    return record;
  };

  const deleteDocument = async (docId: string) => {
    await deleteRecord('documents', docId);
    setDb((prev) => {
      const next = {
        ...prev,
        documents: prev.documents.filter((d) => d.id !== docId),
      };
      dbRef.current = next;
      return next;
    });
    const user = firebaseUserRef.current;
    if (user && user.emailVerified && !quotaBlockedRef.current) {
      if (typeof navigator !== 'undefined' && !navigator.onLine) {
        setSyncState('offline');
        return;
      }
      syncQueueRef.current = syncQueueRef.current
        .catch(() => {})
        .then(() => deleteCloudRecord(user.uid, 'documents', docId, remoteTrackerRef.current))
        .then(() => {
          setSyncState('synced');
          setLastSyncedAt(new Date().toISOString());
        })
        .catch(handleCloudError);
    }
  };

  const saveAIConversation = async (conv: AIConversation) => {
    await putRecord('aiConversations', conv);
    setDb((prev) => {
      const exists = prev.aiConversations.some((c) => c.id === conv.id);
      const next = {
        ...prev,
        aiConversations: exists
          ? prev.aiConversations.map((c) => (c.id === conv.id ? conv : c))
          : [conv, ...prev.aiConversations],
      };
      dbRef.current = next;
      return next;
    });
    pushRecordToCloudIfSignedIn('aiConversations', conv);
  };

  const updateSettings = async (partial: Partial<AppSettings>) => {
    const now = new Date().toISOString();
    const nextSettings: AppSettings = {
      ...dbRef.current.settings,
      ...partial,
      createdAt: dbRef.current.settings.createdAt || now,
      updatedAt: now,
    };
    await putRecord('settings', nextSettings);
    setDb((prev) => {
      const next = {...prev, settings: nextSettings};
      dbRef.current = next;
      return next;
    });
    pushRecordToCloudIfSignedIn('settings', nextSettings);
  };

  const restoreDatabase = async (nextData: AppDatabasePayload) => {
    await saveEntireDatabase(nextData);
    dbRef.current = nextData;
    setDb(nextData);
    if (nextData.clients.length > 0 && !nextData.clients.some((c) => c.id === activeClientId)) {
      setActiveClientId(nextData.clients[0].id);
    }
    const user = firebaseUserRef.current;
    if (user && user.emailVerified && !quotaBlockedRef.current) {
      await runInitialAndManualSync(user, nextData);
    }
  };

  const inviteClientPortalUser: OpsContextValue['inviteClientPortalUser'] = async (
    clientId,
    email,
    contactName
  ) => {
    const user = firebaseUserRef.current;
    if (!user || !user.emailVerified) {
      throw new Error('Sign in with Google to Cloud Sync first before inviting client contacts.');
    }
    const clientRec = dbRef.current.clients.find((c) => c.id === clientId);
    if (!clientRec) {
      throw new Error('Client workspace not found.');
    }

    // Ensure the client record is already saved in Firestore before creating a portal invite (parentClientExists)
    await syncQueueRef.current.catch(() => {});
    const validClientIds = new Set(dbRef.current.clients.map((c) => c.id));
    await upsertCloudRecord(user.uid, 'clients', clientRec, remoteTrackerRef.current, {
      validClientIds,
    });

    const existingForClient = portalInvitesRef.current.filter(
      (i) => i.active && i.clientId === clientId
    );
    const created = await createPortalInviteRecord({
      ownerUid: user.uid,
      client: clientRec,
      contactEmail: normalizePortalEmail(email),
      contactName,
      assets: dbRef.current.assets,
      incidents: dbRef.current.incidents,
      settings: dbRef.current.settings,
      existingInvitesForClient: existingForClient,
    });

    const nextInvites = [...portalInvitesRef.current, created];
    portalInvitesRef.current = nextInvites;
    setPortalInvites(nextInvites);
    return created;
  };

  const revokeClientPortalInvite: OpsContextValue['revokeClientPortalInvite'] = async (
    inviteId
  ) => {
    const user = firebaseUserRef.current;
    if (!user || !user.emailVerified) {
      throw new Error('Sign in with Google to manage client portal access.');
    }
    const target = portalInvitesRef.current.find((i) => i.id === inviteId);
    if (!target) return;
    const remainingAll = portalInvitesRef.current.filter((i) => i.id !== inviteId);
    const remainingForClient = remainingAll.filter(
      (i) => i.active && i.clientId === target.clientId
    );
    const clientRec = dbRef.current.clients.find((c) => c.id === target.clientId);

    await revokePortalInviteRecord({
      ownerUid: user.uid,
      inviteId,
      remainingInvitesForClient: remainingForClient,
      client: clientRec,
      assets: dbRef.current.assets,
      incidents: dbRef.current.incidents,
      settings: dbRef.current.settings,
    });

    portalInvitesRef.current = remainingAll;
    setPortalInvites(remainingAll);
  };

  const submitClientPortalIssue: OpsContextValue['submitClientPortalIssue'] = async (input) => {
    // Preview mode when technician is testing the Client Portal UI
    if (previewClientPortalId && !isClientPortalUserRef.current) {
      const now = new Date().toISOString();
      await saveIncident({
        clientId: input.clientId,
        assetId: input.assetId,
        title: input.title.trim(),
        description: input.description.trim(),
        reportedBy: authUser?.displayName ? `${authUser.displayName} (Client Preview)` : 'Client Portal Preview',
        reportedAt: now,
        detectedAt: now,
        severity: input.severity,
        customerImpact: input.customerImpact.trim(),
        symptoms: input.symptoms.trim(),
        diagnosticFindings: '',
        suspectedCause: '',
        confirmedRootCause: '',
        rootCauseConfidence: 'Unverified',
        resolution: '',
        recoveredAt: '',
        status: 'New',
        closureNotes: '',
        checklist: [],
        timeline: [
          {
            id: createUuid(),
            actor: authUser?.displayName || 'Client Portal Preview',
            previousStatus: null,
            newStatus: 'New',
            timestamp: now,
            notes: 'Submitted via Client Portal Preview.',
          },
        ],
        attachments: input.attachments,
        isDraftDiscovery: false,
        archived: false,
      });
      return;
    }

    const user = firebaseUserRef.current;
    if (!user || !user.emailVerified) {
      throw new Error('Please sign in with Google to submit an issue.');
    }
    const invite = portalInvitesRef.current.find(
      (i) => i.active && i.clientId === input.clientId
    );
    const portalSite = portalSitesRef.current[input.clientId];
    if (!invite || !portalSite) {
      throw new Error('Site directory is still loading. Please try again in a moment.');
    }
    await submitClientPortalTicket({
      user,
      invite,
      portalSite,
      title: input.title,
      assetId: input.assetId,
      severity: input.severity,
      symptoms: input.symptoms,
      description: input.description,
      customerImpact: input.customerImpact,
      attachments: input.attachments,
    });
  };

  const addClientPortalAsset: OpsContextValue['addClientPortalAsset'] = async (input) => {
    const cleanName = input.name.trim();
    if (!cleanName) {
      throw new Error('Please enter an equipment name.');
    }

    // Preview mode when technician is testing the Client Portal UI
    if (previewClientPortalId && !isClientPortalUserRef.current) {
      const actorLabel = authUser?.displayName || 'Client Portal Preview';
      await saveAsset({
        assetTag: '',
        clientId: input.clientId,
        name: cleanName,
        category: input.category,
        manufacturer: '',
        model: '',
        serialNumber: '',
        location: input.location.trim(),
        stationName: input.stationName.trim(),
        stationId: '',
        modelId: '',
        parentAssetId: '',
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
        notes: `Added via Client Portal Preview (${actorLabel}).`,
        photos: [],
        archived: false,
      });
      return;
    }

    const user = firebaseUserRef.current;
    if (!user || !user.emailVerified) {
      throw new Error('Please sign in with Google to manage equipment.');
    }
    const invite = portalInvitesRef.current.find(
      (i) => i.active && i.clientId === input.clientId
    );
    const portalSite = portalSitesRef.current[input.clientId];
    if (!invite || !portalSite) {
      throw new Error('Site directory is still loading. Please try again in a moment.');
    }

    const addedSummary = await submitClientPortalAssetAdd({
      user,
      invite,
      portalSite,
      name: cleanName,
      category: input.category,
      stationName: input.stationName,
      location: input.location,
    });

    setPortalSitesByClient((prev) => {
      const existing = prev[input.clientId];
      if (!existing) return prev;
      if (existing.assets.some((a) => a.id === addedSummary.id)) return prev;
      return {
        ...prev,
        [input.clientId]: {
          ...existing,
          assets: [...existing.assets, addedSummary],
          updatedAt: new Date().toISOString(),
        },
      };
    });
  };

  const removeClientPortalAsset: OpsContextValue['removeClientPortalAsset'] = async (input) => {
    // Preview mode when technician is testing the Client Portal UI
    if (previewClientPortalId && !isClientPortalUserRef.current) {
      const target = dbRef.current.assets.find(
        (a) => a.id === input.assetId && a.clientId === input.clientId && !a.archived
      );
      if (!target) return;
      await toggleArchiveAsset(target.id);
      return;
    }

    const user = firebaseUserRef.current;
    if (!user || !user.emailVerified) {
      throw new Error('Please sign in with Google to manage equipment.');
    }
    const invite = portalInvitesRef.current.find(
      (i) => i.active && i.clientId === input.clientId
    );
    const portalSite = portalSitesRef.current[input.clientId];
    if (!invite || !portalSite) {
      throw new Error('Site directory is still loading. Please try again in a moment.');
    }
    const targetAsset = portalSite.assets.find((a) => a.id === input.assetId);
    if (!targetAsset) return;

    await submitClientPortalAssetRemove({
      user,
      invite,
      portalSite,
      asset: targetAsset,
    });

    setPortalSitesByClient((prev) => {
      const existing = prev[input.clientId];
      if (!existing) return prev;
      return {
        ...prev,
        [input.clientId]: {
          ...existing,
          assets: existing.assets.filter((a) => a.id !== input.assetId),
          updatedAt: new Date().toISOString(),
        },
      };
    });
  };

  const resetWorkspace = async () => {
    const seed = createInitialSeedData();
    await saveEntireDatabase(seed);
    dbRef.current = seed;
    setDb(seed);
    setActiveClientId(seed.clients[0]?.id ?? '');
    setSelectedAssetId(null);
    setSelectedIncidentId(null);
    setSelectedWorkOrderId(null);
  };

  return (
    <OpsContext.Provider
      value={{
        loading,
        db,
        activeClientId,
        setActiveClientId,
        activeTab,
        setActiveTab,
        moreSubView,
        setMoreSubView,
        selectedAssetId,
        setSelectedAssetId,
        selectedIncidentId,
        setSelectedIncidentId,
        selectedWorkOrderId,
        setSelectedWorkOrderId,
        pdfPreview,
        openPdfPreview,
        closePdfPreview,
        aiLaunch,
        launchAiAssistant,
        designLayout,
        setDesignLayout,
        showLayoutCompare,
        setShowLayoutCompare,
        authReady,
        authUser,
        syncState,
        lastSyncedAt,
        syncError,
        quotaUpgradeUrl,
        signInWithGoogle,
        signOutFromCloud,
        syncNow,
        isPortalLinkMode,
        portalLinkClientId,
        portalAccessChecking,
        exitPortalLinkMode,
        isClientPortalUser,
        portalInvites,
        portalSitesByClient,
        portalTickets,
        activePortalClientId,
        setActivePortalClientId,
        previewClientPortalId,
        setPreviewClientPortalId,
        inviteClientPortalUser,
        revokeClientPortalInvite,
        submitClientPortalIssue,
        addClientPortalAsset,
        removeClientPortalAsset,
        navigateToAsset,
        navigateToIncident,
        navigateToWorkOrder,
        navigateToMoreSubView,
        saveClient,
        deleteClient,
        saveStation,
        deleteStation,
        cloneStationWithAssets,
        saveAssetModel,
        deleteAssetModel,
        saveAsset,
        bulkUpdateAssets,
        toggleArchiveAsset,
        saveIncident,
        transitionIncidentStatus,
        deleteIncident,
        saveWorkOrder,
        addWorkOrderActivity,
        toggleWorkOrderTimer,
        saveJournalEntry,
        saveMaintenanceSchedule,
        saveDocument,
        deleteDocument,
        saveAIConversation,
        updateSettings,
        restoreDatabase,
        resetWorkspace,
      }}
    >
      {children}
    </OpsContext.Provider>
  );
};

export function useOps(): OpsContextValue {
  const ctx = useContext(OpsContext);
  if (!ctx) {
    throw new Error('useOps must be used inside OpsProvider');
  }
  return ctx;
}
