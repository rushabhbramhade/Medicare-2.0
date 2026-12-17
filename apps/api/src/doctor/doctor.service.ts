import { createHash, randomUUID } from 'crypto';
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
  OnModuleInit,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { AuditService } from '../common/audit.service';
import { EmailService } from '../common/email.service';
import { GoogleMapsService } from '../common/google-maps.service';
import { HprAdapter } from './sources/hpr.adapter';
import { NmrAdapter } from './sources/nmr.adapter';
import { UhiAdapter } from './sources/uhi.adapter';
import { JsonStoreService } from '../common/json-store.service';
import { RolesService } from '../common/roles.service';
import { AuthenticatedUser } from '../common/types';
import {
  AddAvailabilityDto,
  AppointmentDecisionDto,
  CancelAppointmentDto,
  CreateAppointmentDto,
  DoctorPlacesDto,
  DoctorProfileDto,
  DoctorSearchDto,
  DoctorStatusDto,
  RecommendSpecialtyDto,
  ScheduleExceptionDto,
  ScheduleRuleDto,
  UpdateScheduleRuleDto,
  VerifyDoctorDto,
} from './doctor.dto';
import {
  AvailabilityException,
  AvailabilityRule,
  Clinic,
  DEMO_CLINICS,
  DEMO_DOCTORS,
  DEMO_SCHEDULE_RULES,
  DoctorRecord,
  SPECIALTIES,
  Specialty,
} from './doctor.seed';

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
  idempotencyKey?: string | null;
  sourceType?: string;
  availabilityFetchedAt?: string | null;
  availabilityValidUntil?: string | null;
  clinicTimezone?: string | null;
}

const DOCTOR_DIRECTORY_KEY = 'doctor-directory';
const DOCTOR_CLINICS_KEY = 'doctor-clinics';
const SCHEDULE_RULES_KEY = 'doctor-schedule-rules';
const SCHEDULE_EXCEPTIONS_KEY = 'doctor-schedule-exceptions';
const NOTIFICATION_FEED_KEY = 'doctor-notification-feed';
const APPOINTMENTS_KEY = 'appointments';
const EXTRA_SLOTS_KEY = 'doctor-extra-slots';
const NOTIFICATIONS_KEY = 'doctor-notifications';
const DISCLAIMER =
  'Doctor Intelligence helps you discover and request appointments. It is not a diagnosis or a guarantee of availability, credential status, or clinical suitability.';

@Injectable()
export class DoctorService implements OnModuleInit {
  private readonly logger = new Logger(DoctorService.name);
  private readonly clinicCache = new Map<string, Clinic>();

  constructor(
    private readonly store: JsonStoreService,
    private readonly config: ConfigService,
    private readonly roles: RolesService,
    private readonly audit: AuditService,
    private readonly email: EmailService,
    private readonly hpr: HprAdapter,
    private readonly uhi: UhiAdapter,
    private readonly nmr: NmrAdapter,
    private readonly google: GoogleMapsService,
  ) {}

  async onModuleInit(): Promise<void> {
    if ((this.config.get<string>('DOCTOR_DEMO_SEED') || 'true').toLowerCase() === 'false') return;
    const [doctors, clinics, rules] = await Promise.all([
      this.store.read<DoctorRecord[]>(DOCTOR_DIRECTORY_KEY, []),
      this.store.read<Clinic[]>(DOCTOR_CLINICS_KEY, []),
      this.store.read<AvailabilityRule[]>(SCHEDULE_RULES_KEY, []),
    ]);
    let seededDemo = false;
    if (!doctors.length && !clinics.length) {
      await Promise.all([
        this.store.write(DOCTOR_DIRECTORY_KEY, DEMO_DOCTORS),
        this.store.write(DOCTOR_CLINICS_KEY, DEMO_CLINICS),
      ]);
      seededDemo = true;
      this.logger.log('Seeded clearly labeled demo doctor fixtures.');
    }
    if (!rules.length && seededDemo) {
      await this.store.write(SCHEDULE_RULES_KEY, DEMO_SCHEDULE_RULES);
    }
    await this.loadClinics();
  }

  specialties(): { items: Specialty[] } {
    return { items: SPECIALTIES.filter((item) => item.isActive) };
  }

  async publicPlaces(dto: DoctorPlacesDto) {
    const retrievedAt = new Date().toISOString();
    const specialty = dto.q?.trim() || 'doctors';
    const city = dto.city?.trim();
    const textQuery = city ? `${specialty} in ${city}` : specialty;
    const places = this.google.configured
      ? await this.google.searchTextPlaces(textQuery, 'doctor', dto.limit ?? 12)
      : [];
    return {
      items: places.map((place) => ({
        ...place,
        source: 'google_places',
        label: 'Public Google Maps listing',
        isParticipatingProvider: false,
        isBookable: false,
      })),
      total: places.length,
      configured: this.google.configured,
      query: textQuery,
      source: 'google_places',
      retrievedAt,
      message: this.google.configured
        ? places.length
          ? 'Public listings from Google Maps. These are not Medicare participating providers and cannot be booked in the app.'
          : 'No public listings matched this search.'
        : 'Google Places is not configured on this server.',
      disclaimer: DISCLAIMER,
    };
  }

  async search(dto: DoctorSearchDto) {
    const retrievedAt = new Date().toISOString();
    const q = (dto.q || '').trim().toLowerCase();
    const specialty = (dto.specialty || '').trim().toLowerCase();
    const city = (dto.city || '').trim().toLowerCase();
    const language = (dto.language || '').trim().toLowerCase();
    const system = (dto.systemOfMedicine || '').trim().toLowerCase();
    const doctors = await this.directory();
    const matched = doctors
      .filter((doctor) => doctor.profileStatus === 'published' && doctor.verificationStatus !== 'rejected')
      .filter((doctor) => {
        const clinics = doctor.clinicIds.map((id) => this.clinic(id)).filter(Boolean) as Clinic[];
        const haystack = [
          doctor.fullName,
          doctor.bio,
          doctor.systemOfMedicine || '',
          ...doctor.specialties,
          ...doctor.languages,
          ...clinics.map((clinic) => `${clinic.name} ${clinic.city} ${clinic.address}`),
        ]
          .join(' ')
          .toLowerCase();
        if (q && !haystack.includes(q)) return false;
        if (specialty) {
          const specialtyMatch = SPECIALTIES.find(
            (item) =>
              item.id.toLowerCase() === specialty ||
              item.slug.toLowerCase() === specialty ||
              item.name.toLowerCase() === specialty,
          );
          if (
            !doctor.specialties.some((item) => item.toLowerCase() === specialty) &&
            doctor.primarySpecialtyId.toLowerCase() !== specialty &&
            (!specialtyMatch || doctor.primarySpecialtyId !== specialtyMatch.id)
          ) {
            return false;
          }
        }
        if (city && !clinics.some((clinic) => clinic.city.toLowerCase().includes(city))) return false;
        if (language && !doctor.languages.some((item) => item.toLowerCase().includes(language))) return false;
        if (system && (doctor.systemOfMedicine || '').toLowerCase() !== system) return false;
        if (dto.consultationType && !doctor.consultationTypes.includes(dto.consultationType)) return false;
        return true;
      });
    const dateFilter = dto.date?.slice(0, 10);
    const withDate = dateFilter
      ? (
          await Promise.all(
            matched.map(async (doctor) => {
              const slots = await this.availabilitySlots(doctor);
              return slots.some((slot) => localDateKey(new Date(slot.startAt), this.clinic(slot.clinicId)?.timezone || doctor.timezone || 'Asia/Kolkata') === dateFilter)
                ? doctor
                : null;
            }),
          )
        ).filter(Boolean) as DoctorRecord[]
      : matched;
    const page = Math.max(1, dto.page || 1);
    const limit = Math.min(50, Math.max(1, dto.limit || 10));
    const start = (page - 1) * limit;
    const items = withDate.slice(start, start + limit);
    return {
      items: items.map((doctor) => this.publicDoctor(doctor)),
      page,
      hasMore: start + limit < withDate.length,
      total: withDate.length,
      sources: this.sourceStatuses(withDate.length, retrievedAt),
      coverage: {
        complete: false,
        message:
          'Results include Medicare participating providers only. HPR registry lookup and UHI provider discovery are not configured in this environment. This is not a complete list of all doctors.',
      },
      retrievedAt,
      disclaimer: DISCLAIMER,
    };
  }

