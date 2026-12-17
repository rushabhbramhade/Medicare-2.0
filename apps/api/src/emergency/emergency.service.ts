import { createHash, createHmac, randomBytes, randomUUID } from 'crypto';
import {
  BadRequestException,
  Injectable,
  Logger,
  NotFoundException,
  OnModuleDestroy,
  UnauthorizedException,
  OnModuleInit,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { AuditService } from '../common/audit.service';
import { GoogleMapsService, PlaceLookup } from '../common/google-maps.service';
import { JsonStoreService } from '../common/json-store.service';
import { RolesService } from '../common/roles.service';
import { SupabaseService } from '../common/supabase.service';
import { AuthenticatedUser } from '../common/types';
import { AMBULANCES, AmbulanceService } from './ambulance.seed';
import {
  AmbulanceDto,
  CancelEmergencyEventDto,
  CreateEmergencyEventDto,
  EmergencyProfileDto,
  UpdateAmbulanceDto,
  VerifyAmbulanceDto,
} from './emergency.dto';
import { TwilioSmsProvider } from './twilio-sms.provider';
import {
  AMBULANCE_KEY,
  DISCLAIMER,
  EVENTS_KEY,
  EmergencyEvent,
  EmergencyEventView,
  EmergencyProfile,
  NOTIFICATIONS_KEY,
  NotificationRecord,
  NotificationStatus,
  OUTBOX_KEY,
  OutboxJob,
  OutboxJobType,
} from './emergency.types';

interface JobOutcome {
  deferUntil?: string;
  retry?: boolean;
  error?: string;
}

const ENRICH_KEY = 'ENRICH_EVENT';
const SMS_KEY = 'SEND_SMS';

@Injectable()
export class EmergencyService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(EmergencyService.name);
  private timer: NodeJS.Timeout | null = null;
  private processing = false;

  constructor(
    private readonly store: JsonStoreService,
    private readonly config: ConfigService,
    private readonly google: GoogleMapsService,
    private readonly audit: AuditService,
    private readonly roles: RolesService,
    private readonly supabase: SupabaseService,
    private readonly twilio: TwilioSmsProvider,
  ) {}

  onModuleInit(): void {
    this.timer = setInterval(() => {
      void this.tick();
    }, 2000);
    this.timer.unref?.();
  }

  onModuleDestroy(): void {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
  }

  private profileKey(userId: string): string {
    return `emergency-profile-${userId}`;
  }

  private get appBaseUrl(): string {
    return (
      this.config.get<string>('APP_BASE_URL') ||
      this.config.get<string>('NEXT_PUBLIC_APP_URL') ||
      'http://localhost:12000'
    ).replace(/\/$/, '');
  }

  private get emergencyLinkBaseUrl(): string {
    return (this.config.get<string>('EMERGENCY_LINK_BASE_URL') || this.appBaseUrl).replace(/\/$/, '');
  }

  private get featureEnabled(): boolean {
    return this.config.get<string>('EMERGENCY_FEATURE_ENABLED') !== 'false';
  }

  private get deadlineMs(): number {
    return this.numberConfig('EMERGENCY_ENRICHMENT_DEADLINE_MS', 8000, 3000, 30000);
  }

  private get hospitalRadiusMeters(): number {
    return this.numberConfig('EMERGENCY_DEFAULT_HOSPITAL_RADIUS_METERS', 5000, 200, 20000);
  }

  private get maxHospitalResults(): number {
    return this.numberConfig('EMERGENCY_MAX_HOSPITAL_RESULTS', 5, 1, 20);
  }

  private get shareTokenTtlMinutes(): number {
    return this.numberConfig('EMERGENCY_SHARE_TOKEN_TTL_MINUTES', 1440, 15, 10080);
  }

  private get googlePhoneFieldsEnabled(): boolean {
    return this.config.get<string>('GOOGLE_PLACES_PHONE_FIELDS_ENABLED') === 'true';
  }

  private get revokeShareOnCancel(): boolean {
    return this.config.get<string>('EMERGENCY_REVOKE_SHARE_ON_CANCEL') !== 'false';
  }

  private numberConfig(name: string, fallback: number, min: number, max: number): number {
    const value = Number(this.config.get<string>(name) || fallback);
    if (!Number.isFinite(value)) return fallback;
    return Math.min(Math.max(value, min), max);
  }

  async getSmsStatus() {
    return this.twilio.getStatus();
  }

  async getProfile(user: AuthenticatedUser) {
    const profile = await this.store.read<EmergencyProfile | null>(this.profileKey(user.id), null);
    const ownerPhone = await this.userPhone(user);
    return {
      profile: profile ? this.profileView(profile) : null,
      smsStatus: await this.twilio.getStatus(),
      helperSmsReady: !!profile?.helperPhone && !!normalizePhone(profile.helperPhone),
      ownerPhoneConfigured: !!ownerPhone,
      ownerPhoneMasked: ownerPhone ? maskPhone(ownerPhone) : null,
      disclaimer: DISCLAIMER,
    };
  }

  async saveProfile(user: AuthenticatedUser, dto: EmergencyProfileDto) {
    if (!this.featureEnabled) {
      throw new ServiceUnavailableException('Emergency Intelligence is disabled in this environment.');
    }
    if (!dto.consentConfirmed) {
      throw new BadRequestException(
        'Your helper must agree to be contacted before they can be used as an emergency contact.',
      );
    }
    const existing = await this.store.read<EmergencyProfile | null>(this.profileKey(user.id), null);
    const now = new Date().toISOString();
    const patientName =
      (typeof user.userMetadata.full_name === 'string' && user.userMetadata.full_name.trim()) ||
      user.email?.split('@')[0] ||
      'Patient';
    const patientPhone = normalizePhone(
      dto.patientPhone ||
        (await this.userPhone(user)) ||
        existing?.patientPhone ||
        (typeof user.userMetadata.phone === 'string' ? user.userMetadata.phone : '') ||
        '',
    );
    const profile: EmergencyProfile = {
      userId: user.id,
      patientName,
      patientPhone,
      helperName: dto.helperName.trim(),
      helperPhone: dto.helperPhone,
      relationship: dto.relationship?.trim() || '',
      consentConfirmed: true,
      consentConfirmedAt: existing?.consentConfirmedAt || now,
      isActive: true,
      createdAt: existing?.createdAt || now,
      updatedAt: now,
    };
    await this.store.write(this.profileKey(user.id), profile);
    await this.audit.record(user.id, 'EMERGENCY_PROFILE_SAVED', 'emergency_profile', user.id, {
      consentConfirmed: true,
    });
    return this.profileView(profile);
  }

  async geocodeLocation(query: string) {
    const trimmed = (query || '').trim();
    if (trimmed.length < 2) {
      return {
        available: false,
        message: 'No matching location was found. Call 112 and share your location with your helper.',
      };
    }
    const geocoded = await this.google.geocodeAddress(trimmed);
    if (!geocoded) {
      return {
        available: false,
        message: 'No matching location was found. Call 112 and share your location with your helper.',
      };
    }
    return {
      available: true,
      latitude: geocoded.latitude,
      longitude: geocoded.longitude,
      formattedAddress: geocoded.formattedAddress,
    };
  }

  async createEvent(user: AuthenticatedUser, dto: CreateEmergencyEventDto, idempotencyKey?: string) {
    if (!this.featureEnabled) {
      throw new ServiceUnavailableException('Emergency Intelligence is disabled in this environment.');
    }
    const profile = await this.store.read<EmergencyProfile | null>(this.profileKey(user.id), null);
    if (!profile || !profile.consentConfirmed || !profile.isActive) {
      throw new BadRequestException(
        'Set up an emergency helper and confirm their consent before activating SOS.',
      );
    }

    const key = (idempotencyKey || '').trim() || null;
    const events = await this.store.read<EmergencyEvent[]>(EVENTS_KEY, []);
    if (key) {
      const existing = events.find((event) => event.userId === user.id && event.idempotencyKey === key);
      if (existing) {
        return this.ownerView(existing, {
          idempotent: true,
          helperUrl: await this.helperUrlFor(existing),
        });
      }
    }
    const openEvents = events.filter(
      (event) =>
        event.userId === user.id && ['CREATED', 'LOCATION_PENDING', 'ACTIVE'].includes(event.status),
    );
    if (dto.reactivate) {
      const closedAt = new Date().toISOString();
      for (const previous of openEvents) {
        previous.status = 'CLOSED';
        previous.cancelledAt = closedAt;
        previous.cancelledReason = 'Replaced by a new SOS activation';
        previous.shareTokenRevokedAt = closedAt;
        previous.updatedAt = closedAt;
        await this.persistEvent(previous);
        await this.audit.record(user.id, 'SOS_REPLACED', 'emergency_event', previous.id, {});
      }
    } else {
      const recent = openEvents.find(
        (event) => Date.now() - new Date(event.createdAt).getTime() < 120_000,
      );
      if (recent) {
        return this.ownerView(recent, {
          idempotent: true,
          helperUrl: await this.helperUrlFor(recent),
        });
      }
    }

    const now = new Date().toISOString();
    const location = dto.location;
    const locationUnavailable = !location && dto.locationUnavailable === true;
    const event: EmergencyEvent = {
      id: randomUUID(),
      publicId: `evt_${randomBytes(5).toString('hex')}`,
      userId: user.id,
      patientName: profile.patientName,
      patientPhone: (await this.userPhone(user)) || profile.patientPhone,
      helperName: profile.helperName,
      helperPhone: profile.helperPhone,
      status: location || locationUnavailable ? 'ACTIVE' : 'LOCATION_PENDING',
      locationStatus: location ? 'CAPTURED' : locationUnavailable ? 'UNAVAILABLE' : 'PENDING',
      latitude: location?.latitude ?? null,
      longitude: location?.longitude ?? null,
      accuracyMeters: location?.accuracyMeters ?? null,
      locationCapturedAt: location?.capturedAt || (location ? now : null),
      locationSource: location?.source || (location ? 'browser-geolocation' : null),
      formattedAddress: location?.formattedAddress || null,
      googleMapsUrl:
        location != null ? this.google.mapsUrl(location.latitude, location.longitude) : null,
      nearestHospitalPlaceId: null,
      nearestHospitalName: null,
      nearestHospitalAddress: null,
      nearestHospitalPhone: null,
      nearestHospitalMapsUrl: null,
      nearestHospitalDistanceMeters: null,
      ambulanceServiceId: null,
      ambulanceName: null,
      ambulancePhone: null,
      ambulanceLastVerifiedAt: null,
      smsStatus: 'PENDING',
      smsStatusMessage: 'Preparing the emergency SMS after location and hospital lookup.',
      smsTemplateKey: 'helper_alert',
      smsProviderMessageId: null,
      smsProviderBatchId: null,
      smsAcceptedAt: null,
      smsDeliveredAt: null,
      notificationStatus: 'PENDING',
      notificationMessage: locationUnavailable
        ? 'Location unavailable. Preparing the emergency SMS alert.'
        : 'Emergency event created. Preparing location and SMS alert.',
      cancellationSmsStatus: 'NOT_REQUESTED',
      cancellationSmsMessage: 'No cancellation SMS is sent.',
      idempotencyKey: key,
      shareTokenHash: null,
      shareTokenSeed: null,
      shareTokenExpiresAt: null,
      shareTokenRevokedAt: null,
      cancelledAt: null,
      cancelledReason: null,
      createdAt: now,
      updatedAt: now,
    };

    const share = await this.issueShareTokenForEvent(event);
    await this.store.update<EmergencyEvent[]>(EVENTS_KEY, [], (current) => [...current, event]);
    await this.audit.record(user.id, 'SOS_CREATED', 'emergency_event', event.id, {
      locationStatus: event.locationStatus,
    });

    const firstAttempt = location || locationUnavailable
      ? new Date().toISOString()
      : new Date(Date.now() + this.deadlineMs).toISOString();
    await this.enqueue(ENRICH_KEY as OutboxJobType, event.id, firstAttempt);
    return this.ownerView(event, {
      message: locationUnavailable
        ? 'Emergency event created without location. The SMS alert is being processed.'
        : 'Emergency event created. Location and the SMS alert are being processed.',
      helperUrl: `${this.emergencyLinkBaseUrl}/e/${share.raw}`,
    });
  }

  async retrySms(user: AuthenticatedUser, eventId: string) {
    const event = await this.findEvent(eventId);
    if (event.userId !== user.id) throw new NotFoundException('Emergency event not found.');
    if (event.status === 'CANCELLED' || event.status === 'CLOSED') {
      throw new BadRequestException('This emergency event is no longer active.');
    }
    const retryable = [
      'DRY_RUN',
      'NOT_CONFIGURED',
      'BLOCKED_BY_TEST_LIMIT',
      'BLOCKED_BY_SEGMENT_LIMIT',
      'FAILED_TEMPORARY',
      'FAILED_PERMANENT',
      'FAILED_CONFIGURATION',
      'UNDELIVERED',
      'UNKNOWN',
    ].includes(event.smsStatus);
    if (!retryable) {
      throw new BadRequestException('The SMS is still being processed or cannot be retried in its current state.');
    }
    await this.twilio.releaseBudget(event.id);
    event.smsStatus = 'QUEUED';
    event.smsStatusMessage = 'Emergency SMS queued for a manual retry.';
    event.smsProviderMessageId = null;
    event.smsProviderBatchId = null;
    event.smsAcceptedAt = null;
    event.smsDeliveredAt = null;
    event.updatedAt = new Date().toISOString();
    await this.persistEvent(event);
    await this.enqueue(SMS_KEY as OutboxJobType, event.id, new Date().toISOString(), true);
    await this.audit.record(user.id, 'SMS_RETRY_REQUESTED', 'emergency_event', event.id, {});
    return this.ownerView(event, {
      message: 'SMS retry queued. No automatic retries will be attempted.',
      helperUrl: await this.helperUrlFor(event),
    });
  }

  async listEvents(user: AuthenticatedUser) {
    const events = await this.store.read<EmergencyEvent[]>(EVENTS_KEY, []);
    const items = await Promise.all(
      events
        .filter((event) => event.userId === user.id)
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
        .map(async (event) =>
          this.ownerView(event, { helperUrl: await this.helperUrlFor(event) }),
        ),
    );
    return { items, disclaimer: DISCLAIMER };
  }

  async getEvent(user: AuthenticatedUser, eventId: string) {
    const event = await this.findEvent(eventId);
    if (event.userId !== user.id && !this.roles.isAdmin(user)) {
      throw new NotFoundException('Emergency event not found.');
    }
    const notifications = await this.notificationsFor(event.id);
    return this.ownerView(event, { helperUrl: await this.helperUrlFor(event) }, notifications);
  }

  async getIncident(user: AuthenticatedUser, eventId: string) {
    const event = await this.findEvent(eventId);
    if (event.userId === user.id || this.roles.isAdmin(user)) {
      return this.ownerView(
        event,
        { helperUrl: await this.helperUrlFor(event) },
        await this.notificationsFor(event.id),
      );
    }
    if (await this.isAuthorizedHelper(user, event)) {
      return this.helperView(event);
    }
    throw new NotFoundException('Emergency event not found.');
  }

  async cancelEvent(user: AuthenticatedUser, eventId: string, dto: CancelEmergencyEventDto) {
    const event = await this.findEvent(eventId);
    if (event.userId !== user.id) throw new NotFoundException('Emergency event not found.');
    if (event.status !== 'ACTIVE' && event.status !== 'LOCATION_PENDING' && event.status !== 'CREATED') {
      throw new BadRequestException('Only an active emergency event can be cancelled.');
    }
    event.status = 'CANCELLED';
    event.cancelledAt = new Date().toISOString();
    event.cancelledReason = dto.reason?.trim() || 'Cancelled by patient';
    event.updatedAt = event.cancelledAt;
    if (this.revokeShareOnCancel) event.shareTokenRevokedAt = event.cancelledAt;
    event.cancellationSmsStatus = 'NOT_REQUESTED';
    event.cancellationSmsMessage = 'No cancellation SMS is sent. Tell your helper directly.';
    event.notificationMessage = 'Emergency event cancelled by the patient.';
    await this.persistEvent(event);
    await this.audit.record(user.id, 'SOS_CANCELLED', 'emergency_event', event.id, {
      reasonProvided: !!dto.reason,
    });
    return this.ownerView(event);
  }

  async getHospitals(user: AuthenticatedUser, eventId: string): Promise<PlaceLookup> {
    const event = await this.findEvent(eventId);
    if (event.userId !== user.id && !this.roles.isAdmin(user)) {
      throw new NotFoundException('Emergency event not found.');
    }
    if (event.latitude == null || event.longitude == null) {
      return {
        available: false,
        source: 'google_places',
        hospitals: [],
        message: 'Location is unavailable for this event. Use the Google Maps link or call 112.',
      };
    }
    return this.hospitalLookup(event.latitude, event.longitude);
  }

  async getAmbulances(user: AuthenticatedUser, eventId?: string) {
    let event: EmergencyEvent | null = null;
    if (eventId) {
      event = await this.findEvent(eventId);
      if (event.userId !== user.id && !this.roles.isAdmin(user)) {
        throw new NotFoundException('Emergency event not found.');
      }
    }
    const items = event ? await this.matchAmbulances(event) : await this.allVerifiedAmbulances();
    return {
      items: items.map((service) => this.ambulanceView(service)),
      verifiedOnly: true,
      disclaimer:
        'Verified directory entries only. Medicare AI does not dispatch ambulances and cannot confirm availability. Call 108 or 112.',
    };
  }

  async issueShareToken(user: AuthenticatedUser, eventId: string) {
    const event = await this.findEvent(eventId);
    if (event.userId !== user.id) throw new NotFoundException('Emergency event not found.');
    if (event.status === 'CANCELLED' || event.status === 'CLOSED') {
      throw new BadRequestException('This emergency event is no longer active.');
    }
    const token = await this.issueShareTokenForEvent(event);
    await this.persistEvent(event);
    await this.audit.record(user.id, 'SHARE_TOKEN_CREATED', 'emergency_event', event.id, {
      expiresAt: event.shareTokenExpiresAt,
    });
    return {
      token: token.raw,
      helperUrl: `${this.emergencyLinkBaseUrl}/e/${token.raw}`,
      expiresAt: event.shareTokenExpiresAt,
    };
  }

  async getSharedEvent(rawToken: string, audit = true) {
    const hash = this.hashToken(rawToken);
    const events = await this.store.read<EmergencyEvent[]>(EVENTS_KEY, []);
    const event = events.find((item) => item.shareTokenHash === hash);
    if (!event) throw new NotFoundException('This emergency link is invalid or has expired.');
    if (event.shareTokenRevokedAt) {
      throw new NotFoundException('This emergency link is invalid or has expired.');
    }
    if (!event.shareTokenExpiresAt || new Date(event.shareTokenExpiresAt).getTime() < Date.now()) {
      if (!this.isLiveEvent(event) || !event.shareTokenSeed) {
        throw new NotFoundException('This emergency link is invalid or has expired.');
      }
      await this.renewShareToken(event);
    }
    if (audit) {
      await this.audit.record(null, 'EVENT_OPENED', 'emergency_event', event.id, {
        via: 'share_token',
      });
    }
    return {
      publicId: event.publicId,
      status: event.status,
      patientName: event.patientName,
      patientPhone: normalizePhone(event.patientPhone || '') || null,
      helperName: event.helperName,
      locationStatus: event.locationStatus,
      latitude: event.latitude,
      longitude: event.longitude,
      accuracyMeters: event.accuracyMeters,
      locationCapturedAt: event.locationCapturedAt,
      formattedAddress: event.formattedAddress,
      googleMapsUrl: event.googleMapsUrl,
      nearestHospitalName: event.nearestHospitalName,
      nearestHospitalAddress: event.nearestHospitalAddress,
      nearestHospitalPhone: event.nearestHospitalPhone,
      nearestHospitalMapsUrl: event.nearestHospitalMapsUrl,
      nearestHospitalDistanceMeters: event.nearestHospitalDistanceMeters,
      ambulanceName: event.ambulanceName,
      ambulancePhone: event.ambulancePhone,
      ambulanceLastVerifiedAt: event.ambulanceLastVerifiedAt,
      createdAt: event.createdAt,
      cancelledAt: event.cancelledAt,
      smsStatus: event.smsStatus,
      smsStatusMessage: event.smsStatusMessage,
      notificationStatus: event.notificationStatus,
      notificationMessage: event.notificationMessage,
      helperMessage: this.emergencyMessage(event),
      expiresAt: event.shareTokenExpiresAt,
      disclaimer: DISCLAIMER,
    };
  }

  async providerStatus() {
    const notifications = await this.store.read<NotificationRecord[]>(NOTIFICATIONS_KEY, []);
    const sms = notifications
      .filter((record) => record.channel === 'SMS')
      .sort((a, b) => (b.lastAttemptAt || b.createdAt).localeCompare(a.lastAttemptAt || a.createdAt));
    return {
      featureEnabled: this.featureEnabled,
      sms: await this.twilio.getStatus(),
      google: {
        configured: this.google.configured,
        phoneFieldsEnabled: this.googlePhoneFieldsEnabled,
        radiusMeters: this.hospitalRadiusMeters,
        maxResults: this.maxHospitalResults,
      },
      lastSmsRequestAt: sms[0]?.lastAttemptAt || null,
      lastSmsStatus: sms[0]?.status || null,
      lastSmsError: sms[0]?.errorMessageSafe || null,
      enrichmentDeadlineMs: this.deadlineMs,
    };
  }

  async handleTwilioStatusCallback(
    signature: string | undefined,
    payload: Record<string, unknown>,
  ) {
    if (!this.twilio.validateSignature(signature, payload)) {
      throw new UnauthorizedException('Invalid Twilio signature.');
    }
    const sid = String(payload.MessageSid || payload.SmsSid || '');
    const providerStatus = String(payload.MessageStatus || payload.SmsStatus || '').toLowerCase();
    if (!sid) return { received: false };
    const notifications = await this.store.read<NotificationRecord[]>(NOTIFICATIONS_KEY, []);
    const record = notifications.find((item) => item.providerMessageId === sid);
    if (!record) {
      await this.audit.record(null, 'SMS_STATUS_UNMATCHED', 'emergency_notification', sid, {
        providerStatus,
      });
      return { received: true };
    }
    const mapped = mapTwilioStatus(providerStatus);
    if (record.status === 'DELIVERED' && mapped !== 'DELIVERED') {
      return { received: true };
    }
    const now = new Date().toISOString();
    const message = twilioStatusMessage(mapped);
    await this.updateNotification(record.id, {
      status: mapped,
      providerStatus,
      deliveredAt: mapped === 'DELIVERED' ? now : record.deliveredAt,
      failedAt: mapped === 'UNDELIVERED' || mapped === 'FAILED_PERMANENT' ? now : record.failedAt,
      errorCode:
        mapped === 'UNDELIVERED' || mapped === 'FAILED_PERMANENT'
          ? String(payload.ErrorCode || mapped)
          : null,
      errorMessageSafe:
        mapped === 'UNDELIVERED' || mapped === 'FAILED_PERMANENT' ? message : null,
      message,
    });
    const event = await this.findEvent(record.eventId);
    if (mapped === 'UNDELIVERED' || mapped === 'FAILED_PERMANENT') {
      await this.twilio.releaseBudget(event.id);
    }
    await this.updateEventSms(event, mapped, message, {
      acceptedAt: mapped === 'PROVIDER_ACCEPTED' || mapped === 'SENT' || mapped === 'DELIVERED' ? now : null,
    });
    if (mapped === 'DELIVERED') {
      event.smsDeliveredAt = now;
      await this.persistEvent(event);
    }
    await this.audit.record(null, 'SMS_STATUS_CALLBACK', 'emergency_notification', record.id, {
      providerStatus,
      mappedStatus: mapped,
    });
    return { received: true };
  }

  async listAmbulancesAdmin() {
    return { items: (await this.directory()).map((service) => this.ambulanceView(service)) };
  }

  async createAmbulance(user: AuthenticatedUser, dto: AmbulanceDto) {
    const now = new Date().toISOString();
    const service: AmbulanceService = {
      id: `ambulance-${randomUUID()}`,
      name: dto.name.trim(),
      phone: dto.phone.trim(),
      displayPhone: dto.displayPhone?.trim() || dto.phone.trim(),
      address: dto.address?.trim() || null,
      city: dto.city.trim(),
      serviceAreas: dto.serviceAreas?.length ? dto.serviceAreas : [dto.city.trim()],
      latitude: dto.latitude ?? null,
      longitude: dto.longitude ?? null,
      verificationStatus: dto.verificationStatus || 'UNVERIFIED',
      lastVerifiedAt: dto.verificationStatus === 'VERIFIED' ? now : null,
      verifiedByUserId: dto.verificationStatus === 'VERIFIED' ? user.id : null,
      isActive: dto.isActive ?? true,
      isDemo: false,
      sourceUrl: dto.sourceUrl?.trim() || null,
      notes: dto.notes?.trim() || '',
      createdAt: now,
      updatedAt: now,
    };
    await this.store.update<AmbulanceService[]>(AMBULANCE_KEY, AMBULANCES, (current) => [
      ...current,
      service,
    ]);
    await this.audit.record(user.id, 'AMBULANCE_CREATED', 'ambulance_service', service.id, {
      verificationStatus: service.verificationStatus,
    });
    return this.ambulanceView(service);
  }

  async updateAmbulance(user: AuthenticatedUser, id: string, dto: UpdateAmbulanceDto) {
    let updated: AmbulanceService | null = null;
    await this.store.update<AmbulanceService[]>(AMBULANCE_KEY, AMBULANCES, (current) => {
      const index = current.findIndex((service) => service.id === id);
      if (index === -1) throw new NotFoundException('Ambulance service not found.');
      const next = [...current];
      next[index] = {
        ...next[index],
        ...dto,
        address: dto.address !== undefined ? dto.address || null : next[index].address,
        latitude: dto.latitude !== undefined ? dto.latitude : next[index].latitude,
        longitude: dto.longitude !== undefined ? dto.longitude : next[index].longitude,
        sourceUrl: dto.sourceUrl !== undefined ? dto.sourceUrl || null : next[index].sourceUrl,
        updatedAt: new Date().toISOString(),
      };
      updated = next[index];
      return next;
    });
    if (!updated) throw new NotFoundException('Ambulance service not found.');
    await this.audit.record(user.id, 'AMBULANCE_UPDATED', 'ambulance_service', id, {
      verificationStatus: (updated as AmbulanceService).verificationStatus,
    });
    return this.ambulanceView(updated as AmbulanceService);
  }

  async verifyAmbulance(user: AuthenticatedUser, id: string, dto: VerifyAmbulanceDto) {
    const now = new Date().toISOString();
    let updated: AmbulanceService | null = null;
    await this.store.update<AmbulanceService[]>(AMBULANCE_KEY, AMBULANCES, (current) => {
      const index = current.findIndex((service) => service.id === id);
      if (index === -1) throw new NotFoundException('Ambulance service not found.');
      const next = [...current];
      next[index] = {
        ...next[index],
        verificationStatus: dto.verificationStatus,
        lastVerifiedAt: dto.verificationStatus === 'VERIFIED' ? now : next[index].lastVerifiedAt,
        verifiedByUserId: dto.verificationStatus === 'VERIFIED' ? user.id : next[index].verifiedByUserId,
        sourceUrl: dto.sourceUrl?.trim() || next[index].sourceUrl,
        notes: dto.notes?.trim() || next[index].notes,
        updatedAt: now,
      };
      updated = next[index];
      return next;
    });
    if (!updated) throw new NotFoundException('Ambulance service not found.');
    await this.audit.record(user.id, 'AMBULANCE_VERIFIED', 'ambulance_service', id, {
      verificationStatus: dto.verificationStatus,
    });
    return this.ambulanceView(updated as AmbulanceService);
  }

  async disableAmbulance(user: AuthenticatedUser, id: string) {
    return this.updateAmbulance(user, id, { isActive: false, verificationStatus: 'DISABLED' });
  }

  private async tick(): Promise<void> {
    if (this.processing || !this.featureEnabled) return;
    this.processing = true;
    try {
      const jobs = await this.store.read<OutboxJob[]>(OUTBOX_KEY, []);
      const now = Date.now();
      const due = jobs.filter((job) => {
        if (job.state === 'PENDING' || job.state === 'RETRY_PENDING') {
          return new Date(job.nextAttemptAt).getTime() <= now;
        }
        return job.state === 'PROCESSING' && now - new Date(job.updatedAt).getTime() > 120_000;
      });
      for (const job of due) await this.processJob(job);
    } catch (error) {
      this.logger.warn(`Emergency outbox tick failed: ${(error as Error).message}`);
    } finally {
      this.processing = false;
    }
  }

  private async processJob(candidate: OutboxJob): Promise<void> {
    let job: OutboxJob | null = null;
    await this.store.update<OutboxJob[]>(OUTBOX_KEY, [], (current) => {
      const index = current.findIndex((item) => item.id === candidate.id);
      if (index === -1) return current;
      const existing = current[index];
      if (existing.state !== 'PENDING' && existing.state !== 'RETRY_PENDING' && existing.state !== 'PROCESSING') {
        return current;
      }
      const next = [...current];
      next[index] = { ...existing, state: 'PROCESSING', updatedAt: new Date().toISOString() };
      job = next[index];
      return next;
    });
    const claimed = job as OutboxJob | null;
    if (!claimed) return;

    let outcome: JobOutcome = {};
    try {
      if (claimed.type === 'ENRICH_EVENT') outcome = await this.processEnrich(claimed);
      else if (claimed.type === 'SEND_SMS') outcome = await this.processSendSms(claimed);
      else if (claimed.type === 'SEND_CANCELLATION_SMS') outcome = await this.retireLegacySmsJob(claimed);
    } catch (error) {
      outcome = {
        retry: claimed.type !== 'SEND_SMS',
        error: (error as Error).message.slice(0, 300),
      };
      this.logger.warn(`Emergency job ${claimed.type} failed: ${(error as Error).message}`);
    }

    await this.store.update<OutboxJob[]>(OUTBOX_KEY, [], (current) => {
      const index = current.findIndex((item) => item.id === claimed.id);
      if (index === -1) return current;
      const next = [...current];
      const existing = next[index];
      if (outcome.deferUntil) {
        next[index] = {
          ...existing,
          state: 'PENDING',
          nextAttemptAt: outcome.deferUntil,
          lastErrorSafe: null,
          updatedAt: new Date().toISOString(),
        };
      } else if (outcome.retry && existing.attempts < 2) {
        next[index] = {
          ...existing,
          state: 'RETRY_PENDING',
          attempts: existing.attempts + 1,
          nextAttemptAt: new Date(Date.now() + Math.min(30_000, 3000 * (existing.attempts + 1))).toISOString(),
          lastErrorSafe: outcome.error || 'Temporary failure.',
          updatedAt: new Date().toISOString(),
        };
      } else {
        next[index] = {
          ...existing,
          state: outcome.error ? 'FAILED' : 'COMPLETED',
          attempts: existing.attempts + (outcome.retry ? 1 : 0),
          lastErrorSafe: outcome.error || null,
          updatedAt: new Date().toISOString(),
        };
      }
      return next;
    });
  }

  private async processEnrich(job: OutboxJob): Promise<JobOutcome> {
    const event = await this.findEvent(job.eventId);
    if (event.status === 'CANCELLED' || event.status === 'CLOSED') return {};
    if (event.locationStatus === 'PENDING' || event.latitude == null || event.longitude == null) {
      if (event.locationStatus === 'PENDING') {
        const age = Date.now() - new Date(event.createdAt).getTime();
        if (age < this.deadlineMs) {
          return { deferUntil: new Date(Date.now() + 2000).toISOString() };
        }
        event.locationStatus = 'UNAVAILABLE';
      }
      event.status = 'ACTIVE';
      event.notificationMessage = 'Location is unavailable. Preparing the fallback emergency notification.';
      event.updatedAt = new Date().toISOString();
      await this.persistEvent(event);
    }

    if (event.latitude != null && event.longitude != null) {
      const [address, lookup] = await Promise.all([
        withTimeout(this.google.reverseGeocode(event.latitude, event.longitude), 3500),
        withTimeout(this.hospitalLookup(event.latitude, event.longitude), 5000),
      ]);
      if (address) event.formattedAddress = address;
      const hospitals = lookup?.hospitals ?? [];
      const nearest = nearestHospital(hospitals, event.latitude, event.longitude);
      if (nearest) {
        event.nearestHospitalPlaceId = nearest.id;
        event.nearestHospitalName = nearest.name;
        event.nearestHospitalAddress = nearest.address;
        event.nearestHospitalPhone = nearest.phone;
        event.nearestHospitalMapsUrl = nearest.mapsUrl;
        event.nearestHospitalDistanceMeters = nearest.distanceMeters;
      }
      const ambulance = await this.matchAmbulance(event);
      if (ambulance) {
        event.ambulanceServiceId = ambulance.id;
        event.ambulanceName = ambulance.name;
        event.ambulancePhone = ambulance.phone;
        event.ambulanceLastVerifiedAt = ambulance.lastVerifiedAt;
      }
    }

    event.status = 'ACTIVE';
    event.notificationMessage = 'Emergency details prepared. Sending notifications.';
    event.updatedAt = new Date().toISOString();
    await this.persistEvent(event);
    await this.audit.record(null, 'ENRICHMENT_COMPLETED', 'emergency_event', event.id, {
      locationStatus: event.locationStatus,
      hospitalFound: !!event.nearestHospitalName,
      hospitalPhoneFound: !!event.nearestHospitalPhone,
      ambulanceFound: !!event.ambulancePhone,
    });
    await this.enqueue(SMS_KEY as OutboxJobType, event.id, new Date().toISOString());
    return {};
  }

  private async processSendSms(job: OutboxJob): Promise<JobOutcome> {
    const event = await this.findEvent(job.eventId);
    if (event.status === 'CANCELLED' || event.status === 'CLOSED') {
      await this.updateEventSms(event, 'CANCELLED', 'The event was cancelled before the SMS was sent.');
      return {};
    }
    if (event.smsProviderMessageId || event.smsAcceptedAt) {
      return {};
    }
    if (!['PENDING', 'QUEUED', 'NOT_CONFIGURED'].includes(event.smsStatus)) {
      return {};
    }

    const rawToken = await this.ensureShareToken(event);
    const link = `${this.emergencyLinkBaseUrl}/e/${rawToken}`;
    let result: Awaited<ReturnType<TwilioSmsProvider['sendEmergencySms']>>;
    try {
      result = await this.twilio.sendEmergencySms(event, link);
    } catch (error) {
      const message = 'The emergency SMS could not be handed to Twilio. Call 112 and your helper directly.';
      await this.updateEventSms(event, 'FAILED_TEMPORARY', message);
      return { error: (error as Error).message.slice(0, 300) };
    }
    const now = new Date().toISOString();
    const notification = await this.upsertNotification({
      event,
      channel: 'SMS',
      deduplicationKey: `${event.id}:SMS:helper`,
      templateKey: 'helper_alert',
      status: result.status as NotificationStatus,
      message: result.safeDescription,
      providerMessageId: result.providerMessageId,
    });
    await this.updateNotification(notification.id, {
      status: result.status as NotificationStatus,
      providerName: 'TWILIO',
      providerMessageId: result.providerMessageId || notification.providerMessageId,
      providerStatus: result.providerStatus || result.status,
      attemptCount: notification.attemptCount + 1,
      lastAttemptAt: now,
      acceptedAt: result.status === 'PROVIDER_ACCEPTED' ? now : null,
      deliveredAt: null,
      failedAt: result.status.startsWith('FAILED') ? now : null,
      errorCode: result.accepted ? null : result.errorCode,
      errorMessageSafe: result.accepted ? null : result.safeDescription,
      message: result.safeDescription,
    });

    const eventStatus = result.status as NotificationStatus;
    const eventMessage =
      result.status === 'PROVIDER_ACCEPTED'
        ? 'Emergency alert accepted by Twilio. Delivery to the helper handset is not guaranteed; call 112 for immediate help.'
        : result.status === 'DRY_RUN'
          ? 'Dry-run enabled: the emergency SMS was simulated and not sent. Share the secure link below with your helper. Call 112 for immediate help.'
          : result.status === 'BLOCKED_BY_TEST_LIMIT' || result.status === 'BLOCKED_BY_SEGMENT_LIMIT'
            ? `The emergency SMS was not sent: ${result.safeDescription} Share the secure link below with your helper.`
            : result.status === 'NOT_CONFIGURED'
              ? 'Twilio SMS is disabled in this environment. Share the secure link below with your helper. Call 112 for immediate help.'
              : 'The emergency SMS could not be sent. Share the secure link below with your helper and call 112 for immediate help.';
    await this.updateEventSms(event, eventStatus, eventMessage, {
      providerMessageId: result.providerMessageId,
      acceptedAt: result.status === 'PROVIDER_ACCEPTED' ? now : null,
    });
    await this.audit.record(
      null,
      result.accepted ? 'SMS_PROVIDER_ACCEPTED' : `SMS_${result.status}`,
      'emergency_notification',
      notification.id,
      {
        segments: result.segments,
        dailyCount: result.dailyCount,
        dailyCap: result.dailyCap,
        testMode: result.testMode,
        dryRun: result.dryRun,
        toMasked: result.toMasked,
      },
    );
    return {};
  }

  private emergencyMessage(event: EmergencyEvent): string {
    const phone = normalizePhone(event.patientPhone || '') || 'Not available';
    const location = event.formattedAddress
      || (event.latitude != null && event.longitude != null
        ? `${event.latitude.toFixed(5)}, ${event.longitude.toFixed(5)}`
        : 'Location unavailable');
    const locationMap = event.googleMapsUrl || 'Not available';
    const hospitalName = event.nearestHospitalName || 'Not available';
    const hospitalAddress = event.nearestHospitalAddress || 'Not available';
    const hospitalPhone = event.nearestHospitalPhone || 'Not available';
    const hospitalMap = event.nearestHospitalMapsUrl || 'Not available';
    const ambulancePhone = event.ambulancePhone || '108';
    return [
      'Medicare AI — Emergency SOS',
      '* Emergency',
      '* MEDICARE AI: EMERGENCY ALERT',
      '* A patient needs emergency assistance.',
      '* Patient details',
      `* Name: ${event.patientName}`,
      `* Phone: ${phone}`,
      '* Current location',
      `* Location: ${location}`,
      `* Location map: ${locationMap}`,
      '* Nearest hospital',
      `* Name: ${hospitalName}`,
      `* Address: ${hospitalAddress}`,
      `* Phone: ${hospitalPhone}`,
      `* Google Maps: ${hospitalMap}`,
      '* Ambulance',
      `* - Call: ${ambulancePhone}`,
      '* Please contact the patient immediately.',
    ].join('\n');
  }

  private async retireLegacySmsJob(job: OutboxJob): Promise<JobOutcome> {
    const event = await this.findEvent(job.eventId);
    event.cancellationSmsStatus = 'CANCELLED';
    event.cancellationSmsMessage = 'No cancellation SMS is sent. Tell your helper directly.';
    event.updatedAt = new Date().toISOString();
    await this.persistEvent(event);
    return {};
  }

  private async hospitalLookup(latitude: number, longitude: number): Promise<PlaceLookup> {
    return this.google.nearbyHospitals(latitude, longitude, this.hospitalRadiusMeters, {
      maxResults: this.maxHospitalResults,
      includePhone: this.googlePhoneFieldsEnabled,
    });
  }

  private async matchAmbulance(event: EmergencyEvent): Promise<AmbulanceService | null> {
    const matches = await this.matchAmbulances(event);
    return matches[0] ?? null;
  }

  private async matchAmbulances(event: EmergencyEvent): Promise<AmbulanceService[]> {
    const directory = await this.directory();
    const address = `${event.formattedAddress || ''}`.toLowerCase();
    const scored = directory
      .filter((service) => service.isActive && service.verificationStatus === 'VERIFIED' && isFresh(service))
      .map((service) => {
        const national = service.serviceAreas.some((area) => area.toLowerCase() === 'india');
        const areaMatch = service.serviceAreas.some((area) => area.trim() && address.includes(area.toLowerCase()));
        const distance = distanceMeters(event.latitude, event.longitude, service.latitude, service.longitude);
        const near = distance != null && distance <= 50_000;
        return { service, national, areaMatch, near, distance };
      })
      .filter((item) => item.national || item.areaMatch || item.near);
    scored.sort((a, b) => {
      if (a.national !== b.national) return a.national ? 1 : -1;
      return (a.distance ?? Number.MAX_SAFE_INTEGER) - (b.distance ?? Number.MAX_SAFE_INTEGER);
    });
    return scored.map((item) => item.service);
  }

  private async allVerifiedAmbulances(): Promise<AmbulanceService[]> {
    return (await this.directory()).filter(
      (service) => service.isActive && service.verificationStatus === 'VERIFIED' && isFresh(service),
    );
  }

  private async userPhone(user: AuthenticatedUser): Promise<string | null> {
    const direct = normalizePhone(user.phone || '');
    if (direct) return direct;
    const metadata = typeof user.userMetadata.phone === 'string' ? normalizePhone(user.userMetadata.phone) : '';
    if (metadata) return metadata;
    try {
      const { data } = await this.supabase.admin
        .from('profiles')
        .select('phone')
        .eq('id', user.id)
        .maybeSingle();
      const phone = typeof data?.phone === 'string' ? normalizePhone(data.phone) : '';
      return phone || null;
    } catch {
      return null;
    }
  }

  private async isAuthorizedHelper(user: AuthenticatedUser, event: EmergencyEvent): Promise<boolean> {
    const target = normalizePhone(event.helperPhone);
    if (!target) return false;
    const phone = await this.userPhone(user);
    return !!phone && phone === target;
  }

  private async enqueue(
    type: OutboxJobType,
    eventId: string,
    nextAttemptAt: string,
    force = false,
  ): Promise<void> {
    const key = `${eventId}:${type}`;
    const now = new Date().toISOString();
    await this.store.update<OutboxJob[]>(OUTBOX_KEY, [], (current) => {
      const index = current.findIndex((job) => job.key === key);
      if (index >= 0) {
        const existing = current[index];
        if (existing.state === 'COMPLETED' && !force) return current;
        if (existing.state === 'PROCESSING' && !force) return current;
        const next = [...current];
        next[index] = {
          ...existing,
          state: 'PENDING',
          attempts: force ? 0 : existing.attempts,
          nextAttemptAt,
          lastErrorSafe: null,
          updatedAt: now,
        };
        return next;
      }
      return [
        ...current,
        {
          id: randomUUID(),
          key,
          eventId,
          type,
          state: 'PENDING',
          attempts: 0,
          nextAttemptAt,
          lastErrorSafe: null,
          createdAt: now,
          updatedAt: now,
        },
      ];
    });
  }

  private async updateEventSms(
    event: EmergencyEvent,
    status: NotificationStatus | 'PENDING',
    message: string,
    extra: { providerMessageId?: string | null; acceptedAt?: string | null } = {},
  ): Promise<void> {
    event.smsStatus = status;
    event.smsStatusMessage = message;
    event.notificationStatus = status;
    event.notificationMessage = message;
    if (extra.providerMessageId) event.smsProviderMessageId = extra.providerMessageId;
    if (extra.acceptedAt) event.smsAcceptedAt = extra.acceptedAt;
    event.updatedAt = new Date().toISOString();
    await this.persistEvent(event);
  }

  private async upsertNotification(args: {
    event: EmergencyEvent;
    channel: 'SMS';
    deduplicationKey: string;
    templateKey: string | null;
    status: NotificationStatus;
    message: string;
    providerMessageId?: string | null;
    recipientPhone?: string;
  }): Promise<NotificationRecord> {
    const now = new Date().toISOString();
    let record: NotificationRecord | null = null;
    await this.store.update<NotificationRecord[]>(NOTIFICATIONS_KEY, [], (current) => {
      const index = current.findIndex((item) => item.deduplicationKey === args.deduplicationKey);
      if (index >= 0) {
        const next = [...current];
        next[index] = {
          ...next[index],
          status: args.status,
          message: args.message,
          providerMessageId: args.providerMessageId || next[index].providerMessageId,
          updatedAt: now,
        };
        record = next[index];
        return next;
      }
      record = {
        id: randomUUID(),
        eventId: args.event.id,
        recipientUserId: null,
        recipientPhoneMasked: null,
        recipientPhoneHash: null,
        channel: args.channel,
        providerName: 'TWILIO',
        templateKey: args.templateKey,
        providerMessageId: args.providerMessageId || null,
        providerBatchId: null,
        providerReference: null,
        providerStatus: null,
        status: args.status,
        deduplicationKey: args.deduplicationKey,
        attemptCount: 0,
        lastAttemptAt: null,
        acceptedAt: null,
        deliveredAt: null,
        failedAt: null,
        errorCode: null,
        errorMessageSafe: null,
        message: args.message,
        createdAt: now,
        updatedAt: now,
      };
      return [...current, record];
    });
    if (!record) throw new Error('Notification could not be persisted.');
    return record;
  }

  private async updateNotification(
    id: string,
    patch: Partial<NotificationRecord>,
  ): Promise<NotificationRecord | null> {
    let updated: NotificationRecord | null = null;
    await this.store.update<NotificationRecord[]>(NOTIFICATIONS_KEY, [], (current) => {
      const index = current.findIndex((item) => item.id === id);
      if (index === -1) return current;
      const next = [...current];
      next[index] = { ...next[index], ...patch, updatedAt: new Date().toISOString() };
      updated = next[index];
      return next;
    });
    return updated;
  }

  private async notificationsFor(eventId: string): Promise<Array<Omit<NotificationRecord, 'recipientPhoneHash'>>> {
    const records = (await this.store.read<NotificationRecord[]>(NOTIFICATIONS_KEY, []))
      .filter((record) => record.eventId === eventId)
      .sort((a, b) => a.createdAt.localeCompare(b.createdAt));
    return records.map(({ recipientPhoneHash: _hash, ...safe }) => safe);
  }

  private async findEvent(eventId: string): Promise<EmergencyEvent> {
    const events = await this.store.read<EmergencyEvent[]>(EVENTS_KEY, []);
    const event = events.find((item) => item.id === eventId || item.publicId === eventId);
    if (!event) throw new NotFoundException('Emergency event not found.');
    return event;
  }

  private async persistEvent(event: EmergencyEvent): Promise<void> {
    await this.store.update<EmergencyEvent[]>(EVENTS_KEY, [], (current) => {
      const index = current.findIndex((item) => item.id === event.id);
      if (index === -1) return [...current, event];
      const next = [...current];
      next[index] = event;
      return next;
    });
  }

  private async helperUrlFor(event: EmergencyEvent): Promise<string | null> {
    if (!event.shareTokenSeed || event.shareTokenRevokedAt) return null;
    if (this.isLiveEvent(event)) {
      await this.renewShareToken(event);
    } else if (!event.shareTokenExpiresAt || new Date(event.shareTokenExpiresAt).getTime() < Date.now()) {
      return null;
    }
    const raw = await this.deriveShareToken(event.id, event.shareTokenSeed);
    return `${this.emergencyLinkBaseUrl}/e/${raw}`;
  }

  private isLiveEvent(event: EmergencyEvent): boolean {
    return ['CREATED', 'LOCATION_PENDING', 'ACTIVE'].includes(event.status);
  }

  private async renewShareToken(event: EmergencyEvent): Promise<void> {
    if (!event.shareTokenSeed || event.shareTokenRevokedAt || !this.isLiveEvent(event)) return;
    const expiresAt = event.shareTokenExpiresAt ? new Date(event.shareTokenExpiresAt).getTime() : 0;
    if (expiresAt > Date.now() + 60 * 60_000) return;
    event.shareTokenExpiresAt = new Date(Date.now() + this.shareTokenTtlMinutes * 60_000).toISOString();
    await this.persistEvent(event);
    await this.audit.record(null, 'SHARE_TOKEN_RENEWED', 'emergency_event', event.id, {
      expiresAt: event.shareTokenExpiresAt,
    });
  }

  private async issueShareTokenForEvent(event: EmergencyEvent): Promise<{ raw: string }> {
    const seed = randomBytes(18).toString('base64url');
    const raw = await this.deriveShareToken(event.id, seed);
    event.shareTokenSeed = seed;
    event.shareTokenHash = this.hashToken(raw);
    event.shareTokenExpiresAt = new Date(Date.now() + this.shareTokenTtlMinutes * 60_000).toISOString();
    event.shareTokenRevokedAt = null;
    return { raw };
  }

  private async ensureShareToken(event: EmergencyEvent): Promise<string> {
    if (event.shareTokenSeed) return this.deriveShareToken(event.id, event.shareTokenSeed);
    const seed = randomBytes(18).toString('base64url');
    const raw = await this.deriveShareToken(event.id, seed);
    event.shareTokenSeed = seed;
    event.shareTokenHash = this.hashToken(raw);
    if (!event.shareTokenExpiresAt || new Date(event.shareTokenExpiresAt).getTime() <= Date.now()) {
      event.shareTokenExpiresAt = new Date(Date.now() + this.shareTokenTtlMinutes * 60_000).toISOString();
    }
    event.shareTokenRevokedAt = null;
    await this.persistEvent(event);
    return raw;
  }

  private async deriveShareToken(eventId: string, seed: string): Promise<string> {
    const secret = await this.tokenSecret();
    return createHmac('sha256', secret).update(`${eventId}.${seed}`).digest('base64url');
  }

  private async tokenSecret(): Promise<string> {
    const configured = (this.config.get<string>('EMERGENCY_TOKEN_SECRET') || '').trim();
    if (configured) return configured;
    const stored = await this.store.read<string | null>('emergency-token-secret', null);
    if (stored) return stored;
    const generated = randomBytes(32).toString('base64url');
    await this.store.write('emergency-token-secret', generated);
    return generated;
  }

  private hashToken(token: string): string {
    return createHash('sha256').update(token).digest('hex');
  }

  private async directory(): Promise<AmbulanceService[]> {
    const current = await this.store.read<AmbulanceService[]>(AMBULANCE_KEY, []);
    if (current.length) return current;
    await this.store.write(AMBULANCE_KEY, AMBULANCES);
    return AMBULANCES;
  }

  private profileView(profile: EmergencyProfile) {
    const { helperWhatsApp: _legacy, ...safe } = profile as EmergencyProfile & { helperWhatsApp?: string };
    return safe;
  }

  private ownerView(
    event: EmergencyEvent,
    extra: Record<string, unknown> = {},
    notifications?: Array<Omit<NotificationRecord, 'recipientPhoneHash'>>,
  ): EmergencyEventView {
    const {
      shareTokenHash: _hash,
      shareTokenSeed: _seed,
      idempotencyKey: _key,
      helperWhatsApp: _legacyWhatsApp,
      ...safe
    } = event as EmergencyEvent & { helperWhatsApp?: string };
    const defaults: Record<string, unknown> = {
      disclaimer: DISCLAIMER,
      smsStatus: 'PENDING',
      smsStatusMessage: 'No SMS record exists for this legacy event.',
      cancellationSmsStatus: 'NOT_REQUESTED',
      cancellationSmsMessage: 'No cancellation requested.',
      nearestHospitalPlaceId: null,
      nearestHospitalName: null,
      nearestHospitalAddress: null,
      nearestHospitalPhone: null,
      nearestHospitalMapsUrl: null,
      nearestHospitalDistanceMeters: null,
      ambulanceServiceId: null,
      ambulanceName: null,
      ambulancePhone: null,
      ambulanceLastVerifiedAt: null,
    };
    const merged: Record<string, unknown> = { ...defaults, ...safe };
    for (const [key, value] of Object.entries(defaults)) {
      if (merged[key] == null) merged[key] = value;
    }
    return {
      ...merged,
      helperMessage: this.emergencyMessage(event),
      ...(notifications ? { notifications } : {}),
      ...extra,
    } as EmergencyEventView;
  }

  private ambulanceView(service: AmbulanceService) {
    return { ...service, isFresh: isFresh(service), isStale: !isFresh(service) };
  }

  private helperView(event: EmergencyEvent) {
    return {
      id: event.id,
      publicId: event.publicId,
      status: event.status,
      patientName: event.patientName,
      patientPhone: event.patientPhone,
      helperName: event.helperName,
      locationStatus: event.locationStatus,
      latitude: event.latitude,
      longitude: event.longitude,
      accuracyMeters: event.accuracyMeters,
      locationCapturedAt: event.locationCapturedAt,
      formattedAddress: event.formattedAddress,
      googleMapsUrl: event.googleMapsUrl,
      nearestHospitalPlaceId: event.nearestHospitalPlaceId,
      nearestHospitalName: event.nearestHospitalName,
      nearestHospitalAddress: event.nearestHospitalAddress,
      nearestHospitalPhone: event.nearestHospitalPhone,
      nearestHospitalMapsUrl: event.nearestHospitalMapsUrl,
      nearestHospitalDistanceMeters: event.nearestHospitalDistanceMeters,
      ambulanceName: event.ambulanceName,
      ambulancePhone: event.ambulancePhone,
      ambulanceLastVerifiedAt: event.ambulanceLastVerifiedAt,
      smsStatus: event.smsStatus,
      smsStatusMessage: event.smsStatusMessage,
      notificationStatus: event.notificationStatus,
      notificationMessage: event.notificationMessage,
      createdAt: event.createdAt,
      cancelledAt: event.cancelledAt,
      helperMessage: this.emergencyMessage(event),
      disclaimer: DISCLAIMER,
    };
  }
}

