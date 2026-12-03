import {jsPDF} from 'jspdf';
import QRCode from 'qrcode';
import type {
  AppSettings,
  Asset,
  Client,
  Incident,
  WorkOrder,
} from '../types/ops';
import {formatDuration} from './analytics';
import {formatDateTime} from './exportHelpers';

const NAVY: [number, number, number] = [9, 24, 25];
const SLATE: [number, number, number] = [35, 59, 85];
const GOLD: [number, number, number] = [216, 168, 66];
const AZURE: [number, number, number] = [54, 169, 225];
const INK: [number, number, number] = [18, 28, 34];
const MUTED: [number, number, number] = [92, 108, 114];
const BG_SOFT: [number, number, number] = [246, 245, 240];

function drawPdfHeader(
  doc: jsPDF,
  docType: string,
  docId: string,
  settings: AppSettings
): number {
  const pageWidth = doc.internal.pageSize.getWidth();
  // Header banner
  doc.setFillColor(...NAVY);
  doc.rect(0, 0, pageWidth, 28, 'F');

  // Gold accent bar
  doc.setFillColor(...GOLD);
  doc.rect(0, 28, pageWidth, 1.4, 'F');

  // Brand identity
  doc.setTextColor(236, 234, 226);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(14);
  doc.text('SAKINAH TECH', 14, 12.5);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(216, 168, 66);
  doc.text(`${settings.businessName || 'Sakinah Systems'}  |  Technology Operations Platform`, 14, 19);

  // Right document metadata
  doc.setTextColor(236, 234, 226);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.text(docId, pageWidth - 14, 12.5, {align: 'right'});

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(170, 184, 200);
  doc.text(`${docType}  |  ${formatDateTime(new Date().toISOString(), settings.timeZone, settings.dateFormat)}`, pageWidth - 14, 19, {
    align: 'right',
  });

  return 38;
}

function drawFooters(doc: jsPDF, settings: AppSettings): void {
  const totalPages = doc.getNumberOfPages();
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();

  for (let i = 1; i <= totalPages; i++) {
    doc.setPage(i);
    doc.setDrawColor(...GOLD);
    doc.setLineWidth(0.35);
    doc.line(14, pageHeight - 16, pageWidth - 14, pageHeight - 16);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(...MUTED);
    doc.text(
      `Technician: ${settings.technicianName || 'Authorized Technician'}  |  Sakinah Systems — Clarity through technology.`,
      14,
      pageHeight - 10
    );
    doc.text(`Page ${i} of ${totalPages}`, pageWidth - 14, pageHeight - 10, {align: 'right'});
  }
}

function ensureSpace(doc: jsPDF, y: number, needed: number, docType: string, docId: string, settings: AppSettings): number {
  const pageHeight = doc.internal.pageSize.getHeight();
  if (y + needed > pageHeight - 24) {
    doc.addPage();
    return drawPdfHeader(doc, docType, docId, settings);
  }
  return y;
}

function drawSectionHeading(
  doc: jsPDF,
  y: number,
  title: string,
  docType: string,
  docId: string,
  settings: AppSettings
): number {
  y = ensureSpace(doc, y, 14, docType, docId, settings);
  const pageWidth = doc.internal.pageSize.getWidth();
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10.5);
  doc.setTextColor(...SLATE);
  doc.text(title.toUpperCase(), 14, y);
  doc.setDrawColor(...AZURE);
  doc.setLineWidth(0.45);
  doc.line(14, y + 2, pageWidth - 14, y + 2);
  return y + 7.5;
}

