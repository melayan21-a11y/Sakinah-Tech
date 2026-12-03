import type {Asset, PortalAssetSummary, Station} from '../types/ops';

export interface StationAssetGroup {
  key: string;
  label: string;
  assets: Asset[];
}

export interface StationAssetGrouping {
  scopedAssets: Asset[];
  stationsList: StationAssetGroup[];
  unassignedAssets: Asset[];
}

export interface PortalStationGroup {
  key: string;
  label: string;
  assets: PortalAssetSummary[];
}

export interface PortalStationGrouping {
  allAssets: PortalAssetSummary[];
  stationsList: PortalStationGroup[];
  otherAssets: PortalAssetSummary[];
}

export function formatAssetOptionLabel(asset: Asset): string {
  const modelPart = asset.model?.trim() ? ` (${asset.model.trim()})` : '';
  return `${asset.name} — ${asset.category}${modelPart} · ${asset.readableId}`;
}

export function formatPortalAssetOptionLabel(asset: PortalAssetSummary): string {
  return asset.category?.trim()
    ? `${asset.name} (${asset.category.trim()})`
    : asset.name;
}

export function getPortalAssetStationLabel(
  assets: PortalAssetSummary[],
  assetId: string
): string {
  if (!assetId) return '';
  const found = assets.find((a) => a.id === assetId);
  if (!found) return '';
  return (found.stationName || '').trim() || (found.location || '').trim();
}

export function resolvePortalStationKeyForAsset(
  assets: PortalAssetSummary[],
  targetAssetId: string
): string {
  if (!targetAssetId) return 'ALL';
  const found = assets.find((a) => a.id === targetAssetId);
  if (!found) return 'ALL';
  const trimmedName = (found.stationName || '').trim();
  return trimmedName ? `name:${trimmedName.toLowerCase()}` : 'UNASSIGNED';
}

export function buildPortalStationGroups(
  assets: PortalAssetSummary[]
): PortalStationGrouping {
  const allAssets = [...assets].sort((a, b) => a.name.localeCompare(b.name));
  const groupsMap = new Map<string, PortalStationGroup>();
  const otherAssets: PortalAssetSummary[] = [];

  for (const a of allAssets) {
    const trimmedName = (a.stationName || '').trim();
    if (trimmedName) {
      const key = `name:${trimmedName.toLowerCase()}`;
      if (!groupsMap.has(key)) {
        groupsMap.set(key, {key, label: trimmedName, assets: []});
      }
      groupsMap.get(key)!.assets.push(a);
    } else {
      otherAssets.push(a);
    }
  }

  const stationsList = Array.from(groupsMap.values()).sort((a, b) =>
    a.label.localeCompare(b.label)
  );

  return {allAssets, stationsList, otherAssets};
}

export function getAssetStationLabel(
  asset: Asset | undefined,
  stations: Station[] | undefined
): string {
  if (!asset) return '';
  if (asset.stationId && stations) {
    const matched = stations.find((s) => !s.archived && s.id === asset.stationId);
    if (matched?.name?.trim()) return matched.name.trim();
  }
  return (asset.stationName || '').trim();
}

export function resolveStationKeyForAsset(
  assets: Asset[],
  stations: Station[] | undefined,
  targetAssetId: string,
  scopeClientId?: string
): string {
  if (!targetAssetId) return 'ALL';
  const found = assets.find((a) => a.id === targetAssetId);
  if (!found) return 'ALL';
  const clientMatchId = scopeClientId ?? (found.clientId || '');
  const clientStations = (stations || []).filter(
    (s) => !s.archived && (!clientMatchId || s.clientId === clientMatchId)
  );
  if (found.stationId && clientStations.some((s) => s.id === found.stationId)) {
    return found.stationId;
  }
  const trimmedName = (found.stationName || '').trim();
  if (trimmedName) {
    const matched = clientStations.find(
      (s) => s.name.trim().toLowerCase() === trimmedName.toLowerCase()
    );
    return matched ? matched.id : `name:${trimmedName.toLowerCase()}`;
  }
  return 'UNASSIGNED';
}

export function buildStationAssetGroups(
  assets: Asset[],
  stations: Station[] | undefined,
  scopeClientId?: string
): StationAssetGrouping {
  const scopedAssets = assets
    .filter((a) => !a.archived && (!scopeClientId || a.clientId === scopeClientId))
    .sort((a, b) => a.name.localeCompare(b.name));

  const scopedStations = (stations || []).filter(
    (s) => !s.archived && (!scopeClientId || s.clientId === scopeClientId)
  );

  const groupsMap = new Map<string, StationAssetGroup>();
  const nameToKey = new Map<string, string>();

  for (const st of scopedStations) {
    groupsMap.set(st.id, {key: st.id, label: st.name, assets: []});
    const norm = st.name.trim().toLowerCase();
    if (norm && !nameToKey.has(norm)) {
      nameToKey.set(norm, st.id);
    }
  }

  const unassignedAssets: Asset[] = [];

  for (const a of scopedAssets) {
    let targetKey = '';
    if (a.stationId && groupsMap.has(a.stationId)) {
      targetKey = a.stationId;
    } else if (a.stationName?.trim()) {
      const norm = a.stationName.trim().toLowerCase();
      targetKey = nameToKey.get(norm) || `name:${norm}`;
      if (!groupsMap.has(targetKey)) {
        groupsMap.set(targetKey, {key: targetKey, label: a.stationName.trim(), assets: []});
        nameToKey.set(norm, targetKey);
      }
    }

    if (targetKey && groupsMap.has(targetKey)) {
      groupsMap.get(targetKey)!.assets.push(a);
    } else {
      unassignedAssets.push(a);
    }
  }

  const stationsList = Array.from(groupsMap.values()).sort((a, b) =>
    a.label.localeCompare(b.label)
  );

  return {scopedAssets, stationsList, unassignedAssets};
}
