import React, {useMemo} from 'react';
import type {Asset, Station} from '../types/ops';
import {
  buildStationAssetGroups,
  formatAssetOptionLabel,
  resolveStationKeyForAsset,
} from '../utils/stationGrouping';

interface GroupedAssetOptionsProps {
  assets: Asset[];
  stations: Station[] | undefined;
  clientId?: string;
}

export const GroupedAssetOptions: React.FC<GroupedAssetOptionsProps> = ({
  assets,
  stations,
  clientId,
}) => {
  const groups = useMemo(
    () => buildStationAssetGroups(assets, stations, clientId),
    [assets, stations, clientId]
  );

  if (groups.stationsList.length === 0) {
    return (
      <>
        {groups.scopedAssets.map((a) => (
          <option key={a.id} value={a.id}>
            {formatAssetOptionLabel(a)}
          </option>
        ))}
      </>
    );
  }

  return (
    <>
      {groups.stationsList
        .filter((grp) => grp.assets.length > 0)
        .map((grp) => (
          <optgroup key={grp.key} label={grp.label}>
            {grp.assets.map((a) => (
              <option key={a.id} value={a.id}>
                {formatAssetOptionLabel(a)}
              </option>
            ))}
          </optgroup>
        ))}
      {groups.unassignedAssets.length > 0 && (
        <optgroup label="Unassigned / No Station">
          {groups.unassignedAssets.map((a) => (
            <option key={a.id} value={a.id}>
              {formatAssetOptionLabel(a)}
            </option>
          ))}
        </optgroup>
      )}
    </>
  );
};

interface StationAssetSelectorProps {
  assets: Asset[];
  stations: Station[] | undefined;
  clientId?: string;
  stationKey: string;
  onStationKeyChange: (nextKey: string) => void;
  assetId: string;
  onAssetIdChange: (nextAssetId: string) => void;
  stationLabel?: string;
  assetLabel?: string;
  generalOptionLabel?: string;
  stationWholeOptionSuffix?: string;
  inputClassName?: string;
}

export const StationAssetSelector: React.FC<StationAssetSelectorProps> = ({
  assets,
  stations,
  clientId,
  stationKey,
  onStationKeyChange,
  assetId,
  onAssetIdChange,
  stationLabel = 'Station / Area',
  assetLabel = 'Affected Asset',
  generalOptionLabel = 'General / Multi-Asset',
  stationWholeOptionSuffix = 'General',
  inputClassName = 'w-full min-h-[44px] px-3 rounded-xl border border-app-border bg-app-bg text-sm',
}) => {
  const stationGroups = useMemo(
    () => buildStationAssetGroups(assets, stations, clientId),
    [assets, stations, clientId]
  );

  const filteredAssets = useMemo(() => {
    if (stationKey === 'ALL') return stationGroups.scopedAssets;
    if (stationKey === 'UNASSIGNED') return stationGroups.unassignedAssets;
    return stationGroups.stationsList.find((g) => g.key === stationKey)?.assets ?? [];
  }, [stationKey, stationGroups]);

  const handleStationChange = (nextKey: string) => {
    onStationKeyChange(nextKey);
    if (nextKey === 'ALL') return;
    const targetAssets =
      nextKey === 'UNASSIGNED'
        ? stationGroups.unassignedAssets
        : stationGroups.stationsList.find((g) => g.key === nextKey)?.assets ?? [];
    if (assetId && !targetAssets.some((a) => a.id === assetId)) {
      onAssetIdChange('');
    }
  };

  const handleAssetChange = (nextAssetId: string) => {
    onAssetIdChange(nextAssetId);
    if (nextAssetId && stationKey === 'ALL') {
      onStationKeyChange(
        resolveStationKeyForAsset(assets, stations, nextAssetId, clientId)
      );
    }
  };

  const selectedStationName =
    stationKey !== 'ALL' && stationKey !== 'UNASSIGNED'
      ? stationGroups.stationsList.find((g) => g.key === stationKey)?.label || 'Station'
      : '';

  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
      <div>
        <label className="block text-xs font-semibold mb-1">{stationLabel}</label>
        <select
          aria-label="Filter asset by station"
          value={stationKey}
          onChange={(e) => handleStationChange(e.target.value)}
          className={inputClassName}
        >
          <option value="ALL">All Stations ({stationGroups.scopedAssets.length})</option>
          {stationGroups.stationsList.map((grp) => (
            <option key={grp.key} value={grp.key}>
              {grp.label} ({grp.assets.length})
            </option>
          ))}
          {stationGroups.unassignedAssets.length > 0 && (
            <option value="UNASSIGNED">
              Unassigned / No Station ({stationGroups.unassignedAssets.length})
            </option>
          )}
        </select>
      </div>

      <div>
        <label className="block text-xs font-semibold mb-1">{assetLabel}</label>
        <select
          aria-label="Affected asset"
          value={assetId}
          onChange={(e) => handleAssetChange(e.target.value)}
          className={inputClassName}
        >
          <option value="">
            {selectedStationName
              ? `Entire ${selectedStationName} / ${stationWholeOptionSuffix}`
              : generalOptionLabel}
          </option>
          {stationKey === 'ALL' && stationGroups.stationsList.length > 0 ? (
            <>
              {stationGroups.stationsList
                .filter((grp) => grp.assets.length > 0)
                .map((grp) => (
                  <optgroup key={grp.key} label={grp.label}>
                    {grp.assets.map((a) => (
                      <option key={a.id} value={a.id}>
                        {formatAssetOptionLabel(a)}
                      </option>
                    ))}
                  </optgroup>
                ))}
              {stationGroups.unassignedAssets.length > 0 && (
                <optgroup label="Unassigned / No Station">
                  {stationGroups.unassignedAssets.map((a) => (
                    <option key={a.id} value={a.id}>
                      {formatAssetOptionLabel(a)}
                    </option>
                  ))}
                </optgroup>
              )}
            </>
          ) : (
            filteredAssets.map((a) => (
              <option key={a.id} value={a.id}>
                {formatAssetOptionLabel(a)}
              </option>
            ))
          )}
        </select>
      </div>
    </div>
  );
};
