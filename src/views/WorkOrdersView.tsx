import React, {useEffect, useMemo, useState} from 'react';
import {
  ArrowLeft,
  Bot,
  Camera,
  Check,
  CheckCircle2,
  CheckSquare,
  ChevronRight,
  Clock,
  Edit3,
  ExternalLink,
  FileText,
  Globe,
  Link2,
  Pause,
  Play,
  Plus,
  Search,
  Send,
  ShieldCheck,
  Square,
  Trash2,
  X,
} from 'lucide-react';
import {StatusLabel} from '../components/StatusText';
import {useOps} from '../context/OpsContext';
import {useOnlineStatus} from '../hooks/useOnlineStatus';
import {
  ACTIVITY_CATEGORIES,
  SERVICE_TYPES,
  WORK_ORDER_STATUSES,
  WORK_ORDER_TASK_STATUSES,
  type ActivityCategory,
  type Incident,
  type ServiceType,
  type WorkOrder,
  type WorkOrderPriority,
  type WorkOrderStatus,
  type WorkOrderTask,
  type WorkOrderTaskStatus,
} from '../types/ops';
import {
  calculateElapsedSeconds,
  computeDurationSecondsBetween,
  computeManualOnsiteSeconds,
  formatDuration,
  getWorkOrderIncidentIds,
  isIncidentOpen,
  splitSecondsToHoursMinutes,
  summarizeWorkOrderTasks,
} from '../utils/analytics';
import {compressImageFile, formatDateTime} from '../utils/exportHelpers';
import {createUuid} from '../utils/idGenerator';
import {generateWorkOrderPdf} from '../utils/pdfGenerator';

interface WorkOrdersViewProps {
  externalCreateTrigger?: number;
  prefillAssetId?: string;
  prefillIncidentId?: string;
}

function extractChecklistCandidates(aiText: string): string[] {
  const lines = aiText
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean);
  const candidates: string[] = [];
  for (const line of lines) {
    const match = line.match(/^(?:\d+[.)]|[-*•])\s+(.+)$/);
    if (match && match[1]) {
      const cleaned = match[1].replace(/\*\*/g, '').trim();
      if (cleaned.length >= 6 && cleaned.length <= 180) {
        candidates.push(cleaned);
      }
    }
  }
  return Array.from(new Set(candidates)).slice(0, 8);
}

