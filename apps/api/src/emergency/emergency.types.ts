export type EmergencyEventStatus =
  | 'CREATED'
  | 'LOCATION_PENDING'
  | 'ACTIVE'
  | 'CANCELLED'
  | 'CLOSED';

export type EmergencyLocationStatus = 'PENDING' | 'CAPTURED' | 'UNAVAILABLE' | 'MANUAL';

export type NotificationChannel = 'SMS';

export type NotificationStatus =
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

export type OutboxJobType =
  | 'ENRICH_EVENT'
  | 'SEND_SMS'
  | 'RECONCILE_DLR'
  | 'SEND_CANCELLATION_SMS';

export type OutboxJobState = 'PENDING' | 'PROCESSING' | 'COMPLETED' | 'RETRY_PENDING' | 'FAILED';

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

export interface EmergencyEvent {
  id: string;
  publicId: string;
  userId: string;
  patientName: string;
  patientPhone: string;
  helperName: string;
  helperPhone: string;
  status: EmergencyEventStatus;
  locationStatus: EmergencyLocationStatus;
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
  smsStatus: NotificationStatus | 'PENDING';
  smsStatusMessage: string;
  smsTemplateKey: string | null;
  smsProviderMessageId: string | null;
  smsProviderBatchId: string | null;
  smsAcceptedAt: string | null;
  smsDeliveredAt: string | null;
  helperMessage?: string;
  notificationStatus: string;
  notificationMessage: string;
  cancellationSmsStatus: NotificationStatus | 'PENDING' | 'NOT_REQUESTED';
  cancellationSmsMessage: string;
  idempotencyKey: string | null;
  shareTokenHash: string | null;
  shareTokenSeed: string | null;
  shareTokenExpiresAt: string | null;
  shareTokenRevokedAt: string | null;
  cancelledAt: string | null;
  cancelledReason: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface NotificationRecord {
  id: string;
  eventId: string;
  recipientUserId: string | null;
  recipientPhoneMasked: string | null;
  recipientPhoneHash: string | null;
  channel: NotificationChannel;
  providerName: 'TWILIO' | 'SMSALERT';
  templateKey: string | null;
  providerMessageId: string | null;
  providerBatchId: string | null;
  providerReference: string | null;
  providerStatus: string | null;
  status: NotificationStatus;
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

export interface OutboxJob {
  id: string;
  key: string;
  eventId: string;
  type: OutboxJobType;
  state: OutboxJobState;
  attempts: number;
  nextAttemptAt: string;
  lastErrorSafe: string | null;
  payload?: Record<string, unknown>;
  createdAt: string;
  updatedAt: string;
}

export interface EmergencyEventView
  extends Omit<EmergencyEvent, 'shareTokenHash' | 'shareTokenSeed' | 'idempotencyKey'> {
  shareToken?: string;
  helperUrl?: string;
  idempotent?: boolean;
  disclaimer?: string;
  notifications?: Array<Omit<NotificationRecord, 'recipientPhoneHash'>>;
}

export const EVENTS_KEY = 'emergency-events';
export const NOTIFICATIONS_KEY = 'emergency-notifications';
export const AMBULANCE_KEY = 'ambulance-directory';
export const OUTBOX_KEY = 'emergency-outbox';

export const DISCLAIMER =
  'Emergency Intelligence is a communication aid, not a dispatch service. It cannot guarantee that help has been sent, an ambulance is available, or a hospital has capacity. Call 112 for emergencies.';

/** @deprecated Retained only for reading legacy event records. */
export const EMERGENCY_SMS_VARIABLES = [
  'patient_name',
  'patient_phone',
  'patient_location',
  'patient_map_url',
  'hospital_name',
  'hospital_address',
  'hospital_phone',
  'hospital_map_url',
  'ambulance_phone',
] as const;

export type EmergencySmsVariable = (typeof EMERGENCY_SMS_VARIABLES)[number];
export type EmergencySmsValues = Record<EmergencySmsVariable, string>;
