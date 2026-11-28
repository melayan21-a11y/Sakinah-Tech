import React, {useMemo, useState} from 'react';
import {
  ArrowLeft,
  Bot,
  Camera,
  CheckSquare,
  ClipboardList,
  Edit3,
  FileText,
  Plus,
  Search,
  Square,
  X,
} from 'lucide-react';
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
import {compressImageFile, formatDateTime} from '../utils/exportHelpers';
import {createUuid} from '../utils/idGenerator';
import {generateIncidentPdf} from '../utils/pdfGenerator';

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
    navigateToAsset,
    navigateToWorkOrder,
    openPdfPreview,
  } = useOps();

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<string>('OPEN');
  const [severityFilter, setSeverityFilter] = useState<string>('ALL');
  const [showForm, setShowForm] = useState(false);
  const [editingIncident, setEditingIncident] = useState<Incident | null>(null);
  const [statusNote, setStatusNote] = useState('');
  const [pendingCloseConfirm, setPendingCloseConfirm] = useState(false);

  // Form fields
  const [title, setTitle] = useState('');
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
  const [newStepText, setNewStepText] = useState('');
  const [formError, setFormError] = useState('');

  const openBlankForm = (targetAssetId = '') => {
    setEditingIncident(null);
    setTitle('');
    setAssetId(targetAssetId);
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
    setFormError('');
    setShowForm(true);
  };

  React.useEffect(() => {
    if (externalCreateTrigger > 0) {
      openBlankForm(prefillAssetId);
    }
  }, [externalCreateTrigger, prefillAssetId]);

  const openEditForm = (inc: Incident) => {
    setEditingIncident(inc);
    setTitle(inc.title);
    setAssetId(inc.assetId);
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
      checklist: editingIncident?.checklist || [],
      timeline: editingIncident?.timeline || [],
      attachments,
      isDraftDiscovery: false,
      archived: editingIncident?.archived ?? false,
    });
    setShowForm(false);
    setSelectedIncidentId(saved.id);
  };

  const filteredIncidents = useMemo(() => {
    const q = search.trim().toLowerCase();
    return db.incidents
      .filter((inc) => {
        if (inc.archived) return false;
        if (activeClientId && inc.clientId !== activeClientId) return false;
        if (statusFilter === 'OPEN' && (inc.status === 'Resolved' || inc.status === 'Closed')) return false;
        if (statusFilter !== 'ALL' && statusFilter !== 'OPEN' && inc.status !== statusFilter) return false;
        if (severityFilter !== 'ALL' && inc.severity !== severityFilter) return false;
        if (!q) return true;
        return (
          inc.readableId.toLowerCase().includes(q) ||
          inc.title.toLowerCase().includes(q) ||
          inc.symptoms.toLowerCase().includes(q) ||
          inc.suspectedCause.toLowerCase().includes(q)
        );
      })
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  }, [db.incidents, activeClientId, statusFilter, severityFilter, search]);

  const selectedIncident = selectedIncidentId
    ? db.incidents.find((i) => i.id === selectedIncidentId) || null
    : null;

  const clientAssets = db.assets.filter(
    (a) => !a.archived && (!activeClientId || a.clientId === activeClientId)
  );

  const asset = selectedIncident
    ? db.assets.find((a) => a.id === selectedIncident.assetId)
    : undefined;
  const client = selectedIncident
    ? db.clients.find((c) => c.id === selectedIncident.clientId)
    : undefined;
  const linkedWOs = selectedIncident
    ? db.workOrders.filter(
        (w) => !w.archived && isIncidentLinkedToWorkOrder(w, selectedIncident.id)
      )
    : [];

  const toggleStep = async (stepId: string) => {
    if (!selectedIncident) return;
    const nextChecklist = selectedIncident.checklist.map((step) =>
      step.id === stepId ? {...step, completed: !step.completed} : step
    );
    await saveIncident({...selectedIncident, checklist: nextChecklist});
  };

  const updateStepObservation = async (stepId: string, obs: string) => {
    if (!selectedIncident) return;
    const nextChecklist = selectedIncident.checklist.map((step) =>
      step.id === stepId ? {...step, observation: obs} : step
    );
    await saveIncident({...selectedIncident, checklist: nextChecklist});
  };

  const handleAddStep = async () => {
    if (!selectedIncident || !newStepText.trim()) return;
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
    if (!selectedIncident) return;
    if (nextStatus === 'Closed') {
      setPendingCloseConfirm(true);
      return;
    }
    await transitionIncidentStatus(selectedIncident.id, nextStatus, statusNote);
    setStatusNote('');
  };

  const confirmClose = async () => {
    if (!selectedIncident) return;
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

  return (
    <>
      {selectedIncident ? (
        <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => setSelectedIncidentId(null)}
            className="min-h-[44px] px-3 rounded-xl border border-[#DFDDD4] dark:border-[#213F45] bg-white dark:bg-[#102326] text-sm font-semibold inline-flex items-center gap-2"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Back to Issues</span>
          </button>

          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => onAskAiAboutIncident(selectedIncident)}
              className="min-h-[44px] px-3.5 rounded-xl border border-[#36A9E1] text-[#36A9E1] text-xs sm:text-sm font-semibold inline-flex items-center gap-1.5"
            >
              <Bot className="w-4 h-4" />
              <span>Troubleshoot AI</span>
            </button>
            <button
              type="button"
              onClick={handlePdf}
              className="min-h-[44px] px-3.5 rounded-xl border border-[#DFDDD4] dark:border-[#213F45] bg-white dark:bg-[#102326] text-xs sm:text-sm font-semibold inline-flex items-center gap-1.5"
            >
              <FileText className="w-4 h-4 text-[#D8A842]" />
              <span>Export PDF</span>
            </button>
            <button
              type="button"
              onClick={() => openEditForm(selectedIncident)}
              className="min-h-[44px] px-3.5 rounded-xl border border-[#DFDDD4] dark:border-[#213F45] bg-white dark:bg-[#102326] text-xs sm:text-sm font-semibold inline-flex items-center gap-1.5"
            >
              <Edit3 className="w-4 h-4" />
              <span>Edit</span>
            </button>
            <button
              type="button"
              onClick={() => onCreateWorkOrderFromIncident(selectedIncident)}
              className="min-h-[44px] px-4 rounded-xl bg-[#D8A842] text-[#091819] text-xs sm:text-sm font-semibold inline-flex items-center gap-1.5"
            >
              <ClipboardList className="w-4 h-4" />
              <span>Create Work Order</span>
            </button>
          </div>
        </div>

        {/* Summary Card */}
        <div className="rounded-2xl border border-[#DFDDD4] dark:border-[#213F45] bg-white dark:bg-[#102326] p-5">
          <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
            <div>
              <p className="text-xs font-mono-tabular text-[#64787B] dark:text-[#9EB0B3]">
                {selectedIncident.readableId} · Reported {formatDateTime(selectedIncident.reportedAt, db.settings.timeZone, db.settings.dateFormat)}
                {selectedIncident.isDraftDiscovery ? ' · Draft Discovery' : ''}
              </p>
              <h1 className="text-xl font-bold mt-1">{selectedIncident.title}</h1>
              {asset ? (
                <button
                  type="button"
                  onClick={() => navigateToAsset(asset.id)}
                  className="mt-1 text-xs font-semibold text-[#36A9E1] hover:underline"
                >
                  Affected Asset: {asset.readableId} — {asset.name}
                </button>
              ) : (
                <p className="mt-1 text-xs text-[#D8A842]">
                  No specific physical asset linked yet (assign via Edit after onsite audit).
                </p>
              )}
            </div>
            <div className="flex items-center gap-4">
              <StatusLabel status={selectedIncident.severity} />
              <StatusLabel status={selectedIncident.status} />
            </div>
          </div>

          <div className="mt-5 grid grid-cols-1 md:grid-cols-2 gap-4 pt-5 border-t border-[#DFDDD4] dark:border-[#213F45]">
            <div>
              <p className="text-xs font-semibold text-[#64787B] dark:text-[#9EB0B3]">Problem Description & Impact</p>
              <p className="text-sm mt-1 whitespace-pre-wrap">
                {selectedIncident.description || '—'}
              </p>
              {selectedIncident.customerImpact && (
                <p className="text-xs text-[#64787B] dark:text-[#9EB0B3] mt-2">
                  Impact: {selectedIncident.customerImpact}
                </p>
              )}
            </div>
            <div>
              <p className="text-xs font-semibold text-[#64787B] dark:text-[#9EB0B3]">Observed Symptoms</p>
              <p className="text-sm mt-1 whitespace-pre-wrap">{selectedIncident.symptoms || '—'}</p>
            </div>
            <div>
              <p className="text-xs font-semibold text-[#64787B] dark:text-[#9EB0B3]">Diagnostic Findings (Verified)</p>
              <p className="text-sm mt-1 whitespace-pre-wrap">
                {selectedIncident.diagnosticFindings || 'No diagnostic findings recorded yet.'}
              </p>
            </div>
            <div>
              <p className="text-xs font-semibold text-[#64787B] dark:text-[#9EB0B3]">
                Suspected vs. Confirmed Root Cause ({selectedIncident.rootCauseConfidence})
              </p>
              <p className="text-sm mt-1">
                <span className="font-semibold">Suspected:</span> {selectedIncident.suspectedCause || '—'}
              </p>
              <p className="text-sm mt-1">
                <span className="font-semibold">Confirmed:</span>{' '}
                {selectedIncident.confirmedRootCause || 'Not yet confirmed'}
              </p>
            </div>
          </div>

          {selectedIncident.resolution && (
            <div className="mt-4 pt-4 border-t border-[#DFDDD4] dark:border-[#213F45]">
              <p className="text-xs font-semibold text-[#64787B] dark:text-[#9EB0B3]">Resolution</p>
              <p className="text-sm mt-1 whitespace-pre-wrap">{selectedIncident.resolution}</p>
            </div>
          )}

          {selectedIncident.attachments.length > 0 && (
            <div className="mt-4 pt-4 border-t border-[#DFDDD4] dark:border-[#213F45]">
              <p className="text-xs font-semibold text-[#64787B] dark:text-[#9EB0B3] mb-2">
                Attachments ({selectedIncident.attachments.length})
              </p>
              <div className="flex flex-wrap gap-2">
                {selectedIncident.attachments.map((att) => (
                  <img
                    key={att.id}
                    src={att.dataUrl}
                    alt={att.name}
                    className="w-24 h-24 object-cover rounded-xl border border-[#DFDDD4] dark:border-[#213F45]"
                  />
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Interactive Troubleshooting Checklist */}
        <section className="rounded-2xl border border-[#DFDDD4] dark:border-[#213F45] bg-white dark:bg-[#102326] p-5 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-bold">Diagnostic & Troubleshooting Checklist</h2>
            <span className="text-xs text-[#64787B] dark:text-[#9EB0B3] tabular-nums">
              {selectedIncident.checklist.filter((s) => s.completed).length}/{selectedIncident.checklist.length} checked
            </span>
          </div>

          {selectedIncident.checklist.length === 0 ? (
            <p className="text-sm text-[#64787B] dark:text-[#9EB0B3]">
              Add diagnostic steps below to track onsite tests chronologically.
            </p>
          ) : (
            <div className="divide-y divide-[#DFDDD4] dark:divide-[#213F45]">
              {selectedIncident.checklist.map((step) => (
                <div key={step.id} className="py-3 space-y-2">
                  <button
                    type="button"
                    onClick={() => toggleStep(step.id)}
                    className="w-full flex items-start gap-3 text-left min-h-[36px]"
                  >
                    {step.completed ? (
                      <CheckSquare className="w-5 h-5 text-[#D8A842] shrink-0 mt-0.5" />
                    ) : (
                      <Square className="w-5 h-5 text-[#64787B] shrink-0 mt-0.5" />
                    )}
                    <div>
                      <p className={`text-sm font-medium ${step.completed ? 'line-through text-[#64787B]' : ''}`}>
                        {step.instruction}
                      </p>
                      <p className="text-[11px] text-[#64787B] dark:text-[#9EB0B3]">{step.sourceLabel}</p>
                    </div>
                  </button>
                  <input
                    type="text"
                    value={step.observation}
                    onChange={(e) => updateStepObservation(step.id, e.target.value)}
                    placeholder="Record actual test observation..."
                    className="w-full min-h-[38px] px-3 rounded-lg border border-[#DFDDD4] dark:border-[#213F45] bg-[#F6F5F0] dark:bg-[#091819] text-xs"
                  />
                </div>
              ))}
            </div>
          )}

          <div className="flex gap-2 pt-2">
            <input
              type="text"
              value={newStepText}
              onChange={(e) => setNewStepText(e.target.value)}
              placeholder="Add diagnostic step..."
              className="flex-1 min-h-[44px] px-3 rounded-xl border border-[#DFDDD4] dark:border-[#213F45] bg-[#F6F5F0] dark:bg-[#091819] text-sm"
            />
            <button
              type="button"
              onClick={handleAddStep}
              className="min-h-[44px] px-4 rounded-xl bg-[#D8A842] text-[#091819] text-sm font-semibold"
            >
              Add Step
            </button>
          </div>
        </section>

        {/* Status Transition & Timeline */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <section className="rounded-2xl border border-[#DFDDD4] dark:border-[#213F45] bg-white dark:bg-[#102326] p-5 space-y-3">
            <h2 className="text-base font-bold">Update Status & Log Timeline</h2>
            <textarea
              rows={2}
              value={statusNote}
              onChange={(e) => setStatusNote(e.target.value)}
              placeholder="Reason or observation for status change..."
              className="w-full p-3 rounded-xl border border-[#DFDDD4] dark:border-[#213F45] bg-[#F6F5F0] dark:bg-[#091819] text-sm"
            />
            <div className="flex flex-wrap gap-2">
              {INCIDENT_STATUSES.map((st) => (
                <button
                  key={st}
                  type="button"
                  disabled={selectedIncident.status === st}
                  onClick={() => handleQuickTransition(st)}
                  className={`min-h-[40px] px-3 rounded-xl text-xs font-semibold border transition-colors ${
                    selectedIncident.status === st
                      ? 'bg-[#D8A842] text-[#091819] border-[#D8A842]'
                      : 'border-[#DFDDD4] dark:border-[#213F45] hover:border-[#D8A842]'
                  }`}
                >
                  {st}
                </button>
              ))}
            </div>

            <div className="pt-3 border-t border-[#DFDDD4] dark:border-[#213F45] space-y-2.5 max-h-64 overflow-y-auto">
              {selectedIncident.timeline.map((entry) => (
                <div key={entry.id} className="text-xs space-y-0.5">
                  <p className="font-semibold text-[#091819] dark:text-[#ECEAE2]">
                    {entry.previousStatus ? `${entry.previousStatus} → ${entry.newStatus}` : entry.newStatus} · {entry.actor}
                  </p>
                  <p className="text-[#64787B] dark:text-[#9EB0B3] font-mono-tabular">
                    {formatDateTime(entry.timestamp, db.settings.timeZone, db.settings.dateFormat)}
                  </p>
                  <p className="text-[#526568] dark:text-[#C4D0D2]">{entry.notes}</p>
                </div>
              ))}
            </div>
          </section>

          <section className="rounded-2xl border border-[#DFDDD4] dark:border-[#213F45] bg-white dark:bg-[#102326] p-5">
            <div className="flex items-center justify-between mb-3">
              <h2 className="text-base font-bold">Linked Work Orders ({linkedWOs.length})</h2>
              <button
                type="button"
                onClick={() => onCreateWorkOrderFromIncident(selectedIncident)}
                className="text-xs font-semibold text-[#D8A842]"
              >
                + Add Work Order
              </button>
            </div>
            {linkedWOs.length === 0 ? (
              <p className="text-sm text-[#64787B] dark:text-[#9EB0B3]">
                No work orders linked yet. Create one when scheduling or performing troubleshooting/repair.
              </p>
            ) : (
              <div className="divide-y divide-[#DFDDD4] dark:divide-[#213F45]">
                {linkedWOs.map((wo) => (
                  <button
                    key={wo.id}
                    type="button"
                    onClick={() => navigateToWorkOrder(wo.id)}
                    className="w-full py-3 flex items-center justify-between text-left"
                  >
                    <div>
                      <p className="text-sm font-semibold">{wo.title}</p>
                      <p className="text-xs text-[#64787B] dark:text-[#9EB0B3] font-mono-tabular">
                        {wo.readableId} · {wo.serviceType}
                      </p>
                    </div>
                    <StatusLabel status={wo.status} />
                  </button>
                ))}
              </div>
            )}
          </section>
        </div>

        {/* Manual Close Confirmation Modal */}
        {pendingCloseConfirm && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4">
            <div className="w-full max-w-sm rounded-2xl bg-white dark:bg-[#102326] border border-[#DFDDD4] dark:border-[#213F45] p-5 space-y-4">
              <h3 className="text-base font-bold">Confirm Issue Closure</h3>
              <p className="text-sm text-[#526568] dark:text-[#9EB0B3]">
                Incidents are never auto-closed. Confirm that verification is complete and you want to close {selectedIncident.readableId}.
              </p>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setPendingCloseConfirm(false)}
                  className="min-h-[44px] px-4 rounded-xl border border-[#DFDDD4] dark:border-[#213F45] text-sm"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={confirmClose}
                  className="min-h-[44px] px-4 rounded-xl bg-[#D8A842] text-[#091819] text-sm font-semibold"
                >
                  Close Issue
                </button>
              </div>
            </div>
          </div>
        )}
        </div>
      ) : (
        <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold">Issues & Troubleshooting</h1>
          <p className="text-xs text-[#64787B] dark:text-[#9EB0B3] tabular-nums">
            {filteredIncidents.length} issues shown · Track symptoms, findings, and confirmed root causes
          </p>
        </div>
        <button
          type="button"
          onClick={() => openBlankForm()}
          className="min-h-[44px] px-4 rounded-xl bg-[#D8A842] text-[#091819] text-sm font-semibold inline-flex items-center gap-1.5 self-start sm:self-auto"
        >
          <Plus className="w-4 h-4" />
          <span>Log Issue</span>
        </button>
      </div>

      {/* Filters */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <div className="relative">
          <Search className="w-4 h-4 text-[#64787B] absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search INC-0001, title, symptoms..."
            aria-label="Search issues"
            className="w-full min-h-[44px] pl-9 pr-3 rounded-xl border border-[#DFDDD4] dark:border-[#213F45] bg-white dark:bg-[#102326] text-sm"
          />
        </div>
        <select
          aria-label="Filter by status"
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="min-h-[44px] px-3 rounded-xl border border-[#DFDDD4] dark:border-[#213F45] bg-white dark:bg-[#102326] text-sm"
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
          className="min-h-[44px] px-3 rounded-xl border border-[#DFDDD4] dark:border-[#213F45] bg-white dark:bg-[#102326] text-sm"
        >
          <option value="ALL">All Severities</option>
          {INCIDENT_SEVERITIES.map((s) => (
            <option key={s} value={s}>
              {s}
            </option>
          ))}
        </select>
      </div>

      {filteredIncidents.length === 0 ? (
        <div className="rounded-2xl border border-[#DFDDD4] dark:border-[#213F45] bg-white dark:bg-[#102326] p-10 text-center">
          <p className="text-sm text-[#64787B] dark:text-[#9EB0B3]">
            No issues match the current filter.
          </p>
        </div>
      ) : (
        <div className="rounded-2xl border border-[#DFDDD4] dark:border-[#213F45] bg-white dark:bg-[#102326] divide-y divide-[#DFDDD4] dark:divide-[#213F45]">
          {filteredIncidents.map((inc) => {
            const asset = db.assets.find((a) => a.id === inc.assetId);
            return (
              <button
                key={inc.id}
                type="button"
                onClick={() => setSelectedIncidentId(inc.id)}
                className="w-full min-h-[68px] px-4 py-3 flex items-start justify-between gap-3 text-left hover:bg-black/[0.02] dark:hover:bg-white/[0.02]"
              >
                <div className="min-w-0">
                  <p className="text-sm font-semibold truncate">{inc.title}</p>
                  <p className="text-xs text-[#64787B] dark:text-[#9EB0B3] mt-1 font-mono-tabular truncate">
                    {inc.readableId} · {asset ? asset.name : 'Asset pending'} ·{' '}
                    {formatDateTime(inc.reportedAt, db.settings.timeZone, db.settings.dateFormat)}
                  </p>
                </div>
                <div className="shrink-0 flex flex-col items-end gap-1">
                  <StatusLabel status={inc.severity} />
                  <span className="text-xs text-[#64787B] dark:text-[#9EB0B3]">{inc.status}</span>
                </div>
              </button>
            );
          })}
        </div>
      )}
        </div>
      )}

      {/* Incident Form Modal */}
      {showForm && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/75 backdrop-blur-sm sm:p-4">
          <div className="w-full sm:max-w-2xl max-h-[92vh] rounded-t-3xl sm:rounded-2xl bg-white dark:bg-[#102326] border border-[#DFDDD4] dark:border-[#213F45] flex flex-col overflow-hidden shadow-2xl">
            <div className="px-5 py-4 border-b border-[#DFDDD4] dark:border-[#213F45] flex items-center justify-between">
              <h2 className="text-base font-bold">
                {editingIncident ? `Edit ${editingIncident.readableId}` : 'Log New Issue'}
              </h2>
              <button
                type="button"
                onClick={() => setShowForm(false)}
                aria-label="Close issue form"
                className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSave} className="flex-1 overflow-y-auto p-5 space-y-4">
              {formError && (
                <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/30 text-xs font-semibold text-rose-500">
                  {formError}
                </div>
              )}

              <div>
                <label className="block text-xs font-semibold mb-1">Issue Title *</label>
                <input
                  type="text"
                  required
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="Short, clear description of the problem"
                  className="w-full min-h-[44px] px-3 rounded-xl border border-[#DFDDD4] dark:border-[#213F45] bg-[#F6F5F0] dark:bg-[#091819] text-sm"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-semibold mb-1">Affected Asset</label>
                  <select
                    value={assetId}
                    onChange={(e) => setAssetId(e.target.value)}
                    className="w-full min-h-[44px] px-3 rounded-xl border border-[#DFDDD4] dark:border-[#213F45] bg-[#F6F5F0] dark:bg-[#091819] text-sm"
                  >
                    <option value="">Unassigned / General</option>
                    {clientAssets.map((a) => (
                      <option key={a.id} value={a.id}>
                        {a.readableId} — {a.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold mb-1">Severity</label>
                  <select
                    value={severity}
                    onChange={(e) => setSeverity(e.target.value as IncidentSeverity)}
                    className="w-full min-h-[44px] px-3 rounded-xl border border-[#DFDDD4] dark:border-[#213F45] bg-[#F6F5F0] dark:bg-[#091819] text-sm"
                  >
                    {INCIDENT_SEVERITIES.map((s) => (
                      <option key={s} value={s}>
                        {s}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold mb-1">Reported By</label>
                  <input
                    type="text"
                    value={reportedBy}
                    onChange={(e) => setReportedBy(e.target.value)}
                    placeholder="e.g. Floor Staff, Owner"
                    className="w-full min-h-[44px] px-3 rounded-xl border border-[#DFDDD4] dark:border-[#213F45] bg-[#F6F5F0] dark:bg-[#091819] text-sm"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold mb-1">Problem Description & Impact</label>
                <textarea
                  rows={2}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="What is failing and how does it affect customer play?"
                  className="w-full p-3 rounded-xl border border-[#DFDDD4] dark:border-[#213F45] bg-[#F6F5F0] dark:bg-[#091819] text-sm"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold mb-1">Observed Symptoms</label>
                  <textarea
                    rows={2}
                    value={symptoms}
                    onChange={(e) => setSymptoms(e.target.value)}
                    placeholder="Error codes, flickering, intermittent disconnects..."
                    className="w-full p-3 rounded-xl border border-[#DFDDD4] dark:border-[#213F45] bg-[#F6F5F0] dark:bg-[#091819] text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold mb-1">Diagnostic Findings (Facts Only)</label>
                  <textarea
                    rows={2}
                    value={diagnosticFindings}
                    onChange={(e) => setDiagnosticFindings(e.target.value)}
                    placeholder="Actual measurements or test observations..."
                    className="w-full p-3 rounded-xl border border-[#DFDDD4] dark:border-[#213F45] bg-[#F6F5F0] dark:bg-[#091819] text-sm"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold mb-1">Suspected Cause (Unconfirmed)</label>
                  <input
                    type="text"
                    value={suspectedCause}
                    onChange={(e) => setSuspectedCause(e.target.value)}
                    placeholder="Working hypothesis"
                    className="w-full min-h-[44px] px-3 rounded-xl border border-[#DFDDD4] dark:border-[#213F45] bg-[#F6F5F0] dark:bg-[#091819] text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold mb-1">Root-Cause Confidence</label>
                  <select
                    value={rootCauseConfidence}
                    onChange={(e) => setRootCauseConfidence(e.target.value as RootCauseConfidence)}
                    className="w-full min-h-[44px] px-3 rounded-xl border border-[#DFDDD4] dark:border-[#213F45] bg-[#F6F5F0] dark:bg-[#091819] text-sm"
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
                  className="w-full min-h-[44px] px-3 rounded-xl border border-[#DFDDD4] dark:border-[#213F45] bg-[#F6F5F0] dark:bg-[#091819] text-sm"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold mb-1">Resolution Summary</label>
                <textarea
                  rows={2}
                  value={resolution}
                  onChange={(e) => setResolution(e.target.value)}
                  placeholder="Document verified fix when resolved"
                  className="w-full p-3 rounded-xl border border-[#DFDDD4] dark:border-[#213F45] bg-[#F6F5F0] dark:bg-[#091819] text-sm"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold mb-1.5">Photos / Screenshots</label>
                <div className="flex flex-wrap gap-2">
                  <label className="min-h-[44px] px-4 py-2 rounded-xl border border-dashed border-[#DFDDD4] dark:border-[#213F45] inline-flex items-center gap-2 text-xs font-semibold cursor-pointer hover:border-[#D8A842]">
                    <Camera className="w-4 h-4 text-[#D8A842]" />
                    <span>Take Photo</span>
                    <input
                      type="file"
                      accept="image/*"
                      capture="environment"
                      onChange={handlePhotoUpload}
                      className="hidden"
                    />
                  </label>
                  <label className="min-h-[44px] px-4 py-2 rounded-xl border border-dashed border-[#DFDDD4] dark:border-[#213F45] inline-flex items-center gap-2 text-xs font-semibold cursor-pointer hover:border-[#D8A842]">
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
                          className="w-16 h-16 object-cover rounded-lg border border-[#213F45]"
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

              <div className="pt-3 border-t border-[#DFDDD4] dark:border-[#213F45] flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowForm(false)}
                  className="min-h-[44px] px-4 rounded-xl border border-[#DFDDD4] dark:border-[#213F45] text-sm"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="min-h-[44px] px-5 rounded-xl bg-[#D8A842] text-[#091819] text-sm font-semibold"
                >
                  Save Issue
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </>
  );
};
