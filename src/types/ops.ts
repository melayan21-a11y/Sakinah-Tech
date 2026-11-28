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
  pinEnabled: boolean;
  pinHash: string;
  aiIncludeContext: boolean;
}

export interface AppDatabasePayload {
  schemaVersion: number;
  exportedAt: string;
  clients: Client[];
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
