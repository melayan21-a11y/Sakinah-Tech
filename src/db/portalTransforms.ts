import type {
  AppSettings,
  Asset,
  AttachmentRef,
  Client,
  Incident,
  IncidentStatus,
  PortalAssetSummary,
  PortalSite,
  PortalTicket,
  PortalTicketTimelineEntry,
} from '../types/ops';
import {createUuid} from '../utils/idGenerator';
import {MAX_FIRESTORE_DOC_BYTES, sanitizeFirestoreId} from './firestoreSanitizer';

export function normalizePortalEmail(email: string): string {
  return email.trim().toLowerCase();
}

export function isValidEmailAddress(email: string): boolean {
  const clean = normalizePortalEmail(email);
  return clean.length >= 3 && clean.length <= 320 && /^[^@ ]+@[^@ ]+\.[^@ ]+$/.test(clean);
}

export function clampStr(val: unknown, maxLen: number, fallback = ''): string {
  const s = typeof val === 'string' ? val : fallback;
  return s.length > maxLen ? s.slice(0, maxLen) : s;
}

export function clampNonEmpty(val: unknown, maxLen: number, fallback: string): string {
  const s = clampStr(val, maxLen, fallback).trim();
  return s.length >= 1 ? s : fallback.slice(0, maxLen);
}

export function estimateJsonBytes(obj: unknown): number {
  const str = JSON.stringify(obj);
  if (typeof TextEncoder !== 'undefined') {
    return new TextEncoder().encode(str).length;
  }
  return str.length;
}

export function sanitizePortalAttachments(list: unknown, maxCount = 5): AttachmentRef[] {
  if (!Array.isArray(list)) return [];
  return list
    .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === 'object'))
    .slice(0, maxCount)
    .map((item) => ({
      id: sanitizeFirestoreId(item.id, 'att'),
      name: clampStr(item.name, 240, 'attachment'),
      mimeType: clampStr(item.mimeType, 120, 'image/jpeg'),
      dataUrl: typeof item.dataUrl === 'string' ? item.dataUrl : '',
      addedAt: clampStr(item.addedAt, 64, ''),
    }));
}

export function enforcePortalTicketByteCap(payload: Record<string, unknown>): Record<string, unknown> {
  if (estimateJsonBytes(payload) <= MAX_FIRESTORE_DOC_BYTES) {
    return payload;
  }
  const copy = {...payload};
  if (Array.isArray(copy.attachments)) {
    const items = (copy.attachments as AttachmentRef[]).map((item) => ({...item}));
    const sorted = items
      .map((item, idx) => ({idx, len: (item.dataUrl || '').length}))
      .sort((a, b) => b.len - a.len);
    for (const entry of sorted) {
      if (estimateJsonBytes({...copy, attachments: items}) <= MAX_FIRESTORE_DOC_BYTES) break;
      items[entry.idx].dataUrl = '';
    }
    copy.attachments = items;
  }
  return copy;
}

export function buildPortalAssetSummaries(assets: Asset[], clientId: string): PortalAssetSummary[] {
  return assets
    .filter((a) => !a.archived && a.clientId === clientId)
    .slice(0, 200)
    .map((a) => ({
      id: sanitizeFirestoreId(a.id, 'asset'),
      readableId: clampNonEmpty(a.readableId, 32, 'ASSET-0001'),
      name: clampNonEmpty(a.name, 240, 'Equipment'),
      category: clampNonEmpty(a.category, 80, 'Other Equipment'),
      location: clampStr(a.location, 240),
      stationName: clampStr(a.stationName, 200),
      status: a.status,
    }));
}

export function buildPortalSitePayload(params: {
  ownerId: string;
  client: Client;
  assets: Asset[];
  settings: AppSettings;
  authorizedEmails: string[];
}): Omit<PortalSite, 'createdAt' | 'updatedAt'> {
  const safeOwnerId = sanitizeFirestoreId(params.ownerId, 'owner');
  const safeClientId = sanitizeFirestoreId(params.client.id, 'client');
  const emails = Array.from(
    new Set(params.authorizedEmails.map(normalizePortalEmail).filter(isValidEmailAddress))
  ).slice(0, 20);

  return {
    id: safeClientId,
    ownerId: safeOwnerId,
    clientId: safeClientId,
    businessName: clampNonEmpty(params.client.businessName, 200, 'Client Site'),
    businessCategory: clampStr(params.client.businessCategory, 200),
    city: clampStr(params.client.city, 120),
    state: clampStr(params.client.state, 120),
    technicianBusinessName: clampStr(params.settings.businessName, 200, 'Sakinah Systems'),
    technicianContactEmail: clampStr(params.settings.contactEmail, 320),
    technicianContactPhone: clampStr(params.settings.contactPhone, 64),
    authorizedEmails: emails,
    assets: buildPortalAssetSummaries(params.assets, params.client.id),
  };
}

