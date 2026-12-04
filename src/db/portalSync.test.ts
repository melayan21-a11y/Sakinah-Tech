import test from 'node:test';
import assert from 'node:assert/strict';
import type {AppSettings, Asset, Client, Incident, PortalAssetAction, PortalTicket} from '../types/ops';
import {
  buildClientPortalShareUrl,
  buildPortalAssetActionPayload,
  buildPortalAssetSummaries,
  buildPortalAssetSummaryInput,
  buildPortalSitePayload,
  buildPortalTicketPayload,
  convertPortalAssetActionToAsset,
  convertPortalTicketToIncident,
  isValidEmailAddress,
  normalizePortalEmail,
  parsePortalClientParam,
} from './portalTransforms';

const sampleClient: Client = {
  id: 'client-nxgn',
  readableId: 'CLIENT-0001',
  businessName: 'NXGN Entertainment',
  businessCategory: 'Entertainment Venue',
  address: '123 Main St',
  city: 'Edgewater',
  state: 'NJ',
  zipCode: '07020',
  country: 'USA',
  primaryContact: 'Alex Manager',
  contactPhone: '555-0100',
  email: 'alex@nxgn.com',
  notes: 'INTERNAL VENDOR GATE CODE: 9944',
  active: true,
  archived: false,
  createdAt: '2026-11-01T00:00:00Z',
  updatedAt: '2026-11-01T00:00:00Z',
};

const sampleSettings: AppSettings = {
  id: 'app-settings',
  technicianName: 'Lead Technician',
  businessName: 'Sakinah Systems',
  contactEmail: 'support@sakinah.ops',
  contactPhone: '555-0199',
  defaultClientId: 'client-nxgn',
  timeZone: 'America/New_York',
  dateFormat: 'MM/DD/YYYY',
  theme: 'dark',
  pinEnabled: false,
  pinHash: '',
  aiIncludeContext: true,
};

const sampleAssets: Asset[] = [
  {
    id: 'asset-1',
    readableId: 'ASSET-0001',
    assetTag: 'NX-01',
    clientId: 'client-nxgn',
    name: 'Sim Rig 01 PC',
    category: 'Gaming PCs',
    manufacturer: 'Custom',
    model: 'RTX-4080',
    serialNumber: 'SECRET-SN-9988',
    location: 'Sim Floor',
    stationName: 'Bay 1',
    purchaseDate: '2025-01-01',
    installDate: '2025-02-01',
    warrantyExpiry: '2028-01-01',
    operatingSystem: 'Windows 11',
    softwareVersion: '24H2',
    firmwareVersion: '1.4',
    ipAddress: '10.20.30.40',
    macAddress: 'AA:BB:CC:DD:EE:FF',
    specs: '64GB RAM / Admin pass in vault',
    status: 'Operational',
    notes: 'Technician private note: PSU replaced Nov 10',
    photos: [],
    archived: false,
    createdAt: '2026-11-01T00:00:00Z',
    updatedAt: '2026-11-01T00:00:00Z',
  },
  {
    id: 'asset-archived',
    readableId: 'ASSET-0002',
    assetTag: '',
    clientId: 'client-nxgn',
    name: 'Retired Router',
    category: 'Network Equipment',
    manufacturer: '',
    model: '',
    serialNumber: 'SN-ARCHIVED',
    location: 'Closet',
    stationName: 'Rack',
    purchaseDate: '',
    installDate: '',
    warrantyExpiry: '',
    operatingSystem: '',
    softwareVersion: '',
    firmwareVersion: '',
    ipAddress: '192.168.1.1',
    macAddress: '11:22:33:44:55:66',
    specs: '',
    status: 'Retired',
    notes: '',
    photos: [],
    archived: true,
    createdAt: '2026-11-01T00:00:00Z',
    updatedAt: '2026-11-01T00:00:00Z',
  },
  {
    id: 'asset-other-client',
    readableId: 'ASSET-0003',
    assetTag: '',
    clientId: 'client-other',
    name: 'Other Site Server',
    category: 'Other Equipment',
    manufacturer: '',
    model: '',
    serialNumber: 'SN-OTHER',
    location: '',
    stationName: '',
    purchaseDate: '',
    installDate: '',
    warrantyExpiry: '',
    operatingSystem: '',
    softwareVersion: '',
    firmwareVersion: '',
    ipAddress: '172.16.0.10',
    macAddress: '',
    specs: '',
    status: 'Operational',
    notes: '',
    photos: [],
    archived: false,
    createdAt: '2026-11-01T00:00:00Z',
    updatedAt: '2026-11-01T00:00:00Z',
  },
];