function drawKeyValueGrid(
  doc: jsPDF,
  startY: number,
  pairs: Array<[string, string]>,
  docType: string,
  docId: string,
  settings: AppSettings
): number {
  let y = startY;
  const pageWidth = doc.internal.pageSize.getWidth();
  const colWidth = (pageWidth - 28) / 2;

  for (let i = 0; i < pairs.length; i += 2) {
    y = ensureSpace(doc, y, 11, docType, docId, settings);
    const left = pairs[i];
    const right = pairs[i + 1];

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8);
    doc.setTextColor(...MUTED);
    doc.text(left[0], 14, y);
    if (right) doc.text(right[0], 14 + colWidth + 4, y);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9.5);
    doc.setTextColor(...INK);
    doc.text(left[1] || '—', 14, y + 4.5, {maxWidth: colWidth - 4});
    if (right) doc.text(right[1] || '—', 14 + colWidth + 4, y + 4.5, {maxWidth: colWidth - 4});

    y += 11;
  }
  return y;
}

function drawWrappedBlock(
  doc: jsPDF,
  startY: number,
  label: string,
  text: string,
  docType: string,
  docId: string,
  settings: AppSettings
): number {
  const pageWidth = doc.internal.pageSize.getWidth();
  const safeText = text?.trim() || 'None recorded.';
  const lines = doc.splitTextToSize(safeText, pageWidth - 32) as string[];
  let y = ensureSpace(doc, startY, 12 + lines.length * 4.5, docType, docId, settings);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.setTextColor(...SLATE);
  doc.text(label, 14, y);
  y += 4.5;

  doc.setFillColor(...BG_SOFT);
  const boxHeight = Math.max(9, lines.length * 4.5 + 4);
  doc.roundedRect(14, y - 3, pageWidth - 28, boxHeight, 1.5, 1.5, 'F');

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.setTextColor(...INK);
  doc.text(lines, 16, y + 1.5);
  return y + boxHeight + 3.5;
}

