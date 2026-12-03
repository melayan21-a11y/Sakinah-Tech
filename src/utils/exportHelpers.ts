import type {
  AppDatabasePayload,
  Asset,
  Incident,
  MaintenanceSchedule,
  WorkOrder,
} from '../types/ops';

export function formatDateTime(
  iso: string | undefined,
  timeZone = 'America/New_York',
  dateFormat: 'MM/DD/YYYY' | 'YYYY-MM-DD' = 'MM/DD/YYYY'
): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  try {
    const datePart =
      dateFormat === 'YYYY-MM-DD'
        ? d.toLocaleDateString('en-CA', {timeZone})
        : d.toLocaleDateString('en-US', {timeZone, month: '2-digit', day: '2-digit', year: 'numeric'});
    const timePart = d.toLocaleTimeString('en-US', {
      timeZone,
      hour: 'numeric',
      minute: '2-digit',
    });
    return `${datePart} ${timePart}`;
  } catch {
    return d.toLocaleString();
  }
}

export function formatDateOnly(
  iso: string | undefined,
  timeZone = 'America/New_York',
  dateFormat: 'MM/DD/YYYY' | 'YYYY-MM-DD' = 'MM/DD/YYYY'
): string {
  if (!iso) return '—';
  const d = new Date(iso.length === 10 ? `${iso}T12:00:00` : iso);
  if (Number.isNaN(d.getTime())) return iso;
  try {
    return dateFormat === 'YYYY-MM-DD'
      ? d.toLocaleDateString('en-CA', {timeZone})
      : d.toLocaleDateString('en-US', {timeZone, month: '2-digit', day: '2-digit', year: 'numeric'});
  } catch {
    return iso;
  }
}

export async function compressImageFile(file: File, maxDimension = 1200): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Failed to read image file.'));
    reader.onload = () => {
      const result = reader.result as string;
      if (!file.type.startsWith('image/')) {
        resolve(result);
        return;
      }
      const img = new Image();
      img.onerror = () => resolve(result);
      img.onload = () => {
        const scale = Math.min(1, maxDimension / Math.max(img.width, img.height));
        const width = Math.round(img.width * scale);
        const height = Math.round(img.height * scale);
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(result);
          return;
        }
        ctx.drawImage(img, 0, 0, width, height);
        resolve(canvas.toDataURL('image/jpeg', 0.82));
      };
      img.src = result;
    };
    reader.readAsDataURL(file);
  });
}

function escapeCsvCell(value: unknown): string {
  const str = String(value ?? '');
  if (/[",\n\r]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function buildCsv(headers: string[], rows: Array<Array<unknown>>): string {
  const headerLine = headers.map(escapeCsvCell).join(',');
  const dataLines = rows.map((row) => row.map(escapeCsvCell).join(','));
  return [headerLine, ...dataLines].join('\n');
}

export function downloadTextFile(filename: string, content: string, mimeType = 'text/plain;charset=utf-8'): void {
  const blob = new Blob([content], {type: mimeType});
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function exportAssetsCsv(assets: Asset[]): void {
  const headers = [
    'Asset ID',
    'Asset Tag',
    'Name',
    'Category',
    'Status',
    'Station',
    'Location',
    'Manufacturer',
    'Model',
    'Serial Number',
    'OS',
    'Software Version',
    'Firmware Version',
    'IP Address',
    'MAC Address',
    'Warranty Expiry',
    'Notes',
  ];
  const rows = assets.map((a) => [
    a.readableId,
    a.assetTag,
    a.name,
    a.category,
    a.status,
    a.stationName,
    a.location,
    a.manufacturer,
    a.model,
    a.serialNumber,
    a.operatingSystem,
    a.softwareVersion,
    a.firmwareVersion,
    a.ipAddress,
    a.macAddress,
    a.warrantyExpiry,
    a.notes,
  ]);
  downloadTextFile(`sakinah-tech-assets-${new Date().toISOString().slice(0, 10)}.csv`, buildCsv(headers, rows), 'text/csv;charset=utf-8');
}

export function exportIncidentsCsv(incidents: Incident[]): void {
  const headers = [
    'Incident ID',
    'Title',
    'Severity',
    'Status',
    'Reported By',
    'Reported At',
    'Symptoms',
    'Diagnostic Findings',
    'Suspected Cause',
    'Confirmed Root Cause',
    'Confidence',
    'Resolution',
  ];
  const rows = incidents.map((i) => [
    i.readableId,
    i.title,
    i.severity,
    i.status,
    i.reportedBy,
    i.reportedAt,
    i.symptoms,
    i.diagnosticFindings,
    i.suspectedCause,
    i.confirmedRootCause,
    i.rootCauseConfidence,
    i.resolution,
  ]);
  downloadTextFile(`sakinah-tech-incidents-${new Date().toISOString().slice(0, 10)}.csv`, buildCsv(headers, rows), 'text/csv;charset=utf-8');
}

export function exportWorkOrdersCsv(workOrders: WorkOrder[]): void {
  const headers = [
    'Work Order ID',
    'Title',
    'Service Type',
    'Priority',
    'Status',
    'Technician',
    'Tracked Minutes',
    'Parts Used',
    'Final Resolution',
    'Completed At',
  ];
  const rows = workOrders.map((w) => [
    w.readableId,
    w.title,
    w.serviceType,
    w.priority,
    w.status,
    w.assignedTechnician,
    Math.round((w.accumulatedSeconds || 0) / 60),
    w.partsUsed,
    w.finalResolution,
    w.completedAt,
  ]);
  downloadTextFile(`sakinah-tech-work-orders-${new Date().toISOString().slice(0, 10)}.csv`, buildCsv(headers, rows), 'text/csv;charset=utf-8');
}

export function exportMaintenanceCsv(schedules: MaintenanceSchedule[]): void {
  const headers = ['Maintenance ID', 'Type', 'Frequency', 'Next Due', 'Last Completed', 'Status', 'Notes'];
  const rows = schedules.map((m) => [
    m.readableId,
    m.maintenanceType,
    m.frequency,
    m.nextDueDate,
    m.lastCompletedDate,
    m.status,
    m.technicianNotes,
  ]);
  downloadTextFile(`sakinah-tech-maintenance-${new Date().toISOString().slice(0, 10)}.csv`, buildCsv(headers, rows), 'text/csv;charset=utf-8');
}

export function exportFullJsonBackup(payload: AppDatabasePayload): void {
  const stamped: AppDatabasePayload = {
    ...payload,
    exportedAt: new Date().toISOString(),
  };
  downloadTextFile(
    `sakinah-tech-backup-${new Date().toISOString().slice(0, 10)}.json`,
    JSON.stringify(stamped, null, 2),
    'application/json;charset=utf-8'
  );
}