test('normalizePortalEmail & isValidEmailAddress validate and normalize emails cleanly', () => {
  assert.equal(normalizePortalEmail('  Manager@NXGN.com '), 'manager@nxgn.com');
  assert.equal(isValidEmailAddress('Manager@NXGN.com'), true);
  assert.equal(isValidEmailAddress('invalid-email'), false);
  assert.equal(isValidEmailAddress('a b@nxgn.com'), false);
});

test('buildPortalAssetSummaries strips sensitive fields and excludes archived or foreign-client assets', () => {
  const summaries = buildPortalAssetSummaries(sampleAssets, 'client-nxgn');
  assert.equal(summaries.length, 1);
  const summary = summaries[0] as unknown as Record<string, unknown>;
  assert.equal(summary.id, 'asset-1');
  assert.equal(summary.name, 'Sim Rig 01 PC');
  assert.equal('ipAddress' in summary, false);
  assert.equal('macAddress' in summary, false);
  assert.equal('serialNumber' in summary, false);
  assert.equal('notes' in summary, false);
  assert.equal('specs' in summary, false);
});

test('buildPortalSitePayload sanitizes authorized emails and excludes internal client notes', () => {
  const site = buildPortalSitePayload({
    ownerId: 'tech-uid-1',
    client: sampleClient,
    assets: sampleAssets,
    settings: sampleSettings,
    authorizedEmails: ['Manager@NXGN.com', 'manager@nxgn.com', 'not-valid'],
  }) as unknown as Record<string, unknown>;

  assert.deepEqual(site.authorizedEmails, ['manager@nxgn.com']);
  assert.equal('notes' in site, false);
  assert.equal((site.assets as unknown[]).length, 1);
});

test('buildPortalTicketPayload strips internal diagnostics/checklist/root-cause and keeps public resolution', () => {
  const inc: Incident = {
    id: 'inc-1',
    readableId: 'INC-0010',
    clientId: 'client-nxgn',
    assetId: 'asset-1',
    title: 'Bay 1 headset black screen',
    description: 'Display drops mid-session.',
    reportedBy: 'Floor Manager',
    reportedAt: '2026-11-28T10:00:00Z',
    detectedAt: '2026-11-28T10:00:00Z',
    severity: 'High',
    customerImpact: 'Bay 1 unavailable',
    symptoms: 'HDMI signal lost',
    diagnosticFindings: 'SECRET INTERNAL DIAGNOSTICS: loose DP port',
    suspectedCause: 'Faulty active DP cable',
    confirmedRootCause: 'Replaced bad cable',
    rootCauseConfidence: 'Confirmed',
    resolution: 'Replaced DisplayPort cable and tested 30 minutes.',
    recoveredAt: '2026-11-28T11:00:00Z',
    status: 'Resolved',
    closureNotes: 'Internal audit closure comment',
    checklist: [
      {
        id: 'step-1',
        instruction: 'Check voltage rail',
        sourceLabel: 'Internal',
        completed: true,
        observation: 'Measured 12.1V',
      },
    ],
    timeline: [
      {
        id: 'tl-1',
        actor: 'Technician',
        previousStatus: 'New',
        newStatus: 'Resolved',
        timestamp: '2026-11-28T11:00:00Z',
        notes: 'Verified fix onsite.',
      },
    ],
    attachments: [],
    archived: false,
    createdAt: '2026-11-28T10:00:00Z',
    updatedAt: '2026-11-28T11:00:00Z',
  };

  const ticket = buildPortalTicketPayload({
    ownerId: 'tech-uid-1',
    incident: inc,
    assets: sampleAssets,
    authorizedEmails: ['Manager@NXGN.com'],
  }) as unknown as Record<string, unknown>;

  assert.equal(ticket.publicResolution, 'Replaced DisplayPort cable and tested 30 minutes.');
  assert.equal(ticket.assetName, 'Sim Rig 01 PC');
  assert.equal('diagnosticFindings' in ticket, false);
  assert.equal('suspectedCause' in ticket, false);
  assert.equal('confirmedRootCause' in ticket, false);
  assert.equal('closureNotes' in ticket, false);
  assert.equal('checklist' in ticket, false);
});

