import { createHash, randomBytes, randomUUID } from 'crypto';
import { BadRequestException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { AuditService } from '../common/audit.service';
import { GoogleMapsService, PlaceLookup } from '../common/google-maps.service';
import { JsonStoreService } from '../common/json-store.service';
import { RolesService } from '../common/roles.service';
import { AuthenticatedUser } from '../common/types';
import { AMBULANCES, AmbulanceService } from './ambulance.seed';
import {
  AmbulanceDto,
  CancelEmergencyEventDto,
  CreateEmergencyEventDto,
  EmergencyProfileDto,
  RegisterDeviceDto,
  UpdateAmbulanceDto,
  VerifyAmbulanceDto,
} from './emergency.dto';

export interface EmergencyProfile {
  userId: string;
  patientName: string;
  patientPhone: string;
  helperName: string;
  helperPhone: string;
  helperWhatsApp: string;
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
  helperWhatsApp: string;
  status: 'ACTIVE' | 'CANCELLED' | 'CLOSED';
  locationStatus: 'CAPTURED' | 'UNAVAILABLE' | 'MANUAL';
  latitude: number | null;
  longitude: number | null;
  accuracyMeters: number | null;
  locationCapturedAt: string | null;
  locationSource: string | null;
  formattedAddress: string | null;
  googleMapsUrl: string | null;
  idempotencyKey: string | null;
  shareTokenHash: string | null;
  shareTokenExpiresAt: string | null;
  notificationStatus: string;
  notificationMessage: string;
  cancelledAt: string | null;
  cancelledReason: string | null;
  createdAt: string;
  updatedAt: string;
}

interface EmergencyDevice {
  id: string;
  userId: string;
  platform: 'web' | 'android' | 'ios';
  registrationId: string;
  notificationsEnabled: boolean;
  deviceLabel: string;
  createdAt: string;
  lastSeenAt: string;
}

interface NotificationRecord {
  id: string;
  eventId: string;
  channel: 'FCM' | 'WHATSAPP' | 'EMAIL' | 'SMS';
  status: string;
  deduplicationKey: string;
  message: string;
  attemptCount: number;
  lastAttemptAt: string;
  createdAt: string;
}

const EVENTS_KEY = 'emergency-events';
const NOTIFICATIONS_KEY = 'emergency-notifications';
const AMBULANCE_KEY = 'ambulance-directory';
const DISCLAIMER =
  'Emergency Intelligence is a communication aid, not a dispatch service. It cannot guarantee that help has been sent, an ambulance is available, or a hospital has capacity. Call 112 for emergencies.';

@Injectable()
export class EmergencyService {
  private readonly logger = new Logger(EmergencyService.name);

  constructor(
    private readonly store: JsonStoreService,
    private readonly config: ConfigService,
    private readonly google: GoogleMapsService,
    private readonly audit: AuditService,
    private readonly roles: RolesService,
  ) {}

  private profileKey(userId: string): string {
    return `emergency-profile-${userId}`;
  }

  private devicesKey(userId: string): string {
    return `emergency-devices-${userId}`;
  }

  private get appBaseUrl(): string {
    return (
      this.config.get<string>('APP_BASE_URL') ||
      this.config.get<string>('NEXT_PUBLIC_APP_URL') ||
      'http://localhost:12000'
    ).replace(/\/$/, '');
  }

  get pushConfigured(): boolean {
    return !!(
      this.config.get<string>('FCM_PROJECT_ID') &&
      this.config.get<string>('FCM_CLIENT_EMAIL') &&
      this.config.get<string>('FCM_PRIVATE_KEY')
    );
  }

  async getProfile(user: AuthenticatedUser) {
    const profile = await this.store.read<EmergencyProfile | null>(this.profileKey(user.id), null);
    const devices = await this.store.read<EmergencyDevice[]>(this.devicesKey(user.id), []);
    return {
      profile: profile ? this.profileView(profile) : null,
      pushConfigured: this.pushConfigured,
      helperPushEnabled: false,
      devices: devices.length,
      disclaimer: DISCLAIMER,
    };
  }

  async saveProfile(user: AuthenticatedUser, dto: EmergencyProfileDto) {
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
    const patientPhone =
      dto.patientPhone ||
      existing?.patientPhone ||
      (typeof user.userMetadata.phone === 'string' ? user.userMetadata.phone : '');
    const profile: EmergencyProfile = {
      userId: user.id,
      patientName,
      patientPhone,
      helperName: dto.helperName.trim(),
      helperPhone: dto.helperPhone,
      helperWhatsApp: dto.helperWhatsApp || dto.helperPhone,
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

  async registerDevice(user: AuthenticatedUser, dto: RegisterDeviceDto) {
    const now = new Date().toISOString();
    const devices = await this.store.update<EmergencyDevice[]>(this.devicesKey(user.id), [], (current) => {
      const filtered = current.filter((device) => device.registrationId !== dto.registrationId);
      return [
        ...filtered,
        {
          id: randomUUID(),
          userId: user.id,
          platform: dto.platform,
          registrationId: dto.registrationId,
          notificationsEnabled: dto.notificationsEnabled,
          deviceLabel: dto.deviceLabel || '',
          createdAt: now,
          lastSeenAt: now,
        },
      ];
    });
    await this.audit.record(user.id, 'DEVICE_REGISTERED', 'emergency_device', user.id, {
      platform: dto.platform,
      notificationsEnabled: dto.notificationsEnabled,
    });
    return {
      registered: true,
      devices: devices.length,
      pushConfigured: this.pushConfigured,
      message: this.pushConfigured
        ? 'Device registered. A helper must also register a Medicare device to receive a push.'
        : 'Device registered. Push notifications are not configured in this environment; use calling or WhatsApp.',
    };
  }

  async createEvent(user: AuthenticatedUser, dto: CreateEmergencyEventDto, idempotencyKey?: string) {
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
      if (existing) return this.ownerView(existing, { idempotent: true });
    }
    const recent = events.find(
      (event) =>
        event.userId === user.id &&
        event.status === 'ACTIVE' &&
        Date.now() - new Date(event.createdAt).getTime() < 120_000,
    );
    if (recent) return this.ownerView(recent, { idempotent: true });

    const now = new Date().toISOString();
    const location = dto.location;
    const event: EmergencyEvent = {
      id: randomUUID(),
      publicId: `evt_${randomBytes(4).toString('hex')}`,
      userId: user.id,
      patientName: profile.patientName,
      patientPhone: profile.patientPhone,
      helperName: profile.helperName,
      helperPhone: profile.helperPhone,
      helperWhatsApp: profile.helperWhatsApp,
      status: 'ACTIVE',
      locationStatus: location ? 'CAPTURED' : 'UNAVAILABLE',
      latitude: location?.latitude ?? null,
      longitude: location?.longitude ?? null,
      accuracyMeters: location?.accuracyMeters ?? null,
      locationCapturedAt: location?.capturedAt || (location ? now : null),
      locationSource: location?.source || (location ? 'browser-geolocation' : null),
      formattedAddress: null,
      googleMapsUrl:
        location != null ? this.google.mapsUrl(location.latitude, location.longitude) : null,
      idempotencyKey: key,
      shareTokenHash: null,
      shareTokenExpiresAt: null,
      notificationStatus: 'PENDING',
      notificationMessage: 'Notification attempt has not started yet.',
      cancelledAt: null,
      cancelledReason: null,
      createdAt: now,
      updatedAt: now,
    };

    await this.store.update<EmergencyEvent[]>(EVENTS_KEY, [], (current) => [...current, event]);
    await this.audit.record(user.id, 'SOS_CREATED', 'emergency_event', event.id, {
      locationStatus: event.locationStatus,
    });

    if (location) {
      try {
        const address = await Promise.race([
          this.google.reverseGeocode(location.latitude, location.longitude),
          new Promise<null>((resolve) => setTimeout(() => resolve(null), 3500)),
        ]);
        if (address) {
          event.formattedAddress = address;
          await this.persistEvent(event);
          await this.audit.record(user.id, 'LOCATION_ATTACHED', 'emergency_event', event.id, {
            source: event.locationSource,
          });
        }
      } catch (error) {
        this.logger.warn(`Address lookup failed: ${(error as Error).message}`);
      }
    }

    const token = await this.issueShareTokenForEvent(event);
    const notification = await this.notifyHelper(event);
    event.notificationStatus = notification.status;
    event.notificationMessage = notification.message;
    event.updatedAt = new Date().toISOString();
    await this.persistEvent(event);

    return this.ownerView(event, {
      shareToken: token.raw,
      helperUrl: `${this.appBaseUrl}/emergency/helper/${token.raw}`,
    });
  }

  async listEvents(user: AuthenticatedUser) {
    const events = await this.store.read<EmergencyEvent[]>(EVENTS_KEY, []);
    return {
      items: events
        .filter((event) => event.userId === user.id)
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
        .map((event) => this.ownerView(event)),
      disclaimer: DISCLAIMER,
    };
  }

  async getEvent(user: AuthenticatedUser, eventId: string) {
    const event = await this.findEvent(eventId);
    if (event.userId !== user.id && !this.roles.isAdmin(user)) {
      throw new NotFoundException('Emergency event not found.');
    }
    return this.ownerView(event);
  }

  async cancelEvent(user: AuthenticatedUser, eventId: string, dto: CancelEmergencyEventDto) {
    const event = await this.findEvent(eventId);
    if (event.userId !== user.id) throw new NotFoundException('Emergency event not found.');
    if (event.status !== 'ACTIVE') {
      throw new BadRequestException('Only an active emergency event can be cancelled.');
    }
    event.status = 'CANCELLED';
    event.cancelledAt = new Date().toISOString();
    event.cancelledReason = dto.reason?.trim() || 'Cancelled by patient';
    event.updatedAt = event.cancelledAt;
    await this.persistEvent(event);
    await this.recordNotification(
      event,
      'FCM',
      'NOT_CONFIGURED',
      'Cancellation update was not sent automatically. Tell your helper directly.',
      'cancellation',
    );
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
    return this.google.nearbyHospitals(event.latitude, event.longitude, 5000);
  }

  async getAmbulances(user: AuthenticatedUser, eventId?: string) {
    let event: EmergencyEvent | null = null;
    if (eventId) {
      event = await this.findEvent(eventId);
      if (event.userId !== user.id && !this.roles.isAdmin(user)) {
        throw new NotFoundException('Emergency event not found.');
      }
    }
    const directory = await this.directory();
    const address = event?.formattedAddress?.toLowerCase() || '';
    const items = directory
      .filter((service) => service.isActive && service.verificationStatus === 'VERIFIED')
      .filter((service) => {
        if (!address) return true;
        if (service.serviceAreas.includes('India')) return true;
        return service.serviceAreas.some((area) => address.includes(area.toLowerCase()));
      })
      .map((service) => this.ambulanceView(service));
    return {
      items,
      verifiedOnly: true,
      disclaimer:
        'Verified directory entries only. Medicare AI does not dispatch ambulances and cannot confirm availability. Call 108 or 112.',
    };
  }

  async issueShareToken(user: AuthenticatedUser, eventId: string) {
    const event = await this.findEvent(eventId);
    if (event.userId !== user.id) throw new NotFoundException('Emergency event not found.');
    const token = await this.issueShareTokenForEvent(event);
    await this.persistEvent(event);
    await this.audit.record(user.id, 'SHARE_TOKEN_CREATED', 'emergency_event', event.id, {
      expiresAt: event.shareTokenExpiresAt,
    });
    return {
      token: token.raw,
      helperUrl: `${this.appBaseUrl}/emergency/helper/${token.raw}`,
      expiresAt: event.shareTokenExpiresAt,
    };
  }

  async getSharedEvent(rawToken: string) {
    const hash = this.hashToken(rawToken);
    const events = await this.store.read<EmergencyEvent[]>(EVENTS_KEY, []);
    const event = events.find((item) => item.shareTokenHash === hash);
    if (!event) throw new NotFoundException('This emergency link is invalid or has expired.');
    if (!event.shareTokenExpiresAt || new Date(event.shareTokenExpiresAt).getTime() < Date.now()) {
      throw new NotFoundException('This emergency link is invalid or has expired.');
    }
    await this.audit.record(null, 'EVENT_OPENED', 'emergency_event', event.id, {
      via: 'share_token',
    });
    return {
      publicId: event.publicId,
      status: event.status,
      patientName: event.patientName,
      patientPhone: event.patientPhone || null,
      helperName: event.helperName,
      locationStatus: event.locationStatus,
      latitude: event.latitude,
      longitude: event.longitude,
      accuracyMeters: event.accuracyMeters,
      locationCapturedAt: event.locationCapturedAt,
      formattedAddress: event.formattedAddress,
      googleMapsUrl: event.googleMapsUrl,
      createdAt: event.createdAt,
      cancelledAt: event.cancelledAt,
      notificationStatus: event.notificationStatus,
      notificationMessage: event.notificationMessage,
      expiresAt: event.shareTokenExpiresAt,
      disclaimer: DISCLAIMER,
    };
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

  private async issueShareTokenForEvent(event: EmergencyEvent): Promise<{ raw: string }> {
    const raw = randomBytes(24).toString('hex');
    event.shareTokenHash = this.hashToken(raw);
    event.shareTokenExpiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString();
    return { raw };
  }

  private hashToken(token: string): string {
    return createHash('sha256').update(token).digest('hex');
  }

  private async notifyHelper(event: EmergencyEvent): Promise<{ status: string; message: string }> {
    const key = `${event.id}:FCM:helper`;
    const existing = (await this.store.read<NotificationRecord[]>(NOTIFICATIONS_KEY, [])).find(
      (record) => record.deduplicationKey === key,
    );
    if (existing) return { status: existing.status, message: existing.message };

    const status = this.pushConfigured ? 'NO_HELPER_DEVICE' : 'NOT_CONFIGURED';
    const message = this.pushConfigured
      ? 'Push is configured, but no registered helper device is linked to this contact. Call or use WhatsApp.'
      : 'Automatic push is not configured in this environment. Call your helper or use the WhatsApp button; the app has not notified anyone automatically.';
    await this.recordNotification(event, 'FCM', status, message);
    return { status, message };
  }

  private async recordNotification(
    event: EmergencyEvent,
    channel: NotificationRecord['channel'],
    status: string,
    message: string,
    kind: 'helper' | 'cancellation' = 'helper',
  ): Promise<void> {
    const now = new Date().toISOString();
    const key = `${event.id}:${channel}:${kind}`;
    await this.store.update<NotificationRecord[]>(NOTIFICATIONS_KEY, [], (current) => {
      if (current.some((record) => record.deduplicationKey === key)) return current;
      return [
        ...current,
        {
          id: randomUUID(),
          eventId: event.id,
          channel,
          status,
          deduplicationKey: key,
          message,
          attemptCount: 1,
          lastAttemptAt: now,
          createdAt: now,
        },
      ];
    });
  }

  private async directory(): Promise<AmbulanceService[]> {
    const current = await this.store.read<AmbulanceService[]>(AMBULANCE_KEY, []);
    if (current.length) return current;
    await this.store.write(AMBULANCE_KEY, AMBULANCES);
    return AMBULANCES;
  }

  private profileView(profile: EmergencyProfile) {
    return { ...profile };
  }

  private ownerView(event: EmergencyEvent, extra: Record<string, unknown> = {}) {
    const { shareTokenHash: _hash, idempotencyKey: _key, ...safe } = event;
    return { ...safe, ...extra };
  }

  private ambulanceView(service: AmbulanceService) {
    return { ...service };
  }
}
