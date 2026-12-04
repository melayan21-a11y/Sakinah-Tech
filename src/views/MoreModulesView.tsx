import React, {useState} from 'react';
import {
  ArrowLeft,
  BarChart3,
  BookOpen,
  Bot,
  Building2,
  CalendarClock,
  Check,
  ChevronRight,
  Columns2,
  Copy,
  DatabaseBackup,
  Download,
  ExternalLink,
  Eye,
  FileText,
  Loader2,
  Mail,
  Moon,
  Palette,
  Plus,
  QrCode,
  Settings,
  Sun,
  Trash2,
  Upload,
  UserPlus,
  UserX,
} from 'lucide-react';
import {CloudSyncCard} from '../components/CloudSyncCard';
import {PWAInstallButton} from '../components/PWAInstallButton';
import {SakinahWordmark} from '../components/SakinahLogo';
import {GroupedAssetOptions, StationAssetSelector} from '../components/StationAssetSelector';
import {StatusLabel} from '../components/StatusText';
import {buildClientPortalShareUrl} from '../db/portalSync';
import {getAssetStationLabel} from '../utils/stationGrouping';
import {useOps} from '../context/OpsContext';
import {useOnlineStatus} from '../hooks/useOnlineStatus';
import {
  COLOR_PALETTES,
  DESIGN_LAYOUTS,
  type AppDatabasePayload,
  type ColorPaletteId,
  type DocumentCategory,
  type MaintenanceFrequency,
  type MoreSubView,
} from '../types/ops';
import {dataUrlToBlob, isSafeExternalUrl} from '../utils/docSearchHelpers';
import {
  computeNextDueDate,
  evaluateMaintenanceStatus,
  mergeCollectionSafely,
  validateBackupPayload,
  type BackupValidationResult,
} from '../utils/analytics';
import {
  compressImageFile,
  exportAssetsCsv,
  exportFullJsonBackup,
  exportIncidentsCsv,
  exportMaintenanceCsv,
  exportWorkOrdersCsv,
  formatDateOnly,
} from '../utils/exportHelpers';
import {createUuid} from '../utils/idGenerator';
import {generateQrLabelSheetPdf} from '../utils/pdfGenerator';
import {AIAssistantView} from './AIAssistantView';
import {TrendingView} from './TrendingView';

export const MoreModulesView: React.FC<{
  aiPrefillPrompt?: string;
  onCreateWoFromMaintenance: (title: string, assetId: string) => void;
}> = ({aiPrefillPrompt = '', onCreateWoFromMaintenance}) => {
  const {moreSubView, setMoreSubView, designLayout} = useOps();

  if (moreSubView === 'trending') {
    return <TrendingView onBack={() => setMoreSubView('menu')} />;
  }
  if (moreSubView === 'ai') {
    return <AIAssistantView prefillPrompt={aiPrefillPrompt} onBack={() => setMoreSubView('menu')} />;
  }
  if (moreSubView === 'journal') {
    return <JournalModule onBack={() => setMoreSubView('menu')} />;
  }
  if (moreSubView === 'maintenance') {
    return (
      <MaintenanceModule
        onBack={() => setMoreSubView('menu')}
        onCreateWoFromMaintenance={onCreateWoFromMaintenance}
      />
    );
  }
  if (moreSubView === 'documents') {
    return <DocumentsModule onBack={() => setMoreSubView('menu')} />;
  }
  if (moreSubView === 'clients') {
    return <ClientsModule onBack={() => setMoreSubView('menu')} />;
  }
  if (moreSubView === 'backup') {
    return <BackupExportModule onBack={() => setMoreSubView('menu')} />;
  }
  if (moreSubView === 'settings') {
    return <SettingsAboutModule onBack={() => setMoreSubView('menu')} />;
  }

  const menuCards: Array<{
    id: MoreSubView;
    title: string;
    desc: string;
    icon: React.ComponentType<{className?: string}>;
  }> = [
    {id: 'trending', title: 'Trending & Reports', desc: 'Monthly issue trends, repeat equipment & PDFs', icon: BarChart3},
    {id: 'ai', title: 'AI Technician Assistant', desc: 'Gemini troubleshooting, email checklists & notes', icon: Bot},
    {id: 'journal', title: 'Technician Journal', desc: 'Discovery walk logs & visit observations', icon: BookOpen},
    {id: 'maintenance', title: 'Preventive Maintenance', desc: 'Recurring checklists & overdue tracking', icon: CalendarClock},
    {id: 'documents', title: 'Technical Documents', desc: 'Manuals, support emails & warranty records', icon: FileText},
    {id: 'clients', title: 'Clients', desc: 'NXGN Entertainment & future accounts', icon: Building2},
    {id: 'backup', title: 'Backup & Export', desc: 'CSV, JSON backup, restore & QR label sheets', icon: DatabaseBackup},
    {id: 'settings', title: 'Settings & About', desc: 'Technician profile, theme & color palette, timezone & PWA', icon: Settings},
  ];

  return (
    <div className="space-y-5">
      <div>
        <p className="font-kicker text-app-accent-text mb-1">Workspace Suite</p>
        <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-app-text">Operations Modules</h1>
        <p className="text-xs text-app-soft mt-0.5">
          Additional field tools, trending analytics, documentation &amp; backup
        </p>
      </div>

      {designLayout === 'tiles' ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
          {menuCards.map((card) => {
            const Icon = card.icon;
            return (
              <button
                key={card.id}
                type="button"
                onClick={() => setMoreSubView(card.id)}
                className="group text-left ops-panel p-4 hover:border-app-accent transition-all flex items-center justify-between gap-3.5 min-h-[78px]"
              >
                <div className="flex items-start gap-3.5 min-w-0">
                  <div className="w-10 h-10 rounded-lg bg-app-accent/12 border border-app-accent/25 text-app-accent-text flex items-center justify-center shrink-0">
                    <Icon className="w-5 h-5" />
                  </div>
                  <div className="min-w-0">
                    <h2 className="text-sm font-bold text-app-text group-hover:text-app-accent-text transition-colors">{card.title}</h2>
                    <p className="text-xs text-app-soft mt-0.5 leading-snug">{card.desc}</p>
                  </div>
                </div>
                <ChevronRight className="w-4 h-4 text-app-soft group-hover:text-app-accent-text shrink-0 transition-colors" />
              </button>
            );
          })}
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 border-t border-app-border">
          {menuCards.map((card) => {
            const Icon = card.icon;
            return (
              <button
                key={card.id}
                type="button"
                onClick={() => setMoreSubView(card.id)}
                className="group text-left border-b border-app-border/75 md:odd:border-r py-4 px-2 md:px-4 hover:bg-app-surface/40 transition-colors flex items-center justify-between gap-3.5 min-h-[74px]"
              >
                <div className="flex items-start gap-3.5 min-w-0">
                  <Icon className="w-5 h-5 text-app-accent-text shrink-0 mt-0.5" />
                  <div className="min-w-0">
                    <h2 className="text-sm font-bold text-app-text group-hover:text-app-accent-text transition-colors">{card.title}</h2>
                    <p className="text-xs text-app-soft mt-0.5 leading-snug">{card.desc}</p>
                  </div>
                </div>
                <ChevronRight className="w-4 h-4 text-app-soft group-hover:text-app-accent-text shrink-0 transition-colors" />
              </button>
            );
          })}
        </div>
      )}

      <div className="lg:hidden pt-1">
        <PWAInstallButton />
      </div>
    </div>
  );
};