function mapTwilioStatus(status: string): NotificationStatus {
  switch (status) {
    case 'queued':
    case 'scheduled':
      return 'QUEUED';
    case 'accepted':
    case 'sending':
      return 'PROVIDER_ACCEPTED';
    case 'sent':
      return 'SENT';
    case 'delivered':
      return 'DELIVERED';
    case 'undelivered':
      return 'UNDELIVERED';
    case 'failed':
    case 'canceled':
    case 'cancelled':
      return 'FAILED_PERMANENT';
    default:
      return 'UNKNOWN';
  }
}

function twilioStatusMessage(status: NotificationStatus): string {
  switch (status) {
    case 'DELIVERED':
      return 'Twilio reported the SMS as delivered to the helper handset.';
    case 'SENT':
      return 'Twilio reported the SMS as sent to the carrier. Handset delivery is not confirmed.';
    case 'UNDELIVERED':
    case 'FAILED_PERMANENT':
      return 'Twilio reported the SMS as undelivered. Call 112 and your helper directly.';
    case 'PROVIDER_ACCEPTED':
      return 'Twilio accepted the SMS request. Delivery is not guaranteed.';
    case 'QUEUED':
      return 'Twilio queued the SMS for delivery.';
    default:
      return 'Twilio returned an unrecognised message status.';
  }
}