  async get(id: string) {
    const doctor = (await this.directory()).find((item) => item.id === id);
    if (!doctor || doctor.profileStatus !== 'published') throw new NotFoundException('Doctor profile not found.');
    const slots = await this.availabilitySlots(doctor);
    const clinic = this.clinic(doctor.clinicIds[0]);
    return {
      doctor: this.publicDoctor(doctor),
      availability: slots,
      availabilityFetchedAt: new Date().toISOString(),
      availabilityValidUntil: null,
      clinicTimezone: clinic?.timezone || doctor.timezone || 'Asia/Kolkata',
      sourceType: doctor.sourceType || 'medicare_provider',
      disclaimer: DISCLAIMER,
    };
  }

  async locations(id: string) {
    const doctor = await this.findDoctor(id);
    if (doctor.profileStatus !== 'published') throw new NotFoundException('Doctor profile not found.');
    return {
      items: doctor.clinicIds.map((clinicId) => this.clinic(clinicId)).filter(Boolean),
    };
  }

  async availability(id: string) {
    const doctor = await this.findDoctor(id);
    if (doctor.profileStatus !== 'published') throw new NotFoundException('Doctor profile not found.');
    const clinic = this.clinic(doctor.clinicIds[0]);
    const slots = await this.availabilitySlots(doctor);
    return {
      doctorId: doctor.id,
      timezone: clinic?.timezone || doctor.timezone || 'Asia/Kolkata',
      slots,
      fetchedAt: new Date().toISOString(),
      validUntil: null,
      sourceType: doctor.sourceType || 'medicare_provider',
      sourceLabel: 'Updated by clinic',
      disclaimer: 'A request is not confirmed until the assigned doctor accepts it.',
    };
  }