function toLocalDateTimeInputValue(iso?: string): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export const WorkOrdersView: React.FC<WorkOrdersViewProps> = ({
  externalCreateTrigger = 0,
  prefillAssetId = '',
  prefillIncidentId = '',
}) => {
  const {
    db,
    activeClientId,
    selectedWorkOrderId,
    setSelectedWorkOrderId,
    saveWorkOrder,
    saveIncident,
    transitionIncidentStatus,
    addWorkOrderActivity,
    toggleWorkOrderTimer,
    navigateToAsset,
    navigateToIncident,
    openPdfPreview,
    launchAiAssistant,
    designLayout,
  } = useOps();
  const isOnline = useOnlineStatus();

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<string>('ALL');
  const [showForm, setShowForm] = useState(false);
  const [editingWO, setEditingWO] = useState<WorkOrder | null>(null);
  const [nowTick, setNowTick] = useState(Date.now());
  const [confirmCompleteModal, setConfirmCompleteModal] = useState(false);
  const [resolveOnCompleteIds, setResolveOnCompleteIds] = useState<string[]>([]);

  // Inline Task quick-add state
  const [newTaskTitle, setNewTaskTitle] = useState('');
  const [newTaskAssetId, setNewTaskAssetId] = useState('');
  const [newTaskIncidentId, setNewTaskIncidentId] = useState('');
  const [newTaskNotes, setNewTaskNotes] = useState('');
  const [taskDraftResolutions, setTaskDraftResolutions] = useState<Record<string, string>>({});

  // Inline Issue quick-link & resolution state
  const [issueToLinkId, setIssueToLinkId] = useState('');
  const [issueResolutionNotes, setIssueResolutionNotes] = useState<Record<string, string>>({});

  // Activity Log state
  const [actCategory, setActCategory] = useState<ActivityCategory>('Inspection');
  const [actAssetId, setActAssetId] = useState('');
  const [actIncidentId, setActIncidentId] = useState('');
  const [actTaskId, setActTaskId] = useState('');
  const [actDesc, setActDesc] = useState('');
  const [actObs, setActObs] = useState('');
  const [actResult, setActResult] = useState('');
  const [actMinutes, setActMinutes] = useState('15');

  // Inline AI Troubleshooting Copilot state
  const [aiPanelOpen, setAiPanelOpen] = useState(true);
  const [aiFocusTarget, setAiFocusTarget] = useState<string>('ALL'); // 'ALL' | 'inc:<id>' | 'task:<id>'
  const [aiPrompt, setAiPrompt] = useState('');
  const [aiUseWebSearch, setAiUseWebSearch] = useState(true);
  const [aiPhotoDataUrl, setAiPhotoDataUrl] = useState('');
  const [aiPhotoName, setAiPhotoName] = useState('');
  const [aiLoading, setAiLoading] = useState(false);
  const [aiError, setAiError] = useState('');
  const [aiReply, setAiReply] = useState<{
    text: string;
    sources: Array<{title: string; uri: string}>;
    model?: string;
    timestamp: string;
  } | null>(null);
  const [aiActionBanner, setAiActionBanner] = useState('');

  // Form state
  const [title, setTitle] = useState('');
  const [assetId, setAssetId] = useState('');
  const [selectedIncidentIds, setSelectedIncidentIds] = useState<string[]>([]);
  const [formTasks, setFormTasks] = useState<WorkOrderTask[]>([]);
  const [formNewTaskTitle, setFormNewTaskTitle] = useState('');
  const [serviceType, setServiceType] = useState<ServiceType>('Onsite Discovery');
  const [priority, setPriority] = useState<WorkOrderPriority>('Medium');
  const [status, setStatus] = useState<WorkOrderStatus>('Draft');
  const [reportedProblem, setReportedProblem] = useState('');
  const [diagnosticActivitiesSummary, setDiagnosticActivitiesSummary] = useState('');
  const [actionsPerformed, setActionsPerformed] = useState('');
  const [partsUsed, setPartsUsed] = useState('');
  const [testResults, setTestResults] = useState('');
  const [finalResolution, setFinalResolution] = useState('');
  const [outstandingRecommendations, setOutstandingRecommendations] = useState('');
  const [internalNotes, setInternalNotes] = useState('');
  const [clientFacingNotes, setClientFacingNotes] = useState('');
  const [formHours, setFormHours] = useState('0');
  const [formMinutes, setFormMinutes] = useState('0');
  const [formInitialElapsedMinutes, setFormInitialElapsedMinutes] = useState(0);
  const [formError, setFormError] = useState('');

  // Manual Time Onsite modal state
  const [showManualTimeModal, setShowManualTimeModal] = useState(false);
  const [manualModalHours, setManualModalHours] = useState('0');
  const [manualModalMinutes, setManualModalMinutes] = useState('0');
  const [manualStartTime, setManualStartTime] = useState('');
  const [manualEndTime, setManualEndTime] = useState('');
  const [manualTimeError, setManualTimeError] = useState('');

  // Tick timer display every second if any WO timer is active
  useEffect(() => {
    const hasActive = db.workOrders.some((w) => Boolean(w.timerRunningSince));
    if (!hasActive) return;
    const id = setInterval(() => setNowTick(Date.now()), 1000);
    return () => clearInterval(id);
  }, [db.workOrders]);

  const openBlankForm = (targetAsset = '', targetIncident = '') => {
    const linkedInc = targetIncident
      ? db.incidents.find((i) => i.id === targetIncident)
      : undefined;
    setEditingWO(null);
    setTitle(linkedInc ? `Troubleshoot: ${linkedInc.title}` : '');
    setAssetId(targetAsset || linkedInc?.assetId || '');
    setSelectedIncidentIds(targetIncident ? [targetIncident] : []);
    setFormTasks(
      linkedInc
        ? [
            {
              id: createUuid(),
              title: `Diagnose & resolve ${linkedInc.readableId}: ${linkedInc.title}`,
              assetId: linkedInc.assetId || targetAsset || undefined,
              incidentId: linkedInc.id,
              status: 'Pending',
              notes: '',
              resolutionNote: '',
            },
          ]
        : []
    );
    setFormNewTaskTitle('');
    setServiceType('Onsite Discovery');
    setPriority(linkedInc?.severity || 'Medium');
    setStatus('Draft');
    setReportedProblem(linkedInc?.symptoms || linkedInc?.description || '');
    setDiagnosticActivitiesSummary('');
    setActionsPerformed('');
    setPartsUsed('');
    setTestResults('');
    setFinalResolution('');
    setOutstandingRecommendations('');
    setInternalNotes('');
    setClientFacingNotes('');
    setFormHours('0');
    setFormMinutes('0');
    setFormInitialElapsedMinutes(0);
    setFormError('');
    setShowForm(true);
  };

  useEffect(() => {
    if (externalCreateTrigger > 0) {
      openBlankForm(prefillAssetId, prefillIncidentId);
    }
  }, [externalCreateTrigger, prefillAssetId, prefillIncidentId]);

  const openEditForm = (wo: WorkOrder) => {
    const {hours, minutes} = splitSecondsToHoursMinutes(calculateElapsedSeconds(wo));
    setEditingWO(wo);
    setTitle(wo.title);
    setAssetId(wo.assetId);
    setSelectedIncidentIds(getWorkOrderIncidentIds(wo));
    setFormTasks(Array.isArray(wo.tasks) ? wo.tasks : []);
    setFormNewTaskTitle('');
    setServiceType(wo.serviceType);
    setPriority(wo.priority);
    setStatus(wo.status);
    setReportedProblem(wo.reportedProblem);
    setDiagnosticActivitiesSummary(wo.diagnosticActivitiesSummary);
    setActionsPerformed(wo.actionsPerformed);
    setPartsUsed(wo.partsUsed);
    setTestResults(wo.testResults);
    setFinalResolution(wo.finalResolution);
    setOutstandingRecommendations(wo.outstandingRecommendations);
    setInternalNotes(wo.internalNotes);
    setClientFacingNotes(wo.clientFacingNotes);
    setFormHours(String(hours));
    setFormMinutes(String(minutes));
    setFormInitialElapsedMinutes(hours * 60 + minutes);
    setFormError('');
    setShowForm(true);
  };

  const toggleFormIncident = (incId: string) => {
    setSelectedIncidentIds((prev) =>
      prev.includes(incId) ? prev.filter((x) => x !== incId) : [...prev, incId]
    );
  };

  const handleAddFormTask = () => {
    if (!formNewTaskTitle.trim()) return;
    setFormTasks((prev) => [
      ...prev,
      {
        id: createUuid(),
        title: formNewTaskTitle.trim(),
        assetId: assetId || undefined,
        incidentId: selectedIncidentIds.length === 1 ? selectedIncidentIds[0] : undefined,
        status: 'Pending',
        notes: '',
        resolutionNote: '',
      },
    ]);
    setFormNewTaskTitle('');
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) {
      setFormError('Work order title is required.');
      return;
    }
    const enteredHours = Math.max(0, Number.parseInt(formHours, 10) || 0);
    const enteredMinutes = Math.max(0, Number.parseInt(formMinutes, 10) || 0);
    const enteredTotalMinutes = enteredHours * 60 + enteredMinutes;
    const timeWasEdited = !editingWO || enteredTotalMinutes !== formInitialElapsedMinutes;
    const nextAccumulatedSeconds = timeWasEdited
      ? computeManualOnsiteSeconds(enteredHours, enteredMinutes)
      : editingWO.accumulatedSeconds || 0;
    const nextTimerRunningSince = timeWasEdited ? '' : editingWO?.timerRunningSince || '';

    const clientId = editingWO?.clientId || activeClientId || db.clients[0]?.id || '';
    const saved = await saveWorkOrder({
      id: editingWO?.id,
      clientId,
      incidentId: selectedIncidentIds[0] || '',
      incidentIds: selectedIncidentIds,
      assetId,
      title: title.trim(),
      description: reportedProblem.trim(),
      reportedProblem: reportedProblem.trim(),
      priority,
      assignedTechnician: editingWO?.assignedTechnician || db.settings.technicianName,
      serviceType,
      status,
      startedAt: editingWO?.startedAt || '',
      endedAt: editingWO?.endedAt || '',
      timerRunningSince: nextTimerRunningSince,
      accumulatedSeconds: nextAccumulatedSeconds,
      diagnosticActivitiesSummary: diagnosticActivitiesSummary.trim(),
      actionsPerformed: actionsPerformed.trim(),
      partsUsed: partsUsed.trim(),
      testResults: testResults.trim(),
      finalResolution: finalResolution.trim(),
      outstandingRecommendations: outstandingRecommendations.trim(),
      internalNotes: internalNotes.trim(),
      clientFacingNotes: clientFacingNotes.trim(),
      tasks: formTasks,
      activities: editingWO?.activities || [],
      attachments: editingWO?.attachments || [],
      completedAt: editingWO?.completedAt || '',
      archived: editingWO?.archived ?? false,
    });
    setShowForm(false);
    setSelectedWorkOrderId(saved.id);
  };

  const filteredWOs = useMemo(() => {
    const q = search.trim().toLowerCase();
    return db.workOrders
      .filter((w) => {
        if (w.archived) return false;
        if (activeClientId && w.clientId !== activeClientId) return false;
        if (statusFilter !== 'ALL' && w.status !== statusFilter) return false;
        if (!q) return true;
        const linkedTitles = getWorkOrderIncidentIds(w)
          .map((id) => {
            const inc = db.incidents.find((i) => i.id === id);
            return inc ? `${inc.readableId} ${inc.title}` : '';
          })
          .join(' ')
          .toLowerCase();
        const taskTitles = (w.tasks || [])
          .map((t) => t.title)
          .join(' ')
          .toLowerCase();
        return (
          w.readableId.toLowerCase().includes(q) ||
          w.title.toLowerCase().includes(q) ||
          w.actionsPerformed.toLowerCase().includes(q) ||
          linkedTitles.includes(q) ||
          taskTitles.includes(q)
        );
      })
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  }, [db.workOrders, db.incidents, activeClientId, statusFilter, search]);

  const selectedWO = selectedWorkOrderId
    ? db.workOrders.find((w) => w.id === selectedWorkOrderId) || null
    : null;

  // Reset inline AI output when switching work orders
  useEffect(() => {
    setAiReply(null);
    setAiError('');
    setAiActionBanner('');
    setAiFocusTarget('ALL');
    setAiPrompt('');
    setActAssetId(selectedWO?.assetId || '');
    setActIncidentId('');
    setActTaskId('');
  }, [selectedWorkOrderId]);

  const clientAssets = db.assets.filter(
    (a) => !a.archived && (!activeClientId || a.clientId === activeClientId)
  );
  const clientIncidents = db.incidents.filter(
    (i) => !i.archived && (!activeClientId || i.clientId === activeClientId)
  );

  const asset = selectedWO
    ? db.assets.find((a) => a.id === selectedWO.assetId)
    : undefined;
  const linkedIncidentIds = selectedWO ? getWorkOrderIncidentIds(selectedWO) : [];
  const linkedIncidents: Incident[] = linkedIncidentIds
    .map((id) => db.incidents.find((i) => i.id === id))
    .filter((i): i is Incident => Boolean(i));
  const availableUnlinkedIncidents = clientIncidents.filter(
    (i) => !linkedIncidentIds.includes(i.id)
  );
  const woTasks: WorkOrderTask[] = Array.isArray(selectedWO?.tasks)
    ? selectedWO.tasks
    : [];
  const taskSummary = selectedWO
    ? summarizeWorkOrderTasks(selectedWO)
    : {total: 0, resolved: 0, pending: 0, inProgress: 0, blocked: 0};

  const client = selectedWO
    ? db.clients.find((c) => c.id === selectedWO.clientId)
    : undefined;
  const elapsedSeconds = selectedWO ? calculateElapsedSeconds(selectedWO, nowTick) : 0;
  const isRunning = Boolean(selectedWO?.timerRunningSince);

  const handleAddInlineTask = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedWO || !newTaskTitle.trim()) return;
    const nextTask: WorkOrderTask = {
      id: createUuid(),
      title: newTaskTitle.trim(),
      assetId: newTaskAssetId || selectedWO.assetId || undefined,
      incidentId: newTaskIncidentId || undefined,
      status: 'Pending',
      notes: newTaskNotes.trim(),
      resolutionNote: '',
    };
    await saveWorkOrder({
      ...selectedWO,
      tasks: [...woTasks, nextTask],
    });
    setNewTaskTitle('');
    setNewTaskAssetId('');
    setNewTaskIncidentId('');
    setNewTaskNotes('');
  };

  const handleUpdateTaskStatus = async (taskId: string, nextStatus: WorkOrderTaskStatus) => {
    if (!selectedWO) return;
    const draftNote = taskDraftResolutions[taskId];
    const nextTasks = woTasks.map((t) => {
      if (t.id !== taskId) return t;
      return {
        ...t,
        status: nextStatus,
        resolutionNote: draftNote !== undefined ? draftNote.trim() : t.resolutionNote,
        completedAt: nextStatus === 'Resolved' ? t.completedAt || new Date().toISOString() : '',
      };
    });
    await saveWorkOrder({
      ...selectedWO,
      tasks: nextTasks,
    });
  };

  const handleSaveTaskResolutionNote = async (taskId: string) => {
    if (!selectedWO) return;
    const draft = taskDraftResolutions[taskId];
    if (draft === undefined) return;
    const nextTasks = woTasks.map((t) =>
      t.id === taskId ? {...t, resolutionNote: draft.trim()} : t
    );
    await saveWorkOrder({...selectedWO, tasks: nextTasks});
  };

  const handleDeleteTask = async (taskId: string) => {
    if (!selectedWO) return;
    await saveWorkOrder({
      ...selectedWO,
      tasks: woTasks.filter((t) => t.id !== taskId),
    });
  };

  const handleLinkAdditionalIssue = async () => {
    if (!selectedWO || !issueToLinkId) return;
    const nextIds = Array.from(new Set([...linkedIncidentIds, issueToLinkId]));
    await saveWorkOrder({
      ...selectedWO,
      incidentId: nextIds[0] || '',
      incidentIds: nextIds,
    });
    setIssueToLinkId('');
  };

  const handleUnlinkIssue = async (incId: string) => {
    if (!selectedWO) return;
    const nextIds = linkedIncidentIds.filter((id) => id !== incId);
    await saveWorkOrder({
      ...selectedWO,
      incidentId: nextIds[0] || '',
      incidentIds: nextIds,
    });
  };

  const handleResolveIndividualIssue = async (inc: Incident) => {
    if (!selectedWO) return;
    const resNote = (issueResolutionNotes[inc.id] ?? inc.resolution ?? '').trim();
    if (resNote && resNote !== inc.resolution) {
      await saveIncident({
        ...inc,
        resolution: resNote,
      });
    }
    await transitionIncidentStatus(
      inc.id,
      'Resolved',
      resNote
        ? `Resolved via ${selectedWO.readableId}: ${resNote}`
        : `Marked resolved by technician within ${selectedWO.readableId}.`
    );
  };

  const handleTransitionIndividualIssue = async (
    inc: Incident,
    nextStatus: 'Investigating' | 'Monitoring'
  ) => {
    if (!selectedWO || inc.status === nextStatus) return;
    await transitionIncidentStatus(
      inc.id,
      nextStatus,
      `Updated to ${nextStatus} during ${selectedWO.readableId}.`
    );
  };

  const handleAddActivity = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedWO || !actDesc.trim()) return;
    await addWorkOrderActivity(selectedWO.id, {
      assetId: actAssetId || selectedWO.assetId,
      incidentId: actIncidentId || undefined,
      taskId: actTaskId || undefined,
      category: actCategory,
      description: actDesc.trim(),
      timestamp: new Date().toISOString(),
      durationMinutes: Math.max(0, Number.parseInt(actMinutes, 10) || 0),
      observation: actObs.trim(),
      result: actResult.trim(),
    });
    setActDesc('');
    setActObs('');
    setActResult('');
  };

  const openCompleteModal = () => {
    setResolveOnCompleteIds([]);
    setConfirmCompleteModal(true);
  };

  const handleConfirmComplete = async () => {
    if (!selectedWO) return;
    if (selectedWO.timerRunningSince) {
      await toggleWorkOrderTimer(selectedWO.id, 'stop');
    }
    const latest = db.workOrders.find((w) => w.id === selectedWO.id) || selectedWO;
    await saveWorkOrder({
      ...latest,
      status: 'Completed',
      timerRunningSince: '',
      completedAt: new Date().toISOString(),
    });
    for (const incId of resolveOnCompleteIds) {
      const targetInc = db.incidents.find((i) => i.id === incId);
      if (targetInc && isIncidentOpen(targetInc)) {
        const resNote = (issueResolutionNotes[incId] ?? targetInc.resolution ?? '').trim();
        if (resNote && resNote !== targetInc.resolution) {
          await saveIncident({...targetInc, resolution: resNote});
        }
        await transitionIncidentStatus(
          incId,
          'Resolved',
          resNote
            ? `Resolved upon completion of ${selectedWO.readableId}: ${resNote}`
            : `Resolved upon technician completion of ${selectedWO.readableId}.`
        );
      }
    }
    setConfirmCompleteModal(false);
  };

  const openManualTimeModal = () => {
    if (!selectedWO) return;
    const currentSecs = calculateElapsedSeconds(selectedWO, Date.now());
    const {hours, minutes} = splitSecondsToHoursMinutes(currentSecs);
    setManualModalHours(String(hours));
    setManualModalMinutes(String(minutes));
    setManualStartTime(toLocalDateTimeInputValue(selectedWO.startedAt));
    setManualEndTime(toLocalDateTimeInputValue(selectedWO.endedAt));
    setManualTimeError('');
    setShowManualTimeModal(true);
  };

  const adjustManualModalMinutes = (deltaMinutes: number) => {
    const curHours = Math.max(0, Number.parseInt(manualModalHours, 10) || 0);
    const curMinutes = Math.max(0, Number.parseInt(manualModalMinutes, 10) || 0);
    const nextTotal = Math.max(0, curHours * 60 + curMinutes + deltaMinutes);
    setManualModalHours(String(Math.floor(nextTotal / 60)));
    setManualModalMinutes(String(nextTotal % 60));
    setManualTimeError('');
  };

  const handleManualStartEndChange = (nextStart: string, nextEnd: string) => {
    setManualStartTime(nextStart);
    setManualEndTime(nextEnd);
    if (nextStart && nextEnd) {
      const diffSecs = computeDurationSecondsBetween(nextStart, nextEnd);
      if (diffSecs === null) {
        setManualTimeError('Departure time must be after arrival time.');
        return;
      }
      const {hours, minutes} = splitSecondsToHoursMinutes(diffSecs);
      setManualModalHours(String(hours));
      setManualModalMinutes(String(minutes));
      setManualTimeError('');
    } else {
      setManualTimeError('');
    }
  };

  const handleSaveManualTime = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedWO) return;
    if (manualStartTime && manualEndTime) {
      const diffCheck = computeDurationSecondsBetween(manualStartTime, manualEndTime);
      if (diffCheck === null) {
        setManualTimeError('Departure time must be after arrival time.');
        return;
      }
    }
    const hrs = Math.max(0, Number.parseInt(manualModalHours, 10) || 0);
    const mins = Math.max(0, Number.parseInt(manualModalMinutes, 10) || 0);
    const nextSeconds = computeManualOnsiteSeconds(hrs, mins);
    const nextStartedAt = manualStartTime
      ? new Date(manualStartTime).toISOString()
      : selectedWO.startedAt;
    const nextEndedAt = manualEndTime
      ? new Date(manualEndTime).toISOString()
      : selectedWO.endedAt;

    await saveWorkOrder({
      ...selectedWO,
      accumulatedSeconds: nextSeconds,
      timerRunningSince: '',
      startedAt: nextStartedAt,
      endedAt: nextEndedAt,
    });
    setShowManualTimeModal(false);
  };

  const handlePdfExport = (includeInternal: boolean) => {
    if (!selectedWO) return;
    const blob = generateWorkOrderPdf(
      selectedWO,
      client,
      asset,
      db.settings,
      includeInternal,
      linkedIncidents,
      db.assets
    );
    openPdfPreview(
      blob,
      `${selectedWO.readableId}-${includeInternal ? 'internal' : 'client'}.pdf`,
      `${selectedWO.readableId} ${includeInternal ? 'Internal' : 'Client'} Report`
    );
  };

  const buildWorkOrderAiContext = (): string => {
    if (!selectedWO) return '';
    const issueLines = linkedIncidents.map((inc) => {
      const incAsset = db.assets.find((a) => a.id === inc.assetId);
      return `- ${inc.readableId} [${inc.severity}/${inc.status}]: ${inc.title} | Asset: ${incAsset ? `${incAsset.readableId} ${incAsset.name} (${incAsset.manufacturer} ${incAsset.model})` : 'Unassigned'} | Symptoms: ${inc.symptoms || 'None'} | Findings: ${inc.diagnosticFindings || 'None'}`;
    });
    const taskLines = woTasks.map((t) => {
      const tAsset = t.assetId ? db.assets.find((a) => a.id === t.assetId) : undefined;
      return `- Task [${t.status}]: ${t.title}${tAsset ? ` (${tAsset.readableId} ${tAsset.name})` : ''}${t.notes ? ` | Notes: ${t.notes}` : ''}`;
    });
    const actLines = selectedWO.activities.slice(-8).map(
      (a) => `- ${a.readableId} (${a.category}, ${a.durationMinutes}m): ${a.description}${a.result ? ` -> ${a.result}` : ''}`
    );
    const docs = db.documents
      .filter((d) => !d.archived && (!selectedWO.clientId || d.clientId === selectedWO.clientId))
      .slice(0, 6)
      .map((d) => `${d.readableId} (${d.title}): ${d.contentText.slice(0, 300)}`);

    return `ACTIVE WORK ORDER: ${selectedWO.readableId} — ${selectedWO.title} (${selectedWO.serviceType}, Status: ${selectedWO.status}, Priority: ${selectedWO.priority})
CLIENT: ${client?.businessName || 'Unassigned'}
PRIMARY ASSET: ${asset ? `${asset.readableId} ${asset.name} (${asset.manufacturer} ${asset.model}, S/N: ${asset.serialNumber || 'Unrecorded'})` : 'Multi-asset / General'}
REPORTED PROBLEM: ${selectedWO.reportedProblem || 'None'}

LINKED ISSUES (${linkedIncidents.length}):
${issueLines.join('\n') || 'None linked'}

WORK ORDER TASKS (${woTasks.length}):
${taskLines.join('\n') || 'None added'}

LOGGED ACTIVITIES (${selectedWO.activities.length}):
${actLines.join('\n') || 'None logged'}

ATTACHED TECHNICAL DOCS:
${docs.join('\n') || 'None attached'}`;
  };

  const runInlineAiTroubleshoot = async (overridePrompt?: string, focusOverride?: string) => {
    if (!selectedWO) return;
    const effectiveFocus = focusOverride ?? aiFocusTarget;
    let focusLabel = `${selectedWO.readableId} (${linkedIncidents.length} issues, ${woTasks.length} tasks)`;
    if (effectiveFocus.startsWith('inc:')) {
      const inc = linkedIncidents.find((i) => i.id === effectiveFocus.slice(4));
      if (inc) focusLabel = `${inc.readableId}: ${inc.title}`;
    } else if (effectiveFocus.startsWith('task:')) {
      const t = woTasks.find((x) => x.id === effectiveFocus.slice(5));
      if (t) focusLabel = `Task "${t.title}"`;
    }

    const finalPrompt = (
      overridePrompt ??
      (aiPrompt.trim() ||
        `Troubleshoot ${focusLabel}. Provide prioritized unconfirmed root-cause hypotheses, a numbered step-by-step diagnostic sequence, tools needed, and verification tests so each item can be resolved individually.`)
    ).trim();

    if (!isOnline) {
      setAiError('You are offline. AI troubleshooting requires internet connectivity; all local work order tracking remains available.');
      return;
    }

    setAiPanelOpen(true);
    setAiError('');
    setAiActionBanner('');
    setAiLoading(true);

    try {
      const res = await fetch('/api/ai/assist', {
        method: 'POST',
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({
          mode: 'troubleshoot',
          prompt: finalPrompt,
          contextSummary: buildWorkOrderAiContext(),
          useWebSearch: aiUseWebSearch,
          imageDataUrl: aiPhotoDataUrl || undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setAiError(data.error || 'Failed to get AI troubleshooting guidance.');
        return;
      }
      setAiReply({
        text: data.reply,
        sources: Array.isArray(data.sources) ? data.sources : [],
        model: data.model,
        timestamp: data.timestamp || new Date().toISOString(),
      });
      setAiPrompt('');
      setAiPhotoDataUrl('');
      setAiPhotoName('');
    } catch (err) {
      setAiError(err instanceof Error ? err.message : 'Network error reaching Gemini assistant.');
    } finally {
      setAiLoading(false);
    }
  };

  const handleAiPhotoSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const dataUrl = await compressImageFile(file);
    setAiPhotoDataUrl(dataUrl);
    setAiPhotoName(file.name);
  };

  const handleImportAiStepsAsTasks = async () => {
    if (!selectedWO || !aiReply) return;
    const candidates = extractChecklistCandidates(aiReply.text);
    if (candidates.length === 0) {
      setAiActionBanner('No numbered or bulleted steps found in this reply to import as tasks.');
      return;
    }
    const existingLower = new Set(woTasks.map((t) => t.title.toLowerCase()));
    const linkedFocusIncidentId = aiFocusTarget.startsWith('inc:') ? aiFocusTarget.slice(4) : undefined;
    const newTasks: WorkOrderTask[] = candidates
      .filter((c) => !existingLower.has(c.toLowerCase()))
      .map((stepTitle) => ({
        id: createUuid(),
        title: stepTitle,
        assetId: selectedWO.assetId || undefined,
        incidentId: linkedFocusIncidentId,
        status: 'Pending',
        notes: 'AI Diagnostic Suggestion (Unverified — verify onsite)',
        resolutionNote: '',
      }));

    if (newTasks.length === 0) {
      setAiActionBanner('Those suggested steps are already in your task list.');
      return;
    }
    await saveWorkOrder({
      ...selectedWO,
      tasks: [...woTasks, ...newTasks],
    });
    setAiActionBanner(`Added ${newTasks.length} unverified diagnostic task${newTasks.length === 1 ? '' : 's'} to ${selectedWO.readableId}.`);
  };

  const handleSaveAiReplyToInternalNotes = async () => {
    if (!selectedWO || !aiReply) return;
    const noteBlock = `\n\n[AI Troubleshooting Draft — Unverified (${new Date().toLocaleDateString()})]:\n${aiReply.text}`;
    await saveWorkOrder({
      ...selectedWO,
      internalNotes: `${selectedWO.internalNotes}${noteBlock}`.trim(),
    });
    setAiActionBanner(`Saved AI draft reference to internal notes on ${selectedWO.readableId}.`);
  };

  const triggerTroubleshootForIssue = (inc: Incident) => {
    const focus = `inc:${inc.id}`;
    setAiFocusTarget(focus);
    setAiPanelOpen(true);
    const incAsset = db.assets.find((a) => a.id === inc.assetId);
    const prompt = `Troubleshoot ${inc.readableId} ("${inc.title}") inside ${selectedWO?.readableId}.${
      incAsset ? ` Asset: ${incAsset.readableId} ${incAsset.name} (${incAsset.manufacturer} ${incAsset.model}).` : ''
    } Symptoms: ${inc.symptoms || 'None recorded'}. Findings: ${inc.diagnosticFindings || 'None yet'}. Give concise numbered diagnostic steps.`;
    void runInlineAiTroubleshoot(prompt, focus);
  };

  const triggerTroubleshootForTask = (task: WorkOrderTask) => {
    const focus = `task:${task.id}`;
    setAiFocusTarget(focus);
    setAiPanelOpen(true);
    const taskAsset = task.assetId ? db.assets.find((a) => a.id === task.assetId) : asset;
    const prompt = `Provide step-by-step field troubleshooting for Work Order task "${task.title}"${
      taskAsset ? ` on ${taskAsset.readableId} ${taskAsset.name} (${taskAsset.manufacturer} ${taskAsset.model})` : ''
    }.${task.notes ? ` Technician notes: ${task.notes}` : ''}`;
    void runInlineAiTroubleshoot(prompt, focus);
  };

  return (
    <>
      {selectedWO ? (
        <div className="space-y-5">
          {/* Top Action Bar */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => setSelectedWorkOrderId(null)}
              className="min-h-[38px] px-3 rounded-lg border border-app-border bg-app-surface hover:bg-app-surface-2 text-xs sm:text-sm font-semibold inline-flex items-center gap-2 transition-colors"
            >
              <ArrowLeft className="w-4 h-4" />
              <span>Back to Work Orders</span>
            </button>

            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => {
                  setAiPanelOpen(true);
                  if (!aiReply && !aiLoading) {
                    void runInlineAiTroubleshoot();
                  }
                }}
                className="min-h-[38px] px-3.5 rounded-lg bg-app-info text-white text-xs font-semibold inline-flex items-center gap-1.5 hover:opacity-90 transition-opacity"
              >
                <Bot className="w-4 h-4" />
                <span>AI Troubleshoot</span>
              </button>
              <button
                type="button"
                onClick={() =>
                  launchAiAssistant(
                    `Clean up and summarize ${selectedWO.readableId} (${selectedWO.title}) into a concise client-facing service summary without inventing facts. Linked issues: ${linkedIncidents.map((i) => `${i.readableId} (${i.status})`).join(', ') || 'None'}. Tasks: ${woTasks.map((t) => `${t.title} [${t.status}]${t.resolutionNote ? ` - ${t.resolutionNote}` : ''}`).join('; ') || 'None'}. Actions performed: ${selectedWO.actionsPerformed || 'N/A'}. Logged activities: ${selectedWO.activities.map((a) => `${a.category}: ${a.description} (${a.result || 'no result note'})`).join('; ') || 'None'}.`,
                    'clean_notes'
                  )
                }
                className="min-h-[38px] px-3.5 rounded-lg border border-app-info/40 bg-app-info/10 text-app-info text-xs font-semibold inline-flex items-center gap-1.5 hover:bg-app-info/15 transition-colors"
              >
                <Bot className="w-4 h-4" />
                <span>AI Summary</span>
              </button>
              <button
                type="button"
                onClick={() => handlePdfExport(false)}
                className="min-h-[38px] px-3.5 rounded-lg border border-app-border bg-app-surface hover:bg-app-surface-2 text-xs font-semibold inline-flex items-center gap-1.5 transition-colors"
              >
                <FileText className="w-4 h-4 text-app-accent-text" />
                <span>Client PDF</span>
              </button>
              <button
                type="button"
                onClick={() => handlePdfExport(true)}
                className="min-h-[38px] px-3.5 rounded-lg border border-app-border bg-app-surface hover:bg-app-surface-2 text-xs font-semibold inline-flex items-center gap-1.5 transition-colors"
              >
                <FileText className="w-4 h-4 text-app-info" />
                <span>Internal PDF</span>
              </button>
              <button
                type="button"
                onClick={() => openEditForm(selectedWO)}
                className="min-h-[38px] px-3.5 rounded-lg border border-app-border bg-app-surface hover:bg-app-surface-2 text-xs font-semibold inline-flex items-center gap-1.5 transition-colors"
              >
                <Edit3 className="w-4 h-4" />
                <span>Edit</span>
              </button>
              {selectedWO.status !== 'Completed' && (
                <button
                  type="button"
                  onClick={openCompleteModal}
                  className="min-h-[38px] px-4 rounded-lg bg-app-accent hover:bg-app-accent-hover text-app-accent-fg text-xs font-semibold inline-flex items-center gap-1.5 transition-colors"
                >
                  <CheckCircle2 className="w-4 h-4" />
                  <span>Complete WO</span>
                </button>
              )}
            </div>
          </div>

          {/* Summary + Labor Timer */}
          <div className={designLayout === 'tiles' ? 'ops-panel overflow-hidden' : 'border-y border-app-border overflow-hidden'}>
            <div className={designLayout === 'tiles' ? 'p-5 flex flex-col md:flex-row md:items-start justify-between gap-4' : 'py-5 flex flex-col md:flex-row md:items-start justify-between gap-4'}>
              <div>
                <p className="text-xs font-mono-tabular text-app-soft">
                  {selectedWO.readableId} · {selectedWO.serviceType} · Priority: {selectedWO.priority}
                  {linkedIncidents.length > 0 ? ` · ${linkedIncidents.length} linked issue${linkedIncidents.length === 1 ? '' : 's'}` : ''}
                  {taskSummary.total > 0 ? ` · ${taskSummary.resolved}/${taskSummary.total} tasks resolved` : ''}
                </p>
                <h1 className="text-xl font-bold mt-1 tracking-tight">{selectedWO.title}</h1>
                <div className="flex flex-wrap gap-4 mt-1.5 text-xs">
                  {asset && (
                    <button
                      type="button"
                      onClick={() => navigateToAsset(asset.id)}
                      className="font-semibold text-app-info hover:underline"
                    >
                      Primary Asset: {asset.readableId} — {asset.name}
                    </button>
                  )}
                  {linkedIncidents.map((inc) => (
                    <button
                      key={inc.id}
                      type="button"
                      onClick={() => navigateToIncident(inc.id)}
                      className="font-semibold text-app-accent-text hover:underline"
                    >
                      Issue: {inc.readableId} ({inc.status})
                    </button>
                  ))}
                </div>
                <div className="mt-3 flex items-center gap-4">
                  <StatusLabel status={selectedWO.status} />
                  <span className="text-xs text-app-soft">
                    Tech: {selectedWO.assignedTechnician || db.settings.technicianName}
                  </span>
                </div>
              </div>

              {/* Real Labor Time Tracker */}
              <div className="rounded-lg border border-app-border bg-app-bg px-4 py-3 flex flex-wrap items-center gap-4 shrink-0">
                <div>
                  <p className="font-kicker text-app-soft">
                    Time Onsite
                  </p>
                  <p className="font-display text-lg font-mono-tabular font-bold text-app-text mt-0.5">
                    {formatDuration(elapsedSeconds)}
                  </p>
                </div>
                {selectedWO.status !== 'Cancelled' && (
                  <div className="flex flex-wrap gap-1.5">
                    {selectedWO.status !== 'Completed' && (!isRunning ? (
                      <button
                        type="button"
                        onClick={() => toggleWorkOrderTimer(selectedWO.id, 'start')}
                        aria-label="Start labor timer"
                        className="min-h-[36px] min-w-[36px] px-3 rounded-lg bg-app-accent hover:bg-app-accent-hover text-app-accent-fg text-xs font-semibold inline-flex items-center gap-1"
                      >
                        <Play className="w-3.5 h-3.5" />
                        <span>{elapsedSeconds > 0 ? 'Resume' : 'Start'}</span>
                      </button>
                    ) : (
                      <>
                        <button
                          type="button"
                          onClick={() => toggleWorkOrderTimer(selectedWO.id, 'pause')}
                          aria-label="Pause labor timer"
                          className="min-h-[36px] px-3 rounded-lg border border-app-accent text-app-accent-text text-xs font-semibold inline-flex items-center gap-1"
                        >
                          <Pause className="w-3.5 h-3.5" />
                          <span>Pause</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => toggleWorkOrderTimer(selectedWO.id, 'stop')}
                          aria-label="Stop labor timer"
                          className="min-h-[36px] px-3 rounded-lg border border-rose-500 text-rose-500 text-xs font-semibold inline-flex items-center gap-1"
                        >
                          <Square className="w-3.5 h-3.5" />
                          <span>Stop</span>
                        </button>
                      </>
                    ))}
                    <button
                      type="button"
                      onClick={openManualTimeModal}
                      aria-label="Enter manual time onsite"
                      className="min-h-[36px] px-3 rounded-lg border border-app-border bg-app-surface text-xs font-semibold hover:border-app-info inline-flex items-center gap-1.5"
                    >
                      <Clock className="w-3.5 h-3.5 text-app-info" />
                      <span>Manual Time</span>
                    </button>
                  </div>
                )}
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 divide-y md:divide-y-0 border-t border-app-border text-sm">
              <div className="p-4 sm:p-5 md:border-r md:border-b border-app-border">
                <p className="font-kicker text-app-soft">Reported Problem</p>
                <p className="mt-1.5 whitespace-pre-wrap">{selectedWO.reportedProblem || '—'}</p>
              </div>
              <div className="p-4 sm:p-5 md:border-b border-app-border">
                <p className="font-kicker text-app-soft">Actions Performed</p>
                <p className="mt-1.5 whitespace-pre-wrap">{selectedWO.actionsPerformed || '—'}</p>
              </div>
              <div className="p-4 sm:p-5 md:border-r border-app-border">
                <p className="font-kicker text-app-soft">Parts Used</p>
                <p className="mt-1.5 whitespace-pre-wrap">{selectedWO.partsUsed || 'None'}</p>
              </div>
              <div className="p-4 sm:p-5">
                <p className="font-kicker text-app-soft">Verification & Final Resolution</p>
                <p className="mt-1.5 whitespace-pre-wrap">
                  {[selectedWO.testResults, selectedWO.finalResolution].filter(Boolean).join('\n') || 'Pending'}
                </p>
              </div>
              {selectedWO.clientFacingNotes && (
                <div className="p-4 sm:p-5 md:border-t md:border-r border-app-border bg-app-info/5">
                  <p className="font-kicker text-app-info">Client-Facing Notes</p>
                  <p className="mt-1.5 whitespace-pre-wrap">{selectedWO.clientFacingNotes}</p>
                </div>
              )}
              {selectedWO.internalNotes && (
                <div className="p-4 sm:p-5 md:border-t border-app-border bg-app-accent/5">
                  <p className="font-kicker text-app-accent-text">Internal Technician Notes (Omitted from Client PDF)</p>
                  <p className="mt-1.5 whitespace-pre-wrap">{selectedWO.internalNotes}</p>
                </div>
              )}
            </div>
          </div>

          {/* Dominant Inline AI Troubleshooting Copilot */}
          <section
            aria-label="AI Troubleshooting Copilot"
            className={designLayout === 'tiles' ? 'ops-panel border-app-info/40 p-5 space-y-4' : 'border-t border-app-border pt-5 space-y-4'}
          >
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-lg bg-app-info/15 border border-app-info/25 flex items-center justify-center shrink-0">
                  <Bot className="w-4 h-4 text-app-info" />
                </div>
                <div>
                  <h2 className="text-sm font-bold">AI Troubleshooting Copilot</h2>
                  <p className="text-xs text-app-soft">
                    Diagnose linked issues or individual tasks · Convert steps into tasks with technician approval
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => setAiUseWebSearch((v) => !v)}
                  className={`min-h-[40px] px-3 rounded-xl text-xs font-semibold border inline-flex items-center gap-1.5 ${
                    aiUseWebSearch
                      ? 'border-app-info text-app-info bg-app-info/10'
                      : 'border-app-border text-app-soft'
                  }`}
                >
                  <Globe className="w-3.5 h-3.5" />
                  <span>{aiUseWebSearch ? 'Web Search On' : 'Records Only'}</span>
                </button>
                <button
                  type="button"
                  onClick={() =>
                    launchAiAssistant(
                      `Troubleshoot ${selectedWO.readableId} (${selectedWO.title}). Linked issues: ${linkedIncidents.map((i) => `${i.readableId} - ${i.title} [${i.status}]`).join('; ') || 'None'}. Tasks: ${woTasks.map((t) => `${t.title} [${t.status}]`).join('; ') || 'None'}.`,
                      'troubleshoot'
                    )
                  }
                  className="min-h-[40px] px-3 rounded-xl border border-app-border text-xs font-semibold hover:border-app-info"
                >
                  Full AI Workspace
                </button>
                <button
                  type="button"
                  onClick={() => setAiPanelOpen((v) => !v)}
                  className="min-h-[40px] px-3 rounded-xl border border-app-border text-xs font-semibold"
                >
                  {aiPanelOpen ? 'Minimize' : 'Expand'}
                </button>
              </div>
            </div>

            {aiPanelOpen && (
              <div className="space-y-3">
                <div className="flex flex-wrap items-center gap-2 text-xs text-app-soft">
                  <ShieldCheck className="w-4 h-4 text-app-info shrink-0" />
                  <span>
                    Suggestions are unconfirmed until verified onsite and never close issues or overwrite records automatically.
                  </span>
                </div>

                {/* Target Selector + Quick Diagnostic Prompts */}
                <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                  <div>
                    <label className="block text-[11px] font-semibold text-app-soft mb-1">
                      Troubleshooting Focus
                    </label>
                    <select
                      aria-label="AI troubleshooting target"
                      value={aiFocusTarget}
                      onChange={(e) => setAiFocusTarget(e.target.value)}
                      className="w-full min-h-[44px] px-3 rounded-xl border border-app-border bg-app-bg text-sm"
                    >
                      <option value="ALL">All Issues & Tasks on {selectedWO.readableId}</option>
                      {linkedIncidents.map((inc) => (
                        <option key={inc.id} value={`inc:${inc.id}`}>
                          Issue: {inc.readableId} — {inc.title}
                        </option>
                      ))}
                      {woTasks.map((t) => (
                        <option key={t.id} value={`task:${t.id}`}>
                          Task: {t.title} ({t.status})
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="md:col-span-2 flex flex-wrap items-end gap-2">
                    <button
                      type="button"
                      disabled={aiLoading}
                      onClick={() => void runInlineAiTroubleshoot()}
                      className="min-h-[44px] px-4 rounded-xl bg-app-info text-white text-xs sm:text-sm font-semibold inline-flex items-center gap-1.5 disabled:opacity-50"
                    >
                      <Bot className="w-4 h-4" />
                      <span>{aiLoading ? 'Diagnosing…' : 'Diagnose Selected Focus'}</span>
                    </button>
                    <button
                      type="button"
                      disabled={aiLoading}
                      onClick={() =>
                        void runInlineAiTroubleshoot(
                          `Create a prioritized numbered field task plan to resolve all open issues and tasks in ${selectedWO.readableId} in minimal downtime order, listing tools and verification checks per step.`
                        )
                      }
                      className="min-h-[44px] px-3.5 rounded-xl border border-app-border text-xs font-semibold hover:border-app-info disabled:opacity-50"
                    >
                      Build Step-by-Step Task Plan
                    </button>
                  </div>
                </div>

                {/* Custom Symptom / Photo Prompt */}
                {aiPhotoDataUrl && (
                  <div className="flex items-center gap-2 p-2 rounded-xl border border-app-border bg-app-bg">
                    <img src={aiPhotoDataUrl} alt={aiPhotoName} className="w-10 h-10 object-cover rounded-lg" />
                    <span className="text-xs flex-1 truncate">{aiPhotoName}</span>
                    <button
                      type="button"
                      onClick={() => {
                        setAiPhotoDataUrl('');
                        setAiPhotoName('');
                      }}
                      aria-label="Remove AI diagnostic photo"
                      className="p-1 text-app-soft hover:text-rose-500"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>
                )}

                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    if (!aiPrompt.trim()) return;
                    void runInlineAiTroubleshoot(aiPrompt);
                  }}
                  className="flex gap-2 items-center"
                >
                  <label
                    title="Attach hardware or error photo for AI visual diagnosis"
                    className="min-h-[44px] min-w-[44px] px-3 rounded-xl border border-app-border bg-app-bg flex items-center justify-center cursor-pointer hover:border-app-info shrink-0"
                  >
                    <Camera className="w-4 h-4 text-app-accent-text" />
                    <input
                      type="file"
                      accept="image/*"
                      capture="environment"
                      onChange={handleAiPhotoSelect}
                      className="hidden"
                    />
                  </label>
                  <input
                    type="text"
                    value={aiPrompt}
                    onChange={(e) => setAiPrompt(e.target.value)}
                    placeholder="Ask AI about an error code, wiring symptom, or component test..."
                    aria-label="Ask AI troubleshooting question"
                    className="flex-1 min-h-[44px] px-3 rounded-xl border border-app-border bg-app-bg text-sm"
                  />
                  <button
                    type="submit"
                    disabled={aiLoading || !aiPrompt.trim()}
                    className="min-h-[44px] px-4 rounded-xl bg-app-accent hover:bg-app-accent-hover text-app-accent-fg text-sm font-semibold inline-flex items-center gap-1.5 disabled:opacity-50 shrink-0"
                  >
                    <Send className="w-4 h-4" />
                    <span>Ask</span>
                  </button>
                </form>

                {aiError && (
                  <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/30 text-xs font-semibold text-rose-500">
                    {aiError}
                  </div>
                )}

                {aiActionBanner && (
                  <div className="p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-xs font-semibold text-emerald-500 flex items-center gap-2">
                    <Check className="w-4 h-4 shrink-0" />
                    <span>{aiActionBanner}</span>
                  </div>
                )}

                {aiReply && (
                  <div className="pt-4 border-t border-app-border space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-app-info">
                        AI Troubleshooting Guidance (Unconfirmed)
                      </span>
                      <div className="flex flex-wrap gap-2">
                        <button
                          type="button"
                          onClick={handleImportAiStepsAsTasks}
                          className="min-h-[38px] px-3 rounded-lg bg-app-accent hover:bg-app-accent-hover text-app-accent-fg text-xs font-semibold"
                        >
                          Add Steps as WO Tasks
                        </button>
                        <button
                          type="button"
                          onClick={handleSaveAiReplyToInternalNotes}
                          className="min-h-[38px] px-3 rounded-lg border border-app-border text-xs font-semibold"
                        >
                          Save to Internal Notes
                        </button>
                      </div>
                    </div>

                    <div className="text-sm whitespace-pre-wrap leading-relaxed">
                      {aiReply.text}
                    </div>

                    {aiReply.sources.length > 0 && (
                      <div className="pt-2 border-t border-app-border flex flex-wrap gap-3 items-center">
                        <span className="text-[11px] font-semibold text-app-soft">
                          Web Sources:
                        </span>
                        {aiReply.sources.slice(0, 4).map((src) => (
                          <a
                            key={src.uri}
                            href={src.uri}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-1 text-xs text-app-info hover:underline"
                          >
                            <ExternalLink className="w-3 h-3 shrink-0" />
                            <span className="truncate max-w-[220px]">{src.title}</span>
                          </a>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}
          </section>

          {/* Linked Issues — Individual Tracking & Resolution */}
          <section className={designLayout === 'tiles' ? 'ops-panel overflow-hidden' : 'border-t border-app-border pt-5'}>
            <div className={designLayout === 'tiles' ? 'px-4 sm:px-5 py-3 border-b border-app-border bg-app-surface-2/35 flex flex-col sm:flex-row sm:items-center justify-between gap-3' : 'ops-rule-header flex-col sm:flex-row sm:items-center gap-3'}>
              <div>
                <h2 className="text-sm font-bold">
                  Linked Issues ({linkedIncidents.length})
                </h2>
                <p className="text-xs text-app-soft">
                  Track and resolve each issue independently within this work order
                </p>
              </div>

              {availableUnlinkedIncidents.length > 0 && (
                <div className="flex items-center gap-2">
                  <select
                    aria-label="Select issue to link to work order"
                    value={issueToLinkId}
                    onChange={(e) => setIssueToLinkId(e.target.value)}
                    className="min-h-[44px] px-3 rounded-xl border border-app-border bg-app-bg text-xs sm:text-sm max-w-[260px]"
                  >
                    <option value="">+ Link another issue…</option>
                    {availableUnlinkedIncidents.map((inc) => (
                      <option key={inc.id} value={inc.id}>
                        {inc.readableId} — {inc.title} ({inc.status})
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    disabled={!issueToLinkId}
                    onClick={handleLinkAdditionalIssue}
                    className="min-h-[44px] px-3.5 rounded-xl bg-app-accent hover:bg-app-accent-hover text-app-accent-fg text-xs font-semibold inline-flex items-center gap-1 disabled:opacity-40 shrink-0"
                  >
                    <Link2 className="w-3.5 h-3.5" />
                    <span>Link</span>
                  </button>
                </div>
              )}
            </div>

            <div className={designLayout === 'tiles' ? 'p-4 sm:p-5 space-y-4' : 'py-3 space-y-4'}>
            {linkedIncidents.length === 0 ? (
              <p className="text-sm text-app-soft">
                No issue records linked yet. Link one or more open issues above, or add standalone tasks below.
              </p>
            ) : (
              <div className="divide-y divide-app-border">
                {linkedIncidents.map((inc) => {
                  const incAsset = db.assets.find((a) => a.id === inc.assetId);
                  const open = isIncidentOpen(inc);
                  const resValue = issueResolutionNotes[inc.id] ?? inc.resolution ?? '';
                  return (
                    <div key={inc.id} className="py-4 first:pt-0 last:pb-0 space-y-3">
                      <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-2">
                        <div className="min-w-0">
                          <p className="text-xs font-mono-tabular text-app-soft">
                            {inc.readableId} · {incAsset ? `${incAsset.readableId} (${incAsset.name})` : 'Asset unassigned'}
                          </p>
                          <button
                            type="button"
                            onClick={() => navigateToIncident(inc.id)}
                            className="text-sm font-bold text-left hover:text-app-accent-text transition-colors mt-0.5"
                          >
                            {inc.title}
                          </button>
                          {inc.symptoms && (
                            <p className="text-xs text-app-soft mt-1">
                              Symptoms: {inc.symptoms}
                            </p>
                          )}
                        </div>

                        <div className="flex flex-wrap items-center gap-2 shrink-0">
                          <StatusLabel status={inc.severity} />
                          <StatusLabel status={inc.status} />
                          <button
                            type="button"
                            onClick={() => triggerTroubleshootForIssue(inc)}
                            className="min-h-[38px] px-2.5 rounded-lg border border-app-info/60 text-app-info text-xs font-semibold inline-flex items-center gap-1"
                          >
                            <Bot className="w-3.5 h-3.5" />
                            <span>Troubleshoot AI</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => handleUnlinkIssue(inc.id)}
                            aria-label={`Unlink ${inc.readableId}`}
                            className="min-h-[38px] px-2.5 rounded-lg border border-app-border text-xs text-app-soft hover:text-rose-500"
                          >
                            Unlink
                          </button>
                        </div>
                      </div>

                      <div className="flex flex-col sm:flex-row gap-2 items-stretch sm:items-center">
                        <input
                          type="text"
                          value={resValue}
                          onChange={(e) =>
                            setIssueResolutionNotes((prev) => ({
                              ...prev,
                              [inc.id]: e.target.value,
                            }))
                          }
                          placeholder={`Resolution summary for ${inc.readableId} (recorded when resolved)...`}
                          className="flex-1 min-h-[42px] px-3 rounded-xl border border-app-border bg-app-bg text-xs sm:text-sm"
                        />
                        {open ? (
                          <div className="flex flex-wrap gap-1.5 shrink-0">
                            {inc.status !== 'Investigating' && (
                              <button
                                type="button"
                                onClick={() => void handleTransitionIndividualIssue(inc, 'Investigating')}
                                className="min-h-[42px] px-3 rounded-xl border border-app-border text-xs font-semibold"
                              >
                                Investigating
                              </button>
                            )}
                            {inc.status !== 'Monitoring' && (
                              <button
                                type="button"
                                onClick={() => void handleTransitionIndividualIssue(inc, 'Monitoring')}
                                className="min-h-[42px] px-3 rounded-xl border border-app-border text-xs font-semibold"
                              >
                                Monitoring
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => void handleResolveIndividualIssue(inc)}
                              className="min-h-[42px] px-3.5 rounded-xl bg-emerald-600 text-white text-xs font-semibold inline-flex items-center gap-1"
                            >
                              <CheckCircle2 className="w-3.5 h-3.5" />
                              <span>Resolve Issue</span>
                            </button>
                          </div>
                        ) : (
                          <span className="text-xs font-semibold text-emerald-500 px-2 whitespace-nowrap">
                            {inc.status} {inc.recoveredAt ? `· ${formatDateTime(inc.recoveredAt, db.settings.timeZone, db.settings.dateFormat)}` : ''}
                          </span>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
            </div>
          </section>

          {/* Distinct Work Order Tasks — Individual Tracking & Resolution */}
          <section className={designLayout === 'tiles' ? 'ops-panel overflow-hidden' : 'border-t border-app-border pt-5'}>
            <div className={designLayout === 'tiles' ? 'px-4 sm:px-5 py-3 border-b border-app-border bg-app-surface-2/35 flex flex-wrap items-center justify-between gap-2' : 'ops-rule-header flex-wrap gap-2'}>
              <div>
                <h2 className="text-sm font-bold">
                  Work Order Tasks ({taskSummary.resolved}/{taskSummary.total} Resolved)
                </h2>
                <p className="text-xs text-app-soft">
                  Break multi-issue visits into individually tracked tasks and verify each one
                </p>
              </div>
              {taskSummary.total > 0 && (
                <p className="text-xs font-mono-tabular text-app-soft">
                  {taskSummary.pending} pending · {taskSummary.inProgress} in progress · {taskSummary.blocked} blocked
                </p>
              )}
            </div>
            <div className={designLayout === 'tiles' ? 'p-4 sm:p-5 space-y-4' : 'py-3 space-y-4'}>

            {/* Quick Add Task Form */}
            <form
              onSubmit={handleAddInlineTask}
              className="rounded-xl border border-app-border bg-app-bg p-4 space-y-3"
            >
              <p className="text-xs font-semibold text-app-soft">
                Add Individual Task
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                <input
                  type="text"
                  required
                  value={newTaskTitle}
                  onChange={(e) => setNewTaskTitle(e.target.value)}
                  placeholder="Task title (e.g. Swap USB cable on Rig 02)"
                  aria-label="New task title"
                  className="sm:col-span-3 min-h-[44px] px-3 rounded-xl border border-app-border bg-app-surface text-sm"
                />
                <select
                  aria-label="Task asset"
                  value={newTaskAssetId}
                  onChange={(e) => setNewTaskAssetId(e.target.value)}
                  className="min-h-[44px] px-3 rounded-xl border border-app-border bg-app-surface text-xs sm:text-sm"
                >
                  <option value="">{asset ? `Default: ${asset.readableId}` : 'General / No specific asset'}</option>
                  {clientAssets.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.readableId} — {a.name}
                    </option>
                  ))}
                </select>
                <select
                  aria-label="Task linked issue"
                  value={newTaskIncidentId}
                  onChange={(e) => setNewTaskIncidentId(e.target.value)}
                  className="min-h-[44px] px-3 rounded-xl border border-app-border bg-app-surface text-xs sm:text-sm"
                >
                  <option value="">Standalone task (no issue link)</option>
                  {linkedIncidents.map((inc) => (
                    <option key={inc.id} value={inc.id}>
                      {inc.readableId} — {inc.title}
                    </option>
                  ))}
                </select>
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={newTaskNotes}
                    onChange={(e) => setNewTaskNotes(e.target.value)}
                    placeholder="Notes (optional)"
                    className="flex-1 min-h-[44px] px-3 rounded-xl border border-app-border bg-app-surface text-xs sm:text-sm"
                  />
                  <button
                    type="submit"
                    className="min-h-[44px] px-4 rounded-xl bg-app-accent hover:bg-app-accent-hover text-app-accent-fg text-xs sm:text-sm font-semibold shrink-0"
                  >
                    Add Task
                  </button>
                </div>
              </div>
            </form>

            {woTasks.length === 0 ? (
              <p className="text-sm text-app-soft">
                No tasks added yet. Add tasks manually above or generate them from AI Troubleshooting.
              </p>
            ) : (
              <div className="divide-y divide-app-border">
                {woTasks.map((task) => {
                  const taskAsset = task.assetId ? db.assets.find((a) => a.id === task.assetId) : undefined;
                  const taskInc = task.incidentId ? db.incidents.find((i) => i.id === task.incidentId) : undefined;
                  const resVal = taskDraftResolutions[task.id] ?? task.resolutionNote ?? '';
                  const isResolved = task.status === 'Resolved';
                  return (
                    <div key={task.id} className="py-3.5 space-y-2.5">
                      <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-2">
                        <div className="flex items-start gap-2.5 min-w-0">
                          <button
                            type="button"
                            onClick={() =>
                              void handleUpdateTaskStatus(task.id, isResolved ? 'Pending' : 'Resolved')
                            }
                            aria-label={isResolved ? `Reopen task ${task.title}` : `Resolve task ${task.title}`}
                            className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-lg hover:bg-black/5 dark:hover:bg-white/5 shrink-0"
                          >
                            {isResolved ? (
                              <CheckSquare className="w-5 h-5 text-emerald-500" />
                            ) : (
                              <Square className="w-5 h-5 text-app-soft" />
                            )}
                          </button>
                          <div className="min-w-0">
                            <p className={`text-sm font-semibold ${isResolved ? 'line-through text-app-soft' : ''}`}>
                              {task.title}
                            </p>
                            <p className="text-xs text-app-soft font-mono-tabular mt-0.5">
                              {taskAsset ? `${taskAsset.readableId} (${taskAsset.name})` : 'General'}
                              {taskInc ? ` · ${taskInc.readableId}` : ''}
                              {task.completedAt
                                ? ` · Resolved ${formatDateTime(task.completedAt, db.settings.timeZone, db.settings.dateFormat)}`
                                : ''}
                            </p>
                            {task.notes && (
                              <p className="text-xs text-app-soft mt-1">{task.notes}</p>
                            )}
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                          <select
                            aria-label={`Status for ${task.title}`}
                            value={task.status}
                            onChange={(e) =>
                              void handleUpdateTaskStatus(task.id, e.target.value as WorkOrderTaskStatus)
                            }
                            className="min-h-[38px] px-2.5 rounded-lg border border-app-border bg-app-bg text-xs font-semibold"
                          >
                            {WORK_ORDER_TASK_STATUSES.map((st) => (
                              <option key={st} value={st}>
                                {st}
                              </option>
                            ))}
                          </select>
                          <button
                            type="button"
                            onClick={() => triggerTroubleshootForTask(task)}
                            className="min-h-[38px] px-2.5 rounded-lg border border-app-info/60 text-app-info text-xs font-semibold inline-flex items-center gap-1"
                          >
                            <Bot className="w-3.5 h-3.5" />
                            <span>AI Help</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleDeleteTask(task.id)}
                            aria-label={`Delete task ${task.title}`}
                            className="min-h-[38px] min-w-[38px] flex items-center justify-center rounded-lg border border-app-border text-app-soft hover:text-rose-500"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>

                      <div className="flex gap-2 pl-9">
                        <input
                          type="text"
                          value={resVal}
                          onChange={(e) =>
                            setTaskDraftResolutions((prev) => ({
                              ...prev,
                              [task.id]: e.target.value,
                            }))
                          }
                          onBlur={() => void handleSaveTaskResolutionNote(task.id)}
                          placeholder="Verification / resolution note for this task..."
                          className="flex-1 min-h-[38px] px-3 rounded-lg border border-app-border bg-app-bg text-xs"
                        />
                        {!isResolved && (
                          <button
                            type="button"
                            onClick={() => void handleUpdateTaskStatus(task.id, 'Resolved')}
                            className="min-h-[38px] px-3 rounded-lg bg-emerald-600 text-white text-xs font-semibold shrink-0"
                          >
                            Resolve
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
            </div>
          </section>

          {/* Chronological Work Activity Log */}
          <section className={designLayout === 'tiles' ? 'ops-panel overflow-hidden' : 'border-t border-app-border pt-5'}>
            <div className={designLayout === 'tiles' ? 'px-4 sm:px-5 py-3 border-b border-app-border bg-app-surface-2/35 flex items-center justify-between' : 'ops-rule-header'}>
              <h2 className="text-sm font-bold">
                Chronological Work Activities ({selectedWO.activities.length})
              </h2>
            </div>
            <div className={designLayout === 'tiles' ? 'p-4 sm:p-5 space-y-4' : 'py-3 space-y-4'}>

            <form onSubmit={handleAddActivity} className="rounded-lg border border-app-border bg-app-bg p-4 space-y-3">
              <p className="text-xs font-semibold text-app-soft">
                Log New Service Activity
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <select
                  aria-label="Activity category"
                  value={actCategory}
                  onChange={(e) => setActCategory(e.target.value as ActivityCategory)}
                  className="min-h-[44px] px-3 rounded-xl border border-app-border bg-app-surface text-sm"
                >
                  {ACTIVITY_CATEGORIES.map((cat) => (
                    <option key={cat} value={cat}>
                      {cat}
                    </option>
                  ))}
                </select>
                <input
                  type="number"
                  min={0}
                  value={actMinutes}
                  onChange={(e) => setActMinutes(e.target.value)}
                  placeholder="Minutes"
                  aria-label="Activity duration in minutes"
                  className="min-h-[44px] px-3 rounded-xl border border-app-border bg-app-surface text-sm tabular-nums"
                />
                <input
                  type="text"
                  value={actResult}
                  onChange={(e) => setActResult(e.target.value)}
                  placeholder="Result (e.g. Verified stable)"
                  className="min-h-[44px] px-3 rounded-xl border border-app-border bg-app-surface text-sm"
                />
              </div>

              {(linkedIncidents.length > 0 || woTasks.length > 0 || clientAssets.length > 1) && (
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <select
                    aria-label="Activity asset"
                    value={actAssetId}
                    onChange={(e) => setActAssetId(e.target.value)}
                    className="min-h-[44px] px-3 rounded-xl border border-app-border bg-app-surface text-xs sm:text-sm"
                  >
                    <option value="">{asset ? `Asset: ${asset.readableId}` : 'General / Multi-Asset'}</option>
                    {clientAssets.map((a) => (
                      <option key={a.id} value={a.id}>
                        {a.readableId} — {a.name}
                      </option>
                    ))}
                  </select>
                  <select
                    aria-label="Activity related issue"
                    value={actIncidentId}
                    onChange={(e) => setActIncidentId(e.target.value)}
                    className="min-h-[44px] px-3 rounded-xl border border-app-border bg-app-surface text-xs sm:text-sm"
                  >
                    <option value="">Any / General Issue</option>
                    {linkedIncidents.map((inc) => (
                      <option key={inc.id} value={inc.id}>
                        {inc.readableId} — {inc.title}
                      </option>
                    ))}
                  </select>
                  <select
                    aria-label="Activity related task"
                    value={actTaskId}
                    onChange={(e) => setActTaskId(e.target.value)}
                    className="min-h-[44px] px-3 rounded-xl border border-app-border bg-app-surface text-xs sm:text-sm"
                  >
                    <option value="">Any / General Task</option>
                    {woTasks.map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.title}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <input
                type="text"
                required
                value={actDesc}
                onChange={(e) => setActDesc(e.target.value)}
                placeholder="What was tested, adjusted, or replaced?"
                className="w-full min-h-[44px] px-3 rounded-xl border border-app-border bg-app-surface text-sm"
              />
              <div className="flex flex-col sm:flex-row gap-3">
                <input
                  type="text"
                  value={actObs}
                  onChange={(e) => setActObs(e.target.value)}
                  placeholder="Technician observation (optional)"
                  className="flex-1 min-h-[44px] px-3 rounded-xl border border-app-border bg-app-surface text-sm"
                />
                <button
                  type="submit"
                  className="min-h-[44px] px-5 rounded-xl bg-app-accent hover:bg-app-accent-hover text-app-accent-fg text-sm font-semibold shrink-0"
                >
                  Add Activity
                </button>
              </div>
            </form>

            {selectedWO.activities.length === 0 ? (
              <p className="text-sm text-app-soft">
                No activities logged yet. Record each step incrementally during your visit.
              </p>
            ) : (
              <div className="divide-y divide-app-border">
                {selectedWO.activities.map((act) => {
                  const actInc = act.incidentId ? db.incidents.find((i) => i.id === act.incidentId) : undefined;
                  const actTask = act.taskId ? woTasks.find((t) => t.id === act.taskId) : undefined;
                  const actAsset = act.assetId ? db.assets.find((a) => a.id === act.assetId) : undefined;
                  return (
                    <div key={act.id} className="py-3 space-y-1">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-mono-tabular font-semibold text-app-accent-text">
                          {act.readableId} · {act.category} · {act.durationMinutes} min
                          {actInc ? ` · ${actInc.readableId}` : ''}
                          {actAsset ? ` · ${actAsset.readableId}` : ''}
                        </span>
                        <span className="text-xs text-app-soft font-mono-tabular">
                          {formatDateTime(act.timestamp, db.settings.timeZone, db.settings.dateFormat)}
                        </span>
                      </div>
                      <p className="text-sm font-medium">{act.description}</p>
                      {(actTask || act.observation || act.result) && (
                        <p className="text-xs text-app-soft">
                          {actTask ? `Task: ${actTask.title}` : ''}
                          {actTask && (act.observation || act.result) ? ' · ' : ''}
                          {act.observation ? `Observation: ${act.observation}` : ''}
                          {act.observation && act.result ? ' · ' : ''}
                          {act.result ? `Result: ${act.result}` : ''}
                        </p>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
            </div>
          </section>

          {/* Completion Confirmation Dialog with Opt-In Issue Resolution */}
          {confirmCompleteModal && (
            <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-md p-4">
              <div className="w-full max-w-md ops-panel-elevated p-5 space-y-4">
                <h3 className="text-base font-bold">Complete Work Order?</h3>
                <p className="text-sm text-app-muted">
                  Confirm that verification tests and documentation are complete for {selectedWO.readableId}. Any running timer will stop now.
                </p>

                {taskSummary.total > 0 && taskSummary.resolved < taskSummary.total && (
                  <div className="p-3 rounded-lg border border-app-accent/40 bg-app-accent/10 text-xs">
                    {taskSummary.total - taskSummary.resolved} of {taskSummary.total} tasks are not yet marked Resolved. You can still complete the work order or cancel to finish them first.
                  </div>
                )}

                {linkedIncidents.some(isIncidentOpen) && (
                  <div className="space-y-2">
                    <p className="text-xs font-semibold text-app-soft">
                      Optional: Mark verified linked issues as Resolved now (unchecked by default)
                    </p>
                    <div className="max-h-40 overflow-y-auto divide-y divide-app-border rounded-lg border border-app-border px-3">
                      {linkedIncidents.filter(isIncidentOpen).map((inc) => {
                        const checked = resolveOnCompleteIds.includes(inc.id);
                        return (
                          <label
                            key={inc.id}
                            className="py-2.5 flex items-start gap-2.5 text-xs cursor-pointer"
                          >
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={() =>
                                setResolveOnCompleteIds((prev) =>
                                  checked ? prev.filter((id) => id !== inc.id) : [...prev, inc.id]
                                )
                              }
                              className="mt-0.5 accent-app-accent"
                            />
                            <span>
                              <span className="font-mono-tabular font-semibold">{inc.readableId}</span> — {inc.title}
                            </span>
                          </label>
                        );
                      })}
                    </div>
                  </div>
                )}

                <div className="flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setConfirmCompleteModal(false)}
                    className="min-h-[40px] px-4 rounded-lg border border-app-border text-sm"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    onClick={handleConfirmComplete}
                    className="min-h-[40px] px-4 rounded-lg bg-app-accent hover:bg-app-accent-hover text-app-accent-fg text-sm font-semibold"
                  >
                    Confirm Complete
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* Manual Time Onsite Modal */}
          {showManualTimeModal && (
            <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-md p-4">
              <div className="w-full max-w-md ops-panel-elevated p-5 space-y-4">
                <div className="flex items-center justify-between">
                  <div>
                    <h3 className="text-base font-bold">Manual Time Onsite</h3>
                    <p className="text-xs text-app-soft">
                      Log or adjust onsite labor for {selectedWO.readableId}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setShowManualTimeModal(false)}
                    aria-label="Close manual time modal"
                    className="min-h-[38px] min-w-[38px] flex items-center justify-center rounded-lg text-app-soft hover:text-app-text hover:bg-app-surface-2"
                  >
                    <X className="w-5 h-5" />
                  </button>
                </div>

                <form onSubmit={handleSaveManualTime} className="space-y-4">
                  {manualTimeError && (
                    <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/30 text-xs font-semibold text-rose-500">
                      {manualTimeError}
                    </div>
                  )}

                  <div className="rounded-xl border border-app-border bg-app-bg p-3.5 space-y-3">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-semibold">Total Duration Onsite</span>
                      <span className="text-xs font-mono-tabular font-bold text-app-accent-text">
                        {formatDuration(
                          computeManualOnsiteSeconds(
                            Number.parseInt(manualModalHours, 10) || 0,
                            Number.parseInt(manualModalMinutes, 10) || 0
                          )
                        )}
                      </span>
                    </div>

                    <div className="grid grid-cols-2 gap-3">
                      <div>
                        <label className="block text-[11px] font-semibold text-app-soft mb-1">
                          Hours
                        </label>
                        <input
                          type="number"
                          min={0}
                          max={999}
                          aria-label="Manual hours onsite"
                          value={manualModalHours}
                          onChange={(e) => setManualModalHours(e.target.value)}
                          className="w-full min-h-[44px] px-3 rounded-xl border border-app-border bg-app-surface text-sm font-mono-tabular"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-semibold text-app-soft mb-1">
                          Minutes
                        </label>
                        <input
                          type="number"
                          min={0}
                          max={5999}
                          aria-label="Manual minutes onsite"
                          value={manualModalMinutes}
                          onChange={(e) => setManualModalMinutes(e.target.value)}
                          className="w-full min-h-[44px] px-3 rounded-xl border border-app-border bg-app-surface text-sm font-mono-tabular"
                        />
                      </div>
                    </div>

                    <div className="flex flex-wrap gap-1.5">
                      <button
                        type="button"
                        onClick={() => adjustManualModalMinutes(15)}
                        className="min-h-[34px] px-2.5 rounded-lg border border-app-border bg-app-surface text-xs font-semibold hover:border-app-accent"
                      >
                        +15m
                      </button>
                      <button
                        type="button"
                        onClick={() => adjustManualModalMinutes(30)}
                        className="min-h-[34px] px-2.5 rounded-lg border border-app-border bg-app-surface text-xs font-semibold hover:border-app-accent"
                      >
                        +30m
                      </button>
                      <button
                        type="button"
                        onClick={() => adjustManualModalMinutes(60)}
                        className="min-h-[34px] px-2.5 rounded-lg border border-app-border bg-app-surface text-xs font-semibold hover:border-app-accent"
                      >
                        +1h
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setManualModalHours('0');
                          setManualModalMinutes('0');
                          setManualStartTime('');
                          setManualEndTime('');
                          setManualTimeError('');
                        }}
                        className="min-h-[34px] px-2.5 rounded-lg border border-app-border bg-app-surface text-xs text-app-soft hover:text-rose-500 ml-auto"
                      >
                        Reset
                      </button>
                    </div>
                  </div>

                  <div className="space-y-2">
                    <p className="text-xs font-semibold text-app-soft">
                      Or calculate from Arrival & Departure Times (optional)
                    </p>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      <div>
                        <label className="block text-[11px] text-app-soft mb-1">
                          Arrived Onsite
                        </label>
                        <input
                          type="datetime-local"
                          aria-label="Arrived onsite time"
                          value={manualStartTime}
                          onChange={(e) => handleManualStartEndChange(e.target.value, manualEndTime)}
                          className="w-full min-h-[42px] px-2.5 rounded-xl border border-app-border bg-app-bg text-xs"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] text-app-soft mb-1">
                          Departed Onsite
                        </label>
                        <input
                          type="datetime-local"
                          aria-label="Departed onsite time"
                          value={manualEndTime}
                          onChange={(e) => handleManualStartEndChange(manualStartTime, e.target.value)}
                          className="w-full min-h-[42px] px-2.5 rounded-xl border border-app-border bg-app-bg text-xs"
                        />
                      </div>
                    </div>
                  </div>

                  <div className="flex justify-end gap-2 pt-2 border-t border-app-border">
                    <button
                      type="button"
                      onClick={() => setShowManualTimeModal(false)}
                      className="min-h-[44px] px-4 rounded-xl border border-app-border text-sm"
                    >
                      Cancel
                    </button>
                    <button
                      type="submit"
                      className="min-h-[44px] px-5 rounded-xl bg-app-accent hover:bg-app-accent-hover text-app-accent-fg text-sm font-semibold"
                    >
                      Save Time Onsite
                    </button>
                  </div>
                </form>
              </div>
            </div>
          )}
        </div>
      ) : (
        <div className="space-y-4 sm:space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-2.5 sm:gap-3">
            <div>
              <p className="font-kicker text-app-accent-text mb-1">Field Dispatch</p>
              <h1 className="text-xl sm:text-2xl font-bold tracking-tight">Work Orders</h1>
              <p className="text-xs text-app-soft tabular-nums mt-0.5">
                {filteredWOs.length} work orders · Checklists, AI troubleshooting & PDFs
              </p>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() =>
                  launchAiAssistant(
                    'Review my active work orders and open issues, and suggest a prioritized troubleshooting plan.',
                    'troubleshoot'
                  )
                }
                className="min-h-[38px] sm:min-h-[40px] px-3 sm:px-3.5 rounded-lg border border-app-info/40 bg-app-info/10 text-app-info text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 hover:bg-app-info/15 transition-colors"
              >
                <Bot className="w-4 h-4" />
                <span>AI Troubleshoot</span>
              </button>
              <button
                type="button"
                onClick={() => openBlankForm()}
                className="flex-1 sm:flex-initial min-h-[38px] sm:min-h-[40px] px-3.5 sm:px-4 rounded-lg bg-app-accent hover:bg-app-accent-hover text-app-accent-fg text-xs sm:text-sm font-semibold inline-flex items-center justify-center gap-1.5 whitespace-nowrap transition-colors"
              >
                <Plus className="w-4 h-4" />
                <span>Create Work Order</span>
              </button>
            </div>
          </div>

          <div className="flex items-center gap-2 sm:gap-3">
            <div className="relative flex-1 min-w-0">
              <Search className="w-4 h-4 text-app-soft absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search WO-0001, title, tasks..."
                aria-label="Search work orders"
                className="w-full min-h-[40px] pl-9 pr-3 rounded-lg border border-app-border bg-app-surface text-sm"
              />
            </div>
            <select
              aria-label="Filter work orders by status"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="min-h-[40px] max-w-[144px] sm:max-w-[220px] px-2.5 sm:px-3 rounded-lg border border-app-border bg-app-surface text-xs sm:text-sm shrink-0"
            >
              <option value="ALL">All Statuses</option>
              {WORK_ORDER_STATUSES.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
          </div>

          {filteredWOs.length === 0 ? (
            <div className={designLayout === 'tiles' ? 'ops-panel p-10 text-center' : 'border-y border-app-border py-12 px-4 text-center'}>
              <p className="text-sm text-app-soft">
                No work orders found. Create a work order from scratch or link multiple open issues into one visit.
              </p>
            </div>
          ) : designLayout === 'workbench' ? (
            <div className="grid grid-cols-1 lg:grid-cols-[360px_1fr] lg:items-start border-t border-app-border">
              <div className="lg:border-r border-app-border lg:pr-2 divide-y divide-app-border/75 lg:max-h-[calc(100vh-220px)] lg:overflow-y-auto">
                {filteredWOs.map((wo) => {
                  const woAsset = db.assets.find((a) => a.id === wo.assetId);
                  const secs = calculateElapsedSeconds(wo, nowTick);
                  const issueCount = getWorkOrderIncidentIds(wo).length;
                  return (
                    <button
                      key={wo.id}
                      type="button"
                      onClick={() => setSelectedWorkOrderId(wo.id)}
                      className="group w-full min-h-[62px] py-3 px-2 flex items-center justify-between gap-2.5 text-left hover:bg-app-surface/50 transition-colors"
                    >
                      <div className="min-w-0">
                        <p className="text-sm font-semibold truncate group-hover:text-app-accent-text transition-colors">{wo.title}</p>
                        <p className="text-xs text-app-soft mt-0.5 font-mono-tabular truncate">
                          {wo.readableId} · {woAsset ? woAsset.name : 'General'}
                          {issueCount > 0 ? ` · ${issueCount} iss` : ''} · {formatDuration(secs)}
                        </p>
                      </div>
                      <StatusLabel status={wo.status} />
                    </button>
                  );
                })}
              </div>
              {(() => {
                const previewWo = filteredWOs[0];
                if (!previewWo) return null;
                const previewAsset = db.assets.find((a) => a.id === previewWo.assetId);
                const previewSecs = calculateElapsedSeconds(previewWo, nowTick);
                const previewIssues = getWorkOrderIncidentIds(previewWo);
                const previewTasks = summarizeWorkOrderTasks(previewWo);
                return (
                  <div className="hidden lg:block pl-7 py-5 space-y-4 min-w-0">
                    <div className="flex items-start justify-between gap-4 pb-4 border-b border-app-border">
                      <div className="min-w-0">
                        <p className="font-kicker text-app-accent-text">
                          Top Queue Preview · {previewWo.readableId} · {previewWo.serviceType}
                        </p>
                        <h2 className="font-display text-lg font-bold mt-1 text-app-text">{previewWo.title}</h2>
                        <p className="text-xs text-app-soft mt-1 font-mono-tabular">
                          {previewAsset ? `${previewAsset.readableId} — ${previewAsset.name}` : 'General'} · {formatDuration(previewSecs)} onsite ·{' '}
                          {previewIssues.length} issue{previewIssues.length === 1 ? '' : 's'} · {previewTasks.resolved}/{previewTasks.total} tasks
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => setSelectedWorkOrderId(previewWo.id)}
                        className="min-h-[36px] px-3.5 rounded-lg bg-app-accent text-app-accent-fg text-xs font-semibold shrink-0"
                      >
                        Open Full Inspector
                      </button>
                    </div>
                    <div className="grid grid-cols-2 gap-6 text-sm">
                      <div>
                        <p className="font-kicker text-app-soft">Reported Problem</p>
                        <p className="mt-1 text-app-text whitespace-pre-wrap">{previewWo.reportedProblem || '—'}</p>
                      </div>
                      <div>
                        <p className="font-kicker text-app-soft">Actions Performed</p>
                        <p className="mt-1 text-app-text whitespace-pre-wrap">{previewWo.actionsPerformed || 'Pending'}</p>
                      </div>
                    </div>
                  </div>
                );
              })()}
            </div>
          ) : (
            <div className={designLayout === 'tiles' ? 'ops-panel overflow-hidden divide-y divide-app-border' : 'border-y border-app-border divide-y divide-app-border/75'}>
              {filteredWOs.map((wo) => {
                const woAsset = db.assets.find((a) => a.id === wo.assetId);
                const secs = calculateElapsedSeconds(wo, nowTick);
                const issueCount = getWorkOrderIncidentIds(wo).length;
                const tSum = summarizeWorkOrderTasks(wo);
                return (
                  <button
                    key={wo.id}
                    type="button"
                    onClick={() => setSelectedWorkOrderId(wo.id)}
                    className={
                      designLayout === 'tiles'
                        ? 'group w-full min-h-[64px] px-4 sm:px-5 py-3 flex items-center justify-between gap-3 text-left hover:bg-app-surface-2/40 transition-colors'
                        : 'group ops-canvas-row w-full min-h-[60px] px-1 py-3 flex items-center justify-between gap-3 text-left'
                    }
                  >
                    <div className="min-w-0">
                      <p className="text-sm font-semibold truncate group-hover:text-app-accent-text transition-colors">{wo.title}</p>
                      <p className="text-xs text-app-soft mt-1 font-mono-tabular truncate">
                        {wo.readableId} · {wo.serviceType} · {woAsset ? woAsset.name : 'General'}
                        {issueCount > 0 ? ` · ${issueCount} issue${issueCount === 1 ? '' : 's'}` : ''}
                        {tSum.total > 0 ? ` · ${tSum.resolved}/${tSum.total} tasks` : ''} ·{' '}
                        {formatDuration(secs)}
                      </p>
                    </div>
                    <div className="flex items-center gap-2.5 shrink-0">
                      <StatusLabel status={wo.status} />
                      <ChevronRight className="w-4 h-4 text-app-soft group-hover:text-app-text transition-colors hidden sm:block" />
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* Create / Edit Modal */}
      {showForm && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/70 backdrop-blur-md sm:p-4">
          <div className="w-full sm:max-w-2xl max-h-[92vh] rounded-t-2xl sm:rounded-xl bg-app-surface border border-app-border flex flex-col overflow-hidden shadow-2xl">
            <div className="px-5 py-3.5 border-b border-app-border bg-app-surface-2/40 flex items-center justify-between">
              <h2 className="text-base font-bold">
                {editingWO ? `Edit ${editingWO.readableId}` : 'Create Work Order'}
              </h2>
              <button
                type="button"
                onClick={() => setShowForm(false)}
                aria-label="Close work order form"
                className="min-h-[38px] min-w-[38px] flex items-center justify-center rounded-lg text-app-soft hover:text-app-text hover:bg-app-surface-2"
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
                <label className="block text-xs font-semibold mb-1">Work Order Title *</label>
                <input
                  type="text"
                  required
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="e.g. NXGN Sim Floor Multi-Issue Troubleshooting Visit"
                  className="w-full min-h-[44px] px-3 rounded-xl border border-app-border bg-app-bg text-sm"
                />
              </div>

              {/* Multi-Issue Selection */}
              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="block text-xs font-semibold">
                    Related Issues ({selectedIncidentIds.length} selected)
                  </label>
                  {selectedIncidentIds.length > 0 && (
                    <button
                      type="button"
                      onClick={() => setSelectedIncidentIds([])}
                      className="text-xs text-app-soft hover:text-rose-500"
                    >
                      Clear selection
                    </button>
                  )}
                </div>
                {clientIncidents.length === 0 ? (
                  <p className="text-xs text-app-soft p-3 rounded-xl border border-app-border bg-app-bg">
                    No issues logged for this client yet (independent work order).
                  </p>
                ) : (
                  <div className="max-h-40 overflow-y-auto rounded-xl border border-app-border bg-app-bg divide-y divide-app-border px-3">
                    {clientIncidents.map((inc) => {
                      const checked = selectedIncidentIds.includes(inc.id);
                      return (
                        <label
                          key={inc.id}
                          className="py-2.5 flex items-start gap-2.5 text-xs cursor-pointer"
                        >
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() => toggleFormIncident(inc.id)}
                            className="mt-0.5 accent-app-accent"
                          />
                          <span className="flex-1 min-w-0">
                            <span className="font-mono-tabular font-semibold">{inc.readableId}</span> — {inc.title}{' '}
                            <span className="text-app-soft">({inc.severity} · {inc.status})</span>
                          </span>
                        </label>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Distinct Tasks Builder inside Form */}
              <div>
                <label className="block text-xs font-semibold mb-1">
                  Tasks Checklist ({formTasks.length})
                </label>
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={formNewTaskTitle}
                    onChange={(e) => setFormNewTaskTitle(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        handleAddFormTask();
                      }
                    }}
                    placeholder="Add distinct task item..."
                    className="flex-1 min-h-[44px] px-3 rounded-xl border border-app-border bg-app-bg text-sm"
                  />
                  <button
                    type="button"
                    onClick={handleAddFormTask}
                    className="min-h-[44px] px-4 rounded-xl border border-app-border text-xs font-semibold shrink-0"
                  >
                    Add Task
                  </button>
                </div>
                {formTasks.length > 0 && (
                  <div className="mt-2 divide-y divide-app-border rounded-xl border border-app-border bg-app-bg px-3">
                    {formTasks.map((t) => (
                      <div key={t.id} className="py-2 flex items-center justify-between gap-2 text-xs">
                        <span className="truncate">
                          [{t.status}] {t.title}
                        </span>
                        <button
                          type="button"
                          onClick={() => setFormTasks((prev) => prev.filter((x) => x.id !== t.id))}
                          aria-label={`Remove ${t.title}`}
                          className="text-app-soft hover:text-rose-500 p-1"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold mb-1">Primary Affected Asset</label>
                  <select
                    value={assetId}
                    onChange={(e) => setAssetId(e.target.value)}
                    className="w-full min-h-[44px] px-3 rounded-xl border border-app-border bg-app-bg text-sm"
                  >
                    <option value="">General / Facility-Wide / Multi-Asset</option>
                    {clientAssets.map((a) => (
                      <option key={a.id} value={a.id}>
                        {a.readableId} — {a.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold mb-1">Service Type</label>
                  <select
                    value={serviceType}
                    onChange={(e) => setServiceType(e.target.value as ServiceType)}
                    className="w-full min-h-[44px] px-3 rounded-xl border border-app-border bg-app-bg text-sm"
                  >
                    {SERVICE_TYPES.map((t) => (
                      <option key={t} value={t}>
                        {t}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold mb-1">Priority</label>
                  <select
                    value={priority}
                    onChange={(e) => setPriority(e.target.value as WorkOrderPriority)}
                    className="w-full min-h-[44px] px-3 rounded-xl border border-app-border bg-app-bg text-sm"
                  >
                    <option value="Critical">Critical</option>
                    <option value="High">High</option>
                    <option value="Medium">Medium</option>
                    <option value="Low">Low</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold mb-1">Status</label>
                  <select
                    value={status}
                    onChange={(e) => setStatus(e.target.value as WorkOrderStatus)}
                    className="w-full min-h-[44px] px-3 rounded-xl border border-app-border bg-app-bg text-sm"
                  >
                    {WORK_ORDER_STATUSES.map((s) => (
                      <option key={s} value={s}>
                        {s}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold mb-1">Time Onsite — Hours</label>
                  <input
                    type="number"
                    min={0}
                    max={999}
                    aria-label="Form hours onsite"
                    value={formHours}
                    onChange={(e) => setFormHours(e.target.value)}
                    className="w-full min-h-[44px] px-3 rounded-xl border border-app-border bg-app-bg text-sm font-mono-tabular"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold mb-1">Time Onsite — Minutes</label>
                  <input
                    type="number"
                    min={0}
                    max={5999}
                    aria-label="Form minutes onsite"
                    value={formMinutes}
                    onChange={(e) => setFormMinutes(e.target.value)}
                    className="w-full min-h-[44px] px-3 rounded-xl border border-app-border bg-app-bg text-sm font-mono-tabular"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold mb-1">Reported Problem / Scope</label>
                <textarea
                  rows={2}
                  value={reportedProblem}
                  onChange={(e) => setReportedProblem(e.target.value)}
                  className="w-full p-3 rounded-xl border border-app-border bg-app-bg text-sm"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold mb-1">Actions Performed</label>
                  <textarea
                    rows={2}
                    value={actionsPerformed}
                    onChange={(e) => setActionsPerformed(e.target.value)}
                    className="w-full p-3 rounded-xl border border-app-border bg-app-bg text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold mb-1">Parts Used</label>
                  <textarea
                    rows={2}
                    value={partsUsed}
                    onChange={(e) => setPartsUsed(e.target.value)}
                    placeholder="Cables, springs, connectors..."
                    className="w-full p-3 rounded-xl border border-app-border bg-app-bg text-sm"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold mb-1">Verification / Test Results</label>
                  <textarea
                    rows={2}
                    value={testResults}
                    onChange={(e) => setTestResults(e.target.value)}
                    className="w-full p-3 rounded-xl border border-app-border bg-app-bg text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold mb-1">Final Resolution & Recommendations</label>
                  <textarea
                    rows={2}
                    value={finalResolution}
                    onChange={(e) => setFinalResolution(e.target.value)}
                    className="w-full p-3 rounded-xl border border-app-border bg-app-bg text-sm"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold mb-1">Client-Facing Notes</label>
                  <textarea
                    rows={2}
                    value={clientFacingNotes}
                    onChange={(e) => setClientFacingNotes(e.target.value)}
                    placeholder="Included on Client PDF"
                    className="w-full p-3 rounded-xl border border-app-border bg-app-bg text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold mb-1">Internal Technician Notes</label>
                  <textarea
                    rows={2}
                    value={internalNotes}
                    onChange={(e) => setInternalNotes(e.target.value)}
                    placeholder="Excluded from Client PDF"
                    className="w-full p-3 rounded-xl border border-app-border bg-app-bg text-sm"
                  />
                </div>
              </div>

              <div className="pt-3 border-t border-app-border flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowForm(false)}
                  className="min-h-[44px] px-4 rounded-xl border border-app-border text-sm"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="min-h-[44px] px-5 rounded-xl bg-app-accent hover:bg-app-accent-hover text-app-accent-fg text-sm font-semibold"
                >
                  Save Work Order
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </>
  );
};