function maskPhone(value: string): string {
  const compact = normalizePhone(value);
  if (compact.length < 4) return '****';
  return `${compact.slice(0, 3)}****${compact.slice(-3)}`;
}

function normalizePhone(value: string): string {
  const compact = value.replace(/[^\d+]/g, '');
  if (!compact) return '';
  if (compact.startsWith('+')) return compact;
  if (compact.length === 10) return `+91${compact}`;
  if (compact.length === 12 && compact.startsWith('91')) return `+${compact}`;
  return compact;
}

function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T | null> {
  return Promise.race([
    promise.catch(() => null),
    new Promise<null>((resolve) => setTimeout(() => resolve(null), ms)),
  ]);
}

function distanceMeters(
  lat1: number | null,
  lng1: number | null,
  lat2: number | null,
  lng2: number | null,
): number | null {
  if (lat1 == null || lng1 == null || lat2 == null || lng2 == null) return null;
  const radius = 6371000;
  const toRad = (value: number) => (value * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  return Math.round(2 * radius * Math.asin(Math.min(1, Math.sqrt(a))));
}

function nearestHospital<T extends { latitude: number | null; longitude: number | null }>(
  hospitals: T[],
  latitude: number,
  longitude: number,
): (T & { distanceMeters: number | null }) | null {
  if (!hospitals.length) return null;
  return [...hospitals]
    .map((hospital) => ({
      ...hospital,
      distanceMeters: distanceMeters(latitude, longitude, hospital.latitude, hospital.longitude),
    }))
    .sort((a, b) => (a.distanceMeters ?? Number.MAX_SAFE_INTEGER) - (b.distanceMeters ?? Number.MAX_SAFE_INTEGER))[0];
}

function isFresh(service: AmbulanceService): boolean {
  if (!service.lastVerifiedAt) return false;
  return Date.now() - new Date(service.lastVerifiedAt).getTime() < 180 * 24 * 60 * 60 * 1000;
}
