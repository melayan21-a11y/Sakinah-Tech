import React, {useMemo, useState} from 'react';
import {
  ArrowLeft,
  Building2,
  Camera,
  Cpu,
  Eye,
  LogOut,
  Mail,
  Moon,
  Phone,
  Plus,
  Search,
  Sun,
  Ticket,
  X,
} from 'lucide-react';
import {SakinahMark} from '../components/SakinahLogo';
import {StatusLabel} from '../components/StatusText';
import {useOps} from '../context/OpsContext';
import {
  buildPortalSitePayload,
  buildPortalTicketPayload,
} from '../db/portalSync';
import {
  INCIDENT_SEVERITIES,
  type AttachmentRef,
  type IncidentSeverity,
  type PortalSite,
  type PortalTicket,
} from '../types/ops';
import {compressImageFile, formatDateTime} from '../utils/exportHelpers';
import {createUuid} from '../utils/idGenerator';

type PortalTab = 'issues' | 'equipment';

export const ClientPortalView: React.FC = () => {
  const {
    db,
    authUser,
    syncState,
    signOutFromCloud,
    updateSettings,
    isClientPortalUser,
    portalInvites,
    portalSitesByClient,
    portalTickets,
    activePortalClientId,
    setActivePortalClientId,
    previewClientPortalId,
    setPreviewClientPortalId,
    submitClientPortalIssue,
  } = useOps();

  const isPreview = Boolean(previewClientPortalId) && !isClientPortalUser;
  const effectiveClientId = isPreview
    ? previewClientPortalId || ''
    : activePortalClientId || portalInvites[0]?.clientId || '';

  const [tab, setTab] = useState<PortalTab>('issues');
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'OPEN' | 'RESOLVED' | 'ALL'>('OPEN');
  const [assetSearch, setAssetSearch] = useState('');
  const [selectedTicketId, setSelectedTicketId] = useState<string | null>(null);

  // Report Issue Modal state
  const [showReportModal, setShowReportModal] = useState(false);
  const [title, setTitle] = useState('');
  const [assetId, setAssetId] = useState('');
  const [severity, setSeverity] = useState<IncidentSeverity>('Medium');
  const [symptoms, setSymptoms] = useState('');
  const [description, setDescription] = useState('');
  const [customerImpact, setCustomerImpact] = useState('');
  const [attachments, setAttachments] = useState<AttachmentRef[]>([]);
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState('');
  const [submitSuccess, setSubmitSuccess] = useState('');

  const availableSites = useMemo(() => {
    if (isPreview) {
      const c = db.clients.find((cl) => cl.id === effectiveClientId);
      return c ? [{clientId: c.id, clientName: c.businessName}] : [];
    }
    const map = new Map<string, string>();
    for (const inv of portalInvites) {
      if (inv.active && !map.has(inv.clientId)) {
        map.set(inv.clientId, portalSitesByClient[inv.clientId]?.businessName || inv.clientName);
      }
    }
    return Array.from(map.entries()).map(([clientId, clientName]) => ({clientId, clientName}));
  }, [db.clients, effectiveClientId, isPreview, portalInvites, portalSitesByClient]);

  const portalSite: PortalSite | null = useMemo(() => {
    if (!effectiveClientId) return null;
    if (isPreview) {
      const clientRec = db.clients.find((c) => c.id === effectiveClientId);
      if (!clientRec) return null;
      const base = buildPortalSitePayload({
        ownerId: authUser?.uid || 'preview',
        client: clientRec,
        assets: db.assets,
        settings: db.settings,
        authorizedEmails: [],
      });
      return {
        ...base,
        createdAt: clientRec.createdAt,
        updatedAt: clientRec.updatedAt,
      };
    }
    return portalSitesByClient[effectiveClientId] || null;
  }, [authUser?.uid, db.assets, db.clients, db.settings, effectiveClientId, isPreview, portalSitesByClient]);

  const siteTickets: PortalTicket[] = useMemo(() => {
    if (!effectiveClientId) return [];
    if (isPreview) {
      return db.incidents
        .filter((inc) => !inc.archived && inc.clientId === effectiveClientId)
        .map((inc) => {
          const payload = buildPortalTicketPayload({
            ownerId: authUser?.uid || 'preview',
            incident: inc,
            assets: db.assets,
            authorizedEmails: [],
          });
          return {
            ...payload,
            createdAt: inc.createdAt,
            updatedAt: inc.updatedAt,
          };
        })
        .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
    }
    return portalTickets
      .filter((t) => !t.archived && t.clientId === effectiveClientId)
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  }, [authUser?.uid, db.assets, db.incidents, effectiveClientId, isPreview, portalTickets]);

  const filteredTickets = useMemo(() => {
    const q = search.trim().toLowerCase();
    return siteTickets.filter((t) => {
      const isDone = t.status === 'Resolved' || t.status === 'Closed';
      if (statusFilter === 'OPEN' && isDone) return false;
      if (statusFilter === 'RESOLVED' && !isDone) return false;
      if (!q) return true;
      return (
        t.readableId.toLowerCase().includes(q) ||
        t.title.toLowerCase().includes(q) ||
        t.assetName.toLowerCase().includes(q) ||
        t.symptoms.toLowerCase().includes(q)
      );
    });
  }, [search, siteTickets, statusFilter]);

  const filteredEquipment = useMemo(() => {
    const assets = portalSite?.assets || [];
    const q = assetSearch.trim().toLowerCase();
    if (!q) return assets;
    return assets.filter(
      (a) =>
        a.name.toLowerCase().includes(q) ||
        a.readableId.toLowerCase().includes(q) ||
        a.category.toLowerCase().includes(q) ||
        a.stationName.toLowerCase().includes(q) ||
        a.location.toLowerCase().includes(q)
    );
  }, [assetSearch, portalSite?.assets]);

  const selectedTicket = selectedTicketId
    ? siteTickets.find((t) => t.id === selectedTicketId) || null
    : null;

  const summaryCounts = useMemo(() => {
    const open = siteTickets.filter(
      (t) => t.status === 'New' || t.status === 'Investigating' || t.status === 'Monitoring'
    ).length;
    const active = siteTickets.filter(
      (t) => t.status === 'Investigating' || t.status === 'Monitoring'
    ).length;
    const resolved = siteTickets.filter(
      (t) => t.status === 'Resolved' || t.status === 'Closed'
    ).length;
    const equipment = portalSite?.assets.length || 0;
    return {open, active, resolved, equipment};
  }, [portalSite?.assets.length, siteTickets]);

  const currentInvite = portalInvites.find((inv) => inv.clientId === effectiveClientId);
  const siteTitle = portalSite?.businessName || currentInvite?.clientName || 'Client Portal';
  const siteLocation = [portalSite?.city, portalSite?.state].filter(Boolean).join(', ');
  const providerName = portalSite?.technicianBusinessName || db.settings.businessName || 'Sakinah Systems';

  const openReportForm = (prefillAssetId = '') => {
    setTitle('');
    setAssetId(prefillAssetId);
    setSeverity('Medium');
    setSymptoms('');
    setDescription('');
    setCustomerImpact('');
    setAttachments([]);
    setSubmitError('');
    setShowReportModal(true);
  };

  const handlePhotoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files) return;
    const remainingSlots = Math.max(0, 5 - attachments.length);
    for (const file of Array.from(files).slice(0, remainingSlots)) {
      const dataUrl = await compressImageFile(file, 1000);
      setAttachments((prev) => [
        ...prev,
        {
          id: createUuid(),
          name: file.name,
          mimeType: file.type || 'image/jpeg',
          dataUrl,
          addedAt: new Date().toISOString(),
        },
      ]);
    }
    e.target.value = '';
  };

  const handleSubmitTicket = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) {
      setSubmitError('Please enter a short issue title.');
      return;
    }
    if (!effectiveClientId) {
      setSubmitError('No client site selected.');
      return;
    }
    setSubmitting(true);
    setSubmitError('');
    try {
      await submitClientPortalIssue({
        clientId: effectiveClientId,
        title: title.trim(),
        assetId,
        severity,
        symptoms: symptoms.trim(),
        description: description.trim(),
        customerImpact: customerImpact.trim(),
        attachments,
      });
      setShowReportModal(false);
      setTab('issues');
      setStatusFilter('OPEN');
      setSubmitSuccess('Issue submitted to your technician team.');
      setTimeout(() => setSubmitSuccess(''), 4000);
    } catch (err) {
      setSubmitError(err instanceof Error ? err.message : 'Unable to submit issue. Please try again.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen flex flex-col bg-app-bg text-app-text">
      {isPreview && (
        <div className="bg-app-accent text-app-accent-fg px-4 py-2 text-xs font-semibold flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <Eye className="w-4 h-4 shrink-0" />
            <span className="truncate">
              Technician Preview — Client Portal view for {siteTitle} (internal notes, network fields &amp; work orders hidden)
            </span>
          </div>
          <button
            type="button"
            onClick={() => setPreviewClientPortalId(null)}
            className="min-h-[32px] px-3 rounded-lg bg-app-surface text-app-text border border-app-border text-xs font-semibold shrink-0 whitespace-nowrap"
          >
            Exit Preview
          </button>
        </div>
      )}

      {/* 3-Zone Top Header */}
      <header className="sticky top-0 z-30 border-b border-app-border bg-app-bg/85 backdrop-blur-xl">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 h-14 sm:h-16 flex items-center justify-between gap-3">
          {/* Left: Brand & Site Identity */}
          <div className="flex items-center gap-3 min-w-0">
            <SakinahMark size={34} className="rounded-[10px] shrink-0 ring-1 ring-app-border" />
            <div className="min-w-0">
              <p className="font-display text-sm font-bold tracking-tight truncate">{siteTitle}</p>
              <p className="font-kicker text-app-soft truncate">
                Client Support Portal · {providerName}
              </p>
            </div>
          </div>

          {/* Center: Navigation Tabs (Desktop) */}
          <nav className="hidden md:flex items-center gap-1 rounded-lg border border-app-border bg-app-surface p-1">
            <button
              type="button"
              onClick={() => {
                setTab('issues');
                setSelectedTicketId(null);
              }}
              className={`min-h-[34px] px-4 rounded-md text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap transition-colors ${
                tab === 'issues'
                  ? 'bg-app-accent hover:bg-app-accent-hover text-app-accent-fg'
                  : 'text-app-muted hover:text-app-text'
              }`}
            >
              <Ticket className="w-3.5 h-3.5" />
              <span>Issues</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setTab('equipment');
                setSelectedTicketId(null);
              }}
              className={`min-h-[34px] px-4 rounded-md text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap transition-colors ${
                tab === 'equipment'
                  ? 'bg-app-accent hover:bg-app-accent-hover text-app-accent-fg'
                  : 'text-app-muted hover:text-app-text'
              }`}
            >
              <Cpu className="w-3.5 h-3.5" />
              <span>Equipment</span>
            </button>
          </nav>

          {/* Right: Multi-site Switcher + Theme + Report CTA + Sign Out */}
          <div className="flex items-center gap-2 shrink-0">
            {availableSites.length > 1 && !isPreview && (
              <select
                value={effectiveClientId}
                onChange={(e) => {
                  setActivePortalClientId(e.target.value);
                  setSelectedTicketId(null);
                }}
                aria-label="Select client site"
                className="hidden sm:block min-h-[36px] max-w-[180px] px-2.5 rounded-lg border border-app-border bg-app-surface text-xs font-semibold"
              >
                {availableSites.map((s) => (
                  <option key={s.clientId} value={s.clientId}>
                    {s.clientName}
                  </option>
                ))}
              </select>
            )}

            <button
              type="button"
              onClick={() => openReportForm('')}
              className="min-h-[36px] px-3.5 rounded-lg bg-app-accent hover:bg-app-accent-hover text-app-accent-fg text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors"
            >
              <Plus className="w-4 h-4" />
              <span>Report Issue</span>
            </button>

            <button
              type="button"
              onClick={() =>
                updateSettings({theme: db.settings.theme === 'dark' ? 'light' : 'dark'})
              }
              aria-label="Toggle theme"
              className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-lg border border-app-border bg-app-surface hover:bg-app-surface-2 transition-colors"
            >
              {db.settings.theme === 'dark' ? (
                <Sun className="w-4 h-4 text-app-accent-text" />
              ) : (
                <Moon className="w-4 h-4 text-app-muted" />
              )}
            </button>

            {!isPreview && authUser && (
              <button
                type="button"
                onClick={() => void signOutFromCloud()}
                aria-label="Sign out"
                title={`Signed in as ${authUser.email}`}
                className="min-h-[36px] px-3 rounded-lg border border-app-border bg-app-surface hover:bg-app-surface-2 text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Sign Out</span>
              </button>
            )}
          </div>
        </div>

        {/* Mobile Tab Switcher */}
        <div className="md:hidden px-4 pb-2.5 flex items-center gap-2">
          <button
            type="button"
            onClick={() => {
              setTab('issues');
              setSelectedTicketId(null);
            }}
            className={`flex-1 min-h-[38px] rounded-xl text-xs font-semibold inline-flex items-center justify-center gap-1.5 border ${
              tab === 'issues'
                ? 'bg-app-accent hover:bg-app-accent-hover text-app-accent-fg border-app-accent'
                : 'border-app-border bg-app-surface text-app-muted'
            }`}
          >
            <Ticket className="w-3.5 h-3.5" />
            <span>Issues</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setTab('equipment');
              setSelectedTicketId(null);
            }}
            className={`flex-1 min-h-[38px] rounded-xl text-xs font-semibold inline-flex items-center justify-center gap-1.5 border ${
              tab === 'equipment'
                ? 'bg-app-accent hover:bg-app-accent-hover text-app-accent-fg border-app-accent'
                : 'border-app-border bg-app-surface text-app-muted'
            }`}
          >
            <Cpu className="w-3.5 h-3.5" />
            <span>Equipment</span>
          </button>
        </div>
      </header>

      <main className="flex-1 max-w-6xl w-full mx-auto px-4 sm:px-6 py-6 space-y-5">
        {submitSuccess && (
          <div className="rounded-xl border border-emerald-500/35 bg-emerald-500/10 px-4 py-3 text-xs font-semibold text-emerald-700 dark:text-emerald-400">
            {submitSuccess}
          </div>
        )}

        {/* Site Context & Operational Summary Strip */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-xs text-app-soft">
            <Building2 className="w-4 h-4 text-app-accent-text shrink-0" />
            <span className="font-semibold text-app-text">{siteTitle}</span>
            {siteLocation && <span>· {siteLocation}</span>}
            {!isPreview && authUser?.email && <span>· Signed in as {authUser.email}</span>}
          </div>
          {!isPreview && syncState === 'syncing' && (
            <span className="text-xs text-app-info font-semibold">Syncing latest updates…</span>
          )}
        </div>

        <div className="ops-panel overflow-hidden">
          <div className="grid grid-cols-2 sm:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-app-border">
            <div className="p-4 sm:p-5">
              <p className="font-kicker text-app-soft">Open Issues</p>
              <p className="font-display text-2xl sm:text-3xl font-bold tabular-nums mt-2 tracking-tight">{summaryCounts.open}</p>
            </div>
            <div className="p-4 sm:p-5 border-l border-app-border sm:border-l-0">
              <p className="font-kicker text-app-soft">In Progress</p>
              <p className="font-display text-2xl sm:text-3xl font-bold tabular-nums mt-2 tracking-tight text-app-accent-text">{summaryCounts.active}</p>
            </div>
            <div className="p-4 sm:p-5">
              <p className="font-kicker text-app-soft">Resolved / Closed</p>
              <p className="font-display text-2xl sm:text-3xl font-bold tabular-nums mt-2 tracking-tight text-emerald-600 dark:text-emerald-400">
                {summaryCounts.resolved}
              </p>
            </div>
            <div className="p-4 sm:p-5 border-l border-app-border sm:border-l-0">
              <p className="font-kicker text-app-soft">Site Equipment</p>
              <p className="font-display text-2xl sm:text-3xl font-bold tabular-nums mt-2 tracking-tight text-app-info">{summaryCounts.equipment}</p>
            </div>
          </div>
        </div>

        {!portalSite && !isPreview ? (
          <div className="ops-panel p-8 text-center space-y-2">
            <p className="text-sm font-semibold">Loading your site workspace…</p>
            <p className="text-xs text-app-soft">
              If this takes longer than a few seconds, ask your technician to refresh your portal access.
            </p>
          </div>
        ) : selectedTicket ? (
          /* ---------------- TICKET DETAIL VIEW ---------------- */
          <div className="space-y-4">
            <button
              type="button"
              onClick={() => setSelectedTicketId(null)}
              className="min-h-[38px] px-3.5 rounded-lg border border-app-border bg-app-surface hover:bg-app-surface-2 text-xs sm:text-sm font-semibold inline-flex items-center gap-2 transition-colors"
            >
              <ArrowLeft className="w-4 h-4" />
              <span>Back to Issues</span>
            </button>

            <div className="ops-panel p-5 space-y-5">
              <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                <div>
                  <p className="text-xs font-mono-tabular text-app-soft">
                    {selectedTicket.readableId} · Reported{' '}
                    {formatDateTime(selectedTicket.createdAt, db.settings.timeZone, db.settings.dateFormat)}
                    {selectedTicket.reportedByName ? ` · By ${selectedTicket.reportedByName}` : ''}
                  </p>
                  <h1 className="text-xl font-bold mt-1 tracking-tight">{selectedTicket.title}</h1>
                  <p className="text-xs text-app-info font-semibold mt-1">
                    {selectedTicket.assetName ? `Equipment: ${selectedTicket.assetName}` : 'General Facility / Unassigned'}
                  </p>
                </div>
                <div className="flex items-center gap-4 shrink-0">
                  <StatusLabel status={selectedTicket.severity} />
                  <StatusLabel status={selectedTicket.status} />
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-4 border-t border-app-border">
                <div>
                  <p className="text-xs font-semibold text-app-soft">Observed Symptoms</p>
                  <p className="text-sm mt-1 whitespace-pre-wrap">{selectedTicket.symptoms || '—'}</p>
                </div>
                <div>
                  <p className="text-xs font-semibold text-app-soft">Description &amp; Impact</p>
                  <p className="text-sm mt-1 whitespace-pre-wrap">{selectedTicket.description || '—'}</p>
                  {selectedTicket.customerImpact && (
                    <p className="text-xs text-app-soft mt-2">
                      Operational Impact: {selectedTicket.customerImpact}
                    </p>
                  )}
                </div>
              </div>

              {selectedTicket.publicResolution && (
                <div className="rounded-xl border border-emerald-500/35 bg-emerald-500/5 p-4 space-y-1">
                  <p className="text-xs font-semibold text-emerald-700 dark:text-emerald-400">
                    Technician Update &amp; Resolution
                  </p>
                  <p className="text-sm whitespace-pre-wrap">{selectedTicket.publicResolution}</p>
                </div>
              )}

              {selectedTicket.attachments.length > 0 && (
                <div className="pt-4 border-t border-app-border">
                  <p className="text-xs font-semibold text-app-soft mb-2">
                    Attached Photos ({selectedTicket.attachments.length})
                  </p>
                  <div className="flex flex-wrap gap-2">
                    {selectedTicket.attachments.map((att) =>
                      att.dataUrl ? (
                        <img
                          key={att.id}
                          src={att.dataUrl}
                          alt={att.name}
                          className="w-24 h-24 object-cover rounded-xl border border-app-border"
                        />
                      ) : null
                    )}
                  </div>
                </div>
              )}

              {selectedTicket.publicTimeline.length > 0 && (
                <div className="pt-4 border-t border-app-border space-y-2.5">
                  <p className="text-xs font-semibold text-app-soft">Status History</p>
                  <div className="space-y-2.5">
                    {selectedTicket.publicTimeline.map((entry) => (
                      <div key={entry.id} className="text-xs space-y-0.5">
                        <div className="flex flex-wrap items-center gap-2">
                          <StatusLabel status={entry.status} />
                          <span className="font-mono-tabular text-app-soft">
                            {formatDateTime(entry.timestamp, db.settings.timeZone, db.settings.dateFormat)}
                          </span>
                        </div>
                        {entry.note && (
                          <p className="text-app-muted pl-5">{entry.note}</p>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </div>
        ) : tab === 'issues' ? (
          /* ---------------- ISSUES LIST TAB ---------------- */
          <div className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="relative sm:col-span-2">
                <Search className="w-4 h-4 text-app-soft absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search issues by ID, title, or equipment..."
                  aria-label="Search portal issues"
                  className="w-full min-h-[40px] pl-9 pr-3 rounded-lg border border-app-border bg-app-surface text-sm"
                />
              </div>
              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value as typeof statusFilter)}
                aria-label="Filter issues by status"
                className="min-h-[40px] px-3 rounded-lg border border-app-border bg-app-surface text-sm"
              >
                <option value="OPEN">Open Issues</option>
                <option value="RESOLVED">Resolved &amp; Closed</option>
                <option value="ALL">All Issues</option>
              </select>
            </div>

            {filteredTickets.length === 0 ? (
              <div className="ops-panel p-10 text-center space-y-3">
                <p className="text-sm text-app-soft">
                  No issues match this filter.
                </p>
                <button
                  type="button"
                  onClick={() => openReportForm('')}
                  className="min-h-[38px] px-4 rounded-lg bg-app-accent hover:bg-app-accent-hover text-app-accent-fg text-xs font-semibold inline-flex items-center gap-1.5"
                >
                  <Plus className="w-4 h-4" />
                  <span>Report an Issue</span>
                </button>
              </div>
            ) : (
              <div className="ops-panel overflow-hidden divide-y divide-app-border">
                {filteredTickets.map((ticket) => (
                  <button
                    key={ticket.id}
                    type="button"
                    onClick={() => setSelectedTicketId(ticket.id)}
                    className="group w-full min-h-[64px] px-4 sm:px-5 py-3.5 flex items-start justify-between gap-3 text-left hover:bg-app-surface-2/40 transition-colors"
                  >
                    <div className="min-w-0">
                      <p className="text-sm font-semibold truncate group-hover:text-app-accent-text transition-colors">{ticket.title}</p>
                      <p className="text-xs text-app-soft mt-1 font-mono-tabular truncate">
                        {ticket.readableId} · {ticket.assetName || 'General Facility'} ·{' '}
                        {formatDateTime(ticket.createdAt, db.settings.timeZone, db.settings.dateFormat)}
                      </p>
                      {ticket.publicResolution && (
                        <p className="text-xs text-emerald-600 dark:text-emerald-400 mt-1 truncate">
                          Resolution: {ticket.publicResolution}
                        </p>
                      )}
                    </div>
                    <div className="shrink-0 flex flex-col items-end gap-1">
                      <StatusLabel status={ticket.severity} />
                      <StatusLabel status={ticket.status} />
                    </div>
                  </button>
                ))}
              </div>
            )}
          </div>
        ) : (
          /* ---------------- EQUIPMENT TAB ---------------- */
          <div className="space-y-4">
            <div className="relative">
              <Search className="w-4 h-4 text-app-soft absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={assetSearch}
                onChange={(e) => setAssetSearch(e.target.value)}
                placeholder="Search equipment by name, ID, station, or area..."
                aria-label="Search site equipment"
                className="w-full min-h-[40px] pl-9 pr-3 rounded-lg border border-app-border bg-app-surface text-sm"
              />
            </div>

            {filteredEquipment.length === 0 ? (
              <div className="ops-panel p-10 text-center">
                <p className="text-sm text-app-soft">
                  No equipment matches your search.
                </p>
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {filteredEquipment.map((asset) => (
                  <div
                    key={asset.id}
                    className="ops-panel p-4 flex items-start justify-between gap-3"
                  >
                    <div className="min-w-0 space-y-1">
                      <p className="text-xs font-mono-tabular text-app-soft">
                        {asset.readableId} · {asset.category}
                      </p>
                      <h3 className="text-sm font-bold truncate">{asset.name}</h3>
                      <p className="text-xs text-app-soft truncate">
                        {[asset.stationName, asset.location].filter(Boolean).join(' · ') || 'Site Equipment'}
                      </p>
                      <div className="pt-1">
                        <StatusLabel status={asset.status} />
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => openReportForm(asset.id)}
                      className="min-h-[36px] px-3 rounded-lg border border-app-accent/40 bg-app-accent/10 text-app-accent-text text-xs font-semibold whitespace-nowrap shrink-0 hover:bg-app-accent/15 transition-colors"
                    >
                      Report Issue
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </main>

      {/* Support Contact Footer */}
      {(portalSite?.technicianContactEmail || portalSite?.technicianContactPhone) && (
        <footer className="border-t border-app-border bg-app-surface/70">
          <div className="max-w-6xl mx-auto px-4 sm:px-6 py-4 flex flex-wrap items-center justify-between gap-3 text-xs text-app-soft">
            <span>Support provided by {providerName}</span>
            <div className="flex flex-wrap items-center gap-4">
              {portalSite.technicianContactEmail && (
                <a
                  href={`mailto:${portalSite.technicianContactEmail}`}
                  className="inline-flex items-center gap-1.5 hover:text-app-accent-text"
                >
                  <Mail className="w-3.5 h-3.5" />
                  <span>{portalSite.technicianContactEmail}</span>
                </a>
              )}
              {portalSite.technicianContactPhone && (
                <a
                  href={`tel:${portalSite.technicianContactPhone}`}
                  className="inline-flex items-center gap-1.5 hover:text-app-accent-text"
                >
                  <Phone className="w-3.5 h-3.5" />
                  <span>{portalSite.technicianContactPhone}</span>
                </a>
              )}
            </div>
          </div>
        </footer>
      )}

      {/* Report Issue Modal */}
      {showReportModal && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/70 backdrop-blur-md sm:p-4">
          <div className="w-full sm:max-w-xl max-h-[92vh] rounded-t-2xl sm:rounded-xl bg-app-surface border border-app-border flex flex-col overflow-hidden shadow-2xl">
            <div className="px-5 py-3.5 border-b border-app-border bg-app-surface-2/40 flex items-center justify-between">
              <h2 className="text-base font-bold">Report Issue — {siteTitle}</h2>
              <button
                type="button"
                onClick={() => setShowReportModal(false)}
                aria-label="Close report issue form"
                className="min-h-[38px] min-w-[38px] flex items-center justify-center rounded-lg text-app-soft hover:text-app-text hover:bg-app-surface-2"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSubmitTicket} className="flex-1 overflow-y-auto p-5 space-y-4">
              {submitError && (
                <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/30 text-xs font-semibold text-rose-500">
                  {submitError}
                </div>
              )}

              <div>
                <label className="block text-xs font-semibold mb-1">Issue Title *</label>
                <input
                  type="text"
                  required
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="Short summary (e.g. Bay 2 VR headset not tracking)"
                  className="w-full min-h-[44px] px-3 rounded-xl border border-app-border bg-app-bg text-sm"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold mb-1">Affected Equipment</label>
                  <select
                    value={assetId}
                    onChange={(e) => setAssetId(e.target.value)}
                    className="w-full min-h-[44px] px-3 rounded-xl border border-app-border bg-app-bg text-sm"
                  >
                    <option value="">Unassigned / General Facility</option>
                    {(portalSite?.assets || []).map((a) => (
                      <option key={a.id} value={a.id}>
                        {a.readableId} — {a.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold mb-1">Urgency / Severity</label>
                  <select
                    value={severity}
                    onChange={(e) => setSeverity(e.target.value as IncidentSeverity)}
                    className="w-full min-h-[44px] px-3 rounded-xl border border-app-border bg-app-bg text-sm"
                  >
                    {INCIDENT_SEVERITIES.map((s) => (
                      <option key={s} value={s}>
                        {s}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold mb-1">What Are You Seeing? (Symptoms)</label>
                <textarea
                  rows={2}
                  value={symptoms}
                  onChange={(e) => setSymptoms(e.target.value)}
                  placeholder="Error message on screen, blinking light, audio cut out..."
                  className="w-full p-3 rounded-xl border border-app-border bg-app-bg text-sm"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold mb-1">Additional Details</label>
                <textarea
                  rows={2}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="When did it start or what happened right before?"
                  className="w-full p-3 rounded-xl border border-app-border bg-app-bg text-sm"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold mb-1">Impact on Operations</label>
                <input
                  type="text"
                  value={customerImpact}
                  onChange={(e) => setCustomerImpact(e.target.value)}
                  placeholder="e.g. Station down for guests, workaround in place..."
                  className="w-full min-h-[44px] px-3 rounded-xl border border-app-border bg-app-bg text-sm"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold mb-1.5">Photos (optional, max 5)</label>
                <div className="flex flex-wrap gap-2">
                  <label className="min-h-[44px] px-4 py-2 rounded-xl border border-dashed border-app-border inline-flex items-center gap-2 text-xs font-semibold cursor-pointer hover:border-app-accent">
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
                  <label className="min-h-[44px] px-4 py-2 rounded-xl border border-dashed border-app-border inline-flex items-center gap-2 text-xs font-semibold cursor-pointer hover:border-app-accent">
                    <span>Upload Photos</span>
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

              <div className="pt-3 border-t border-app-border flex justify-end gap-2">
                <button
                  type="button"
                  disabled={submitting}
                  onClick={() => setShowReportModal(false)}
                  className="min-h-[44px] px-4 rounded-xl border border-app-border text-sm"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="min-h-[44px] px-5 rounded-xl bg-app-accent hover:bg-app-accent-hover text-app-accent-fg text-sm font-semibold disabled:opacity-60"
                >
                  {submitting ? 'Submitting…' : 'Submit Issue'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
