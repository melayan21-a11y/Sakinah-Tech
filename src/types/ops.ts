export type AssetCategory =
  | 'Gaming PCs'
  | 'Racing Simulators'
  | 'Racing Wheels'
  | 'Pedals'
  | 'Racing Cockpits'
  | 'VR Headsets'
  | 'VR Computers'
  | 'VR Peripherals'
  | '4D Interactive Movie Systems'
  | 'Laser Tag Equipment'
  | 'Network Equipment'
  | 'Displays'
  | 'Audio Equipment'
  | 'Controllers'
  | 'Other Equipment';

export const ASSET_CATEGORIES: AssetCategory[] = [
  'Gaming PCs',
  'Racing Simulators',
  'Racing Wheels',
  'Pedals',
  'Racing Cockpits',
  'VR Headsets',
  'VR Computers',
  'VR Peripherals',
  '4D Interactive Movie Systems',
  'Laser Tag Equipment',
  'Network Equipment',
  'Displays',
  'Audio Equipment',
  'Controllers',
  'Other Equipment',
];

export type AssetStatus =
  | 'Operational'
  | 'Degraded'
  | 'Offline'
  | 'Under Maintenance'
  | 'Retired'
  | 'Unknown';

export const ASSET_STATUSES: AssetStatus[] = [
  'Operational',
  'Degraded',
  'Offline',
  'Under Maintenance',
  'Retired',
  'Unknown',
];

export type IncidentSeverity = 'Critical' | 'High' | 'Medium' | 'Low';
export const INCIDENT_SEVERITIES: IncidentSeverity[] = ['Critical', 'High', 'Medium', 'Low'];

export type IncidentStatus = 'New' | 'Investigating' | 'Monitoring' | 'Resolved' | 'Closed';
export const INCIDENT_STATUSES: IncidentStatus[] = [
  'New',
  'Investigating',
  'Monitoring',
  'Resolved',
  'Closed',
];

export type RootCauseConfidence = 'Unverified' | 'Suspected' | 'Likely' | 'Confirmed';

export type WorkOrderStatus =
  | 'Draft'
  | 'Scheduled'
  | 'In Progress'
  | 'On Hold'
  | 'Completed'
  | 'Cancelled';

export const WORK_ORDER_STATUSES: WorkOrderStatus[] = [
  'Draft',
  'Scheduled',
  'In Progress',
  'On Hold',
  'Completed',
  'Cancelled',
];

export type WorkOrderPriority = 'Critical' | 'High' | 'Medium' | 'Low';

export type ServiceType =
  | 'Onsite Discovery'
  | 'Onsite Support'
  | 'Remote Support'
  | 'Preventive Maintenance'
  | 'Equipment Installation'
  | 'Equipment Inspection'
  | 'Troubleshooting'
  | 'Repair'
  | 'Configuration'
  | 'Other';

export const SERVICE_TYPES: ServiceType[] = [
  'Onsite Discovery',
  'Onsite Support',
  'Remote Support',
  'Preventive Maintenance',
  'Equipment Installation',
  'Equipment Inspection',
  'Troubleshooting',
  'Repair',
  'Configuration',
  'Other',
];

export type ActivityCategory =
  | 'Inspection'
  | 'Diagnostic Test'
  | 'Hardware Adjustment'
  | 'Software Configuration'
  | 'Cable Replacement'
  | 'Component Replacement'
  | 'Recalibration'
  | 'Firmware Update'
  | 'Cleaning'
  | 'Testing'
  | 'Verification'
  | 'Other';

export const ACTIVITY_CATEGORIES: ActivityCategory[] = [
  'Inspection',
  'Diagnostic Test',
  'Hardware Adjustment',
  'Software Configuration',
  'Cable Replacement',
  'Component Replacement',
  'Recalibration',
  'Firmware Update',
  'Cleaning',
  'Testing',
  'Verification',
  'Other',
];

export type MaintenanceFrequency =
  | 'Weekly'
  | 'Monthly'
  | 'Quarterly'
  | 'Semiannual'
  | 'Annual'
  | 'Custom';

export type DocumentCategory =
  | 'Manufacturer Manual'
  | 'Manufacturer Support Email'
  | 'Troubleshooting Guide'
  | 'Warranty Document'
  | 'Technical Spec'
  | 'Configuration Guide'
  | 'Firmware Info'
  | 'Photo / Screenshot'
  | 'Other';