export function buildPortalTicketPayload(params: {
  ownerId: string;
  incident: Incident;
  assets: Asset[];
  authorizedEmails: string[];
  reportedByEmail?: string;
  reportedByUid?: string;
}): Omit<PortalTicket, 'createdAt' | 'updatedAt'> {
  const {incident} = params;
  const safeOwnerId = sanitizeFirestoreId(params.ownerId, 'owner');
  const safeTicketId = sanitizeFirestoreId(incident.id, 'ticket');
  const safeClientId = sanitizeFirestoreId(incident.clientId, 'client');
  const linkedAsset = incident.assetId
    ? params.assets.find((a) => a.id === incident.assetId)
    : undefined;

  const emails = Array.from(
    new Set(params.authorizedEmails.map(normalizePortalEmail).filter(isValidEmailAddress))
  ).slice(0, 20);

  const publicTimeline: PortalTicketTimelineEntry[] = (incident.timeline || [])
    .slice(-30)
    .map((entry) => ({
      id: sanitizeFirestoreId(entry.id, 'tl'),
      status: entry.newStatus,
      timestamp: clampStr(entry.timestamp, 64),
      note: clampStr(entry.notes, 2000),
    }));

  const payload: Omit<PortalTicket, 'createdAt' | 'updatedAt'> = {
    id: safeTicketId,
    ownerId: safeOwnerId,
    clientId: safeClientId,
    authorizedEmails: emails,
    readableId: clampNonEmpty(incident.readableId, 32, 'INC-0001'),
    assetId: clampStr(incident.assetId, 128),
    assetName: linkedAsset ? clampStr(linkedAsset.name, 240) : '',
    title: clampNonEmpty(incident.title, 300, 'Reported Issue'),
    description: clampStr(incident.description, 15000),
    symptoms: clampStr(incident.symptoms, 15000),
    customerImpact: clampStr(incident.customerImpact, 5000),
    severity: incident.severity,
    status: incident.status,
    publicResolution: clampStr(incident.resolution, 15000),
    publicTimeline,
    reportedByName: clampStr(incident.reportedBy, 200, 'Site Staff'),
    reportedByEmail: clampStr(params.reportedByEmail || '', 320),
    reportedByUid: clampStr(params.reportedByUid || '', 128),
    attachments: sanitizePortalAttachments(incident.attachments, 5),
    archived: Boolean(incident.archived),
  };

  return enforcePortalTicketByteCap(payload as unknown as Record<string, unknown>) as unknown as Omit<
    PortalTicket,
    'createdAt' | 'updatedAt'
  >;
}

export function convertPortalTicketToIncident(ticket: PortalTicket): Incident {
  const now = new Date().toISOString();
  const reporterLabel = ticket.reportedByName
    ? `${ticket.reportedByName} (Client Portal)`
    : ticket.reportedByEmail
      ? `${ticket.reportedByEmail} (Client Portal)`
      : 'Client Portal';

  const timeline =
    ticket.publicTimeline && ticket.publicTimeline.length > 0
      ? ticket.publicTimeline.map((entry) => ({
          id: entry.id || createUuid(),
          actor: ticket.reportedByName || 'Client Portal',
          previousStatus: null,
          newStatus: entry.status || ('New' as IncidentStatus),
          timestamp: entry.timestamp || ticket.createdAt || now,
          notes: entry.note || 'Submitted via Client Portal.',
        }))
      : [
          {
            id: createUuid(),
            actor: ticket.reportedByName || 'Client Portal',
            previousStatus: null,
            newStatus: ticket.status || ('New' as IncidentStatus),
            timestamp: ticket.createdAt || now,
            notes: 'Submitted via Client Portal.',
          },
        ];

  return {
    id: ticket.id,
    readableId: ticket.readableId,
    clientId: ticket.clientId,
    assetId: ticket.assetId || '',
    title: ticket.title,
    description: ticket.description || '',
    reportedBy: reporterLabel,
    reportedAt: ticket.createdAt || now,
    detectedAt: ticket.createdAt || now,
    severity: ticket.severity,
    customerImpact: ticket.customerImpact || '',
    symptoms: ticket.symptoms || '',
    diagnosticFindings: '',
    suspectedCause: '',
    confirmedRootCause: '',
    rootCauseConfidence: 'Unverified',
    resolution: ticket.publicResolution || '',
    recoveredAt: '',
    status: ticket.status || 'New',
    closureNotes: '',
    checklist: [],
    timeline,
    attachments: ticket.attachments || [],
    isDraftDiscovery: false,
    archived: Boolean(ticket.archived),
    createdAt: ticket.createdAt || now,
    updatedAt: ticket.updatedAt || now,
  };
}
