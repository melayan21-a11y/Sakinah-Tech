import type {User} from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  type DocumentData,
  type Unsubscribe,
} from 'firebase/firestore';
import {OperationType, firestoreDb, handleFirestoreError} from '../firebase';
import type {
  AppSettings,
  Asset,
  AttachmentRef,
  Client,
  Incident,
  IncidentSeverity,
  PortalInvite,
  PortalSite,
  PortalTicket,
  PortalTicketTimelineEntry,
} from '../types/ops';
import {createUuid} from '../utils/idGenerator';
import {sanitizeFirestoreId} from './firestoreSanitizer';
import {
  buildPortalAssetSummaries,
  buildPortalSitePayload,
  buildPortalTicketPayload,
  clampNonEmpty,
  clampStr,
  convertPortalTicketToIncident,
  enforcePortalTicketByteCap,
  isValidEmailAddress,
  normalizePortalEmail,
  sanitizePortalAttachments,
} from './portalTransforms';

export {
  buildPortalAssetSummaries,
  buildPortalSitePayload,
  buildPortalTicketPayload,
  convertPortalTicketToIncident,
  isValidEmailAddress,
  normalizePortalEmail,
};

function timestampToIso(value: unknown, fallback: string): string {
  if (typeof value === 'string' && value.trim()) return value;
  if (
    value &&
    typeof value === 'object' &&
    'toDate' in value &&
    typeof (value as {toDate: unknown}).toDate === 'function'
  ) {
    try {
      return (value as {toDate: () => Date}).toDate().toISOString();
    } catch {
      return fallback;
    }
  }
  return fallback;
}

function fromFirestorePortalDoc<T extends Record<string, unknown>>(raw: DocumentData): T {
  const now = new Date().toISOString();
  const copy: Record<string, unknown> = {...raw};
  if ('createdAt' in copy) copy.createdAt = timestampToIso(copy.createdAt, now);
  if ('updatedAt' in copy) copy.updatedAt = timestampToIso(copy.updatedAt, now);
  return copy as T;
}