export interface Client {
  id: string;
  readableId: string; // CLIENT-0001
  businessName: string;
  businessCategory: string;
  address: string;
  city: string;
  state: string;
  zipCode: string;
  country: string;
  primaryContact: string;
  contactPhone: string;
  email: string;
  notes: string;
  active: boolean;
  archived: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface AttachmentRef {
  id: string;
  name: string;
  mimeType: string;
  dataUrl: string; // Local offline data URL (compressed image or file)
  addedAt: string;
}

export interface Station {
  id: string;
  readableId: string; // STN-0001
  clientId: string;
  name: string;
  zone: string;
  stationType: string;
  powerNetworkNotes: string;
  notes: string;
  archived: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface AssetModel {
  id: string;
  readableId: string; // MDL-0001
  name: string;
  category: AssetCategory;
  manufacturer: string;
  model: string;
  operatingSystem: string;
  specs: string;
  troubleshootingGuide?: TroubleshootingStep[];
  archived: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface Asset {
  id: string;
  readableId: string; // ASSET-0001
  assetTag: string;
  clientId: string;
  name: string;
  category: AssetCategory;
  manufacturer: string;
  model: string;
  serialNumber: string;
  location: string;
  stationName: string; // Associated system or station e.g. "Sim Station 01"
  stationId?: string;
  modelId?: string;
  parentAssetId?: string;
  purchaseDate: string;
  installDate: string;
  warrantyExpiry: string;
  operatingSystem: string;
  softwareVersion: string;
  firmwareVersion: string;
  ipAddress: string;
  macAddress: string;
  specs: string;
  status: AssetStatus;
  notes: string;
  photos: AttachmentRef[];
  troubleshootingGuide?: TroubleshootingStep[];
  archived: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface IncidentTimelineEntry {
  id: string;
  actor: string;
  previousStatus: IncidentStatus | null;
  newStatus: IncidentStatus;
  timestamp: string;
  notes: string;
}

export interface TroubleshootingStep {
  id: string;
  instruction: string;
  sourceLabel: string; // e.g., "Manufacturer Support Suggestion (Unconfirmed)"
  completed: boolean;
  observation: string;
}

export interface Incident {
  id: string;
  readableId: string; // INC-0001
  clientId: string;
  assetId: string;
  title: string;
  description: string;
  reportedBy: string;
  reportedAt: string;
  detectedAt: string;
  severity: IncidentSeverity;
  customerImpact: string;
  symptoms: string;
  diagnosticFindings: string;
  suspectedCause: string;
  confirmedRootCause: string;
  rootCauseConfidence: RootCauseConfidence;
  resolution: string;
  recoveredAt: string;
  status: IncidentStatus;
  closureNotes: string;
  checklist: TroubleshootingStep[];
  timeline: IncidentTimelineEntry[];
  attachments: AttachmentRef[];
  isDraftDiscovery?: boolean;
  archived: boolean;
  createdAt: string;
  updatedAt: string;
}

export type WorkOrderTaskStatus = 'Pending' | 'In Progress' | 'Blocked' | 'Resolved';

export const WORK_ORDER_TASK_STATUSES: WorkOrderTaskStatus[] = [
  'Pending',
  'In Progress',
  'Blocked',
  'Resolved',
];

export interface WorkOrderTask {
  id: string;
  title: string;
  assetId?: string;
  incidentId?: string;
  status: WorkOrderTaskStatus;
  notes: string;
  resolutionNote: string;
  completedAt?: string;
}

export interface WorkOrderActivity {
  id: string;
  readableId: string; // ACT-0001
  workOrderId: string;
  assetId: string;
  incidentId?: string;
  taskId?: string;
  category: ActivityCategory;
  description: string;
  timestamp: string;
  durationMinutes: number;
  observation: string;
  result: string;
}

export interface WorkOrder {
  id: string;
  readableId: string; // WO-0001
  clientId: string;
  incidentId: string; // Primary issue ID (empty string if independent) for backward compatibility
  incidentIds?: string[]; // Multiple linked issue IDs covered by this work order
  assetId: string;
  title: string;
  description: string;
  reportedProblem: string;
  priority: WorkOrderPriority;
  assignedTechnician: string;
  serviceType: ServiceType;
  status: WorkOrderStatus;
  startedAt: string;
  endedAt: string;
  timerRunningSince: string; // ISO string when timer is actively ticking
  accumulatedSeconds: number; // real tracked timer seconds (never fabricated)
  diagnosticActivitiesSummary: string;
  actionsPerformed: string;
  partsUsed: string;
  testResults: string;
  finalResolution: string;
  outstandingRecommendations: string;
  internalNotes: string;
  clientFacingNotes: string;
  tasks?: WorkOrderTask[];
  activities: WorkOrderActivity[];
  attachments: AttachmentRef[];
  completedAt: string;
  archived: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface TechnicianJournalEntry {
  id: string;
  readableId: string; // VISIT-0001
  clientId: string;
  visitDate: string;
  visitType: 'Onsite Discovery' | 'Onsite Support' | 'Remote Review' | 'Inspection';
  arrivalTime: string;
  departureTime: string;
  totalOnsiteMinutes: number;
  generalActivities: string;
  equipmentInspected: string[];
  incidentsInvestigated: string[];
  workOrdersCompleted: string[];
  observations: string;
  followUpRequirements: string;
  photos: AttachmentRef[];
  archived: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface MaintenanceSchedule {
  id: string;
  readableId: string; // MAINT-0001
  clientId: string;
  assetId: string;
  maintenanceType: string;
  description: string;
  frequency: MaintenanceFrequency;
  customDays?: number;
  lastCompletedDate: string;
  nextDueDate: string;
  checklist: Array<{id: string; item: string; checked: boolean}>;
  technicianNotes: string;
  status: 'Scheduled' | 'Completed' | 'Paused';
  archived: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface TechnicalDocument {
  id: string;
  readableId: string; // DOC-0001
  clientId: string;
  assetId: string;
  incidentId: string;
  workOrderId: string;
  title: string;
  category: DocumentCategory;
  manufacturer: string;
  description: string;
  contentText: string; // For support emails / pasted notes / guides
  sourceUrl?: string;
  attachment?: AttachmentRef;
  isUnverifiedReference?: boolean;
  archived: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface AIMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  mode: string;
  timestamp: string;
  attachedTo?: string;
  sources?: Array<{title: string; uri: string}>;
  modelUsed?: string;
}

export interface AIConversation {
  id: string;
  title: string;
  clientId: string;
  messages: AIMessage[];
  createdAt: string;
  updatedAt: string;
}

export type ColorPaletteId = 'sakinah' | 'slate' | 'cobalt' | 'carbon' | 'graphite';

export interface ColorPaletteOption {
  id: ColorPaletteId;
  name: string;
  subtitle: string;
  lightSwatches: {bg: string; surface: string; accent: string; secondary: string};
  darkSwatches: {bg: string; surface: string; accent: string; secondary: string};
}

export const COLOR_PALETTES: ColorPaletteOption[] = [
  {
    id: 'slate',
    name: 'Slate & Steel Blue',
    subtitle: 'Crisp architectural slate with electric cobalt accent',
    lightSwatches: {bg: '#F1F5F9', surface: '#FFFFFF', accent: '#2563EB', secondary: '#0EA5E9'},
    darkSwatches: {bg: '#0B1120', surface: '#111827', accent: '#3B82F6', secondary: '#38BDF8'},
  },
  {
    id: 'cobalt',
    name: 'Midnight Navy & Sky',
    subtitle: 'Deep maritime navy with crisp cyan-sky accent',
    lightSwatches: {bg: '#EFF6FF', surface: '#FFFFFF', accent: '#0284C7', secondary: '#2563EB'},
    darkSwatches: {bg: '#070F1C', surface: '#0E1A2B', accent: '#38BDF8', secondary: '#60A5FA'},
  },
  {
    id: 'carbon',
    name: 'Obsidian & Indigo',
    subtitle: 'Pure monochrome charcoal with crisp indigo accent',
    lightSwatches: {bg: '#F8FAFC', surface: '#FFFFFF', accent: '#4F46E5', secondary: '#0891B2'},
    darkSwatches: {bg: '#09090B', surface: '#141417', accent: '#818CF8', secondary: '#22D3EE'},
  },
  {
    id: 'graphite',
    name: 'Warm Graphite & Copper',
    subtitle: 'Neutral charcoal with warm copper accent',
    lightSwatches: {bg: '#F7F5F2', surface: '#FFFFFF', accent: '#C2410C', secondary: '#0284C7'},
    darkSwatches: {bg: '#121110', surface: '#1C1A17', accent: '#FB923C', secondary: '#38BDF8'},
  },
  {
    id: 'sakinah',
    name: 'Classic Sakinah (Teal & Gold)',
    subtitle: 'Signature deep teal-green with warm gold accent',
    lightSwatches: {bg: '#F6F5F0', surface: '#FFFFFF', accent: '#D8A842', secondary: '#36A9E1'},
    darkSwatches: {bg: '#091819', surface: '#102326', accent: '#D8A842', secondary: '#36A9E1'},
  },
];

export type DesignLayoutMode = 'editorial' | 'workbench' | 'swiss' | 'tiles';

export interface DesignLayoutOption {
  id: DesignLayoutMode;
  name: string;
  tagline: string;
  description: string;
}

export const DESIGN_LAYOUTS: DesignLayoutOption[] = [
  {
    id: 'editorial',
    name: 'Editorial Ledger',
    tagline: 'Open canvas · Zero tiles',
    description: 'Clean typographic hierarchy with hairline dividers directly on canvas—no boxed wrappers around lists or metrics.',
  },
  {
    id: 'workbench',
    name: 'Ops Workbench',
    tagline: 'Split-pane · Live inspector',
    description: 'Desktop engineering split-view with persistent station rails and side-by-side master-detail queues.',
  },
  {
    id: 'swiss',
    name: 'Swiss Canvas',
    tagline: '2-col bands · Station units',
    description: 'Open Swiss label-and-content bands for data, reserving tactile tiles strictly for physical hardware stations.',
  },
  {
    id: 'tiles',
    name: 'Original Panels',
    tagline: 'Boxed containers',
    description: 'Previous boxed tile layout kept available for side-by-side comparison.',
  },
];

export interface AppSettings {
  id: string;
  technicianName: string;
  businessName: string;
  contactEmail: string;
  contactPhone: string;
  defaultClientId: string;
  timeZone: string;
  dateFormat: 'MM/DD/YYYY' | 'YYYY-MM-DD';
  theme: 'dark' | 'light';
  colorPalette?: ColorPaletteId;
  pinEnabled: boolean;
  pinHash: string;
  aiIncludeContext: boolean;
  createdAt?: string;
  updatedAt?: string;
}

export interface AppDatabasePayload {
  schemaVersion: number;
  exportedAt: string;
  clients: Client[];
  stations: Station[];
  assetModels: AssetModel[];
  assets: Asset[];
  incidents: Incident[];
  workOrders: WorkOrder[];
  journalEntries: TechnicianJournalEntry[];
  maintenanceSchedules: MaintenanceSchedule[];
  documents: TechnicalDocument[];
  aiConversations: AIConversation[];
  settings: AppSettings;
}

export type PrimaryTab = 'dashboard' | 'assets' | 'incidents' | 'workOrders' | 'more';
export type MoreSubView =
  | 'menu'
  | 'trending'
  | 'ai'
  | 'journal'
  | 'maintenance'
  | 'documents'
  | 'clients'
  | 'backup'
  | 'settings';

export interface PortalInvite {
  id: string;
  ownerId: string;
  clientId: string;
  clientName: string;
  clientReadableId: string;
  contactEmail: string;
  contactName: string;
  active: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface PortalAssetSummary {
  id: string;
  readableId: string;
  name: string;
  category: string;
  location: string;
  stationName: string;
  status: AssetStatus;
}

export interface PortalSite {
  id: string;
  ownerId: string;
  clientId: string;
  businessName: string;
  businessCategory: string;
  city: string;
  state: string;
  technicianBusinessName: string;
  technicianContactEmail: string;
  technicianContactPhone: string;
  authorizedEmails: string[];
  assets: PortalAssetSummary[];
  createdAt: string;
  updatedAt: string;
}

export interface PortalTicketTimelineEntry {
  id: string;
  status: IncidentStatus;
  timestamp: string;
  note: string;
}

export interface PortalTicket {
  id: string;
  ownerId: string;
  clientId: string;
  authorizedEmails: string[];
  readableId: string;
  assetId: string;
  assetName: string;
  title: string;
  description: string;
  symptoms: string;
  customerImpact: string;
  severity: IncidentSeverity;
  status: IncidentStatus;
  publicResolution: string;
  publicTimeline: PortalTicketTimelineEntry[];
  reportedByName: string;
  reportedByEmail: string;
  reportedByUid: string;
  attachments: AttachmentRef[];
  archived: boolean;
  createdAt: string;
  updatedAt: string;
}

export type PortalAssetActionType = 'add' | 'remove';

export interface PortalAssetAction {
  id: string;
  ownerId: string;
  clientId: string;
  authorizedEmails: string[];
  action: PortalAssetActionType;
  assetId: string;
  assetSummary: PortalAssetSummary;
  actorName: string;
  actorEmail: string;
  actorUid: string;
  processed: boolean;
  createdAt: string;
  updatedAt: string;
}

