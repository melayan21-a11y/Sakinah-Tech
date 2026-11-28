import React, {useState} from 'react';
import {
  ArrowLeft,
  BarChart3,
  BookOpen,
  Bot,
  Building2,
  CalendarClock,
  Check,
  DatabaseBackup,
  Download,
  FileText,
  Moon,
  Plus,
  QrCode,
  Settings,
  Sun,
  Trash2,
  Upload,
} from 'lucide-react';
import {PWAInstallButton} from '../components/PWAInstallButton';
import {SakinahWordmark} from '../components/SakinahLogo';
import {StatusLabel} from '../components/StatusText';
import {useOps} from '../context/OpsContext';
import type {
  AppDatabasePayload,
  DocumentCategory,
  MaintenanceFrequency,
  MoreSubView,
} from '../types/ops';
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
  const {moreSubView, setMoreSubView} = useOps();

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
    {id: 'settings', title: 'Settings & About', desc: 'Technician profile, theme, timezone & Sakinah Systems', icon: Settings},
  ];

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-xl sm:text-2xl font-bold">Operations Modules</h1>
        <p className="text-xs text-[#64787B] dark:text-[#9EB0B3]">
          Additional field tools, trending analytics, documentation & backup
        </p>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
        {menuCards.map((card) => {
          const Icon = card.icon;
          return (
            <button
              key={card.id}
              type="button"
              onClick={() => setMoreSubView(card.id)}
              className="text-left rounded-2xl border border-[#DFDDD4] dark:border-[#213F45] bg-white dark:bg-[#102326] p-4 hover:border-[#D8A842] transition-colors flex items-start gap-3.5 min-h-[76px]"
            >
              <div className="w-10 h-10 rounded-xl bg-[#D8A842]/15 text-[#D8A842] flex items-center justify-center shrink-0">
                <Icon className="w-5 h-5" />
              </div>
              <div>
                <h2 className="text-sm font-bold">{card.title}</h2>
                <p className="text-xs text-[#64787B] dark:text-[#9EB0B3] mt-0.5">{card.desc}</p>
              </div>
            </button>
          );
        })}
      </div>
    </div>
  );
};