/* ---------------- TECHNICIAN JOURNAL ---------------- */
const JournalModule: React.FC<{onBack: () => void}> = ({onBack}) => {
  const {db, activeClientId, saveJournalEntry, designLayout} = useOps();
  const [visitDate, setVisitDate] = useState(new Date().toISOString().slice(0, 10));
  const [visitType, setVisitType] = useState<'Onsite Discovery' | 'Onsite Support' | 'Remote Review' | 'Inspection'>('Onsite Discovery');
  const [arrivalTime, setArrivalTime] = useState('');
  const [departureTime, setDepartureTime] = useState('');
  const [generalActivities, setGeneralActivities] = useState('');
  const [observations, setObservations] = useState('');
  const [followUp, setFollowUp] = useState('');

  const entries = db.journalEntries
    .filter((j) => !j.archived && (!activeClientId || j.clientId === activeClientId))
    .sort((a, b) => b.visitDate.localeCompare(a.visitDate));

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!generalActivities.trim()) return;
    await saveJournalEntry({
      clientId: activeClientId || db.clients[0]?.id || '',
      visitDate,
      visitType,
      arrivalTime,
      departureTime,
      totalOnsiteMinutes: 0,
      generalActivities: generalActivities.trim(),
      equipmentInspected: [],
      incidentsInvestigated: [],
      workOrdersCompleted: [],
      observations: observations.trim(),
      followUpRequirements: followUp.trim(),
      photos: [],
      archived: false,
    });
    setGeneralActivities('');
    setObservations('');
    setFollowUp('');
  };

  return (
    <div className="space-y-5">
      <div className="flex items-center gap-3">
        <button
          type="button"
          onClick={onBack}
          aria-label="Back to More"
          className="lg:hidden min-h-[40px] min-w-[40px] flex items-center justify-center rounded-lg border border-app-border bg-app-surface hover:bg-app-surface-2 transition-colors"
        >
          <ArrowLeft className="w-4 h-4" />
        </button>
        <div>
          <p className="font-kicker text-app-accent-text mb-1">Field Log</p>
          <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-app-text">Technician Journal</h1>
          <p className="text-xs text-app-soft mt-0.5">
            Personal chronological discovery &amp; onsite visit log
          </p>
        </div>
      </div>

      <form onSubmit={handleAdd} className={designLayout === 'tiles' ? 'ops-panel p-4 sm:p-5 space-y-3' : 'border-y border-app-border py-4 space-y-3'}>
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          <input type="date" value={visitDate} onChange={(e) => setVisitDate(e.target.value)} className="min-h-[40px] px-3 rounded-lg border border-app-border bg-app-bg text-sm text-app-text" />
          <select value={visitType} onChange={(e) => setVisitType(e.target.value as typeof visitType)} className="min-h-[40px] px-3 rounded-lg border border-app-border bg-app-bg text-sm text-app-text">
            <option value="Onsite Discovery">Onsite Discovery</option>
            <option value="Onsite Support">Onsite Support</option>
            <option value="Inspection">Inspection</option>
            <option value="Remote Review">Remote Review</option>
          </select>
          <input type="time" value={arrivalTime} onChange={(e) => setArrivalTime(e.target.value)} aria-label="Arrival time" className="min-h-[40px] px-3 rounded-lg border border-app-border bg-app-bg text-sm text-app-text" />
          <input type="time" value={departureTime} onChange={(e) => setDepartureTime(e.target.value)} aria-label="Departure time" className="min-h-[40px] px-3 rounded-lg border border-app-border bg-app-bg text-sm text-app-text" />
        </div>
        <textarea rows={2} required value={generalActivities} onChange={(e) => setGeneralActivities(e.target.value)} placeholder="Activities & areas walked..." className="w-full p-3 rounded-lg border border-app-border bg-app-bg text-sm text-app-text" />
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <input type="text" value={observations} onChange={(e) => setObservations(e.target.value)} placeholder="Observations" className="min-h-[40px] px-3 rounded-lg border border-app-border bg-app-bg text-sm text-app-text" />
          <input type="text" value={followUp} onChange={(e) => setFollowUp(e.target.value)} placeholder="Follow-up needed" className="min-h-[40px] px-3 rounded-lg border border-app-border bg-app-bg text-sm text-app-text" />
        </div>
        <button type="submit" className="min-h-[40px] px-5 rounded-lg bg-app-accent hover:bg-app-accent-hover text-app-accent-fg text-sm font-semibold transition-colors">
          Save Journal Entry
        </button>
      </form>

      <div className={designLayout === 'tiles' ? 'ops-panel overflow-hidden divide-y divide-app-border' : 'border-b border-app-border divide-y divide-app-border/75'}>
        {entries.length === 0 ? (
          <p className="p-6 text-sm text-center text-app-soft">
            No journal entries logged yet.
          </p>
        ) : (
          entries.map((entry) => (
            <div key={entry.id} className="p-4 sm:px-5 space-y-1">
              <div className="flex items-center justify-between text-xs font-mono-tabular text-app-soft">
                <span>{entry.readableId} · {entry.visitType}</span>
                <span>{formatDateOnly(entry.visitDate, db.settings.timeZone, db.settings.dateFormat)}</span>
              </div>
              <p className="text-sm font-medium text-app-text">{entry.generalActivities}</p>
              {entry.observations && <p className="text-xs text-app-muted">Obs: {entry.observations}</p>}
              {entry.followUpRequirements && <p className="text-xs text-app-accent-text">Follow-up: {entry.followUpRequirements}</p>}
            </div>
          ))
        )}
      </div>
    </div>
  );
};