export function generateWorkOrderPdf(
  wo: WorkOrder,
  client: Client | undefined,
  asset: Asset | undefined,
  settings: AppSettings,
  includeInternalNotes: boolean,
  linkedIncidents: Incident[] = [],
  allAssets: Asset[] = []
): Blob {
  const doc = new jsPDF({unit: 'mm', format: 'letter'});
  const docType = includeInternalNotes ? 'Work Order Report (Internal)' : 'Client Service Work Order';
  let y = drawPdfHeader(doc, docType, wo.readableId, settings);

  y = drawSectionHeading(doc, y, 'Client & Assignment', docType, wo.readableId, settings);
  y = drawKeyValueGrid(
    doc,
    y,
    [
      ['Client', client?.businessName || 'Unassigned'],
      ['Location', [client?.city, client?.state, client?.country].filter(Boolean).join(', ') || '—'],
      ['Work Order Title', wo.title],
      ['Status / Priority', `${wo.status} · ${wo.priority}`],
      ['Service Type', wo.serviceType],
      ['Assigned Technician', wo.assignedTechnician || settings.technicianName],
      ['Tracked Labor Duration', wo.accumulatedSeconds > 0 ? formatDuration(wo.accumulatedSeconds) : '00:00:00'],
      ['Completion Timestamp', wo.completedAt ? formatDateTime(wo.completedAt, settings.timeZone, settings.dateFormat) : 'In Progress / Not Completed'],
    ],
    docType,
    wo.readableId,
    settings
  );

  y = drawSectionHeading(doc, y, 'Equipment Details', docType, wo.readableId, settings);
  y = drawKeyValueGrid(
    doc,
    y,
    [
      ['Asset ID / Tag', asset ? `${asset.readableId}${asset.assetTag ? ` (${asset.assetTag})` : ''}` : 'General / Multi-Asset'],
      ['Asset Name', asset?.name || '—'],
      ['Manufacturer / Model', asset ? [asset.manufacturer, asset.model].filter(Boolean).join(' ') || '—' : '—'],
      ['Serial Number', asset?.serialNumber || 'Not recorded'],
      ['Station / Location', asset ? [asset.stationName, asset.location].filter(Boolean).join(' · ') || '—' : '—'],
      ['Category', asset?.category || '—'],
    ],
    docType,
    wo.readableId,
    settings
  );

  if (linkedIncidents.length > 0) {
    y = drawSectionHeading(doc, y, `Linked Issues (${linkedIncidents.length})`, docType, wo.readableId, settings);
    for (const inc of linkedIncidents) {
      y = ensureSpace(doc, y, 14, docType, wo.readableId, settings);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(8.5);
      doc.setTextColor(...NAVY);
      doc.text(`${inc.readableId} — ${inc.title} [${inc.severity} · ${inc.status}]`, 14, y);
      y += 4;
      const details = [
        inc.resolution ? `Resolution: ${inc.resolution}` : '',
        inc.confirmedRootCause ? `Verified Root Cause: ${inc.confirmedRootCause}` : '',
      ]
        .filter(Boolean)
        .join(' | ');
      if (details) {
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(8.5);
        doc.setTextColor(...INK);
        const lines = doc.splitTextToSize(details, 180) as string[];
        doc.text(lines, 16, y);
        y += lines.length * 4 + 2;
      } else {
        y += 2;
      }
    }
  }

  const tasks = Array.isArray(wo.tasks) ? wo.tasks : [];
  if (tasks.length > 0) {
    y = drawSectionHeading(doc, y, `Work Order Tasks (${tasks.length})`, docType, wo.readableId, settings);
    for (const task of tasks) {
      y = ensureSpace(doc, y, 14, docType, wo.readableId, settings);
      const taskAsset = task.assetId ? allAssets.find((a) => a.id === task.assetId) : undefined;
      const taskInc = task.incidentId ? linkedIncidents.find((i) => i.id === task.incidentId) : undefined;
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(8.5);
      doc.setTextColor(...NAVY);
      doc.text(`[${task.status}] ${task.title}`, 14, y);
      y += 4;
      const meta = [
        taskAsset ? `Asset: ${taskAsset.readableId} (${taskAsset.name})` : '',
        taskInc ? `Issue: ${taskInc.readableId}` : '',
        task.notes ? `Notes: ${task.notes}` : '',
        task.resolutionNote ? `Resolution: ${task.resolutionNote}` : '',
      ]
        .filter(Boolean)
        .join(' | ');
      if (meta) {
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(8.5);
        doc.setTextColor(...INK);
        const lines = doc.splitTextToSize(meta, 180) as string[];
        doc.text(lines, 16, y);
        y += lines.length * 4 + 2.5;
      } else {
        y += 2;
      }
    }
  }

  y = drawSectionHeading(doc, y, 'Service & Resolution Documentation', docType, wo.readableId, settings);
  y = drawWrappedBlock(doc, y, 'Reported Problem', wo.reportedProblem || wo.description, docType, wo.readableId, settings);
  y = drawWrappedBlock(doc, y, 'Diagnostic Activities & Findings', wo.diagnosticActivitiesSummary, docType, wo.readableId, settings);
  y = drawWrappedBlock(doc, y, 'Actions Performed', wo.actionsPerformed, docType, wo.readableId, settings);
  y = drawWrappedBlock(doc, y, 'Parts Used', wo.partsUsed, docType, wo.readableId, settings);
  y = drawWrappedBlock(doc, y, 'Verification & Test Results', wo.testResults, docType, wo.readableId, settings);
  y = drawWrappedBlock(doc, y, 'Final Resolution', wo.finalResolution, docType, wo.readableId, settings);
  y = drawWrappedBlock(doc, y, 'Outstanding Recommendations', wo.outstandingRecommendations, docType, wo.readableId, settings);
  y = drawWrappedBlock(doc, y, 'Client-Facing Notes', wo.clientFacingNotes, docType, wo.readableId, settings);

  if (includeInternalNotes && wo.internalNotes.trim()) {
    y = drawWrappedBlock(doc, y, 'Internal Technician Notes (Confidential)', wo.internalNotes, docType, wo.readableId, settings);
  }

  if (wo.activities.length > 0) {
    y = drawSectionHeading(doc, y, `Chronological Activity Log (${wo.activities.length})`, docType, wo.readableId, settings);
    for (const act of wo.activities) {
      y = ensureSpace(doc, y, 16, docType, wo.readableId, settings);
      const actInc = act.incidentId ? linkedIncidents.find((i) => i.id === act.incidentId) : undefined;
      const actAsset = act.assetId ? allAssets.find((a) => a.id === act.assetId) : undefined;
      const tag = [actInc?.readableId, actAsset?.readableId].filter(Boolean).join(' · ');
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(8.5);
      doc.setTextColor(...NAVY);
      doc.text(
        `${act.readableId} · ${act.category}${tag ? ` · ${tag}` : ''} · ${formatDateTime(act.timestamp, settings.timeZone, settings.dateFormat)} (${act.durationMinutes} min)`,
        14,
        y
      );
      y += 4;
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8.5);
      doc.setTextColor(...INK);
      const summary = [act.description, act.observation ? `Obs: ${act.observation}` : '', act.result ? `Result: ${act.result}` : '']
        .filter(Boolean)
        .join(' | ');
      const lines = doc.splitTextToSize(summary || '—', 182) as string[];
      doc.text(lines, 16, y);
      y += lines.length * 4 + 3;
    }
  }

  drawFooters(doc, settings);
  return doc.output('blob');
}

