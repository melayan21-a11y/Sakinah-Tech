import React, {useMemo, useState} from 'react';
import {
  ArrowLeft,
  Bot,
  Camera,
  Check,
  CheckSquare,
  ChevronDown,
  ChevronRight,
  ClipboardList,
  Download,
  Edit3,
  ExternalLink,
  FileText,
  MoreHorizontal,
  Plus,
  Search,
  SlidersHorizontal,
  Square,
  Trash2,
  X,
} from 'lucide-react';
import {StationAssetSelector} from '../components/StationAssetSelector';
import {StatusLabel} from '../components/StatusText';
import {useOps} from '../context/OpsContext';
import {
  INCIDENT_SEVERITIES,
  INCIDENT_STATUSES,
  type AttachmentRef,
  type Incident,
  type IncidentSeverity,
  type IncidentStatus,
  type RootCauseConfidence,
  type TroubleshootingStep,
} from '../types/ops';
import {isIncidentLinkedToWorkOrder} from '../utils/analytics';
import {dataUrlToBlob, isSafeExternalUrl} from '../utils/docSearchHelpers';
import {compressImageFile, formatDateTime} from '../utils/exportHelpers';
import {createUuid} from '../utils/idGenerator';
import {generateIncidentPdf} from '../utils/pdfGenerator';
import {
  buildStationAssetGroups,
  getAssetStationLabel,
  resolveStationKeyForAsset,
} from '../utils/stationGrouping';

interface IncidentsViewProps {
  externalCreateTrigger?: number;
  prefillAssetId?: string;
  onCreateWorkOrderFromIncident: (incident: Incident) => void;
  onAskAiAboutIncident: (incident: Incident) => void;
}

