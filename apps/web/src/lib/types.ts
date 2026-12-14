export type Language = 'en' | 'hi' | 'mr';

export interface Profile {
  id: string;
  email: string | null;
  fullName: string;
  phone: string;
  city: string;
  preferredLanguage: Language;
  avatarUrl: string;
  createdAt: string | null;
  updatedAt: string | null;
  source: 'database' | 'metadata';
  roles?: ProfileRoles;
}

export interface HospitalResult {
  id: string;
  name: string;
  address: string;
  lat: number;
  lng: number;
  rating?: number;
  ratingCount?: number;
  openNow?: boolean;
  openingHours?: string[];
  openingHoursText?: string;
  phone?: string;
  email?: string;
  website?: string;
  operator?: string;
  emergencyDepartment?: boolean;
  beds?: number;
  specialties?: string[];
  types: string[];
  distanceMeters?: number;
  source: 'google' | 'openstreetmap';
  businessStatus?: string;
  retrievedAt: string;
}

export interface SearchResponse {
  results: HospitalResult[];
  center: { lat: number; lng: number; label?: string };
  source: 'google' | 'openstreetmap';
  count: number;
  degraded: boolean;
  notice: string;
  retrievedAt: string;
}

export interface DocumentItem {
  id: string;
  name: string;
  label: string;
  size: number;
  mimeType: string;
  createdAt: string | null;
  path: string;
}

export interface DocumentsResponse {
  documents: DocumentItem[];
  count: number;
}

export type VaultAnalysisStatus = 'completed' | 'partial' | 'unavailable' | 'failed';

export interface VaultFinding {
  finding: string;
  documentValue: string;
  plainLanguageExplanation: string;
  sourcePage?: number | null;
  confidence?: 'high' | 'medium' | 'low' | null;
}

export interface VaultExtractionNotes {
  method: string;
  pagesProcessed?: number | null;
  warnings: string[];
  ocrConfidence?: number | null;
  charactersExtracted: number;
}

export interface VaultAnalysis {
  status: VaultAnalysisStatus;
  documentType: string;
  contextSummary: string;
  overview: string[];
  findingsNote: string;
  findings: VaultFinding[];
  safetyContext: string[];
  extractionNotes: VaultExtractionNotes;
  disclaimer: string;
  provider: string;
  model: string;
  message?: string | null;
  analysisId?: string;
}

export interface AnalysisHistoryItem {
  id: string;
  document_id: string;
  provider: string;
  model: string;
  status: VaultAnalysisStatus;
  result_json: VaultAnalysis;
  extraction_metadata?: Record<string, unknown>;
  created_at: string | null;
}

export interface AnalysisHistoryResponse {
  analyses: AnalysisHistoryItem[];
  available: boolean;
  source?: 'database' | 'storage';
}

export interface AnalyzerStatus {
  configured: boolean;
  provider: string;
  model: string;
  apiMode?: string;
  modelListed?: boolean | null;
  visionConfigured: boolean;
  ocrAvailable: boolean;
  message: string;
}

export interface ChatTurn {
  role: 'user' | 'assistant';
  content: string;
}

export interface ReportedSymptom {
  wording: string;
  start: number;
  end: number;
}

export interface SymptomRedFlag {
  id: string;
  label: string;
  matchedText: string;
  guidance: string;
}

export interface SymptomFollowUp {
  id: string;
  question: string;
}

export interface SymptomIntakeResponse {
  reportedSymptoms: ReportedSymptom[];
  redFlags: SymptomRedFlag[];
  emergency: boolean;
  emergencyGuidance?: string | null;
  followUpQuestions: SymptomFollowUp[];
  summary: string;
  nextSteps: string[];
  nextStepsSource: 'ai' | 'rules';
  disclaimer: string;
  language: Language;
  requestId: string;
}

export interface ChatAttachmentInfo {
  filename: string;
  mimeType: string;
  extractionStatus: 'readable' | 'partial' | 'unreadable';
  method: string;
  pagesProcessed?: number | null;
  ocrConfidence?: number | null;
  warnings: string[];
  charactersExtracted: number;
}

export interface ChatResponse {
  reply: string;
  model: string;
  provider: string;
  language: Language;
  request_id: string;
  latency_ms: number;
  safety_notice: string;
  attachment?: ChatAttachmentInfo | null;
}

// ── Intelligence modules ───────────────────────────────────────────────