export function generateIncidentPdf(
  incident: Incident,
  client: Client | undefined,
  asset: Asset | undefined,
  settings: AppSettings
): Blob {
  const doc = new jsPDF({unit: 'mm', format: 'letter'});
  const docType = 'Incident Investigation Report';
  let y = drawPdfHeader(doc, docType, incident.readableId, settings);

  y = drawSectionHeading(doc, y, 'Incident Summary', docType, incident.readableId, settings);
  y = drawKeyValueGrid(
    doc,
    y,
    [
      ['Client', client?.businessName || '—'],
      ['Affected Asset', asset ? `${asset.readableId} — ${asset.name}` : 'Pending Asset Assignment'],
      ['Incident Title', incident.title],
      ['Severity / Status', `${incident.severity} · ${incident.status}`],
      ['Reported By', incident.reportedBy || '—'],
      ['Reported At', formatDateTime(incident.reportedAt, settings.timeZone, settings.dateFormat)],
      ['Root-Cause Confidence', incident.rootCauseConfidence],
      ['Recovered At', incident.recoveredAt ? formatDateTime(incident.recoveredAt, settings.timeZone, settings.dateFormat) : 'Not yet recovered'],
    ],
    docType,
    incident.readableId,
    settings
  );

  y = drawSectionHeading(doc, y, 'Technical Analysis', docType, incident.readableId, settings);
  y = drawWrappedBlock(doc, y, 'Customer Impact & Description', `${incident.customerImpact ? `Impact: ${incident.customerImpact}\n` : ''}${incident.description}`, docType, incident.readableId, settings);
  y = drawWrappedBlock(doc, y, 'Observed Symptoms', incident.symptoms, docType, incident.readableId, settings);
  y = drawWrappedBlock(doc, y, 'Diagnostic Findings', incident.diagnosticFindings, docType, incident.readableId, settings);
  y = drawWrappedBlock(doc, y, 'Suspected Cause (Unconfirmed)', incident.suspectedCause, docType, incident.readableId, settings);
  y = drawWrappedBlock(doc, y, 'Confirmed Root Cause', incident.confirmedRootCause || 'Not yet confirmed.', docType, incident.readableId, settings);
  y = drawWrappedBlock(doc, y, 'Resolution & Closure Notes', [incident.resolution, incident.closureNotes].filter(Boolean).join('\n'), docType, incident.readableId, settings);

  if (incident.timeline.length > 0) {
    y = drawSectionHeading(doc, y, 'Incident Timeline', docType, incident.readableId, settings);
    for (const entry of incident.timeline) {
      y = ensureSpace(doc, y, 12, docType, incident.readableId, settings);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(8.5);
      doc.setTextColor(...SLATE);
      doc.text(
        `${formatDateTime(entry.timestamp, settings.timeZone, settings.dateFormat)} · ${entry.previousStatus ? `${entry.previousStatus} -> ${entry.newStatus}` : entry.newStatus} (${entry.actor})`,
        14,
        y
      );
      y += 4;
      doc.setFont('helvetica', 'normal');
      doc.setTextColor(...INK);
      const lines = doc.splitTextToSize(entry.notes || '—', 180) as string[];
      doc.text(lines, 16, y);
      y += lines.length * 4 + 3;
    }
  }

  drawFooters(doc, settings);
  return doc.output('blob');
}