  async recommendSpecialty(dto: RecommendSpecialtyDto) {
    const baseUrl = (this.config.get<string>('AI_SERVICE_URL') || '').replace(/\/$/, '');
    const token = this.config.get<string>('INTERNAL_SERVICE_TOKEN') || '';
    if (baseUrl && token) {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 45_000);
      try {
        const response = await fetch(`${baseUrl}/doctor/recommend-specialty`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'x-internal-token': token,
          },
          body: JSON.stringify({ concern: dto.concern, language: dto.language || 'en' }),
          signal: controller.signal,
        });
        const data = await response.json().catch(() => ({}));
        if (response.ok && Array.isArray(data.suggestions)) {
          const suggestions = data.suggestions
            .map((suggestion: any) => {
              const specialty = SPECIALTIES.find(
                (item) =>
                  item.id === suggestion.specialtyId ||
                  item.name.toLowerCase() === String(suggestion.name || '').toLowerCase(),
              );
              return specialty
                ? {
                    specialtyId: specialty.id,
                    name: specialty.name,
                    reason: typeof suggestion.reason === 'string' ? suggestion.reason : '',
                  }
                : null;
            })
            .filter(Boolean);
          if (suggestions.length) {
            return {
              suggestions,
              emergency: !!data.emergency,
              emergencyGuidance: data.emergencyGuidance || null,
              disclaimer: data.disclaimer || DISCLAIMER,
              provider: data.provider || 'gemini',
              model: data.model || null,
            };
          }
        }
      } catch (error) {
        this.logger.warn(`Specialty AI unavailable: ${(error as Error).message}`);
      } finally {
        clearTimeout(timer);
      }
    }
    return this.fallbackSpecialty(dto.concern);
  }

  async createAppointment(user: AuthenticatedUser, dto: CreateAppointmentDto, headerKey?: string) {
    const idempotencyKey = (dto.idempotencyKey || headerKey || '').trim() || null;
    if (idempotencyKey) {
      const existing = (await this.store.read<Appointment[]>(APPOINTMENTS_KEY, [])).find(
        (item) => item.patientId === user.id && item.idempotencyKey === idempotencyKey,
      );
      if (existing) {
        return {
          appointment: this.appointmentView(existing),
          message: 'This appointment request was already received.',
          emailStatus: existing.notificationStatus,
          idempotent: true,
        };
      }
    }
    const doctor = await this.findDoctor(dto.doctorId);
    if (doctor.profileStatus !== 'published') throw new BadRequestException('This doctor is not accepting requests.');
    const clinic = this.clinic(dto.clinicId);
    if (!clinic || !doctor.clinicIds.includes(clinic.id)) {
      throw new BadRequestException('Choose a clinic listed on this doctor’s profile.');
    }
    const slots = await this.availabilitySlots(doctor);
    const slot = slots.find((item) => item.id === dto.availabilityId);
    if (!slot || slot.status !== 'available') {
      throw new ConflictException('This appointment slot is no longer available. Please choose another time.');
    }
    if (!doctor.consultationTypes.includes(dto.consultationType)) {
      throw new BadRequestException('This consultation type is not offered by the selected doctor.');
    }
    if (slot.consultationType !== dto.consultationType) {
      throw new BadRequestException('The selected slot is for a different consultation type.');
    }

    const now = new Date().toISOString();
    const patientName =
      (typeof user.userMetadata.full_name === 'string' && user.userMetadata.full_name.trim()) ||
      user.email?.split('@')[0] ||
      'Patient';
    const appointment: Appointment = {
      id: randomUUID(),
      publicId: `apt_${randomUUID().slice(0, 8)}`,
      patientId: user.id,
      patientName,
      patientEmail: user.email || '',
      patientPhone: typeof user.userMetadata.phone === 'string' ? user.userMetadata.phone : '',
      doctorId: doctor.id,
      doctorName: doctor.fullName,
      clinicId: clinic.id,
      clinicName: clinic.name,
      availabilityId: slot.id,
      startAt: slot.startAt,
      endAt: slot.endAt,
      consultationType: dto.consultationType,
      patientNote: dto.patientNote?.trim() || '',
      status: 'pending',
      createdAt: now,
      updatedAt: now,
      decisionAt: null,
      decisionBy: null,
      decisionReason: null,
      cancelledAt: null,
      cancelReason: null,
      notificationStatus: 'PENDING',
      idempotencyKey,
      sourceType: doctor.sourceType || 'medicare_provider',
      availabilityFetchedAt: new Date().toISOString(),
      availabilityValidUntil: null,
      clinicTimezone: clinic.timezone || doctor.timezone || 'Asia/Kolkata',
    };

    let existingAppointment: Appointment | null = null;
    await this.store.update<Appointment[]>(APPOINTMENTS_KEY, [], (current) => {
      if (idempotencyKey) {
        const duplicate = current.find(
          (item) => item.patientId === user.id && item.idempotencyKey === idempotencyKey,
        );
        if (duplicate) {
          existingAppointment = duplicate;
          return current;
        }
      }
      const conflict = current.some(
        (item) =>
          item.doctorId === doctor.id &&
          (item.status === 'pending' || item.status === 'confirmed') &&
          intervalsOverlap(slot.startAt, slot.endAt, item.startAt, item.endAt),
      );
      if (conflict) {
        throw new ConflictException('This appointment slot is no longer available. Please choose another time.');
      }
      return [...current, appointment];
    });
    const duplicate = existingAppointment as Appointment | null;
    if (duplicate) {
      return {
        appointment: this.appointmentView(duplicate),
        message: 'This appointment request was already received.',
        emailStatus: duplicate.notificationStatus,
        idempotent: true,
      };
    }
    await this.audit.record(user.id, 'APPOINTMENT_CREATED', 'appointment', appointment.id, {
      doctorId: doctor.id,
      slotId: slot.id,
    });
    const notification = await this.notifyAppointment(appointment, doctor, 'created');
    appointment.notificationStatus = notification.status;
    await this.persistAppointment(appointment);
    return {
      appointment: this.appointmentView(appointment),
      message: 'Your appointment request has been received. It is pending confirmation.',
      emailStatus: notification.status,
    };
  }

  async myAppointments(user: AuthenticatedUser) {
    const items = await this.store.read<Appointment[]>(APPOINTMENTS_KEY, []);
    return {
      items: items
        .filter((item) => item.patientId === user.id)
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
        .map((item) => this.appointmentView(item)),
      disclaimer: DISCLAIMER,
    };
  }

  async doctorAppointments(user: AuthenticatedUser) {
    const doctors = await this.directory();
    const isAdmin = this.roles.isAdmin(user);
    const assignedIds = doctors
      .filter((doctor) => this.doctorBelongsToUser(doctor, user))
      .map((doctor) => doctor.id);
    if (!isAdmin && !assignedIds.length && !this.roles.isDoctor(user)) {
      throw new ForbiddenException('Doctor access is required.');
    }
    const items = await this.store.read<Appointment[]>(APPOINTMENTS_KEY, []);
    return {
      items: items
        .filter((item) => isAdmin || assignedIds.includes(item.doctorId))
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
        .map((item) => this.appointmentView(item)),
    };
  }

  async getAppointment(user: AuthenticatedUser, id: string) {
    const appointment = await this.findAppointment(id);
    const doctors = await this.directory();
    const doctor = doctors.find((item) => item.id === appointment.doctorId);
    const allowed =
      appointment.patientId === user.id ||
      this.roles.isAdmin(user) ||
      (doctor ? this.doctorBelongsToUser(doctor, user) : false);
    if (!allowed) throw new NotFoundException('Appointment not found.');
    return this.appointmentView(appointment);
  }

  async decideAppointment(user: AuthenticatedUser, id: string, dto: AppointmentDecisionDto) {
    const appointment = await this.findAppointment(id);
    const doctor = (await this.directory()).find((item) => item.id === appointment.doctorId);
    const allowed = this.roles.isAdmin(user) || (doctor ? this.doctorBelongsToUser(doctor, user) : false);
    if (!allowed) throw new ForbiddenException('Only the assigned doctor or an authorized reviewer can decide this request.');
    if (appointment.status !== 'pending') {
      throw new BadRequestException('Only a pending appointment request can be accepted or declined.');
    }
    appointment.status = dto.decision;
    appointment.decisionAt = new Date().toISOString();
    appointment.decisionBy = user.id;
    appointment.decisionReason = dto.reason?.trim() || null;
    appointment.updatedAt = appointment.decisionAt;
    await this.persistAppointment(appointment);
    await this.audit.record(user.id, `APPOINTMENT_${dto.decision.toUpperCase()}`, 'appointment', id, {
      reasonProvided: !!dto.reason,
    });
    if (doctor) {
      const notification = await this.notifyAppointment(appointment, doctor, dto.decision);
      appointment.notificationStatus = notification.status;
      await this.persistAppointment(appointment);
    }
    return this.appointmentView(appointment);
  }

  async cancelAppointment(user: AuthenticatedUser, id: string, dto: CancelAppointmentDto) {
    const appointment = await this.findAppointment(id);
    const doctor = (await this.directory()).find((item) => item.id === appointment.doctorId);
    const allowed =
      appointment.patientId === user.id ||
      this.roles.isAdmin(user) ||
      (doctor ? this.doctorBelongsToUser(doctor, user) : false);
    if (!allowed) throw new NotFoundException('Appointment not found.');
    if (!['pending', 'confirmed'].includes(appointment.status)) {
      throw new BadRequestException('This appointment cannot be cancelled in its current state.');
    }
    appointment.status = 'cancelled';
    appointment.cancelledAt = new Date().toISOString();
    appointment.cancelReason = dto.reason?.trim() || 'Cancelled by user';
    appointment.updatedAt = appointment.cancelledAt;
    await this.persistAppointment(appointment);
    await this.audit.record(user.id, 'APPOINTMENT_CANCELLED', 'appointment', id, {
      reasonProvided: !!dto.reason,
    });
    return this.appointmentView(appointment);
  }

  async upsertDoctorProfile(user: AuthenticatedUser, dto: DoctorProfileDto) {
    if (!this.roles.isDoctor(user) && !this.roles.isAdmin(user)) {
      throw new ForbiddenException('A doctor account is required to submit a doctor profile.');
    }
    this.validateProfile(dto);
    if (dto.consentToVerify === false) {
      throw new BadRequestException('Consent to verification is required before a profile can be submitted.');
    }
    const directory = await this.directory();
    const existing = directory.find((doctor) => this.doctorBelongsToUser(doctor, user));
    const now = new Date().toISOString();
    const clinicIds = await this.resolveClinics(user, dto);
    const registrationInput = dto.registrationNumber?.trim();
    if (!existing && !registrationInput) {
      throw new BadRequestException('A registration number is required for a new provider profile.');
    }
    const registrationMasked = registrationInput ? this.maskRegistration(registrationInput) : existing?.registrationNumberMasked ?? null;
    const registrationHash = registrationInput
      ? createHash('sha256').update(registrationInput).digest('hex')
      : existing?.registrationNumberHash ?? null;
    const qualifications = dto.qualifications.map((item) => ({
      qualification: item.qualification,
      institution: item.institution,
      year: item.year ?? null,
    }));
    const shared = {
      fullName: dto.fullName.trim(),
      primarySpecialtyId: dto.primarySpecialtyId,
      specialties: [...new Set(dto.specialties)],
      experienceYears: dto.experienceYears,
      qualifications,
      bio: dto.bio.trim(),
      consultationFee: dto.consultationFee,
      clinicIds,
      languages: [...new Set(dto.languages)],
      consultationTypes: [...new Set(dto.consultationTypes)],
      publicPhone: dto.publicPhone?.trim() || existing?.publicPhone || '',
      publicEmail: dto.publicEmail?.trim() || existing?.publicEmail || user.email || '',
      registrationNumberMasked: registrationMasked,
      registrationNumberHash: registrationHash,
      registrationBody: dto.registrationBody?.trim() || existing?.registrationBody || null,
      nmrId: dto.nmrId?.trim() || existing?.nmrId || null,
      hprId: dto.hprId?.trim() || existing?.hprId || null,
      systemOfMedicine: dto.systemOfMedicine?.trim() || existing?.systemOfMedicine || null,
      timezone: dto.timezone?.trim() || existing?.timezone || 'Asia/Kolkata',
      consentToVerify: true,
      consentAt: existing?.consentAt || now,
      verificationStatus: 'pending' as const,
      verificationExplanation:
        'Profile submitted for review. It is not verified until an authorized reviewer records an official-source check.',
      verificationScope: null,
      verificationMethod: null,
      verificationSource: null,
      verificationCheckedAt: null,
      verificationNextReviewAt: null,
      profileStatus: 'pending_verification' as const,
      sourceType: 'medicare_provider' as const,
      profileUpdatedAt: now,
      updatedAt: now,
    };
    const record: DoctorRecord = existing
      ? {
          ...existing,
          ...shared,
          verificationHistory: [
            ...existing.verificationHistory,
            {
              status: 'pending',
              at: now,
              note: 'Profile submitted or updated by the doctor. Credentials are pending review.',
              reviewerId: null,
            },
          ],
        }
      : {
          ...shared,
          id: `doctor-${randomUUID()}`,
          userId: user.id,
          currency: 'INR',
          isDemo: false,
          sourceRecordId: `medicare-provider:${randomUUID()}`,
          verificationHistory: [
            {
              status: 'pending',
              at: now,
              note: 'Profile submitted by the doctor. Credentials are pending review.',
              reviewerId: null,
            },
          ],
          createdAt: now,
        };
    await this.store.write(
      DOCTOR_DIRECTORY_KEY,
      existing ? directory.map((item) => (item.id === record.id ? record : item)) : [...directory, record],
    );
    await this.audit.record(user.id, 'DOCTOR_PROFILE_SUBMITTED', 'doctor', record.id, {
      specialty: record.primarySpecialtyId,
      clinicCount: record.clinicIds.length,
      registrationBodyProvided: !!record.registrationBody,
    });
    return this.adminDoctor(record);
  }

  async providerProfile(user: AuthenticatedUser) {
    const doctor = (await this.directory()).find((item) => this.doctorBelongsToUser(item, user));
    return {
      doctor: doctor ? this.adminDoctor(doctor) : null,
      schedules: doctor ? await this.providerSchedules(user) : { rules: [], exceptions: [] },
      sourceStatus: this.sourceStatuses(doctor ? 1 : 0, new Date().toISOString()),
    };
  }

  async providerSchedules(user: AuthenticatedUser) {
    const doctor = await this.myDoctor(user);
    const rules = (await this.store.read<AvailabilityRule[]>(SCHEDULE_RULES_KEY, [])).filter(
      (rule) => rule.doctorId === doctor.id,
    );
    const exceptions = (await this.store.read<AvailabilityException[]>(SCHEDULE_EXCEPTIONS_KEY, [])).filter(
      (item) => item.doctorId === doctor.id,
    );
    return { rules, exceptions, timezone: doctor.timezone || 'Asia/Kolkata' };
  }

  async addScheduleRule(user: AuthenticatedUser, dto: ScheduleRuleDto) {
    const doctor = await this.myDoctor(user);
    this.assertOwnedClinic(doctor, dto.clinicId);
    this.validateRuleTimes(dto.startTime, dto.endTime);
    const now = new Date().toISOString();
    const rule: AvailabilityRule = {
      id: `rule_${randomUUID()}`,
      doctorId: doctor.id,
      clinicId: dto.clinicId,
      weekday: dto.weekday,
      startTime: dto.startTime,
      endTime: dto.endTime,
      slotMinutes: dto.slotMinutes,
      consultationTypes: [...new Set(dto.consultationTypes)],
      timezone: dto.timezone || doctor.timezone || 'Asia/Kolkata',
      effectiveFrom: dto.effectiveFrom || null,
      effectiveTo: dto.effectiveTo || null,
      active: dto.active ?? true,
      createdAt: now,
      updatedAt: now,
    };
    await this.store.update<AvailabilityRule[]>(SCHEDULE_RULES_KEY, [], (current) => [...current, rule]);
    await this.audit.record(user.id, 'DOCTOR_SCHEDULE_RULE_CREATED', 'doctor', doctor.id, { ruleId: rule.id });
    return rule;
  }

  async updateScheduleRule(user: AuthenticatedUser, id: string, dto: UpdateScheduleRuleDto) {
    const doctor = await this.myDoctor(user);
    let updated: AvailabilityRule | null = null;
    await this.store.update<AvailabilityRule[]>(SCHEDULE_RULES_KEY, [], (current) => {
      const index = current.findIndex((rule) => rule.id === id && rule.doctorId === doctor.id);
      if (index === -1) throw new NotFoundException('Schedule rule not found.');
      if (dto.clinicId) this.assertOwnedClinic(doctor, dto.clinicId);
      const next = [...current];
      next[index] = {
        ...next[index],
        ...dto,
        consultationTypes: dto.consultationTypes ? [...new Set(dto.consultationTypes)] : next[index].consultationTypes,
        timezone: dto.timezone || next[index].timezone,
        effectiveFrom: dto.effectiveFrom !== undefined ? dto.effectiveFrom : next[index].effectiveFrom,
        effectiveTo: dto.effectiveTo !== undefined ? dto.effectiveTo : next[index].effectiveTo,
        updatedAt: new Date().toISOString(),
      };
      this.validateRuleTimes(next[index].startTime, next[index].endTime);
      updated = next[index];
      return next;
    });
    if (!updated) throw new NotFoundException('Schedule rule not found.');
    await this.audit.record(user.id, 'DOCTOR_SCHEDULE_RULE_UPDATED', 'doctor', doctor.id, { ruleId: id });
    return updated;
  }

  async deleteScheduleRule(user: AuthenticatedUser, id: string) {
    const doctor = await this.myDoctor(user);
    let removed = false;
    await this.store.update<AvailabilityRule[]>(SCHEDULE_RULES_KEY, [], (current) => {
      removed = current.some((rule) => rule.id === id && rule.doctorId === doctor.id);
      return current.filter((rule) => !(rule.id === id && rule.doctorId === doctor.id));
    });
    if (!removed) throw new NotFoundException('Schedule rule not found.');
    await this.audit.record(user.id, 'DOCTOR_SCHEDULE_RULE_DELETED', 'doctor', doctor.id, { ruleId: id });
    return { deleted: true };
  }

  async addScheduleException(user: AuthenticatedUser, dto: ScheduleExceptionDto) {
    const doctor = await this.myDoctor(user);
    this.assertOwnedClinic(doctor, dto.clinicId);
    if (dto.type === 'custom' && (!dto.startTime || !dto.endTime)) {
      throw new BadRequestException('Custom exceptions need a start and end time.');
    }
    if (dto.startTime && dto.endTime) this.validateRuleTimes(dto.startTime, dto.endTime);
    const exception: AvailabilityException = {
      id: `exception_${randomUUID()}`,
      doctorId: doctor.id,
      clinicId: dto.clinicId,
      date: dto.date.slice(0, 10),
      type: dto.type,
      startTime: dto.startTime || null,
      endTime: dto.endTime || null,
      reason: dto.reason?.trim() || null,
      createdAt: new Date().toISOString(),
    };
    await this.store.update<AvailabilityException[]>(SCHEDULE_EXCEPTIONS_KEY, [], (current) => [...current, exception]);
    await this.audit.record(user.id, 'DOCTOR_SCHEDULE_EXCEPTION_CREATED', 'doctor', doctor.id, {
      exceptionId: exception.id,
      type: exception.type,
    });
    return exception;
  }

  async deleteScheduleException(user: AuthenticatedUser, id: string) {
    const doctor = await this.myDoctor(user);
    let removed = false;
    await this.store.update<AvailabilityException[]>(SCHEDULE_EXCEPTIONS_KEY, [], (current) => {
      removed = current.some((item) => item.id === id && item.doctorId === doctor.id);
      return current.filter((item) => !(item.id === id && item.doctorId === doctor.id));
    });
    if (!removed) throw new NotFoundException('Schedule exception not found.');
    await this.audit.record(user.id, 'DOCTOR_SCHEDULE_EXCEPTION_DELETED', 'doctor', doctor.id, { exceptionId: id });
    return { deleted: true };
  }

  sourceStatuses(itemCount = 0, retrievedAt = new Date().toISOString()) {
    const hprConfigured = this.hpr.configured;
    const uhiConfigured = this.uhi.configured;
    return [
      {
        id: 'medicare_provider',
        name: 'Medicare participating providers',
        status: itemCount ? 'ok' : 'no_match',
        itemCount,
        retrievedAt,
        configured: true,
        region: 'IN',
        note: 'Provider-submitted profiles and clinic-maintained schedules.',
      },
      {
        id: 'hpr',
        name: 'ABDM HPR',
        status: hprConfigured ? 'configured' : 'not_configured',
        itemCount: 0,
        retrievedAt: null,
        configured: hprConfigured,
        region: 'IN',
        note: 'Official registry enrichment only. Requires issued ABDM credentials; no claim is made without a successful response.',
      },
      {
        id: 'uhi',
        name: 'ABDM UHI',
        status: uhiConfigured ? 'configured' : 'not_configured',
        itemCount: 0,
        retrievedAt: null,
        configured: uhiConfigured,
        region: 'IN',
        note: 'Network discovery and booking require participant onboarding and a live provider network.',
      },
      {
        id: 'google_places',
        name: 'Google Places public listings',
        status: this.google.configured ? 'configured' : 'not_configured',
        itemCount: 0,
        retrievedAt: this.google.configured ? retrievedAt : null,
        configured: this.google.configured,
        region: 'IN',
        note: 'Public doctor and clinic listings shown separately. They are not Medicare participating providers and are not credential-checked.',
      },
      {
        id: 'nmr_manual',
        name: 'NMC NMR manual review',
        status: 'manual',
        itemCount: 0,
        retrievedAt: null,
        configured: true,
        region: 'IN',
        note: 'Admin evidence workflow only. The NMR portal is never scraped.',
      },
    ];
  }

  async adminDoctors() {
    return { items: (await this.directory()).map((doctor) => this.adminDoctor(doctor)) };
  }

  async verificationQueue() {
    const doctors = await this.directory();
    return {
      items: doctors
        .filter((doctor) => doctor.verificationStatus === 'pending' || doctor.profileStatus === 'pending_verification')
        .map((doctor) => this.adminDoctor(doctor)),
    };
  }

  async verifyDoctor(admin: AuthenticatedUser, id: string, dto: VerifyDoctorDto) {
    const directory = await this.directory();
    const doctor = directory.find((item) => item.id === id);
    if (!doctor) throw new NotFoundException('Doctor profile not found.');
    if (doctor.isDemo) throw new BadRequestException('Demo profiles cannot be verified. They are interface fixtures only.');
    if (dto.status === 'verified' && (!dto.sourceName?.trim() || !dto.sourceReference?.trim())) {
      throw new BadRequestException(
        'A verification decision needs the official source name and a source reference. Do not verify without evidence.',
      );
    }
    const now = new Date().toISOString();
    doctor.verificationStatus = dto.status;
    doctor.verificationMethod = dto.status === 'verified' ? dto.method || 'other' : null;
    doctor.verificationSource = dto.sourceName?.trim() || null;
    doctor.verificationScope = dto.status === 'verified' ? 'registration_and_public_profile' : null;
    doctor.verificationCheckedAt = dto.status === 'verified' ? dto.checkedAt || now : null;
    doctor.verificationNextReviewAt = dto.status === 'verified' ? dto.nextReviewAt || null : null;
    doctor.verificationExplanation =
      dto.status === 'verified'
        ? `Registration checked by an authorized reviewer using ${dto.sourceName?.trim()} on ${(dto.checkedAt || now).slice(0, 10)}. This confirms the recorded credential check, not clinical competence or ongoing good standing.`
        : dto.status === 'pending'
          ? 'Review is pending. This profile is not verified.'
          : 'This profile could not be verified. Do not treat it as verified.';
    if (dto.status === 'verified') {
      if (dto.publish ?? true) doctor.profileStatus = 'published';
    } else {
      doctor.profileStatus = 'pending_verification';
    }
    doctor.verificationHistory = [
      ...doctor.verificationHistory,
      {
        status: dto.status,
        at: now,
        note:
          dto.notes?.trim() ||
          (dto.sourceName
            ? `${dto.sourceName}${dto.sourceReference ? ` · ${dto.sourceReference}` : ''}`
            : 'Reviewer decision.'),
        reviewerId: admin.id,
      },
    ];
    doctor.updatedAt = now;
    await this.store.write(DOCTOR_DIRECTORY_KEY, directory);
    await this.audit.record(admin.id, 'DOCTOR_VERIFICATION_UPDATED', 'doctor', id, {
      status: dto.status,
      profileStatus: doctor.profileStatus,
      method: doctor.verificationMethod,
      sourceProvided: !!dto.sourceName,
      sourceReferenceProvided: !!dto.sourceReference,
    });
    return this.adminDoctor(doctor);
  }

  async setDoctorStatus(admin: AuthenticatedUser, id: string, dto: DoctorStatusDto) {
    const directory = await this.directory();
    const doctor = directory.find((item) => item.id === id);
    if (!doctor) throw new NotFoundException('Doctor profile not found.');
    doctor.profileStatus = dto.profileStatus;
    doctor.updatedAt = new Date().toISOString();
    await this.store.write(DOCTOR_DIRECTORY_KEY, directory);
    await this.audit.record(admin.id, 'DOCTOR_STATUS_UPDATED', 'doctor', id, {
      profileStatus: dto.profileStatus,
    });
    return this.adminDoctor(doctor);
  }

  async addAvailability(admin: AuthenticatedUser, id: string, dto: AddAvailabilityDto) {
    const doctor = await this.findDoctor(id);
    const clinic = this.clinic(dto.clinicId);
    if (!clinic || !doctor.clinicIds.includes(clinic.id)) {
      throw new BadRequestException('Choose a clinic listed on this doctor’s profile.');
    }
    if (new Date(dto.endAt).getTime() <= new Date(dto.startAt).getTime()) {
      throw new BadRequestException('The slot end time must be after the start time.');
    }
    const slot: AvailabilitySlot = {
      id: `slot_extra_${randomUUID()}`,
      doctorId: id,
      clinicId: clinic.id,
      startAt: dto.startAt,
      endAt: dto.endAt,
      consultationType: dto.consultationType,
      status: 'available',
    };
    await this.store.update<AvailabilitySlot[]>(EXTRA_SLOTS_KEY, [], (current) => [...current, slot]);
    await this.audit.record(admin.id, 'DOCTOR_AVAILABILITY_ADDED', 'doctor', id, {
      slotId: slot.id,
    });
    return slot;
  }

  async auditLog(limit = 100) {
    return { items: await this.audit.list(limit) };
  }

  private async availabilitySlots(doctor: DoctorRecord): Promise<AvailabilitySlot[]> {
    const appointments = await this.store.read<Appointment[]>(APPOINTMENTS_KEY, []);
    const booked = appointments.filter(
      (item) => item.status === 'pending' || item.status === 'confirmed',
    );
    const extra = (await this.store.read<AvailabilitySlot[]>(EXTRA_SLOTS_KEY, [])).filter(
      (slot) => slot.doctorId === doctor.id,
    );
    const rules = (await this.store.read<AvailabilityRule[]>(SCHEDULE_RULES_KEY, [])).filter(
      (rule) => rule.doctorId === doctor.id && rule.active,
    );
    const exceptions = (await this.store.read<AvailabilityException[]>(SCHEDULE_EXCEPTIONS_KEY, [])).filter(
      (item) => item.doctorId === doctor.id,
    );
    const generated = rules.length ? this.generateRuleSlots(doctor, rules, exceptions) : [];
    return [...generated, ...extra]
      .filter(
        (slot) =>
          !booked.some(
            (appointment) =>
              appointment.doctorId === doctor.id &&
              intervalsOverlap(slot.startAt, slot.endAt, appointment.startAt, appointment.endAt),
          ),
      )
      .filter((slot) => new Date(slot.startAt).getTime() > Date.now())
      .sort((a, b) => a.startAt.localeCompare(b.startAt))
      .map((slot) => ({
        ...slot,
        status: 'available' as const,
        sourceType: slot.sourceType || (doctor.sourceType || 'medicare_provider'),
        fetchedAt: slot.fetchedAt || new Date().toISOString(),
        validUntil: slot.validUntil || null,
      }));
  }

  private generateRuleSlots(
    doctor: DoctorRecord,
    rules: AvailabilityRule[],
    exceptions: AvailabilityException[],
  ): AvailabilitySlot[] {
    const slots: AvailabilitySlot[] = [];
    const now = new Date();
    for (const rule of rules) {
      const clinic = this.clinic(rule.clinicId);
      if (!clinic) continue;
      const timezone = rule.timezone || clinic.timezone || doctor.timezone || 'Asia/Kolkata';
      const exceptionByDate = new Map(
        exceptions.filter((item) => item.clinicId === rule.clinicId).map((item) => [item.date, item]),
      );
      for (let day = 0; day < 21; day += 1) {
        const date = new Date(now.getTime() + day * 24 * 60 * 60 * 1000);
        const dateKey = localDateKey(date, timezone);
        const weekday = new Date(`${dateKey}T12:00:00Z`).getUTCDay();
        if (weekday !== rule.weekday) continue;
        if (rule.effectiveFrom && dateKey < rule.effectiveFrom.slice(0, 10)) continue;
        if (rule.effectiveTo && dateKey > rule.effectiveTo.slice(0, 10)) continue;
        const exception = exceptionByDate.get(dateKey);
        if (exception?.type === 'closed') continue;
        const startTime = exception?.type === 'custom' && exception.startTime ? exception.startTime : rule.startTime;
        const endTime = exception?.type === 'custom' && exception.endTime ? exception.endTime : rule.endTime;
        for (const time of timeSlots(startTime, endTime, rule.slotMinutes)) {
          const startAt = zonedTimeToUtc(dateKey, time, timezone);
          const endAt = new Date(new Date(startAt).getTime() + rule.slotMinutes * 60 * 1000).toISOString();
          if (new Date(startAt).getTime() <= Date.now()) continue;
          for (const consultationType of rule.consultationTypes) {
            if (!doctor.consultationTypes.includes(consultationType)) continue;
            slots.push({
              id: `slot_${doctor.id}_${clinic.id}_${dateKey.replace(/-/g, '')}_${time.replace(':', '')}_${consultationType}`,
              doctorId: doctor.id,
              clinicId: clinic.id,
              startAt,
              endAt,
              consultationType,
              status: 'available',
              sourceType: doctor.sourceType || 'medicare_provider',
              fetchedAt: new Date().toISOString(),
              validUntil: `${dateKey}T23:59:59`,
            });
          }
        }
      }
    }
    return slots;
  }

  private async directory(): Promise<DoctorRecord[]> {
    const list = await this.store.read<DoctorRecord[]>(DOCTOR_DIRECTORY_KEY, []);
    await this.loadClinics();
    return list;
  }

  private async loadClinics(): Promise<void> {
    const dynamic = await this.store.read<Clinic[]>(DOCTOR_CLINICS_KEY, []);
    this.clinicCache.clear();
    for (const clinic of dynamic) {
      if (clinic.isActive !== false) this.clinicCache.set(clinic.id, clinic);
    }
  }

  private async resolveClinics(user: AuthenticatedUser, dto: DoctorProfileDto): Promise<string[]> {
    const existingIds = [...new Set(dto.clinicIds || [])];
    for (const id of existingIds) {
      if (!this.clinic(id)) throw new BadRequestException('One or more clinics were not found.');
    }
    const dynamic = await this.store.read<Clinic[]>(DOCTOR_CLINICS_KEY, []);
    const created: Clinic[] = [];
    const ids = new Set(existingIds);
    const now = new Date().toISOString();
    let changed = false;
    for (const input of dto.clinics || []) {
      if (input.id) {
        const current = this.clinic(input.id);
        if (!current) throw new BadRequestException('The selected clinic was not found.');
        if (!this.roles.isAdmin(user) && current.ownerUserId && current.ownerUserId !== user.id) {
          throw new ForbiddenException('You cannot attach a clinic owned by another provider.');
        }
        const index = dynamic.findIndex((item) => item.id === current.id);
        if (index >= 0) {
          const updated: Clinic = {
            ...dynamic[index],
            name: input.name.trim() || dynamic[index].name,
            address: input.address.trim() || dynamic[index].address,
            city: input.city.trim() || dynamic[index].city,
            state: input.state?.trim() ?? dynamic[index].state,
            postalCode: input.postalCode?.trim() ?? dynamic[index].postalCode,
            latitude: input.latitude,
            longitude: input.longitude,
            publicPhone: input.publicPhone?.trim() ?? dynamic[index].publicPhone,
            website: input.website?.trim() ?? dynamic[index].website,
            timezone: input.timezone?.trim() || dynamic[index].timezone,
            updatedAt: now,
          };
          dynamic[index] = updated;
          this.clinicCache.set(updated.id, updated);
          changed = true;
        }
        ids.add(current.id);
        continue;
      }
      const clinic: Clinic = {
        id: `clinic-${randomUUID()}`,
        name: input.name.trim(),
        address: input.address.trim(),
        city: input.city.trim(),
        state: input.state?.trim() || '',
        postalCode: input.postalCode?.trim() || '',
        latitude: input.latitude,
        longitude: input.longitude,
        publicPhone: input.publicPhone?.trim() || '',
        isDemo: false,
        ownerUserId: user.id,
        website: input.website?.trim() || null,
        timezone: input.timezone?.trim() || 'Asia/Kolkata',
        sourceType: 'medicare_provider',
        isActive: true,
        updatedAt: now,
      };
      created.push(clinic);
      this.clinicCache.set(clinic.id, clinic);
      ids.add(clinic.id);
    }
    if (created.length) {
      dynamic.push(...created);
    }
    if (created.length || changed) {
      await this.store.write(DOCTOR_CLINICS_KEY, dynamic);
    }
    if (!ids.size) {
      throw new BadRequestException('Add at least one clinic before submitting a provider profile.');
    }
    return [...ids];
  }

  private async myDoctor(user: AuthenticatedUser): Promise<DoctorRecord> {
    const doctor = (await this.directory()).find((item) => this.doctorBelongsToUser(item, user));
    if (!doctor) throw new NotFoundException('Submit a provider profile first.');
    return doctor;
  }

  private assertOwnedClinic(doctor: DoctorRecord, clinicId: string): void {
    if (!doctor.clinicIds.includes(clinicId)) {
      throw new BadRequestException('Choose a clinic listed on this provider profile.');
    }
  }

  private validateRuleTimes(startTime: string, endTime: string): void {
    if (toMinutes(endTime) <= toMinutes(startTime)) {
      throw new BadRequestException('Schedule end time must be after the start time.');
    }
  }

  private async findDoctor(id: string): Promise<DoctorRecord> {
    const doctor = (await this.directory()).find((item) => item.id === id);
    if (!doctor) throw new NotFoundException('Doctor profile not found.');
    return doctor;
  }

  private clinic(id: string): Clinic | undefined {
    return this.clinicCache.get(id);
  }

  private doctorBelongsToUser(doctor: DoctorRecord, user: AuthenticatedUser): boolean {
    if (doctor.userId && doctor.userId === user.id) return true;
    return !!user.email && !!doctor.publicEmail && doctor.publicEmail.toLowerCase() === user.email.toLowerCase();
  }

  private publicDoctor(doctor: DoctorRecord) {
    const clinics = doctor.clinicIds.map((id) => this.clinic(id)).filter(Boolean) as Clinic[];
    return {
      id: doctor.id,
      name: doctor.fullName,
      specialties: doctor.specialties,
      primarySpecialtyId: doctor.primarySpecialtyId,
      experienceYears: doctor.experienceYears,
      qualifications: doctor.qualifications,
      bio: doctor.bio,
      consultationFee: doctor.consultationFee,
      currency: doctor.currency,
      verificationStatus: doctor.verificationStatus,
      verificationLabel: this.verificationLabel(doctor),
      verificationExplanation: doctor.verificationExplanation,
      verificationScope: doctor.verificationScope || null,
      verificationMethod: doctor.verificationMethod || null,
      verificationSource: doctor.verificationSource || null,
      verificationCheckedAt: doctor.verificationCheckedAt || null,
      verificationNextReviewAt: doctor.verificationNextReviewAt || null,
      systemOfMedicine: doctor.systemOfMedicine || null,
      isDemo: doctor.isDemo,
      sourceType: doctor.sourceType || (doctor.isDemo ? 'demo' : 'medicare_provider'),
      sourceRecordId: doctor.sourceRecordId || doctor.id,
      profileUpdatedAt: doctor.profileUpdatedAt || doctor.updatedAt,
      publicEmail: doctor.publicEmail,
      publicPhone: doctor.publicPhone,
      languages: doctor.languages,
      consultationTypes: doctor.consultationTypes,
      clinics: clinics.map((clinic) => ({
        id: clinic.id,
        name: clinic.name,
        address: clinic.address,
        city: clinic.city,
        state: clinic.state,
        postalCode: clinic.postalCode,
        latitude: clinic.latitude,
        longitude: clinic.longitude,
        publicPhone: clinic.publicPhone,
        website: clinic.website || null,
        timezone: clinic.timezone || doctor.timezone || 'Asia/Kolkata',
        sourceType: clinic.sourceType || (clinic.isDemo ? 'demo' : 'medicare_provider'),
        updatedAt: clinic.updatedAt || doctor.updatedAt,
        isDemo: clinic.isDemo,
      })),
      profileStatus: doctor.profileStatus,
    };
  }

  private verificationLabel(doctor: DoctorRecord): string {
    if (doctor.verificationStatus !== 'verified') {
      return doctor.verificationStatus === 'pending'
        ? 'Verification pending'
        : doctor.verificationStatus === 'rejected'
          ? 'Verification rejected'
          : 'Not verified';
    }
    if (doctor.verificationMethod === 'nmr_manual') return 'Checked against NMC NMR by reviewer';
    if (doctor.verificationMethod === 'hpr') return 'Checked via ABDM HPR';
    return 'Verified by reviewer';
  }

  private adminDoctor(doctor: DoctorRecord) {
    return {
      ...this.publicDoctor(doctor),
      registrationNumberMasked: doctor.registrationNumberMasked,
      registrationBody: doctor.registrationBody || null,
      nmrId: doctor.nmrId || null,
      hprId: doctor.hprId || null,
      hasRegistrationEvidence: !!doctor.registrationNumberHash,
      consentToVerify: doctor.consentToVerify ?? false,
      consentAt: doctor.consentAt || null,
      verificationHistory: doctor.verificationHistory,
      createdAt: doctor.createdAt,
      updatedAt: doctor.updatedAt,
    };
  }

  private appointmentView(appointment: Appointment) {
    return { ...appointment };
  }

  private async findAppointment(id: string): Promise<Appointment> {
    const items = await this.store.read<Appointment[]>(APPOINTMENTS_KEY, []);
    const appointment = items.find((item) => item.id === id || item.publicId === id);
    if (!appointment) throw new NotFoundException('Appointment not found.');
    return appointment;
  }

  private async persistAppointment(appointment: Appointment): Promise<void> {
    await this.store.update<Appointment[]>(APPOINTMENTS_KEY, [], (current) => {
      const index = current.findIndex((item) => item.id === appointment.id);
      if (index === -1) return [...current, appointment];
      const next = [...current];
      next[index] = appointment;
      return next;
    });
  }

  private validateProfile(dto: DoctorProfileDto): void {
    if (!SPECIALTIES.some((item) => item.id === dto.primarySpecialtyId)) {
      throw new BadRequestException('Choose an approved primary specialty.');
    }
    if (dto.specialties.some((name) => !SPECIALTIES.some((item) => item.name === name || item.id === name))) {
      throw new BadRequestException('One or more specialties are not in the approved catalog.');
    }
    if (!(dto.clinicIds?.length || dto.clinics?.length)) {
      throw new BadRequestException('Add at least one clinic before submitting a provider profile.');
    }
    for (const clinic of dto.clinics || []) {
      if (clinic.latitude < -90 || clinic.latitude > 90 || clinic.longitude < -180 || clinic.longitude > 180) {
        throw new BadRequestException('Clinic coordinates are outside the valid range.');
      }
    }
  }

  private maskRegistration(value: string): string {
    const trimmed = value.trim();
    if (trimmed.length <= 4) return '••••';
    return `••••${trimmed.slice(-4)}`;
  }

  private fallbackSpecialty(concern: string) {
    const text = concern.toLowerCase();
    const urgent = [
      'chest pain',
      'difficulty breathing',
      'shortness of breath',
      'severe bleeding',
      'fainting',
      'face drooping',
      'slurred speech',
      'suicidal',
      'overdose',
      'seizure',
    ].some((term) => text.includes(term));
    if (urgent) {
      return {
        suggestions: [],
        emergency: true,
        emergencyGuidance:
          'This may need urgent care. Call 112 or your local emergency number now. Do not wait for an AI suggestion.',
        disclaimer: 'This is general information, not a diagnosis. In an emergency, contact local emergency services.',
        provider: 'fallback',
        model: null,
      };
    }
    const rules: Array<{ id: string; terms: string[] }> = [
      { id: 'dermatology', terms: ['skin', 'rash', 'acne', 'hair', 'nail', 'itch'] },
      { id: 'pediatrics', terms: ['child', 'baby', 'infant', 'kid', 'toddler'] },
      { id: 'cardiology', terms: ['heart', 'palpitation', 'blood pressure', 'cholesterol'] },
      { id: 'orthopedics', terms: ['bone', 'joint', 'knee', 'back pain', 'fracture', 'shoulder'] },
      { id: 'obstetrics-gynecology', terms: ['pregnan', 'period', 'menstrual', 'gyne', 'women'] },
      { id: 'ent', terms: ['ear', 'nose', 'throat', 'sinus', 'hearing', 'tonsil'] },
      { id: 'psychiatry', terms: ['anxiety', 'depress', 'sleep', 'mental', 'stress', 'panic'] },
      { id: 'general-medicine', terms: ['fever', 'cough', 'cold', 'fatigue', 'general', 'checkup'] },
    ];
    const matches = rules.filter((rule) => rule.terms.some((term) => text.includes(term))).slice(0, 2);
    const selected = matches.length ? matches : [{ id: 'general-medicine', terms: [] }];
    return {
      suggestions: selected.map((rule) => {
        const specialty = SPECIALTIES.find((item) => item.id === rule.id)!;
        return {
          specialtyId: specialty.id,
          name: specialty.name,
          reason: `A ${specialty.name.toLowerCase()} clinician commonly handles concerns like this. This is not a diagnosis.`,
        };
      }),
      emergency: false,
      emergencyGuidance: null,
      disclaimer:
        'This is general information, not a diagnosis. A clinician must assess your concern. For emergencies, call 112.',
      provider: 'fallback',
      model: null,
    };
  }

  private async notifyAppointment(
    appointment: Appointment,
    doctor: DoctorRecord,
    event: 'created' | 'confirmed' | 'declined',
  ): Promise<{ status: string }> {
    const when = new Intl.DateTimeFormat('en-IN', {
      dateStyle: 'medium',
      timeStyle: 'short',
      timeZone: 'Asia/Kolkata',
    }).format(new Date(appointment.startAt));
    const subject =
      event === 'created'
        ? `Appointment request received — ${doctor.fullName}`
        : event === 'confirmed'
          ? `Appointment confirmed — ${doctor.fullName}`
          : `Appointment update — ${doctor.fullName}`;
    const body = [
      `Hello ${appointment.patientName},`,
      '',
      event === 'created'
        ? 'Your appointment request has been received and is pending confirmation.'
        : event === 'confirmed'
          ? 'Your appointment request has been confirmed.'
          : 'The appointment request was declined.',
      `Doctor: ${doctor.fullName}`,
      `When: ${when} (Asia/Kolkata)`,
      `Clinic: ${appointment.clinicName}`,
      `Booking reference: ${appointment.publicId}`,
      '',
      'This is an appointment request workflow. Contact the clinic directly for any urgent change.',
      'Medicare AI does not provide emergency care. Call 112 for an emergency.',
    ].join('\n');

    let status = 'no_recipient';
    if (appointment.patientEmail) {
      const result = await this.email.send({
        to: appointment.patientEmail,
        subject,
        text: body,
      });
      status = result.status;
    }
    if (doctor.publicEmail) {
      const result = await this.email.send({
        to: doctor.publicEmail,
        subject: `[Doctor] ${subject}`,
        text: `A patient appointment event occurred.\n\nPatient: ${appointment.patientName}\nWhen: ${when}\nClinic: ${appointment.clinicName}\nReference: ${appointment.publicId}\nStatus: ${appointment.status}`,
      });
      if (status === 'no_recipient') status = result.status;
    }
    await this.store.append(NOTIFICATIONS_KEY, {
      id: randomUUID(),
      appointmentId: appointment.id,
      event,
      status,
      createdAt: new Date().toISOString(),
    });
    return { status };
  }
}

