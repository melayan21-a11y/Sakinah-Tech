import React, {createContext, useCallback, useContext, useEffect, useState} from 'react';
import {
  createInitialSeedData,
  deleteRecord,
  loadDatabase,
  putRecord,
  saveEntireDatabase,
} from '../db/database';
import type {
  AIConversation,
  AppDatabasePayload,
  AppSettings,
  Asset,
  Client,
  Incident,
  IncidentStatus,
  MaintenanceSchedule,
  MoreSubView,
  PrimaryTab,
  TechnicalDocument,
  TechnicianJournalEntry,
  WorkOrder,
  WorkOrderActivity,
} from '../types/ops';
import {createUuid, generateNextReadableId} from '../utils/idGenerator';

interface PdfPreviewState {
  blob: Blob;
  filename: string;
  title: string;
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

  // Navigation helpers
  navigateToAsset: (assetId: string) => void;
  navigateToIncident: (incidentId: string) => void;
  navigateToWorkOrder: (workOrderId: string) => void;
  navigateToMoreSubView: (sub: MoreSubView) => void;

  // Client CRUD
  saveClient: (client: Omit<Client, 'id' | 'readableId' | 'createdAt' | 'updatedAt'> & {id?: string}) => Promise<Client>;

  // Asset CRUD
  saveAsset: (asset: Omit<Asset, 'id' | 'readableId' | 'createdAt' | 'updatedAt'> & {id?: string}) => Promise<Asset>;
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
    entry: Omit<TechnicianJournalEntry, 'id' | 'readableId' | 'createdAt' | 'updatedAt'> & {id?: string}
  ) => Promise<TechnicianJournalEntry>;
  saveMaintenanceSchedule: (
    sched: Omit<MaintenanceSchedule, 'id' | 'readableId' | 'createdAt' | 'updatedAt'> & {id?: string}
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

export const OpsProvider: React.FC<{children: React.ReactNode}> = ({children}) => {
  const [loading, setLoading] = useState(true);
  const [db, setDb] = useState<AppDatabasePayload>(() => createInitialSeedData());
  const [activeClientId, setActiveClientId] = useState<string>('');
  const [activeTab, setActiveTab] = useState<PrimaryTab>('dashboard');
  const [moreSubView, setMoreSubView] = useState<MoreSubView>('menu');
  const [selectedAssetId, setSelectedAssetId] = useState<string | null>(null);
  const [selectedIncidentId, setSelectedIncidentId] = useState<string | null>(null);
  const [selectedWorkOrderId, setSelectedWorkOrderId] = useState<string | null>(null);
  const [pdfPreview, setPdfPreview] = useState<PdfPreviewState | null>(null);
  const [aiLaunch, setAiLaunch] = useState<{prompt: string; mode: string; seq: number} | null>(null);

  useEffect(() => {
    let mounted = true;
    loadDatabase()
      .then((loaded) => {
        if (!mounted) return;
        setDb(loaded);
        const initialClient = loaded.settings.defaultClientId || loaded.clients[0]?.id || '';
        setActiveClientId(initialClient);
        setLoading(false);
      })
      .catch(() => {
        if (mounted) setLoading(false);
      });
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
  }, [db.settings.theme]);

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
    setDb((prev) => ({
      ...prev,
      clients: existing
        ? prev.clients.map((c) => (c.id === record.id ? record : c))
        : [...prev.clients, record],
    }));
    return record;
  };

  const saveAsset: OpsContextValue['saveAsset'] = async (input) => {
    const now = new Date().toISOString();
    const existing = input.id ? db.assets.find((a) => a.id === input.id) : undefined;
    const record: Asset = existing
      ? {...existing, ...input, id: existing.id, readableId: existing.readableId, updatedAt: now}
      : {
          ...input,
          id: createUuid(),
          readableId: generateNextReadableId(
            'ASSET',
            db.assets.map((a) => a.readableId)
          ),
          createdAt: now,
          updatedAt: now,
        };
    await putRecord('assets', record);
    setDb((prev) => ({
      ...prev,
      assets: existing
        ? prev.assets.map((a) => (a.id === record.id ? record : a))
        : [record, ...prev.assets],
    }));
    return record;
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
    setDb((prev) => ({
      ...prev,
      assets: prev.assets.map((a) => (a.id === assetId ? updated : a)),
    }));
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
    setDb((prev) => ({
      ...prev,
      incidents: existing
        ? prev.incidents.map((i) => (i.id === record.id ? record : i))
        : [record, ...prev.incidents],
    }));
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
      recoveredAt:
        newStatus === 'Resolved' && !target.recoveredAt ? now : target.recoveredAt,
      timeline: [...target.timeline, entry],
      updatedAt: now,
    };
    await putRecord('incidents', updated);
    setDb((prev) => ({
      ...prev,
      incidents: prev.incidents.map((i) => (i.id === incidentId ? updated : i)),
    }));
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
    const normalizedTasks = Array.isArray(input.tasks)
      ? input.tasks
      : existing?.tasks || [];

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
    setDb((prev) => ({
      ...prev,
      workOrders: existing
        ? prev.workOrders.map((w) => (w.id === record.id ? record : w))
        : [record, ...prev.workOrders],
    }));
    return record;
  };

  const addWorkOrderActivity: OpsContextValue['addWorkOrderActivity'] = async (workOrderId, actInput) => {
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
    setDb((prev) => ({
      ...prev,
      workOrders: prev.workOrders.map((w) => (w.id === workOrderId ? updated : w)),
    }));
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
        action === 'start' && (target.status === 'Draft' || target.status === 'Scheduled' || target.status === 'On Hold')
          ? 'In Progress'
          : action === 'pause' && target.status === 'In Progress'
            ? 'On Hold'
            : target.status,
      updatedAt: nowIso,
    };

    await putRecord('workOrders', updated);
    setDb((prev) => ({
      ...prev,
      workOrders: prev.workOrders.map((w) => (w.id === workOrderId ? updated : w)),
    }));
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
    setDb((prev) => ({
      ...prev,
      journalEntries: existing
        ? prev.journalEntries.map((j) => (j.id === record.id ? record : j))
        : [record, ...prev.journalEntries],
    }));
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
    setDb((prev) => ({
      ...prev,
      maintenanceSchedules: existing
        ? prev.maintenanceSchedules.map((m) => (m.id === record.id ? record : m))
        : [record, ...prev.maintenanceSchedules],
    }));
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
    setDb((prev) => ({
      ...prev,
      documents: existing
        ? prev.documents.map((d) => (d.id === record.id ? record : d))
        : [record, ...prev.documents],
    }));
    return record;
  };

  const deleteDocument = async (docId: string) => {
    await deleteRecord('documents', docId);
    setDb((prev) => ({
      ...prev,
      documents: prev.documents.filter((d) => d.id !== docId),
    }));
  };

  const saveAIConversation = async (conv: AIConversation) => {
    await putRecord('aiConversations', conv);
    setDb((prev) => {
      const exists = prev.aiConversations.some((c) => c.id === conv.id);
      return {
        ...prev,
        aiConversations: exists
          ? prev.aiConversations.map((c) => (c.id === conv.id ? conv : c))
          : [conv, ...prev.aiConversations],
      };
    });
  };

  const updateSettings = async (partial: Partial<AppSettings>) => {
    const next: AppSettings = {...db.settings, ...partial};
    await putRecord('settings', next);
    setDb((prev) => ({...prev, settings: next}));
  };

  const restoreDatabase = async (nextData: AppDatabasePayload) => {
    await saveEntireDatabase(nextData);
    setDb(nextData);
    if (nextData.clients.length > 0 && !nextData.clients.some((c) => c.id === activeClientId)) {
      setActiveClientId(nextData.clients[0].id);
    }
  };

  const resetWorkspace = async () => {
    const seed = createInitialSeedData();
    await saveEntireDatabase(seed);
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
        navigateToAsset,
        navigateToIncident,
        navigateToWorkOrder,
        navigateToMoreSubView,
        saveClient,
        saveAsset,
        toggleArchiveAsset,
        saveIncident,
        transitionIncidentStatus,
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