export function generateInventoryAuditPdf(
  client: Client | undefined,
  assets: Asset[],
  settings: AppSettings
): Blob {
  const doc = new jsPDF({unit: 'mm', format: 'letter'});
  const docId = client?.readableId || 'INVENTORY';
  const docType = 'Equipment Discovery & Inventory Report';
  let y = drawPdfHeader(doc, docType, docId, settings);

  y = drawSectionHeading(
    doc,
    y,
    `${client?.businessName || 'All Clients'} — Registered Assets (${assets.length})`,
    docType,
    docId,
    settings
  );

  if (assets.length === 0) {
    y = drawWrappedBlock(doc, y, 'Inventory Status', 'No assets registered yet for this client.', docType, docId, settings);
  } else {
    for (const asset of assets) {
      y = ensureSpace(doc, y, 20, docType, docId, settings);
      doc.setFillColor(...BG_SOFT);
      doc.roundedRect(14, y - 3, 188, 16, 1.5, 1.5, 'F');
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(9.5);
      doc.setTextColor(...NAVY);
      doc.text(`${asset.readableId} — ${asset.name}`, 17, y + 2);
      doc.setFontSize(8.5);
      doc.setTextColor(...AZURE);
      doc.text(asset.status, 198, y + 2, {align: 'right'});

      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8);
      doc.setTextColor(...MUTED);
      const line2 = [
        asset.category,
        asset.stationName ? `Station: ${asset.stationName}` : '',
        [asset.manufacturer, asset.model].filter(Boolean).join(' '),
        asset.serialNumber ? `S/N: ${asset.serialNumber}` : 'S/N: Unrecorded',
      ]
        .filter(Boolean)
        .join('  ·  ');
      doc.text(line2, 17, y + 8, {maxWidth: 180});
      y += 19;
    }
  }

  drawFooters(doc, settings);
  return doc.output('blob');
}