/* ---------------- PREVENTIVE MAINTENANCE ---------------- */
const MaintenanceModule: React.FC<{
  onBack: () => void;
  onCreateWoFromMaintenance: (title: string, assetId: string) => void;
}> = ({onBack, onCreateWoFromMaintenance}) => {
  const {db, activeClientId, saveMaintenanceSchedule, designLayout} = useOps();
  const [maintenanceType, setMaintenanceType] = useState('');
  const [assetId, setAssetId] = useState('');
  const [frequency, setFrequency] = useState<MaintenanceFrequency>('Monthly');
  const [nextDueDate, setNextDueDate] = useState(
    computeNextDueDate(new Date().toISOString().slice(0, 10), 'Monthly')
  );

  const schedules = db.maintenanceSchedules.filter(
    (m) => !m.archived && (!activeClientId || m.clientId === activeClientId)
  );

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!maintenanceType.trim()) return;
    await saveMaintenanceSchedule({
      clientId: activeClientId || db.clients[0]?.id || '',
      assetId,
      maintenanceType: maintenanceType.trim(),
      description: '',
      frequency,
      lastCompletedDate: '',
      nextDueDate,
      checklist: [],
      technicianNotes: '',
      status: 'Scheduled',
      archived: false,
    });
    setMaintenanceType('');
  };

  return (
    <div className="space-y-5">
      <div className="flex items-center gap-3">
        <button type="button" onClick={onBack} aria-label="Back to More" className="lg:hidden min-h-[40px] min-w-[40px] flex items-center justify-center rounded-lg border border-app-border bg-app-surface hover:bg-app-surface-2 transition-colors">
          <ArrowLeft className="w-4 h-4" />
        </button>
        <div>
          <p className="font-kicker text-app-accent-text mb-1">Scheduled Care</p>
          <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-app-text">Preventive Maintenance</h1>
          <p className="text-xs text-app-soft mt-0.5">
            Recurring schedules &amp; direct work-order creation
          </p>
        </div>
      </div>

      <form onSubmit={handleAdd} className={designLayout === 'tiles' ? 'ops-panel p-4 sm:p-5 grid grid-cols-1 sm:grid-cols-4 gap-3' : 'border-y border-app-border py-4 grid grid-cols-1 sm:grid-cols-4 gap-3'}>
        <input type="text" required value={maintenanceType} onChange={(e) => setMaintenanceType(e.target.value)} placeholder="e.g. Clean PC dust filters & inspect USB" className="sm:col-span-2 min-h-[40px] px-3 rounded-lg border border-app-border bg-app-bg text-sm text-app-text" />
        <select aria-label="Maintenance asset" value={assetId} onChange={(e) => setAssetId(e.target.value)} className="min-h-[40px] px-3 rounded-lg border border-app-border bg-app-bg text-sm text-app-text">
          <option value="">All / General</option>
          <GroupedAssetOptions assets={db.assets} stations={db.stations} clientId={activeClientId} />
        </select>
        <div className="flex gap-2">
          <select
            value={frequency}
            onChange={(e) => {
              const f = e.target.value as MaintenanceFrequency;
              setFrequency(f);
              setNextDueDate(computeNextDueDate(new Date().toISOString().slice(0, 10), f));
            }}
            className="flex-1 min-h-[40px] px-2 rounded-lg border border-app-border bg-app-bg text-xs text-app-text"
          >
            {(['Weekly', 'Monthly', 'Quarterly', 'Semiannual', 'Annual'] as const).map((f) => (
              <option key={f} value={f}>{f}</option>
            ))}
          </select>
          <button type="submit" className="min-h-[40px] px-4 rounded-lg bg-app-accent hover:bg-app-accent-hover text-app-accent-fg text-sm font-semibold whitespace-nowrap shrink-0 transition-colors">
            Add
          </button>
        </div>
      </form>

      <div className={designLayout === 'tiles' ? 'ops-panel overflow-hidden divide-y divide-app-border' : 'border-b border-app-border divide-y divide-app-border/75'}>
        {schedules.length === 0 ? (
          <p className="p-6 text-sm text-center text-app-soft">No maintenance schedules yet.</p>
        ) : (
          schedules.map((m) => {
            const asset = db.assets.find((a) => a.id === m.assetId);
            const assetStation = getAssetStationLabel(asset, db.stations);
            const state = evaluateMaintenanceStatus(m);
            return (
              <div key={m.id} className="p-4 sm:px-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <p className="text-sm font-semibold text-app-text">{m.maintenanceType}</p>
                  <p className="text-xs text-app-soft font-mono-tabular mt-0.5">
                    {m.readableId} · {assetStation ? `${assetStation} · ` : ''}{asset?.name || 'General'} · {m.frequency} · Due {m.nextDueDate}
                  </p>
                </div>
                <div className="flex items-center gap-3">
                  <StatusLabel status={state} />
                  <button
                    type="button"
                    onClick={() => onCreateWoFromMaintenance(`PM: ${m.maintenanceType}`, m.assetId)}
                    className="min-h-[36px] px-3 rounded-lg border border-app-accent/40 bg-app-accent/10 text-app-accent-text text-xs font-semibold whitespace-nowrap shrink-0 hover:bg-app-accent/15 transition-colors"
                  >
                    Create Work Order
                  </button>
                </div>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
};

/* ---------------- TECHNICAL DOCUMENTS ---------------- */
const DocumentsModule: React.FC<{onBack: () => void}> = ({onBack}) => {
  const {db, activeClientId, saveDocument, deleteDocument, openPdfPreview, navigateToAsset, designLayout} = useOps();
  const isOnline = useOnlineStatus();
  const [title, setTitle] = useState('');
  const [category, setCategory] = useState<DocumentCategory>('Manufacturer Manual');
  const [manufacturer, setManufacturer] = useState('');
  const [docStationKey, setDocStationKey] = useState('ALL');
  const [assetId, setAssetId] = useState('');
  const [sourceUrl, setSourceUrl] = useState('');
  const [contentText, setContentText] = useState('');
  const [fileData, setFileData] = useState<{name: string; mime: string; url: string} | null>(null);
  const [fetchUrlInput, setFetchUrlInput] = useState('');
  const [fetchingUrl, setFetchingUrl] = useState(false);
  const [fetchMsg, setFetchMsg] = useState('');

  const docs = db.documents.filter((d) => !d.archived && (!activeClientId || d.clientId === activeClientId));

  const handleFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const dataUrl = await compressImageFile(file);
    setFileData({name: file.name, mime: file.type, url: dataUrl});
  };

  const handleFetchFromUrl = async () => {
    const cleanUrl = fetchUrlInput.trim();
    if (!cleanUrl || fetchingUrl) return;
    if (!isSafeExternalUrl(cleanUrl)) {
      setFetchMsg('Enter a valid http:// or https:// URL.');
      return;
    }
    if (!isOnline) {
      setFetchMsg('Offline: downloading from URL requires internet.');
      return;
    }
    setFetchingUrl(true);
    setFetchMsg('');
    try {
      const res = await fetch('/api/docs/fetch', {
        method: 'POST',
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({url: cleanUrl}),
      });
      const data = await res.json();
      if (!res.ok) {
        setFetchMsg(data.error || 'Could not download document from URL.');
        return;
      }
      if (!title.trim() && data.title) {
        setTitle(data.title);
      }
      setSourceUrl(data.sourceUrl || cleanUrl);
      if (data.kind === 'pdf') {
        setFileData({
          name: data.filename || 'manual.pdf',
          mime: data.mimeType || 'application/pdf',
          url: data.dataUrl,
        });
        setCategory('Manufacturer Manual');
        if (!contentText.trim()) {
          setContentText(
            `Downloaded PDF manual (${Math.max(1, Math.round((data.byteLength || 0) / 1024))} KB) for offline reference.`
          );
        }
        setFetchMsg('PDF downloaded and ready to save.');
      } else {
        setContentText(data.contentText || '');
        setCategory('Configuration Guide');
        setFetchMsg('Page text extracted and ready to save.');
      }
      setFetchUrlInput('');
    } catch (err) {
      setFetchMsg(err instanceof Error ? err.message : 'Download error.');
    } finally {
      setFetchingUrl(false);
    }
  };

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return;
    await saveDocument({
      clientId: activeClientId || db.clients[0]?.id || '',
      assetId,
      incidentId: '',
      workOrderId: '',
      title: title.trim(),
      category,
      manufacturer: manufacturer.trim(),
      description: '',
      contentText: contentText.trim(),
      sourceUrl: isSafeExternalUrl(sourceUrl.trim()) ? sourceUrl.trim() : undefined,
      attachment: fileData
        ? {id: createUuid(), name: fileData.name, mimeType: fileData.mime, dataUrl: fileData.url, addedAt: new Date().toISOString()}
        : undefined,
      archived: false,
    });
    setTitle('');
    setManufacturer('');
    setDocStationKey('ALL');
    setAssetId('');
    setSourceUrl('');
    setContentText('');
    setFileData(null);
    setFetchMsg('');
  };

  return (
    <div className="space-y-5">
      <div className="flex items-center gap-3">
        <button type="button" onClick={onBack} aria-label="Back to More" className="lg:hidden min-h-[40px] min-w-[40px] flex items-center justify-center rounded-lg border border-app-border bg-app-surface hover:bg-app-surface-2 transition-colors">
          <ArrowLeft className="w-4 h-4" />
        </button>
        <div>
          <p className="font-kicker text-app-accent-text mb-1">Knowledge Base</p>
          <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-app-text">Technical Document Library</h1>
          <p className="text-xs text-app-soft mt-0.5">
            Manuals, support emails, config guides &amp; warranty docs linked to equipment
          </p>
        </div>
      </div>

      <form onSubmit={handleAdd} className={designLayout === 'tiles' ? 'ops-panel p-4 sm:p-5 space-y-3' : 'border-y border-app-border py-4 space-y-3'}>
        <div className="flex flex-col sm:flex-row gap-2">
          <input
            type="url"
            value={fetchUrlInput}
            onChange={(e) => setFetchUrlInput(e.target.value)}
            placeholder="Download manual PDF or support page from URL (https://...)"
            aria-label="Download manual from URL"
            className="flex-1 min-h-[40px] px-3 rounded-lg border border-app-border bg-app-bg text-xs text-app-text"
          />
          <button
            type="button"
            disabled={fetchingUrl || !fetchUrlInput.trim()}
            onClick={handleFetchFromUrl}
            className="min-h-[40px] px-4 rounded-lg border border-app-info/40 bg-app-info/10 text-app-info text-xs font-semibold inline-flex items-center justify-center gap-1.5 disabled:opacity-50 whitespace-nowrap shrink-0"
          >
            {fetchingUrl ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Download className="w-3.5 h-3.5" />}
            <span>Download URL</span>
          </button>
        </div>
        {fetchMsg && <p className="text-xs font-semibold text-app-info">{fetchMsg}</p>}

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <input type="text" required value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Document title" className="min-h-[40px] px-3 rounded-lg border border-app-border bg-app-bg text-sm text-app-text" />
          <select value={category} onChange={(e) => setCategory(e.target.value as DocumentCategory)} className="min-h-[40px] px-3 rounded-lg border border-app-border bg-app-bg text-sm text-app-text">
            {(['Manufacturer Manual', 'Manufacturer Support Email', 'Troubleshooting Guide', 'Warranty Document', 'Configuration Guide', 'Photo / Screenshot', 'Other'] as const).map((c) => (
              <option key={c} value={c}>{c}</option>
            ))}
          </select>
          <input type="text" value={manufacturer} onChange={(e) => setManufacturer(e.target.value)} placeholder="Manufacturer" className="min-h-[40px] px-3 rounded-lg border border-app-border bg-app-bg text-sm text-app-text" />
        </div>
        <StationAssetSelector
          assets={db.assets}
          stations={db.stations}
          clientId={activeClientId}
          stationKey={docStationKey}
          onStationKeyChange={setDocStationKey}
          assetId={assetId}
          onAssetIdChange={setAssetId}
          assetLabel="Link to Asset"
          generalOptionLabel="General / Unlinked"
          stationWholeOptionSuffix="General"
          inputClassName="w-full min-h-[40px] px-3 rounded-lg border border-app-border bg-app-bg text-sm text-app-text"
        />
        <textarea rows={3} value={contentText} onChange={(e) => setContentText(e.target.value)} placeholder="Paste support email text, troubleshooting steps, or notes..." className="w-full p-3 rounded-lg border border-app-border bg-app-bg text-sm text-app-text" />
        <div className="flex flex-wrap items-center justify-between gap-2">
          <label className="min-h-[40px] px-4 rounded-lg border border-dashed border-app-border inline-flex items-center gap-2 text-xs font-semibold cursor-pointer text-app-text hover:border-app-accent transition-colors">
            <Upload className="w-4 h-4 text-app-accent-text" />
            <span>{fileData ? fileData.name : 'Attach PDF / Image'}</span>
            <input type="file" onChange={handleFile} className="hidden" />
          </label>
          <button type="submit" className="min-h-[40px] px-5 rounded-lg bg-app-accent hover:bg-app-accent-hover text-app-accent-fg text-sm font-semibold transition-colors">
            Save Document
          </button>
        </div>
      </form>

      <div className={designLayout === 'tiles' ? 'space-y-3' : 'divide-y divide-app-border/75 border-b border-app-border'}>
        {docs.map((doc) => {
          const linkedAsset = doc.assetId ? db.assets.find((a) => a.id === doc.assetId) : undefined;
          const linkedStation = getAssetStationLabel(linkedAsset, db.stations);
          const isPdf = doc.attachment?.mimeType?.toLowerCase().includes('pdf');
          return (
            <div key={doc.id} className={designLayout === 'tiles' ? 'ops-panel p-4 sm:px-5 space-y-2' : 'py-4 space-y-2'}>
              <div className="flex items-start justify-between gap-2">
                <div>
                  <p className="text-xs font-mono-tabular text-app-soft">
                    {doc.readableId} · {doc.category}{doc.manufacturer ? ` · ${doc.manufacturer}` : ''}
                    {doc.isUnverifiedReference ? ' · Unverified Reference' : ''}
                  </p>
                  <h3 className="text-sm font-bold mt-0.5 text-app-text">{doc.title}</h3>
                  {linkedAsset && (
                    <button
                      type="button"
                      onClick={() => navigateToAsset(linkedAsset.id)}
                      className="text-xs font-semibold text-app-info hover:underline mt-0.5"
                    >
                      {linkedStation ? `${linkedStation} · ` : ''}
                      {linkedAsset.name} ({linkedAsset.readableId})
                    </button>
                  )}
                </div>
                <button type="button" onClick={() => deleteDocument(doc.id)} aria-label={`Delete ${doc.title}`} className="min-h-[40px] min-w-[40px] flex items-center justify-center text-app-soft hover:text-rose-500">
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
              {doc.contentText && <p className="text-xs whitespace-pre-wrap text-app-muted">{doc.contentText}</p>}
              <div className="flex flex-wrap items-center gap-3">
                {isPdf && doc.attachment && (
                  <button
                    type="button"
                    onClick={() => {
                      const blob = dataUrlToBlob(doc.attachment!.dataUrl);
                      if (blob) {
                        openPdfPreview(blob, doc.attachment!.name, doc.title);
                      }
                    }}
                    className="inline-flex items-center gap-1 text-xs font-semibold text-app-accent-text hover:underline"
                  >
                    <FileText className="w-3.5 h-3.5" />
                    <span>Preview PDF</span>
                  </button>
                )}
                {doc.attachment && (
                  <a href={doc.attachment.dataUrl} download={doc.attachment.name} className="inline-flex items-center gap-1.5 text-xs font-semibold text-app-info">
                    <Download className="w-3.5 h-3.5" />
                    <span>Download {doc.attachment.name}</span>
                  </a>
                )}
                {isSafeExternalUrl(doc.sourceUrl) && (
                  <a
                    href={doc.sourceUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 text-xs font-semibold text-app-soft hover:text-app-info"
                  >
                    <ExternalLink className="w-3 h-3" />
                    <span>Source Link</span>
                  </a>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};

/* ---------------- CLIENTS MODULE ---------------- */
const ClientsModule: React.FC<{onBack: () => void}> = ({onBack}) => {
  const {
    db,
    authUser,
    activeClientId,
    saveClient,
    deleteClient,
    setActiveClientId,
    portalInvites,
    inviteClientPortalUser,
    revokeClientPortalInvite,
    setPreviewClientPortalId,
    designLayout,
  } = useOps();
  const [businessName, setBusinessName] = useState('');
  const [category, setCategory] = useState('');
  const [city, setCity] = useState('');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [mergeTargets, setMergeTargets] = useState<Record<string, string>>({});
  const [busyId, setBusyId] = useState<string | null>(null);
  const [clientError, setClientError] = useState('');
  const [inviteEmails, setInviteEmails] = useState<Record<string, string>>({});
  const [inviteNames, setInviteNames] = useState<Record<string, string>>({});
  const [inviteBusyClientId, setInviteBusyClientId] = useState<string | null>(null);
  const [revokingInviteId, setRevokingInviteId] = useState<string | null>(null);
  const [copiedPortalClientId, setCopiedPortalClientId] = useState<string | null>(null);
  const [portalFeedbackByClient, setPortalFeedbackByClient] = useState<
    Record<string, {type: 'ok' | 'err'; text: string}>
  >({});

  const getPortalShareUrl = (clientId: string) =>
    typeof window !== 'undefined'
      ? buildClientPortalShareUrl(window.location.origin, window.location.pathname, clientId)
      : `?portal=${encodeURIComponent(clientId)}`;

  const handleCopyPortalLink = async (clientId: string) => {
    const shareUrl = getPortalShareUrl(clientId);
    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopiedPortalClientId(clientId);
      setTimeout(() => {
        setCopiedPortalClientId((prev) => (prev === clientId ? null : prev));
      }, 2500);
    } catch {
      setPortalFeedbackByClient((prev) => ({
        ...prev,
        [clientId]: {
          type: 'ok',
          text: `Portal link ready: ${shareUrl}`,
        },
      }));
    }
  };

  const buildPortalMailtoHref = (businessName: string, clientId: string, recipient = '') => {
    const shareUrl = getPortalShareUrl(clientId);
    const subject = encodeURIComponent(`Your Sakinah Tech Support Portal — ${businessName}`);
    const body = encodeURIComponent(
      `Hi,\n\nUse the direct link below to sign in with your invited Google email and access your ${businessName} Support Portal (view/add/remove equipment and report issues):\n\n${shareUrl}\n`
    );
    return `mailto:${encodeURIComponent(recipient)}?subject=${subject}&body=${body}`;
  };

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!businessName.trim()) return;
    const created = await saveClient({
      businessName: businessName.trim(),
      businessCategory: category.trim(),
      address: '',
      city: city.trim(),
      state: '',
      zipCode: '',
      country: 'USA',
      primaryContact: '',
      contactPhone: '',
      email: '',
      notes: '',
      active: true,
      archived: false,
    });
    setActiveClientId(created.id);
    setBusinessName('');
    setCategory('');
    setCity('');
  };

  const getLinkedCounts = (clientId: string) => {
    const stations = (db.stations || []).filter((s) => s.clientId === clientId).length;
    const assets = db.assets.filter((a) => a.clientId === clientId).length;
    const incidents = db.incidents.filter((i) => i.clientId === clientId).length;
    const workOrders = db.workOrders.filter((w) => w.clientId === clientId).length;
    const docs = db.documents.filter((d) => d.clientId === clientId).length;
    const other =
      db.journalEntries.filter((j) => j.clientId === clientId).length +
      db.maintenanceSchedules.filter((m) => m.clientId === clientId).length +
      db.aiConversations.filter((c) => c.clientId === clientId).length;
    return {
      stations,
      assets,
      incidents,
      workOrders,
      docs,
      other,
      total: stations + assets + incidents + workOrders + docs + other,
    };
  };

  const handleConfirmDelete = async (clientId: string) => {
    const others = db.clients.filter((c) => c.id !== clientId);
    if (others.length === 0) return;
    const targetId = mergeTargets[clientId] || others[0].id;
    setBusyId(clientId);
    setClientError('');
    try {
      await deleteClient(clientId, targetId);
      setConfirmDeleteId(null);
    } catch (err) {
      setClientError(err instanceof Error ? err.message : 'Could not delete client.');
    } finally {
      setBusyId(null);
    }
  };

  const handleInviteSubmit = async (e: React.FormEvent, clientId: string) => {
    e.preventDefault();
    const email = (inviteEmails[clientId] || '').trim();
    const contactName = (inviteNames[clientId] || '').trim();
    if (!email) return;
    setInviteBusyClientId(clientId);
    setPortalFeedbackByClient((prev) => {
      const next = {...prev};
      delete next[clientId];
      return next;
    });
    try {
      const created = await inviteClientPortalUser(clientId, email, contactName);
      setInviteEmails((prev) => ({...prev, [clientId]: ''}));
      setInviteNames((prev) => ({...prev, [clientId]: ''}));
      setPortalFeedbackByClient((prev) => ({
        ...prev,
        [clientId]: {
          type: 'ok',
          text: `${created.contactEmail} invited. Send them the Client Portal link below so they land straight on the client sign-in page.`,
        },
      }));
    } catch (err) {
      setPortalFeedbackByClient((prev) => ({
        ...prev,
        [clientId]: {
          type: 'err',
          text: err instanceof Error ? err.message : 'Failed to grant portal access.',
        },
      }));
    } finally {
      setInviteBusyClientId(null);
    }
  };

  const handleRevokeInvite = async (clientId: string, inviteId: string) => {
    setRevokingInviteId(inviteId);
    setPortalFeedbackByClient((prev) => {
      const next = {...prev};
      delete next[clientId];
      return next;
    });
    try {
      await revokeClientPortalInvite(inviteId);
      setPortalFeedbackByClient((prev) => ({
        ...prev,
        [clientId]: {
          type: 'ok',
          text: 'Portal access revoked.',
        },
      }));
    } catch (err) {
      setPortalFeedbackByClient((prev) => ({
        ...prev,
        [clientId]: {
          type: 'err',
          text: err instanceof Error ? err.message : 'Could not revoke access.',
        },
      }));
    } finally {
      setRevokingInviteId(null);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex items-center gap-3">
        <button type="button" onClick={onBack} aria-label="Back to More" className="lg:hidden min-h-[40px] min-w-[40px] flex items-center justify-center rounded-lg border border-app-border bg-app-surface hover:bg-app-surface-2 transition-colors">
          <ArrowLeft className="w-4 h-4" />
        </button>
        <div>
          <p className="font-kicker text-app-accent-text mb-1">Accounts &amp; Portals</p>
          <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-app-text">Client Workspaces</h1>
          <p className="text-xs text-app-soft mt-0.5">Manage NXGN Entertainment, future client contracts, or merge duplicate workspaces</p>
        </div>
      </div>

      {clientError && (
        <div className="rounded-lg border border-rose-500/40 bg-rose-500/10 p-3 text-xs font-semibold text-rose-500">
          {clientError}
        </div>
      )}

      <form onSubmit={handleAdd} className={designLayout === 'tiles' ? 'ops-panel p-4 sm:p-5 grid grid-cols-1 sm:grid-cols-4 gap-3' : 'border-y border-app-border py-4 grid grid-cols-1 sm:grid-cols-4 gap-3'}>
        <input type="text" required value={businessName} onChange={(e) => setBusinessName(e.target.value)} placeholder="Business name" className="min-h-[40px] px-3 rounded-lg border border-app-border bg-app-bg text-sm text-app-text" />
        <input type="text" value={category} onChange={(e) => setCategory(e.target.value)} placeholder="Category" className="min-h-[40px] px-3 rounded-lg border border-app-border bg-app-bg text-sm text-app-text" />
        <input type="text" value={city} onChange={(e) => setCity(e.target.value)} placeholder="City" className="min-h-[40px] px-3 rounded-lg border border-app-border bg-app-bg text-sm text-app-text" />
        <button type="submit" className="min-h-[40px] px-4 rounded-lg bg-app-accent hover:bg-app-accent-hover text-app-accent-fg text-sm font-semibold inline-flex items-center justify-center gap-1.5 whitespace-nowrap transition-colors">
          <Plus className="w-4 h-4" />
          <span>Add Client</span>
        </button>
      </form>

      <div className={designLayout === 'tiles' ? 'space-y-3' : 'divide-y divide-app-border border-b border-app-border'}>
        {db.clients.map((c) => {
          const counts = getLinkedCounts(c.id);
          const others = db.clients.filter((other) => other.id !== c.id);
          const isConfirming = confirmDeleteId === c.id;
          const isSelected = activeClientId === c.id;
          const chosenTarget = mergeTargets[c.id] || others[0]?.id || '';

          return (
            <div key={c.id} className={designLayout === 'tiles' ? 'ops-panel p-4 sm:p-5 space-y-3' : 'py-5 space-y-3'}>
              <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-xs font-mono-tabular text-app-soft">
                    {c.readableId}{c.businessCategory ? ` · ${c.businessCategory}` : ''}
                    {isSelected ? ' · Active Workspace' : ''}
                  </p>
                  <h3 className="text-base font-bold mt-0.5 text-app-text">{c.businessName}</h3>
                  <p className="text-xs text-app-soft">
                    {[c.city, c.state, c.country].filter(Boolean).join(', ')}
                  </p>
                  <p className="text-xs font-mono-tabular text-app-info mt-1">
                    {counts.stations} stations · {counts.assets} assets · {counts.incidents} issues · {counts.workOrders} work orders · {counts.docs} docs
                  </p>
                  {c.notes && <p className="text-xs mt-1.5 text-app-muted">{c.notes}</p>}
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => setPreviewClientPortalId(c.id)}
                    className="min-h-[36px] px-3 rounded-lg border border-app-info/40 bg-app-info/10 text-app-info text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap hover:bg-app-info/15 transition-colors"
                  >
                    <Eye className="w-3.5 h-3.5" />
                    <span>Preview Client View</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setActiveClientId(c.id)}
                    className={`min-h-[36px] px-3.5 rounded-lg border text-xs font-semibold whitespace-nowrap transition-colors ${
                      isSelected
                        ? 'border-app-accent bg-app-accent text-app-accent-fg'
                        : 'border-app-accent/40 text-app-accent-text hover:bg-app-accent/10'
                    }`}
                  >
                    {isSelected ? 'Selected' : 'Select'}
                  </button>
                  {others.length > 0 && (
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteId(isConfirming ? null : c.id)}
                      aria-label={`Delete client ${c.businessName}`}
                      className="min-h-[36px] px-3 rounded-lg border border-app-border text-xs font-semibold text-app-soft hover:text-rose-500 hover:border-rose-500/40 inline-flex items-center gap-1.5 whitespace-nowrap transition-colors"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>Delete</span>
                    </button>
                  )}
                </div>
              </div>

              {/* Client Portal Access Section */}
              {(() => {
                const clientInvites = portalInvites.filter(
                  (inv) => inv.active && inv.clientId === c.id
                );
                const feedback = portalFeedbackByClient[c.id];
                const shareUrl = getPortalShareUrl(c.id);
                const isCopied = copiedPortalClientId === c.id;
                const primaryEmail = clientInvites[0]?.contactEmail || c.email || '';
                return (
                  <div className="pt-3 border-t border-app-border space-y-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <p className="text-xs font-bold text-app-text">Client Portal Access (Google Sign-In)</p>
                        <p className="text-[11px] text-app-soft">
                          Invited contacts can view, add, and remove site equipment, track updates, and report issues via the Client Portal link.
                        </p>
                      </div>
                      <span className="text-[11px] font-mono-tabular text-app-soft">
                        {clientInvites.length} authorized
                      </span>
                    </div>

                    <div className="rounded-xl border border-app-border bg-app-bg px-3 py-2 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                      <div className="min-w-0">
                        <p className="text-[11px] font-semibold text-app-soft">
                          Direct Client Portal Link (opens client login directly)
                        </p>
                        <p className="text-xs font-mono-tabular text-app-info truncate">{shareUrl}</p>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          type="button"
                          onClick={() => void handleCopyPortalLink(c.id)}
                          className="min-h-[34px] px-3 rounded-lg border border-app-border bg-app-surface hover:border-app-accent text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap transition-colors"
                        >
                          {isCopied ? (
                            <Check className="w-3.5 h-3.5 text-emerald-500" />
                          ) : (
                            <Copy className="w-3.5 h-3.5" />
                          )}
                          <span>{isCopied ? 'Copied!' : 'Copy Portal Link'}</span>
                        </button>
                        <a
                          href={buildPortalMailtoHref(c.businessName, c.id, primaryEmail)}
                          className="min-h-[34px] px-3 rounded-lg border border-app-accent/40 bg-app-accent/10 text-app-accent-text hover:bg-app-accent/15 text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap transition-colors"
                        >
                          <Mail className="w-3.5 h-3.5" />
                          <span>Email Link</span>
                        </a>
                      </div>
                    </div>

                    {feedback && (
                      <div
                        className={`rounded-lg border px-3 py-2 text-xs font-semibold ${
                          feedback.type === 'ok'
                            ? 'border-emerald-500/35 bg-emerald-500/10 text-emerald-700 dark:text-emerald-400'
                            : 'border-rose-500/35 bg-rose-500/10 text-rose-500'
                        }`}
                      >
                        {feedback.text}
                      </div>
                    )}

                    {!authUser && (
                      <p className="text-[11px] text-app-accent-text">
                        Sign in to Cloud Sync (More → Settings) to invite or revoke client emails. Preview Client View works offline anytime.
                      </p>
                    )}

                    <form
                      onSubmit={(e) => handleInviteSubmit(e, c.id)}
                      className="grid grid-cols-1 sm:grid-cols-5 gap-2"
                    >
                      <input
                        type="email"
                        required
                        disabled={!authUser || inviteBusyClientId === c.id}
                        value={inviteEmails[c.id] || ''}
                        onChange={(e) =>
                          setInviteEmails((prev) => ({...prev, [c.id]: e.target.value}))
                        }
                        placeholder="Client Google email (e.g. manager@nxgn.com)"
                        aria-label={`Client Google email for ${c.businessName}`}
                        className="sm:col-span-2 min-h-[40px] px-3 rounded-xl border border-app-border bg-app-bg text-xs text-app-text disabled:opacity-60"
                      />
                      <input
                        type="text"
                        disabled={!authUser || inviteBusyClientId === c.id}
                        value={inviteNames[c.id] || ''}
                        onChange={(e) =>
                          setInviteNames((prev) => ({...prev, [c.id]: e.target.value}))
                        }
                        placeholder="Contact name (optional)"
                        aria-label={`Contact name for ${c.businessName}`}
                        className="sm:col-span-2 min-h-[40px] px-3 rounded-xl border border-app-border bg-app-bg text-xs text-app-text disabled:opacity-60"
                      />
                      <button
                        type="submit"
                        disabled={!authUser || inviteBusyClientId === c.id}
                        className="min-h-[40px] px-3 rounded-xl bg-app-accent hover:bg-app-accent-hover text-app-accent-fg text-xs font-semibold inline-flex items-center justify-center gap-1.5 disabled:opacity-50 whitespace-nowrap"
                      >
                        {inviteBusyClientId === c.id ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <UserPlus className="w-3.5 h-3.5" />
                        )}
                        <span>{inviteBusyClientId === c.id ? 'Inviting…' : 'Invite'}</span>
                      </button>
                    </form>

                    {clientInvites.length > 0 && (
                      <div className="rounded-xl border border-app-border bg-app-bg divide-y divide-app-border">
                        {clientInvites.map((inv) => (
                          <div
                            key={inv.id}
                            className="px-3 py-2 flex items-center justify-between gap-2 text-xs"
                          >
                            <div className="min-w-0">
                              <span className="font-semibold truncate block text-app-text">
                                {inv.contactName ? `${inv.contactName} (${inv.contactEmail})` : inv.contactEmail}
                              </span>
                            </div>
                            <div className="flex items-center gap-1.5 shrink-0">
                              <a
                                href={buildPortalMailtoHref(c.businessName, c.id, inv.contactEmail)}
                                className="min-h-[32px] px-2.5 rounded-lg border border-app-border text-app-muted hover:border-app-accent hover:text-app-accent-text inline-flex items-center gap-1 shrink-0"
                              >
                                <Mail className="w-3.5 h-3.5" />
                                <span>Send Link</span>
                              </a>
                              <button
                                type="button"
                                disabled={revokingInviteId === inv.id}
                                onClick={() => handleRevokeInvite(c.id, inv.id)}
                                className="min-h-[32px] px-2.5 rounded-lg border border-app-border text-app-soft hover:text-rose-500 hover:border-rose-500/40 inline-flex items-center gap-1 shrink-0 disabled:opacity-60"
                              >
                                <UserX className="w-3.5 h-3.5" />
                                <span>{revokingInviteId === inv.id ? 'Revoking…' : 'Revoke'}</span>
                              </button>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                );
              })()}

              {isConfirming && others.length > 0 && (
                <div className="rounded-xl border border-rose-500/35 bg-rose-500/5 p-3 space-y-2.5 text-xs">
                  {counts.total > 0 ? (
                    <>
                      <p className="font-semibold text-app-text">
                        This workspace has {counts.total} linked record{counts.total === 1 ? '' : 's'}. Move them to:
                      </p>
                      <select
                        value={chosenTarget}
                        onChange={(e) =>
                          setMergeTargets((prev) => ({...prev, [c.id]: e.target.value}))
                        }
                        aria-label="Target client for records"
                        className="w-full min-h-[40px] px-3 rounded-lg border border-app-border bg-app-surface text-app-text"
                      >
                        {others.map((o) => {
                          const oc = getLinkedCounts(o.id);
                          return (
                            <option key={o.id} value={o.id}>
                              {o.readableId} — {o.businessName} ({oc.assets} assets, {oc.incidents} issues)
                            </option>
                          );
                        })}
                      </select>
                    </>
                  ) : (
                    <p className="font-semibold text-app-text">
                      Remove empty duplicate client "{c.businessName}" ({c.readableId}) from this device and cloud?
                    </p>
                  )}
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      disabled={busyId === c.id}
                      onClick={() => handleConfirmDelete(c.id)}
                      className="min-h-[38px] px-3.5 rounded-lg bg-rose-600 text-white font-semibold disabled:opacity-60"
                    >
                      {busyId === c.id
                        ? 'Removing…'
                        : counts.total > 0
                          ? 'Move Records & Delete Client'
                          : 'Confirm Delete'}
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteId(null)}
                      className="min-h-[38px] px-3 rounded-lg border border-app-border text-app-text"
                    >
                      Cancel
                    </button>
                  </div>
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
};

/* ---------------- BACKUP & EXPORT ---------------- */
const BackupExportModule: React.FC<{onBack: () => void}> = ({onBack}) => {
  const {db, activeClientId, restoreDatabase, openPdfPreview, designLayout} = useOps();
  const [restorePreview, setRestorePreview] = useState<{
    payload: AppDatabasePayload;
    validation: BackupValidationResult;
  } | null>(null);
  const [strategy, setStrategy] = useState<'keep_newer' | 'skip_existing'>('keep_newer');
  const [restoreFeedback, setRestoreFeedback] = useState('');

  const handleFileSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = JSON.parse(text);
      const validation = validateBackupPayload(parsed);
      setRestorePreview({payload: parsed as AppDatabasePayload, validation});
      setRestoreFeedback('');
    } catch {
      setRestoreFeedback('Selected file is not valid JSON.');
    }
    e.target.value = '';
  };

  const handleConfirmRestore = async () => {
    if (!restorePreview || !restorePreview.validation.valid) return;
    const inc = restorePreview.payload;
    const clients = mergeCollectionSafely(db.clients, inc.clients || [], strategy);
    const stations = mergeCollectionSafely(db.stations || [], inc.stations || [], strategy);
    const assetModels = mergeCollectionSafely(db.assetModels || [], inc.assetModels || [], strategy);
    const assets = mergeCollectionSafely(db.assets, inc.assets || [], strategy);
    const incidents = mergeCollectionSafely(db.incidents, inc.incidents || [], strategy);
    const workOrders = mergeCollectionSafely(db.workOrders, inc.workOrders || [], strategy);
    const journals = mergeCollectionSafely(db.journalEntries, inc.journalEntries || [], strategy);
    const maintenance = mergeCollectionSafely(db.maintenanceSchedules, inc.maintenanceSchedules || [], strategy);
    const docs = mergeCollectionSafely(db.documents, inc.documents || [], strategy);

    await restoreDatabase({
      ...db,
      clients: clients.merged,
      stations: stations.merged,
      assetModels: assetModels.merged,
      assets: assets.merged,
      incidents: incidents.merged,
      workOrders: workOrders.merged,
      journalEntries: journals.merged,
      maintenanceSchedules: maintenance.merged,
      documents: docs.merged,
    });
    setRestoreFeedback(
      `Restore complete: +${stations.added} stations, +${assetModels.added} models, +${assets.added} assets, +${incidents.added} issues, +${workOrders.added} work orders added.`
    );
    setRestorePreview(null);
  };

  const handleQrSheet = async () => {
    const client = db.clients.find((c) => c.id === activeClientId);
    const assets = db.assets.filter((a) => !a.archived && (!activeClientId || a.clientId === activeClientId));
    const blob = await generateQrLabelSheetPdf(assets, client?.businessName || 'Sakinah Tech', db.settings);
    openPdfPreview(blob, 'sakinah-tech-qr-labels.pdf', 'Printable Asset QR Label Sheet');
  };

  return (
    <div className="space-y-5">
      <div className="flex items-center gap-3">
        <button type="button" onClick={onBack} aria-label="Back to More" className="lg:hidden min-h-[40px] min-w-[40px] flex items-center justify-center rounded-lg border border-app-border bg-app-surface hover:bg-app-surface-2 transition-colors">
          <ArrowLeft className="w-4 h-4" />
        </button>
        <div>
          <p className="font-kicker text-app-accent-text mb-1">Data Portability</p>
          <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-app-text">Backup, Export &amp; QR Labels</h1>
          <p className="text-xs text-app-soft mt-0.5">Sync across devices, export CSV/JSON backups, and preview before restoring</p>
        </div>
      </div>

      <CloudSyncCard compact />

      <div className={designLayout === 'tiles' ? 'grid grid-cols-1 sm:grid-cols-2 gap-4' : 'grid grid-cols-1 sm:grid-cols-2 gap-8 border-t border-app-border pt-5'}>
        <section className={designLayout === 'tiles' ? 'ops-panel overflow-hidden' : ''}>
          <div className={designLayout === 'tiles' ? 'px-5 py-3 border-b border-app-border bg-app-surface-2/35' : 'ops-rule-header'}>
            <h2 className="text-sm font-bold text-app-text">Export Data</h2>
          </div>
          <div className={designLayout === 'tiles' ? 'p-5 grid grid-cols-2 gap-2' : 'py-4 grid grid-cols-2 gap-2'}>
            <button type="button" onClick={() => exportFullJsonBackup(db)} className="col-span-2 min-h-[40px] px-4 rounded-lg bg-app-accent hover:bg-app-accent-hover text-app-accent-fg text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors">
              <Download className="w-4 h-4" />
              <span>Full JSON Database Backup</span>
            </button>
            <button type="button" onClick={() => exportAssetsCsv(db.assets)} className="min-h-[40px] px-3 rounded-lg border border-app-border hover:bg-app-surface-2 text-xs font-semibold text-app-text transition-colors">Assets CSV</button>
            <button type="button" onClick={() => exportIncidentsCsv(db.incidents)} className="min-h-[40px] px-3 rounded-lg border border-app-border hover:bg-app-surface-2 text-xs font-semibold text-app-text transition-colors">Issues CSV</button>
            <button type="button" onClick={() => exportWorkOrdersCsv(db.workOrders)} className="min-h-[40px] px-3 rounded-lg border border-app-border hover:bg-app-surface-2 text-xs font-semibold text-app-text transition-colors">Work Orders CSV</button>
            <button type="button" onClick={() => exportMaintenanceCsv(db.maintenanceSchedules)} className="min-h-[40px] px-3 rounded-lg border border-app-border hover:bg-app-surface-2 text-xs font-semibold text-app-text transition-colors">Maintenance CSV</button>
            <button type="button" onClick={handleQrSheet} className="col-span-2 min-h-[40px] px-4 rounded-lg border border-app-info/40 bg-app-info/10 text-app-info text-xs font-semibold inline-flex items-center justify-center gap-2 hover:bg-app-info/15 transition-colors">
              <QrCode className="w-4 h-4" />
              <span>Generate Printable QR Asset Labels PDF</span>
            </button>
          </div>
        </section>

        <section className={designLayout === 'tiles' ? 'ops-panel overflow-hidden' : ''}>
          <div className={designLayout === 'tiles' ? 'px-5 py-3 border-b border-app-border bg-app-surface-2/35' : 'ops-rule-header'}>
            <h2 className="text-sm font-bold text-app-text">Safe Restore from JSON Backup</h2>
          </div>
          <div className={designLayout === 'tiles' ? 'p-5 space-y-3' : 'py-4 space-y-3'}>
            <p className="text-xs text-app-soft">
              Never overwrites newer local records silently. Preview counts and choose conflict handling before merging.
            </p>
            <label className="min-h-[40px] px-4 rounded-lg border border-dashed border-app-border hover:border-app-accent inline-flex items-center gap-2 text-xs font-semibold cursor-pointer text-app-text transition-colors">
              <Upload className="w-4 h-4 text-app-accent-text" />
              <span>Select JSON Backup File</span>
              <input type="file" accept=".json,application/json" onChange={handleFileSelect} className="hidden" />
            </label>

            {restoreFeedback && (
              <div className="p-3 rounded-lg bg-emerald-500/10 border border-emerald-500/30 text-xs font-semibold text-emerald-500 flex items-center gap-2">
                <Check className="w-4 h-4 shrink-0" />
                <span>{restoreFeedback}</span>
              </div>
            )}

            {restorePreview && (
              <div className="p-3 rounded-lg border border-app-accent/40 bg-app-bg space-y-2 text-xs">
                {restorePreview.validation.valid && restorePreview.validation.summary ? (
                  <>
                    <p className="font-bold text-app-text">Backup Validated:</p>
                    <p className="font-mono-tabular text-app-muted">
                      {restorePreview.validation.summary.stations} stations · {restorePreview.validation.summary.assetModels} models · {restorePreview.validation.summary.assets} assets · {restorePreview.validation.summary.incidents} issues · {restorePreview.validation.summary.workOrders} WOs
                    </p>
                    <select value={strategy} onChange={(e) => setStrategy(e.target.value as typeof strategy)} className="w-full min-h-[38px] px-2 rounded-lg border border-app-border bg-app-surface text-app-text">
                      <option value="keep_newer">Keep Newer Timestamp on Conflicts</option>
                      <option value="skip_existing">Skip Existing Records Only</option>
                    </select>
                    <div className="flex gap-2 pt-1">
                      <button type="button" onClick={handleConfirmRestore} className="min-h-[38px] px-4 rounded-lg bg-app-accent hover:bg-app-accent-hover text-app-accent-fg font-semibold">
                        Confirm Merge Restore
                      </button>
                      <button type="button" onClick={() => setRestorePreview(null)} className="min-h-[38px] px-3 rounded-lg border border-app-border text-app-text">
                        Cancel
                      </button>
                    </div>
                  </>
                ) : (
                  <p className="text-rose-500 font-semibold">{restorePreview.validation.error}</p>
                )}
              </div>
            )}
          </div>
        </section>
      </div>
    </div>
  );
};

/* ---------------- SETTINGS & ABOUT ---------------- */
const SettingsAboutModule: React.FC<{onBack: () => void}> = ({onBack}) => {
  const {
    db,
    authUser,
    updateSettings,
    designLayout,
    setDesignLayout,
    showLayoutCompare,
    setShowLayoutCompare,
  } = useOps();
  const [techName, setTechName] = useState(db.settings.technicianName);
  const [bizName, setBizName] = useState(db.settings.businessName);
  const [savedNotice, setSavedNotice] = useState(false);

  const activePalette: ColorPaletteId = db.settings.colorPalette || 'sakinah';
  const isDark = db.settings.theme === 'dark';

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    await updateSettings({technicianName: techName.trim(), businessName: bizName.trim()});
    setSavedNotice(true);
    setTimeout(() => setSavedNotice(false), 2000);
  };

  return (
    <div className="space-y-6">
      <div className="flex items-center gap-3">
        <button type="button" onClick={onBack} aria-label="Back to More" className="lg:hidden min-h-[40px] min-w-[40px] flex items-center justify-center rounded-lg border border-app-border bg-app-surface hover:bg-app-surface-2 transition-colors">
          <ArrowLeft className="w-4 h-4" />
        </button>
        <div>
          <p className="font-kicker text-app-accent-text mb-1">Workspace Config</p>
          <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-app-text">Settings &amp; About Sakinah Systems</h1>
          <p className="text-xs text-app-soft mt-0.5">Cloud sync account, layout architecture, color palette, timezone &amp; PWA installation</p>
        </div>
      </div>

      <CloudSyncCard />

      {/* Layout Architecture Picker */}
      <section className={designLayout === 'tiles' ? 'ops-panel overflow-hidden' : 'border-t border-app-border pt-6'}>
        <div className={designLayout === 'tiles' ? 'px-5 py-3.5 border-b border-app-border bg-app-surface-2/35 flex flex-col sm:flex-row sm:items-center justify-between gap-3' : 'ops-rule-header flex-col sm:flex-row sm:items-center gap-3'}>
          <div className="flex items-start gap-2.5">
            <Columns2 className="w-4 h-4 text-app-accent-text mt-0.5 shrink-0" />
            <div>
              <h2 className="text-sm font-bold text-app-text">Layout Architecture</h2>
              <p className="text-xs text-app-soft">
                Compare open canvas, split-pane workbench, selective station grid, or original tiles anytime.
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => setShowLayoutCompare(!showLayoutCompare)}
            className="min-h-[34px] px-3 rounded-lg border border-app-border text-xs font-semibold hover:border-app-accent text-app-text self-start sm:self-auto whitespace-nowrap transition-colors"
          >
            {showLayoutCompare ? 'Hide Top Comparison Bar' : 'Show Top Comparison Bar'}
          </button>
        </div>

        <div className={designLayout === 'tiles' ? 'p-4 sm:p-5 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3' : 'py-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3'}>
          {DESIGN_LAYOUTS.map((opt) => {
            const selected = designLayout === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                aria-pressed={selected}
                onClick={() => setDesignLayout(opt.id)}
                className={`text-left rounded-xl border p-3.5 transition-all space-y-1.5 ${
                  selected
                    ? 'border-app-accent bg-app-accent/8 ring-1 ring-app-accent'
                    : 'border-app-border bg-transparent hover:border-app-soft'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-sm font-bold text-app-text truncate">{opt.name}</span>
                  {selected && (
                    <span className="inline-flex items-center gap-1 text-[11px] font-bold text-app-accent-text shrink-0">
                      <Check className="w-3.5 h-3.5" />
                      <span>Active</span>
                    </span>
                  )}
                </div>
                <p className="text-[11px] font-semibold text-app-accent-text">{opt.tagline}</p>
                <p className="text-[11px] text-app-soft leading-snug">{opt.description}</p>
              </button>
            );
          })}
        </div>
      </section>

      {/* Color Palette & Appearance Picker */}
      <section className={designLayout === 'tiles' ? 'ops-panel overflow-hidden' : 'border-t border-app-border pt-6'}>
        <div className={designLayout === 'tiles' ? 'px-5 py-3.5 border-b border-app-border bg-app-surface-2/35 flex flex-col sm:flex-row sm:items-center justify-between gap-3' : 'ops-rule-header flex-col sm:flex-row sm:items-center gap-3'}>
          <div className="flex items-start gap-2.5">
            <Palette className="w-4 h-4 text-app-accent-text mt-0.5 shrink-0" />
            <div>
              <h2 className="text-sm font-bold text-app-text">Color Palette &amp; Brightness</h2>
              <p className="text-xs text-app-soft">
                Pick a workspace palette for field tablets and desktops; syncs across your signed-in devices.
              </p>
            </div>
          </div>

          <div className="inline-flex rounded-lg border border-app-border bg-app-bg p-1 shrink-0 self-start sm:self-auto">
            <button
              type="button"
              onClick={() => updateSettings({theme: 'light'})}
              className={`min-h-[34px] px-3 rounded-md text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap transition-colors ${
                !isDark
                  ? 'bg-app-surface text-app-text shadow-sm'
                  : 'text-app-soft hover:text-app-text'
              }`}
            >
              <Sun className="w-3.5 h-3.5" />
              <span>Light Mode</span>
            </button>
            <button
              type="button"
              onClick={() => updateSettings({theme: 'dark'})}
              className={`min-h-[34px] px-3 rounded-md text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap transition-colors ${
                isDark
                  ? 'bg-app-surface text-app-text shadow-sm'
                  : 'text-app-soft hover:text-app-text'
              }`}
            >
              <Moon className="w-3.5 h-3.5" />
              <span>Dark Mode</span>
            </button>
          </div>
        </div>

        <div className={designLayout === 'tiles' ? 'p-4 sm:p-5 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3' : 'py-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3'}>
          {COLOR_PALETTES.map((pal) => {
            const selected = activePalette === pal.id;
            const swatches = isDark ? pal.darkSwatches : pal.lightSwatches;
            return (
              <button
                key={pal.id}
                type="button"
                aria-pressed={selected}
                onClick={() => updateSettings({colorPalette: pal.id})}
                className={`text-left rounded-xl border p-3.5 transition-all flex flex-col gap-3 ${
                  selected
                    ? 'border-app-accent bg-app-accent/8 ring-1 ring-app-accent'
                    : 'border-app-border bg-app-bg/70 hover:border-app-soft'
                }`}
              >
                {/* Miniature Layered UI Preview */}
                <div
                  className="h-14 w-full rounded-lg border border-black/15 dark:border-white/15 overflow-hidden flex shadow-inner"
                  style={{backgroundColor: swatches.bg}}
                >
                  {/* Mini Sidebar */}
                  <div
                    className="w-7 h-full border-r border-black/10 dark:border-white/10 p-1.5 flex flex-col gap-1"
                    style={{backgroundColor: swatches.surface}}
                  >
                    <span
                      className="w-full h-1.5 rounded-sm"
                      style={{backgroundColor: swatches.accent}}
                    />
                    <span className="w-3/4 h-1 rounded-sm opacity-30 bg-current" />
                    <span className="w-4/5 h-1 rounded-sm opacity-20 bg-current" />
                  </div>
                  {/* Mini Workspace Pane */}
                  <div className="flex-1 p-2 flex flex-col justify-between">
                    <div className="flex items-center justify-between gap-2">
                      <span
                        className="h-2.5 w-14 rounded-sm border border-black/10 dark:border-white/10"
                        style={{backgroundColor: swatches.surface}}
                      />
                      <span
                        className="h-2.5 w-6 rounded-sm"
                        style={{backgroundColor: swatches.accent}}
                      />
                    </div>
                    <div
                      className="h-4 w-full rounded border border-black/10 dark:border-white/10 flex items-center justify-between px-1.5"
                      style={{backgroundColor: swatches.surface}}
                    >
                      <span
                        className="h-1 w-8 rounded-full"
                        style={{backgroundColor: swatches.secondary}}
                      />
                      <span
                        className="h-1.5 w-4 rounded-sm"
                        style={{backgroundColor: swatches.accent}}
                      />
                    </div>
                  </div>
                </div>

                <div className="space-y-0.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sm font-bold text-app-text truncate">{pal.name}</span>
                    {selected && (
                      <span className="inline-flex items-center gap-1 text-[11px] font-bold text-app-accent-text shrink-0">
                        <Check className="w-3.5 h-3.5" />
                        <span>Active</span>
                      </span>
                    )}
                  </div>
                  <p className="text-[11px] text-app-soft leading-snug">{pal.subtitle}</p>
                </div>
              </button>
            );
          })}
        </div>
      </section>

      <div className={designLayout === 'tiles' ? 'grid grid-cols-1 lg:grid-cols-2 gap-5' : 'grid grid-cols-1 lg:grid-cols-2 gap-8 border-t border-app-border pt-6'}>
        <form onSubmit={handleSave} className={designLayout === 'tiles' ? 'ops-panel overflow-hidden' : ''}>
          <div className={designLayout === 'tiles' ? 'px-5 py-3 border-b border-app-border bg-app-surface-2/35' : 'ops-rule-header'}>
            <h2 className="text-sm font-bold text-app-text">Technician &amp; Workspace Preferences</h2>
          </div>
          <div className={designLayout === 'tiles' ? 'p-5 space-y-4' : 'py-4 space-y-4'}>
            <div>
              <label className="block text-xs font-semibold mb-1 text-app-text">Technician Name (for Work Orders &amp; PDFs)</label>
              <input type="text" value={techName} onChange={(e) => setTechName(e.target.value)} className="w-full min-h-[40px] px-3 rounded-lg border border-app-border bg-app-bg text-sm text-app-text" />
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1 text-app-text">Operations Brand Name</label>
              <input type="text" value={bizName} onChange={(e) => setBizName(e.target.value)} className="w-full min-h-[40px] px-3 rounded-lg border border-app-border bg-app-bg text-sm text-app-text" />
            </div>

            <div className="flex items-center justify-between pt-2">
              <span className="text-sm font-medium text-app-text">Brightness Mode</span>
              <button
                type="button"
                onClick={() =>
                  updateSettings({theme: isDark ? 'light' : 'dark'})
                }
                className="min-h-[38px] px-4 rounded-lg border border-app-border hover:bg-app-surface-2 inline-flex items-center gap-2 text-xs font-semibold text-app-text transition-colors"
              >
                {isDark ? <Moon className="w-4 h-4 text-app-accent-text" /> : <Sun className="w-4 h-4 text-app-accent-text" />}
                <span>{isDark ? 'Dark Mode' : 'Light Mode'}</span>
              </button>
            </div>

            <div className="flex items-center justify-between">
              <span className="text-sm font-medium text-app-text">Time Zone</span>
              <select
                value={db.settings.timeZone}
                onChange={(e) => updateSettings({timeZone: e.target.value})}
                className="min-h-[38px] px-3 rounded-lg border border-app-border bg-app-bg text-xs font-mono text-app-text"
              >
                <option value="America/New_York">America/New_York</option>
                <option value="America/Chicago">America/Chicago</option>
                <option value="America/Los_Angeles">America/Los_Angeles</option>
                <option value="UTC">UTC</option>
              </select>
            </div>

            <div className="flex items-center justify-between">
              <span className="text-sm font-medium text-app-text">Include App Context in Gemini Queries</span>
              <input
                type="checkbox"
                checked={db.settings.aiIncludeContext}
                onChange={(e) => updateSettings({aiIncludeContext: e.target.checked})}
                className="w-5 h-5 accent-app-accent"
              />
            </div>

            <div className="pt-2 flex items-center gap-3">
              <button type="submit" className="min-h-[40px] px-5 rounded-lg bg-app-accent hover:bg-app-accent-hover text-app-accent-fg text-sm font-semibold transition-colors">
                Save Preferences
              </button>
              {savedNotice && (
                <span className="text-xs font-semibold text-emerald-500">
                  {authUser ? 'Preferences saved & synced.' : 'Saved locally.'}
                </span>
              )}
            </div>
          </div>
        </form>

        {/* About Sakinah Systems */}
        <section className={designLayout === 'tiles' ? 'ops-panel p-6 space-y-4' : 'py-2 space-y-4'}>
          <SakinahWordmark size="lg" />
          <div className="space-y-2 text-sm text-app-muted">
            <p className="font-semibold text-app-text">
              Technology Operations Platform
            </p>
            <p>Clarity through technology.</p>
            <p className="font-kicker text-app-accent-text pt-1">
              Monitor · Diagnose · Resolve · Document
            </p>
          </div>
          <div className="pt-3 border-t border-app-border space-y-3">
            <PWAInstallButton />
            <p className="text-xs text-app-soft leading-relaxed">
              Offline-first IndexedDB local storage enabled. All records remain accessible on device without internet connectivity.
            </p>
          </div>
        </section>
      </div>
    </div>
  );
};