export async function fetchTechnicianPortalInvites(ownerUid: string): Promise<PortalInvite[]> {
  const safeUid = sanitizeFirestoreId(ownerUid, '');
  if (!safeUid) return [];
  const path = 'portalInvites';
  const q = query(collection(firestoreDb, 'portalInvites'), where('ownerId', '==', safeUid));
  try {
    const snap = await getDocs(q);
    return snap.docs.map((d) =>
      fromFirestorePortalDoc<PortalInvite & Record<string, unknown>>(
        d.data({serverTimestamps: 'estimate'})
      )
    );
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function fetchMyPortalInvites(email: string): Promise<PortalInvite[]> {
  const normalized = normalizePortalEmail(email);
  if (!isValidEmailAddress(normalized)) return [];
  const path = 'portalInvites';
  const q = query(
    collection(firestoreDb, 'portalInvites'),
    where('contactEmail', '==', normalized)
  );
  try {
    const snap = await getDocs(q);
    return snap.docs
      .map((d) =>
        fromFirestorePortalDoc<PortalInvite & Record<string, unknown>>(
          d.data({serverTimestamps: 'estimate'})
        )
      )
      .filter((inv) => inv.active);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function syncClientPortalSite(params: {
  ownerUid: string;
  client: Client;
  assets: Asset[];
  settings: AppSettings;
  authorizedEmails: string[];
}): Promise<void> {
  const safeUid = sanitizeFirestoreId(params.ownerUid, '');
  const safeClientId = sanitizeFirestoreId(params.client.id, '');
  if (!safeUid || !safeClientId) return;

  const payload = buildPortalSitePayload({
    ownerId: safeUid,
    client: params.client,
    assets: params.assets,
    settings: params.settings,
    authorizedEmails: params.authorizedEmails,
  });

  const path = `portalSites/${safeClientId}`;
  const ref = doc(firestoreDb, 'portalSites', safeClientId);
  let existsRemotely = false;
  try {
    const snap = await getDoc(ref);
    existsRemotely = snap.exists();
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }

  if (!existsRemotely) {
    try {
      await setDoc(ref, {
        ...payload,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, path);
    }
  } else {
    try {
      await updateDoc(ref, {
        businessName: payload.businessName,
        businessCategory: payload.businessCategory,
        city: payload.city,
        state: payload.state,
        technicianBusinessName: payload.technicianBusinessName,
        technicianContactEmail: payload.technicianContactEmail,
        technicianContactPhone: payload.technicianContactPhone,
        authorizedEmails: payload.authorizedEmails,
        assets: payload.assets,
        updatedAt: serverTimestamp(),
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, path);
    }
  }
}

export async function syncPortalTicketFromIncident(params: {
  ownerUid: string;
  incident: Incident;
  assets: Asset[];
  authorizedEmails: string[];
}): Promise<void> {
  const safeUid = sanitizeFirestoreId(params.ownerUid, '');
  const safeTicketId = sanitizeFirestoreId(params.incident.id, '');
  if (!safeUid || !safeTicketId || !params.incident.clientId) return;

  const path = `portalTickets/${safeTicketId}`;
  const ref = doc(firestoreDb, 'portalTickets', safeTicketId);

  let existingData: DocumentData | undefined;
  let existsRemotely = false;
  try {
    const snap = await getDoc(ref);
    existsRemotely = snap.exists();
    existingData = snap.data();
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }

  const payload = buildPortalTicketPayload({
    ownerId: safeUid,
    incident: params.incident,
    assets: params.assets,
    authorizedEmails: params.authorizedEmails,
    reportedByEmail:
      typeof existingData?.reportedByEmail === 'string' ? existingData.reportedByEmail : '',
    reportedByUid:
      typeof existingData?.reportedByUid === 'string' ? existingData.reportedByUid : '',
  });

  if (!existsRemotely) {
    try {
      await setDoc(ref, {
        ...payload,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, path);
    }
  } else if (existingData?.status === 'Closed') {
    // Preserve terminal lock on Closed ticket fields; only refresh authorizedEmails if needed
    try {
      await updateDoc(ref, {
        authorizedEmails: payload.authorizedEmails,
        updatedAt: serverTimestamp(),
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, path);
    }
  } else {
    try {
      await updateDoc(ref, {
        authorizedEmails: payload.authorizedEmails,
        assetId: payload.assetId,
        assetName: payload.assetName,
        title: payload.title,
        description: payload.description,
        symptoms: payload.symptoms,
        customerImpact: payload.customerImpact,
        severity: payload.severity,
        status: payload.status,
        publicResolution: payload.publicResolution,
        publicTimeline: payload.publicTimeline,
        reportedByName: payload.reportedByName,
        reportedByEmail: payload.reportedByEmail,
        reportedByUid: payload.reportedByUid,
        attachments: payload.attachments,
        archived: payload.archived,
        updatedAt: serverTimestamp(),
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, path);
    }
  }
}

export async function syncFullPortalForClient(params: {
  ownerUid: string;
  client: Client;
  assets: Asset[];
  incidents: Incident[];
  settings: AppSettings;
  authorizedEmails: string[];
}): Promise<void> {
  await syncClientPortalSite({
    ownerUid: params.ownerUid,
    client: params.client,
    assets: params.assets,
    settings: params.settings,
    authorizedEmails: params.authorizedEmails,
  });

  const clientIncidents = params.incidents.filter(
    (inc) => inc.clientId === params.client.id && !inc.archived
  );
  await Promise.all(
    clientIncidents.map((inc) =>
      syncPortalTicketFromIncident({
        ownerUid: params.ownerUid,
        incident: inc,
        assets: params.assets,
        authorizedEmails: params.authorizedEmails,
      })
    )
  );
}

export async function createPortalInviteRecord(params: {
  ownerUid: string;
  client: Client;
  contactEmail: string;
  contactName: string;
  assets: Asset[];
  incidents: Incident[];
  settings: AppSettings;
  existingInvitesForClient: PortalInvite[];
}): Promise<PortalInvite> {
  const safeUid = sanitizeFirestoreId(params.ownerUid, '');
  const safeClientId = sanitizeFirestoreId(params.client.id, '');
  const normalizedEmail = normalizePortalEmail(params.contactEmail);
  if (!safeUid || !safeClientId || !isValidEmailAddress(normalizedEmail)) {
    throw new Error('Please enter a valid email address.');
  }

  const duplicate = params.existingInvitesForClient.find(
    (inv) => normalizePortalEmail(inv.contactEmail) === normalizedEmail
  );
  if (duplicate) {
    throw new Error(`${normalizedEmail} already has portal access for ${params.client.businessName}.`);
  }

  const inviteId = createUuid();
  const path = `portalInvites/${inviteId}`;
  const cleanName = clampStr(params.contactName.trim(), 200);
  const clientName = clampNonEmpty(params.client.businessName, 200, 'Client Site');
  const clientReadableId = clampNonEmpty(params.client.readableId, 32, 'CLIENT-0001');

  const now = new Date().toISOString();
  try {
    await setDoc(doc(firestoreDb, 'portalInvites', inviteId), {
      id: inviteId,
      ownerId: safeUid,
      clientId: safeClientId,
      clientName,
      clientReadableId,
      contactEmail: normalizedEmail,
      contactName: cleanName,
      active: true,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }

  const nextEmails = [
    ...params.existingInvitesForClient.map((i) => i.contactEmail),
    normalizedEmail,
  ];
  await syncFullPortalForClient({
    ownerUid: safeUid,
    client: params.client,
    assets: params.assets,
    incidents: params.incidents,
    settings: params.settings,
    authorizedEmails: nextEmails,
  });

  return {
    id: inviteId,
    ownerId: safeUid,
    clientId: safeClientId,
    clientName,
    clientReadableId,
    contactEmail: normalizedEmail,
    contactName: cleanName,
    active: true,
    createdAt: now,
    updatedAt: now,
  };
}

export async function revokePortalInviteRecord(params: {
  ownerUid: string;
  inviteId: string;
  remainingInvitesForClient: PortalInvite[];
  client?: Client;
  assets: Asset[];
  incidents: Incident[];
  settings: AppSettings;
}): Promise<void> {
  const safeInviteId = sanitizeFirestoreId(params.inviteId, '');
  if (!safeInviteId) return;
  const path = `portalInvites/${safeInviteId}`;
  try {
    await deleteDoc(doc(firestoreDb, 'portalInvites', safeInviteId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }

  if (params.client) {
    const remainingEmails = params.remainingInvitesForClient.map((i) => i.contactEmail);
    await syncFullPortalForClient({
      ownerUid: params.ownerUid,
      client: params.client,
      assets: params.assets,
      incidents: params.incidents,
      settings: params.settings,
      authorizedEmails: remainingEmails,
    });
  }
}

export async function deletePortalTicketIfExists(ticketId: string): Promise<void> {
  const safeId = sanitizeFirestoreId(ticketId, '');
  if (!safeId) return;
  const path = `portalTickets/${safeId}`;
  try {
    const ref = doc(firestoreDb, 'portalTickets', safeId);
    const snap = await getDoc(ref);
    if (snap.exists()) {
      await deleteDoc(ref);
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function deletePortalMirrorForClient(
  clientId: string,
  invitesForClient: PortalInvite[],
  ticketIds: string[]
): Promise<void> {
  const safeClientId = sanitizeFirestoreId(clientId, '');
  for (const inv of invitesForClient) {
    const invPath = `portalInvites/${inv.id}`;
    try {
      await deleteDoc(doc(firestoreDb, 'portalInvites', inv.id));
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, invPath);
    }
  }
  for (const tid of ticketIds) {
    await deletePortalTicketIfExists(tid);
  }
  if (safeClientId) {
    const sitePath = `portalSites/${safeClientId}`;
    try {
      const ref = doc(firestoreDb, 'portalSites', safeClientId);
      const snap = await getDoc(ref);
      if (snap.exists()) {
        await deleteDoc(ref);
      }
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, sitePath);
    }
  }
}

export function subscribeTechnicianPortalTickets(
  ownerUid: string,
  onTickets: (tickets: PortalTicket[]) => void,
  onError: (err: unknown) => void
): Unsubscribe {
  const safeUid = sanitizeFirestoreId(ownerUid, '');
  if (!safeUid) return () => {};
  const path = 'portalTickets';
  const q = query(collection(firestoreDb, 'portalTickets'), where('ownerId', '==', safeUid));
  return onSnapshot(
    q,
    (snapshot) => {
      if (snapshot.metadata.hasPendingWrites) return;
      const tickets = snapshot.docs.map((d) =>
        fromFirestorePortalDoc<PortalTicket & Record<string, unknown>>(
          d.data({serverTimestamps: 'estimate'})
        )
      );
      onTickets(tickets);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch (structuredErr) {
        onError(structuredErr);
      }
    }
  );
}

export function subscribeClientPortalSite(
  clientId: string,
  onSite: (site: PortalSite | null) => void,
  onError: (err: unknown) => void
): Unsubscribe {
  const safeClientId = sanitizeFirestoreId(clientId, '');
  if (!safeClientId) return () => {};
  const path = `portalSites/${safeClientId}`;
  return onSnapshot(
    doc(firestoreDb, 'portalSites', safeClientId),
    (snap) => {
      if (!snap.exists()) {
        onSite(null);
        return;
      }
      onSite(
        fromFirestorePortalDoc<PortalSite & Record<string, unknown>>(
          snap.data({serverTimestamps: 'estimate'})
        )
      );
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.GET, path);
      } catch (structuredErr) {
        onError(structuredErr);
      }
    }
  );
}

export function subscribeClientPortalTickets(
  userEmail: string,
  onTickets: (tickets: PortalTicket[]) => void,
  onError: (err: unknown) => void
): Unsubscribe {
  const email = normalizePortalEmail(userEmail);
  if (!isValidEmailAddress(email)) return () => {};
  const path = 'portalTickets';
  const q = query(
    collection(firestoreDb, 'portalTickets'),
    where('authorizedEmails', 'array-contains', email)
  );
  return onSnapshot(
    q,
    (snapshot) => {
      const tickets = snapshot.docs.map((d) =>
        fromFirestorePortalDoc<PortalTicket & Record<string, unknown>>(
          d.data({serverTimestamps: 'estimate'})
        )
      );
      onTickets(tickets);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch (structuredErr) {
        onError(structuredErr);
      }
    }
  );
}

export async function submitClientPortalTicket(params: {
  user: User;
  invite: PortalInvite;
  portalSite: PortalSite;
  title: string;
  assetId: string;
  severity: IncidentSeverity;
  symptoms: string;
  description: string;
  customerImpact: string;
  attachments: AttachmentRef[];
}): Promise<PortalTicket> {
  const userEmail = normalizePortalEmail(params.user.email || '');
  if (!isValidEmailAddress(userEmail)) {
    throw new Error('A verified email address is required to submit an issue.');
  }

  const ticketId = createUuid();
  const shortCode = String(Math.floor(1000 + Math.random() * 9000));
  const readableId = `REQ-${shortCode}`;
  const linkedAsset = params.assetId
    ? params.portalSite.assets.find((a) => a.id === params.assetId)
    : undefined;
  const now = new Date().toISOString();
  const reporterName = clampStr(
    params.invite.contactName || params.user.displayName || userEmail,
    200,
    'Client Contact'
  );

  const timeline: PortalTicketTimelineEntry[] = [
    {
      id: createUuid(),
      status: 'New',
      timestamp: now,
      note: `Reported via Client Portal by ${reporterName}.`,
    },
  ];

  const basePayload: Omit<PortalTicket, 'createdAt' | 'updatedAt'> = {
    id: ticketId,
    ownerId: params.portalSite.ownerId,
    clientId: params.portalSite.clientId,
    authorizedEmails: params.portalSite.authorizedEmails,
    readableId,
    assetId: linkedAsset ? linkedAsset.id : '',
    assetName: linkedAsset ? linkedAsset.name : '',
    title: clampNonEmpty(params.title, 300, 'Reported Issue'),
    description: clampStr(params.description, 15000),
    symptoms: clampStr(params.symptoms, 15000),
    customerImpact: clampStr(params.customerImpact, 5000),
    severity: params.severity,
    status: 'New',
    publicResolution: '',
    publicTimeline: timeline,
    reportedByName: reporterName,
    reportedByEmail: userEmail,
    reportedByUid: params.user.uid,
    attachments: sanitizePortalAttachments(params.attachments, 5),
    archived: false,
  };

  const safePayload = enforcePortalTicketByteCap(
    basePayload as unknown as Record<string, unknown>
  ) as unknown as Omit<PortalTicket, 'createdAt' | 'updatedAt'>;

  const path = `portalTickets/${ticketId}`;
  try {
    await setDoc(doc(firestoreDb, 'portalTickets', ticketId), {
      ...safePayload,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }

  return {
    ...safePayload,
    createdAt: now,
    updatedAt: now,
  };
}