export function generateMonthlySummaryPdf(
  client: Client | undefined,
  assets: Asset[],
  incidents: Incident[],
  workOrders: WorkOrder[],
  settings: AppSettings
): Blob {
  const doc = new jsPDF({unit: 'mm', format: 'letter'});
  const docId = `${client?.readableId || 'OPS'}-SUMMARY`;
  const docType = 'Monthly Operations & Trending Report';
  let y = drawPdfHeader(doc, docType, docId, settings);

  const openIncidents = incidents.filter((i) => !i.archived && i.status !== 'Resolved' && i.status !== 'Closed');
  const completedWOs = workOrders.filter((w) => !w.archived && w.status === 'Completed');
  const totalMinutes = Math.round(
    workOrders.reduce((acc, w) => acc + (w.accumulatedSeconds || 0), 0) / 60
  );

  y = drawSectionHeading(doc, y, 'Operational Metrics Summary', docType, docId, settings);
  y = drawKeyValueGrid(
    doc,
    y,
    [
      ['Client', client?.businessName || 'All Clients'],
      ['Total Registered Assets', String(assets.filter((a) => !a.archived).length)],
      ['Total Incidents Logged', String(incidents.filter((i) => !i.archived).length)],
      ['Currently Open Incidents', String(openIncidents.length)],
      ['Work Orders Completed', String(completedWOs.length)],
      ['Recorded Tracked Labor', `${totalMinutes} minutes`],
    ],
    docType,
    docId,
    settings
  );

  y = drawSectionHeading(doc, y, 'Recent Incidents & Status', docType, docId, settings);
  if (incidents.length === 0) {
    y = drawWrappedBlock(doc, y, 'Incidents', 'No incidents logged in this period.', docType, docId, settings);
  } else {
    for (const inc of incidents.slice(0, 15)) {
      y = ensureSpace(doc, y, 13, docType, docId, settings);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(8.5);
      doc.setTextColor(...NAVY);
      doc.text(`${inc.readableId} · ${inc.title}`, 14, y);
      doc.setTextColor(...MUTED);
      doc.setFont('helvetica', 'normal');
      doc.text(`${inc.severity} · ${inc.status} · ${formatDateTime(inc.reportedAt, settings.timeZone, settings.dateFormat)}`, 14, y + 4.5);
      y += 10.5;
    }
  }

  drawFooters(doc, settings);
  return doc.output('blob');
}

export async function generateQrLabelSheetPdf(
  assets: Asset[],
  clientName: string,
  settings: AppSettings
): Promise<Blob> {
  const doc = new jsPDF({unit: 'mm', format: 'letter'});
  const docType = 'Asset QR Label Sheet';
  let y = drawPdfHeader(doc, docType, 'QR-LABELS', settings);

  if (assets.length === 0) {
    drawWrappedBlock(doc, y, 'No Assets', 'Register assets first to generate printable QR labels.', docType, 'QR-LABELS', settings);
    drawFooters(doc, settings);
    return doc.output('blob');
  }

  const colW = 60;
  const rowH = 54;
  let col = 0;

  for (const asset of assets) {
    if (col === 0) {
      y = ensureSpace(doc, y, rowH + 6, docType, 'QR-LABELS', settings);
    }
    const x = 14 + col * (colW + 4);
    doc.setDrawColor(...SLATE);
    doc.setLineWidth(0.3);
    doc.roundedRect(x, y, colW, rowH, 2, 2, 'S');

    const qrPayload = `sakinah-tech://asset/${asset.readableId}`;
    const dataUrl = await QRCode.toDataURL(qrPayload, {
      margin: 1,
      width: 240,
      color: {dark: '#091819', light: '#FFFFFF'},
    });
    doc.addImage(dataUrl, 'PNG', x + 14, y + 4, 32, 32);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9);
    doc.setTextColor(...NAVY);
    doc.text(asset.readableId, x + colW / 2, y + 40, {align: 'center'});

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(...INK);
    doc.text(asset.name.slice(0, 28), x + colW / 2, y + 44.5, {align: 'center'});
    doc.setTextColor(...MUTED);
    doc.text((asset.stationName || clientName).slice(0, 28), x + colW / 2, y + 49, {align: 'center'});

    col++;
    if (col === 3) {
      col = 0;
      y += rowH + 5;
    }
  }

  drawFooters(doc, settings);
  return doc.output('blob');
}

export async function shareOrDownloadPdf(blob: Blob, filename: string, title: string): Promise<'shared' | 'downloaded'> {
  const file = new File([blob], filename, {type: 'application/pdf'});
  if (
    typeof navigator !== 'undefined' &&
    typeof navigator.canShare === 'function' &&
    navigator.canShare({files: [file]})
  ) {
    try {
      await navigator.share({
        title,
        files: [file],
      });
      return 'shared';
    } catch {
      // User cancelled or share unavailable; fall back to direct download
    }
  }
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  return 'downloaded';
}
