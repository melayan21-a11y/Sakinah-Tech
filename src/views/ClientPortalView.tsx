import React, {useMemo, useState} from 'react';
import {
  ArrowLeft,
  Building2,
  Camera,
  ChevronDown,
  ChevronUp,
  Cpu,
  Eye,
  Loader2,
  LogIn,
  LogOut,
  Mail,
  MapPin,
  Moon,
  Phone,
  Plus,
  Search,
  ShieldCheck,
  Sun,
  Ticket,
  Trash2,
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
  ASSET_CATEGORIES,
  type AssetCategory,
  type AttachmentRef,
  type IncidentSeverity,
  type PortalAssetSummary,
  type PortalSite,
  type PortalTicket,
} from '../types/ops';
import {compressImageFile, formatDateTime} from '../utils/exportHelpers';
import {createUuid} from '../utils/idGenerator';
import {
  buildPortalStationGroups,
  formatPortalAssetOptionLabel,
  getPortalAssetStationLabel,
  resolvePortalStationKeyForAsset,
} from '../utils/stationGrouping';

type PortalTab = 'issues' | 'equipment';

const PORTAL_URGENCY_OPTIONS: Array<{
  value: IncidentSeverity;
  label: string;
  hint: string;
}> = [
  {value: 'Low', label: 'Low', hint: 'Minor issue'},
  {value: 'Medium', label: 'Normal', hint: 'Needs attention'},
  {value: 'High', label: 'Urgent', hint: 'Affecting guests'},
  {value: 'Critical', label: 'Critical', hint: 'Station down'},
];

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
    addClientPortalAsset,
    removeClientPortalAsset,
  } = useOps();

  const isPreview = Boolean(previewClientPortalId) && !isClientPortalUser;
  const effectiveClientId = isPreview
    ? previewClientPortalId || ''
    : activePortalClientId || portalInvites[0]?.clientId || '';

  const [tab, setTab] = useState<PortalTab>('issues');
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'OPEN' | 'RESOLVED' | 'ALL'>('OPEN');
  const [issueStationFilter, setIssueStationFilter] = useState('ALL');
  const [assetSearch, setAssetSearch] = useState('');
  const [equipmentStationFilter, setEquipmentStationFilter] = useState('ALL');
  const [selectedTicketId, setSelectedTicketId] = useState<string | null>(null);

  // Report Issue Modal state
  const [showReportModal, setShowReportModal] = useState(false);
  const [title, setTitle] = useState('');
  const [reportStationKey, setReportStationKey] = useState('ALL');
  const [assetId, setAssetId] = useState('');
  const [severity, setSeverity] = useState<IncidentSeverity>('Medium');
  const [symptoms, setSymptoms] = useState('');
  const [description, setDescription] = useState('');
  const [customerImpact, setCustomerImpact] = useState('');
  const [showExtraDetails, setShowExtraDetails] = useState(false);
  const [attachments, setAttachments] = useState<AttachmentRef[]>([]);
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState('');
  const [submitSuccess, setSubmitSuccess] = useState('');

  // Add / Remove Equipment state
  const [showAddAssetModal, setShowAddAssetModal] = useState(false);
  const [newAssetName, setNewAssetName] = useState('');
  const [newAssetCategory, setNewAssetCategory] = useState<AssetCategory>('Gaming PCs');
  const [newAssetStationChoice, setNewAssetStationChoice] = useState('__NONE__');
  const [newAssetCustomStation, setNewAssetCustomStation] = useState('');
  const [newAssetLocation, setNewAssetLocation] = useState('');
  const [savingAsset, setSavingAsset] = useState(false);
  const [assetFormError, setAssetFormError] = useState('');
  const [confirmRemoveAssetId, setConfirmRemoveAssetId] = useState<string | null>(null);
  const [removingAssetId, setRemovingAssetId] = useState<string | null>(null);
  const [equipmentError, setEquipmentError] = useState('');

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

  const siteAssets: PortalAssetSummary[] = useMemo(
    () => portalSite?.assets || [],
    [portalSite?.assets]
  );

  const stationGroups = useMemo(
    () => buildPortalStationGroups(siteAssets),
    [siteAssets]
  );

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
      const ticketStationKey = resolvePortalStationKeyForAsset(siteAssets, t.assetId);
      if (issueStationFilter !== 'ALL' && ticketStationKey !== issueStationFilter) {
        return false;
      }
      if (!q) return true;
      const stationLabel = getPortalAssetStationLabel(siteAssets, t.assetId).toLowerCase();
      return (
        t.readableId.toLowerCase().includes(q) ||
        t.title.toLowerCase().includes(q) ||
        t.assetName.toLowerCase().includes(q) ||
        stationLabel.includes(q) ||
        t.symptoms.toLowerCase().includes(q)
      );
    });
  }, [issueStationFilter, search, siteAssets, siteTickets, statusFilter]);

  const filteredEquipmentGroups = useMemo(() => {
    const q = assetSearch.trim().toLowerCase();
    const matchesSearch = (a: PortalAssetSummary) => {
      if (!q) return true;
      return (
        a.name.toLowerCase().includes(q) ||
        a.readableId.toLowerCase().includes(q) ||
        a.category.toLowerCase().includes(q) ||
        a.stationName.toLowerCase().includes(q) ||
        a.location.toLowerCase().includes(q)
      );
    };

    const stations = stationGroups.stationsList
      .filter((grp) => equipmentStationFilter === 'ALL' || grp.key === equipmentStationFilter)
      .map((grp) => ({
        ...grp,
        assets: grp.assets.filter(matchesSearch),
      }))
      .filter((grp) => grp.assets.length > 0);

    const other =
      equipmentStationFilter === 'ALL' || equipmentStationFilter === 'UNASSIGNED'
        ? stationGroups.otherAssets.filter(matchesSearch)
        : [];

    return {
      stations,
      other,
      totalMatches: stations.reduce((sum, g) => sum + g.assets.length, 0) + other.length,
    };
  }, [assetSearch, equipmentStationFilter, stationGroups]);

  const reportFilteredAssets = useMemo(() => {
    if (reportStationKey === 'ALL') return stationGroups.allAssets;
    if (reportStationKey === 'UNASSIGNED') return stationGroups.otherAssets;
    return (
      stationGroups.stationsList.find((g) => g.key === reportStationKey)?.assets ?? []
    );
  }, [reportStationKey, stationGroups]);

  const selectedReportStationName =
    reportStationKey !== 'ALL' && reportStationKey !== 'UNASSIGNED'
      ? stationGroups.stationsList.find((g) => g.key === reportStationKey)?.label || 'Area'
      : '';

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
    const equipment = siteAssets.length;
    return {open, active, resolved, equipment};
  }, [siteAssets.length, siteTickets]);

  const currentInvite = portalInvites.find((inv) => inv.clientId === effectiveClientId);
  const siteTitle = portalSite?.businessName || currentInvite?.clientName || 'Client Portal';
  const siteLocation = [portalSite?.city, portalSite?.state].filter(Boolean).join(', ');
  const providerName =
    portalSite?.technicianBusinessName || db.settings.businessName || 'Sakinah Tech';

  const openReportForm = (prefillAssetId = '', prefillStationKey = '') => {
    const initialStationKey = prefillStationKey
      ? prefillStationKey
      : prefillAssetId
        ? resolvePortalStationKeyForAsset(siteAssets, prefillAssetId)
        : 'ALL';

    setTitle('');
    setReportStationKey(initialStationKey);
    setAssetId(prefillAssetId);
    setSeverity('Medium');
    setSymptoms('');
    setDescription('');
    setCustomerImpact('');
    setShowExtraDetails(false);
    setAttachments([]);
    setSubmitError('');
    setShowReportModal(true);
  };

  const handleReportStationChange = (nextKey: string) => {
    setReportStationKey(nextKey);
    if (nextKey === 'ALL') return;
    const targetAssets =
      nextKey === 'UNASSIGNED'
        ? stationGroups.otherAssets
        : stationGroups.stationsList.find((g) => g.key === nextKey)?.assets ?? [];
    if (assetId && !targetAssets.some((a) => a.id === assetId)) {
      setAssetId('');
    }
  };

  const handleReportAssetChange = (nextAssetId: string) => {
    setAssetId(nextAssetId);
    if (nextAssetId && reportStationKey === 'ALL') {
      setReportStationKey(resolvePortalStationKeyForAsset(siteAssets, nextAssetId));
    }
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
      setSubmitError("Please tell us briefly what's happening.");
      return;
    }
    if (!effectiveClientId) {
      setSubmitError('No location selected.');
      return;
    }
    const stationNotePrefix =
      !assetId && selectedReportStationName ? `Area: ${selectedReportStationName}` : '';
    const finalDescription = [stationNotePrefix, description.trim()]
      .filter(Boolean)
      .join('\n\n');

    setSubmitting(true);
    setSubmitError('');
    try {
      await submitClientPortalIssue({
        clientId: effectiveClientId,
        title: title.trim(),
        assetId,
        severity,
        symptoms: symptoms.trim(),
        description: finalDescription,
        customerImpact: customerImpact.trim(),
        attachments,
      });
      setShowReportModal(false);
      setTab('issues');
      setStatusFilter('OPEN');
      setIssueStationFilter('ALL');
      setSelectedTicketId(null);
      setSubmitSuccess('Your request has been sent to the support team.');
      setTimeout(() => setSubmitSuccess(''), 4000);
    } catch (err) {
      setSubmitError(
        err instanceof Error ? err.message : 'Unable to send your request. Please try again.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  const openAddAssetForm = (prefillStationLabel = '') => {
    setNewAssetName('');
    setNewAssetCategory('Gaming PCs');
    setNewAssetStationChoice(prefillStationLabel || '__NONE__');
    setNewAssetCustomStation('');
    setNewAssetLocation('');
    setAssetFormError('');
    setEquipmentError('');
    setShowAddAssetModal(true);
  };

  const handleAddAssetSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = newAssetName.trim();
    if (!cleanName) {
      setAssetFormError('Please enter a name for the equipment.');
      return;
    }
    if (!effectiveClientId) {
      setAssetFormError('No location selected.');
      return;
    }
    let resolvedStationName = '';
    if (newAssetStationChoice === '__NEW__') {
      resolvedStationName = newAssetCustomStation.trim();
      if (!resolvedStationName) {
        setAssetFormError('Please enter a name for the new station or area.');
        return;
      }
    } else if (newAssetStationChoice !== '__NONE__') {
      resolvedStationName = newAssetStationChoice;
    }

    setSavingAsset(true);
    setAssetFormError('');
    try {
      await addClientPortalAsset({
        clientId: effectiveClientId,
        name: cleanName,
        category: newAssetCategory,
        stationName: resolvedStationName,
        location: newAssetLocation.trim(),
      });
      setShowAddAssetModal(false);
      setTab('equipment');
      setEquipmentStationFilter('ALL');
      setAssetSearch('');
      setConfirmRemoveAssetId(null);
      setSubmitSuccess(`${cleanName} added to ${siteTitle}.`);
      setTimeout(() => setSubmitSuccess(''), 4000);
    } catch (err) {
      setAssetFormError(
        err instanceof Error ? err.message : 'Unable to add equipment. Please try again.'
      );
    } finally {
      setSavingAsset(false);
    }
  };

  const handleConfirmRemoveAsset = async (asset: PortalAssetSummary) => {
    if (!effectiveClientId) return;
    setRemovingAssetId(asset.id);
    setEquipmentError('');
    try {
      await removeClientPortalAsset({
        clientId: effectiveClientId,
        assetId: asset.id,
      });
      setConfirmRemoveAssetId(null);
      setSubmitSuccess(`${asset.name} removed from ${siteTitle}.`);
      setTimeout(() => setSubmitSuccess(''), 4000);
    } catch (err) {
      setEquipmentError(
        err instanceof Error ? err.message : 'Unable to remove equipment. Please try again.'
      );
    } finally {
      setRemovingAssetId(null);
    }
  };

  return (
    <div className="min-h-screen flex flex-col bg-app-bg text-app-text">
      {isPreview && (
        <div className="bg-app-accent text-app-accent-fg px-4 py-2 text-xs font-semibold flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <Eye className="w-4 h-4 shrink-0" />
            <span className="truncate">
              Previewing Client Portal for {siteTitle} (internal tech notes hidden)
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
                Support Portal · {providerName}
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

          {/* Right: Multi-site Switcher + Report CTA + Theme + Sign Out */}
          <div className="flex items-center gap-2 shrink-0">
            {availableSites.length > 1 && !isPreview && (
              <select
                value={effectiveClientId}
                onChange={(e) => {
                  setActivePortalClientId(e.target.value);
                  setSelectedTicketId(null);
                  setIssueStationFilter('ALL');
                  setEquipmentStationFilter('ALL');
                }}
                aria-label="Select location"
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
              onClick={() => openAddAssetForm('')}
              className="hidden sm:inline-flex min-h-[36px] px-3 rounded-lg border border-app-border bg-app-surface hover:border-app-accent text-xs font-semibold items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Add Equipment</span>
            </button>

            <button
              type="button"
              onClick={() => openReportForm('', '')}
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

        {/* Mobile Multi-Site Switcher */}
        {availableSites.length > 1 && !isPreview && (
          <div className="sm:hidden">
            <select
              value={effectiveClientId}
              onChange={(e) => {
                setActivePortalClientId(e.target.value);
                setSelectedTicketId(null);
                setIssueStationFilter('ALL');
                setEquipmentStationFilter('ALL');
              }}
              aria-label="Switch location"
              className="w-full min-h-[40px] px-3 rounded-lg border border-app-border bg-app-surface text-sm font-semibold"
            >
              {availableSites.map((s) => (
                <option key={s.clientId} value={s.clientId}>
                  Location: {s.clientName}
                </option>
              ))}
            </select>
          </div>
        )}

        {/* Site Context & Operational Summary Strip */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2 text-xs text-app-soft">
            <Building2 className="w-4 h-4 text-app-accent-text shrink-0" />
            <span className="font-semibold text-app-text">{siteTitle}</span>
            {siteLocation && <span>· {siteLocation}</span>}
            {!isPreview && authUser?.email && <span>· Signed in as {authUser.email}</span>}
          </div>
          {!isPreview && syncState === 'syncing' && (
            <span className="text-xs text-app-info font-semibold">Updating…</span>
          )}
        </div>

        <div className="ops-panel overflow-hidden">
          <div className="grid grid-cols-2 sm:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-app-border">
            <button
              type="button"
              onClick={() => {
                setTab('issues');
                setStatusFilter('OPEN');
                setSelectedTicketId(null);
              }}
              className="p-4 sm:p-5 text-left hover:bg-app-surface-2/40 transition-colors"
            >
              <p className="font-kicker text-app-soft">Open Issues</p>
              <p className="font-display text-2xl sm:text-3xl font-bold tabular-nums mt-2 tracking-tight">
                {summaryCounts.open}
              </p>
            </button>
            <button
              type="button"
              onClick={() => {
                setTab('issues');
                setStatusFilter('OPEN');
                setSelectedTicketId(null);
              }}
              className="p-4 sm:p-5 border-l border-app-border sm:border-l-0 text-left hover:bg-app-surface-2/40 transition-colors"
            >
              <p className="font-kicker text-app-soft">In Progress</p>
              <p className="font-display text-2xl sm:text-3xl font-bold tabular-nums mt-2 tracking-tight text-app-accent-text">
                {summaryCounts.active}
              </p>
            </button>
            <button
              type="button"
              onClick={() => {
                setTab('issues');
                setStatusFilter('RESOLVED');
                setSelectedTicketId(null);
              }}
              className="p-4 sm:p-5 text-left hover:bg-app-surface-2/40 transition-colors"
            >
              <p className="font-kicker text-app-soft">Resolved</p>
              <p className="font-display text-2xl sm:text-3xl font-bold tabular-nums mt-2 tracking-tight text-emerald-600 dark:text-emerald-400">
                {summaryCounts.resolved}
              </p>
            </button>
            <button
              type="button"
              onClick={() => {
                setTab('equipment');
                setSelectedTicketId(null);
              }}
              className="p-4 sm:p-5 border-l border-app-border sm:border-l-0 text-left hover:bg-app-surface-2/40 transition-colors"
            >
              <p className="font-kicker text-app-soft">Equipment</p>
              <div className="flex items-baseline justify-between gap-2 mt-2">
                <p className="font-display text-2xl sm:text-3xl font-bold tabular-nums tracking-tight text-app-info">
                  {summaryCounts.equipment}
                </p>
                <span className="text-[11px] font-semibold text-app-accent-text whitespace-nowrap">
                  Add / Remove →
                </span>
              </div>
            </button>
          </div>
        </div>

        {!portalSite && !isPreview ? (
          <div className="ops-panel p-8 text-center space-y-2">
            <p className="text-sm font-semibold">Loading your location…</p>
            <p className="text-xs text-app-soft">
              If this takes more than a few seconds, ask your support contact to refresh your portal access.
            </p>
          </div>
        ) : selectedTicket ? (
          /* ---------------- TICKET DETAIL VIEW ---------------- */
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => setSelectedTicketId(null)}
                className="min-h-[38px] px-3.5 rounded-lg border border-app-border bg-app-surface hover:bg-app-surface-2 text-xs sm:text-sm font-semibold inline-flex items-center gap-2 transition-colors"
              >
                <ArrowLeft className="w-4 h-4" />
                <span>Back to Issues</span>
              </button>
            </div>

            {(() => {
              const ticketStation = getPortalAssetStationLabel(siteAssets, selectedTicket.assetId);
              return (
                <div className="ops-panel p-5 space-y-5">
                  <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                    <div>
                      <p className="text-xs font-mono-tabular text-app-soft">
                        Reported {formatDateTime(selectedTicket.createdAt, db.settings.timeZone, db.settings.dateFormat)}
                        {selectedTicket.reportedByName ? ` · By ${selectedTicket.reportedByName}` : ''}
                        {` · ${selectedTicket.readableId}`}
                      </p>
                      <h1 className="text-xl font-bold mt-1 tracking-tight">{selectedTicket.title}</h1>
                      <p className="text-xs text-app-info font-semibold mt-1">
                        {ticketStation ? `${ticketStation} · ` : ''}
                        {selectedTicket.assetName || 'Whole Facility / General Area'}
                      </p>
                    </div>
                    <div className="flex items-center gap-4 shrink-0">
                      <StatusLabel status={selectedTicket.severity} />
                      <StatusLabel status={selectedTicket.status} />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-4 border-t border-app-border">
                    <div>
                      <p className="text-xs font-semibold text-app-soft">What Was Reported</p>
                      <p className="text-sm mt-1 whitespace-pre-wrap">
                        {selectedTicket.symptoms || 'No extra notes provided.'}
                      </p>
                    </div>
                    <div>
                      <p className="text-xs font-semibold text-app-soft">Extra Details &amp; Guest Impact</p>
                      <p className="text-sm mt-1 whitespace-pre-wrap">
                        {selectedTicket.description || '—'}
                      </p>
                      {selectedTicket.customerImpact && (
                        <p className="text-xs text-app-soft mt-2">
                          Guest / Operations Impact: {selectedTicket.customerImpact}
                        </p>
                      )}
                    </div>
                  </div>

                  {selectedTicket.publicResolution && (
                    <div className="rounded-xl border border-emerald-500/35 bg-emerald-500/5 p-4 space-y-1">
                      <p className="text-xs font-semibold text-emerald-700 dark:text-emerald-400">
                        Support Team Update
                      </p>
                      <p className="text-sm whitespace-pre-wrap">{selectedTicket.publicResolution}</p>
                    </div>
                  )}

                  {selectedTicket.attachments.length > 0 && (
                    <div className="pt-4 border-t border-app-border">
                      <p className="text-xs font-semibold text-app-soft mb-2">
                        Photos ({selectedTicket.attachments.length})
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
                      <p className="text-xs font-semibold text-app-soft">Status Updates</p>
                      <div className="space-y-2.5">
                        {selectedTicket.publicTimeline.map((entry) => (
                          <div key={entry.id} className="text-xs space-y-0.5">
                            <div className="flex flex-wrap items-center gap-2">
                              <StatusLabel status={entry.status} />
                              <span className="font-mono-tabular text-app-soft">
                                {formatDateTime(entry.timestamp, db.settings.timeZone, db.settings.dateFormat)}
                              </span>
                            </div>
                            {entry.note && <p className="text-app-muted pl-5">{entry.note}</p>}
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              );
            })()}
          </div>
        ) : tab === 'issues' ? (
          /* ---------------- ISSUES LIST TAB ---------------- */
          <div className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
              <div
                className={`relative ${
                  stationGroups.stationsList.length > 0 ? 'sm:col-span-6' : 'sm:col-span-8'
                }`}
              >
                <Search className="w-4 h-4 text-app-soft absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search issues by title, station, or equipment..."
                  aria-label="Search portal issues"
                  className="w-full min-h-[40px] pl-9 pr-3 rounded-lg border border-app-border bg-app-surface text-sm"
                />
              </div>

              {stationGroups.stationsList.length > 0 && (
                <select
                  value={issueStationFilter}
                  onChange={(e) => setIssueStationFilter(e.target.value)}
                  aria-label="Filter issues by station"
                  className="sm:col-span-3 min-h-[40px] px-3 rounded-lg border border-app-border bg-app-surface text-sm"
                >
                  <option value="ALL">All Areas</option>
                  {stationGroups.stationsList.map((grp) => (
                    <option key={grp.key} value={grp.key}>
                      {grp.label}
                    </option>
                  ))}
                  {stationGroups.otherAssets.length > 0 && (
                    <option value="UNASSIGNED">Other / Facility-Wide</option>
                  )}
                </select>
              )}

              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value as typeof statusFilter)}
                aria-label="Filter issues by status"
                className={`${
                  stationGroups.stationsList.length > 0 ? 'sm:col-span-3' : 'sm:col-span-4'
                } min-h-[40px] px-3 rounded-lg border border-app-border bg-app-surface text-sm`}
              >
                <option value="OPEN">Open Issues</option>
                <option value="RESOLVED">Resolved &amp; Closed</option>
                <option value="ALL">All Issues</option>
              </select>
            </div>

            {filteredTickets.length === 0 ? (
              <div className="ops-panel p-10 text-center space-y-3">
                <p className="text-sm text-app-soft">
                  {statusFilter === 'OPEN' && !search && issueStationFilter === 'ALL'
                    ? 'No open issues right now. Everything looks good!'
                    : 'No issues match this filter.'}
                </p>
                <button
                  type="button"
                  onClick={() => openReportForm('', '')}
                  className="min-h-[38px] px-4 rounded-lg bg-app-accent hover:bg-app-accent-hover text-app-accent-fg text-xs font-semibold inline-flex items-center gap-1.5"
                >
                  <Plus className="w-4 h-4" />
                  <span>Report an Issue</span>
                </button>
              </div>
            ) : (
              <div className="ops-panel overflow-hidden divide-y divide-app-border">
                {filteredTickets.map((ticket) => {
                  const ticketStation = getPortalAssetStationLabel(siteAssets, ticket.assetId);
                  return (
                    <button
                      key={ticket.id}
                      type="button"
                      onClick={() => setSelectedTicketId(ticket.id)}
                      className="group w-full min-h-[64px] px-4 sm:px-5 py-3.5 flex items-start justify-between gap-3 text-left hover:bg-app-surface-2/40 transition-colors"
                    >
                      <div className="min-w-0">
                        <p className="text-sm font-semibold truncate group-hover:text-app-accent-text transition-colors">
                          {ticket.title}
                        </p>
                        <p className="text-xs text-app-soft mt-1 font-mono-tabular truncate">
                          {ticketStation ? `${ticketStation} · ` : ''}
                          {ticket.assetName || 'General Facility'} ·{' '}
                          {formatDateTime(ticket.createdAt, db.settings.timeZone, db.settings.dateFormat)} ·{' '}
                          {ticket.readableId}
                        </p>
                        {ticket.publicResolution && (
                          <p className="text-xs text-emerald-600 dark:text-emerald-400 mt-1 truncate">
                            Update: {ticket.publicResolution}
                          </p>
                        )}
                      </div>
                      <div className="shrink-0 flex flex-col items-end gap-1">
                        <StatusLabel status={ticket.severity} />
                        <StatusLabel status={ticket.status} />
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        ) : (
          /* ---------------- EQUIPMENT TAB (GROUPED BY STATION) ---------------- */
          <div className="space-y-4">
            {equipmentError && (
              <div className="rounded-xl border border-rose-500/35 bg-rose-500/10 px-4 py-3 text-xs font-semibold text-rose-500">
                {equipmentError}
              </div>
            )}

            <div className="flex flex-col sm:flex-row sm:items-center gap-3">
              <div className="relative flex-1 min-w-0">
                <Search className="w-4 h-4 text-app-soft absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={assetSearch}
                  onChange={(e) => setAssetSearch(e.target.value)}
                  placeholder="Search equipment by name, station, or type..."
                  aria-label="Search site equipment"
                  className="w-full min-h-[40px] pl-9 pr-3 rounded-lg border border-app-border bg-app-surface text-sm"
                />
              </div>

              {stationGroups.stationsList.length > 0 && (
                <select
                  value={equipmentStationFilter}
                  onChange={(e) => setEquipmentStationFilter(e.target.value)}
                  aria-label="Filter equipment by station"
                  className="sm:w-56 min-h-[40px] px-3 rounded-lg border border-app-border bg-app-surface text-sm"
                >
                  <option value="ALL">All Areas ({siteAssets.length})</option>
                  {stationGroups.stationsList.map((grp) => (
                    <option key={grp.key} value={grp.key}>
                      {grp.label} ({grp.assets.length})
                    </option>
                  ))}
                  {stationGroups.otherAssets.length > 0 && (
                    <option value="UNASSIGNED">
                      Other / Facility-Wide ({stationGroups.otherAssets.length})
                    </option>
                  )}
                </select>
              )}

              <button
                type="button"
                onClick={() => openAddAssetForm('')}
                className="min-h-[40px] px-4 rounded-lg bg-app-accent hover:bg-app-accent-hover text-app-accent-fg text-xs font-semibold inline-flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0 transition-colors"
              >
                <Plus className="w-4 h-4" />
                <span>Add Equipment</span>
              </button>
            </div>

            {filteredEquipmentGroups.totalMatches === 0 ? (
              <div className="ops-panel p-10 text-center space-y-3">
                <p className="text-sm text-app-soft">
                  {siteAssets.length === 0
                    ? 'No equipment listed for this location yet.'
                    : 'No equipment matches your search.'}
                </p>
                <div className="flex flex-wrap items-center justify-center gap-2">
                  <button
                    type="button"
                    onClick={() => openAddAssetForm('')}
                    className="min-h-[38px] px-4 rounded-lg bg-app-accent hover:bg-app-accent-hover text-app-accent-fg text-xs font-semibold inline-flex items-center gap-1.5"
                  >
                    <Plus className="w-4 h-4" />
                    <span>Add Equipment</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => openReportForm('', '')}
                    className="min-h-[38px] px-4 rounded-lg border border-app-border bg-app-surface hover:border-app-accent text-xs font-semibold inline-flex items-center gap-1.5"
                  >
                    <span>Report General Issue</span>
                  </button>
                </div>
              </div>
            ) : (
              <div className="space-y-4">
                {filteredEquipmentGroups.stations.map((grp) => {
                  const issueCount = grp.assets.filter((a) => a.status !== 'Operational').length;
                  return (
                    <section key={grp.key} className="ops-panel overflow-hidden">
                      <div className="px-4 sm:px-5 py-3 border-b border-app-border bg-app-surface-2/40 flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2 min-w-0">
                          <MapPin className="w-4 h-4 text-app-accent-text shrink-0" />
                          <div className="min-w-0">
                            <h2 className="text-sm font-bold truncate">{grp.label}</h2>
                            <p className="text-[11px] text-app-soft">
                              {grp.assets.length} {grp.assets.length === 1 ? 'item' : 'items'} ·{' '}
                              {issueCount === 0
                                ? 'All operational'
                                : `${issueCount} needing attention`}
                            </p>
                          </div>
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          <button
                            type="button"
                            onClick={() => openAddAssetForm(grp.label)}
                            aria-label={`Add equipment to ${grp.label}`}
                            className="min-h-[34px] px-3 rounded-lg border border-app-border bg-app-surface hover:border-app-accent text-xs font-semibold inline-flex items-center gap-1 whitespace-nowrap shrink-0 transition-colors"
                          >
                            <Plus className="w-3.5 h-3.5" />
                            <span>Add</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => openReportForm('', grp.key)}
                            className="min-h-[34px] px-3 rounded-lg border border-app-border bg-app-surface hover:border-app-accent text-xs font-semibold whitespace-nowrap shrink-0 transition-colors"
                          >
                            Report Area Issue
                          </button>
                        </div>
                      </div>

                      <div className="divide-y divide-app-border">
                        {grp.assets.map((asset) => {
                          const isConfirming = confirmRemoveAssetId === asset.id;
                          const isRemoving = removingAssetId === asset.id;
                          return (
                            <div
                              key={asset.id}
                              className="px-4 sm:px-5 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                            >
                              <div className="min-w-0 space-y-0.5">
                                <p className="text-sm font-semibold truncate">{asset.name}</p>
                                <p className="text-xs text-app-soft truncate">
                                  {asset.category}
                                  {asset.location ? ` · ${asset.location}` : ''} ·{' '}
                                  <span className="font-mono-tabular">{asset.readableId}</span>
                                </p>
                              </div>
                              <div className="flex flex-wrap items-center justify-between sm:justify-end gap-2 shrink-0">
                                {isConfirming ? (
                                  <div className="flex items-center gap-2">
                                    <span className="text-xs font-semibold text-rose-500">
                                      Remove item?
                                    </span>
                                    <button
                                      type="button"
                                      disabled={isRemoving}
                                      onClick={() => void handleConfirmRemoveAsset(asset)}
                                      className="min-h-[34px] px-3 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold whitespace-nowrap disabled:opacity-60"
                                    >
                                      {isRemoving ? 'Removing…' : 'Confirm'}
                                    </button>
                                    <button
                                      type="button"
                                      disabled={isRemoving}
                                      onClick={() => setConfirmRemoveAssetId(null)}
                                      className="min-h-[34px] px-2.5 rounded-lg border border-app-border bg-app-surface text-xs font-semibold whitespace-nowrap"
                                    >
                                      Cancel
                                    </button>
                                  </div>
                                ) : (
                                  <>
                                    <StatusLabel status={asset.status} />
                                    <button
                                      type="button"
                                      onClick={() => openReportForm(asset.id)}
                                      className="min-h-[36px] px-3 rounded-lg border border-app-accent/40 bg-app-accent/10 text-app-accent-text text-xs font-semibold whitespace-nowrap shrink-0 hover:bg-app-accent/15 transition-colors"
                                    >
                                      Report Issue
                                    </button>
                                    <button
                                      type="button"
                                      aria-label={`Remove ${asset.name}`}
                                      onClick={() => setConfirmRemoveAssetId(asset.id)}
                                      className="min-h-[36px] px-2.5 rounded-lg border border-app-border bg-app-surface hover:border-rose-500/40 hover:text-rose-500 text-app-soft text-xs font-semibold inline-flex items-center gap-1 whitespace-nowrap shrink-0 transition-colors"
                                    >
                                      <Trash2 className="w-3.5 h-3.5" />
                                      <span>Remove</span>
                                    </button>
                                  </>
                                )}
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </section>
                  );
                })}

                {filteredEquipmentGroups.other.length > 0 && (
                  <section className="ops-panel overflow-hidden">
                    <div className="px-4 sm:px-5 py-3 border-b border-app-border bg-app-surface-2/40 flex flex-wrap items-center justify-between gap-2">
                      <div className="min-w-0">
                        <h2 className="text-sm font-bold truncate">
                          Other / Facility-Wide Equipment
                        </h2>
                        <p className="text-[11px] text-app-soft">
                          {filteredEquipmentGroups.other.length}{' '}
                          {filteredEquipmentGroups.other.length === 1 ? 'item' : 'items'}
                        </p>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          type="button"
                          onClick={() => openAddAssetForm('')}
                          aria-label="Add facility-wide equipment"
                          className="min-h-[34px] px-3 rounded-lg border border-app-border bg-app-surface hover:border-app-accent text-xs font-semibold inline-flex items-center gap-1 whitespace-nowrap shrink-0 transition-colors"
                        >
                          <Plus className="w-3.5 h-3.5" />
                          <span>Add</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => openReportForm('', 'UNASSIGNED')}
                          className="min-h-[34px] px-3 rounded-lg border border-app-border bg-app-surface hover:border-app-accent text-xs font-semibold whitespace-nowrap shrink-0 transition-colors"
                        >
                          Report General Issue
                        </button>
                      </div>
                    </div>

                    <div className="divide-y divide-app-border">
                      {filteredEquipmentGroups.other.map((asset) => {
                        const isConfirming = confirmRemoveAssetId === asset.id;
                        const isRemoving = removingAssetId === asset.id;
                        return (
                          <div
                            key={asset.id}
                            className="px-4 sm:px-5 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                          >
                            <div className="min-w-0 space-y-0.5">
                              <p className="text-sm font-semibold truncate">{asset.name}</p>
                              <p className="text-xs text-app-soft truncate">
                                {asset.category}
                                {asset.location ? ` · ${asset.location}` : ''} ·{' '}
                                <span className="font-mono-tabular">{asset.readableId}</span>
                              </p>
                            </div>
                            <div className="flex flex-wrap items-center justify-between sm:justify-end gap-2 shrink-0">
                              {isConfirming ? (
                                <div className="flex items-center gap-2">
                                  <span className="text-xs font-semibold text-rose-500">
                                    Remove item?
                                  </span>
                                  <button
                                    type="button"
                                    disabled={isRemoving}
                                    onClick={() => void handleConfirmRemoveAsset(asset)}
                                    className="min-h-[34px] px-3 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold whitespace-nowrap disabled:opacity-60"
                                  >
                                    {isRemoving ? 'Removing…' : 'Confirm'}
                                  </button>
                                  <button
                                    type="button"
                                    disabled={isRemoving}
                                    onClick={() => setConfirmRemoveAssetId(null)}
                                    className="min-h-[34px] px-2.5 rounded-lg border border-app-border bg-app-surface text-xs font-semibold whitespace-nowrap"
                                  >
                                    Cancel
                                  </button>
                                </div>
                              ) : (
                                <>
                                  <StatusLabel status={asset.status} />
                                  <button
                                    type="button"
                                    onClick={() => openReportForm(asset.id)}
                                    className="min-h-[36px] px-3 rounded-lg border border-app-accent/40 bg-app-accent/10 text-app-accent-text text-xs font-semibold whitespace-nowrap shrink-0 hover:bg-app-accent/15 transition-colors"
                                  >
                                    Report Issue
                                  </button>
                                  <button
                                    type="button"
                                    aria-label={`Remove ${asset.name}`}
                                    onClick={() => setConfirmRemoveAssetId(asset.id)}
                                    className="min-h-[36px] px-2.5 rounded-lg border border-app-border bg-app-surface hover:border-rose-500/40 hover:text-rose-500 text-app-soft text-xs font-semibold inline-flex items-center gap-1 whitespace-nowrap shrink-0 transition-colors"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                    <span>Remove</span>
                                  </button>
                                </>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </section>
                )}
              </div>
            )}
          </div>
        )}
      </main>

      {/* Support Contact Footer */}
      {(portalSite?.technicianContactEmail || portalSite?.technicianContactPhone) && (
        <footer className="border-t border-app-border bg-app-surface/70">
          <div className="max-w-6xl mx-auto px-4 sm:px-6 py-4 flex flex-wrap items-center justify-between gap-3 text-xs text-app-soft">
            <span>Support by {providerName}</span>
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

      {/* Client-Friendly Report Issue Modal */}
      {showReportModal && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/70 backdrop-blur-md sm:p-4">
          <div className="w-full sm:max-w-xl max-h-[92vh] rounded-t-2xl sm:rounded-xl bg-app-surface border border-app-border flex flex-col overflow-hidden shadow-2xl">
            <div className="shrink-0 px-5 py-3.5 border-b border-app-border bg-app-surface-2/40 flex items-center justify-between gap-3">
              <div className="min-w-0">
                <h2 className="text-base font-bold truncate">Report an Issue</h2>
                <p className="text-xs text-app-soft truncate">{siteTitle}</p>
              </div>
              <button
                type="button"
                onClick={() => setShowReportModal(false)}
                aria-label="Close report issue form"
                className="min-h-[38px] min-w-[38px] flex items-center justify-center rounded-lg text-app-soft hover:text-app-text hover:bg-app-surface-2 shrink-0"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form
              id="portal-report-issue-form"
              onSubmit={handleSubmitTicket}
              className="flex-1 overflow-y-auto p-5 space-y-4"
            >
              {submitError && (
                <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/30 text-xs font-semibold text-rose-500">
                  {submitError}
                </div>
              )}

              <div>
                <label className="block text-xs font-semibold mb-1">
                  What&apos;s the problem? *
                </label>
                <input
                  type="text"
                  required
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="e.g. Bay 2 VR headset won't turn on"
                  className="w-full min-h-[44px] px-3 rounded-xl border border-app-border bg-app-bg text-sm"
                />
              </div>

              {/* Station / Area -> Machine or Device */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold mb-1">Station / Area</label>
                  <select
                    aria-label="Select station or area"
                    value={reportStationKey}
                    onChange={(e) => handleReportStationChange(e.target.value)}
                    className="w-full min-h-[44px] px-3 rounded-xl border border-app-border bg-app-bg text-sm"
                  >
                    <option value="ALL">All Areas ({stationGroups.allAssets.length})</option>
                    {stationGroups.stationsList.map((grp) => (
                      <option key={grp.key} value={grp.key}>
                        {grp.label} ({grp.assets.length})
                      </option>
                    ))}
                    {stationGroups.otherAssets.length > 0 && (
                      <option value="UNASSIGNED">
                        Other / Facility-Wide ({stationGroups.otherAssets.length})
                      </option>
                    )}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold mb-1">
                    Which machine or device?
                  </label>
                  <select
                    aria-label="Select machine or device"
                    value={assetId}
                    onChange={(e) => handleReportAssetChange(e.target.value)}
                    className="w-full min-h-[44px] px-3 rounded-xl border border-app-border bg-app-bg text-sm"
                  >
                    <option value="">
                      {selectedReportStationName
                        ? `Entire ${selectedReportStationName} / Not sure`
                        : 'Whole facility / Not sure'}
                    </option>
                    {reportStationKey === 'ALL' && stationGroups.stationsList.length > 0 ? (
                      <>
                        {stationGroups.stationsList
                          .filter((grp) => grp.assets.length > 0)
                          .map((grp) => (
                            <optgroup key={grp.key} label={grp.label}>
                              {grp.assets.map((a) => (
                                <option key={a.id} value={a.id}>
                                  {formatPortalAssetOptionLabel(a)}
                                </option>
                              ))}
                            </optgroup>
                          ))}
                        {stationGroups.otherAssets.length > 0 && (
                          <optgroup label="Other / Facility-Wide">
                            {stationGroups.otherAssets.map((a) => (
                              <option key={a.id} value={a.id}>
                                {formatPortalAssetOptionLabel(a)}
                              </option>
                            ))}
                          </optgroup>
                        )}
                      </>
                    ) : (
                      reportFilteredAssets.map((a) => (
                        <option key={a.id} value={a.id}>
                          {formatPortalAssetOptionLabel(a)}
                        </option>
                      ))
                    )}
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold mb-1.5">How urgent is this?</label>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  {PORTAL_URGENCY_OPTIONS.map((opt) => {
                    const active = severity === opt.value;
                    return (
                      <button
                        key={opt.value}
                        type="button"
                        onClick={() => setSeverity(opt.value)}
                        className={`min-h-[44px] px-3 py-1.5 rounded-xl border text-left transition-colors ${
                          active
                            ? 'border-app-accent bg-app-accent text-app-accent-fg'
                            : 'border-app-border bg-app-bg text-app-text hover:bg-app-surface-2'
                        }`}
                      >
                        <span className="block text-xs font-bold leading-tight">{opt.label}</span>
                        <span
                          className={`block text-[11px] leading-tight mt-0.5 ${
                            active ? 'opacity-90' : 'text-app-soft'
                          }`}
                        >
                          {opt.hint}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold mb-1">
                  What&apos;s happening? (optional)
                </label>
                <textarea
                  rows={2}
                  value={symptoms}
                  onChange={(e) => setSymptoms(e.target.value)}
                  placeholder="Error message on screen, blinking light, no audio..."
                  className="w-full p-3 rounded-xl border border-app-border bg-app-bg text-sm"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold mb-1.5">
                  Photos (optional, max 5)
                </label>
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
                    <span>Upload Photos</span>
                    <input
                      type="file"
                      accept="image/*"
                      multiple
                      onChange={handlePhotoUpload}
                      className="hidden"
                    />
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
                          onClick={() =>
                            setAttachments((prev) => prev.filter((x) => x.id !== att.id))
                          }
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

              <div className="pt-1">
                <button
                  type="button"
                  onClick={() => setShowExtraDetails((prev) => !prev)}
                  className="inline-flex items-center gap-1.5 text-xs font-semibold text-app-accent-text hover:underline"
                >
                  {showExtraDetails ? (
                    <>
                      <ChevronUp className="w-3.5 h-3.5" />
                      <span>Hide extra details</span>
                    </>
                  ) : (
                    <>
                      <ChevronDown className="w-3.5 h-3.5" />
                      <span>Add extra details (when it started &amp; guest impact)</span>
                    </>
                  )}
                </button>

                {showExtraDetails && (
                  <div className="mt-3 space-y-3 pt-3 border-t border-app-border">
                    <div>
                      <label className="block text-xs font-semibold mb-1">
                        When did it start or what happened right before?
                      </label>
                      <textarea
                        rows={2}
                        value={description}
                        onChange={(e) => setDescription(e.target.value)}
                        placeholder="Started after power flicker, happened mid-session..."
                        className="w-full p-3 rounded-xl border border-app-border bg-app-bg text-sm"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold mb-1">
                        How does this affect guests or staff?
                      </label>
                      <input
                        type="text"
                        value={customerImpact}
                        onChange={(e) => setCustomerImpact(e.target.value)}
                        placeholder="e.g. Station closed for guests, using backup bay..."
                        className="w-full min-h-[44px] px-3 rounded-xl border border-app-border bg-app-bg text-sm"
                      />
                    </div>
                  </div>
                )}
              </div>
            </form>

            <div className="shrink-0 px-5 py-3.5 border-t border-app-border bg-app-surface flex justify-end gap-2">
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
                form="portal-report-issue-form"
                disabled={submitting}
                className="min-h-[44px] px-5 rounded-xl bg-app-accent hover:bg-app-accent-hover text-app-accent-fg text-sm font-semibold disabled:opacity-60"
              >
                {submitting ? 'Sending…' : 'Send to Support'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Client-Friendly Add Equipment Modal */}
      {showAddAssetModal && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/70 backdrop-blur-md sm:p-4">
          <div className="w-full sm:max-w-lg max-h-[92vh] rounded-t-2xl sm:rounded-xl bg-app-surface border border-app-border flex flex-col overflow-hidden shadow-2xl">
            <div className="shrink-0 px-5 py-3.5 border-b border-app-border bg-app-surface-2/40 flex items-center justify-between gap-3">
              <div className="min-w-0">
                <h2 className="text-base font-bold truncate">Add Equipment</h2>
                <p className="text-xs text-app-soft truncate">{siteTitle}</p>
              </div>
              <button
                type="button"
                onClick={() => setShowAddAssetModal(false)}
                aria-label="Close add equipment form"
                className="min-h-[38px] min-w-[38px] flex items-center justify-center rounded-lg text-app-soft hover:text-app-text hover:bg-app-surface-2 shrink-0"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form
              id="portal-add-asset-form"
              onSubmit={handleAddAssetSubmit}
              className="flex-1 overflow-y-auto p-5 space-y-4"
            >
              {assetFormError && (
                <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/30 text-xs font-semibold text-rose-500">
                  {assetFormError}
                </div>
              )}

              <div>
                <label className="block text-xs font-semibold mb-1">Equipment Name *</label>
                <input
                  type="text"
                  required
                  value={newAssetName}
                  onChange={(e) => setNewAssetName(e.target.value)}
                  placeholder="e.g. Bay 3 Headset or Spare Racing Wheel"
                  className="w-full min-h-[44px] px-3 rounded-xl border border-app-border bg-app-bg text-sm"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold mb-1">Category *</label>
                  <select
                    aria-label="Equipment category"
                    value={newAssetCategory}
                    onChange={(e) => setNewAssetCategory(e.target.value as AssetCategory)}
                    className="w-full min-h-[44px] px-3 rounded-xl border border-app-border bg-app-bg text-sm"
                  >
                    {ASSET_CATEGORIES.map((cat) => (
                      <option key={cat} value={cat}>
                        {cat}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold mb-1">Station / Area</label>
                  <select
                    aria-label="Equipment station or area"
                    value={newAssetStationChoice}
                    onChange={(e) => setNewAssetStationChoice(e.target.value)}
                    className="w-full min-h-[44px] px-3 rounded-xl border border-app-border bg-app-bg text-sm"
                  >
                    <option value="__NONE__">General / Facility-Wide</option>
                    {stationGroups.stationsList.map((grp) => (
                      <option key={grp.key} value={grp.label}>
                        {grp.label}
                      </option>
                    ))}
                    <option value="__NEW__">+ New Station / Area...</option>
                  </select>
                </div>
              </div>

              {newAssetStationChoice === '__NEW__' && (
                <div>
                  <label className="block text-xs font-semibold mb-1">
                    New Station / Area Name *
                  </label>
                  <input
                    type="text"
                    required
                    value={newAssetCustomStation}
                    onChange={(e) => setNewAssetCustomStation(e.target.value)}
                    placeholder="e.g. Sim Bay 4 or VR Arena West"
                    className="w-full min-h-[44px] px-3 rounded-xl border border-app-border bg-app-bg text-sm"
                  />
                </div>
              )}

              <div>
                <label className="block text-xs font-semibold mb-1">
                  Floor / Bay Location (optional)
                </label>
                <input
                  type="text"
                  value={newAssetLocation}
                  onChange={(e) => setNewAssetLocation(e.target.value)}
                  placeholder="e.g. Main Floor, North Wall"
                  className="w-full min-h-[44px] px-3 rounded-xl border border-app-border bg-app-bg text-sm"
                />
              </div>
            </form>

            <div className="shrink-0 px-5 py-3.5 border-t border-app-border bg-app-surface flex justify-end gap-2">
              <button
                type="button"
                disabled={savingAsset}
                onClick={() => setShowAddAssetModal(false)}
                className="min-h-[44px] px-4 rounded-xl border border-app-border text-sm"
              >
                Cancel
              </button>
              <button
                type="submit"
                form="portal-add-asset-form"
                disabled={savingAsset}
                className="min-h-[44px] px-5 rounded-xl bg-app-accent hover:bg-app-accent-hover text-app-accent-fg text-sm font-semibold disabled:opacity-60"
              >
                {savingAsset ? 'Adding…' : 'Add Equipment'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export const ClientPortalAuthGate: React.FC = () => {
  const {
    db,
    authReady,
    authUser,
    portalAccessChecking,
    syncError,
    signInWithGoogle,
    signOutFromCloud,
    updateSettings,
    exitPortalLinkMode,
  } = useOps();
  const [signingIn, setSigningIn] = useState(false);

  const handleGoogleSignIn = async () => {
    setSigningIn(true);
    try {
      await signInWithGoogle();
    } finally {
      setSigningIn(false);
    }
  };

  const handleSwitchAccount = async () => {
    setSigningIn(true);
    try {
      await signOutFromCloud();
      await signInWithGoogle();
    } finally {
      setSigningIn(false);
    }
  };

  return (
    <div className="min-h-screen flex flex-col bg-app-bg text-app-text">
      <header className="border-b border-app-border bg-app-bg/85 backdrop-blur-xl">
        <div className="max-w-5xl mx-auto px-4 sm:px-6 h-14 sm:h-16 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <SakinahMark size={34} className="rounded-[10px] shrink-0 ring-1 ring-app-border" />
            <div className="min-w-0">
              <p className="font-display text-sm font-bold tracking-tight truncate">Sakinah Tech</p>
              <p className="font-kicker text-app-soft truncate">Client Support Portal</p>
            </div>
          </div>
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
        </div>
      </header>

      <main className="flex-1 flex items-center justify-center p-4 sm:p-6">
        <div className="w-full max-w-md ops-panel p-6 sm:p-8 space-y-5">
          {!authReady || portalAccessChecking ? (
            <div className="py-6 text-center space-y-3">
              <Loader2 className="w-7 h-7 animate-spin text-app-accent-text mx-auto" />
              <p className="text-sm font-semibold">Checking portal access…</p>
              <p className="text-xs text-app-soft">
                Verifying your Google invitation with the support site.
              </p>
            </div>
          ) : !authUser ? (
            <>
              <div className="space-y-2">
                <div className="inline-flex items-center gap-2 text-xs font-semibold text-app-accent-text">
                  <ShieldCheck className="w-4 h-4" />
                  <span>Client Support Portal</span>
                </div>
                <h1 className="text-xl font-bold tracking-tight">Sign in to view your site</h1>
                <p className="text-sm text-app-soft">
                  Sign in with the Google email invited by your support provider to view equipment,
                  add or remove devices, and report issues.
                </p>
              </div>

              {syncError && (
                <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/30 text-xs font-semibold text-rose-500">
                  {syncError}
                </div>
              )}

              <button
                type="button"
                disabled={signingIn}
                onClick={() => void handleGoogleSignIn()}
                className="w-full min-h-[46px] px-4 rounded-xl bg-app-accent hover:bg-app-accent-hover text-app-accent-fg text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors disabled:opacity-60"
              >
                {signingIn ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <LogIn className="w-4 h-4" />
                )}
                <span>{signingIn ? 'Signing in…' : 'Sign in with Google'}</span>
              </button>
            </>
          ) : (
            <>
              <div className="space-y-2">
                <p className="text-xs font-semibold text-app-accent-text">Portal Access Required</p>
                <h1 className="text-lg font-bold tracking-tight">No invitation found for this email</h1>
                <p className="text-sm text-app-soft">
                  You are signed in as{' '}
                  <span className="font-semibold text-app-text">{authUser.email}</span>, which
                  does not have an active client portal invitation yet.
                </p>
                <p className="text-xs text-app-soft">
                  Ask your support provider to invite this exact Google email under Clients → Client
                  Portal Access, or switch to the Google account that was invited.
                </p>
              </div>

              <div className="flex flex-col sm:flex-row gap-2">
                <button
                  type="button"
                  disabled={signingIn}
                  onClick={() => void handleSwitchAccount()}
                  className="flex-1 min-h-[44px] px-4 rounded-xl bg-app-accent hover:bg-app-accent-hover text-app-accent-fg text-sm font-semibold inline-flex items-center justify-center gap-2 disabled:opacity-60"
                >
                  <LogIn className="w-4 h-4" />
                  <span>Switch Google Account</span>
                </button>
                <button
                  type="button"
                  disabled={signingIn}
                  onClick={() => void signOutFromCloud()}
                  className="min-h-[44px] px-4 rounded-xl border border-app-border text-sm font-semibold"
                >
                  Sign Out
                </button>
              </div>

              <div className="pt-3 border-t border-app-border text-center">
                <button
                  type="button"
                  onClick={exitPortalLinkMode}
                  className="text-xs text-app-soft hover:text-app-text underline"
                >
                  Workspace owner? Open Technician Dashboard
                </button>
              </div>
            </>
          )}
        </div>
      </main>
    </div>
  );
};
