import React, {useMemo, useState} from 'react';
import {
  AlertTriangle,
  Archive,
  ArrowLeft,
  BookOpen,
  Bot,
  Camera,
  Check,
  CheckSquare,
  ChevronDown,
  ChevronRight,
  Copy,
  Cpu,
  Download,
  Edit3,
  ExternalLink,
  FileText,
  Globe,
  Layers,
  Loader2,
  MapPin,
  Plus,
  QrCode,
  Search,
  SlidersHorizontal,
  Square,
  Table2,
  Trash2,
  Wrench,
  X,
} from 'lucide-react';
import {QRDisplayModal} from '../components/QRCodeModal';
import {StatusLabel} from '../components/StatusText';
import {useOps} from '../context/OpsContext';
import {useOnlineStatus} from '../hooks/useOnlineStatus';
import {
  ASSET_CATEGORIES,
  ASSET_STATUSES,
  type Asset,
  type AssetCategory,
  type AssetModel,
  type AssetStatus,
  type AttachmentRef,
  type DocumentCategory,
  type Station,
  type TroubleshootingStep,
} from '../types/ops';
import {
  calculateStationHealth,
  getAssetAuditIssues,
  isIncidentOpen,
  normalizeStationKey,
} from '../utils/analytics';
import {
  dataUrlToBlob,
  isSafeExternalUrl,
  parseTroubleshootingStepsFromGuide,
} from '../utils/docSearchHelpers';
import {compressImageFile, formatDateTime} from '../utils/exportHelpers';
import {createUuid} from '../utils/idGenerator';
import {generateInventoryAuditPdf} from '../utils/pdfGenerator';

interface QueuedAssetDoc {
  localId: string;
  title: string;
  category: DocumentCategory;
  manufacturer: string;
  contentText: string;
  sourceUrl?: string;
  attachment?: AttachmentRef;
  isUnverifiedReference?: boolean;
}

const DISCOVERY_TEMPLATES: Array<{
  label: string;
  category: AssetCategory;
  defaultStation: string;
  defaultName: string;
}> = [
  {label: 'Sim Racing PC', category: 'Gaming PCs', defaultStation: 'Sim Station 01', defaultName: 'Sim Racing PC'},
  {label: 'Racing Wheelbase', category: 'Racing Wheels', defaultStation: 'Sim Station 01', defaultName: 'Direct Drive Wheelbase'},
  {label: 'Racing Pedals', category: 'Pedals', defaultStation: 'Sim Station 01', defaultName: 'Pedal Set'},
  {label: 'VR Headset', category: 'VR Headsets', defaultStation: 'VR Zone', defaultName: 'VR Headset'},
  {label: 'VR Host PC', category: 'VR Computers', defaultStation: 'VR Zone', defaultName: 'VR Host PC'},
  {label: '4D Movie System', category: '4D Interactive Movie Systems', defaultStation: '4D Theater', defaultName: '4D Theater System'},
  {label: 'Laser Tag Gear', category: 'Laser Tag Equipment', defaultStation: 'Laser Tag Arena', defaultName: 'Laser Tag Vest / Phaser'},
  {label: 'Network Equipment', category: 'Network Equipment', defaultStation: 'Network Rack', defaultName: 'Managed Switch / Router'},
];

const STATION_TYPE_SUGGESTIONS = [
  'Sim Racing Bay',
  'VR Arena / Pod',
  '4D Theater',
  'Laser Tag Zone',
  'Network / Server Rack',
  'Audio / Display Wall',
  'Front Desk / POS',
];

interface AssetsViewProps {
  externalCreateTrigger?: number;
  onCreateIncidentForAsset: (assetId: string) => void;
  onCreateWorkOrderForAsset: (assetId: string) => void;
}

interface StationGroupRow {
  groupKey: string;
  station?: Station;
  stationName: string;
  zone: string;
  stationType: string;
  overallStatus: AssetStatus;
  operationalCount: number;
  attentionCount: number;
  openIncidentCount: number;
  auditFlagCount: number;
  assets: Asset[];
  isUnassigned: boolean;
}