function intervalsOverlap(aStart: string, aEnd: string, bStart: string, bEnd: string): boolean {
  const aStartMs = Date.parse(aStart);
  const aEndMs = Date.parse(aEnd);
  const bStartMs = Date.parse(bStart);
  const bEndMs = Date.parse(bEnd);
  if ([aStartMs, aEndMs, bStartMs, bEndMs].some(Number.isNaN)) return aStart === bStart;
  return aStartMs < bEndMs && bStartMs < aEndMs;
}

function toMinutes(value: string): number {
  const [hours, minutes] = value.split(':').map(Number);
  return hours * 60 + minutes;
}

function timeSlots(startTime: string, endTime: string, slotMinutes: number): string[] {
  const slots: string[] = [];
  for (let cursor = toMinutes(startTime); cursor + slotMinutes <= toMinutes(endTime); cursor += slotMinutes) {
    slots.push(`${String(Math.floor(cursor / 60)).padStart(2, '0')}:${String(cursor % 60).padStart(2, '0')}`);
  }
  return slots;
}

function localDateKey(date: Date, timeZone: string): string {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(date);
  const get = (type: string) => parts.find((part) => part.type === type)?.value || '';
  return `${get('year')}-${get('month')}-${get('day')}`;
}

function zonedTimeToUtc(dateKey: string, time: string, timeZone: string): string {
  const [year, month, day] = dateKey.split('-').map(Number);
  const [hours, minutes] = time.split(':').map(Number);
  const guess = Date.UTC(year, month - 1, day, hours, minutes);
  const firstOffset = timezoneOffsetMinutes(new Date(guess), timeZone);
  const adjusted = new Date(guess - firstOffset * 60_000);
  const secondOffset = timezoneOffsetMinutes(adjusted, timeZone);
  return new Date(guess - secondOffset * 60_000).toISOString();
}

function timezoneOffsetMinutes(date: Date, timeZone: string): number {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone,
    hourCycle: 'h23',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  }).formatToParts(date);
  const get = (type: string) => Number(parts.find((part) => part.type === type)?.value || 0);
  const asUtc = Date.UTC(get('year'), get('month') - 1, get('day'), get('hour'), get('minute'), get('second'));
  return (asUtc - date.getTime()) / 60_000;
}
