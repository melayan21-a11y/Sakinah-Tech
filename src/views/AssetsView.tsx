import React, {useMemo, useState} from 'react';
import {
  Archive,
  ArrowLeft,
  Bot,
  Camera,
  Copy,
  Edit3,
  FileText,
  Layers,
  Plus,
  QrCode,
  Search,
  Wrench,
  X,
} from 'lucide-react';
import {QRDisplayModal} from '../components/QRCodeModal';
import {StatusLabel} from '../components/StatusText';
import {useOps} from '../context/OpsContext';
import {
  ASSET_CATEGORIES,
  ASSET_STATUSES,
  type Asset,
  type AssetCategory,
  type AssetStatus,
  type AttachmentRef,
} from '../types/ops';
import {compressImageFile, formatDateTime} from '../utils/exportHelpers';
import {createUuid} from '../utils/idGenerator';
import {generateInventoryAuditPdf} from '../utils/pdfGenerator';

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

interface AssetsViewProps {
  externalCreateTrigger?: number;
  onCreateIncidentForAsset: (assetId: string) => void;
  onCreateWorkOrderForAsset: (assetId: string) => void;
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
    saveAsset,
    toggleArchiveAsset,
    navigateToIncident,
    navigateToWorkOrder,
    openPdfPreview,
    launchAiAssistant,
  } = useOps();

  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<string>('ALL');
  const [statusFilter, setStatusFilter] = useState<string>('ALL');
  const [showArchived, setShowArchived] = useState(false);
  const [groupByStation, setGroupByStation] = useState(false);
  const [showForm, setShowForm] = useState(false);
  const [editingAsset, setEditingAsset] = useState<Asset | null>(null);
  const [qrAsset, setQrAsset] = useState<Asset | null>(null);

  // Trigger create form from Dashboard quick action
  React.useEffect(() => {
    if (externalCreateTrigger > 0) {
      openBlankForm();
    }
  }, [externalCreateTrigger]);

  // Form state
  const [name, setName] = useState('');
  const [assetTag, setAssetTag] = useState('');
  const [category, setCategory] = useState<AssetCategory>('Gaming PCs');
  const [status, setStatus] = useState<AssetStatus>('Unknown');
  const [manufacturer, setManufacturer] = useState('');
  const [model, setModel] = useState('');
  const [serialNumber, setSerialNumber] = useState('');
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
  const [formError, setFormError] = useState('');

  const openBlankForm = (prefill?: Partial<Asset>) => {
    setEditingAsset(null);
    setName(prefill?.name ?? '');
    setAssetTag(prefill?.assetTag ?? '');
    setCategory(prefill?.category ?? 'Gaming PCs');
    setStatus(prefill?.status ?? 'Unknown');
    setManufacturer(prefill?.manufacturer ?? '');
    setModel(prefill?.model ?? '');
    setSerialNumber('');
    setStationName(prefill?.stationName ?? '');
    setLocation(prefill?.location ?? '');
    setOperatingSystem(prefill?.operatingSystem ?? '');
    setSoftwareVersion(prefill?.softwareVersion ?? '');
    setFirmwareVersion(prefill?.firmwareVersion ?? '');
    setIpAddress('');
    setMacAddress('');
    setWarrantyExpiry(prefill?.warrantyExpiry ?? '');
    setSpecs(prefill?.specs ?? '');
    setNotes(prefill?.notes ?? '');
    setPhotos([]);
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
    setSerialNumber(asset.serialNumber);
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
    setFormError('');
    setShowForm(true);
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
      serialNumber: serialNumber.trim(),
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
      archived: editingAsset?.archived ?? false,
    });
    setShowForm(false);
    setSelectedAssetId(saved.id);
  };

  const filteredAssets = useMemo(() => {
    const q = search.trim().toLowerCase();
    return db.assets.filter((a) => {
      if (activeClientId && a.clientId !== activeClientId) return false;
      if (!showArchived && a.archived) return false;
      if (categoryFilter !== 'ALL' && a.category !== categoryFilter) return false;
      if (statusFilter !== 'ALL' && a.status !== statusFilter) return false;
      if (!q) return true;
      return (
        a.readableId.toLowerCase().includes(q) ||
        a.name.toLowerCase().includes(q) ||
        a.serialNumber.toLowerCase().includes(q) ||
        a.manufacturer.toLowerCase().includes(q) ||
        a.model.toLowerCase().includes(q) ||
        a.stationName.toLowerCase().includes(q) ||
        a.assetTag.toLowerCase().includes(q)
      );
    });
  }, [db.assets, activeClientId, showArchived, categoryFilter, statusFilter, search]);

  const selectedAsset = selectedAssetId
    ? db.assets.find((a) => a.id === selectedAssetId) || null
    : null;

  const handleExportInventoryPdf = () => {
    const client = db.clients.find((c) => c.id === activeClientId);
    const blob = generateInventoryAuditPdf(client, filteredAssets, db.settings);
    openPdfPreview(
      blob,
      `sakinah-ops-inventory-${new Date().toISOString().slice(0, 10)}.pdf`,
      'Equipment Discovery & Inventory Report'
    );
  };

  // Group assets by station if enabled
  const groupedStations = useMemo(() => {
    const map = new Map<string, Asset[]>();
    for (const a of filteredAssets) {
      const key = a.stationName.trim() || 'Unassigned Station';
      const arr = map.get(key) ?? [];
      arr.push(a);
      map.set(key, arr);
    }
    return Array.from(map.entries()).sort((a, b) => a[0].localeCompare(b[0]));
  }, [filteredAssets]);

  const assetIncidents = selectedAsset
    ? db.incidents.filter((i) => i.assetId === selectedAsset.id)
    : [];
  const assetWOs = selectedAsset
    ? db.workOrders.filter((w) => w.assetId === selectedAsset.id)
    : [];
  const assetMaintenance = selectedAsset
    ? db.maintenanceSchedules.filter((m) => m.assetId === selectedAsset.id)
    : [];
  const stationPeers =
    selectedAsset && selectedAsset.stationName
      ? db.assets.filter(
          (a) =>
            !a.archived &&
            a.id !== selectedAsset.id &&
            a.clientId === selectedAsset.clientId &&
            a.stationName === selectedAsset.stationName
        )
      : [];

  return (
    <>
      {selectedAsset ? (
        <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <button
            type="button"
            onClick={() => setSelectedAssetId(null)}
            className="min-h-[44px] px-3 rounded-xl border border-[#DFDDD4] dark:border-[#213F45] bg-white dark:bg-[#102326] text-sm font-semibold inline-flex items-center gap-2"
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
              className="min-h-[44px] px-3.5 rounded-xl border border-[#36A9E1] text-[#36A9E1] text-xs sm:text-sm font-semibold inline-flex items-center gap-1.5"
            >
              <Bot className="w-4 h-4" />
              <span>Ask AI</span>
            </button>
            <button
              type="button"
              onClick={() => setQrAsset(selectedAsset)}
              className="min-h-[44px] px-3.5 rounded-xl border border-[#DFDDD4] dark:border-[#213F45] bg-white dark:bg-[#102326] text-xs sm:text-sm font-semibold inline-flex items-center gap-1.5"
            >
              <QrCode className="w-4 h-4 text-[#D8A842]" />
              <span>QR Tag</span>
            </button>
            <button
              type="button"
              onClick={() => openEditForm(selectedAsset)}
              className="min-h-[44px] px-3.5 rounded-xl border border-[#DFDDD4] dark:border-[#213F45] bg-white dark:bg-[#102326] text-xs sm:text-sm font-semibold inline-flex items-center gap-1.5"
            >
              <Edit3 className="w-4 h-4 text-[#36A9E1]" />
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
                  stationName: selectedAsset.stationName,
                  location: selectedAsset.location,
                  operatingSystem: selectedAsset.operatingSystem,
                  specs: selectedAsset.specs,
                  status: 'Unknown',
                })
              }
              className="min-h-[44px] px-3.5 rounded-xl border border-[#DFDDD4] dark:border-[#213F45] bg-white dark:bg-[#102326] text-xs sm:text-sm font-semibold inline-flex items-center gap-1.5"
            >
              <Copy className="w-4 h-4" />
              <span>Clone Template</span>
            </button>
          </div>
        </div>

        <div className="rounded-2xl border border-[#DFDDD4] dark:border-[#213F45] bg-white dark:bg-[#102326] p-5">
          <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
            <div>
              <p className="text-xs font-mono-tabular text-[#64787B] dark:text-[#9EB0B3]">
                {selectedAsset.readableId}
                {selectedAsset.assetTag ? ` · Tag: ${selectedAsset.assetTag}` : ''} · {selectedAsset.category}
              </p>
              <h1 className="text-xl sm:text-2xl font-bold mt-1 text-[#091819] dark:text-[#ECEAE2]">
                {selectedAsset.name}
              </h1>
              <p className="text-sm text-[#526568] dark:text-[#9EB0B3] mt-1">
                {[selectedAsset.manufacturer, selectedAsset.model].filter(Boolean).join(' ') || 'Manufacturer/Model not yet recorded'}
                {selectedAsset.stationName ? ` · Station: ${selectedAsset.stationName}` : ''}
              </p>
            </div>
            <div className="flex flex-col sm:items-end gap-2">
              <StatusLabel status={selectedAsset.status} />
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => onCreateIncidentForAsset(selectedAsset.id)}
                  className="min-h-[40px] px-3 rounded-xl bg-[#D8A842] text-[#091819] text-xs font-semibold"
                >
                  Log Issue
                </button>
                <button
                  type="button"
                  onClick={() => onCreateWorkOrderForAsset(selectedAsset.id)}
                  className="min-h-[40px] px-3 rounded-xl border border-[#36A9E1] text-[#36A9E1] text-xs font-semibold"
                >
                  New Work Order
                </button>
              </div>
            </div>
          </div>

          {/* Hardware & Network Grid */}
          <div className="mt-6 grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-4 pt-5 border-t border-[#DFDDD4] dark:border-[#213F45]">
            <div>
              <p className="text-xs text-[#64787B] dark:text-[#9EB0B3]">Serial Number</p>
              <p className="text-sm font-mono-tabular font-semibold mt-0.5">{selectedAsset.serialNumber || '—'}</p>
            </div>
            <div>
              <p className="text-xs text-[#64787B] dark:text-[#9EB0B3]">Physical Location</p>
              <p className="text-sm font-semibold mt-0.5">{selectedAsset.location || '—'}</p>
            </div>
            <div>
              <p className="text-xs text-[#64787B] dark:text-[#9EB0B3]">Operating System</p>
              <p className="text-sm font-semibold mt-0.5">{selectedAsset.operatingSystem || '—'}</p>
            </div>
            <div>
              <p className="text-xs text-[#64787B] dark:text-[#9EB0B3]">Firmware / Software</p>
              <p className="text-sm font-mono-tabular font-semibold mt-0.5">
                {[selectedAsset.firmwareVersion, selectedAsset.softwareVersion].filter(Boolean).join(' / ') || '—'}
              </p>
            </div>
            <div>
              <p className="text-xs text-[#64787B] dark:text-[#9EB0B3]">IP / MAC Address</p>
              <p className="text-sm font-mono-tabular font-semibold mt-0.5">
                {[selectedAsset.ipAddress, selectedAsset.macAddress].filter(Boolean).join(' · ') || '—'}
              </p>
            </div>
            <div>
              <p className="text-xs text-[#64787B] dark:text-[#9EB0B3]">Warranty Expiry</p>
              <p className="text-sm font-mono-tabular font-semibold mt-0.5">{selectedAsset.warrantyExpiry || '—'}</p>
            </div>
          </div>

          {(selectedAsset.specs || selectedAsset.notes) && (
            <div className="mt-5 pt-5 border-t border-[#DFDDD4] dark:border-[#213F45] grid grid-cols-1 md:grid-cols-2 gap-4">
              {selectedAsset.specs && (
                <div>
                  <p className="text-xs font-semibold text-[#64787B] dark:text-[#9EB0B3] mb-1">Technical Specs</p>
                  <p className="text-sm whitespace-pre-wrap">{selectedAsset.specs}</p>
                </div>
              )}
              {selectedAsset.notes && (
                <div>
                  <p className="text-xs font-semibold text-[#64787B] dark:text-[#9EB0B3] mb-1">Operational Notes</p>
                  <p className="text-sm whitespace-pre-wrap">{selectedAsset.notes}</p>
                </div>
              )}
            </div>
          )}

          {selectedAsset.photos.length > 0 && (
            <div className="mt-5 pt-5 border-t border-[#DFDDD4] dark:border-[#213F45]">
              <p className="text-xs font-semibold text-[#64787B] dark:text-[#9EB0B3] mb-2">
                Equipment Photos ({selectedAsset.photos.length})
              </p>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                {selectedAsset.photos.map((photo) => (
                  <img
                    key={photo.id}
                    src={photo.dataUrl}
                    alt={photo.name}
                    className="w-full h-32 object-cover rounded-xl border border-[#DFDDD4] dark:border-[#213F45]"
                  />
                ))}
              </div>
            </div>
          )}

          <div className="mt-6 pt-4 border-t border-[#DFDDD4] dark:border-[#213F45] flex justify-end">
            <button
              type="button"
              onClick={() => toggleArchiveAsset(selectedAsset.id)}
              className="min-h-[40px] px-3 rounded-xl text-xs font-semibold text-[#64787B] dark:text-[#9EB0B3] hover:text-rose-500 inline-flex items-center gap-1.5"
            >
              <Archive className="w-4 h-4" />
              <span>{selectedAsset.archived ? 'Unarchive Asset' : 'Retire / Archive Asset'}</span>
            </button>
          </div>
        </div>

        {/* Station Siblings & History */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <section className="rounded-2xl border border-[#DFDDD4] dark:border-[#213F45] bg-white dark:bg-[#102326] p-5">
            <h2 className="text-base font-bold mb-3">
              Incident History ({assetIncidents.length})
            </h2>
            {assetIncidents.length === 0 ? (
              <p className="text-sm text-[#64787B] dark:text-[#9EB0B3]">No incidents recorded for this asset.</p>
            ) : (
              <div className="divide-y divide-[#DFDDD4] dark:divide-[#213F45]">
                {assetIncidents.map((inc) => (
                  <button
                    key={inc.id}
                    type="button"
                    onClick={() => navigateToIncident(inc.id)}
                    className="w-full py-3 flex items-center justify-between text-left"
                  >
                    <div>
                      <p className="text-sm font-semibold">{inc.title}</p>
                      <p className="text-xs text-[#64787B] dark:text-[#9EB0B3] font-mono-tabular">
                        {inc.readableId} · {formatDateTime(inc.reportedAt, db.settings.timeZone, db.settings.dateFormat)}
                      </p>
                    </div>
                    <StatusLabel status={inc.status} />
                  </button>
                ))}
              </div>
            )}
          </section>

          <section className="rounded-2xl border border-[#DFDDD4] dark:border-[#213F45] bg-white dark:bg-[#102326] p-5">
            <h2 className="text-base font-bold mb-3">
              Work Order History ({assetWOs.length})
            </h2>
            {assetWOs.length === 0 ? (
              <p className="text-sm text-[#64787B] dark:text-[#9EB0B3]">No work orders recorded for this asset.</p>
            ) : (
              <div className="divide-y divide-[#DFDDD4] dark:divide-[#213F45]">
                {assetWOs.map((wo) => (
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

          {stationPeers.length > 0 && (
            <section className="rounded-2xl border border-[#DFDDD4] dark:border-[#213F45] bg-white dark:bg-[#102326] p-5">
              <h2 className="text-base font-bold mb-3">
                Co-Located in {selectedAsset.stationName} ({stationPeers.length})
              </h2>
              <div className="divide-y divide-[#DFDDD4] dark:divide-[#213F45]">
                {stationPeers.map((peer) => (
                  <button
                    key={peer.id}
                    type="button"
                    onClick={() => setSelectedAssetId(peer.id)}
                    className="w-full py-2.5 flex items-center justify-between text-left"
                  >
                    <div>
                      <p className="text-sm font-semibold">{peer.name}</p>
                      <p className="text-xs text-[#64787B] dark:text-[#9EB0B3] font-mono-tabular">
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
            <section className="rounded-2xl border border-[#DFDDD4] dark:border-[#213F45] bg-white dark:bg-[#102326] p-5">
              <h2 className="text-base font-bold mb-3">
                Maintenance Schedules ({assetMaintenance.length})
              </h2>
              <div className="divide-y divide-[#DFDDD4] dark:divide-[#213F45]">
                {assetMaintenance.map((m) => (
                  <div key={m.id} className="py-2.5 flex items-center justify-between">
                    <div>
                      <p className="text-sm font-semibold">{m.maintenanceType}</p>
                      <p className="text-xs text-[#64787B] dark:text-[#9EB0B3]">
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
        <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold text-[#091819] dark:text-[#ECEAE2]">
            Equipment Inventory
          </h1>
          <p className="text-xs text-[#64787B] dark:text-[#9EB0B3] tabular-nums">
            {filteredAssets.length} assets shown · Physical audit & station hierarchy
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={handleExportInventoryPdf}
            className="min-h-[44px] px-3.5 rounded-xl border border-[#DFDDD4] dark:border-[#213F45] bg-white dark:bg-[#102326] text-xs sm:text-sm font-semibold inline-flex items-center gap-1.5"
          >
            <FileText className="w-4 h-4 text-[#36A9E1]" />
            <span>Audit PDF</span>
          </button>
          <button
            type="button"
            onClick={() => openBlankForm()}
            className="min-h-[44px] px-4 rounded-xl bg-[#D8A842] text-[#091819] text-xs sm:text-sm font-semibold inline-flex items-center gap-1.5 hover:bg-[#e3b859]"
          >
            <Plus className="w-4 h-4" />
            <span>Register Asset</span>
          </button>
        </div>
      </div>

      {/* Discovery Quick-Template Strip */}
      <div className="rounded-2xl border border-[#DFDDD4] dark:border-[#213F45] bg-white dark:bg-[#102326] p-3.5">
        <p className="text-xs font-semibold text-[#64787B] dark:text-[#9EB0B3] mb-2">
          Quick Discovery Templates (fill serial/model onsite)
        </p>
        <div className="flex flex-wrap gap-2">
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
              className="min-h-[38px] px-3 py-1.5 rounded-xl border border-[#DFDDD4] dark:border-[#213F45] bg-[#F6F5F0] dark:bg-[#091819] text-xs font-semibold hover:border-[#D8A842] transition-colors whitespace-nowrap"
            >
              + {tpl.label}
            </button>
          ))}
        </div>
      </div>

      {/* Search & Filters */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="relative">
          <Search className="w-4 h-4 text-[#64787B] absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search ID, name, serial, brand..."
            aria-label="Search assets"
            className="w-full min-h-[44px] pl-9 pr-3 rounded-xl border border-[#DFDDD4] dark:border-[#213F45] bg-white dark:bg-[#102326] text-sm focus:outline-none focus:ring-2 focus:ring-[#D8A842]"
          />
        </div>

        <select
          aria-label="Filter by category"
          value={categoryFilter}
          onChange={(e) => setCategoryFilter(e.target.value)}
          className="min-h-[44px] px-3 rounded-xl border border-[#DFDDD4] dark:border-[#213F45] bg-white dark:bg-[#102326] text-sm"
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
          className="min-h-[44px] px-3 rounded-xl border border-[#DFDDD4] dark:border-[#213F45] bg-white dark:bg-[#102326] text-sm"
        >
          <option value="ALL">All Statuses</option>
          {ASSET_STATUSES.map((s) => (
            <option key={s} value={s}>
              {s}
            </option>
          ))}
        </select>

        <div className="flex gap-2">
          <button
            type="button"
            onClick={() => setGroupByStation((v) => !v)}
            className={`flex-1 min-h-[44px] px-3 rounded-xl border text-xs font-semibold inline-flex items-center justify-center gap-1.5 ${
              groupByStation
                ? 'bg-[#D8A842] text-[#091819] border-[#D8A842]'
                : 'border-[#DFDDD4] dark:border-[#213F45] bg-white dark:bg-[#102326]'
            }`}
          >
            <Layers className="w-4 h-4" />
            <span>By Station</span>
          </button>
          <button
            type="button"
            onClick={() => setShowArchived((v) => !v)}
            className={`min-h-[44px] px-3 rounded-xl border text-xs font-semibold ${
              showArchived
                ? 'border-[#36A9E1] text-[#36A9E1] bg-white dark:bg-[#102326]'
                : 'border-[#DFDDD4] dark:border-[#213F45] bg-white dark:bg-[#102326] text-[#64787B] dark:text-[#9EB0B3]'
            }`}
          >
            {showArchived ? 'Archived On' : 'Archived Off'}
          </button>
        </div>
      </div>

      {/* Asset List */}
      {filteredAssets.length === 0 ? (
        <div className="rounded-2xl border border-[#DFDDD4] dark:border-[#213F45] bg-white dark:bg-[#102326] p-10 text-center">
          <Wrench className="w-8 h-8 text-[#D8A842] mx-auto mb-3" />
          <h2 className="text-base font-bold">No matching equipment records</h2>
          <p className="text-sm text-[#64787B] dark:text-[#9EB0B3] mt-1 max-w-md mx-auto">
            Register physical hardware as you inspect each racing sim PC, wheel/pedal set, VR rig, 4D theater system, or laser tag unit.
          </p>
          <button
            type="button"
            onClick={() => openBlankForm()}
            className="mt-4 min-h-[44px] px-5 rounded-xl bg-[#D8A842] text-[#091819] text-sm font-semibold"
          >
            Register First Asset
          </button>
        </div>
      ) : groupByStation ? (
        <div className="space-y-4">
          {groupedStations.map(([station, items]) => (
            <div
              key={station}
              className="rounded-2xl border border-[#DFDDD4] dark:border-[#213F45] bg-white dark:bg-[#102326] overflow-hidden"
            >
              <div className="px-4 py-3 border-b border-[#DFDDD4] dark:border-[#213F45] flex items-center justify-between bg-[#F6F5F0]/60 dark:bg-[#0C1D20]">
                <h2 className="text-sm font-bold">{station}</h2>
                <span className="text-xs text-[#64787B] dark:text-[#9EB0B3] tabular-nums">
                  {items.length} assets
                </span>
              </div>
              <div className="divide-y divide-[#DFDDD4] dark:divide-[#213F45]">
                {items.map((asset) => (
                  <button
                    key={asset.id}
                    type="button"
                    onClick={() => setSelectedAssetId(asset.id)}
                    className="w-full min-h-[60px] px-4 py-3 flex items-center justify-between gap-3 text-left hover:bg-black/[0.02] dark:hover:bg-white/[0.02]"
                  >
                    <div className="min-w-0">
                      <p className="text-sm font-semibold truncate">{asset.name}</p>
                      <p className="text-xs text-[#64787B] dark:text-[#9EB0B3] font-mono-tabular truncate">
                        {asset.readableId} · {asset.category}
                        {asset.manufacturer ? ` · ${asset.manufacturer}` : ''}
                        {asset.serialNumber ? ` · S/N ${asset.serialNumber}` : ''}
                      </p>
                    </div>
                    <StatusLabel status={asset.status} />
                  </button>
                ))}
              </div>
            </div>
          ))}
        </div>
      ) : (
        <div className="rounded-2xl border border-[#DFDDD4] dark:border-[#213F45] bg-white dark:bg-[#102326] divide-y divide-[#DFDDD4] dark:divide-[#213F45]">
          {filteredAssets.map((asset) => (
            <button
              key={asset.id}
              type="button"
              onClick={() => setSelectedAssetId(asset.id)}
              className="w-full min-h-[64px] px-4 py-3 flex items-center justify-between gap-3 text-left hover:bg-black/[0.02] dark:hover:bg-white/[0.02]"
            >
              <div className="min-w-0">
                <p className="text-sm font-semibold text-[#091819] dark:text-[#ECEAE2] truncate">
                  {asset.name}
                </p>
                <p className="text-xs text-[#64787B] dark:text-[#9EB0B3] mt-0.5 font-mono-tabular truncate">
                  {asset.readableId} · {asset.category}
                  {asset.stationName ? ` · ${asset.stationName}` : ''}
                  {asset.serialNumber ? ` · S/N: ${asset.serialNumber}` : ''}
                </p>
              </div>
              <StatusLabel status={asset.status} />
            </button>
          ))}
        </div>
      )}
        </div>
      )}

      {qrAsset && <QRDisplayModal asset={qrAsset} onClose={() => setQrAsset(null)} />}

      {/* Add / Edit Asset Modal */}
      {showForm && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/75 backdrop-blur-sm sm:p-4">
          <div className="w-full sm:max-w-2xl max-h-[92vh] rounded-t-3xl sm:rounded-2xl bg-white dark:bg-[#102326] border border-[#DFDDD4] dark:border-[#213F45] flex flex-col overflow-hidden shadow-2xl">
            <div className="px-5 py-4 border-b border-[#DFDDD4] dark:border-[#213F45] flex items-center justify-between">
              <h2 className="text-base font-bold">
                {editingAsset ? `Edit ${editingAsset.readableId}` : 'Register Physical Asset'}
              </h2>
              <button
                type="button"
                onClick={() => setShowForm(false)}
                aria-label="Close asset form"
                className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-[#64787B] dark:text-[#9EB0B3]"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveAsset} className="flex-1 overflow-y-auto p-5 space-y-4">
              {formError && (
                <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/30 text-xs font-semibold text-rose-500">
                  {formError}
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold mb-1">Asset Name *</label>
                  <input
                    type="text"
                    required
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="e.g. Sim Racing PC 01"
                    className="w-full min-h-[44px] px-3 rounded-xl border border-[#DFDDD4] dark:border-[#213F45] bg-[#F6F5F0] dark:bg-[#091819] text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold mb-1">Category *</label>
                  <select
                    value={category}
                    onChange={(e) => setCategory(e.target.value as AssetCategory)}
                    className="w-full min-h-[44px] px-3 rounded-xl border border-[#DFDDD4] dark:border-[#213F45] bg-[#F6F5F0] dark:bg-[#091819] text-sm"
                  >
                    {ASSET_CATEGORIES.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold mb-1">Operational Status</label>
                  <select
                    value={status}
                    onChange={(e) => setStatus(e.target.value as AssetStatus)}
                    className="w-full min-h-[44px] px-3 rounded-xl border border-[#DFDDD4] dark:border-[#213F45] bg-[#F6F5F0] dark:bg-[#091819] text-sm"
                  >
                    {ASSET_STATUSES.map((s) => (
                      <option key={s} value={s}>
                        {s}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold mb-1">Station / System Group</label>
                  <input
                    type="text"
                    value={stationName}
                    onChange={(e) => setStationName(e.target.value)}
                    placeholder="e.g. Sim Station 01"
                    className="w-full min-h-[44px] px-3 rounded-xl border border-[#DFDDD4] dark:border-[#213F45] bg-[#F6F5F0] dark:bg-[#091819] text-sm"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold mb-1">Manufacturer</label>
                  <input
                    type="text"
                    value={manufacturer}
                    onChange={(e) => setManufacturer(e.target.value)}
                    placeholder="e.g. Heusinkveld, Simucube, Meta"
                    className="w-full min-h-[44px] px-3 rounded-xl border border-[#DFDDD4] dark:border-[#213F45] bg-[#F6F5F0] dark:bg-[#091819] text-sm"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold mb-1">Model</label>
                  <input
                    type="text"
                    value={model}
                    onChange={(e) => setModel(e.target.value)}
                    placeholder="e.g. Ultimate+ 3-Pedal"
                    className="w-full min-h-[44px] px-3 rounded-xl border border-[#DFDDD4] dark:border-[#213F45] bg-[#F6F5F0] dark:bg-[#091819] text-sm"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold mb-1">Serial Number</label>
                  <input
                    type="text"
                    value={serialNumber}
                    onChange={(e) => setSerialNumber(e.target.value)}
                    placeholder="Verified serial number"
                    className="w-full min-h-[44px] px-3 rounded-xl border border-[#DFDDD4] dark:border-[#213F45] bg-[#F6F5F0] dark:bg-[#091819] text-sm font-mono"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold mb-1">Asset Tag / Floor Location</label>
                  <div className="grid grid-cols-2 gap-2">
                    <input
                      type="text"
                      value={assetTag}
                      onChange={(e) => setAssetTag(e.target.value)}
                      placeholder="Tag #"
                      className="w-full min-h-[44px] px-3 rounded-xl border border-[#DFDDD4] dark:border-[#213F45] bg-[#F6F5F0] dark:bg-[#091819] text-sm"
                    />
                    <input
                      type="text"
                      value={location}
                      onChange={(e) => setLocation(e.target.value)}
                      placeholder="Bay / Floor"
                      className="w-full min-h-[44px] px-3 rounded-xl border border-[#DFDDD4] dark:border-[#213F45] bg-[#F6F5F0] dark:bg-[#091819] text-sm"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold mb-1">OS / Software Version</label>
                  <input
                    type="text"
                    value={operatingSystem}
                    onChange={(e) => setOperatingSystem(e.target.value)}
                    placeholder="e.g. Windows 11 Pro 24H2"
                    className="w-full min-h-[44px] px-3 rounded-xl border border-[#DFDDD4] dark:border-[#213F45] bg-[#F6F5F0] dark:bg-[#091819] text-sm"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold mb-1">Firmware / App Version</label>
                  <div className="grid grid-cols-2 gap-2">
                    <input
                      type="text"
                      value={firmwareVersion}
                      onChange={(e) => setFirmwareVersion(e.target.value)}
                      placeholder="Firmware"
                      className="w-full min-h-[44px] px-3 rounded-xl border border-[#DFDDD4] dark:border-[#213F45] bg-[#F6F5F0] dark:bg-[#091819] text-sm"
                    />
                    <input
                      type="text"
                      value={softwareVersion}
                      onChange={(e) => setSoftwareVersion(e.target.value)}
                      placeholder="Software"
                      className="w-full min-h-[44px] px-3 rounded-xl border border-[#DFDDD4] dark:border-[#213F45] bg-[#F6F5F0] dark:bg-[#091819] text-sm"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold mb-1">IP / MAC Address</label>
                  <div className="grid grid-cols-2 gap-2">
                    <input
                      type="text"
                      value={ipAddress}
                      onChange={(e) => setIpAddress(e.target.value)}
                      placeholder="192.168.x.x"
                      className="w-full min-h-[44px] px-3 rounded-xl border border-[#DFDDD4] dark:border-[#213F45] bg-[#F6F5F0] dark:bg-[#091819] text-sm font-mono"
                    />
                    <input
                      type="text"
                      value={macAddress}
                      onChange={(e) => setMacAddress(e.target.value)}
                      placeholder="MAC"
                      className="w-full min-h-[44px] px-3 rounded-xl border border-[#DFDDD4] dark:border-[#213F45] bg-[#F6F5F0] dark:bg-[#091819] text-sm font-mono"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold mb-1">Warranty Expiry</label>
                  <input
                    type="date"
                    value={warrantyExpiry}
                    onChange={(e) => setWarrantyExpiry(e.target.value)}
                    className="w-full min-h-[44px] px-3 rounded-xl border border-[#DFDDD4] dark:border-[#213F45] bg-[#F6F5F0] dark:bg-[#091819] text-sm"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold mb-1">Hardware Specs</label>
                <textarea
                  rows={2}
                  value={specs}
                  onChange={(e) => setSpecs(e.target.value)}
                  placeholder="CPU, GPU, RAM, storage, USB controller details..."
                  className="w-full p-3 rounded-xl border border-[#DFDDD4] dark:border-[#213F45] bg-[#F6F5F0] dark:bg-[#091819] text-sm"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold mb-1">Operational Notes</label>
                <textarea
                  rows={2}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Discovery observations, cable routing, USB hub status..."
                  className="w-full p-3 rounded-xl border border-[#DFDDD4] dark:border-[#213F45] bg-[#F6F5F0] dark:bg-[#091819] text-sm"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold mb-1.5">Photos</label>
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
                          className="w-16 h-16 object-cover rounded-lg border border-[#213F45]"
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

              <div className="pt-3 border-t border-[#DFDDD4] dark:border-[#213F45] flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowForm(false)}
                  className="min-h-[44px] px-4 rounded-xl border border-[#DFDDD4] dark:border-[#213F45] text-sm font-medium"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="min-h-[44px] px-5 rounded-xl bg-[#D8A842] text-[#091819] text-sm font-semibold hover:bg-[#e3b859]"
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