export const AssetsView: React.FC<AssetsViewProps> = ({
  externalCreateTrigger = 0,
  onCreateIncidentForAsset,
  onCreateWorkOrderForAsset,
}) => {
  const {
    db,
    activeClientId,
    selectedAssetId,
    setSelectedAssetId,
    saveStation,
    deleteStation,
    cloneStationWithAssets,
    saveAssetModel,
    deleteAssetModel,
    saveAsset,
    bulkUpdateAssets,
    toggleArchiveAsset,
    saveDocument,
    deleteDocument,
    navigateToIncident,
    navigateToWorkOrder,
    openPdfPreview,
    launchAiAssistant,
    designLayout,
  } = useOps();
  const isOnline = useOnlineStatus();

  const [search, setSearch] = useState('');
  const [stationFilter, setStationFilter] = useState<string>('ALL');
  const [categoryFilter, setCategoryFilter] = useState<string>('ALL');
  const [statusFilter, setStatusFilter] = useState<string>('ALL');
  const [auditOnly, setAuditOnly] = useState(false);
  const [showArchived, setShowArchived] = useState(false);
  const [viewMode, setViewMode] = useState<'stations' | 'table'>('stations');
  const [expandedStations, setExpandedStations] = useState<Record<string, boolean>>({});
  const [activeWorkbenchStationKey, setActiveWorkbenchStationKey] = useState<string | null>(null);
  const [selectedAssetIds, setSelectedAssetIds] = useState<string[]>([]);
  const [showMobileTools, setShowMobileTools] = useState(false);
  const [showMobileFilters, setShowMobileFilters] = useState(false);

  // Bulk upkeep bar state
  const [bulkStationTarget, setBulkStationTarget] = useState('');
  const [bulkLocationInput, setBulkLocationInput] = useState('');
  const [bulkStatusTarget, setBulkStatusTarget] = useState<AssetStatus>('Operational');
  const [bulkBusy, setBulkBusy] = useState(false);

  // Modals
  const [showForm, setShowForm] = useState(false);
  const [editingAsset, setEditingAsset] = useState<Asset | null>(null);
  const [qrAsset, setQrAsset] = useState<Asset | null>(null);

  // Station Create/Edit modal
  const [showStationModal, setShowStationModal] = useState(false);
  const [editingStation, setEditingStation] = useState<Station | null>(null);
  const [stName, setStName] = useState('');
  const [stZone, setStZone] = useState('');
  const [stType, setStType] = useState('');
  const [stPowerNotes, setStPowerNotes] = useState('');
  const [stNotes, setStNotes] = useState('');
  const [stError, setStError] = useState('');
  const [confirmDeleteStation, setConfirmDeleteStation] = useState<Station | null>(null);

  // Clone Station modal
  const [cloneSourceGroup, setCloneSourceGroup] = useState<StationGroupRow | null>(null);
  const [cloneTargetName, setCloneTargetName] = useState('');
  const [cloneTargetZone, setCloneTargetZone] = useState('');
  const [cloneAssetIds, setCloneAssetIds] = useState<string[]>([]);
  const [cloneBusy, setCloneBusy] = useState(false);

  // Hardware Models Catalog modal
  const [showModelsModal, setShowModelsModal] = useState(false);
  const [editingModel, setEditingModel] = useState<AssetModel | null>(null);
  const [mdlName, setMdlName] = useState('');
  const [mdlCategory, setMdlCategory] = useState<AssetCategory>('Gaming PCs');
  const [mdlManufacturer, setMdlManufacturer] = useState('');
  const [mdlModel, setMdlModel] = useState('');
  const [mdlOs, setMdlOs] = useState('');
  const [mdlSpecs, setMdlSpecs] = useState('');
  const [mdlSyncLinked, setMdlSyncLinked] = useState(true);
  const [mdlError, setMdlError] = useState('');

  // Trigger create form from Dashboard quick action
  React.useEffect(() => {
    if (externalCreateTrigger > 0) {
      openBlankForm();
    }
  }, [externalCreateTrigger]);

  // Asset Form state
  const [name, setName] = useState('');
  const [assetTag, setAssetTag] = useState('');
  const [category, setCategory] = useState<AssetCategory>('Gaming PCs');
  const [status, setStatus] = useState<AssetStatus>('Unknown');
  const [manufacturer, setManufacturer] = useState('');
  const [model, setModel] = useState('');
  const [modelId, setModelId] = useState('');
  const [serialNumber, setSerialNumber] = useState('');
  const [stationId, setStationId] = useState('');
  const [stationName, setStationName] = useState('');
  const [location, setLocation] = useState('');
  const [operatingSystem, setOperatingSystem] = useState('');
  const [softwareVersion, setSoftwareVersion] = useState('');
  const [firmwareVersion, setFirmwareVersion] = useState('');
  const [ipAddress, setIpAddress] = useState('');
  const [macAddress, setMacAddress] = useState('');
  const [warrantyExpiry, setWarrantyExpiry] = useState('');
  const [specs, setSpecs] = useState('');
  const [notes, setNotes] = useState('');
  const [photos, setPhotos] = useState<AttachmentRef[]>([]);
  const [troubleshootingGuide, setTroubleshootingGuide] = useState<TroubleshootingStep[]>([]);
  const [newGuideStepText, setNewGuideStepText] = useState('');
  const [docQuery, setDocQuery] = useState('');
  const [directDocUrl, setDirectDocUrl] = useState('');
  const [searchingDocs, setSearchingDocs] = useState(false);
  const [fetchingUrl, setFetchingUrl] = useState<string | null>(null);
  const [docSearchError, setDocSearchError] = useState('');
  const [docSearchSummary, setDocSearchSummary] = useState('');
  const [docSearchSources, setDocSearchSources] = useState<Array<{title: string; uri: string}>>([]);
  const [includeGuideInSave, setIncludeGuideInSave] = useState(true);
  const [saveGuideAsDoc, setSaveGuideAsDoc] = useState(true);
  const [queuedDocs, setQueuedDocs] = useState<QueuedAssetDoc[]>([]);
  const [savedAsModelMsg, setSavedAsModelMsg] = useState('');
  const [detailGuideStepText, setDetailGuideStepText] = useState('');
  const [detailDocUrl, setDetailDocUrl] = useState('');
  const [detailDocLoading, setDetailDocLoading] = useState(false);
  const [detailDocFeedback, setDetailDocFeedback] = useState('');
  const [expandedDocIds, setExpandedDocIds] = useState<Record<string, boolean>>({});
  const [showAssetAdvanced, setShowAssetAdvanced] = useState(false);
  const [formError, setFormError] = useState('');

  const activeClientStations = useMemo(
    () =>
      (db.stations || [])
        .filter((s) => !s.archived && (!activeClientId || s.clientId === activeClientId))
        .sort((a, b) => a.name.localeCompare(b.name)),
    [db.stations, activeClientId]
  );

  const activeAssetModels = useMemo(
    () =>
      (db.assetModels || [])
        .filter((m) => !m.archived)
        .sort((a, b) => a.name.localeCompare(b.name)),
    [db.assetModels]
  );

  const resetDocTools = () => {
    setNewGuideStepText('');
    setDocQuery('');
    setDirectDocUrl('');
    setSearchingDocs(false);
    setFetchingUrl(null);
    setDocSearchError('');
    setDocSearchSummary('');
    setDocSearchSources([]);
    setIncludeGuideInSave(true);
    setSaveGuideAsDoc(true);
    setQueuedDocs([]);
    setSavedAsModelMsg('');
  };

  const openBlankForm = (prefill?: Partial<Asset>) => {
    setEditingAsset(null);
    setName(prefill?.name ?? '');
    setAssetTag(prefill?.assetTag ?? '');
    setCategory(prefill?.category ?? 'Gaming PCs');
    setStatus(prefill?.status ?? 'Unknown');
    setManufacturer(prefill?.manufacturer ?? '');
    setModel(prefill?.model ?? '');
    setModelId(prefill?.modelId ?? '');
    setSerialNumber('');
    const matchedStation = prefill?.stationId
      ? activeClientStations.find((s) => s.id === prefill.stationId)
      : prefill?.stationName
        ? activeClientStations.find(
            (s) => s.name.trim().toLowerCase() === prefill.stationName!.trim().toLowerCase()
          )
        : undefined;
    setStationId(matchedStation?.id ?? prefill?.stationId ?? '');
    setStationName(matchedStation?.name ?? prefill?.stationName ?? '');
    setLocation(prefill?.location ?? matchedStation?.zone ?? '');
    setOperatingSystem(prefill?.operatingSystem ?? '');
    setSoftwareVersion(prefill?.softwareVersion ?? '');
    setFirmwareVersion(prefill?.firmwareVersion ?? '');
    setIpAddress('');
    setMacAddress('');
    setWarrantyExpiry(prefill?.warrantyExpiry ?? '');
    setSpecs(prefill?.specs ?? '');
    setNotes(prefill?.notes ?? '');
    setPhotos([]);
    setTroubleshootingGuide(
      (prefill?.troubleshootingGuide ?? []).map((step) => ({
        ...step,
        id: createUuid(),
        completed: false,
        observation: '',
      }))
    );
    resetDocTools();
    setShowAssetAdvanced(false);
    setFormError('');
    setShowForm(true);
  };

  const openEditForm = (asset: Asset) => {
    setEditingAsset(asset);
    setName(asset.name);
    setAssetTag(asset.assetTag);
    setCategory(asset.category);
    setStatus(asset.status);
    setManufacturer(asset.manufacturer);
    setModel(asset.model);
    setModelId(asset.modelId || '');
    setSerialNumber(asset.serialNumber);
    setStationId(asset.stationId || '');
    setStationName(asset.stationName);
    setLocation(asset.location);
    setOperatingSystem(asset.operatingSystem);
    setSoftwareVersion(asset.softwareVersion);
    setFirmwareVersion(asset.firmwareVersion);
    setIpAddress(asset.ipAddress);
    setMacAddress(asset.macAddress);
    setWarrantyExpiry(asset.warrantyExpiry);
    setSpecs(asset.specs);
    setNotes(asset.notes);
    setPhotos(asset.photos);
    setTroubleshootingGuide(asset.troubleshootingGuide ?? []);
    resetDocTools();
    setShowAssetAdvanced(
      Boolean(
        asset.operatingSystem ||
          asset.softwareVersion ||
          asset.firmwareVersion ||
          asset.ipAddress ||
          asset.macAddress ||
          asset.warrantyExpiry ||
          asset.specs ||
          asset.notes ||
          asset.photos.length > 0
      )
    );
    setFormError('');
    setShowForm(true);
  };

  const handleApplyHardwareModel = (chosenModelId: string) => {
    setModelId(chosenModelId);
    if (!chosenModelId) return;
    const found = activeAssetModels.find((m) => m.id === chosenModelId);
    if (!found) return;
    setCategory(found.category);
    if (found.manufacturer) setManufacturer(found.manufacturer);
    if (found.model) setModel(found.model);
    if (found.operatingSystem) setOperatingSystem(found.operatingSystem);
    if (found.specs) setSpecs(found.specs);
    if (!name.trim() && found.name) {
      setName(found.name);
    }
    if (found.troubleshootingGuide && found.troubleshootingGuide.length > 0 && troubleshootingGuide.length === 0) {
      setTroubleshootingGuide(
        found.troubleshootingGuide.map((step) => ({
          ...step,
          id: createUuid(),
          completed: false,
          observation: '',
        }))
      );
    }
  };

  const handleSaveAssetFieldsAsModel = async () => {
    const label = [manufacturer.trim(), model.trim()].filter(Boolean).join(' ') || name.trim();
    if (!label) {
      setFormError('Enter a Make/Model or Asset Name before saving as a Hardware Model.');
      return;
    }
    const created = await saveAssetModel({
      name: label,
      category,
      manufacturer: manufacturer.trim(),
      model: model.trim() || label,
      operatingSystem: operatingSystem.trim(),
      specs: specs.trim(),
      troubleshootingGuide: includeGuideInSave ? troubleshootingGuide : [],
      archived: false,
    });
    setModelId(created.id);
    setSavedAsModelMsg(`Saved "${created.name}" (${created.readableId}) to Hardware Models Catalog.`);
    setTimeout(() => setSavedAsModelMsg(''), 3500);
  };

  const openStationModal = (station?: Station, prefillName = '', prefillZone = '') => {
    setEditingStation(station || null);
    setStName(station?.name || prefillName);
    setStZone(station?.zone || prefillZone);
    setStType(station?.stationType || '');
    setStPowerNotes(station?.powerNetworkNotes || '');
    setStNotes(station?.notes || '');
    setStError('');
    setShowStationModal(true);
  };

  const handleSaveStationSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!stName.trim()) {
      setStError('Station name is required.');
      return;
    }
    const targetClientId =
      editingStation?.clientId || activeClientId || db.clients[0]?.id || '';
    if (!targetClientId) {
      setStError('Please create or select a client workspace first.');
      return;
    }
    const saved = await saveStation({
      id: editingStation?.id,
      clientId: targetClientId,
      name: stName.trim(),
      zone: stZone.trim(),
      stationType: stType.trim(),
      powerNetworkNotes: stPowerNotes.trim(),
      notes: stNotes.trim(),
      archived: editingStation?.archived ?? false,
    });
    setShowStationModal(false);
    setExpandedStations((prev) => ({...prev, [`id:${saved.id}`]: true}));
  };

  const openCloneModal = (group: StationGroupRow) => {
    setCloneSourceGroup(group);
    setCloneTargetName(`${group.stationName} (Copy)`);
    setCloneTargetZone(group.zone);
    setCloneAssetIds(group.assets.map((a) => a.id));
  };

  const handleConfirmCloneStation = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!cloneSourceGroup || !cloneTargetName.trim() || cloneBusy) return;
    setCloneBusy(true);
    try {
      const clientId =
        cloneSourceGroup.station?.clientId ||
        cloneSourceGroup.assets[0]?.clientId ||
        activeClientId ||
        db.clients[0]?.id ||
        '';
      const {station} = await cloneStationWithAssets({
        sourceStationId: cloneSourceGroup.station?.id,
        sourceStationName: cloneSourceGroup.stationName,
        clientId,
        targetName: cloneTargetName.trim(),
        targetZone: cloneTargetZone.trim(),
        sourceAssetIds: cloneAssetIds,
      });
      setCloneSourceGroup(null);
      setExpandedStations((prev) => ({...prev, [`id:${station.id}`]: true}));
    } finally {
      setCloneBusy(false);
    }
  };

  const openModelForm = (mdl?: AssetModel) => {
    setEditingModel(mdl || null);
    setMdlName(mdl?.name || '');
    setMdlCategory(mdl?.category || 'Gaming PCs');
    setMdlManufacturer(mdl?.manufacturer || '');
    setMdlModel(mdl?.model || '');
    setMdlOs(mdl?.operatingSystem || '');
    setMdlSpecs(mdl?.specs || '');
    setMdlSyncLinked(true);
    setMdlError('');
  };

  const handleSaveModelSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!mdlName.trim()) {
      setMdlError('Model template name is required.');
      return;
    }
    await saveAssetModel(
      {
        id: editingModel?.id,
        name: mdlName.trim(),
        category: mdlCategory,
        manufacturer: mdlManufacturer.trim(),
        model: mdlModel.trim(),
        operatingSystem: mdlOs.trim(),
        specs: mdlSpecs.trim(),
        troubleshootingGuide: editingModel?.troubleshootingGuide || [],
        archived: false,
      },
      Boolean(editingModel && mdlSyncLinked)
    );
    openModelForm(undefined);
  };

  const handlePhotoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files || files.length === 0) return;
    for (const file of Array.from(files)) {
      const dataUrl = await compressImageFile(file);
      setPhotos((prev) => [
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

  const handleSearchManualsInModal = async () => {
    if (searchingDocs) return;
    if (!isOnline) {
      setDocSearchError('Offline: manual web search requires internet connectivity.');
      return;
    }
    if (!manufacturer.trim() && !model.trim() && !name.trim() && !docQuery.trim()) {
      setDocSearchError('Enter Manufacturer, Model, Asset Name, or a search query first.');
      return;
    }

    setSearchingDocs(true);
    setDocSearchError('');
    try {
      const res = await fetch('/api/docs/search', {
        method: 'POST',
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({
          manufacturer: manufacturer.trim(),
          model: model.trim(),
          category,
          assetName: name.trim(),
          query: docQuery.trim(),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setDocSearchError(data.error || 'Could not search manuals right now.');
        return;
      }

      const guideText = typeof data.summaryGuide === 'string' ? data.summaryGuide : '';
      setDocSearchSummary(guideText);
      setDocSearchSources(Array.isArray(data.sources) ? data.sources : []);

      const parsedSteps = parseTroubleshootingStepsFromGuide(guideText);
      if (parsedSteps.length > 0) {
        setTroubleshootingGuide((prev) => {
          const existingNormalized = new Set(prev.map((s) => s.instruction.toLowerCase()));
          const additions: TroubleshootingStep[] = parsedSteps
            .filter((step) => !existingNormalized.has(step.toLowerCase()))
            .map((instruction) => ({
              id: createUuid(),
              instruction,
              sourceLabel: 'Manufacturer / AI Search Reference (Unconfirmed)',
              completed: false,
              observation: '',
            }));
          return [...prev, ...additions];
        });
      }
    } catch (err) {
      setDocSearchError(
        err instanceof Error ? err.message : 'Network error searching technical documentation.'
      );
    } finally {
      setSearchingDocs(false);
    }
  };

  const fetchDocumentFromUrl = async (
    rawUrl: string,
    suggestedTitle?: string
  ): Promise<QueuedAssetDoc | null> => {
    const cleanUrl = rawUrl.trim();
    if (!isSafeExternalUrl(cleanUrl)) {
      throw new Error('Enter a valid http:// or https:// URL.');
    }
    if (!isOnline) {
      throw new Error('Offline: downloading from a URL requires internet connectivity.');
    }

    const res = await fetch('/api/docs/fetch', {
      method: 'POST',
      headers: {'Content-Type': 'application/json'},
      body: JSON.stringify({url: cleanUrl}),
    });
    const data = await res.json();
    if (!res.ok) {
      throw new Error(data.error || 'Could not download document from URL.');
    }

    if (data.kind === 'pdf') {
      return {
        localId: createUuid(),
        title: (suggestedTitle || data.title || `${name || model || 'Asset'} Manual`).trim(),
        category: 'Manufacturer Manual',
        manufacturer: manufacturer.trim(),
        contentText: `Downloaded PDF manual (${Math.max(1, Math.round((data.byteLength || 0) / 1024))} KB) stored offline.`,
        sourceUrl: data.sourceUrl || cleanUrl,
        attachment: {
          id: createUuid(),
          name: data.filename || 'manual.pdf',
          mimeType: data.mimeType || 'application/pdf',
          dataUrl: data.dataUrl,
          addedAt: new Date().toISOString(),
        },
        isUnverifiedReference: true,
      };
    }

    const contentText = typeof data.contentText === 'string' ? data.contentText : '';
    return {
      localId: createUuid(),
      title: (suggestedTitle || data.title || `${name || model || 'Asset'} Support Guide`).trim(),
      category: 'Configuration Guide',
      manufacturer: manufacturer.trim(),
      contentText,
      sourceUrl: data.sourceUrl || cleanUrl,
      isUnverifiedReference: true,
    };
  };

  const handleFetchModalUrl = async (rawUrl: string, suggestedTitle?: string) => {
    if (fetchingUrl) return;
    setFetchingUrl(rawUrl);
    setDocSearchError('');
    try {
      const queued = await fetchDocumentFromUrl(rawUrl, suggestedTitle);
      if (queued) {
        setQueuedDocs((prev) => [...prev, queued]);
        if (queued.contentText && !queued.attachment) {
          const parsedSteps = parseTroubleshootingStepsFromGuide(queued.contentText);
          if (parsedSteps.length > 0) {
            setTroubleshootingGuide((prev) => {
              const existing = new Set(prev.map((s) => s.instruction.toLowerCase()));
              const additions = parsedSteps
                .filter((s) => !existing.has(s.toLowerCase()))
                .map((instruction) => ({
                  id: createUuid(),
                  instruction,
                  sourceLabel: `Fetched Guide (${queued.title})`,
                  completed: false,
                  observation: '',
                }));
              return [...prev, ...additions];
            });
          }
        }
        if (rawUrl === directDocUrl) {
          setDirectDocUrl('');
        }
      }
    } catch (err) {
      setDocSearchError(
        err instanceof Error ? err.message : 'Unable to download technical document.'
      );
    } finally {
      setFetchingUrl(null);
    }
  };

  const handleAddGuideStepInModal = () => {
    const text = newGuideStepText.trim();
    if (!text) return;
    setTroubleshootingGuide((prev) => [
      ...prev,
      {
        id: createUuid(),
        instruction: text,
        sourceLabel: 'Standard Asset Process',
        completed: false,
        observation: '',
      },
    ]);
    setNewGuideStepText('');
  };

  const handleSaveAsset = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) {
      setFormError('Asset name is required.');
      return;
    }
    const targetClientId =
      editingAsset?.clientId || activeClientId || db.clients[0]?.id || '';
    if (!targetClientId) {
      setFormError('Please create or select a client first.');
      return;
    }

    const saved = await saveAsset({
      id: editingAsset?.id,
      clientId: targetClientId,
      name: name.trim(),
      assetTag: assetTag.trim(),
      category,
      status,
      manufacturer: manufacturer.trim(),
      model: model.trim(),
      modelId: modelId || undefined,
      serialNumber: serialNumber.trim(),
      stationId: stationId || undefined,
      stationName: stationName.trim(),
      location: location.trim(),
      purchaseDate: editingAsset?.purchaseDate || '',
      installDate: editingAsset?.installDate || '',
      warrantyExpiry,
      operatingSystem: operatingSystem.trim(),
      softwareVersion: softwareVersion.trim(),
      firmwareVersion: firmwareVersion.trim(),
      ipAddress: ipAddress.trim(),
      macAddress: macAddress.trim(),
      specs: specs.trim(),
      notes: notes.trim(),
      photos,
      troubleshootingGuide: includeGuideInSave ? troubleshootingGuide : [],
      archived: editingAsset?.archived ?? false,
    });

    for (const qd of queuedDocs) {
      await saveDocument({
        clientId: targetClientId,
        assetId: saved.id,
        incidentId: '',
        workOrderId: '',
        title: qd.title,
        category: qd.category,
        manufacturer: qd.manufacturer || manufacturer.trim(),
        description: `Linked to ${saved.readableId} (${saved.name})`,
        contentText: qd.contentText,
        sourceUrl: qd.sourceUrl,
        attachment: qd.attachment,
        isUnverifiedReference: qd.isUnverifiedReference ?? true,
        archived: false,
      });
    }

    if (saveGuideAsDoc && docSearchSummary.trim()) {
      await saveDocument({
        clientId: targetClientId,
        assetId: saved.id,
        incidentId: '',
        workOrderId: '',
        title: `${saved.name} — Troubleshooting & Processes Guide`,
        category: 'Troubleshooting Guide',
        manufacturer: manufacturer.trim(),
        description: `Search-compiled guide for ${saved.readableId}`,
        contentText: docSearchSummary.trim(),
        sourceUrl: docSearchSources.find((s) => isSafeExternalUrl(s.uri))?.uri,
        isUnverifiedReference: true,
        archived: false,
      });
    }

    setShowForm(false);
    setSelectedAssetId(saved.id);
  };

  // Client base assets (before search/audit filters)
  const clientAssetsBase = useMemo(
    () =>
      db.assets.filter(
        (a) =>
          (!activeClientId || a.clientId === activeClientId) &&
          (showArchived || !a.archived)
      ),
    [db.assets, activeClientId, showArchived]
  );

  const auditFlaggedTotal = useMemo(
    () => clientAssetsBase.filter((a) => getAssetAuditIssues(a).length > 0).length,
    [clientAssetsBase]
  );

  const filteredAssets = useMemo(() => {
    const q = search.trim().toLowerCase();
    return clientAssetsBase.filter((a) => {
      if (categoryFilter !== 'ALL' && a.category !== categoryFilter) return false;
      if (statusFilter !== 'ALL' && a.status !== statusFilter) return false;
      if (auditOnly && getAssetAuditIssues(a).length === 0) return false;
      if (stationFilter === 'UNASSIGNED') {
        if (a.stationId || a.stationName.trim()) return false;
      } else if (stationFilter !== 'ALL') {
        const stObj = activeClientStations.find((s) => s.id === stationFilter);
        const matchesId = a.stationId === stationFilter;
        const matchesName =
          stObj && a.stationName.trim().toLowerCase() === stObj.name.trim().toLowerCase();
        if (!matchesId && !matchesName) return false;
      }
      if (!q) return true;
      return (
        a.readableId.toLowerCase().includes(q) ||
        a.name.toLowerCase().includes(q) ||
        a.serialNumber.toLowerCase().includes(q) ||
        a.manufacturer.toLowerCase().includes(q) ||
        a.model.toLowerCase().includes(q) ||
        a.stationName.toLowerCase().includes(q) ||
        a.location.toLowerCase().includes(q) ||
        a.ipAddress.toLowerCase().includes(q) ||
        a.assetTag.toLowerCase().includes(q)
      );
    });
  }, [
    clientAssetsBase,
    categoryFilter,
    statusFilter,
    auditOnly,
    stationFilter,
    activeClientStations,
    search,
  ]);

  const stationHealthSummaries = useMemo(
    () =>
      calculateStationHealth(
        filteredAssets,
        db.incidents.filter((i) => !activeClientId || i.clientId === activeClientId),
        activeClientStations
      ),
    [filteredAssets, db.incidents, activeClientId, activeClientStations]
  );

  const hasNarrowingFilter = Boolean(
    search.trim() ||
      categoryFilter !== 'ALL' ||
      statusFilter !== 'ALL' ||
      auditOnly
  );

  // Build collapsible station cards list (normalized to prevent duplicate station rows)
  const stationGroups: StationGroupRow[] = useMemo(() => {
    const stationById = new Map<string, Station>();
    const stationByNormKey = new Map<string, Station>();
    for (const s of activeClientStations) {
      stationById.set(s.id, s);
      const nKey = normalizeStationKey(s.clientId, s.name);
      if (!stationByNormKey.has(nKey)) {
        stationByNormKey.set(nKey, s);
      }
    }

    const openIncidentsByAsset = new Map<string, number>();
    for (const inc of db.incidents) {
      if (isIncidentOpen(inc) && inc.assetId) {
        openIncidentsByAsset.set(inc.assetId, (openIncidentsByAsset.get(inc.assetId) || 0) + 1);
      }
    }

    const buckets = new Map<string, {station?: Station; stationName: string; assets: Asset[]; isUnassigned: boolean}>();

    // Seed formal stations when no asset-narrowing filter hides empty stations (or station matches filter/search)
    const q = search.trim().toLowerCase();
    for (const st of activeClientStations) {
      if (stationFilter === 'UNASSIGNED') continue;
      if (stationFilter !== 'ALL' && stationFilter !== st.id) continue;
      const matchesSearchQuery =
        !q ||
        st.name.toLowerCase().includes(q) ||
        st.zone.toLowerCase().includes(q) ||
        st.readableId.toLowerCase().includes(q);
      if (!hasNarrowingFilter || matchesSearchQuery) {
        const key = `norm:${normalizeStationKey(st.clientId, st.name)}`;
        if (!buckets.has(key)) {
          buckets.set(key, {
            station: st,
            stationName: st.name,
            assets: [],
            isUnassigned: false,
          });
        }
      }
    }

    for (const asset of filteredAssets) {
      const linkedById = asset.stationId ? stationById.get(asset.stationId) : undefined;
      const linkedStation =
        (linkedById
          ? stationByNormKey.get(normalizeStationKey(linkedById.clientId, linkedById.name)) ||
            linkedById
          : undefined) ||
        (asset.stationName.trim()
          ? stationByNormKey.get(normalizeStationKey(asset.clientId, asset.stationName))
          : undefined);
      if (linkedStation) {
        const key = `norm:${normalizeStationKey(linkedStation.clientId, linkedStation.name)}`;
        const existing = buckets.get(key) ?? {
          station: linkedStation,
          stationName: linkedStation.name,
          assets: [],
          isUnassigned: false,
        };
        existing.assets.push(asset);
        buckets.set(key, existing);
      } else if (asset.stationName.trim()) {
        const trimmed = asset.stationName.trim();
        const key = `norm:${normalizeStationKey(asset.clientId, trimmed)}`;
        const existing = buckets.get(key) ?? {
          stationName: trimmed,
          assets: [],
          isUnassigned: false,
        };
        existing.assets.push(asset);
        buckets.set(key, existing);
      } else {
        const key = 'unassigned';
        const existing = buckets.get(key) ?? {
          stationName: 'Unassigned Station',
          assets: [],
          isUnassigned: true,
        };
        existing.assets.push(asset);
        buckets.set(key, existing);
      }
    }

    const rows: StationGroupRow[] = [];
    for (const [groupKey, bucket] of buckets.entries()) {
      // If a narrowing filter is active (category, status, auditOnly), hide empty station buckets unless search explicitly matched station name
      if (
        (categoryFilter !== 'ALL' || statusFilter !== 'ALL' || auditOnly) &&
        bucket.assets.length === 0
      ) {
        continue;
      }

      const healthMatch = stationHealthSummaries.find(
        (s) =>
          (bucket.station?.id && s.stationId === bucket.station.id) ||
          s.stationName.toLowerCase() === bucket.stationName.toLowerCase()
      );
      const openIncidentCount = bucket.assets.reduce(
        (sum, a) => sum + (openIncidentsByAsset.get(a.id) || 0),
        0
      );
      const auditFlagCount = bucket.assets.reduce(
        (sum, a) => sum + (getAssetAuditIssues(a).length > 0 ? 1 : 0),
        0
      );

      let overallStatus: AssetStatus = healthMatch?.overallStatus ?? 'Unknown';
      if (bucket.assets.length === 0) overallStatus = 'Unknown';
      else if (!healthMatch) {
        if (bucket.assets.some((a) => a.status === 'Offline')) overallStatus = 'Offline';
        else if (bucket.assets.some((a) => a.status === 'Degraded') || openIncidentCount > 0)
          overallStatus = 'Degraded';
        else if (bucket.assets.some((a) => a.status === 'Under Maintenance'))
          overallStatus = 'Under Maintenance';
        else if (bucket.assets.every((a) => a.status === 'Unknown')) overallStatus = 'Unknown';
        else overallStatus = 'Operational';
      }

      rows.push({
        groupKey,
        station: bucket.station,
        stationName: bucket.stationName,
        zone: bucket.station?.zone || '',
        stationType: bucket.station?.stationType || '',
        overallStatus,
        operationalCount: bucket.assets.filter((a) => a.status === 'Operational').length,
        attentionCount: bucket.assets.filter(
          (a) => a.status === 'Degraded' || a.status === 'Offline' || a.status === 'Under Maintenance'
        ).length,
        openIncidentCount,
        auditFlagCount,
        assets: bucket.assets,
        isUnassigned: bucket.isUnassigned,
      });
    }

    return rows.sort((a, b) => {
      if (a.isUnassigned !== b.isUnassigned) return a.isUnassigned ? 1 : -1;
      return a.stationName.localeCompare(b.stationName);
    });
  }, [
    activeClientStations,
    db.incidents,
    filteredAssets,
    stationHealthSummaries,
    stationFilter,
    hasNarrowingFilter,
    search,
    categoryFilter,
    statusFilter,
    auditOnly,
  ]);

  const selectedSet = useMemo(() => new Set(selectedAssetIds), [selectedAssetIds]);
  const allFilteredSelected =
    filteredAssets.length > 0 && filteredAssets.every((a) => selectedSet.has(a.id));

  const toggleSelectAsset = (id: string) => {
    setSelectedAssetIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  const toggleSelectStationAssets = (assetsInStation: Asset[]) => {
    const ids = assetsInStation.map((a) => a.id);
    const allChecked = ids.length > 0 && ids.every((id) => selectedSet.has(id));
    setSelectedAssetIds((prev) => {
      if (allChecked) {
        const removeSet = new Set(ids);
        return prev.filter((id) => !removeSet.has(id));
      }
      return Array.from(new Set([...prev, ...ids]));
    });
  };

  const handleBulkMoveStation = async () => {
    if (!bulkStationTarget || selectedAssetIds.length === 0 || bulkBusy) return;
    setBulkBusy(true);
    try {
      const targetSt = activeClientStations.find((s) => s.id === bulkStationTarget);
      if (targetSt) {
        await bulkUpdateAssets(selectedAssetIds, {
          stationId: targetSt.id,
          stationName: targetSt.name,
          ...(targetSt.zone ? {location: targetSt.zone} : {}),
        });
      }
      setBulkStationTarget('');
      setSelectedAssetIds([]);
    } finally {
      setBulkBusy(false);
    }
  };

  const handleBulkSetLocation = async () => {
    if (!bulkLocationInput.trim() || selectedAssetIds.length === 0 || bulkBusy) return;
    setBulkBusy(true);
    try {
      await bulkUpdateAssets(selectedAssetIds, {location: bulkLocationInput.trim()});
      setBulkLocationInput('');
      setSelectedAssetIds([]);
    } finally {
      setBulkBusy(false);
    }
  };

  const handleBulkSetStatus = async () => {
    if (selectedAssetIds.length === 0 || bulkBusy) return;
    setBulkBusy(true);
    try {
      await bulkUpdateAssets(selectedAssetIds, {status: bulkStatusTarget});
      setSelectedAssetIds([]);
    } finally {
      setBulkBusy(false);
    }
  };

  const handleBulkArchive = async () => {
    if (selectedAssetIds.length === 0 || bulkBusy) return;
    setBulkBusy(true);
    try {
      await bulkUpdateAssets(selectedAssetIds, {archived: true});
      setSelectedAssetIds([]);
    } finally {
      setBulkBusy(false);
    }
  };

  const handleInlineStatusChange = async (asset: Asset, nextStatus: AssetStatus) => {
    if (asset.status === nextStatus) return;
    await saveAsset({
      ...asset,
      status: nextStatus,
    });
  };

  const handleExpandAll = () => {
    const next: Record<string, boolean> = {};
    for (const g of stationGroups) next[g.groupKey] = true;
    setExpandedStations(next);
  };

  const handleCollapseAll = () => {
    setExpandedStations({});
  };

  const selectedAsset = selectedAssetId
    ? db.assets.find((a) => a.id === selectedAssetId) || null
    : null;

  const handleExportInventoryPdf = () => {
    const client = db.clients.find((c) => c.id === activeClientId);
    const blob = generateInventoryAuditPdf(client, filteredAssets, db.settings);
    openPdfPreview(
      blob,
      `sakinah-tech-inventory-${new Date().toISOString().slice(0, 10)}.pdf`,
      'Equipment Discovery & Inventory Report'
    );
  };

  const assetIncidents = selectedAsset
    ? db.incidents.filter((i) => i.assetId === selectedAsset.id)
    : [];
  const assetWOs = selectedAsset
    ? db.workOrders.filter((w) => w.assetId === selectedAsset.id)
    : [];
  const assetMaintenance = selectedAsset
    ? db.maintenanceSchedules.filter((m) => m.assetId === selectedAsset.id)
    : [];
  const assetDocuments = selectedAsset
    ? db.documents.filter((d) => !d.archived && d.assetId === selectedAsset.id)
    : [];
  const stationPeers =
    selectedAsset && (selectedAsset.stationId || selectedAsset.stationName)
      ? db.assets.filter(
          (a) =>
            !a.archived &&
            a.id !== selectedAsset.id &&
            a.clientId === selectedAsset.clientId &&
            ((selectedAsset.stationId && a.stationId === selectedAsset.stationId) ||
              (selectedAsset.stationName &&
                a.stationName.trim().toLowerCase() ===
                  selectedAsset.stationName.trim().toLowerCase()))
        )
      : [];
  const selectedAssetModel = selectedAsset?.modelId
    ? (db.assetModels || []).find((m) => m.id === selectedAsset.modelId)
    : undefined;

  const handleToggleDetailGuideStep = async (stepId: string) => {
    if (!selectedAsset) return;
    const current = selectedAsset.troubleshootingGuide ?? [];
    await saveAsset({
      ...selectedAsset,
      troubleshootingGuide: current.map((s) =>
        s.id === stepId ? {...s, completed: !s.completed} : s
      ),
    });
  };

  const handleUpdateDetailGuideObs = async (stepId: string, observation: string) => {
    if (!selectedAsset) return;
    const current = selectedAsset.troubleshootingGuide ?? [];
    await saveAsset({
      ...selectedAsset,
      troubleshootingGuide: current.map((s) =>
        s.id === stepId ? {...s, observation} : s
      ),
    });
  };

  const handleAddDetailGuideStep = async () => {
    if (!selectedAsset || !detailGuideStepText.trim()) return;
    const current = selectedAsset.troubleshootingGuide ?? [];
    await saveAsset({
      ...selectedAsset,
      troubleshootingGuide: [
        ...current,
        {
          id: createUuid(),
          instruction: detailGuideStepText.trim(),
          sourceLabel: 'Technician Process Step',
          completed: false,
          observation: '',
        },
      ],
    });
    setDetailGuideStepText('');
  };

  const handleRemoveDetailGuideStep = async (stepId: string) => {
    if (!selectedAsset) return;
    const current = selectedAsset.troubleshootingGuide ?? [];
    await saveAsset({
      ...selectedAsset,
      troubleshootingGuide: current.filter((s) => s.id !== stepId),
    });
  };

  const handleFetchDetailDocUrl = async () => {
    if (!selectedAsset || !detailDocUrl.trim() || detailDocLoading) return;
    const cleanUrl = detailDocUrl.trim();
    if (!isSafeExternalUrl(cleanUrl)) {
      setDetailDocFeedback('Enter a valid http:// or https:// URL.');
      return;
    }
    if (!isOnline) {
      setDetailDocFeedback('Offline: downloading from URL requires internet.');
      return;
    }
    setDetailDocLoading(true);
    setDetailDocFeedback('');
    try {
      const res = await fetch('/api/docs/fetch', {
        method: 'POST',
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({url: cleanUrl}),
      });
      const data = await res.json();
      if (!res.ok) {
        setDetailDocFeedback(data.error || 'Could not download document from URL.');
        return;
      }

      if (data.kind === 'pdf') {
        await saveDocument({
          clientId: selectedAsset.clientId,
          assetId: selectedAsset.id,
          incidentId: '',
          workOrderId: '',
          title: data.title || `${selectedAsset.name} Manual`,
          category: 'Manufacturer Manual',
          manufacturer: selectedAsset.manufacturer,
          description: `Downloaded offline for ${selectedAsset.readableId}`,
          contentText: `Downloaded PDF manual (${Math.max(1, Math.round((data.byteLength || 0) / 1024))} KB) stored offline.`,
          sourceUrl: data.sourceUrl || cleanUrl,
          attachment: {
            id: createUuid(),
            name: data.filename || 'manual.pdf',
            mimeType: data.mimeType || 'application/pdf',
            dataUrl: data.dataUrl,
            addedAt: new Date().toISOString(),
          },
          isUnverifiedReference: true,
          archived: false,
        });
      } else {
        await saveDocument({
          clientId: selectedAsset.clientId,
          assetId: selectedAsset.id,
          incidentId: '',
          workOrderId: '',
          title: data.title || `${selectedAsset.name} Support Doc`,
          category: 'Configuration Guide',
          manufacturer: selectedAsset.manufacturer,
          description: `Fetched reference for ${selectedAsset.readableId}`,
          contentText: data.contentText || '',
          sourceUrl: data.sourceUrl || cleanUrl,
          isUnverifiedReference: true,
          archived: false,
        });
      }
      setDetailDocUrl('');
      setDetailDocFeedback('Saved offline to Technical Documents.');
    } catch (err) {
      setDetailDocFeedback(err instanceof Error ? err.message : 'Download error.');
    } finally {
      setDetailDocLoading(false);
    }
  };

  return (
    <>
      {selectedAsset ? (
        <div className="space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-2.5">
            <button
              type="button"
              onClick={() => setSelectedAssetId(null)}
              className="min-h-[40px] px-3 rounded-lg border border-app-border bg-app-surface text-xs sm:text-sm font-semibold inline-flex items-center gap-1.5 text-app-text hover:bg-app-surface-2/60 transition-colors whitespace-nowrap"
            >
              <ArrowLeft className="w-4 h-4" />
              <span>Back to Assets</span>
            </button>

            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() =>
                  launchAiAssistant(
                    `Provide discovery audit checks, common failure modes, and preventive maintenance checklist for ${selectedAsset.readableId} (${selectedAsset.name}, ${selectedAsset.manufacturer} ${selectedAsset.model}, Category: ${selectedAsset.category}).`,
                    'troubleshoot'
                  )
                }
                className="min-h-[40px] px-3 rounded-lg border border-app-info/60 bg-app-info/10 text-app-info text-xs sm:text-[13px] font-semibold inline-flex items-center gap-1.5 hover:border-app-info transition-colors whitespace-nowrap"
              >
                <Bot className="w-4 h-4" />
                <span>Ask AI</span>
              </button>
              <button
                type="button"
                onClick={() => setQrAsset(selectedAsset)}
                className="min-h-[40px] px-3 rounded-lg border border-app-border bg-app-surface text-xs sm:text-[13px] font-semibold inline-flex items-center gap-1.5 text-app-text hover:border-app-accent/70 transition-colors whitespace-nowrap"
              >
                <QrCode className="w-4 h-4 text-app-accent-text" />
                <span>QR Tag</span>
              </button>
              <button
                type="button"
                onClick={() => openEditForm(selectedAsset)}
                className="min-h-[40px] px-3 rounded-lg border border-app-border bg-app-surface text-xs sm:text-[13px] font-semibold inline-flex items-center gap-1.5 text-app-text hover:border-app-info/70 transition-colors whitespace-nowrap"
              >
                <Edit3 className="w-4 h-4 text-app-info" />
                <span>Edit</span>
              </button>
              <button
                type="button"
                onClick={() =>
                  openBlankForm({
                    name: `${selectedAsset.name} (Copy)`,
                    category: selectedAsset.category,
                    manufacturer: selectedAsset.manufacturer,
                    model: selectedAsset.model,
                    modelId: selectedAsset.modelId,
                    stationId: selectedAsset.stationId,
                    stationName: selectedAsset.stationName,
                    location: selectedAsset.location,
                    operatingSystem: selectedAsset.operatingSystem,
                    specs: selectedAsset.specs,
                    troubleshootingGuide: selectedAsset.troubleshootingGuide,
                    status: 'Unknown',
                  })
                }
                className="min-h-[40px] px-3 rounded-lg border border-app-border bg-app-surface text-xs sm:text-[13px] font-semibold inline-flex items-center gap-1.5 text-app-text hover:bg-app-surface-2/60 transition-colors whitespace-nowrap"
              >
                <Copy className="w-4 h-4" />
                <span>Clone Template</span>
              </button>
            </div>
          </div>

          <div className={designLayout === 'tiles' ? 'ops-panel overflow-hidden' : 'border-y border-app-border overflow-hidden'}>
            <div className={designLayout === 'tiles' ? 'p-5 flex flex-col sm:flex-row sm:items-start justify-between gap-4' : 'py-5 flex flex-col sm:flex-row sm:items-start justify-between gap-4'}>
              <div className="min-w-0">
                <p className="text-xs font-mono-tabular text-app-soft">
                  {selectedAsset.readableId}
                  {selectedAsset.assetTag ? ` · Tag: ${selectedAsset.assetTag}` : ''} · {selectedAsset.category}
                  {selectedAssetModel ? ` · Model: ${selectedAssetModel.readableId}` : ''}
                </p>
                <h1 className="font-display text-xl sm:text-2xl font-bold tracking-tight mt-1 text-app-text">
                  {selectedAsset.name}
                </h1>
                <p className="text-sm text-app-muted mt-1">
                  {[selectedAsset.manufacturer, selectedAsset.model].filter(Boolean).join(' ') || 'Manufacturer/Model not yet recorded'}
                  {selectedAsset.stationName ? ` · Station: ${selectedAsset.stationName}` : ''}
                </p>
                {(() => {
                  const flags = getAssetAuditIssues(selectedAsset);
                  if (flags.length === 0) return null;
                  return (
                    <p className="text-xs font-semibold text-amber-600 dark:text-amber-400 mt-2 inline-flex items-center gap-1.5">
                      <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                      <span>Audit needed: {flags.join(' · ')}</span>
                    </p>
                  );
                })()}
              </div>
              <div className="flex flex-col sm:items-end gap-2.5 shrink-0">
                <StatusLabel status={selectedAsset.status} />
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => onCreateIncidentForAsset(selectedAsset.id)}
                    className="min-h-[38px] px-3.5 rounded-lg bg-app-accent hover:bg-app-accent-hover text-app-accent-fg text-xs font-semibold whitespace-nowrap transition-colors"
                  >
                    Log Issue
                  </button>
                  <button
                    type="button"
                    onClick={() => onCreateWorkOrderForAsset(selectedAsset.id)}
                    className="min-h-[38px] px-3.5 rounded-lg border border-app-info/60 text-app-info text-xs font-semibold hover:bg-app-info/10 whitespace-nowrap transition-colors"
                  >
                    New Work Order
                  </button>
                </div>
              </div>
            </div>

            {/* Structured Hairline Hardware & Network Matrix */}
            <div className={`grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 border-t border-app-border divide-y sm:divide-y-0 sm:divide-x divide-app-border ${designLayout === 'tiles' ? 'bg-app-surface-2/25' : ''}`}>
              <div className="p-3.5 border-r sm:border-r-0 border-app-border">
                <p className="font-kicker text-app-soft">Serial Number</p>
                <p className="text-xs sm:text-sm font-mono-tabular font-semibold mt-1 text-app-text truncate">
                  {selectedAsset.serialNumber || '—'}
                </p>
              </div>
              <div className="p-3.5">
                <p className="font-kicker text-app-soft">Location</p>
                <p className="text-xs sm:text-sm font-semibold mt-1 text-app-text truncate">
                  {selectedAsset.location || '—'}
                </p>
              </div>
              <div className="p-3.5 border-r sm:border-r-0 border-app-border">
                <p className="font-kicker text-app-soft">OS / Platform</p>
                <p className="text-xs sm:text-sm font-semibold mt-1 text-app-text truncate">
                  {selectedAsset.operatingSystem || '—'}
                </p>
              </div>
              <div className="p-3.5">
                <p className="font-kicker text-app-soft">Firmware / App</p>
                <p className="text-xs sm:text-sm font-mono-tabular font-semibold mt-1 text-app-text truncate">
                  {[selectedAsset.firmwareVersion, selectedAsset.softwareVersion].filter(Boolean).join(' / ') || '—'}
                </p>
              </div>
              <div className="p-3.5 border-r sm:border-r-0 border-app-border">
                <p className="font-kicker text-app-soft">IP / MAC</p>
                <p className="text-xs sm:text-sm font-mono-tabular font-semibold mt-1 text-app-text truncate">
                  {[selectedAsset.ipAddress, selectedAsset.macAddress].filter(Boolean).join(' · ') || '—'}
                </p>
              </div>
              <div className="p-3.5">
                <p className="font-kicker text-app-soft">Warranty</p>
                <p className="text-xs sm:text-sm font-mono-tabular font-semibold mt-1 text-app-text truncate">
                  {selectedAsset.warrantyExpiry || '—'}
                </p>
              </div>
            </div>

          {(selectedAsset.specs || selectedAsset.notes) && (
              <div className="p-5 border-t border-app-border grid grid-cols-1 md:grid-cols-2 gap-4">
                {selectedAsset.specs && (
                  <div>
                    <p className="font-kicker text-app-soft mb-1">Technical Specs</p>
                    <p className="text-sm whitespace-pre-wrap text-app-text">{selectedAsset.specs}</p>
                  </div>
                )}
                {selectedAsset.notes && (
                  <div>
                    <p className="font-kicker text-app-soft mb-1">Operational Notes</p>
                    <p className="text-sm whitespace-pre-wrap text-app-text">{selectedAsset.notes}</p>
                  </div>
                )}
              </div>
            )}

            {selectedAsset.photos.length > 0 && (
              <div className="p-5 border-t border-app-border">
                <p className="font-kicker text-app-soft mb-2.5">
                  Equipment Photos ({selectedAsset.photos.length})
                </p>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                  {selectedAsset.photos.map((photo) => (
                    <img
                      key={photo.id}
                      src={photo.dataUrl}
                      alt={photo.name}
                      className="w-full h-32 object-cover rounded-lg border border-app-border"
                    />
                  ))}
                </div>
              </div>
            )}

            <div className="px-5 py-3 border-t border-app-border bg-app-surface-2/25 flex justify-end">
              <button
                type="button"
                onClick={() => toggleArchiveAsset(selectedAsset.id)}
                className="min-h-[36px] px-3 rounded-lg text-xs font-semibold text-app-soft hover:text-rose-500 inline-flex items-center gap-1.5 transition-colors"
              >
                <Archive className="w-3.5 h-3.5" />
                <span>{selectedAsset.archived ? 'Unarchive Asset' : 'Retire / Archive Asset'}</span>
              </button>
            </div>
          </div>

          {/* Asset Troubleshooting Guide & Linked Technical Documents */}
          <div className={designLayout === 'tiles' ? 'grid grid-cols-1 lg:grid-cols-2 gap-5' : 'grid grid-cols-1 lg:grid-cols-2 gap-8 pt-2'}>
            <section className={designLayout === 'tiles' ? 'ops-panel p-5 space-y-3' : 'space-y-3'}>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <BookOpen className="w-4 h-4 text-app-accent-text" />
                  <h2 className="text-sm sm:text-base font-bold text-app-text">
                    Troubleshooting Guide & Processes ({selectedAsset.troubleshootingGuide?.length ?? 0})
                  </h2>
                </div>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => openEditForm(selectedAsset)}
                    className="min-h-[34px] px-2.5 rounded-lg border border-app-info/60 text-app-info text-xs font-semibold inline-flex items-center gap-1 whitespace-nowrap"
                  >
                    <Globe className="w-3.5 h-3.5" />
                    <span>Search Manuals</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => onCreateIncidentForAsset(selectedAsset.id)}
                    className="min-h-[34px] px-3 rounded-lg bg-app-accent hover:bg-app-accent-hover text-app-accent-fg text-xs font-semibold whitespace-nowrap"
                  >
                    Log Issue with Guide
                  </button>
                </div>
              </div>

              {!selectedAsset.troubleshootingGuide || selectedAsset.troubleshootingGuide.length === 0 ? (
                <p className="text-sm text-app-soft">
                  No troubleshooting steps or standard processes stored yet. Search manufacturer manuals or add custom steps below.
                </p>
              ) : (
                <div className="divide-y divide-app-border">
                  {selectedAsset.troubleshootingGuide.map((step) => (
                    <div key={step.id} className="py-2.5 space-y-2">
                      <div className="flex items-start justify-between gap-2">
                        <button
                          type="button"
                          onClick={() => handleToggleDetailGuideStep(step.id)}
                          className="flex-1 flex items-start gap-2.5 text-left min-h-[32px]"
                        >
                          {step.completed ? (
                            <CheckSquare className="w-4 h-4 text-app-accent-text shrink-0 mt-0.5" />
                          ) : (
                            <Square className="w-4 h-4 text-app-soft shrink-0 mt-0.5" />
                          )}
                          <div>
                            <p className={`text-sm font-medium text-app-text ${step.completed ? 'line-through text-app-soft' : ''}`}>
                              {step.instruction}
                            </p>
                            <p className="text-[11px] text-app-soft">{step.sourceLabel}</p>
                          </div>
                        </button>
                        <button
                          type="button"
                          onClick={() => handleRemoveDetailGuideStep(step.id)}
                          aria-label={`Remove step ${step.instruction}`}
                          className="min-h-[32px] min-w-[32px] flex items-center justify-center text-app-soft hover:text-rose-500"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                      <input
                        type="text"
                        value={step.observation}
                        onChange={(e) => handleUpdateDetailGuideObs(step.id, e.target.value)}
                        placeholder="Notes or baseline measurement..."
                        className="w-full min-h-[36px] px-3 rounded-lg border border-app-border bg-app-bg text-xs text-app-text"
                      />
                    </div>
                  ))}
                </div>
              )}

              <div className="flex gap-2 pt-2">
                <input
                  type="text"
                  value={detailGuideStepText}
                  onChange={(e) => setDetailGuideStepText(e.target.value)}
                  placeholder="Add calibration or troubleshooting process step..."
                  className="flex-1 min-h-[40px] px-3 rounded-lg border border-app-border bg-app-bg text-sm text-app-text"
                />
                <button
                  type="button"
                  onClick={handleAddDetailGuideStep}
                  className="min-h-[40px] px-4 rounded-lg bg-app-accent hover:bg-app-accent-hover text-app-accent-fg text-xs font-semibold shrink-0"
                >
                  Add Step
                </button>
              </div>
            </section>

            <section className={designLayout === 'tiles' ? 'ops-panel p-5 space-y-3' : 'space-y-3'}>
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <FileText className="w-4 h-4 text-app-info" />
                  <h2 className="text-sm sm:text-base font-bold text-app-text">
                    Technical Documents & Manuals ({assetDocuments.length})
                  </h2>
                </div>
              </div>

              <div className="flex flex-col sm:flex-row gap-2">
                <input
                  type="url"
                  value={detailDocUrl}
                  onChange={(e) => setDetailDocUrl(e.target.value)}
                  placeholder="https://... download manual PDF or support page offline"
                  aria-label="Download manual from URL"
                  className="flex-1 min-h-[40px] px-3 rounded-lg border border-app-border bg-app-bg text-xs text-app-text"
                />
                <button
                  type="button"
                  disabled={detailDocLoading || !detailDocUrl.trim()}
                  onClick={handleFetchDetailDocUrl}
                  className="min-h-[40px] px-4 rounded-lg border border-app-info text-app-info text-xs font-semibold inline-flex items-center justify-center gap-1.5 disabled:opacity-50 whitespace-nowrap shrink-0"
                >
                  {detailDocLoading ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Download className="w-3.5 h-3.5" />
                  )}
                  <span>Download URL</span>
                </button>
              </div>

              {detailDocFeedback && (
                <p className="text-xs font-semibold text-app-info">{detailDocFeedback}</p>
              )}

              {assetDocuments.length === 0 ? (
                <p className="text-sm text-app-soft">
                  No manuals or technical documents attached to this asset yet.
                </p>
              ) : (
                <div className="divide-y divide-app-border">
                  {assetDocuments.map((doc) => {
                    const isPdf = doc.attachment?.mimeType?.toLowerCase().includes('pdf');
                    const isExpanded = Boolean(expandedDocIds[doc.id]);
                    return (
                      <div key={doc.id} className="py-3 space-y-1.5">
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <p className="text-xs font-mono-tabular text-app-soft">
                              {doc.readableId} · {doc.category}
                              {doc.isUnverifiedReference ? ' · Unverified Reference' : ''}
                            </p>
                            <p className="text-sm font-bold truncate text-app-text">{doc.title}</p>
                          </div>
                          <button
                            type="button"
                            onClick={() => deleteDocument(doc.id)}
                            aria-label={`Delete ${doc.title}`}
                            className="min-h-[34px] min-w-[34px] flex items-center justify-center text-app-soft hover:text-rose-500 shrink-0"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>

                        {doc.contentText && (
                          <div>
                            <p className="text-xs whitespace-pre-wrap text-app-muted">
                              {isExpanded || doc.contentText.length <= 220
                                ? doc.contentText
                                : `${doc.contentText.slice(0, 220)}…`}
                            </p>
                            {doc.contentText.length > 220 && (
                              <button
                                type="button"
                                onClick={() =>
                                  setExpandedDocIds((prev) => ({...prev, [doc.id]: !prev[doc.id]}))
                                }
                                className="text-[11px] font-semibold text-app-info mt-0.5"
                              >
                                {isExpanded ? 'Show less' : 'Read full guide text'}
                              </button>
                            )}
                          </div>
                        )}

                        <div className="flex flex-wrap items-center gap-3 pt-1">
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
                            <a
                              href={doc.attachment.dataUrl}
                              download={doc.attachment.name}
                              className="inline-flex items-center gap-1 text-xs font-semibold text-app-info hover:underline"
                            >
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
              )}
            </section>
          </div>

          {/* Station Siblings & History */}
          <div className={designLayout === 'tiles' ? 'grid grid-cols-1 lg:grid-cols-2 gap-5' : 'grid grid-cols-1 lg:grid-cols-2 gap-8 border-t border-app-border pt-6'}>
            <section className={designLayout === 'tiles' ? 'ops-panel p-5' : ''}>
              <h2 className="text-sm sm:text-base font-bold mb-3 text-app-text">
                Incident History ({assetIncidents.length})
              </h2>
              {assetIncidents.length === 0 ? (
                <p className="text-sm text-app-soft">No incidents recorded for this asset.</p>
              ) : (
                <div className="divide-y divide-app-border">
                  {assetIncidents.map((inc) => (
                    <button
                      key={inc.id}
                      type="button"
                      onClick={() => navigateToIncident(inc.id)}
                      className="w-full py-3 flex items-center justify-between text-left hover:bg-app-surface-2/35 transition-colors"
                    >
                      <div>
                        <p className="text-sm font-semibold text-app-text">{inc.title}</p>
                        <p className="text-xs text-app-soft font-mono-tabular">
                          {inc.readableId} · {formatDateTime(inc.reportedAt, db.settings.timeZone, db.settings.dateFormat)}
                        </p>
                      </div>
                      <StatusLabel status={inc.status} />
                    </button>
                  ))}
                </div>
              )}
            </section>

            <section className={designLayout === 'tiles' ? 'ops-panel p-5' : ''}>
              <h2 className="text-sm sm:text-base font-bold mb-3 text-app-text">
                Work Order History ({assetWOs.length})
              </h2>
              {assetWOs.length === 0 ? (
                <p className="text-sm text-app-soft">No work orders recorded for this asset.</p>
              ) : (
                <div className="divide-y divide-app-border">
                  {assetWOs.map((wo) => (
                    <button
                      key={wo.id}
                      type="button"
                      onClick={() => navigateToWorkOrder(wo.id)}
                      className="w-full py-3 flex items-center justify-between text-left hover:bg-app-surface-2/35 transition-colors"
                    >
                      <div>
                        <p className="text-sm font-semibold text-app-text">{wo.title}</p>
                        <p className="text-xs text-app-soft font-mono-tabular">
                          {wo.readableId} · {wo.serviceType}
                        </p>
                      </div>
                      <StatusLabel status={wo.status} />
                    </button>
                  ))}
                </div>
              )}
            </section>

            {stationPeers.length > 0 && (
              <section className={designLayout === 'tiles' ? 'ops-panel p-5' : ''}>
                <h2 className="text-sm sm:text-base font-bold mb-3 text-app-text">
                  Co-Located in {selectedAsset.stationName} ({stationPeers.length})
                </h2>
                <div className="divide-y divide-app-border">
                  {stationPeers.map((peer) => (
                    <button
                      key={peer.id}
                      type="button"
                      onClick={() => setSelectedAssetId(peer.id)}
                      className="w-full py-2.5 flex items-center justify-between text-left hover:bg-app-surface-2/35 transition-colors"
                    >
                      <div>
                        <p className="text-sm font-semibold text-app-text">{peer.name}</p>
                        <p className="text-xs text-app-soft font-mono-tabular">
                          {peer.readableId} · {peer.category}
                        </p>
                      </div>
                      <StatusLabel status={peer.status} />
                    </button>
                  ))}
                </div>
              </section>
            )}

            {assetMaintenance.length > 0 && (
              <section className={designLayout === 'tiles' ? 'ops-panel p-5' : ''}>
                <h2 className="text-sm sm:text-base font-bold mb-3 text-app-text">
                  Maintenance Schedules ({assetMaintenance.length})
                </h2>
                <div className="divide-y divide-app-border">
                  {assetMaintenance.map((m) => (
                    <div key={m.id} className="py-2.5 flex items-center justify-between">
                      <div>
                        <p className="text-sm font-semibold text-app-text">{m.maintenanceType}</p>
                        <p className="text-xs text-app-soft">
                          {m.frequency} · Next due {m.nextDueDate || '—'}
                        </p>
                      </div>
                      <StatusLabel status={m.status} />
                    </div>
                  ))}
                </div>
              </section>
            )}
          </div>
        </div>
      ) : (
        <div className="space-y-3.5 sm:space-y-5">
          {/* Header */}
          <div className="flex flex-col md:flex-row md:items-end justify-between gap-2.5 sm:gap-3">
            <div>
              <p className="font-kicker text-app-soft hidden sm:block">
                Physical Asset Registry
              </p>
              <h1 className="font-display text-lg sm:text-2xl font-bold tracking-[-0.02em] text-app-text">
                Equipment Inventory & Stations
              </h1>
              <p className="text-xs text-app-soft font-mono-tabular mt-0.5">
                {stationGroups.length} stations · {filteredAssets.length} assets shown ·{' '}
                {auditFlaggedTotal > 0 ? `${auditFlaggedTotal} need audit` : 'All core specs recorded'}
              </p>
            </div>

            {/* Mobile Primary Action Bar (compact 1-row so stations appear above the fold) */}
            <div className="flex md:hidden items-center gap-2">
              <button
                type="button"
                onClick={() => openBlankForm()}
                className="flex-1 min-h-[40px] px-3 rounded-lg bg-app-accent hover:bg-app-accent-hover text-app-accent-fg text-xs font-semibold inline-flex items-center justify-center gap-1.5 whitespace-nowrap shadow-sm"
              >
                <Plus className="w-4 h-4 shrink-0" />
                <span>Register Asset</span>
              </button>
              <button
                type="button"
                onClick={() => openStationModal()}
                className="min-h-[40px] px-3 rounded-lg border border-app-border bg-app-surface text-xs font-semibold inline-flex items-center gap-1.5 text-app-text whitespace-nowrap shrink-0"
              >
                <Layers className="w-3.5 h-3.5 text-app-accent-text shrink-0" />
                <span>+ Station</span>
              </button>
              <button
                type="button"
                onClick={() => setShowMobileTools((v) => !v)}
                aria-expanded={showMobileTools}
                aria-label="Toggle hardware tools and templates"
                className={`min-h-[40px] px-3 rounded-lg border text-xs font-semibold inline-flex items-center gap-1 whitespace-nowrap shrink-0 ${
                  showMobileTools
                    ? 'border-app-accent bg-app-accent/10 text-app-accent-text'
                    : 'border-app-border bg-app-surface text-app-text'
                }`}
              >
                <Wrench className="w-3.5 h-3.5 shrink-0" />
                <span>Tools</span>
              </button>
            </div>

            {/* Desktop Full Action Row */}
            <div className="hidden md:flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => {
                  openModelForm(undefined);
                  setShowModelsModal(true);
                }}
                className="min-h-[40px] px-3 rounded-lg border border-app-border bg-app-surface text-[13px] font-semibold inline-flex items-center gap-1.5 text-app-text hover:border-app-info/70 hover:bg-app-surface-2/60 transition-colors whitespace-nowrap shrink-0"
              >
                <Cpu className="w-4 h-4 text-app-info" />
                <span>Hardware Models ({activeAssetModels.length})</span>
              </button>
              <button
                type="button"
                onClick={() => openStationModal()}
                className="min-h-[40px] px-3 rounded-lg border border-app-border bg-app-surface text-[13px] font-semibold inline-flex items-center gap-1.5 text-app-text hover:border-app-accent/70 hover:bg-app-surface-2/60 transition-colors whitespace-nowrap shrink-0"
              >
                <Layers className="w-4 h-4 text-app-accent-text" />
                <span>+ New Station</span>
              </button>
              <button
                type="button"
                onClick={handleExportInventoryPdf}
                className="min-h-[40px] px-3 rounded-lg border border-app-border bg-app-surface text-[13px] font-semibold inline-flex items-center gap-1.5 text-app-text hover:border-app-info/70 hover:bg-app-surface-2/60 transition-colors whitespace-nowrap shrink-0"
              >
                <FileText className="w-4 h-4 text-app-info" />
                <span>Audit PDF</span>
              </button>
              <button
                type="button"
                onClick={() => openBlankForm()}
                className="min-h-[40px] px-4 rounded-lg bg-app-accent hover:bg-app-accent-hover text-app-accent-fg text-[13px] font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 shadow-sm transition-colors"
              >
                <Plus className="w-4 h-4" />
                <span>Register Asset</span>
              </button>
            </div>
          </div>

          {/* Mobile Expanded Tools & Discovery Templates Drawer */}
          <div className={`${showMobileTools ? 'block' : 'hidden md:block'} space-y-2.5`}>
            <div className="flex md:hidden gap-2">
              <button
                type="button"
                onClick={() => {
                  openModelForm(undefined);
                  setShowModelsModal(true);
                }}
                className="flex-1 min-h-[38px] px-3 rounded-lg border border-app-border bg-app-surface text-xs font-semibold inline-flex items-center justify-center gap-1.5 text-app-text whitespace-nowrap"
              >
                <Cpu className="w-3.5 h-3.5 text-app-info" />
                <span>Models ({activeAssetModels.length})</span>
              </button>
              <button
                type="button"
                onClick={handleExportInventoryPdf}
                className="flex-1 min-h-[38px] px-3 rounded-lg border border-app-border bg-app-surface text-xs font-semibold inline-flex items-center justify-center gap-1.5 text-app-text whitespace-nowrap"
              >
                <FileText className="w-3.5 h-3.5 text-app-info" />
                <span>Audit PDF</span>
              </button>
            </div>

            {/* Discovery Quick-Template Rail */}
            <div className={designLayout === 'tiles' ? 'ops-panel p-3 sm:p-3.5' : 'border-y border-app-border py-2.5'}>
              <p className="font-kicker text-app-soft mb-2">
                Quick Discovery Templates (fill serial/model onsite)
              </p>
              <div className="flex md:flex-wrap gap-1.5 overflow-x-auto no-scrollbar pb-0.5 md:pb-0">
                {DISCOVERY_TEMPLATES.map((tpl) => (
                  <button
                    key={tpl.label}
                    type="button"
                    onClick={() =>
                      openBlankForm({
                        name: tpl.defaultName,
                        category: tpl.category,
                        stationName: tpl.defaultStation,
                        status: 'Unknown',
                      })
                    }
                    className="min-h-[34px] sm:min-h-[36px] px-2.5 py-1 rounded-lg border border-app-border bg-app-surface/70 text-xs font-semibold text-app-text hover:border-app-accent/70 hover:bg-app-surface transition-colors whitespace-nowrap shrink-0"
                  >
                    + {tpl.label}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* Search, Filters & View Switcher */}
          <div className="space-y-2.5 sm:space-y-3">
            {(() => {
              const activeFilterCount =
                (stationFilter !== 'ALL' ? 1 : 0) +
                (categoryFilter !== 'ALL' ? 1 : 0) +
                (statusFilter !== 'ALL' ? 1 : 0) +
                (showArchived ? 1 : 0);
              return (
                <div className="grid grid-cols-1 md:grid-cols-5 gap-2 sm:gap-2.5">
                  <div className="flex items-center gap-2 md:col-span-2">
                    <div className="relative flex-1 min-w-0">
                      <Search className="w-4 h-4 text-app-soft absolute left-3 top-1/2 -translate-y-1/2" />
                      <input
                        type="text"
                        value={search}
                        onChange={(e) => setSearch(e.target.value)}
                        placeholder="Search ID, name, serial, IP, station..."
                        aria-label="Search assets"
                        className="w-full min-h-[40px] sm:min-h-[42px] pl-9 pr-3 rounded-lg border border-app-border bg-app-surface text-sm text-app-text focus:outline-none focus:ring-2 focus:ring-app-accent/60"
                      />
                    </div>
                    <button
                      type="button"
                      onClick={() => setShowMobileFilters((v) => !v)}
                      aria-expanded={showMobileFilters}
                      aria-label="Toggle asset filters"
                      className={`md:hidden min-h-[40px] px-3 rounded-lg border text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 ${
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
                    className={`${showMobileFilters ? 'block' : 'hidden md:block'} min-h-[40px] sm:min-h-[42px] px-3 rounded-lg border border-app-border bg-app-surface text-sm text-app-text`}
                  >
                    <option value="ALL">All Stations</option>
                    {activeClientStations.map((st) => (
                      <option key={st.id} value={st.id}>
                        {st.name} ({st.readableId})
                      </option>
                    ))}
                    <option value="UNASSIGNED">Unassigned Station</option>
                  </select>

                  <select
                    aria-label="Filter by category"
                    value={categoryFilter}
                    onChange={(e) => setCategoryFilter(e.target.value)}
                    className={`${showMobileFilters ? 'block' : 'hidden md:block'} min-h-[40px] sm:min-h-[42px] px-3 rounded-lg border border-app-border bg-app-surface text-sm text-app-text`}
                  >
                    <option value="ALL">All Categories</option>
                    {ASSET_CATEGORIES.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>

                  <select
                    aria-label="Filter by status"
                    value={statusFilter}
                    onChange={(e) => setStatusFilter(e.target.value)}
                    className={`${showMobileFilters ? 'block' : 'hidden md:block'} min-h-[40px] sm:min-h-[42px] px-3 rounded-lg border border-app-border bg-app-surface text-sm text-app-text`}
                  >
                    <option value="ALL">All Statuses</option>
                    {ASSET_STATUSES.map((s) => (
                      <option key={s} value={s}>
                        {s}
                      </option>
                    ))}
                  </select>

                  {showMobileFilters && (
                    <button
                      type="button"
                      onClick={() => setShowArchived((v) => !v)}
                      className={`md:hidden min-h-[38px] px-3 rounded-lg border text-xs font-semibold text-left ${
                        showArchived
                          ? 'border-app-info text-app-info bg-app-surface'
                          : 'border-app-border bg-app-surface text-app-soft'
                      }`}
                    >
                      {showArchived ? 'Showing Archived Equipment' : 'Include Archived Equipment'}
                    </button>
                  )}
                </div>
              );
            })()}

            <div className="flex items-center justify-between gap-2 overflow-x-auto no-scrollbar pb-0.5">
              <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
                {/* View Mode Toggle: Station Cards (default) vs Compact Audit Table */}
                <div className="inline-flex rounded-lg border border-app-border bg-app-surface p-0.5">
                  <button
                    type="button"
                    onClick={() => setViewMode('stations')}
                    className={`min-h-[34px] px-2.5 sm:px-3 rounded-md text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap transition-colors ${
                      viewMode === 'stations'
                        ? 'bg-app-accent text-app-accent-fg shadow-sm'
                        : 'text-app-soft hover:text-app-text'
                    }`}
                  >
                    <Layers className="w-3.5 h-3.5" />
                    <span>By Station</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setViewMode('table')}
                    className={`min-h-[34px] px-2.5 sm:px-3 rounded-md text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap transition-colors ${
                      viewMode === 'table'
                        ? 'bg-app-accent text-app-accent-fg shadow-sm'
                        : 'text-app-soft hover:text-app-text'
                    }`}
                  >
                    <Table2 className="w-3.5 h-3.5" />
                    <span>Audit Table</span>
                  </button>
                </div>

                <button
                  type="button"
                  onClick={() => setAuditOnly((v) => !v)}
                  className={`min-h-[36px] sm:min-h-[38px] px-2.5 sm:px-3 rounded-lg border text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap tabular-nums transition-colors ${
                    auditOnly
                      ? 'border-amber-500 bg-amber-500/12 text-amber-600 dark:text-amber-400'
                      : 'border-app-border bg-app-surface text-app-text hover:border-app-soft/60'
                  }`}
                >
                  <AlertTriangle className="w-3.5 h-3.5 text-amber-500 shrink-0" />
                  <span>Needs Audit ({auditFlaggedTotal})</span>
                </button>

                <button
                  type="button"
                  onClick={() => setShowArchived((v) => !v)}
                  className={`hidden md:inline-flex min-h-[38px] px-3 rounded-lg border text-xs font-semibold whitespace-nowrap transition-colors ${
                    showArchived
                      ? 'border-app-info text-app-info bg-app-surface'
                      : 'border-app-border bg-app-surface text-app-soft hover:text-app-text'
                  }`}
                >
                  {showArchived ? 'Archived On' : 'Archived Off'}
                </button>
              </div>

              {viewMode === 'stations' && stationGroups.length > 0 && (
                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={handleExpandAll}
                    className="min-h-[36px] px-2.5 sm:px-3 rounded-lg border border-app-border bg-app-surface text-[11px] sm:text-xs font-semibold text-app-text hover:bg-app-surface-2/60 whitespace-nowrap transition-colors"
                  >
                    Expand All
                  </button>
                  <button
                    type="button"
                    onClick={handleCollapseAll}
                    className="min-h-[36px] px-2.5 sm:px-3 rounded-lg border border-app-border bg-app-surface text-[11px] sm:text-xs font-semibold text-app-soft hover:text-app-text whitespace-nowrap transition-colors"
                  >
                    Collapse All
                  </button>
                </div>
              )}
            </div>
          </div>

          {/* Multi-Select Bulk Upkeep Bar */}
          {selectedAssetIds.length > 0 && (
            <div className="sticky top-14 z-20 ops-panel-elevated border-app-accent p-3.5 space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-3">
                  <span className="text-xs font-bold text-app-accent-text tabular-nums">
                    {selectedAssetIds.length} asset{selectedAssetIds.length === 1 ? '' : 's'} selected
                  </span>
                  {filteredAssets.length > selectedAssetIds.length && (
                    <button
                      type="button"
                      onClick={() => setSelectedAssetIds(filteredAssets.map((a) => a.id))}
                      className="text-xs font-semibold text-app-info hover:underline"
                    >
                      Select all {filteredAssets.length} shown
                    </button>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => setSelectedAssetIds([])}
                  className="text-xs font-semibold text-app-soft hover:text-app-text"
                >
                  Clear Selection
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2">
                {/* Bulk Move Station */}
                <div className="flex gap-1.5">
                  <select
                    aria-label="Bulk move to station"
                    value={bulkStationTarget}
                    onChange={(e) => setBulkStationTarget(e.target.value)}
                    className="flex-1 min-w-0 min-h-[38px] px-2.5 rounded-lg border border-app-border bg-app-bg text-xs text-app-text"
                  >
                    <option value="">Move to station…</option>
                    {activeClientStations.map((st) => (
                      <option key={st.id} value={st.id}>
                        {st.name}
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    disabled={!bulkStationTarget || bulkBusy}
                    onClick={handleBulkMoveStation}
                    className="min-h-[38px] px-3 rounded-lg bg-app-accent hover:bg-app-accent-hover text-app-accent-fg text-xs font-semibold disabled:opacity-50 shrink-0"
                  >
                    Move
                  </button>
                </div>

                {/* Bulk Set Location */}
                <div className="flex gap-1.5">
                  <input
                    type="text"
                    value={bulkLocationInput}
                    onChange={(e) => setBulkLocationInput(e.target.value)}
                    placeholder="Bulk floor/bay location..."
                    aria-label="Bulk floor location"
                    className="flex-1 min-w-0 min-h-[38px] px-2.5 rounded-lg border border-app-border bg-app-bg text-xs text-app-text"
                  />
                  <button
                    type="button"
                    disabled={!bulkLocationInput.trim() || bulkBusy}
                    onClick={handleBulkSetLocation}
                    className="min-h-[38px] px-3 rounded-lg border border-app-border bg-app-bg text-xs font-semibold text-app-text disabled:opacity-50 shrink-0"
                  >
                    Set Loc
                  </button>
                </div>

                {/* Bulk Set Status */}
                <div className="flex gap-1.5">
                  <select
                    aria-label="Bulk status"
                    value={bulkStatusTarget}
                    onChange={(e) => setBulkStatusTarget(e.target.value as AssetStatus)}
                    className="flex-1 min-w-0 min-h-[38px] px-2.5 rounded-lg border border-app-border bg-app-bg text-xs text-app-text"
                  >
                    {ASSET_STATUSES.map((s) => (
                      <option key={s} value={s}>
                        {s}
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    disabled={bulkBusy}
                    onClick={handleBulkSetStatus}
                    className="min-h-[38px] px-3 rounded-lg border border-app-info text-app-info text-xs font-semibold disabled:opacity-50 shrink-0"
                  >
                    Set Status
                  </button>
                </div>

                {/* Bulk Archive */}
                <button
                  type="button"
                  disabled={bulkBusy}
                  onClick={handleBulkArchive}
                  className="min-h-[38px] px-3 rounded-lg border border-rose-500/40 text-rose-500 text-xs font-semibold inline-flex items-center justify-center gap-1.5 disabled:opacity-50"
                >
                  <Archive className="w-3.5 h-3.5" />
                  <span>Archive Selected</span>
                </button>
              </div>
            </div>
          )}

          {/* Main Inventory Content */}
          {viewMode === 'stations' ? (
            stationGroups.length === 0 ? (
              <div className={designLayout === 'tiles' ? 'ops-panel p-10 text-center' : 'border-y border-app-border py-12 px-4 text-center'}>
                <Wrench className="w-8 h-8 text-app-accent-text mx-auto mb-3" />
                <h2 className="text-base font-bold text-app-text">No matching stations or equipment</h2>
                <p className="text-sm text-app-soft mt-1 max-w-md mx-auto">
                  Create a station bay or register hardware to build an organized equipment hierarchy.
                </p>
                <div className="mt-4 flex flex-wrap justify-center gap-2">
                  <button
                    type="button"
                    onClick={() => openStationModal()}
                    className="min-h-[40px] px-4 rounded-lg border border-app-border bg-app-bg text-sm font-semibold text-app-text"
                  >
                    + New Station
                  </button>
                  <button
                    type="button"
                    onClick={() => openBlankForm()}
                    className="min-h-[40px] px-5 rounded-lg bg-app-accent hover:bg-app-accent-hover text-app-accent-fg text-sm font-semibold"
                  >
                    Register Asset
                  </button>
                </div>
              </div>
            ) : designLayout === 'workbench' ? (
              <>
                {/* Desktop Master-Detail Station Workbench */}
                {(() => {
                  const selectedGroup =
                    stationGroups.find((g) => g.groupKey === activeWorkbenchStationKey) ||
                    stationGroups[0];
                  const allGroupChecked =
                    selectedGroup.assets.length > 0 &&
                    selectedGroup.assets.every((a) => selectedSet.has(a.id));
                  const okPct =
                    selectedGroup.assets.length > 0
                      ? Math.round((selectedGroup.operationalCount / selectedGroup.assets.length) * 100)
                      : 0;
                  return (
                    <div className="hidden lg:grid lg:grid-cols-[320px_1fr] lg:items-start border-t border-app-border">
                      {/* Left Station Directory */}
                      <div className="border-r border-app-border divide-y divide-app-border/70 max-h-[calc(100vh-240px)] overflow-y-auto pr-2">
                        {stationGroups.map((group) => {
                          const isActive = group.groupKey === selectedGroup.groupKey;
                          const gPct =
                            group.assets.length > 0
                              ? Math.round((group.operationalCount / group.assets.length) * 100)
                              : 0;
                          return (
                            <button
                              key={group.groupKey}
                              type="button"
                              onClick={() => setActiveWorkbenchStationKey(group.groupKey)}
                              className={`relative w-full text-left px-3 py-3 transition-colors ${
                                isActive
                                  ? 'bg-app-surface-2/65'
                                  : 'hover:bg-app-surface/50'
                              }`}
                            >
                              {isActive && (
                                <span
                                  aria-hidden="true"
                                  className="absolute left-0 top-0 bottom-0 w-[3px] bg-app-accent"
                                />
                              )}
                              <div className="flex items-center justify-between gap-2">
                                <p className="text-sm font-bold text-app-text truncate">
                                  {group.stationName}
                                </p>
                                <StatusLabel status={group.overallStatus} />
                              </div>
                              <div className="flex items-center gap-2 mt-1.5">
                                {group.assets.length > 0 && (
                                  <div className="w-12 h-1.5 rounded-full bg-app-surface-2 overflow-hidden shrink-0">
                                    <div
                                      className={`h-full rounded-full ${
                                        group.overallStatus === 'Offline'
                                          ? 'bg-rose-500'
                                          : group.overallStatus === 'Degraded'
                                            ? 'bg-amber-500'
                                            : group.overallStatus === 'Unknown'
                                              ? 'bg-app-soft'
                                              : 'bg-emerald-500'
                                      }`}
                                      style={{width: `${Math.max(12, gPct)}%`}}
                                    />
                                  </div>
                                )}
                                <p className="text-[11px] font-mono-tabular text-app-soft truncate">
                                  {group.assets.length} asset{group.assets.length === 1 ? '' : 's'}
                                  {group.zone ? ` · ${group.zone}` : ''}
                                </p>
                              </div>
                            </button>
                          );
                        })}
                      </div>

                      {/* Right Active Station Inspector */}
                      <div className="pl-6 py-4 space-y-4 min-w-0">
                        <div className="flex flex-wrap items-start justify-between gap-3 pb-3 border-b border-app-border">
                          <div className="min-w-0">
                            <div className="flex items-center gap-2.5 flex-wrap">
                              <h2 className="font-display text-lg font-bold text-app-text">
                                {selectedGroup.stationName}
                              </h2>
                              {selectedGroup.station?.readableId && (
                                <span className="text-xs font-mono-tabular text-app-soft">
                                  {selectedGroup.station.readableId}
                                </span>
                              )}
                              <StatusLabel status={selectedGroup.overallStatus} />
                            </div>
                            <div className="flex items-center gap-3 mt-1.5">
                              {selectedGroup.assets.length > 0 && (
                                <div className="w-24 h-1.5 rounded-full bg-app-surface-2 overflow-hidden shrink-0">
                                  <div
                                    className={`h-full rounded-full ${
                                      selectedGroup.overallStatus === 'Offline'
                                        ? 'bg-rose-500'
                                        : selectedGroup.overallStatus === 'Degraded'
                                          ? 'bg-amber-500'
                                          : selectedGroup.overallStatus === 'Unknown'
                                            ? 'bg-app-soft'
                                            : 'bg-emerald-500'
                                    }`}
                                    style={{width: `${Math.max(12, okPct)}%`}}
                                  />
                                </div>
                              )}
                              <p className="text-xs font-mono-tabular text-app-soft">
                                {selectedGroup.assets.length} assets · {selectedGroup.operationalCount}/{selectedGroup.assets.length} OK
                                {selectedGroup.zone ? ` · ${selectedGroup.zone}` : ''}
                                {selectedGroup.openIncidentCount > 0 ? ` · ${selectedGroup.openIncidentCount} issues` : ''}
                              </p>
                            </div>
                          </div>

                          <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                            {selectedGroup.assets.length > 0 && (
                              <button
                                type="button"
                                onClick={() => toggleSelectStationAssets(selectedGroup.assets)}
                                className="min-h-[34px] px-2.5 rounded-lg border border-app-border bg-app-surface text-[11px] font-semibold text-app-text hover:bg-app-surface-2/60 transition-colors"
                              >
                                {allGroupChecked ? 'Unselect Station' : 'Select Station'}
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() =>
                                openBlankForm({
                                  stationId: selectedGroup.station?.id,
                                  stationName: selectedGroup.isUnassigned ? '' : selectedGroup.stationName,
                                  location: selectedGroup.zone,
                                  status: 'Operational',
                                })
                              }
                              className="min-h-[34px] px-2.5 rounded-lg bg-app-accent hover:bg-app-accent-hover text-app-accent-fg text-[11px] font-semibold inline-flex items-center gap-1"
                            >
                              <Plus className="w-3.5 h-3.5" />
                              <span>Add Asset</span>
                            </button>
                            {!selectedGroup.isUnassigned && (
                              <>
                                <button
                                  type="button"
                                  onClick={() =>
                                    openStationModal(
                                      selectedGroup.station,
                                      selectedGroup.stationName,
                                      selectedGroup.zone
                                    )
                                  }
                                  className="min-h-[34px] px-2.5 rounded-lg border border-app-border bg-app-surface text-[11px] font-semibold text-app-text inline-flex items-center gap-1"
                                >
                                  <Edit3 className="w-3 h-3 text-app-info" />
                                  <span>{selectedGroup.station ? 'Edit' : 'Save Station'}</span>
                                </button>
                                <button
                                  type="button"
                                  onClick={() => openCloneModal(selectedGroup)}
                                  className="min-h-[34px] px-2.5 rounded-lg border border-app-border bg-app-surface text-[11px] font-semibold text-app-text inline-flex items-center gap-1"
                                >
                                  <Copy className="w-3 h-3" />
                                  <span>Clone</span>
                                </button>
                                {selectedGroup.station && (
                                  <button
                                    type="button"
                                    onClick={() => setConfirmDeleteStation(selectedGroup.station!)}
                                    aria-label={`Delete station ${selectedGroup.stationName}`}
                                    className="min-h-[34px] min-w-[34px] flex items-center justify-center rounded-lg border border-app-border bg-app-surface text-app-soft hover:text-rose-500"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                  </button>
                                )}
                              </>
                            )}
                          </div>
                        </div>

                        {selectedGroup.assets.length === 0 ? (
                          <div className="py-8 text-xs text-app-soft flex flex-wrap items-center justify-between gap-2">
                            <span>No equipment linked to {selectedGroup.stationName} yet.</span>
                            <button
                              type="button"
                              onClick={() =>
                                openBlankForm({
                                  stationId: selectedGroup.station?.id,
                                  stationName: selectedGroup.stationName,
                                  location: selectedGroup.zone,
                                  status: 'Operational',
                                })
                              }
                              className="text-xs font-semibold text-app-accent-text hover:underline"
                            >
                              + Register first asset here
                            </button>
                          </div>
                        ) : (
                          <div className="divide-y divide-app-border/75">
                            {selectedGroup.assets.map((asset) => {
                              const flags = getAssetAuditIssues(asset);
                              const checked = selectedSet.has(asset.id);
                              return (
                                <div
                                  key={asset.id}
                                  className="py-3 flex items-center justify-between gap-3 ops-canvas-row px-1.5"
                                >
                                  <div className="flex items-center gap-3 min-w-0 flex-1">
                                    <input
                                      type="checkbox"
                                      checked={checked}
                                      onChange={() => toggleSelectAsset(asset.id)}
                                      aria-label={`Select ${asset.name}`}
                                      className="w-4 h-4 accent-app-accent shrink-0 cursor-pointer"
                                    />
                                    <button
                                      type="button"
                                      onClick={() => setSelectedAssetId(asset.id)}
                                      className="min-w-0 flex-1 text-left group"
                                    >
                                      <p className="text-sm font-semibold text-app-text truncate group-hover:text-app-accent-text transition-colors">
                                        {asset.name}
                                      </p>
                                      <p className="text-xs text-app-soft font-mono-tabular truncate mt-0.5">
                                        {asset.readableId} · {asset.category}
                                        {asset.manufacturer || asset.model
                                          ? ` · ${[asset.manufacturer, asset.model].filter(Boolean).join(' ')}`
                                          : ''}
                                        {asset.serialNumber ? ` · S/N ${asset.serialNumber}` : ''}
                                      </p>
                                      {flags.length > 0 && (
                                        <p className="text-[11px] font-medium text-amber-600 dark:text-amber-400 mt-0.5 truncate">
                                          Audit: {flags.join(', ')}
                                        </p>
                                      )}
                                    </button>
                                  </div>
                                  <div className="flex items-center gap-2 shrink-0">
                                    <select
                                      aria-label={`Status for ${asset.name}`}
                                      value={asset.status}
                                      onChange={(e) =>
                                        void handleInlineStatusChange(asset, e.target.value as AssetStatus)
                                      }
                                      className="min-h-[34px] px-2.5 rounded-lg border border-app-border bg-app-surface text-xs font-semibold text-app-text"
                                    >
                                      {ASSET_STATUSES.map((st) => (
                                        <option key={st} value={st}>
                                          {st}
                                        </option>
                                      ))}
                                    </select>
                                    <button
                                      type="button"
                                      onClick={() => openEditForm(asset)}
                                      aria-label={`Edit ${asset.name}`}
                                      className="min-h-[34px] min-w-[34px] flex items-center justify-center rounded-lg border border-app-border text-app-soft hover:text-app-info"
                                    >
                                      <Edit3 className="w-3.5 h-3.5" />
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => setQrAsset(asset)}
                                      aria-label={`QR code for ${asset.name}`}
                                      className="min-h-[34px] min-w-[34px] flex items-center justify-center rounded-lg border border-app-border text-app-soft hover:text-app-accent-text"
                                    >
                                      <QrCode className="w-3.5 h-3.5" />
                                    </button>
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })()}

                {/* Mobile Compact Hairline Stations List */}
                <div className="lg:hidden border-y border-app-border divide-y divide-app-border">
                  {stationGroups.map((group) => {
                    const isAutoExpanded = Boolean(search.trim() || auditOnly);
                    const isExpanded = isAutoExpanded || Boolean(expandedStations[group.groupKey]);
                    const okPct =
                      group.assets.length > 0
                        ? Math.round((group.operationalCount / group.assets.length) * 100)
                        : 0;
                    return (
                      <div key={group.groupKey} className="ops-panel border-0 rounded-none bg-transparent shadow-none">
                        <div className="py-3 flex items-center justify-between gap-2.5">
                          <button
                            type="button"
                            onClick={() =>
                              setExpandedStations((prev) => ({
                                ...prev,
                                [group.groupKey]: !isExpanded,
                              }))
                            }
                            className="min-w-0 text-left flex-1 flex items-center gap-2.5"
                          >
                            {isExpanded ? (
                              <ChevronDown className="w-4 h-4 text-app-soft shrink-0" />
                            ) : (
                              <ChevronRight className="w-4 h-4 text-app-soft shrink-0" />
                            )}
                            <div className="min-w-0 flex-1">
                              <div className="flex items-center gap-2">
                                <h2 className="font-display text-sm font-bold text-app-text truncate">
                                  {group.stationName}
                                </h2>
                                <StatusLabel status={group.overallStatus} />
                              </div>
                              <p className="text-xs font-mono-tabular text-app-soft truncate mt-0.5">
                                {group.assets.length} assets · {okPct}% OK
                                {group.zone ? ` · ${group.zone}` : ''}
                              </p>
                            </div>
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              openBlankForm({
                                stationId: group.station?.id,
                                stationName: group.isUnassigned ? '' : group.stationName,
                                location: group.zone,
                                status: 'Operational',
                              })
                            }
                            className="min-h-[34px] px-2.5 rounded-lg bg-app-accent text-app-accent-fg text-xs font-semibold inline-flex items-center gap-1 shrink-0"
                          >
                            <Plus className="w-3.5 h-3.5" />
                            <span>Asset</span>
                          </button>
                        </div>
                        {isExpanded && (
                          <div className="pl-6 pb-3 divide-y divide-app-border/70 border-t border-app-border/60">
                            {group.assets.map((asset) => (
                              <button
                                key={asset.id}
                                type="button"
                                onClick={() => setSelectedAssetId(asset.id)}
                                className="w-full py-2.5 flex items-center justify-between gap-2 text-left"
                              >
                                <div className="min-w-0">
                                  <p className="text-sm font-semibold text-app-text truncate">{asset.name}</p>
                                  <p className="text-xs font-mono-tabular text-app-soft truncate">
                                    {asset.readableId} · {asset.category}
                                  </p>
                                </div>
                                <StatusLabel status={asset.status} />
                              </button>
                            ))}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </>
            ) : (
              <div className={designLayout === 'tiles' ? 'space-y-3' : designLayout === 'swiss' ? 'grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3' : 'border-y border-app-border divide-y divide-app-border'}>
                {stationGroups.map((group) => {
                  const isAutoExpanded = Boolean(search.trim() || auditOnly);
                  const isExpanded = isAutoExpanded || Boolean(expandedStations[group.groupKey]);
                  const allGroupChecked =
                    group.assets.length > 0 && group.assets.every((a) => selectedSet.has(a.id));
                  const okPct =
                    group.assets.length > 0
                      ? Math.round((group.operationalCount / group.assets.length) * 100)
                      : 0;

                  return (
                    <div
                      key={group.groupKey}
                      className={
                        designLayout === 'tiles'
                          ? 'ops-panel overflow-hidden'
                          : designLayout === 'swiss'
                            ? `ops-panel overflow-hidden ${isExpanded ? 'sm:col-span-2 lg:col-span-3' : ''}`
                            : 'ops-panel border-0 rounded-none bg-transparent shadow-none overflow-hidden'
                      }
                    >
                      {/* Collapsible Station Header */}
                      <div className={designLayout === 'tiles' || designLayout === 'swiss' ? 'px-3.5 sm:px-4 py-3 bg-app-surface-2/40 flex items-center justify-between gap-2.5' : 'py-3.5 flex items-center justify-between gap-2.5 hover:bg-app-surface/40 transition-colors'}>
                        <div className="flex items-center gap-2.5 min-w-0 flex-1">
                          <button
                            type="button"
                            onClick={() =>
                              setExpandedStations((prev) => ({
                                ...prev,
                                [group.groupKey]: !isExpanded,
                              }))
                            }
                            aria-expanded={isExpanded}
                            aria-label={`Toggle station ${group.stationName}`}
                            className="min-h-[34px] min-w-[34px] sm:min-h-[36px] sm:min-w-[36px] flex items-center justify-center rounded-lg border border-app-border bg-app-surface text-app-text hover:border-app-accent/70 transition-colors shrink-0"
                          >
                            {isExpanded ? (
                              <ChevronDown className="w-4 h-4" />
                            ) : (
                              <ChevronRight className="w-4 h-4" />
                            )}
                          </button>

                          <button
                            type="button"
                            onClick={() =>
                              setExpandedStations((prev) => ({
                                ...prev,
                                [group.groupKey]: !isExpanded,
                              }))
                            }
                            className="min-w-0 text-left flex-1"
                          >
                            <div className="flex items-center gap-2 min-w-0">
                              <h2 className="font-display text-sm sm:text-[15px] font-bold text-app-text truncate">
                                {group.stationName}
                              </h2>
                              {group.station?.readableId && (
                                <span className="hidden sm:inline text-[11px] font-mono-tabular text-app-soft shrink-0">
                                  {group.station.readableId}
                                </span>
                              )}
                              <div className="shrink-0">
                                <StatusLabel status={group.overallStatus} />
                              </div>
                            </div>
                            <div className="flex items-center gap-2 mt-1 min-w-0">
                              {group.assets.length > 0 && (
                                <div className="w-14 h-1.5 rounded-full bg-app-bg overflow-hidden shrink-0 border border-app-border/50">
                                  <div
                                    className={`h-full rounded-full ${
                                      group.overallStatus === 'Offline'
                                        ? 'bg-rose-500'
                                        : group.overallStatus === 'Degraded'
                                          ? 'bg-amber-500'
                                          : group.overallStatus === 'Unknown'
                                            ? 'bg-app-soft'
                                            : 'bg-emerald-500'
                                    }`}
                                    style={{width: `${Math.max(12, okPct)}%`}}
                                  />
                                </div>
                              )}
                              <p className="text-xs text-app-soft font-mono-tabular truncate">
                                {group.assets.length} asset{group.assets.length === 1 ? '' : 's'}
                                {group.assets.length > 0
                                  ? ` · ${group.operationalCount}/${group.assets.length} OK`
                                  : ''}
                                {group.zone ? ` · ${group.zone}` : ''}
                                {group.openIncidentCount > 0
                                  ? ` · ${group.openIncidentCount} issue${group.openIncidentCount === 1 ? '' : 's'}`
                                  : ''}
                                {group.auditFlagCount > 0
                                  ? ` · ${group.auditFlagCount} audit`
                                  : ''}
                              </p>
                            </div>
                          </button>
                        </div>

                        {/* Mobile compact single Add button (full station tools inside expanded view) */}
                        <div className="flex lg:hidden items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            onClick={() =>
                              openBlankForm({
                                stationId: group.station?.id,
                                stationName: group.isUnassigned ? '' : group.stationName,
                                location: group.zone,
                                status: 'Operational',
                              })
                            }
                            aria-label={`Add asset to ${group.stationName}`}
                            className="min-h-[34px] px-2.5 rounded-lg bg-app-accent hover:bg-app-accent-hover text-app-accent-fg text-xs font-semibold inline-flex items-center gap-1 whitespace-nowrap"
                          >
                            <Plus className="w-3.5 h-3.5" />
                            <span>Asset</span>
                          </button>
                        </div>

                        {/* Desktop Full Station Action Row */}
                        <div className="hidden lg:flex flex-wrap items-center gap-1.5 shrink-0">
                          {group.assets.length > 0 && (
                            <button
                              type="button"
                              onClick={() => toggleSelectStationAssets(group.assets)}
                              className="min-h-[34px] px-2.5 rounded-lg border border-app-border bg-app-surface text-[11px] font-semibold text-app-text hover:bg-app-surface-2/60 transition-colors whitespace-nowrap"
                            >
                              {allGroupChecked ? 'Unselect Station' : 'Select Station'}
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() =>
                              openBlankForm({
                                stationId: group.station?.id,
                                stationName: group.isUnassigned ? '' : group.stationName,
                                location: group.zone,
                                status: 'Operational',
                              })
                            }
                            className="min-h-[34px] px-2.5 rounded-lg bg-app-accent hover:bg-app-accent-hover text-app-accent-fg text-[11px] font-semibold inline-flex items-center gap-1 whitespace-nowrap transition-colors"
                          >
                            <Plus className="w-3.5 h-3.5" />
                            <span>Add Asset</span>
                          </button>
                          {!group.isUnassigned && (
                            <>
                              <button
                                type="button"
                                onClick={() =>
                                  openStationModal(
                                    group.station,
                                    group.stationName,
                                    group.zone
                                  )
                                }
                                className="min-h-[34px] px-2.5 rounded-lg border border-app-border bg-app-surface text-[11px] font-semibold text-app-text hover:border-app-info/70 inline-flex items-center gap-1 whitespace-nowrap transition-colors"
                              >
                                <Edit3 className="w-3 h-3 text-app-info" />
                                <span>{group.station ? 'Edit' : 'Save Station'}</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => openCloneModal(group)}
                                className="min-h-[34px] px-2.5 rounded-lg border border-app-border bg-app-surface text-[11px] font-semibold text-app-text hover:bg-app-surface-2/60 inline-flex items-center gap-1 whitespace-nowrap transition-colors"
                              >
                                <Copy className="w-3 h-3" />
                                <span>Clone</span>
                              </button>
                              {group.station && (
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeleteStation(group.station!)}
                                  aria-label={`Delete station ${group.stationName}`}
                                  className="min-h-[34px] min-w-[34px] flex items-center justify-center rounded-lg border border-app-border bg-app-surface text-app-soft hover:text-rose-500 hover:border-rose-500/40 transition-colors"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              )}
                            </>
                          )}
                        </div>
                      </div>

                      {/* Expanded Assets Rows */}
                      {isExpanded && (
                        <div
                          className={
                            designLayout === 'editorial'
                              ? 'ml-4 sm:ml-6 mb-2 border-l border-app-border pl-2 divide-y divide-app-border/60'
                              : 'divide-y divide-app-border/80 border-t border-app-border'
                          }
                        >
                          {/* Mobile Station Quick-Management Bar */}
                          {(group.assets.length > 0 || !group.isUnassigned) && (
                            <div className="lg:hidden px-3.5 py-2 bg-app-surface-2/30 flex items-center gap-1.5 overflow-x-auto no-scrollbar">
                              {group.assets.length > 0 && (
                                <button
                                  type="button"
                                  onClick={() => toggleSelectStationAssets(group.assets)}
                                  className="min-h-[32px] px-2.5 rounded-lg border border-app-border bg-app-surface text-[11px] font-semibold text-app-text whitespace-nowrap shrink-0"
                                >
                                  {allGroupChecked ? 'Unselect All' : 'Select All'}
                                </button>
                              )}
                              {!group.isUnassigned && (
                                <>
                                  <button
                                    type="button"
                                    onClick={() =>
                                      openStationModal(
                                        group.station,
                                        group.stationName,
                                        group.zone
                                      )
                                    }
                                    className="min-h-[32px] px-2.5 rounded-lg border border-app-border bg-app-surface text-[11px] font-semibold text-app-text inline-flex items-center gap-1 whitespace-nowrap shrink-0"
                                  >
                                    <Edit3 className="w-3 h-3 text-app-info" />
                                    <span>{group.station ? 'Edit Station' : 'Save Station'}</span>
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => openCloneModal(group)}
                                    className="min-h-[32px] px-2.5 rounded-lg border border-app-border bg-app-surface text-[11px] font-semibold text-app-text inline-flex items-center gap-1 whitespace-nowrap shrink-0"
                                  >
                                    <Copy className="w-3 h-3" />
                                    <span>Clone</span>
                                  </button>
                                  {group.station && (
                                    <button
                                      type="button"
                                      onClick={() => setConfirmDeleteStation(group.station!)}
                                      className="min-h-[32px] px-2.5 rounded-lg border border-app-border bg-app-surface text-[11px] font-semibold text-rose-500 inline-flex items-center gap-1 whitespace-nowrap shrink-0 ml-auto"
                                    >
                                      <Trash2 className="w-3 h-3" />
                                      <span>Delete</span>
                                    </button>
                                  )}
                                </>
                              )}
                            </div>
                          )}
                          {group.assets.length === 0 ? (
                            <div className="px-4 py-5 text-xs text-app-soft flex flex-wrap items-center justify-between gap-2">
                              <span>
                                No equipment linked to {group.stationName} yet.
                                {group.station?.powerNetworkNotes
                                  ? ` Notes: ${group.station.powerNetworkNotes}`
                                  : ''}
                              </span>
                              <button
                                type="button"
                                onClick={() =>
                                  openBlankForm({
                                    stationId: group.station?.id,
                                    stationName: group.stationName,
                                    location: group.zone,
                                    status: 'Operational',
                                  })
                                }
                                className="text-xs font-semibold text-app-accent-text hover:underline"
                              >
                                + Register first asset here
                              </button>
                            </div>
                          ) : (
                            group.assets.map((asset) => {
                              const flags = getAssetAuditIssues(asset);
                              const checked = selectedSet.has(asset.id);
                              return (
                                <div
                                  key={asset.id}
                                  className="px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-app-surface-2/35 transition-colors"
                                >
                                  <div className="flex items-start sm:items-center gap-3 min-w-0 flex-1">
                                    <input
                                      type="checkbox"
                                      checked={checked}
                                      onChange={() => toggleSelectAsset(asset.id)}
                                      aria-label={`Select ${asset.name}`}
                                      className="mt-1 sm:mt-0 w-4 h-4 accent-app-accent shrink-0 cursor-pointer"
                                    />
                                    <button
                                      type="button"
                                      onClick={() => setSelectedAssetId(asset.id)}
                                      className="min-w-0 flex-1 text-left group"
                                    >
                                      <p className="text-sm font-semibold text-app-text truncate group-hover:text-app-accent-text transition-colors">
                                        {asset.name}
                                      </p>
                                      <p className="text-xs text-app-soft font-mono-tabular truncate mt-0.5">
                                        {asset.readableId} · {asset.category}
                                        {asset.manufacturer || asset.model
                                          ? ` · ${[asset.manufacturer, asset.model].filter(Boolean).join(' ')}`
                                          : ''}
                                        {asset.serialNumber ? ` · S/N ${asset.serialNumber}` : ''}
                                        {asset.ipAddress ? ` · ${asset.ipAddress}` : ''}
                                      </p>
                                      {flags.length > 0 && (
                                        <p className="text-[11px] font-medium text-amber-600 dark:text-amber-400 mt-0.5 truncate">
                                          Audit: {flags.join(', ')}
                                        </p>
                                      )}
                                    </button>
                                  </div>

                                  <div className="flex items-center gap-2 pl-7 sm:pl-0 shrink-0">
                                    <select
                                      aria-label={`Status for ${asset.name}`}
                                      value={asset.status}
                                      onClick={(e) => e.stopPropagation()}
                                      onChange={(e) =>
                                        void handleInlineStatusChange(
                                          asset,
                                          e.target.value as AssetStatus
                                        )
                                      }
                                      className="min-h-[36px] px-2.5 rounded-lg border border-app-border bg-app-bg text-xs font-semibold text-app-text"
                                    >
                                      {ASSET_STATUSES.map((st) => (
                                        <option key={st} value={st}>
                                          {st}
                                        </option>
                                      ))}
                                    </select>
                                    <button
                                      type="button"
                                      onClick={() => openEditForm(asset)}
                                      aria-label={`Edit ${asset.name}`}
                                      className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-lg border border-app-border bg-app-surface text-app-soft hover:text-app-info transition-colors"
                                    >
                                      <Edit3 className="w-3.5 h-3.5" />
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => setQrAsset(asset)}
                                      aria-label={`QR code for ${asset.name}`}
                                      className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-lg border border-app-border bg-app-surface text-app-soft hover:text-app-accent-text transition-colors"
                                    >
                                      <QrCode className="w-3.5 h-3.5" />
                                    </button>
                                  </div>
                                </div>
                              );
                            })
                          )}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )
          ) : /* COMPACT AUDIT TABLE VIEW */
          filteredAssets.length === 0 ? (
            <div className={designLayout === 'tiles' ? 'ops-panel p-10 text-center' : 'border-y border-app-border py-12 px-4 text-center'}>
              <Wrench className="w-8 h-8 text-app-accent-text mx-auto mb-3" />
              <h2 className="text-base font-bold text-app-text">No matching equipment records</h2>
              <p className="text-sm text-app-soft mt-1 max-w-md mx-auto">
                Adjust filters or register physical hardware as you inspect each station.
              </p>
            </div>
          ) : (
            <div className={designLayout === 'tiles' ? 'ops-panel overflow-hidden' : 'border-y border-app-border overflow-hidden'}>
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse min-w-[820px]">
                  <thead>
                    <tr className="border-b border-app-border bg-app-surface-2/50 font-kicker text-app-soft">
                      <th className="py-3 px-3 w-10">
                        <input
                          type="checkbox"
                          checked={allFilteredSelected}
                          onChange={() =>
                            setSelectedAssetIds(
                              allFilteredSelected ? [] : filteredAssets.map((a) => a.id)
                            )
                          }
                          aria-label="Select all visible assets"
                          className="w-4 h-4 accent-app-accent cursor-pointer"
                        />
                      </th>
                      <th className="py-3 px-3">ID & Asset</th>
                      <th className="py-3 px-3">Category / Make & Model</th>
                      <th className="py-3 px-3">Station & Location</th>
                      <th className="py-3 px-3">Serial / IP</th>
                      <th className="py-3 px-3">Audit</th>
                      <th className="py-3 px-3">Status</th>
                      <th className="py-3 px-3 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-app-border text-xs">
                    {filteredAssets.map((asset) => {
                      const flags = getAssetAuditIssues(asset);
                      const checked = selectedSet.has(asset.id);
                      return (
                        <tr
                          key={asset.id}
                          className="hover:bg-black/[0.02] dark:hover:bg-white/[0.02]"
                        >
                          <td className="py-2.5 px-3">
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={() => toggleSelectAsset(asset.id)}
                              aria-label={`Select ${asset.name}`}
                              className="w-4 h-4 accent-app-accent cursor-pointer"
                            />
                          </td>
                          <td className="py-2.5 px-3">
                            <button
                              type="button"
                              onClick={() => setSelectedAssetId(asset.id)}
                              className="text-left hover:underline"
                            >
                              <p className="font-semibold text-app-text">{asset.name}</p>
                              <p className="font-mono-tabular text-[11px] text-app-soft">
                                {asset.readableId}
                                {asset.assetTag ? ` · Tag ${asset.assetTag}` : ''}
                              </p>
                            </button>
                          </td>
                          <td className="py-2.5 px-3">
                            <p className="font-medium text-app-text">{asset.category}</p>
                            <p className="text-[11px] text-app-soft truncate max-w-[190px]">
                              {[asset.manufacturer, asset.model].filter(Boolean).join(' ') || '—'}
                            </p>
                          </td>
                          <td className="py-2.5 px-3">
                            <p className="font-medium text-app-text">
                              {asset.stationName || 'Unassigned'}
                            </p>
                            {asset.location && (
                              <p className="text-[11px] text-app-soft flex items-center gap-1">
                                <MapPin className="w-3 h-3" />
                                <span>{asset.location}</span>
                              </p>
                            )}
                          </td>
                          <td className="py-2.5 px-3 font-mono-tabular">
                            <p className="text-app-text">{asset.serialNumber || '—'}</p>
                            {asset.ipAddress && (
                              <p className="text-[11px] text-app-soft">{asset.ipAddress}</p>
                            )}
                          </td>
                          <td className="py-2.5 px-3 max-w-[180px]">
                            {flags.length === 0 ? (
                              <span className="font-semibold text-emerald-600 dark:text-emerald-400">
                                Complete
                              </span>
                            ) : (
                              <span className="font-medium text-amber-600 dark:text-amber-400">
                                {flags.join(' · ')}
                              </span>
                            )}
                          </td>
                          <td className="py-2.5 px-3">
                            <select
                              aria-label={`Inline status for ${asset.name}`}
                              value={asset.status}
                              onChange={(e) =>
                                void handleInlineStatusChange(
                                  asset,
                                  e.target.value as AssetStatus
                                )
                              }
                              className="min-h-[36px] px-2 rounded-lg border border-app-border bg-app-bg text-xs font-semibold text-app-text"
                            >
                              {ASSET_STATUSES.map((st) => (
                                <option key={st} value={st}>
                                  {st}
                                </option>
                              ))}
                            </select>
                          </td>
                          <td className="py-2.5 px-3 text-right">
                            <div className="inline-flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => openEditForm(asset)}
                                aria-label={`Edit ${asset.name}`}
                                className="min-h-[34px] min-w-[34px] flex items-center justify-center rounded-lg border border-app-border text-app-soft hover:text-app-info"
                              >
                                <Edit3 className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => setQrAsset(asset)}
                                aria-label={`QR ${asset.name}`}
                                className="min-h-[34px] min-w-[34px] flex items-center justify-center rounded-lg border border-app-border text-app-soft hover:text-app-accent-text"
                              >
                                <QrCode className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      )}

      {qrAsset && <QRDisplayModal asset={qrAsset} onClose={() => setQrAsset(null)} />}

      {/* Station Create / Edit Modal */}
      {showStationModal && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/70 backdrop-blur-md sm:p-4">
          <div className="w-full sm:max-w-lg max-h-[90vh] rounded-t-2xl sm:rounded-xl bg-app-surface border border-app-border flex flex-col overflow-hidden shadow-2xl">
            <div className="px-5 py-3.5 border-b border-app-border bg-app-surface-2/40 flex items-center justify-between">
              <h2 className="text-base font-bold text-app-text">
                {editingStation ? `Edit ${editingStation.readableId}` : 'Create Station / Bay'}
              </h2>
              <button
                type="button"
                onClick={() => setShowStationModal(false)}
                aria-label="Close station modal"
                className="min-h-[38px] min-w-[38px] flex items-center justify-center rounded-lg text-app-soft hover:text-app-text hover:bg-app-surface-2"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleSaveStationSubmit} className="p-5 space-y-4 overflow-y-auto">
              {stError && (
                <div className="p-3 rounded-lg bg-rose-500/10 border border-rose-500/30 text-xs font-semibold text-rose-500">
                  {stError}
                </div>
              )}
              <div>
                <label className="block text-xs font-semibold mb-1 text-app-text">Station Name *</label>
                <input
                  type="text"
                  required
                  value={stName}
                  onChange={(e) => setStName(e.target.value)}
                  placeholder="e.g. Sim Station 01, VR Pod B, Network Rack"
                  className="w-full min-h-[42px] px-3 rounded-lg border border-app-border bg-app-bg text-sm text-app-text"
                />
                {editingStation && (
                  <p className="text-[11px] text-app-soft mt-1">
                    Renaming updates all linked assets automatically.
                  </p>
                )}
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold mb-1 text-app-text">Floor / Zone</label>
                  <input
                    type="text"
                    value={stZone}
                    onChange={(e) => setStZone(e.target.value)}
                    placeholder="e.g. East Racing Bay"
                    className="w-full min-h-[42px] px-3 rounded-lg border border-app-border bg-app-bg text-sm text-app-text"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold mb-1 text-app-text">Station Type</label>
                  <input
                    type="text"
                    list="station-type-suggestions"
                    value={stType}
                    onChange={(e) => setStType(e.target.value)}
                    placeholder="e.g. Sim Racing Bay"
                    className="w-full min-h-[42px] px-3 rounded-lg border border-app-border bg-app-bg text-sm text-app-text"
                  />
                  <datalist id="station-type-suggestions">
                    {STATION_TYPE_SUGGESTIONS.map((opt) => (
                      <option key={opt} value={opt} />
                    ))}
                  </datalist>
                </div>
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1 text-app-text">Power / Switch / Network Drop Notes</label>
                <input
                  type="text"
                  value={stPowerNotes}
                  onChange={(e) => setStPowerNotes(e.target.value)}
                  placeholder="e.g. Circuit B-12, Switch Port Gi1/0/4, VLAN 20"
                  className="w-full min-h-[42px] px-3 rounded-lg border border-app-border bg-app-bg text-sm text-app-text"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1 text-app-text">Station Notes</label>
                <textarea
                  rows={2}
                  value={stNotes}
                  onChange={(e) => setStNotes(e.target.value)}
                  placeholder="Mounting, cooling, USB hub notes..."
                  className="w-full p-3 rounded-lg border border-app-border bg-app-bg text-sm text-app-text"
                />
              </div>
              <div className="pt-2 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowStationModal(false)}
                  className="min-h-[40px] px-4 rounded-lg border border-app-border text-sm text-app-text"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="min-h-[40px] px-5 rounded-lg bg-app-accent hover:bg-app-accent-hover text-app-accent-fg text-sm font-semibold"
                >
                  {editingStation ? 'Save Station' : 'Create Station'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Delete Station Confirmation Modal */}
      {confirmDeleteStation && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-md p-4">
          <div className="w-full max-w-sm ops-panel-elevated p-5 space-y-4">
            <h3 className="text-base font-bold text-app-text">Remove Station "{confirmDeleteStation.name}"?</h3>
            <p className="text-sm text-app-muted">
              This removes the station container ({confirmDeleteStation.readableId}). Any assets currently inside will remain in your inventory as Unassigned Station.
            </p>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setConfirmDeleteStation(null)}
                className="min-h-[40px] px-4 rounded-lg border border-app-border text-sm text-app-text"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={async () => {
                  await deleteStation(confirmDeleteStation.id);
                  setConfirmDeleteStation(null);
                }}
                className="min-h-[40px] px-4 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-sm font-semibold"
              >
                Delete Station
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Clone Station Modal */}
      {cloneSourceGroup && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/70 backdrop-blur-md sm:p-4">
          <div className="w-full sm:max-w-lg max-h-[90vh] rounded-t-2xl sm:rounded-xl bg-app-surface border border-app-border flex flex-col overflow-hidden shadow-2xl">
            <div className="px-5 py-3.5 border-b border-app-border bg-app-surface-2/40 flex items-center justify-between">
              <h2 className="text-base font-bold text-app-text">
                Clone Station: {cloneSourceGroup.stationName}
              </h2>
              <button
                type="button"
                onClick={() => setCloneSourceGroup(null)}
                aria-label="Close clone station modal"
                className="min-h-[38px] min-w-[38px] flex items-center justify-center rounded-lg text-app-soft hover:text-app-text hover:bg-app-surface-2"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleConfirmCloneStation} className="p-5 space-y-4 overflow-y-auto">
              <p className="text-xs text-app-soft">
                Duplicates the selected hardware setup into a new station while clearing Serial Numbers, Asset Tags, IPs, and MAC addresses so you can fill them onsite.
              </p>
              <div>
                <label className="block text-xs font-semibold mb-1 text-app-text">New Station Name *</label>
                <input
                  type="text"
                  required
                  value={cloneTargetName}
                  onChange={(e) => setCloneTargetName(e.target.value)}
                  placeholder="e.g. Sim Station 02"
                  className="w-full min-h-[42px] px-3 rounded-lg border border-app-border bg-app-bg text-sm text-app-text"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1 text-app-text">Target Floor / Zone</label>
                <input
                  type="text"
                  value={cloneTargetZone}
                  onChange={(e) => setCloneTargetZone(e.target.value)}
                  placeholder="e.g. East Racing Bay"
                  className="w-full min-h-[42px] px-3 rounded-lg border border-app-border bg-app-bg text-sm text-app-text"
                />
              </div>
              <div>
                <p className="text-xs font-semibold mb-1.5 text-app-text">
                  Equipment to Clone ({cloneAssetIds.length}/{cloneSourceGroup.assets.length})
                </p>
                <div className="max-h-48 overflow-y-auto rounded-lg border border-app-border bg-app-bg divide-y divide-app-border px-3">
                  {cloneSourceGroup.assets.map((a) => {
                    const checked = cloneAssetIds.includes(a.id);
                    return (
                      <label key={a.id} className="py-2.5 flex items-center gap-2.5 text-xs cursor-pointer">
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() =>
                            setCloneAssetIds((prev) =>
                              checked ? prev.filter((id) => id !== a.id) : [...prev, a.id]
                            )
                          }
                          className="w-4 h-4 accent-app-accent"
                        />
                        <span className="flex-1 min-w-0 truncate text-app-text">
                          <span className="font-semibold">{a.name}</span>{' '}
                          <span className="text-app-soft font-mono-tabular">({a.category})</span>
                        </span>
                      </label>
                    );
                  })}
                </div>
              </div>
              <div className="pt-2 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setCloneSourceGroup(null)}
                  className="min-h-[40px] px-4 rounded-lg border border-app-border text-sm text-app-text"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={cloneBusy || !cloneTargetName.trim()}
                  className="min-h-[40px] px-5 rounded-lg bg-app-accent hover:bg-app-accent-hover text-app-accent-fg text-sm font-semibold disabled:opacity-50"
                >
                  {cloneBusy ? 'Cloning…' : `Clone Station (${cloneAssetIds.length} assets)`}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Hardware Models Catalog Manager Modal */}
      {showModelsModal && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/70 backdrop-blur-md sm:p-4">
          <div className="w-full sm:max-w-3xl max-h-[92vh] rounded-t-2xl sm:rounded-xl bg-app-surface border border-app-border flex flex-col overflow-hidden shadow-2xl">
            <div className="px-5 py-3.5 border-b border-app-border bg-app-surface-2/40 flex items-center justify-between">
              <div>
                <h2 className="text-base font-bold text-app-text">Hardware Models Catalog</h2>
                <p className="text-xs text-app-soft">
                  Define shared specs, OS & troubleshooting guides once and reuse across identical units.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowModelsModal(false)}
                aria-label="Close hardware models modal"
                className="min-h-[38px] min-w-[38px] flex items-center justify-center rounded-lg text-app-soft hover:text-app-text hover:bg-app-surface-2"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-5 grid grid-cols-1 lg:grid-cols-2 gap-5">
              {/* Create / Edit Model Form */}
              <form onSubmit={handleSaveModelSubmit} className="space-y-3 rounded-xl border border-app-border bg-app-bg p-4">
                <div className="flex items-center justify-between">
                  <h3 className="text-sm font-bold text-app-text">
                    {editingModel ? `Edit ${editingModel.readableId}` : 'New Hardware Model'}
                  </h3>
                  {editingModel && (
                    <button
                      type="button"
                      onClick={() => openModelForm(undefined)}
                      className="text-xs font-semibold text-app-info hover:underline"
                    >
                      + New
                    </button>
                  )}
                </div>
                {mdlError && (
                  <p className="text-xs font-semibold text-rose-500">{mdlError}</p>
                )}
                <div>
                  <label className="block text-xs font-semibold mb-1 text-app-text">Catalog Template Name *</label>
                  <input
                    type="text"
                    required
                    value={mdlName}
                    onChange={(e) => setMdlName(e.target.value)}
                    placeholder="e.g. Simucube 2 Pro Direct Drive"
                    className="w-full min-h-[40px] px-3 rounded-xl border border-app-border bg-app-surface text-xs text-app-text"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold mb-1 text-app-text">Category</label>
                  <select
                    value={mdlCategory}
                    onChange={(e) => setMdlCategory(e.target.value as AssetCategory)}
                    className="w-full min-h-[40px] px-3 rounded-xl border border-app-border bg-app-surface text-xs text-app-text"
                  >
                    {ASSET_CATEGORIES.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="block text-xs font-semibold mb-1 text-app-text">Manufacturer</label>
                    <input
                      type="text"
                      value={mdlManufacturer}
                      onChange={(e) => setMdlManufacturer(e.target.value)}
                      placeholder="e.g. Simucube"
                      className="w-full min-h-[40px] px-3 rounded-xl border border-app-border bg-app-surface text-xs text-app-text"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold mb-1 text-app-text">Model #</label>
                    <input
                      type="text"
                      value={mdlModel}
                      onChange={(e) => setMdlModel(e.target.value)}
                      placeholder="e.g. SC2 Pro"
                      className="w-full min-h-[40px] px-3 rounded-xl border border-app-border bg-app-surface text-xs text-app-text"
                    />
                  </div>
                </div>
                <div>
                  <label className="block text-xs font-semibold mb-1 text-app-text">Standard OS / Platform</label>
                  <input
                    type="text"
                    value={mdlOs}
                    onChange={(e) => setMdlOs(e.target.value)}
                    placeholder="e.g. Windows 11 Pro / True Drive"
                    className="w-full min-h-[40px] px-3 rounded-xl border border-app-border bg-app-surface text-xs text-app-text"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold mb-1 text-app-text">Standard Hardware Specs</label>
                  <textarea
                    rows={3}
                    value={mdlSpecs}
                    onChange={(e) => setMdlSpecs(e.target.value)}
                    placeholder="25Nm direct drive servo, dual power bricks, RJ45 E-Stop..."
                    className="w-full p-2.5 rounded-xl border border-app-border bg-app-surface text-xs text-app-text"
                  />
                </div>
                {editingModel && (
                  <label className="flex items-center gap-2 text-xs font-semibold text-app-text cursor-pointer">
                    <input
                      type="checkbox"
                      checked={mdlSyncLinked}
                      onChange={(e) => setMdlSyncLinked(e.target.checked)}
                      className="w-4 h-4 accent-app-accent"
                    />
                    <span>Sync updated specs & OS to linked assets</span>
                  </label>
                )}
                <button
                  type="submit"
                  className="w-full min-h-[42px] px-4 rounded-xl bg-app-accent hover:bg-app-accent-hover text-app-accent-fg text-xs font-semibold"
                >
                  {editingModel ? 'Save Model Changes' : 'Create Hardware Model'}
                </button>
              </form>

              {/* Saved Models List */}
              <div className="space-y-2.5">
                <h3 className="text-sm font-bold text-app-text">
                  Saved Models ({activeAssetModels.length})
                </h3>
                {activeAssetModels.length === 0 ? (
                  <p className="text-xs text-app-soft p-4 rounded-xl border border-app-border bg-app-bg">
                    No reusable models saved yet. Add your common PC, wheelbase, pedal, or headset specs on the left or directly from any asset form.
                  </p>
                ) : (
                  <div className="divide-y divide-app-border rounded-xl border border-app-border bg-app-bg max-h-[420px] overflow-y-auto">
                    {activeAssetModels.map((mdl) => {
                      const linkedCount = db.assets.filter(
                        (a) => !a.archived && a.modelId === mdl.id
                      ).length;
                      return (
                        <div key={mdl.id} className="p-3 space-y-1">
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0">
                              <p className="text-[11px] font-mono-tabular text-app-soft">
                                {mdl.readableId} · {mdl.category} · {linkedCount} linked
                              </p>
                              <p className="text-xs font-bold text-app-text truncate">{mdl.name}</p>
                              {(mdl.manufacturer || mdl.model) && (
                                <p className="text-[11px] text-app-muted truncate">
                                  {[mdl.manufacturer, mdl.model].filter(Boolean).join(' ')}
                                </p>
                              )}
                            </div>
                            <div className="flex items-center gap-1 shrink-0">
                              <button
                                type="button"
                                onClick={() => openModelForm(mdl)}
                                aria-label={`Edit model ${mdl.name}`}
                                className="min-h-[32px] min-w-[32px] flex items-center justify-center rounded-lg border border-app-border text-app-soft hover:text-app-info"
                              >
                                <Edit3 className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => deleteAssetModel(mdl.id)}
                                aria-label={`Delete model ${mdl.name}`}
                                className="min-h-[32px] min-w-[32px] flex items-center justify-center rounded-lg border border-app-border text-app-soft hover:text-rose-500"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Add / Edit Asset Modal */}
      {showForm && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/70 backdrop-blur-md sm:p-4">
          <div className="w-full sm:max-w-xl max-h-[92vh] rounded-t-2xl sm:rounded-xl bg-app-surface border border-app-border flex flex-col overflow-hidden shadow-2xl">
            <div className="px-5 py-3.5 border-b border-app-border bg-app-surface-2/40 flex items-center justify-between">
              <div>
                <h2 className="text-base font-bold text-app-text">
                  {editingAsset ? `Edit ${editingAsset.readableId}` : 'Add Asset'}
                </h2>
                {!editingAsset && (
                  <p className="text-[11px] text-app-soft">Fill the essentials now — add specs, IP, or docs later</p>
                )}
              </div>
              <button
                type="button"
                onClick={() => setShowForm(false)}
                aria-label="Close asset form"
                className="min-h-[38px] min-w-[38px] flex items-center justify-center rounded-lg text-app-soft hover:text-app-text hover:bg-app-surface-2"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveAsset} className="flex-1 flex flex-col overflow-hidden">
              <div className="flex-1 overflow-y-auto p-5 space-y-4">
              {formError && (
                <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/30 text-xs font-semibold text-rose-500">
                  {formError}
                </div>
              )}

              {/* Hardware Model Template (Compact) */}
              {activeAssetModels.length > 0 && (
                <div className="flex flex-col sm:flex-row sm:items-center gap-2">
                  <select
                    aria-label="Apply hardware model template"
                    value={modelId}
                    onChange={(e) => handleApplyHardwareModel(e.target.value)}
                    className="flex-1 min-h-[40px] px-3 rounded-xl border border-app-border bg-app-bg text-xs text-app-text"
                  >
                    <option value="">Optional: Auto-fill from Hardware Model…</option>
                    {activeAssetModels.map((mdl) => (
                      <option key={mdl.id} value={mdl.id}>
                        {mdl.readableId} — {mdl.name} ({mdl.category})
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label className="block text-xs font-semibold mb-1 text-app-text">Asset Name *</label>
                  <input
                    type="text"
                    required
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="e.g. Sim Racing PC 01"
                    className="w-full min-h-[44px] px-3 rounded-xl border border-app-border bg-app-bg text-sm text-app-text"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold mb-1 text-app-text">Category *</label>
                  <select
                    value={category}
                    onChange={(e) => setCategory(e.target.value as AssetCategory)}
                    className="w-full min-h-[44px] px-3 rounded-xl border border-app-border bg-app-bg text-sm text-app-text"
                  >
                    {ASSET_CATEGORIES.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold mb-1 text-app-text">Station / Group</label>
                  <div className="space-y-1.5">
                    {activeClientStations.length > 0 && (
                      <select
                        aria-label="Choose existing station"
                        value={stationId}
                        onChange={(e) => {
                          const id = e.target.value;
                          setStationId(id);
                          const st = activeClientStations.find((s) => s.id === id);
                          if (st) {
                            setStationName(st.name);
                            if (st.zone && !location.trim()) setLocation(st.zone);
                          }
                        }}
                        className="w-full min-h-[40px] px-3 rounded-xl border border-app-border bg-app-bg text-xs text-app-text"
                      >
                        <option value="">Type new station name below…</option>
                        {activeClientStations.map((st) => (
                          <option key={st.id} value={st.id}>
                            {st.name} ({st.readableId})
                          </option>
                        ))}
                      </select>
                    )}
                    <input
                      type="text"
                      value={stationName}
                      onChange={(e) => {
                        const val = e.target.value;
                        setStationName(val);
                        const match = activeClientStations.find(
                          (s) => s.name.trim().toLowerCase() === val.trim().toLowerCase()
                        );
                        setStationId(match ? match.id : '');
                      }}
                      placeholder="e.g. Sim Station 01"
                      className="w-full min-h-[44px] px-3 rounded-xl border border-app-border bg-app-bg text-sm text-app-text"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold mb-1 text-app-text">Status</label>
                  <select
                    value={status}
                    onChange={(e) => setStatus(e.target.value as AssetStatus)}
                    className="w-full min-h-[44px] px-3 rounded-xl border border-app-border bg-app-bg text-sm text-app-text"
                  >
                    {ASSET_STATUSES.map((s) => (
                      <option key={s} value={s}>
                        {s}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold mb-1 text-app-text">Manufacturer & Model</label>
                  <div className="grid grid-cols-2 gap-2">
                    <input
                      type="text"
                      value={manufacturer}
                      onChange={(e) => setManufacturer(e.target.value)}
                      placeholder="Make"
                      className="w-full min-h-[44px] px-3 rounded-xl border border-app-border bg-app-bg text-sm text-app-text"
                    />
                    <input
                      type="text"
                      value={model}
                      onChange={(e) => setModel(e.target.value)}
                      placeholder="Model"
                      className="w-full min-h-[44px] px-3 rounded-xl border border-app-border bg-app-bg text-sm text-app-text"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold mb-1 text-app-text">Serial Number</label>
                  <input
                    type="text"
                    value={serialNumber}
                    onChange={(e) => setSerialNumber(e.target.value)}
                    placeholder="Optional serial #"
                    className="w-full min-h-[44px] px-3 rounded-xl border border-app-border bg-app-bg text-sm font-mono text-app-text"
                  />
                </div>
              </div>

              {/* Progressive Disclosure for Technical Specs, Network, Notes, Photos & Docs */}
              <div className="pt-1 border-t border-app-border">
                <button
                  type="button"
                  onClick={() => setShowAssetAdvanced((v) => !v)}
                  className="w-full min-h-[40px] flex items-center justify-between text-xs font-semibold text-app-soft hover:text-app-text"
                >
                  <span>More details — tag, floor bay, IP/OS, warranty, photos & manuals</span>
                  <ChevronDown className={`w-4 h-4 transition-transform ${showAssetAdvanced ? 'rotate-180' : ''}`} />
                </button>
              </div>

              {showAssetAdvanced && (
              <div className="space-y-4">
              <div className="flex items-center justify-between rounded-xl border border-app-border bg-app-bg px-3 py-2">
                <span className="text-xs text-app-soft">Save this hardware setup for reuse?</span>
                <button
                  type="button"
                  onClick={handleSaveAssetFieldsAsModel}
                  className="text-xs font-semibold text-app-accent-text hover:underline"
                >
                  + Save as Hardware Model
                </button>
              </div>
              {savedAsModelMsg && (
                <p className="text-xs font-semibold text-emerald-500">{savedAsModelMsg}</p>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold mb-1 text-app-text">Asset Tag / Floor Location</label>
                  <div className="grid grid-cols-2 gap-2">
                    <input
                      type="text"
                      value={assetTag}
                      onChange={(e) => setAssetTag(e.target.value)}
                      placeholder="Tag #"
                      className="w-full min-h-[44px] px-3 rounded-xl border border-app-border bg-app-bg text-sm text-app-text"
                    />
                    <input
                      type="text"
                      value={location}
                      onChange={(e) => setLocation(e.target.value)}
                      placeholder="Bay / Floor"
                      className="w-full min-h-[44px] px-3 rounded-xl border border-app-border bg-app-bg text-sm text-app-text"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold mb-1 text-app-text">OS / Software Version</label>
                  <input
                    type="text"
                    value={operatingSystem}
                    onChange={(e) => setOperatingSystem(e.target.value)}
                    placeholder="e.g. Windows 11 Pro 24H2"
                    className="w-full min-h-[44px] px-3 rounded-xl border border-app-border bg-app-bg text-sm text-app-text"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold mb-1 text-app-text">Firmware / App Version</label>
                  <div className="grid grid-cols-2 gap-2">
                    <input
                      type="text"
                      value={firmwareVersion}
                      onChange={(e) => setFirmwareVersion(e.target.value)}
                      placeholder="Firmware"
                      className="w-full min-h-[44px] px-3 rounded-xl border border-app-border bg-app-bg text-sm text-app-text"
                    />
                    <input
                      type="text"
                      value={softwareVersion}
                      onChange={(e) => setSoftwareVersion(e.target.value)}
                      placeholder="Software"
                      className="w-full min-h-[44px] px-3 rounded-xl border border-app-border bg-app-bg text-sm text-app-text"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold mb-1 text-app-text">IP / MAC Address</label>
                  <div className="grid grid-cols-2 gap-2">
                    <input
                      type="text"
                      value={ipAddress}
                      onChange={(e) => setIpAddress(e.target.value)}
                      placeholder="192.168.x.x"
                      className="w-full min-h-[44px] px-3 rounded-xl border border-app-border bg-app-bg text-sm font-mono text-app-text"
                    />
                    <input
                      type="text"
                      value={macAddress}
                      onChange={(e) => setMacAddress(e.target.value)}
                      placeholder="MAC"
                      className="w-full min-h-[44px] px-3 rounded-xl border border-app-border bg-app-bg text-sm font-mono text-app-text"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold mb-1 text-app-text">Warranty Expiry</label>
                  <input
                    type="date"
                    value={warrantyExpiry}
                    onChange={(e) => setWarrantyExpiry(e.target.value)}
                    className="w-full min-h-[44px] px-3 rounded-xl border border-app-border bg-app-bg text-sm text-app-text"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold mb-1 text-app-text">Hardware Specs</label>
                <textarea
                  rows={2}
                  value={specs}
                  onChange={(e) => setSpecs(e.target.value)}
                  placeholder="CPU, GPU, RAM, storage, USB controller details..."
                  className="w-full p-3 rounded-xl border border-app-border bg-app-bg text-sm text-app-text"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold mb-1 text-app-text">Operational Notes</label>
                <textarea
                  rows={2}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Discovery observations, cable routing, USB hub status..."
                  className="w-full p-3 rounded-xl border border-app-border bg-app-bg text-sm text-app-text"
                />
              </div>

              {/* Technical Docs, Manual Search & Troubleshooting Guide Builder */}
              <div className="rounded-2xl border border-app-info/35 bg-app-info/5 p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="text-sm font-bold flex items-center gap-1.5 text-app-text">
                      <BookOpen className="w-4 h-4 text-app-accent-text" />
                      <span>Manuals, Support Docs & Troubleshooting Guide</span>
                    </h3>
                    <p className="text-[11px] text-app-soft">
                      Search manufacturer docs, download PDFs/pages offline, and build troubleshooting steps saved with this asset.
                    </p>
                  </div>
                </div>

                <div className="flex flex-col sm:flex-row gap-2">
                  <input
                    type="text"
                    value={docQuery}
                    onChange={(e) => setDocQuery(e.target.value)}
                    placeholder="Focus search: calibration, firmware update, USB wiring..."
                    aria-label="Manual and process search focus"
                    className="flex-1 min-h-[44px] px-3 rounded-xl border border-app-border bg-app-surface text-xs text-app-text"
                  />
                  <button
                    type="button"
                    disabled={searchingDocs}
                    onClick={handleSearchManualsInModal}
                    className="min-h-[44px] px-4 rounded-xl bg-app-info text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 disabled:opacity-60 whitespace-nowrap shrink-0"
                  >
                    {searchingDocs ? (
                      <Loader2 className="w-4 h-4 animate-spin" />
                    ) : (
                      <Globe className="w-4 h-4" />
                    )}
                    <span>{searchingDocs ? 'Searching Docs...' : 'Search Manuals & Processes'}</span>
                  </button>
                </div>

                <div className="flex flex-col sm:flex-row gap-2">
                  <input
                    type="url"
                    value={directDocUrl}
                    onChange={(e) => setDirectDocUrl(e.target.value)}
                    placeholder="Or paste direct manual PDF / support URL (https://...)"
                    aria-label="Direct manual URL"
                    className="flex-1 min-h-[44px] px-3 rounded-xl border border-app-border bg-app-surface text-xs text-app-text"
                  />
                  <button
                    type="button"
                    disabled={Boolean(fetchingUrl) || !directDocUrl.trim()}
                    onClick={() => handleFetchModalUrl(directDocUrl)}
                    className="min-h-[44px] px-4 rounded-xl border border-app-border bg-app-surface text-xs font-semibold inline-flex items-center justify-center gap-1.5 disabled:opacity-50 whitespace-nowrap shrink-0 text-app-text"
                  >
                    {fetchingUrl === directDocUrl ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Download className="w-3.5 h-3.5 text-app-accent-text" />
                    )}
                    <span>Download URL</span>
                  </button>
                </div>

                {docSearchError && (
                  <div className="p-2.5 rounded-xl bg-rose-500/10 border border-rose-500/30 text-xs font-semibold text-rose-500">
                    {docSearchError}
                  </div>
                )}

                {docSearchSources.length > 0 && (
                  <div className="space-y-1.5 pt-1">
                    <p className="text-[11px] font-semibold text-app-soft">
                      Found Online References ({docSearchSources.length}) — Download Offline to Attach to Technical Documents:
                    </p>
                    <div className="space-y-1.5">
                      {docSearchSources.slice(0, 6).map((src) => (
                        <div
                          key={src.uri}
                          className="flex flex-wrap items-center justify-between gap-2 p-2 rounded-xl border border-app-border bg-app-surface"
                        >
                          <span className="text-xs font-medium truncate flex-1 min-w-[160px] text-app-text">
                            {src.title}
                          </span>
                          <div className="flex items-center gap-2 shrink-0">
                            <button
                              type="button"
                              disabled={Boolean(fetchingUrl)}
                              onClick={() => handleFetchModalUrl(src.uri, src.title)}
                              className="min-h-[34px] px-2.5 rounded-lg border border-app-info text-app-info text-[11px] font-semibold inline-flex items-center gap-1 disabled:opacity-50"
                            >
                              {fetchingUrl === src.uri ? (
                                <Loader2 className="w-3 h-3 animate-spin" />
                              ) : (
                                <Download className="w-3 h-3" />
                              )}
                              <span>Download Offline</span>
                            </button>
                            {isSafeExternalUrl(src.uri) && (
                              <a
                                href={src.uri}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="min-h-[34px] px-2.5 rounded-lg border border-app-border text-[11px] font-semibold inline-flex items-center gap-1 text-app-text"
                              >
                                <ExternalLink className="w-3 h-3" />
                                <span>Open</span>
                              </a>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {docSearchSummary && (
                  <div className="space-y-2 pt-1">
                    <div className="max-h-36 overflow-y-auto p-3 rounded-xl border border-app-border bg-app-surface text-xs whitespace-pre-wrap text-app-text">
                      {docSearchSummary}
                    </div>
                    <label className="flex items-center gap-2 text-xs font-semibold cursor-pointer text-app-text">
                      <input
                        type="checkbox"
                        checked={saveGuideAsDoc}
                        onChange={(e) => setSaveGuideAsDoc(e.target.checked)}
                        className="w-4 h-4 accent-app-accent"
                      />
                      <span>Save compiled reference guide to Technical Documents</span>
                    </label>
                  </div>
                )}

                {queuedDocs.length > 0 && (
                  <div className="space-y-1.5 pt-1">
                    <p className="text-[11px] font-semibold text-emerald-500 flex items-center gap-1">
                      <Check className="w-3.5 h-3.5" />
                      <span>Ready to Save to Technical Documents ({queuedDocs.length}):</span>
                    </p>
                    <div className="space-y-1">
                      {queuedDocs.map((qd) => (
                        <div
                          key={qd.localId}
                          className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl border border-emerald-500/30 bg-emerald-500/5 text-xs"
                        >
                          <div className="min-w-0">
                            <p className="font-semibold truncate text-app-text">{qd.title}</p>
                            <p className="text-[11px] text-app-soft">
                              {qd.attachment ? `PDF (${qd.attachment.name})` : 'Offline Text Guide'}
                            </p>
                          </div>
                          <button
                            type="button"
                            onClick={() =>
                              setQueuedDocs((prev) => prev.filter((x) => x.localId !== qd.localId))
                            }
                            aria-label={`Remove queued document ${qd.title}`}
                            className="p-1 text-app-soft hover:text-rose-500"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {/* Asset Troubleshooting Guide Steps Editor */}
                <div className="pt-2 border-t border-app-border space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <label className="flex items-center gap-2 text-xs font-semibold cursor-pointer text-app-text">
                      <input
                        type="checkbox"
                        checked={includeGuideInSave}
                        onChange={(e) => setIncludeGuideInSave(e.target.checked)}
                        className="w-4 h-4 accent-app-accent"
                      />
                      <span>Include steps in Asset Troubleshooting Guide ({troubleshootingGuide.length})</span>
                    </label>
                  </div>

                  {includeGuideInSave && (
                    <>
                      {troubleshootingGuide.length > 0 && (
                        <div className="max-h-44 overflow-y-auto space-y-1.5">
                          {troubleshootingGuide.map((step, idx) => (
                            <div
                              key={step.id}
                              className="flex items-start justify-between gap-2 p-2 rounded-xl border border-app-border bg-app-surface text-xs"
                            >
                              <span className="flex-1 text-app-text">
                                <span className="font-mono-tabular text-app-accent-text mr-1.5">{idx + 1}.</span>
                                {step.instruction}
                              </span>
                              <button
                                type="button"
                                onClick={() =>
                                  setTroubleshootingGuide((prev) =>
                                    prev.filter((s) => s.id !== step.id)
                                  )
                                }
                                aria-label={`Remove guide step ${idx + 1}`}
                                className="p-0.5 text-app-soft hover:text-rose-500 shrink-0"
                              >
                                <X className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          ))}
                        </div>
                      )}
                      <div className="flex gap-2">
                        <input
                          type="text"
                          value={newGuideStepText}
                          onChange={(e) => setNewGuideStepText(e.target.value)}
                          placeholder="Add troubleshooting or calibration step..."
                          aria-label="New asset troubleshooting guide step"
                          className="flex-1 min-h-[40px] px-3 rounded-xl border border-app-border bg-app-surface text-xs text-app-text"
                        />
                        <button
                          type="button"
                          onClick={handleAddGuideStepInModal}
                          className="min-h-[40px] px-3 rounded-xl border border-app-accent text-app-accent-text text-xs font-semibold shrink-0"
                        >
                          + Add Step
                        </button>
                      </div>
                    </>
                  )}
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold mb-1.5 text-app-text">Photos</label>
                <div className="flex flex-wrap gap-2">
                  <label className="min-h-[44px] px-4 py-2 rounded-xl border border-dashed border-app-border inline-flex items-center gap-2 text-xs font-semibold cursor-pointer hover:border-app-accent text-app-text">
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
                  <label className="min-h-[44px] px-4 py-2 rounded-xl border border-dashed border-app-border inline-flex items-center gap-2 text-xs font-semibold cursor-pointer hover:border-app-accent text-app-text">
                    <span>Upload Photo</span>
                    <input
                      type="file"
                      accept="image/*"
                      multiple
                      onChange={handlePhotoUpload}
                      className="hidden"
                    />
                  </label>
                </div>
                {photos.length > 0 && (
                  <div className="mt-2 flex flex-wrap gap-2">
                    {photos.map((p) => (
                      <div key={p.id} className="relative">
                        <img
                          src={p.dataUrl}
                          alt={p.name}
                          className="w-16 h-16 object-cover rounded-lg border border-app-border"
                        />
                        <button
                          type="button"
                          onClick={() => setPhotos((prev) => prev.filter((x) => x.id !== p.id))}
                          aria-label={`Remove ${p.name}`}
                          className="absolute -top-1.5 -right-1.5 w-5 h-5 rounded-full bg-rose-600 text-white text-[10px] flex items-center justify-center"
                        >
                          ×
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
              </div>
              )}

              </div>

              <div className="px-5 py-3.5 border-t border-app-border bg-app-surface-2/30 flex justify-end gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => setShowForm(false)}
                  className="min-h-[42px] px-4 rounded-xl border border-app-border text-sm font-medium text-app-text"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="min-h-[42px] px-5 rounded-xl bg-app-accent hover:bg-app-accent-hover text-app-accent-fg text-sm font-semibold"
                >
                  {editingAsset ? 'Save Changes' : 'Save Asset'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </>
  );
};