export const IncidentsView: React.FC<IncidentsViewProps> = ({
  externalCreateTrigger = 0,
  prefillAssetId = '',
  onCreateWorkOrderFromIncident,
  onAskAiAboutIncident,
}) => {
  const {
    db,
    activeClientId,
    selectedIncidentId,
    setSelectedIncidentId,
    saveIncident,
    transitionIncidentStatus,
    deleteIncident,
    navigateToAsset,
    navigateToWorkOrder,
    openPdfPreview,
    designLayout,
  } = useOps();

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<string>('OPEN');
  const [severityFilter, setSeverityFilter] = useState<string>('ALL');
  const [stationFilter, setStationFilter] = useState<string>('ALL');
  const [showMobileFilters, setShowMobileFilters] = useState(false);
  const [showForm, setShowForm] = useState(false);
  const [showMoreFormFields, setShowMoreFormFields] = useState(false);
  const [editingIncident, setEditingIncident] = useState<Incident | null>(null);
  const [statusNote, setStatusNote] = useState('');
  const [pendingCloseConfirm, setPendingCloseConfirm] = useState(false);
  const [pendingDeleteIncident, setPendingDeleteIncident] = useState<Incident | null>(null);
  const [deletingIncident, setDeletingIncident] = useState(false);
  const [deleteError, setDeleteError] = useState('');
  const [showActionsMenu, setShowActionsMenu] = useState(false);

  // Inline detail editor state (no edit modal detour needed)
  const [detailSymptoms, setDetailSymptoms] = useState('');
  const [detailFindings, setDetailFindings] = useState('');
  const [detailSuspected, setDetailSuspected] = useState('');
  const [detailConfirmed, setDetailConfirmed] = useState('');
  const [detailConfidence, setDetailConfidence] = useState<RootCauseConfidence>('Unverified');
  const [detailResolution, setDetailResolution] = useState('');
  const [detailDescription, setDetailDescription] = useState('');
  const [detailImpact, setDetailImpact] = useState('');
  const [detailReportedBy, setDetailReportedBy] = useState('');
  const [showDetailContext, setShowDetailContext] = useState(false);
  const [detailSavedFlash, setDetailSavedFlash] = useState(false);
  const [detailError, setDetailError] = useState('');

  // Form fields
  const [title, setTitle] = useState('');
  const [formStationKey, setFormStationKey] = useState<string>('ALL');
  const [assetId, setAssetId] = useState('');
  const [severity, setSeverity] = useState<IncidentSeverity>('Medium');
  const [reportedBy, setReportedBy] = useState('');
  const [customerImpact, setCustomerImpact] = useState('');
  const [description, setDescription] = useState('');
  const [symptoms, setSymptoms] = useState('');
  const [diagnosticFindings, setDiagnosticFindings] = useState('');
  const [suspectedCause, setSuspectedCause] = useState('');
  const [confirmedRootCause, setConfirmedRootCause] = useState('');
  const [rootCauseConfidence, setRootCauseConfidence] = useState<RootCauseConfidence>('Unverified');
  const [resolution, setResolution] = useState('');
  const [attachments, setAttachments] = useState<AttachmentRef[]>([]);
  const [includeAssetGuide, setIncludeAssetGuide] = useState(true);
  const [newStepText, setNewStepText] = useState('');
  const [formError, setFormError] = useState('');

  const openBlankForm = (targetAssetId = '') => {
    setEditingIncident(null);
    setTitle('');
    setAssetId(targetAssetId);
    setFormStationKey(
      resolveStationKeyForAsset(db.assets, db.stations, targetAssetId, activeClientId)
    );
    setSeverity('Medium');
    setReportedBy('');
    setCustomerImpact('');
    setDescription('');
    setSymptoms('');
    setDiagnosticFindings('');
    setSuspectedCause('');
    setConfirmedRootCause('');
    setRootCauseConfidence('Unverified');
    setResolution('');
    setAttachments([]);
    setIncludeAssetGuide(true);
    setShowMoreFormFields(false);
    setFormError('');
    setShowForm(true);
  };

  React.useEffect(() => {
    if (externalCreateTrigger > 0) {
      openBlankForm(prefillAssetId);
    }
  }, [externalCreateTrigger, prefillAssetId]);

  const openEditForm = (inc: Incident) => {
    if (inc.status === 'Closed') return;
    setEditingIncident(inc);
    setTitle(inc.title);
    setAssetId(inc.assetId);
    setFormStationKey(
      resolveStationKeyForAsset(db.assets, db.stations, inc.assetId, inc.clientId)
    );
    setSeverity(inc.severity);
    setReportedBy(inc.reportedBy);
    setCustomerImpact(inc.customerImpact);
    setDescription(inc.description);
    setSymptoms(inc.symptoms);
    setDiagnosticFindings(inc.diagnosticFindings);
    setSuspectedCause(inc.suspectedCause);
    setConfirmedRootCause(inc.confirmedRootCause);
    setRootCauseConfidence(inc.rootCauseConfidence);
    setResolution(inc.resolution);
    setAttachments(inc.attachments);
    setShowMoreFormFields(
      Boolean(
        inc.description ||
          inc.customerImpact ||
          (inc.reportedBy && inc.reportedBy !== 'Technician') ||
          inc.diagnosticFindings ||
          inc.suspectedCause ||
          inc.confirmedRootCause ||
          inc.rootCauseConfidence !== 'Unverified' ||
          inc.resolution
      )
    );
    setFormError('');
    setShowForm(true);
  };

  const handlePhotoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files) return;
    for (const f of Array.from(files)) {
      const dataUrl = await compressImageFile(f);
      setAttachments((prev) => [
        ...prev,
        {
          id: createUuid(),
          name: f.name,
          mimeType: f.type || 'image/jpeg',
          dataUrl,
          addedAt: new Date().toISOString(),
        },
      ]);
    }
    e.target.value = '';
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) {
      setFormError('Incident title is required.');
      return;
    }
    if (rootCauseConfidence === 'Confirmed' && !confirmedRootCause.trim()) {
      setFormError('Enter the confirmed root cause before setting confidence to Confirmed.');
      return;
    }

    const clientId = editingIncident?.clientId || activeClientId || db.clients[0]?.id || '';
    const now = new Date().toISOString();
    const selectedFormAsset = db.assets.find((a) => a.id === assetId);
    const inheritedGuideSteps: TroubleshootingStep[] =
      !editingIncident && includeAssetGuide && selectedFormAsset?.troubleshootingGuide?.length
        ? selectedFormAsset.troubleshootingGuide.map((step) => ({
            id: createUuid(),
            instruction: step.instruction,
            sourceLabel: step.sourceLabel || 'Asset Troubleshooting Guide (Unconfirmed)',
            completed: false,
            observation: '',
          }))
        : [];

    const saved = await saveIncident({
      id: editingIncident?.id,
      clientId,
      assetId,
      title: title.trim(),
      description: description.trim(),
      reportedBy: reportedBy.trim() || 'Technician',
      reportedAt: editingIncident?.reportedAt || now,
      detectedAt: editingIncident?.detectedAt || now,
      severity,
      customerImpact: customerImpact.trim(),
      symptoms: symptoms.trim(),
      diagnosticFindings: diagnosticFindings.trim(),
      suspectedCause: suspectedCause.trim(),
      confirmedRootCause: confirmedRootCause.trim(),
      rootCauseConfidence,
      resolution: resolution.trim(),
      recoveredAt: editingIncident?.recoveredAt || '',
      status: editingIncident?.status || 'New',
      closureNotes: editingIncident?.closureNotes || '',
      checklist: editingIncident ? editingIncident.checklist : inheritedGuideSteps,
      timeline: editingIncident?.timeline || [],
      attachments,
      isDraftDiscovery: false,
      archived: editingIncident?.archived ?? false,
    });
    setShowForm(false);
    setSelectedIncidentId(saved.id);
  };

  const stationGroups = useMemo(
    () => buildStationAssetGroups(db.assets, db.stations, activeClientId),
    [db.assets, db.stations, activeClientId]
  );

  const filteredIncidents = useMemo(() => {
    const q = search.trim().toLowerCase();
    return db.incidents
      .filter((inc) => {
        if (inc.archived) return false;
        if (activeClientId && inc.clientId !== activeClientId) return false;
        if (statusFilter === 'OPEN' && (inc.status === 'Resolved' || inc.status === 'Closed')) return false;
        if (statusFilter !== 'ALL' && statusFilter !== 'OPEN' && inc.status !== statusFilter) return false;
        if (severityFilter !== 'ALL' && inc.severity !== severityFilter) return false;
        if (stationFilter !== 'ALL') {
          const resolvedKey = resolveStationKeyForAsset(
            db.assets,
            db.stations,
            inc.assetId,
            activeClientId
          );
          if (!inc.assetId || resolvedKey !== stationFilter) return false;
        }
        if (!q) return true;
        return (
          inc.readableId.toLowerCase().includes(q) ||
          inc.title.toLowerCase().includes(q) ||
          inc.symptoms.toLowerCase().includes(q) ||
          inc.suspectedCause.toLowerCase().includes(q)
        );
      })
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  }, [db.incidents, db.assets, db.stations, activeClientId, statusFilter, severityFilter, stationFilter, search]);

  const selectedIncident = selectedIncidentId
    ? db.incidents.find((i) => i.id === selectedIncidentId) || null
    : null;

  React.useEffect(() => {
    setShowActionsMenu(false);
    setDetailSavedFlash(false);
    setDetailError('');
    setDetailSymptoms(selectedIncident?.symptoms || '');
    setDetailFindings(selectedIncident?.diagnosticFindings || '');
    setDetailSuspected(selectedIncident?.suspectedCause || '');
    setDetailConfirmed(selectedIncident?.confirmedRootCause || '');
    setDetailConfidence(selectedIncident?.rootCauseConfidence || 'Unverified');
    setDetailResolution(selectedIncident?.resolution || '');
    setDetailDescription(selectedIncident?.description || '');
    setDetailImpact(selectedIncident?.customerImpact || '');
    setDetailReportedBy(selectedIncident?.reportedBy || '');
    setShowDetailContext(
      Boolean(
        selectedIncident?.description ||
          selectedIncident?.customerImpact ||
          (selectedIncident?.reportedBy && selectedIncident.reportedBy !== 'Technician')
      )
    );
  }, [selectedIncidentId, selectedIncident?.updatedAt]);

  const detailDirty = Boolean(
    selectedIncident &&
      selectedIncident.status !== 'Closed' &&
      (detailSymptoms !== (selectedIncident.symptoms || '') ||
        detailFindings !== (selectedIncident.diagnosticFindings || '') ||
        detailSuspected !== (selectedIncident.suspectedCause || '') ||
        detailConfirmed !== (selectedIncident.confirmedRootCause || '') ||
        detailConfidence !== (selectedIncident.rootCauseConfidence || 'Unverified') ||
        detailResolution !== (selectedIncident.resolution || '') ||
        detailDescription !== (selectedIncident.description || '') ||
        detailImpact !== (selectedIncident.customerImpact || '') ||
        detailReportedBy !== (selectedIncident.reportedBy || ''))
  );

  const handleSaveInlineDetail = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedIncident || selectedIncident.status === 'Closed') return;
    if (detailConfidence === 'Confirmed' && !detailConfirmed.trim()) {
      setDetailError('Enter the confirmed root cause before setting confidence to Confirmed.');
      return;
    }
    setDetailError('');
    await saveIncident({
      ...selectedIncident,
      symptoms: detailSymptoms.trim(),
      diagnosticFindings: detailFindings.trim(),
      suspectedCause: detailSuspected.trim(),
      confirmedRootCause: detailConfirmed.trim(),
      rootCauseConfidence: detailConfidence,
      resolution: detailResolution.trim(),
      description: detailDescription.trim(),
      customerImpact: detailImpact.trim(),
      reportedBy: detailReportedBy.trim() || 'Technician',
    });
    setDetailSavedFlash(true);
    setTimeout(() => setDetailSavedFlash(false), 2000);
  };

  const asset = selectedIncident
    ? db.assets.find((a) => a.id === selectedIncident.assetId)
    : undefined;
  const assetStationLabel = getAssetStationLabel(asset, db.stations);
  const client = selectedIncident
    ? db.clients.find((c) => c.id === selectedIncident.clientId)
    : undefined;
  const linkedWOs = selectedIncident
    ? db.workOrders.filter(
        (w) => !w.archived && isIncidentLinkedToWorkOrder(w, selectedIncident.id)
      )
    : [];
  const assetDocs = asset
    ? db.documents.filter((d) => !d.archived && d.assetId === asset.id)
    : [];
  const formSelectedAsset = assetId ? db.assets.find((a) => a.id === assetId) : undefined;
  const missingAssetGuideSteps =
    selectedIncident && asset?.troubleshootingGuide?.length
      ? asset.troubleshootingGuide.filter(
          (g) =>
            !selectedIncident.checklist.some(
              (c) => c.instruction.trim().toLowerCase() === g.instruction.trim().toLowerCase()
            )
        )
      : [];

  const handleLoadAssetGuideSteps = async () => {
    if (!selectedIncident || selectedIncident.status === 'Closed' || missingAssetGuideSteps.length === 0) return;
    const additions: TroubleshootingStep[] = missingAssetGuideSteps.map((step) => ({
      id: createUuid(),
      instruction: step.instruction,
      sourceLabel: step.sourceLabel || 'Asset Troubleshooting Guide (Unconfirmed)',
      completed: false,
      observation: '',
    }));
    await saveIncident({
      ...selectedIncident,
      checklist: [...selectedIncident.checklist, ...additions],
    });
  };

  const toggleStep = async (stepId: string) => {
    if (!selectedIncident || selectedIncident.status === 'Closed') return;
    const nextChecklist = selectedIncident.checklist.map((step) =>
      step.id === stepId ? {...step, completed: !step.completed} : step
    );
    await saveIncident({...selectedIncident, checklist: nextChecklist});
  };

  const updateStepObservation = async (stepId: string, obs: string) => {
    if (!selectedIncident || selectedIncident.status === 'Closed') return;
    const nextChecklist = selectedIncident.checklist.map((step) =>
      step.id === stepId ? {...step, observation: obs} : step
    );
    await saveIncident({...selectedIncident, checklist: nextChecklist});
  };

  const handleAddStep = async () => {
    if (!selectedIncident || selectedIncident.status === 'Closed' || !newStepText.trim()) return;
    const newStep: TroubleshootingStep = {
      id: createUuid(),
      instruction: newStepText.trim(),
      sourceLabel: 'Technician Diagnostic Step',
      completed: false,
      observation: '',
    };
    await saveIncident({
      ...selectedIncident,
      checklist: [...selectedIncident.checklist, newStep],
    });
    setNewStepText('');
  };

  const handleQuickTransition = async (nextStatus: IncidentStatus) => {
    if (!selectedIncident || selectedIncident.status === 'Closed') return;
    if (nextStatus === 'Closed') {
      setPendingCloseConfirm(true);
      return;
    }
    await transitionIncidentStatus(selectedIncident.id, nextStatus, statusNote);
    setStatusNote('');
  };

  const confirmClose = async () => {
    if (!selectedIncident || selectedIncident.status === 'Closed') return;
    await transitionIncidentStatus(
      selectedIncident.id,
      'Closed',
      statusNote || 'Technician confirmed closure.'
    );
    setStatusNote('');
    setPendingCloseConfirm(false);
  };

  const handlePdf = () => {
    if (!selectedIncident) return;
    const blob = generateIncidentPdf(selectedIncident, client, asset, db.settings);
    openPdfPreview(blob, `${selectedIncident.readableId}-report.pdf`, `${selectedIncident.readableId} Incident Report`);
  };

  const getIncidentLinkSummary = (incId: string) => {
    const workOrders = db.workOrders.filter(
      (w) =>
        isIncidentLinkedToWorkOrder(w, incId) ||
        w.tasks?.some((t) => t.incidentId === incId) ||
        w.activities.some((a) => a.incidentId === incId)
    ).length;
    const journals = db.journalEntries.filter((j) =>
      j.incidentsInvestigated.includes(incId)
    ).length;
    const docs = db.documents.filter((d) => d.incidentId === incId).length;
    return {workOrders, journals, docs, total: workOrders + journals + docs};
  };

  const handleConfirmDeleteIncident = async () => {
    if (!pendingDeleteIncident) return;
    setDeletingIncident(true);
    setDeleteError('');
    try {
      await deleteIncident(pendingDeleteIncident.id);
      setPendingDeleteIncident(null);
    } catch (err) {
      setDeleteError(err instanceof Error ? err.message : 'Could not delete issue.');
    } finally {
      setDeletingIncident(false);
    }
  };

  return (
    <>
      {selectedIncident ? (
        <div className="space-y-5">
        <div className="flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => setSelectedIncidentId(null)}
            className="min-h-[40px] px-3 rounded-lg border border-app-border bg-app-surface hover:bg-app-surface-2 text-xs sm:text-sm font-semibold inline-flex items-center gap-1.5 transition-colors shrink-0"
          >
            <ArrowLeft className="w-4 h-4" />
            <span className="sm:hidden">Back</span>
            <span className="hidden sm:inline">Issues</span>
          </button>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => onAskAiAboutIncident(selectedIncident)}
              className="min-h-[40px] px-3 rounded-lg border border-app-info/40 bg-app-info/10 text-app-info text-xs font-semibold inline-flex items-center gap-1.5 hover:bg-app-info/15 transition-colors whitespace-nowrap"
            >
              <Bot className="w-4 h-4" />
              <span>AI Help</span>
            </button>

            <div className="relative">
              <button
                type="button"
                onClick={() => setShowActionsMenu((v) => !v)}
                aria-expanded={showActionsMenu}
                aria-label="More issue actions"
                className="min-h-[40px] px-3 rounded-lg border border-app-border bg-app-surface hover:bg-app-surface-2 text-xs font-semibold inline-flex items-center gap-1.5 transition-colors"
              >
                <MoreHorizontal className="w-4 h-4" />
                <span className="hidden sm:inline">More</span>
              </button>
              {showActionsMenu && (
                <div className="absolute right-0 mt-1.5 w-48 rounded-xl border border-app-border bg-app-surface shadow-xl z-30 py-1 overflow-hidden">
                  <button
                    type="button"
                    onClick={() => {
                      setShowActionsMenu(false);
                      handlePdf();
                    }}
                    className="w-full min-h-[40px] px-3.5 text-left text-xs font-medium hover:bg-app-surface-2 flex items-center gap-2"
                  >
                    <FileText className="w-3.5 h-3.5 text-app-accent-text" />
                    <span>Export PDF Report</span>
                  </button>
                  <button
                    type="button"
                    disabled={selectedIncident.status === 'Closed'}
                    onClick={() => {
                      setShowActionsMenu(false);
                      openEditForm(selectedIncident);
                    }}
                    className="w-full min-h-[40px] px-3.5 text-left text-xs font-medium hover:bg-app-surface-2 flex items-center gap-2 disabled:opacity-45 disabled:cursor-not-allowed"
                  >
                    <Edit3 className="w-3.5 h-3.5 text-app-soft" />
                    <span>Edit All Details</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setShowActionsMenu(false);
                      setDeleteError('');
                      setPendingDeleteIncident(selectedIncident);
                    }}
                    className="w-full min-h-[40px] px-3.5 text-left text-xs font-medium text-rose-500 hover:bg-rose-500/10 flex items-center gap-2"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>Delete Issue</span>
                  </button>
                </div>
              )}
            </div>

            <button
              type="button"
              onClick={() => onCreateWorkOrderFromIncident(selectedIncident)}
              className="min-h-[40px] px-3.5 sm:px-4 rounded-lg bg-app-accent hover:bg-app-accent-hover text-app-accent-fg text-xs font-semibold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
            >
              <ClipboardList className="w-4 h-4" />
              <span className="sm:hidden">New WO</span>
              <span className="hidden sm:inline">Create Work Order</span>
            </button>
          </div>
        </div>

        {/* Summary Header */}
        <div className={designLayout === 'tiles' ? 'ops-panel overflow-hidden' : 'border-y border-app-border overflow-hidden'}>
          <div className={designLayout === 'tiles' ? 'p-4 sm:p-5 flex flex-col sm:flex-row sm:items-start justify-between gap-3' : 'py-4 sm:py-5 flex flex-col sm:flex-row sm:items-start justify-between gap-3'}>
            <div>
              <p className="text-xs font-mono-tabular text-app-soft">
                {selectedIncident.readableId} · Reported {formatDateTime(selectedIncident.reportedAt, db.settings.timeZone, db.settings.dateFormat)}
                {selectedIncident.isDraftDiscovery ? ' · Draft Discovery' : ''}
              </p>
              <h1 className="text-xl font-bold mt-1 tracking-tight">{selectedIncident.title}</h1>
              {asset ? (
                <button
                  type="button"
                  onClick={() => navigateToAsset(asset.id)}
                  className="mt-1.5 text-xs font-semibold text-app-info hover:underline text-left"
                >
                  {assetStationLabel ? `${assetStationLabel} · ` : ''}
                  {asset.name} ({asset.readableId})
                </button>
              ) : (
                <p className="mt-1.5 text-xs text-app-accent-text">
                  No specific physical asset linked yet (assign via More → Edit All Details).
                </p>
              )}
            </div>
            <div className="flex items-center gap-4">
              <StatusLabel status={selectedIncident.severity} />
              <StatusLabel status={selectedIncident.status} />
            </div>
          </div>

          {/* Inline Diagnostics, Root Cause & Resolution (No Edit Modal Needed) */}
          <form
            onSubmit={handleSaveInlineDetail}
            className="border-t border-app-border p-4 sm:p-5 space-y-4"
          >
            <div className="flex items-center justify-between gap-2">
              <div>
                <h2 className="text-sm font-bold">Symptoms, Diagnostics &amp; Resolution</h2>
                <p className="text-xs text-app-soft">
                  {selectedIncident.status === 'Closed'
                    ? 'Closed issue is locked for audit integrity.'
                    : 'Update findings and root cause right here as you troubleshoot'}
                </p>
              </div>
              <div className="flex items-center gap-2">
                {detailSavedFlash && (
                  <span className="text-xs font-semibold text-emerald-500 inline-flex items-center gap-1">
                    <Check className="w-3.5 h-3.5" />
                    Saved
                  </span>
                )}
                {detailDirty && (
                  <button
                    type="submit"
                    className="min-h-[36px] px-3.5 rounded-lg bg-app-accent hover:bg-app-accent-hover text-app-accent-fg text-xs font-semibold"
                  >
                    Save Notes
                  </button>
                )}
              </div>
            </div>

            {detailError && (
              <div className="p-2.5 rounded-lg bg-rose-500/10 border border-rose-500/30 text-xs font-semibold text-rose-500">
                {detailError}
              </div>
            )}

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
              <div>
                <label className="block text-xs font-semibold text-app-soft mb-1">
                  Observed Symptoms
                </label>
                <textarea
                  rows={2}
                  disabled={selectedIncident.status === 'Closed'}
                  value={detailSymptoms}
                  onChange={(e) => setDetailSymptoms(e.target.value)}
                  placeholder="Error codes, flickering, intermittent disconnects..."
                  className="w-full p-3 rounded-xl border border-app-border bg-app-bg text-sm disabled:opacity-65"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-app-soft mb-1">
                  Diagnostic Findings (Verified)
                </label>
                <textarea
                  rows={2}
                  disabled={selectedIncident.status === 'Closed'}
                  value={detailFindings}
                  onChange={(e) => setDetailFindings(e.target.value)}
                  placeholder="Actual measurements or test observations..."
                  className="w-full p-3 rounded-xl border border-app-border bg-app-bg text-sm disabled:opacity-65"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-app-soft mb-1">
                  Suspected Cause (Unconfirmed)
                </label>
                <input
                  type="text"
                  disabled={selectedIncident.status === 'Closed'}
                  value={detailSuspected}
                  onChange={(e) => setDetailSuspected(e.target.value)}
                  placeholder="Working hypothesis..."
                  className="w-full min-h-[42px] px-3 rounded-xl border border-app-border bg-app-bg text-sm disabled:opacity-65"
                />
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-[140px_1fr] gap-2.5">
                <div>
                  <label className="block text-xs font-semibold text-app-soft mb-1">
                    Confidence
                  </label>
                  <select
                    aria-label="Root-cause confidence"
                    disabled={selectedIncident.status === 'Closed'}
                    value={detailConfidence}
                    onChange={(e) => setDetailConfidence(e.target.value as RootCauseConfidence)}
                    className="w-full min-h-[42px] px-2.5 rounded-xl border border-app-border bg-app-bg text-xs sm:text-sm disabled:opacity-65"
                  >
                    <option value="Unverified">Unverified</option>
                    <option value="Suspected">Suspected</option>
                    <option value="Likely">Likely</option>
                    <option value="Confirmed">Confirmed</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-app-soft mb-1">
                    Confirmed Root Cause
                  </label>
                  <input
                    type="text"
                    disabled={selectedIncident.status === 'Closed'}
                    value={detailConfirmed}
                    onChange={(e) => setDetailConfirmed(e.target.value)}
                    placeholder="Verified root cause..."
                    className="w-full min-h-[42px] px-3 rounded-xl border border-app-border bg-app-bg text-sm disabled:opacity-65"
                  />
                </div>
              </div>
              <div className="md:col-span-2">
                <label className="block text-xs font-semibold text-app-soft mb-1">
                  Resolution Summary
                </label>
                <textarea
                  rows={2}
                  disabled={selectedIncident.status === 'Closed'}
                  value={detailResolution}
                  onChange={(e) => setDetailResolution(e.target.value)}
                  placeholder="What fixed the issue when resolved..."
                  className="w-full p-3 rounded-xl border border-app-border bg-app-bg text-sm disabled:opacity-65"
                />
              </div>
            </div>

            <div className="pt-1">
              <button
                type="button"
                onClick={() => setShowDetailContext((v) => !v)}
                className="text-xs font-semibold text-app-soft hover:text-app-text inline-flex items-center gap-1"
              >
                {showDetailContext ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronRight className="w-3.5 h-3.5" />}
                <span>Description, impact &amp; reporter</span>
              </button>
              {showDetailContext && (
                <div className="grid grid-cols-1 md:grid-cols-3 gap-3 mt-3">
                  <div>
                    <label className="block text-xs font-semibold text-app-soft mb-1">
                      Reported By
                    </label>
                    <input
                      type="text"
                      disabled={selectedIncident.status === 'Closed'}
                      value={detailReportedBy}
                      onChange={(e) => setDetailReportedBy(e.target.value)}
                      placeholder="Floor Staff, Owner..."
                      className="w-full min-h-[40px] px-3 rounded-xl border border-app-border bg-app-bg text-sm disabled:opacity-65"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-app-soft mb-1">
                      Customer Impact
                    </label>
                    <input
                      type="text"
                      disabled={selectedIncident.status === 'Closed'}
                      value={detailImpact}
                      onChange={(e) => setDetailImpact(e.target.value)}
                      placeholder="Station offline, degraded play..."
                      className="w-full min-h-[40px] px-3 rounded-xl border border-app-border bg-app-bg text-sm disabled:opacity-65"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-app-soft mb-1">
                      Problem Description
                    </label>
                    <input
                      type="text"
                      disabled={selectedIncident.status === 'Closed'}
                      value={detailDescription}
                      onChange={(e) => setDetailDescription(e.target.value)}
                      placeholder="Additional context..."
                      className="w-full min-h-[40px] px-3 rounded-xl border border-app-border bg-app-bg text-sm disabled:opacity-65"
                    />
                  </div>
                </div>
              )}
            </div>

            {detailDirty && (
              <div className="flex justify-end">
                <button
                  type="submit"
                  className="min-h-[38px] px-4 rounded-lg bg-app-accent hover:bg-app-accent-hover text-app-accent-fg text-xs font-semibold"
                >
                  Save Changes
                </button>
              </div>
            )}
          </form>

          {selectedIncident.attachments.length > 0 && (
            <div className="px-4 sm:px-5 py-4 border-t border-app-border">
              <p className="font-kicker text-app-soft mb-2.5">
                Attachments ({selectedIncident.attachments.length})
              </p>
              <div className="flex flex-wrap gap-2">
                {selectedIncident.attachments.map((att) => (
                  <img
                    key={att.id}
                    src={att.dataUrl}
                    alt={att.name}
                    className="w-24 h-24 object-cover rounded-lg border border-app-border"
                  />
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Interactive Troubleshooting Checklist */}
        <section className={designLayout === 'tiles' ? 'ops-panel overflow-hidden' : 'border-t border-app-border pt-5'}>
          <div className={designLayout === 'tiles' ? 'px-4 sm:px-5 py-3 border-b border-app-border bg-app-surface-2/35 flex flex-wrap items-center justify-between gap-2' : 'ops-rule-header flex-wrap'}>
            <h2 className="text-sm font-bold">Diagnostic & Troubleshooting Checklist</h2>
            <div className="flex items-center gap-3">
              {selectedIncident.status !== 'Closed' && missingAssetGuideSteps.length > 0 && (
                <button
                  type="button"
                  onClick={handleLoadAssetGuideSteps}
                  className="min-h-[32px] px-3 rounded-lg border border-app-info/40 bg-app-info/10 text-app-info text-xs font-semibold"
                >
                  Load Asset Guide ({missingAssetGuideSteps.length})
                </button>
              )}
              <span className="text-xs font-mono-tabular text-app-soft">
                {selectedIncident.checklist.filter((s) => s.completed).length}/{selectedIncident.checklist.length} checked
              </span>
            </div>
          </div>
          <div className={designLayout === 'tiles' ? 'p-4 sm:p-5 space-y-3' : 'py-3 space-y-3'}>

          {selectedIncident.checklist.length === 0 ? (
            <p className="text-sm text-app-soft">
              {selectedIncident.status === 'Closed'
                ? 'No diagnostic steps recorded before closure.'
                : 'Add diagnostic steps below to track onsite tests chronologically.'}
            </p>
          ) : (
            <div className="divide-y divide-app-border">
              {selectedIncident.checklist.map((step) => (
                <div key={step.id} className="py-3 space-y-2">
                  <button
                    type="button"
                    disabled={selectedIncident.status === 'Closed'}
                    onClick={() => toggleStep(step.id)}
                    className="w-full flex items-start gap-3 text-left min-h-[36px] disabled:opacity-75 disabled:cursor-not-allowed"
                  >
                    {step.completed ? (
                      <CheckSquare className="w-5 h-5 text-app-accent-text shrink-0 mt-0.5" />
                    ) : (
                      <Square className="w-5 h-5 text-app-soft shrink-0 mt-0.5" />
                    )}
                    <div>
                      <p className={`text-sm font-medium ${step.completed ? 'line-through text-app-soft' : ''}`}>
                        {step.instruction}
                      </p>
                      <p className="text-[11px] text-app-soft">{step.sourceLabel}</p>
                    </div>
                  </button>
                  <input
                    type="text"
                    disabled={selectedIncident.status === 'Closed'}
                    value={step.observation}
                    onChange={(e) => updateStepObservation(step.id, e.target.value)}
                    placeholder={
                      selectedIncident.status === 'Closed'
                        ? 'No test observation recorded'
                        : 'Record actual test observation...'
                    }
                    className="w-full min-h-[38px] px-3 rounded-lg border border-app-border bg-app-bg text-xs disabled:opacity-65"
                  />
                </div>
              ))}
            </div>
          )}

          {selectedIncident.status !== 'Closed' && (
            <div className="flex gap-2 pt-2">
              <input
                type="text"
                value={newStepText}
                onChange={(e) => setNewStepText(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    void handleAddStep();
                  }
                }}
                placeholder="Add diagnostic step..."
                className="flex-1 min-h-[40px] px-3 rounded-lg border border-app-border bg-app-bg text-sm"
              />
              <button
                type="button"
                onClick={handleAddStep}
                className="min-h-[40px] px-4 rounded-lg bg-app-accent hover:bg-app-accent-hover text-app-accent-fg text-sm font-semibold"
              >
                Add Step
              </button>
            </div>
          )}
          </div>
        </section>

        {assetDocs.length > 0 && (
          <section className={designLayout === 'tiles' ? 'ops-panel overflow-hidden' : 'border-t border-app-border pt-5'}>
            <div className={designLayout === 'tiles' ? 'px-4 sm:px-5 py-3 border-b border-app-border bg-app-surface-2/35' : 'ops-rule-header'}>
              <h2 className="text-sm font-bold">
                Linked Asset Manuals & Technical Docs ({assetDocs.length})
              </h2>
            </div>
            <div className={designLayout === 'tiles' ? 'divide-y divide-app-border px-4 sm:px-5' : 'divide-y divide-app-border'}>
              {assetDocs.map((doc) => {
                const isPdf = doc.attachment?.mimeType?.toLowerCase().includes('pdf');
                return (
                  <div key={doc.id} className="py-2.5 flex flex-wrap items-center justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-sm font-semibold truncate">{doc.title}</p>
                      <p className="text-xs text-app-soft font-mono-tabular">
                        {doc.readableId} · {doc.category}
                      </p>
                    </div>
                    <div className="flex items-center gap-3 shrink-0">
                      {isPdf && doc.attachment && (
                        <button
                          type="button"
                          onClick={() => {
                            const blob = dataUrlToBlob(doc.attachment!.dataUrl);
                            if (blob) {
                              openPdfPreview(blob, doc.attachment!.name, doc.title);
                            }
                          }}
                          className="text-xs font-semibold text-app-accent-text hover:underline inline-flex items-center gap-1"
                        >
                          <FileText className="w-3.5 h-3.5" />
                          <span>Preview PDF</span>
                        </button>
                      )}
                      {doc.attachment && (
                        <a
                          href={doc.attachment.dataUrl}
                          download={doc.attachment.name}
                          className="text-xs font-semibold text-app-info hover:underline inline-flex items-center gap-1"
                        >
                          <Download className="w-3.5 h-3.5" />
                          <span>Download</span>
                        </a>
                      )}
                      {isSafeExternalUrl(doc.sourceUrl) && (
                        <a
                          href={doc.sourceUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="text-xs font-semibold text-app-soft hover:text-app-info inline-flex items-center gap-1"
                        >
                          <ExternalLink className="w-3 h-3" />
                          <span>Source</span>
                        </a>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </section>
        )}

        {/* Status Transition & Timeline */}
        <div className={designLayout === 'tiles' ? 'grid grid-cols-1 lg:grid-cols-2 gap-5' : 'grid grid-cols-1 lg:grid-cols-2 gap-8 border-t border-app-border pt-6'}>
          <section className={designLayout === 'tiles' ? 'ops-panel overflow-hidden' : ''}>
            <div className={designLayout === 'tiles' ? 'px-4 sm:px-5 py-3 border-b border-app-border bg-app-surface-2/35' : 'ops-rule-header'}>
              <h2 className="text-sm font-bold">Update Status & Log Timeline</h2>
            </div>
            <div className={designLayout === 'tiles' ? 'p-4 sm:p-5 space-y-3' : 'py-3 space-y-3'}>
              {selectedIncident.status === 'Closed' ? (
                <p className="rounded-lg border border-app-border bg-app-bg px-3 py-2.5 text-xs font-semibold text-app-soft">
                  Closed — Locked for audit &amp; sync integrity.
                </p>
              ) : (
                <>
                  <textarea
                    rows={2}
                    value={statusNote}
                    onChange={(e) => setStatusNote(e.target.value)}
                    placeholder="Reason or observation for status change..."
                    className="w-full p-3 rounded-lg border border-app-border bg-app-bg text-sm"
                  />
                  <div className="flex flex-wrap gap-1.5">
                    {INCIDENT_STATUSES.map((st) => (
                      <button
                        key={st}
                        type="button"
                        disabled={selectedIncident.status === st}
                        onClick={() => handleQuickTransition(st)}
                        className={`min-h-[36px] px-3 rounded-lg text-xs font-semibold border transition-colors ${
                          selectedIncident.status === st
                            ? 'bg-app-accent hover:bg-app-accent-hover text-app-accent-fg border-app-accent'
                            : 'border-app-border hover:border-app-accent'
                        }`}
                      >
                        {st}
                      </button>
                    ))}
                  </div>
                </>
              )}

              <div className="pt-3 border-t border-app-border space-y-2.5 max-h-64 overflow-y-auto">
                {selectedIncident.timeline.map((entry) => (
                  <div key={entry.id} className="text-xs space-y-0.5">
                    <p className="font-semibold text-app-text">
                      {entry.previousStatus ? `${entry.previousStatus} → ${entry.newStatus}` : entry.newStatus} · {entry.actor}
                    </p>
                    <p className="text-app-soft font-mono-tabular">
                      {formatDateTime(entry.timestamp, db.settings.timeZone, db.settings.dateFormat)}
                    </p>
                    <p className="text-app-muted">{entry.notes}</p>
                  </div>
                ))}
              </div>
            </div>
          </section>

          <section className={designLayout === 'tiles' ? 'ops-panel overflow-hidden' : ''}>
            <div className={designLayout === 'tiles' ? 'px-4 sm:px-5 py-3 border-b border-app-border bg-app-surface-2/35 flex items-center justify-between' : 'ops-rule-header'}>
              <h2 className="text-sm font-bold">Linked Work Orders ({linkedWOs.length})</h2>
              <button
                type="button"
                onClick={() => onCreateWorkOrderFromIncident(selectedIncident)}
                className="text-xs font-semibold text-app-accent-text hover:underline"
              >
                + Add Work Order
              </button>
            </div>
            {linkedWOs.length === 0 ? (
              <p className={designLayout === 'tiles' ? 'p-5 text-sm text-app-soft' : 'py-4 text-sm text-app-soft'}>
                No work orders linked yet. Create one when scheduling or performing troubleshooting/repair.
              </p>
            ) : (
              <div className="divide-y divide-app-border">
                {linkedWOs.map((wo) => (
                  <button
                    key={wo.id}
                    type="button"
                    onClick={() => navigateToWorkOrder(wo.id)}
                    className="group w-full px-4 sm:px-5 py-3 flex items-center justify-between gap-3 text-left hover:bg-app-surface-2/40 transition-colors"
                  >
                    <div className="min-w-0">
                      <p className="text-sm font-semibold truncate group-hover:text-app-accent-text transition-colors">{wo.title}</p>
                      <p className="text-xs text-app-soft font-mono-tabular mt-0.5">
                        {wo.readableId} · {wo.serviceType}
                      </p>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <StatusLabel status={wo.status} />
                      <ChevronRight className="w-4 h-4 text-app-soft group-hover:text-app-text transition-colors" />
                    </div>
                  </button>
                ))}
              </div>
            )}
          </section>
        </div>

        {/* Manual Close Confirmation Modal */}
        {pendingCloseConfirm && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-md p-4">
            <div className="w-full max-w-sm ops-panel-elevated p-5 space-y-4">
              <h3 className="text-base font-bold">Confirm Issue Closure</h3>
              <p className="text-sm text-app-muted">
                Incidents are never auto-closed. Confirm that verification is complete and you want to close {selectedIncident.readableId}.
              </p>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setPendingCloseConfirm(false)}
                  className="min-h-[40px] px-4 rounded-lg border border-app-border text-sm"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={confirmClose}
                  className="min-h-[40px] px-4 rounded-lg bg-app-accent hover:bg-app-accent-hover text-app-accent-fg text-sm font-semibold"
                >
                  Close Issue
                </button>
              </div>
            </div>
          </div>
        )}
        </div>
      ) : (
        <div className="space-y-4 sm:space-y-5">
      <div className="flex items-end justify-between gap-3">
        <div className="min-w-0">
          <p className="font-kicker text-app-accent-text mb-1">Diagnostics Queue</p>
          <h1 className="text-xl sm:text-2xl font-bold tracking-tight">Issues & Troubleshooting</h1>
          <p className="text-xs text-app-soft tabular-nums truncate mt-0.5">
            {filteredIncidents.length} issues shown · Track symptoms & verified root causes
          </p>
        </div>
        <button
          type="button"
          onClick={() => openBlankForm()}
          className="min-h-[38px] sm:min-h-[40px] px-3.5 sm:px-4 rounded-lg bg-app-accent hover:bg-app-accent-hover text-app-accent-fg text-xs sm:text-sm font-semibold inline-flex items-center gap-1.5 shrink-0 whitespace-nowrap transition-colors"
        >
          <Plus className="w-4 h-4" />
          <span>Log Issue</span>
        </button>
      </div>

      {/* Filters */}
      {(() => {
        const activeFilterCount =
          (statusFilter !== 'OPEN' ? 1 : 0) +
          (severityFilter !== 'ALL' ? 1 : 0) +
          (stationFilter !== 'ALL' ? 1 : 0);
        return (
          <div className="grid grid-cols-1 sm:grid-cols-4 gap-2.5 sm:gap-3">
            <div className="flex items-center gap-2">
              <div className="relative flex-1 min-w-0">
                <Search className="w-4 h-4 text-app-soft absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search INC-0001, title, symptoms..."
                  aria-label="Search issues"
                  className="w-full min-h-[40px] pl-9 pr-3 rounded-lg border border-app-border bg-app-surface text-sm"
                />
              </div>
              <button
                type="button"
                onClick={() => setShowMobileFilters((v) => !v)}
                aria-expanded={showMobileFilters}
                aria-label="Toggle issue filters"
                className={`sm:hidden min-h-[40px] px-3 rounded-lg border text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors ${
                  showMobileFilters || activeFilterCount > 0
                    ? 'border-app-accent bg-app-accent/10 text-app-accent-text'
                    : 'border-app-border bg-app-surface text-app-text'
                }`}
              >
                <SlidersHorizontal className="w-3.5 h-3.5" />
                <span>Filters{activeFilterCount > 0 ? ` (${activeFilterCount})` : ''}</span>
              </button>
            </div>
            <select
              aria-label="Filter by station"
              value={stationFilter}
              onChange={(e) => setStationFilter(e.target.value)}
              className={`${showMobileFilters ? 'block' : 'hidden sm:block'} min-h-[40px] px-3 rounded-lg border border-app-border bg-app-surface text-sm`}
            >
              <option value="ALL">All Stations</option>
              {stationGroups.stationsList.map((grp) => (
                <option key={grp.key} value={grp.key}>
                  {grp.label}
                </option>
              ))}
              {stationGroups.unassignedAssets.length > 0 && (
                <option value="UNASSIGNED">Unassigned / No Station</option>
              )}
            </select>
            <select
              aria-label="Filter by status"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className={`${showMobileFilters ? 'block' : 'hidden sm:block'} min-h-[40px] px-3 rounded-lg border border-app-border bg-app-surface text-sm`}
            >
              <option value="OPEN">Open Issues Only</option>
              <option value="ALL">All Statuses</option>
              {INCIDENT_STATUSES.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
            <select
              aria-label="Filter by severity"
              value={severityFilter}
              onChange={(e) => setSeverityFilter(e.target.value)}
              className={`${showMobileFilters ? 'block' : 'hidden sm:block'} min-h-[40px] px-3 rounded-lg border border-app-border bg-app-surface text-sm`}
            >
              <option value="ALL">All Severities</option>
              {INCIDENT_SEVERITIES.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
          </div>
        );
      })()}

      {filteredIncidents.length === 0 ? (
        <div className={designLayout === 'tiles' ? 'ops-panel p-10 text-center' : 'border-y border-app-border py-12 px-4 text-center'}>
          <p className="text-sm text-app-soft">
            No issues match the current filter.
          </p>
        </div>
      ) : designLayout === 'workbench' ? (
        <div className="grid grid-cols-1 lg:grid-cols-[360px_1fr] lg:items-start border-t border-app-border">
          <div className="lg:border-r border-app-border lg:pr-2 divide-y divide-app-border/75 lg:max-h-[calc(100vh-220px)] lg:overflow-y-auto">
            {filteredIncidents.map((inc) => {
              const incAsset = db.assets.find((a) => a.id === inc.assetId);
              const incStation = getAssetStationLabel(incAsset, db.stations);
              return (
                <div
                  key={inc.id}
                  className="group flex items-center gap-2 pr-1.5 hover:bg-app-surface/50 transition-colors"
                >
                  <button
                    type="button"
                    onClick={() => setSelectedIncidentId(inc.id)}
                    className="flex-1 min-w-0 min-h-[60px] py-3 pl-2 flex items-center justify-between gap-2.5 text-left"
                  >
                    <div className="min-w-0">
                      <p className="text-sm font-semibold truncate group-hover:text-app-accent-text transition-colors">{inc.title}</p>
                      <p className="text-xs text-app-soft mt-0.5 font-mono-tabular truncate">
                        {inc.readableId} · {incStation ? `${incStation} · ` : ''}
                        {incAsset ? incAsset.name : 'Asset pending'}
                      </p>
                    </div>
                    <div className="shrink-0 flex flex-col items-end gap-0.5">
                      <StatusLabel status={inc.severity} />
                      <span className="text-[11px] font-medium text-app-soft">{inc.status}</span>
                    </div>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setDeleteError('');
                      setPendingDeleteIncident(inc);
                    }}
                    aria-label={`Delete issue ${inc.readableId} ${inc.title}`}
                    className="min-h-[36px] min-w-[36px] shrink-0 flex items-center justify-center rounded-lg text-app-soft hover:text-rose-500 hover:bg-rose-500/10 transition-colors"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              );
            })}
          </div>
          {/* Workbench Quick Preview on Desktop */}
          {(() => {
            const previewInc = filteredIncidents[0];
            const previewAsset = previewInc ? db.assets.find((a) => a.id === previewInc.assetId) : undefined;
            const previewStation = getAssetStationLabel(previewAsset, db.stations);
            if (!previewInc) return null;
            return (
              <div className="hidden lg:block pl-7 py-5 space-y-4 min-w-0">
                <div className="flex items-start justify-between gap-4 pb-4 border-b border-app-border">
                  <div className="min-w-0">
                    <p className="font-kicker text-app-accent-text">Top Queue Preview · {previewInc.readableId}</p>
                    <h2 className="font-display text-lg font-bold mt-1 text-app-text">{previewInc.title}</h2>
                    <p className="text-xs text-app-soft mt-1 font-mono-tabular">
                      {previewStation ? `${previewStation} · ` : ''}
                      {previewAsset ? `${previewAsset.name} (${previewAsset.readableId})` : 'Asset pending'} ·{' '}
                      {formatDateTime(previewInc.reportedAt, db.settings.timeZone, db.settings.dateFormat)}
                    </p>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => onAskAiAboutIncident(previewInc)}
                      className="min-h-[36px] px-3 rounded-lg border border-app-info/50 text-app-info text-xs font-semibold inline-flex items-center gap-1.5"
                    >
                      <Bot className="w-3.5 h-3.5" />
                      <span>Troubleshoot AI</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setSelectedIncidentId(previewInc.id)}
                      className="min-h-[36px] px-3.5 rounded-lg bg-app-accent text-app-accent-fg text-xs font-semibold"
                    >
                      Open Full Inspector
                    </button>
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-6 text-sm">
                  <div>
                    <p className="font-kicker text-app-soft">Description</p>
                    <p className="mt-1 text-app-text whitespace-pre-wrap">{previewInc.description || '—'}</p>
                  </div>
                  <div>
                    <p className="font-kicker text-app-soft">Observed Symptoms</p>
                    <p className="mt-1 text-app-text whitespace-pre-wrap">{previewInc.symptoms || '—'}</p>
                  </div>
                </div>
              </div>
            );
          })()}
        </div>
      ) : (
        <div className={designLayout === 'tiles' ? 'ops-panel overflow-hidden divide-y divide-app-border' : 'border-y border-app-border divide-y divide-app-border/75'}>
          {filteredIncidents.map((inc) => {
            const incAsset = db.assets.find((a) => a.id === inc.assetId);
            const incStation = getAssetStationLabel(incAsset, db.stations);
            return (
              <div
                key={inc.id}
                className={designLayout === 'tiles' ? 'group flex items-center gap-2 pr-2 sm:pr-3 hover:bg-app-surface-2/40 transition-colors' : 'group ops-canvas-row flex items-center gap-2 pr-1'}
              >
                <button
                  type="button"
                  onClick={() => setSelectedIncidentId(inc.id)}
                  className={designLayout === 'tiles' ? 'flex-1 min-w-0 min-h-[64px] pl-4 sm:pl-5 py-3 flex items-center justify-between gap-3 text-left' : 'flex-1 min-w-0 min-h-[60px] px-1 py-3 flex items-center justify-between gap-3 text-left'}
                >
                  <div className="min-w-0">
                    <p className="text-sm font-semibold truncate group-hover:text-app-accent-text transition-colors">{inc.title}</p>
                    <p className="text-xs text-app-soft mt-1 font-mono-tabular truncate">
                      {inc.readableId} · {incStation ? `${incStation} · ` : ''}
                      {incAsset ? incAsset.name : 'Asset pending'} ·{' '}
                      {formatDateTime(inc.reportedAt, db.settings.timeZone, db.settings.dateFormat)}
                    </p>
                  </div>
                  <div className="shrink-0 flex items-center gap-2.5">
                    <div className="flex flex-col items-end gap-0.5">
                      <StatusLabel status={inc.severity} />
                      <span className="text-[11px] font-medium text-app-soft">{inc.status}</span>
                    </div>
                    <ChevronRight className="w-4 h-4 text-app-soft group-hover:text-app-text transition-colors hidden sm:block" />
                  </div>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setDeleteError('');
                    setPendingDeleteIncident(inc);
                  }}
                  aria-label={`Delete issue ${inc.readableId} ${inc.title}`}
                  className="min-h-[38px] min-w-[38px] shrink-0 flex items-center justify-center rounded-lg text-app-soft hover:text-rose-500 hover:bg-rose-500/10 transition-colors"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            );
          })}
        </div>
      )}
        </div>
      )}

      {/* Streamlined Incident Form Modal (Progressive Disclosure + Pinned Footer) */}
      {showForm && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/70 backdrop-blur-md sm:p-4">
          <div className="w-full sm:max-w-xl max-h-[92vh] rounded-t-2xl sm:rounded-xl bg-app-surface border border-app-border flex flex-col overflow-hidden shadow-2xl">
            <div className="px-5 py-3.5 border-b border-app-border bg-app-surface-2/40 flex items-center justify-between shrink-0">
              <div>
                <h2 className="text-base font-bold">
                  {editingIncident ? `Edit ${editingIncident.readableId}` : 'Log Issue'}
                </h2>
                {!editingIncident && (
                  <p className="text-[11px] text-app-soft">
                    Just the essentials — add diagnostic notes or root cause anytime
                  </p>
                )}
              </div>
              <button
                type="button"
                onClick={() => setShowForm(false)}
                aria-label="Close issue form"
                className="min-h-[38px] min-w-[38px] flex items-center justify-center rounded-lg text-app-soft hover:text-app-text hover:bg-app-surface-2"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSave} className="flex-1 flex flex-col overflow-hidden">
              <div className="flex-1 overflow-y-auto p-5 space-y-4">
                {formError && (
                  <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/30 text-xs font-semibold text-rose-500">
                    {formError}
                  </div>
                )}

                <div>
                  <label className="block text-xs font-semibold mb-1">What&apos;s the issue? *</label>
                  <input
                    type="text"
                    required
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    placeholder="e.g. Steering wheel losing force feedback mid-race"
                    className="w-full min-h-[44px] px-3 rounded-xl border border-app-border bg-app-bg text-sm"
                  />
                </div>

                <StationAssetSelector
                  assets={db.assets}
                  stations={db.stations}
                  clientId={editingIncident?.clientId || activeClientId || ''}
                  stationKey={formStationKey}
                  onStationKeyChange={setFormStationKey}
                  assetId={assetId}
                  onAssetIdChange={setAssetId}
                  generalOptionLabel="Unassigned / General"
                  stationWholeOptionSuffix="General"
                />

                <div>
                  <label className="block text-xs font-semibold mb-1.5">Severity</label>
                  <div className="grid grid-cols-4 gap-1.5 p-1 rounded-xl border border-app-border bg-app-bg">
                    {INCIDENT_SEVERITIES.map((lvl) => (
                      <button
                        key={lvl}
                        type="button"
                        onClick={() => setSeverity(lvl)}
                        className={`min-h-[36px] rounded-lg text-xs font-semibold transition-colors ${
                          severity === lvl
                            ? 'bg-app-accent text-app-accent-fg'
                            : 'text-app-soft hover:text-app-text'
                        }`}
                      >
                        {lvl}
                      </button>
                    ))}
                  </div>
                </div>

                {!editingIncident &&
                  formSelectedAsset?.troubleshootingGuide &&
                  formSelectedAsset.troubleshootingGuide.length > 0 && (
                    <label className="flex items-center gap-2.5 p-3 rounded-xl border border-app-info/35 bg-app-info/10 text-xs font-semibold cursor-pointer">
                      <input
                        type="checkbox"
                        checked={includeAssetGuide}
                        onChange={(e) => setIncludeAssetGuide(e.target.checked)}
                        className="w-4 h-4 accent-app-accent"
                      />
                      <span>
                        Include {formSelectedAsset.troubleshootingGuide.length} Troubleshooting Guide steps from{' '}
                        {formSelectedAsset.name} ({formSelectedAsset.readableId})
                      </span>
                    </label>
                  )}

                <div>
                  <label className="block text-xs font-semibold mb-1">
                    What&apos;s happening? (Symptoms / Notes)
                  </label>
                  <textarea
                    rows={2}
                    value={symptoms}
                    onChange={(e) => setSymptoms(e.target.value)}
                    placeholder="Error codes, flickering, disconnects, strange noises..."
                    className="w-full p-3 rounded-xl border border-app-border bg-app-bg text-sm"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold mb-1.5">Photos (Optional)</label>
                  <div className="flex flex-wrap gap-2">
                    <label className="min-h-[40px] px-3.5 py-2 rounded-xl border border-dashed border-app-border inline-flex items-center gap-2 text-xs font-semibold cursor-pointer hover:border-app-accent">
                      <Camera className="w-4 h-4 text-app-accent-text" />
                      <span>Take Photo</span>
                      <input
                        type="file"
                        accept="image/*"
                        capture="environment"
                        onChange={handlePhotoUpload}
                        className="hidden"
                      />
                    </label>
                    <label className="min-h-[40px] px-3.5 py-2 rounded-xl border border-dashed border-app-border inline-flex items-center gap-2 text-xs font-semibold cursor-pointer hover:border-app-accent">
                      <span>Upload Photo</span>
                      <input type="file" accept="image/*" multiple onChange={handlePhotoUpload} className="hidden" />
                    </label>
                  </div>
                  {attachments.length > 0 && (
                    <div className="mt-2 flex flex-wrap gap-2">
                      {attachments.map((att) => (
                        <div key={att.id} className="relative">
                          <img
                            src={att.dataUrl}
                            alt={att.name}
                            className="w-16 h-16 object-cover rounded-lg border border-app-border"
                          />
                          <button
                            type="button"
                            onClick={() => setAttachments((prev) => prev.filter((x) => x.id !== att.id))}
                            aria-label={`Remove ${att.name}`}
                            className="absolute -top-1.5 -right-1.5 w-5 h-5 rounded-full bg-rose-600 text-white text-[10px] flex items-center justify-center"
                          >
                            ×
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {/* Progressive Disclosure for Diagnostics, Root Cause & Context */}
                <div className="pt-1 border-t border-app-border">
                  <button
                    type="button"
                    onClick={() => setShowMoreFormFields((v) => !v)}
                    className="w-full py-2 flex items-center justify-between gap-2 text-left text-xs font-semibold text-app-soft hover:text-app-text"
                  >
                    <span>More details — diagnostics, root cause, reporter &amp; resolution</span>
                    {showMoreFormFields ? (
                      <ChevronDown className="w-4 h-4 shrink-0" />
                    ) : (
                      <ChevronRight className="w-4 h-4 shrink-0" />
                    )}
                  </button>

                  {showMoreFormFields && (
                    <div className="pt-3 space-y-3.5">
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <div>
                          <label className="block text-xs font-semibold mb-1">Reported By</label>
                          <input
                            type="text"
                            value={reportedBy}
                            onChange={(e) => setReportedBy(e.target.value)}
                            placeholder="e.g. Floor Staff, Owner"
                            className="w-full min-h-[42px] px-3 rounded-xl border border-app-border bg-app-bg text-sm"
                          />
                        </div>
                        <div>
                          <label className="block text-xs font-semibold mb-1">Customer Impact</label>
                          <input
                            type="text"
                            value={customerImpact}
                            onChange={(e) => setCustomerImpact(e.target.value)}
                            placeholder="e.g. Bay unavailable"
                            className="w-full min-h-[42px] px-3 rounded-xl border border-app-border bg-app-bg text-sm"
                          />
                        </div>
                      </div>

                      <div>
                        <label className="block text-xs font-semibold mb-1">Problem Description</label>
                        <textarea
                          rows={2}
                          value={description}
                          onChange={(e) => setDescription(e.target.value)}
                          placeholder="Additional background or context..."
                          className="w-full p-3 rounded-xl border border-app-border bg-app-bg text-sm"
                        />
                      </div>

                      <div>
                        <label className="block text-xs font-semibold mb-1">Diagnostic Findings (Facts Only)</label>
                        <textarea
                          rows={2}
                          value={diagnosticFindings}
                          onChange={(e) => setDiagnosticFindings(e.target.value)}
                          placeholder="Actual measurements or test observations..."
                          className="w-full p-3 rounded-xl border border-app-border bg-app-bg text-sm"
                        />
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <div>
                          <label className="block text-xs font-semibold mb-1">Suspected Cause (Unconfirmed)</label>
                          <input
                            type="text"
                            value={suspectedCause}
                            onChange={(e) => setSuspectedCause(e.target.value)}
                            placeholder="Working hypothesis"
                            className="w-full min-h-[42px] px-3 rounded-xl border border-app-border bg-app-bg text-sm"
                          />
                        </div>
                        <div>
                          <label className="block text-xs font-semibold mb-1">Root-Cause Confidence</label>
                          <select
                            value={rootCauseConfidence}
                            onChange={(e) => setRootCauseConfidence(e.target.value as RootCauseConfidence)}
                            className="w-full min-h-[42px] px-3 rounded-xl border border-app-border bg-app-bg text-sm"
                          >
                            <option value="Unverified">Unverified</option>
                            <option value="Suspected">Suspected</option>
                            <option value="Likely">Likely</option>
                            <option value="Confirmed">Confirmed</option>
                          </select>
                        </div>
                      </div>

                      <div>
                        <label className="block text-xs font-semibold mb-1">Confirmed Root Cause (if verified)</label>
                        <input
                          type="text"
                          value={confirmedRootCause}
                          onChange={(e) => setConfirmedRootCause(e.target.value)}
                          placeholder="Leave blank until physically verified"
                          className="w-full min-h-[42px] px-3 rounded-xl border border-app-border bg-app-bg text-sm"
                        />
                      </div>

                      <div>
                        <label className="block text-xs font-semibold mb-1">Resolution Summary</label>
                        <textarea
                          rows={2}
                          value={resolution}
                          onChange={(e) => setResolution(e.target.value)}
                          placeholder="Document verified fix when resolved"
                          className="w-full p-3 rounded-xl border border-app-border bg-app-bg text-sm"
                        />
                      </div>
                    </div>
                  )}
                </div>
              </div>

              <div className="px-5 py-3.5 border-t border-app-border bg-app-surface-2/30 flex justify-end gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => setShowForm(false)}
                  className="min-h-[42px] px-4 rounded-xl border border-app-border text-sm"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="min-h-[42px] px-5 rounded-xl bg-app-accent hover:bg-app-accent-hover text-app-accent-fg text-sm font-semibold"
                >
                  {editingIncident ? 'Save Issue' : 'Log Issue'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Delete Issue Confirmation Modal */}
      {pendingDeleteIncident && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-md p-4">
          <div className="w-full max-w-md ops-panel-elevated p-5 space-y-4">
            <h3 className="text-base font-bold">Delete Issue</h3>
            <p className="text-sm text-app-muted">
              Delete <span className="font-semibold text-app-text">{pendingDeleteIncident.readableId}</span> — "{pendingDeleteIncident.title}" from this device and cloud sync?
            </p>
            {(() => {
              const links = getIncidentLinkSummary(pendingDeleteIncident.id);
              if (links.total === 0) return null;
              return (
                <p className="text-xs rounded-lg border border-amber-500/35 bg-amber-500/10 p-3 text-app-text">
                  Linked records will stay intact and be unlinked automatically ({links.workOrders} work order{links.workOrders === 1 ? '' : 's'}, {links.journals} journal log{links.journals === 1 ? '' : 's'}, {links.docs} doc{links.docs === 1 ? '' : 's'}).
                </p>
              );
            })()}
            {deleteError && (
              <p className="text-xs font-semibold text-rose-500">{deleteError}</p>
            )}
            <div className="flex justify-end gap-2">
              <button
                type="button"
                disabled={deletingIncident}
                onClick={() => setPendingDeleteIncident(null)}
                className="min-h-[40px] px-4 rounded-lg border border-app-border text-sm"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={deletingIncident}
                onClick={handleConfirmDeleteIncident}
                className="min-h-[40px] px-4 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-sm font-semibold disabled:opacity-60"
              >
                {deletingIncident ? 'Deleting...' : 'Delete Issue'}
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
};