test('convertPortalTicketToIncident maps submitted client portal ticket into technician incident', () => {
  const ticket: PortalTicket = {
    id: 'ticket-99',
    ownerId: 'tech-uid-1',
    clientId: 'client-nxgn',
    authorizedEmails: ['manager@nxgn.com'],
    readableId: 'REQ-4821',
    assetId: 'asset-1',
    assetName: 'Sim Rig 01 PC',
    title: 'Steering wheel disconnects',
    description: 'Disconnects during turns',
    symptoms: 'USB chime sound',
    customerImpact: 'Bay 1 paused',
    severity: 'High',
    status: 'New',
    publicResolution: '',
    publicTimeline: [
      {
        id: 'tl-1',
        status: 'New',
        timestamp: '2026-11-29T12:00:00Z',
        note: 'Reported via Client Portal by Alex.',
      },
    ],
    reportedByName: 'Alex',
    reportedByEmail: 'manager@nxgn.com',
    reportedByUid: 'client-uid-1',
    attachments: [],
    archived: false,
    createdAt: '2026-11-29T12:00:00Z',
    updatedAt: '2026-11-29T12:00:00Z',
  };

  const inc = convertPortalTicketToIncident(ticket);
  assert.equal(inc.id, 'ticket-99');
  assert.equal(inc.readableId, 'REQ-4821');
  assert.equal(inc.clientId, 'client-nxgn');
  assert.equal(inc.assetId, 'asset-1');
  assert.equal(inc.reportedBy, 'Alex (Client Portal)');
  assert.equal(inc.status, 'New');
  assert.equal(inc.timeline.length, 1);
});

test('buildPortalAssetActionPayload validates and normalizes client equipment add/remove payloads', () => {
  const summary = buildPortalAssetSummaryInput({
    id: 'asset-client-9',
    name: '  Bay 3 Headset ',
    category: 'VR Headsets',
    stationName: 'Bay 3',
    location: 'South Wall',
  });
  assert.equal(summary.id, 'asset-client-9');
  assert.equal(summary.readableId, 'CLIENT-NEW');
  assert.equal(summary.name, 'Bay 3 Headset');
  assert.equal(summary.status, 'Operational');

  const actionPayload = buildPortalAssetActionPayload({
    id: 'action-1',
    ownerId: 'tech-uid-1',
    clientId: 'client-nxgn',
    authorizedEmails: ['Manager@NXGN.com', 'manager@nxgn.com'],
    action: 'add',
    assetSummary: summary,
    actorName: 'Alex Manager',
    actorEmail: 'Manager@NXGN.com',
    actorUid: 'client-uid-1',
  });

  assert.equal(actionPayload.action, 'add');
  assert.equal(actionPayload.assetId, 'asset-client-9');
  assert.deepEqual(actionPayload.authorizedEmails, ['manager@nxgn.com']);
  assert.equal(actionPayload.actorEmail, 'manager@nxgn.com');
  assert.equal(actionPayload.processed, false);
});

test('convertPortalAssetActionToAsset converts a client-added item into a full workspace Asset', () => {
  const action: PortalAssetAction = {
    id: 'action-2',
    ownerId: 'tech-uid-1',
    clientId: 'client-nxgn',
    authorizedEmails: ['manager@nxgn.com'],
    action: 'add',
    assetId: 'asset-client-10',
    assetSummary: {
      id: 'asset-client-10',
      readableId: 'CLIENT-NEW',
      name: 'Bay 4 Wheel Base',
      category: 'Racing Wheels',
      location: 'Sim Zone',
      stationName: 'Bay 4',
      status: 'Operational',
    },
    actorName: 'Alex Manager',
    actorEmail: 'manager@nxgn.com',
    actorUid: 'client-uid-1',
    processed: false,
    createdAt: '2026-12-04T12:00:00Z',
    updatedAt: '2026-12-04T12:00:00Z',
  };

  const created = convertPortalAssetActionToAsset(action, {
    readableId: 'ASSET-0012',
    stationId: 'stn-bay4',
    stationName: 'Bay 4',
  });

  assert.equal(created.id, 'asset-client-10');
  assert.equal(created.readableId, 'ASSET-0012');
  assert.equal(created.stationId, 'stn-bay4');
  assert.equal(created.stationName, 'Bay 4');
  assert.equal(created.category, 'Racing Wheels');
  assert.equal(created.archived, false);
  assert.match(created.notes, /Alex Manager/);
});

test('buildClientPortalShareUrl and parsePortalClientParam round-trip portal link parameters cleanly', () => {
  const url = buildClientPortalShareUrl('https://sakinah.example.com/', '/', 'client-nxgn');
  assert.equal(url, 'https://sakinah.example.com/?portal=client-nxgn');

  const parsedSpecific = parsePortalClientParam('?portal=client-nxgn');
  assert.deepEqual(parsedSpecific, {isPortalMode: true, preferredClientId: 'client-nxgn'});

  const parsedGeneric = parsePortalClientParam('?portal=1');
  assert.deepEqual(parsedGeneric, {isPortalMode: true, preferredClientId: ''});

  const parsedNone = parsePortalClientParam('');
  assert.deepEqual(parsedNone, {isPortalMode: false, preferredClientId: ''});
});