export interface ProfileRoles {
  isAdmin: boolean;
  isDoctor: boolean;
}

export type EmergencySmsStatus =
  | 'PENDING'
  | 'QUEUED'
  | 'PROCESSING'
  | 'PROVIDER_ACCEPTED'
  | 'SENT'
  | 'DELIVERED'
  | 'UNDELIVERED'
  | 'DELIVERY_DELAYED'
  | 'DRY_RUN'
  | 'BLOCKED_BY_TEST_LIMIT'
  | 'BLOCKED_BY_SEGMENT_LIMIT'
  | 'FAILED_TEMPORARY'
  | 'FAILED_PERMANENT'
  | 'FAILED_CONFIGURATION'
  | 'UNKNOWN'
  | 'RETRY_PENDING'
  | 'CANCELLED'
  | 'NOT_CONFIGURED';

export interface EmergencyProfile {
  userId: string;
  patientName: string;
  patientPhone: string;
  helperName: string;
  helperPhone: string;
  relationship: string;
  consentConfirmed: boolean;
  consentConfirmedAt: string | null;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface EmergencySmsProviderStatus {
  provider: string;
  sdk: string;
  enabled: boolean;
  configured: boolean;
  testMode: boolean;
  dryRun: boolean;
  senderMasked: string;
  accountSidSuffix: string | null;
  dailyCount: number;
  dailyCap: number;
  allowlistConfigured: boolean;
  allowlistCount: number;
  statusCallbackConfigured: boolean;
  maxSegments: number;
  maxPerSos?: number;
  message: string;
}

export interface EmergencyProfileResponse {
  profile: EmergencyProfile | null;
  smsStatus: EmergencySmsProviderStatus;
  helperSmsReady: boolean;
  ownerPhoneConfigured: boolean;
  ownerPhoneMasked: string | null;
  disclaimer: string;
}

export interface EmergencyNotification {
  id: string;
  eventId: string;
  recipientUserId: string | null;
  recipientPhoneMasked: string | null;
  channel: 'SMS';
  providerName: string;
  templateKey: string | null;
  providerMessageId: string | null;
  providerBatchId: string | null;
  providerReference: string | null;
  providerStatus: string | null;
  status: EmergencySmsStatus;
  deduplicationKey: string;
  attemptCount: number;
  lastAttemptAt: string | null;
  acceptedAt: string | null;
  deliveredAt: string | null;
  failedAt: string | null;
  errorCode: string | null;
  errorMessageSafe: string | null;
  message: string;
  createdAt: string;
  updatedAt: string;
}

export interface EmergencyEvent {
  id: string;
  publicId: string;
  userId: string;
  patientName: string;
  patientPhone: string;
  helperName: string;
  helperPhone: string;
  status: 'CREATED' | 'LOCATION_PENDING' | 'ACTIVE' | 'CANCELLED' | 'CLOSED';
  locationStatus: 'PENDING' | 'CAPTURED' | 'UNAVAILABLE' | 'MANUAL';
  latitude: number | null;
  longitude: number | null;
  accuracyMeters: number | null;
  locationCapturedAt: string | null;
  locationSource: string | null;
  formattedAddress: string | null;
  googleMapsUrl: string | null;
  nearestHospitalPlaceId: string | null;
  nearestHospitalName: string | null;
  nearestHospitalAddress: string | null;
  nearestHospitalPhone: string | null;
  nearestHospitalMapsUrl: string | null;
  nearestHospitalDistanceMeters: number | null;
  ambulanceServiceId: string | null;
  ambulanceName: string | null;
  ambulancePhone: string | null;
  ambulanceLastVerifiedAt: string | null;
  smsStatus: EmergencySmsStatus;
  smsStatusMessage: string;
  smsTemplateKey: string | null;
  smsProviderMessageId: string | null;
  smsProviderBatchId: string | null;
  smsAcceptedAt: string | null;
  smsDeliveredAt: string | null;
  helperMessage?: string;
  notificationStatus: string;
  notificationMessage: string;
  cancellationSmsStatus: EmergencySmsStatus | 'NOT_REQUESTED';
  cancellationSmsMessage: string;
  cancelledAt: string | null;
  cancelledReason: string | null;
  createdAt: string;
  updatedAt: string;
  shareToken?: string;
  helperUrl?: string;
  idempotent?: boolean;
  message?: string;
  notifications?: EmergencyNotification[];
}

export interface EmergencyEventList {
  items: EmergencyEvent[];
  disclaimer: string;
}

export interface EmergencyPlace {
  id: string;
  name: string;
  address: string;
  latitude: number | null;
  longitude: number | null;
  phone: string | null;
  mapsUrl: string;
  types: string[];
}

export interface EmergencyPlaceLookup {
  available: boolean;
  source: 'google_places';
  hospitals?: EmergencyPlace[];
  pharmacies?: EmergencyPlace[];
  message?: string;
}

export interface AmbulanceService {
  id: string;
  name: string;
  phone: string;
  displayPhone: string;
  address: string | null;
  city: string;
  serviceAreas: string[];
  latitude: number | null;
  longitude: number | null;
  verificationStatus: 'VERIFIED' | 'UNVERIFIED' | 'STALE' | 'DISABLED';
  lastVerifiedAt: string | null;
  verifiedByUserId: string | null;
  isActive: boolean;
  isDemo: boolean;
  sourceUrl: string | null;
  notes: string;
  isFresh?: boolean;
  isStale?: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface AmbulanceList {
  items: AmbulanceService[];
  verifiedOnly?: boolean;
  disclaimer?: string;
}

export interface EmergencyProviderStatus {
  featureEnabled: boolean;
  sms: EmergencySmsProviderStatus;
  google: {
    configured: boolean;
    phoneFieldsEnabled: boolean;
    radiusMeters: number;
    maxResults: number;
  };
  lastSmsRequestAt: string | null;
  lastSmsStatus: string | null;
  lastSmsError: string | null;
  enrichmentDeadlineMs: number;
}

export interface SharedEmergencyEvent {
  publicId: string;
  status: string;
  patientName: string;
  patientPhone: string | null;
  helperName: string;
  locationStatus: string;
  latitude: number | null;
  longitude: number | null;
  accuracyMeters: number | null;
  locationCapturedAt: string | null;
  formattedAddress: string | null;
  googleMapsUrl: string | null;
  nearestHospitalName: string | null;
  nearestHospitalAddress: string | null;
  nearestHospitalPhone: string | null;
  nearestHospitalMapsUrl: string | null;
  nearestHospitalDistanceMeters: number | null;
  ambulanceName: string | null;
  ambulancePhone: string | null;
  ambulanceLastVerifiedAt: string | null;
  createdAt: string;
  cancelledAt: string | null;
  smsStatus: string;
  smsStatusMessage: string;
  helperMessage?: string;
  notificationStatus: string;
  notificationMessage: string;
  expiresAt: string;
  disclaimer: string;
}

export interface HelperEmergencyIncident {
  id: string;
  publicId: string;
  status: string;
  patientName: string;
  patientPhone: string | null;
  helperName: string;
  locationStatus: string;
  latitude: number | null;
  longitude: number | null;
  accuracyMeters: number | null;
  locationCapturedAt: string | null;
  formattedAddress: string | null;
  googleMapsUrl: string | null;
  nearestHospitalPlaceId: string | null;
  nearestHospitalName: string | null;
  nearestHospitalAddress: string | null;
  nearestHospitalPhone: string | null;
  nearestHospitalMapsUrl: string | null;
  nearestHospitalDistanceMeters: number | null;
  ambulanceName: string | null;
  ambulancePhone: string | null;
  ambulanceLastVerifiedAt: string | null;
  smsStatus: string;
  smsStatusMessage: string;
  helperMessage?: string;
  notificationStatus: string;
  notificationMessage: string;
  createdAt: string;
  cancelledAt: string | null;
  disclaimer: string;
}

export interface MedicineIngredient {
  name: string;
  strength: string;
}

export interface MedicineSource {
  name: string;
  url: string;
  region: 'US' | 'IN';
  lastUpdated: string | null;
  type: 'official' | 'web_product';
}

export interface MedicineLabelSection {
  title: string;
  text: string;
}

export interface MedicineSourceHealth {
  id: string;
  name: string;
  region: string;
  status: string;
  configured: boolean;
  itemCount?: number;
  retrievedAt?: string | null;
  sourceUpdatedAt?: string | null;
  cacheStatus?: string;
  url?: string;
  termsUrl?: string;
  note?: string;
}

export interface MedicineProductInfo {
  retailer: string;
  pack: string;
  price: string;
  mrp: string;
  imageUrl: string;
}

export interface MedicineRecord {
  id: string;
  displayName: string;
  brandName: string | null;
  genericName: string;
  ingredients: MedicineIngredient[];
  dosageForm: string;
  route: string;
  manufacturer: string | null;
  source: MedicineSource;
  dataStatus: 'source-backed';
  overview: string;
  uses: string[];
  sideEffects: string[];
  warnings: string[];
  storage: string;
  prescriptionOnly: boolean | null;
  sourceId?: string;
  sourceRecordId?: string;
  region?: 'US' | 'IN';
  retrievedAt?: string;
  sourceUpdatedAt?: string | null;
  cacheStatus?: 'live' | 'cached';
  labelSections?: MedicineLabelSection[];
  sourceRecordUrl?: string;
  product?: MedicineProductInfo;
}

export interface MedicineSearchResponse {
  items: MedicineRecord[];
  page: number;
  hasMore: boolean;
  total: number;
  sourceNotice: string;
  sources: MedicineSourceHealth[];
  coverage: { requestedRegion: string; complete: boolean; message: string };
  retrievedAt: string;
}

export interface MedicineDetailResponse {
  medicine: MedicineRecord;
  disclaimer: string;
}

export interface MedicineCompareResponse {
  items: MedicineRecord[];
  differences: {
    ingredients: string[];
    dosageForm: string[];
    route: string[];
    manufacturer: string[];
    region: string[];
    prescriptionOnly: string[];
  };
  caution: string;
  disclaimer: string;
}

export interface UserMedicine {
  id: string;
  userId: string;
  medicineId: string | null;
  name: string;
  genericName: string;
  strength: string;
  form: string;
  instructions: string;
  notes: string;
  startDate: string | null;
  endDate: string | null;
  status: 'active' | 'completed' | 'archived';
  sourceClassification?: 'catalogue_linked' | 'prescription_confirmed' | 'user_entered';
  sourcePrescriptionId: string | null;
  confirmedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface PrescriptionMedicineCandidate {
  name: string;
  strength: string;
  form: string;
  frequency: string;
  duration: string;
  confidence: 'high' | 'medium' | 'low';
  rawText: string;
}

export interface PrescriptionExtraction {
  text: string;
  medicines: PrescriptionMedicineCandidate[];
  notes: string[];
  method: string;
  provider?: string;
  model?: string;
}

export interface PrescriptionRecord {
  id: string;
  userId: string;
  fileName: string;
  mimeType: string;
  size: number;
  storagePath: string;
  status: 'uploaded' | 'processing' | 'extracted' | 'confirmed' | 'failed';
  extraction: PrescriptionExtraction | null;
  error: string | null;
  createdAt: string;
  processedAt: string | null;
  confirmedAt: string | null;
}

export interface MedicationReminder {
  id: string;
  userId: string;
  userMedicineId: string;
  medicineName: string;
  times: string[];
  frequency: 'daily' | 'weekly' | 'custom';
  startDate: string;
  endDate: string | null;
  timezone: string;
  enabled: boolean;
  lastStatus: 'taken' | 'skipped' | 'missed' | null;
  lastStatusAt: string | null;
  history: Array<{ status: string; at: string; scheduledTime?: string }>;
  createdAt: string;
  updatedAt: string;
}

export interface PriceReference {
  name: string;
  url: string;
  description: string;
}

export interface PriceReferenceResponse {
  references: PriceReference[];
  disclaimer: string;
}

export interface Specialty {
  id: string;
  name: string;
  slug: string;
  description: string;
  isActive: boolean;
}

export interface DoctorQualification {
  qualification: string;
  institution: string;
  year: number | null;
}

export interface DoctorClinic {
  id: string;
  name: string;
  address: string;
  city: string;
  state: string;
  postalCode: string;
  latitude: number;
  longitude: number;
  publicPhone: string;
  website?: string | null;
  timezone?: string;
  sourceType?: 'medicare_provider' | 'demo';
  updatedAt?: string;
  isDemo: boolean;
}

export interface DoctorSummary {
  id: string;
  name: string;
  specialties: string[];
  primarySpecialtyId: string;
  experienceYears: number;
  qualifications: DoctorQualification[];
  bio: string;
  consultationFee: number;
  currency: 'INR';
  verificationStatus: 'demo' | 'pending' | 'verified' | 'unverified' | 'rejected';
  verificationLabel?: string;
  verificationExplanation: string;
  verificationScope?: string | null;
  verificationMethod?: 'nmr_manual' | 'hpr' | 'other' | null;
  verificationSource?: string | null;
  verificationCheckedAt?: string | null;
  verificationNextReviewAt?: string | null;
  systemOfMedicine?: string | null;
  sourceType?: 'medicare_provider' | 'demo';
  sourceRecordId?: string;
  profileUpdatedAt?: string;
  isDemo: boolean;
  publicEmail: string;
  publicPhone: string;
  languages: string[];
  consultationTypes: Array<'in_person' | 'video'>;
  clinics: DoctorClinic[];
  profileStatus: string;
}

export interface AvailabilitySlot {
  id: string;
  doctorId: string;
  clinicId: string;
  startAt: string;
  endAt: string;
  consultationType: 'in_person' | 'video';
  status: 'available' | 'booked';
  sourceType?: string;
  fetchedAt?: string;
  validUntil?: string | null;
}

export interface DoctorSearchResponse {
  items: DoctorSummary[];
  page: number;
  hasMore: boolean;
  total: number;
  disclaimer: string;
  sources: Array<{
    id: string;
    name: string;
    status: string;
    itemCount: number;
    configured: boolean;
    region: string;
    note: string;
  }>;
  coverage: { complete: boolean; message: string };
  retrievedAt: string;
}

export interface DoctorPlace {
  id: string;
  name: string;
  address: string;
  latitude: number | null;
  longitude: number | null;
  phone: string | null;
  mapsUrl: string;
  types: string[];
  rating?: number;
  ratingCount?: number;
  website?: string | null;
  openNow?: boolean;
  openingHours?: string[];
  source: 'google_places';
  label: string;
  isParticipatingProvider: false;
  isBookable: false;
}

export interface DoctorPlacesResponse {
  items: DoctorPlace[];
  total: number;
  configured: boolean;
  query: string;
  source: 'google_places';
  retrievedAt: string;
  message: string;
  disclaimer: string;
}

export interface DoctorDetailResponse {
  doctor: DoctorSummary;
  availability: AvailabilitySlot[];
  availabilityFetchedAt?: string;
  availabilityValidUntil?: string | null;
  clinicTimezone?: string;
  sourceType?: string;
  disclaimer: string;
}

export interface SpecialtySuggestion {
  specialtyId: string;
  name: string;
  reason: string;
}

export interface SpecialtyRecommendationResponse {
  suggestions: SpecialtySuggestion[];
  emergency: boolean;
  emergencyGuidance: string | null;
  disclaimer: string;
  provider: string;
  model: string | null;
}



export interface Appointment {
  id: string;
  publicId: string;
  patientId: string;
  patientName: string;
  patientEmail: string;
  patientPhone: string;
  doctorId: string;
  doctorName: string;
  clinicId: string;
  clinicName: string;
  availabilityId: string;
  startAt: string;
  endAt: string;
  consultationType: 'in_person' | 'video';
  patientNote: string;
  status: 'pending' | 'confirmed' | 'declined' | 'cancelled' | 'completed';
  createdAt: string;
  updatedAt: string;
  decisionAt: string | null;
  decisionBy: string | null;
  decisionReason: string | null;
  cancelledAt: string | null;
  cancelReason: string | null;
  notificationStatus: string;
  clinicTimezone?: string | null;
}

export interface AppointmentList {
  items: Appointment[];
  disclaimer?: string;
}

export interface AppointmentCreateResponse {
  appointment: Appointment;
  message: string;
  emailStatus: string;
  idempotent?: boolean;
}

export interface AdminDoctor extends DoctorSummary {
  registrationNumberMasked: string | null;
  registrationBody?: string | null;
  nmrId?: string | null;
  hprId?: string | null;
  hasRegistrationEvidence?: boolean;
  consentToVerify?: boolean;
  consentAt?: string | null;
  verificationHistory: Array<{
    status: string;
    at: string;
    note: string;
    reviewerId: string | null;
  }>;
  createdAt: string;
  updatedAt: string;
}

export interface AdminDoctorList {
  items: AdminDoctor[];
}

export interface AuditEntry {
  id: string;
  actorId: string | null;
  action: string;
  entityType: string;
  entityId: string;
  metadata: Record<string, unknown>;
  createdAt: string;
}

export interface AuditList {
  items: AuditEntry[];
}