/* ---------------- TECHNICIAN JOURNAL ---------------- */
const JournalModule: React.FC<{onBack: () => void}> = ({onBack}) => {
  const {db, activeClientId, saveJournalEntry} = useOps();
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
          className="lg:hidden min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl border border-[#DFDDD4] dark:border-[#213F45] bg-white dark:bg-[#102326]"
        >
          <ArrowLeft className="w-5 h-5" />
        </button>
        <div>
          <h1 className="text-xl font-bold">Technician Journal</h1>
          <p className="text-xs text-[#64787B] dark:text-[#9EB0B3]">
            Personal chronological discovery & onsite visit log
          </p>
        </div>
      </div>

      <form onSubmit={handleAdd} className="rounded-2xl border border-[#DFDDD4] dark:border-[#213F45] bg-white dark:bg-[#102326] p-4 space-y-3">
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          <input type="date" value={visitDate} onChange={(e) => setVisitDate(e.target.value)} className="min-h-[44px] px-3 rounded-xl border border-[#DFDDD4] dark:border-[#213F45] bg-[#F6F5F0] dark:bg-[#091819] text-sm" />
          <select value={visitType} onChange={(e) => setVisitType(e.target.value as typeof visitType)} className="min-h-[44px] px-3 rounded-xl border border-[#DFDDD4] dark:border-[#213F45] bg-[#F6F5F0] dark:bg-[#091819] text-sm">
            <option value="Onsite Discovery">Onsite Discovery</option>
            <option value="Onsite Support">Onsite Support</option>
            <option value="Inspection">Inspection</option>
            <option value="Remote Review">Remote Review</option>
          </select>
          <input type="time" value={arrivalTime} onChange={(e) => setArrivalTime(e.target.value)} aria-label="Arrival time" className="min-h-[44px] px-3 rounded-xl border border-[#DFDDD4] dark:border-[#213F45] bg-[#F6F5F0] dark:bg-[#091819] text-sm" />
          <input type="time" value={departureTime} onChange={(e) => setDepartureTime(e.target.value)} aria-label="Departure time" className="min-h-[44px] px-3 rounded-xl border border-[#DFDDD4] dark:border-[#213F45] bg-[#F6F5F0] dark:bg-[#091819] text-sm" />
        </div>
        <textarea rows={2} required value={generalActivities} onChange={(e) => setGeneralActivities(e.target.value)} placeholder="Activities & areas walked..." className="w-full p-3 rounded-xl border border-[#DFDDD4] dark:border-[#213F45] bg-[#F6F5F0] dark:bg-[#091819] text-sm" />
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <input type="text" value={observations} onChange={(e) => setObservations(e.target.value)} placeholder="Observations" className="min-h-[44px] px-3 rounded-xl border border-[#DFDDD4] dark:border-[#213F45] bg-[#F6F5F0] dark:bg-[#091819] text-sm" />
          <input type="text" value={followUp} onChange={(e) => setFollowUp(e.target.value)} placeholder="Follow-up needed" className="min-h-[44px] px-3 rounded-xl border border-[#DFDDD4] dark:border-[#213F45] bg-[#F6F5F0] dark:bg-[#091819] text-sm" />
        </div>
        <button type="submit" className="min-h-[44px] px-5 rounded-xl bg-[#D8A842] text-[#091819] text-sm font-semibold">
          Save Journal Entry
        </button>
      </form>

      <div className="rounded-2xl border border-[#DFDDD4] dark:border-[#213F45] bg-white dark:bg-[#102326] divide-y divide-[#DFDDD4] dark:divide-[#213F45]">
        {entries.length === 0 ? (
          <p className="p-6 text-sm text-center text-[#64787B] dark:text-[#9EB0B3]">
            No journal entries logged yet.
          </p>
        ) : (
          entries.map((entry) => (
            <div key={entry.id} className="p-4 space-y-1">
              <div className="flex items-center justify-between text-xs font-mono-tabular text-[#64787B] dark:text-[#9EB0B3]">
                <span>{entry.readableId} · {entry.visitType}</span>
                <span>{formatDateOnly(entry.visitDate, db.settings.timeZone, db.settings.dateFormat)}</span>
              </div>
              <p className="text-sm font-medium">{entry.generalActivities}</p>
              {entry.observations && <p className="text-xs text-[#526568] dark:text-[#9EB0B3]">Obs: {entry.observations}</p>}
              {entry.followUpRequirements && <p className="text-xs text-[#D8A842]">Follow-up: {entry.followUpRequirements}</p>}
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
  const {db, activeClientId, saveMaintenanceSchedule} = useOps();
  const [maintenanceType, setMaintenanceType] = useState('');
  const [assetId, setAssetId] = useState('');
  const [frequency, setFrequency] = useState<MaintenanceFrequency>('Monthly');
  const [nextDueDate, setNextDueDate] = useState(
    computeNextDueDate(new Date().toISOString().slice(0, 10), 'Monthly')
  );

  const clientAssets = db.assets.filter((a) => !a.archived && (!activeClientId || a.clientId === activeClientId));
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
        <button type="button" onClick={onBack} aria-label="Back to More" className="lg:hidden min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl border border-[#DFDDD4] dark:border-[#213F45] bg-white dark:bg-[#102326]">
          <ArrowLeft className="w-5 h-5" />
        </button>
        <div>
          <h1 className="text-xl font-bold">Preventive Maintenance</h1>
          <p className="text-xs text-[#64787B] dark:text-[#9EB0B3]">
            Recurring schedules & direct work-order creation
          </p>
        </div>
      </div>

      <form onSubmit={handleAdd} className="rounded-2xl border border-[#DFDDD4] dark:border-[#213F45] bg-white dark:bg-[#102326] p-4 grid grid-cols-1 sm:grid-cols-4 gap-3">
        <input type="text" required value={maintenanceType} onChange={(e) => setMaintenanceType(e.target.value)} placeholder="e.g. Clean PC dust filters & inspect USB" className="sm:col-span-2 min-h-[44px] px-3 rounded-xl border border-[#DFDDD4] dark:border-[#213F45] bg-[#F6F5F0] dark:bg-[#091819] text-sm" />
        <select value={assetId} onChange={(e) => setAssetId(e.target.value)} className="min-h-[44px] px-3 rounded-xl border border-[#DFDDD4] dark:border-[#213F45] bg-[#F6F5F0] dark:bg-[#091819] text-sm">
          <option value="">All / General</option>
          {clientAssets.map((a) => (
            <option key={a.id} value={a.id}>{a.readableId} — {a.name}</option>
          ))}
        </select>
        <div className="flex gap-2">
          <select
            value={frequency}
            onChange={(e) => {
              const f = e.target.value as MaintenanceFrequency;
              setFrequency(f);
              setNextDueDate(computeNextDueDate(new Date().toISOString().slice(0, 10), f));
            }}
            className="flex-1 min-h-[44px] px-2 rounded-xl border border-[#DFDDD4] dark:border-[#213F45] bg-[#F6F5F0] dark:bg-[#091819] text-xs"
          >
            {(['Weekly', 'Monthly', 'Quarterly', 'Semiannual', 'Annual'] as const).map((f) => (
              <option key={f} value={f}>{f}</option>
            ))}
          </select>
          <button type="submit" className="min-h-[44px] px-4 rounded-xl bg-[#D8A842] text-[#091819] text-sm font-semibold">
            Add
          </button>
        </div>
      </form>

      <div className="rounded-2xl border border-[#DFDDD4] dark:border-[#213F45] bg-white dark:bg-[#102326] divide-y divide-[#DFDDD4] dark:divide-[#213F45]">
        {schedules.length === 0 ? (
          <p className="p-6 text-sm text-center text-[#64787B] dark:text-[#9EB0B3]">No maintenance schedules yet.</p>
        ) : (
          schedules.map((m) => {
            const asset = db.assets.find((a) => a.id === m.assetId);
            const state = evaluateMaintenanceStatus(m);
            return (
              <div key={m.id} className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <p className="text-sm font-semibold">{m.maintenanceType}</p>
                  <p className="text-xs text-[#64787B] dark:text-[#9EB0B3] font-mono-tabular">
                    {m.readableId} · {asset?.name || 'General'} · {m.frequency} · Due {m.nextDueDate}
                  </p>
                </div>
                <div className="flex items-center gap-3">
                  <StatusLabel status={state} />
                  <button
                    type="button"
                    onClick={() => onCreateWoFromMaintenance(`PM: ${m.maintenanceType}`, m.assetId)}
                    className="min-h-[38px] px-3 rounded-xl border border-[#D8A842] text-[#D8A842] text-xs font-semibold"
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
  const {db, activeClientId, saveDocument, deleteDocument} = useOps();
  const [title, setTitle] = useState('');
  const [category, setCategory] = useState<DocumentCategory>('Manufacturer Manual');
  const [manufacturer, setManufacturer] = useState('');
  const [contentText, setContentText] = useState('');
  const [fileData, setFileData] = useState<{name: string; mime: string; url: string} | null>(null);

  const docs = db.documents.filter((d) => !d.archived && (!activeClientId || d.clientId === activeClientId));

  const handleFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const dataUrl = await compressImageFile(file);
    setFileData({name: file.name, mime: file.type, url: dataUrl});
  };

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return;
    await saveDocument({
      clientId: activeClientId || db.clients[0]?.id || '',
      assetId: '',
      incidentId: '',
      workOrderId: '',
      title: title.trim(),
      category,
      manufacturer: manufacturer.trim(),
      description: '',
      contentText: contentText.trim(),
      attachment: fileData
        ? {id: createUuid(), name: fileData.name, mimeType: fileData.mime, dataUrl: fileData.url, addedAt: new Date().toISOString()}
        : undefined,
      archived: false,
    });
    setTitle('');
    setManufacturer('');
    setContentText('');
    setFileData(null);
  };

  return (
    <div className="space-y-5">
      <div className="flex items-center gap-3">
        <button type="button" onClick={onBack} aria-label="Back to More" className="lg:hidden min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl border border-[#DFDDD4] dark:border-[#213F45] bg-white dark:bg-[#102326]">
          <ArrowLeft className="w-5 h-5" />
        </button>
        <div>
          <h1 className="text-xl font-bold">Technical Document Library</h1>
          <p className="text-xs text-[#64787B] dark:text-[#9EB0B3]">
            Manuals, support emails, config guides & warranty docs
          </p>
        </div>
      </div>

      <form onSubmit={handleAdd} className="rounded-2xl border border-[#DFDDD4] dark:border-[#213F45] bg-white dark:bg-[#102326] p-4 space-y-3">
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <input type="text" required value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Document title" className="min-h-[44px] px-3 rounded-xl border border-[#DFDDD4] dark:border-[#213F45] bg-[#F6F5F0] dark:bg-[#091819] text-sm" />
          <select value={category} onChange={(e) => setCategory(e.target.value as DocumentCategory)} className="min-h-[44px] px-3 rounded-xl border border-[#DFDDD4] dark:border-[#213F45] bg-[#F6F5F0] dark:bg-[#091819] text-sm">
            {(['Manufacturer Manual', 'Manufacturer Support Email', 'Troubleshooting Guide', 'Warranty Document', 'Configuration Guide', 'Photo / Screenshot', 'Other'] as const).map((c) => (
              <option key={c} value={c}>{c}</option>
            ))}
          </select>
          <input type="text" value={manufacturer} onChange={(e) => setManufacturer(e.target.value)} placeholder="Manufacturer" className="min-h-[44px] px-3 rounded-xl border border-[#DFDDD4] dark:border-[#213F45] bg-[#F6F5F0] dark:bg-[#091819] text-sm" />
        </div>
        <textarea rows={3} value={contentText} onChange={(e) => setContentText(e.target.value)} placeholder="Paste support email text, troubleshooting steps, or notes..." className="w-full p-3 rounded-xl border border-[#DFDDD4] dark:border-[#213F45] bg-[#F6F5F0] dark:bg-[#091819] text-sm" />
        <div className="flex flex-wrap items-center justify-between gap-2">
          <label className="min-h-[44px] px-4 rounded-xl border border-dashed border-[#DFDDD4] dark:border-[#213F45] inline-flex items-center gap-2 text-xs font-semibold cursor-pointer">
            <Upload className="w-4 h-4 text-[#D8A842]" />
            <span>{fileData ? fileData.name : 'Attach PDF / Image'}</span>
            <input type="file" onChange={handleFile} className="hidden" />
          </label>
          <button type="submit" className="min-h-[44px] px-5 rounded-xl bg-[#D8A842] text-[#091819] text-sm font-semibold">
            Save Document
          </button>
        </div>
      </form>

      <div className="space-y-3">
        {docs.map((doc) => (
          <div key={doc.id} className="rounded-2xl border border-[#DFDDD4] dark:border-[#213F45] bg-white dark:bg-[#102326] p-4 space-y-2">
            <div className="flex items-start justify-between gap-2">
              <div>
                <p className="text-xs font-mono-tabular text-[#64787B] dark:text-[#9EB0B3]">
                  {doc.readableId} · {doc.category}{doc.manufacturer ? ` · ${doc.manufacturer}` : ''}
                  {doc.isUnverifiedReference ? ' · Unverified Reference' : ''}
                </p>
                <h3 className="text-sm font-bold mt-0.5">{doc.title}</h3>
              </div>
              <button type="button" onClick={() => deleteDocument(doc.id)} aria-label={`Delete ${doc.title}`} className="min-h-[40px] min-w-[40px] flex items-center justify-center text-[#64787B] hover:text-rose-500">
                <Trash2 className="w-4 h-4" />
              </button>
            </div>
            {doc.contentText && <p className="text-xs whitespace-pre-wrap text-[#526568] dark:text-[#C4D0D2]">{doc.contentText}</p>}
            {doc.attachment && (
              <a href={doc.attachment.dataUrl} download={doc.attachment.name} className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#36A9E1]">
                <Download className="w-3.5 h-3.5" />
                <span>Download {doc.attachment.name}</span>
              </a>
            )}
          </div>
        ))}
      </div>
    </div>
  );
};

/* ---------------- CLIENTS MODULE ---------------- */
const ClientsModule: React.FC<{onBack: () => void}> = ({onBack}) => {
  const {db, saveClient, setActiveClientId} = useOps();
  const [businessName, setBusinessName] = useState('');
  const [category, setCategory] = useState('');
  const [city, setCity] = useState('');
  const [state, setState] = useState('');

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!businessName.trim()) return;
    const created = await saveClient({
      businessName: businessName.trim(),
      businessCategory: category.trim(),
      address: '',
      city: city.trim(),
      state: state.trim(),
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
    setState('');
  };

  return (
    <div className="space-y-5">
      <div className="flex items-center gap-3">
        <button type="button" onClick={onBack} aria-label="Back to More" className="lg:hidden min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl border border-[#DFDDD4] dark:border-[#213F45] bg-white dark:bg-[#102326]">
          <ArrowLeft className="w-5 h-5" />
        </button>
        <div>
          <h1 className="text-xl font-bold">Client Workspaces</h1>
          <p className="text-xs text-[#64787B] dark:text-[#9EB0B3]">Manage NXGN Entertainment and future client contracts</p>
        </div>
      </div>

      <form onSubmit={handleAdd} className="rounded-2xl border border-[#DFDDD4] dark:border-[#213F45] bg-white dark:bg-[#102326] p-4 grid grid-cols-1 sm:grid-cols-4 gap-3">
        <input type="text" required value={businessName} onChange={(e) => setBusinessName(e.target.value)} placeholder="Business name" className="min-h-[44px] px-3 rounded-xl border border-[#DFDDD4] dark:border-[#213F45] bg-[#F6F5F0] dark:bg-[#091819] text-sm" />
        <input type="text" value={category} onChange={(e) => setCategory(e.target.value)} placeholder="Category" className="min-h-[44px] px-3 rounded-xl border border-[#DFDDD4] dark:border-[#213F45] bg-[#F6F5F0] dark:bg-[#091819] text-sm" />
        <input type="text" value={city} onChange={(e) => setCity(e.target.value)} placeholder="City" className="min-h-[44px] px-3 rounded-xl border border-[#DFDDD4] dark:border-[#213F45] bg-[#F6F5F0] dark:bg-[#091819] text-sm" />
        <button type="submit" className="min-h-[44px] px-4 rounded-xl bg-[#D8A842] text-[#091819] text-sm font-semibold inline-flex items-center justify-center gap-1.5">
          <Plus className="w-4 h-4" />
          <span>Add Client</span>
        </button>
      </form>

      <div className="space-y-3">
        {db.clients.map((c) => (
          <div key={c.id} className="rounded-2xl border border-[#DFDDD4] dark:border-[#213F45] bg-white dark:bg-[#102326] p-4 flex items-center justify-between gap-3">
            <div>
              <p className="text-xs font-mono-tabular text-[#64787B] dark:text-[#9EB0B3]">{c.readableId} · {c.businessCategory}</p>
              <h3 className="text-base font-bold mt-0.5">{c.businessName}</h3>
              <p className="text-xs text-[#64787B] dark:text-[#9EB0B3]">{[c.city, c.state, c.country].filter(Boolean).join(', ')}</p>
              {c.notes && <p className="text-xs mt-1.5 text-[#526568] dark:text-[#9EB0B3]">{c.notes}</p>}
            </div>
            <button type="button" onClick={() => setActiveClientId(c.id)} className="min-h-[40px] px-3.5 rounded-xl border border-[#D8A842] text-[#D8A842] text-xs font-semibold shrink-0">
              Select
            </button>
          </div>
        ))}
      </div>
    </div>
  );
};

/* ---------------- BACKUP & EXPORT ---------------- */
const BackupExportModule: React.FC<{onBack: () => void}> = ({onBack}) => {
  const {db, activeClientId, restoreDatabase, openPdfPreview} = useOps();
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
    const assets = mergeCollectionSafely(db.assets, inc.assets || [], strategy);
    const incidents = mergeCollectionSafely(db.incidents, inc.incidents || [], strategy);
    const workOrders = mergeCollectionSafely(db.workOrders, inc.workOrders || [], strategy);
    const journals = mergeCollectionSafely(db.journalEntries, inc.journalEntries || [], strategy);
    const maintenance = mergeCollectionSafely(db.maintenanceSchedules, inc.maintenanceSchedules || [], strategy);
    const docs = mergeCollectionSafely(db.documents, inc.documents || [], strategy);

    await restoreDatabase({
      ...db,
      clients: clients.merged,
      assets: assets.merged,
      incidents: incidents.merged,
      workOrders: workOrders.merged,
      journalEntries: journals.merged,
      maintenanceSchedules: maintenance.merged,
      documents: docs.merged,
    });
    setRestoreFeedback(
      `Restore complete: +${assets.added} assets, +${incidents.added} issues, +${workOrders.added} work orders added.`
    );
    setRestorePreview(null);
  };

  const handleQrSheet = async () => {
    const client = db.clients.find((c) => c.id === activeClientId);
    const assets = db.assets.filter((a) => !a.archived && (!activeClientId || a.clientId === activeClientId));
    const blob = await generateQrLabelSheetPdf(assets, client?.businessName || 'Sakinah Ops', db.settings);
    openPdfPreview(blob, 'sakinah-ops-qr-labels.pdf', 'Printable Asset QR Label Sheet');
  };

  return (
    <div className="space-y-5">
      <div className="flex items-center gap-3">
        <button type="button" onClick={onBack} aria-label="Back to More" className="lg:hidden min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl border border-[#DFDDD4] dark:border-[#213F45] bg-white dark:bg-[#102326]">
          <ArrowLeft className="w-5 h-5" />
        </button>
        <div>
          <h1 className="text-xl font-bold">Data Portability, Backup & QR Labels</h1>
          <p className="text-xs text-[#64787B] dark:text-[#9EB0B3]">Export CSV/JSON backups and safely preview before restoring</p>
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <section className="rounded-2xl border border-[#DFDDD4] dark:border-[#213F45] bg-white dark:bg-[#102326] p-5 space-y-3">
          <h2 className="text-base font-bold">Export Data</h2>
          <div className="grid grid-cols-2 gap-2">
            <button type="button" onClick={() => exportFullJsonBackup(db)} className="col-span-2 min-h-[44px] px-4 rounded-xl bg-[#D8A842] text-[#091819] text-sm font-semibold inline-flex items-center justify-center gap-2">
              <Download className="w-4 h-4" />
              <span>Full JSON Database Backup</span>
            </button>
            <button type="button" onClick={() => exportAssetsCsv(db.assets)} className="min-h-[44px] px-3 rounded-xl border border-[#DFDDD4] dark:border-[#213F45] text-xs font-semibold">Assets CSV</button>
            <button type="button" onClick={() => exportIncidentsCsv(db.incidents)} className="min-h-[44px] px-3 rounded-xl border border-[#DFDDD4] dark:border-[#213F45] text-xs font-semibold">Issues CSV</button>
            <button type="button" onClick={() => exportWorkOrdersCsv(db.workOrders)} className="min-h-[44px] px-3 rounded-xl border border-[#DFDDD4] dark:border-[#213F45] text-xs font-semibold">Work Orders CSV</button>
            <button type="button" onClick={() => exportMaintenanceCsv(db.maintenanceSchedules)} className="min-h-[44px] px-3 rounded-xl border border-[#DFDDD4] dark:border-[#213F45] text-xs font-semibold">Maintenance CSV</button>
            <button type="button" onClick={handleQrSheet} className="col-span-2 min-h-[44px] px-4 rounded-xl border border-[#36A9E1] text-[#36A9E1] text-xs font-semibold inline-flex items-center justify-center gap-2">
              <QrCode className="w-4 h-4" />
              <span>Generate Printable QR Asset Labels PDF</span>
            </button>
          </div>
        </section>

        <section className="rounded-2xl border border-[#DFDDD4] dark:border-[#213F45] bg-white dark:bg-[#102326] p-5 space-y-3">
          <h2 className="text-base font-bold">Safe Restore from JSON Backup</h2>
          <p className="text-xs text-[#64787B] dark:text-[#9EB0B3]">
            Never overwrites newer local records silently. Preview counts and choose conflict handling before merging.
          </p>
          <label className="min-h-[44px] px-4 rounded-xl border border-dashed border-[#DFDDD4] dark:border-[#213F45] inline-flex items-center gap-2 text-xs font-semibold cursor-pointer">
            <Upload className="w-4 h-4 text-[#D8A842]" />
            <span>Select JSON Backup File</span>
            <input type="file" accept=".json,application/json" onChange={handleFileSelect} className="hidden" />
          </label>

          {restoreFeedback && (
            <div className="p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-xs font-semibold text-emerald-500 flex items-center gap-2">
              <Check className="w-4 h-4" />
              <span>{restoreFeedback}</span>
            </div>
          )}

          {restorePreview && (
            <div className="p-3 rounded-xl border border-[#D8A842]/40 bg-[#F6F5F0] dark:bg-[#091819] space-y-2 text-xs">
              {restorePreview.validation.valid && restorePreview.validation.summary ? (
                <>
                  <p className="font-bold">Backup Validated:</p>
                  <p className="font-mono-tabular">
                    {restorePreview.validation.summary.assets} assets · {restorePreview.validation.summary.incidents} issues · {restorePreview.validation.summary.workOrders} WOs
                  </p>
                  <select value={strategy} onChange={(e) => setStrategy(e.target.value as typeof strategy)} className="w-full min-h-[40px] px-2 rounded-lg border border-[#DFDDD4] dark:border-[#213F45] bg-white dark:bg-[#102326]">
                    <option value="keep_newer">Keep Newer Timestamp on Conflicts</option>
                    <option value="skip_existing">Skip Existing Records Only</option>
                  </select>
                  <div className="flex gap-2 pt-1">
                    <button type="button" onClick={handleConfirmRestore} className="min-h-[40px] px-4 rounded-lg bg-[#D8A842] text-[#091819] font-semibold">
                      Confirm Merge Restore
                    </button>
                    <button type="button" onClick={() => setRestorePreview(null)} className="min-h-[40px] px-3 rounded-lg border border-[#DFDDD4] dark:border-[#213F45]">
                      Cancel
                    </button>
                  </div>
                </>
              ) : (
                <p className="text-rose-500 font-semibold">{restorePreview.validation.error}</p>
              )}
            </div>
          )}
        </section>
      </div>
    </div>
  );
};

/* ---------------- SETTINGS & ABOUT ---------------- */
const SettingsAboutModule: React.FC<{onBack: () => void}> = ({onBack}) => {
  const {db, updateSettings} = useOps();
  const [techName, setTechName] = useState(db.settings.technicianName);
  const [bizName, setBizName] = useState(db.settings.businessName);
  const [savedNotice, setSavedNotice] = useState(false);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    await updateSettings({technicianName: techName.trim(), businessName: bizName.trim()});
    setSavedNotice(true);
    setTimeout(() => setSavedNotice(false), 2000);
  };

  return (
    <div className="space-y-6">
      <div className="flex items-center gap-3">
        <button type="button" onClick={onBack} aria-label="Back to More" className="lg:hidden min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl border border-[#DFDDD4] dark:border-[#213F45] bg-white dark:bg-[#102326]">
          <ArrowLeft className="w-5 h-5" />
        </button>
        <div>
          <h1 className="text-xl font-bold">Settings & About Sakinah Systems</h1>
          <p className="text-xs text-[#64787B] dark:text-[#9EB0B3]">Technician identity, theme, timezone & PWA installation</p>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <form onSubmit={handleSave} className="rounded-2xl border border-[#DFDDD4] dark:border-[#213F45] bg-white dark:bg-[#102326] p-5 space-y-4">
          <h2 className="text-base font-bold">Technician & Workspace Preferences</h2>
          <div>
            <label className="block text-xs font-semibold mb-1">Technician Name (for Work Orders & PDFs)</label>
            <input type="text" value={techName} onChange={(e) => setTechName(e.target.value)} className="w-full min-h-[44px] px-3 rounded-xl border border-[#DFDDD4] dark:border-[#213F45] bg-[#F6F5F0] dark:bg-[#091819] text-sm" />
          </div>
          <div>
            <label className="block text-xs font-semibold mb-1">Operations Brand Name</label>
            <input type="text" value={bizName} onChange={(e) => setBizName(e.target.value)} className="w-full min-h-[44px] px-3 rounded-xl border border-[#DFDDD4] dark:border-[#213F45] bg-[#F6F5F0] dark:bg-[#091819] text-sm" />
          </div>

          <div className="flex items-center justify-between pt-2">
            <span className="text-sm font-medium">Appearance Theme</span>
            <button
              type="button"
              onClick={() =>
                updateSettings({theme: db.settings.theme === 'dark' ? 'light' : 'dark'})
              }
              className="min-h-[44px] px-4 rounded-xl border border-[#DFDDD4] dark:border-[#213F45] inline-flex items-center gap-2 text-xs font-semibold"
            >
              {db.settings.theme === 'dark' ? <Moon className="w-4 h-4 text-[#D8A842]" /> : <Sun className="w-4 h-4 text-[#D8A842]" />}
              <span>{db.settings.theme === 'dark' ? 'Obsidian Dark' : 'Warm Pearl Light'}</span>
            </button>
          </div>

          <div className="flex items-center justify-between">
            <span className="text-sm font-medium">Time Zone</span>
            <select
              value={db.settings.timeZone}
              onChange={(e) => updateSettings({timeZone: e.target.value})}
              className="min-h-[40px] px-3 rounded-xl border border-[#DFDDD4] dark:border-[#213F45] bg-[#F6F5F0] dark:bg-[#091819] text-xs font-mono"
            >
              <option value="America/New_York">America/New_York</option>
              <option value="America/Chicago">America/Chicago</option>
              <option value="America/Los_Angeles">America/Los_Angeles</option>
              <option value="UTC">UTC</option>
            </select>
          </div>

          <div className="flex items-center justify-between">
            <span className="text-sm font-medium">Include App Context in Gemini Queries</span>
            <input
              type="checkbox"
              checked={db.settings.aiIncludeContext}
              onChange={(e) => updateSettings({aiIncludeContext: e.target.checked})}
              className="w-5 h-5 accent-[#D8A842]"
            />
          </div>

          <div className="pt-2 flex items-center gap-3">
            <button type="submit" className="min-h-[44px] px-5 rounded-xl bg-[#D8A842] text-[#091819] text-sm font-semibold">
              Save Preferences
            </button>
            {savedNotice && <span className="text-xs font-semibold text-emerald-500">Saved locally.</span>}
          </div>
        </form>

        {/* About Sakinah Systems */}
        <section className="rounded-2xl border border-[#DFDDD4] dark:border-[#213F45] bg-white dark:bg-[#102326] p-6 space-y-4">
          <SakinahWordmark size="lg" />
          <div className="space-y-2 text-sm text-[#526568] dark:text-[#C4D0D2]">
            <p className="font-semibold text-[#091819] dark:text-[#ECEAE2]">
              Technology Operations Platform
            </p>
            <p>Clarity through technology.</p>
            <p className="text-xs text-[#D8A842] font-semibold">
              Monitor. Diagnose. Resolve. Document.
            </p>
          </div>
          <div className="pt-3 border-t border-[#DFDDD4] dark:border-[#213F45] space-y-3">
            <PWAInstallButton />
            <p className="text-xs text-[#64787B] dark:text-[#9EB0B3]">
              Offline-first IndexedDB local storage enabled. All records remain accessible on device without internet connectivity.
            </p>
          </div>
        </section>
      </div>
    </div>
  );
};
