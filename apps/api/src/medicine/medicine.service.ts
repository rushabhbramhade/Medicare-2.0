import { randomUUID } from 'crypto';
import {
  BadRequestException,
  Injectable,
  Logger,
  NotFoundException,
  PayloadTooLargeException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { AuditService } from '../common/audit.service';
import { GoogleMapsService } from '../common/google-maps.service';
import { OpenStreetMapService } from '../common/openstreetmap.service';
import { JsonStoreService } from '../common/json-store.service';
import { SupabaseService } from '../common/supabase.service';
import { AuthenticatedUser } from '../common/types';
import {
  CompareMedicinesDto,
  ConfirmPrescriptionDto,
  CreateReminderDto,
  CreateUserMedicineDto,
  MedicineSearchDto,
  ReminderStatusDto,
  UpdateReminderDto,
  UpdateUserMedicineDto,
} from './medicine.dto';
import { MedicineSourceRegistry } from './sources/source-registry.service';
import type { NormalizedMedicine } from './sources/medicine-source.types';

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
  sourceClassification: 'catalogue_linked' | 'prescription_confirmed' | 'user_entered';
  sourcePrescriptionId: string | null;
  confirmedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface PrescriptionExtraction {
  text: string;
  medicines: Array<{
    name: string;
    strength: string;
    form: string;
    frequency: string;
    duration: string;
    confidence: 'high' | 'medium' | 'low';
    rawText: string;
  }>;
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

const ALLOWED_MIME = new Set([
  'application/pdf',
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/heic',
  'text/plain',
]);
const MAX_BYTES = 25 * 1024 * 1024;
@Injectable()
export class MedicineService {
  private readonly logger = new Logger(MedicineService.name);

  constructor(
    private readonly store: JsonStoreService,
    private readonly supabase: SupabaseService,
    private readonly config: ConfigService,
    private readonly audit: AuditService,
    private readonly google: GoogleMapsService,
    private readonly osm: OpenStreetMapService,
    private readonly sources: MedicineSourceRegistry,
  ) {}

  search(dto: MedicineSearchDto) {
    return this.sources.search({
      q: dto.q || dto.ingredient || '',
      limit: dto.limit || 20,
      strength: dto.strength,
      form: dto.form,
      region: dto.region === 'US' ? 'US' : 'IN',
    });
  }

  async get(id: string) {
    const [sourceId, ...rest] = id.split(':');
    const recordId = rest.join(':');
    if (!recordId) throw new NotFoundException('Medicine record not found.');
    const medicine = await this.sources.get(sourceId, recordId);
    return {
      medicine,
      disclaimer:
        medicine.region === 'US'
          ? 'This is US reference or label information. It does not establish Indian approval, Indian market availability or Indian prescribing guidance.'
          : 'Reference information only. Confirm with a licensed clinician or pharmacist.',
    };
  }

  async compare(dto: CompareMedicinesDto) {
    const unique = [...new Set(dto.ids)];
    if (unique.length < 2) throw new BadRequestException('Choose at least two different medicines.');
    return this.sources.compare(unique);
  }

  sourceHealth() {
    return this.sources.sourceHealth();
  }

  priceReference() {
    return this.sources.priceReference();
  }

  async pharmacies(latitude?: number, longitude?: number, city?: string) {
    const cleanCity = city?.trim() || '';
    let lat = latitude;
    let lng = longitude;
    let locationLabel = '';
    if ((lat == null || lng == null) && cleanCity) {
      const geocoded = await this.osm.geocode(cleanCity);
      if (!geocoded) {
        return {
          available: false,
          source: 'openstreetmap',
          items: [],
          pharmacies: [],
          message: `We could not find "${cleanCity}". Try a city, area or PIN code.`,
          mapsUrl: `https://www.google.com/maps/search/pharmacy+in+${encodeURIComponent(cleanCity)}`,
        };
      }
      lat = geocoded.latitude;
      lng = geocoded.longitude;
      locationLabel = geocoded.label;
    }
    if (lat == null || lng == null) {
      return {
        available: false,
        source: 'openstreetmap',
        items: [],
        pharmacies: [],
        message: 'Enter a city or area to search for pharmacies. You can also open Google Maps directly.',
        mapsUrl: 'https://www.google.com/maps/search/pharmacy',
      };
    }

    const mapsUrl = cleanCity
      ? `https://www.google.com/maps/search/pharmacy+in+${encodeURIComponent(cleanCity)}`
      : `https://www.google.com/maps/search/pharmacy/@${lat},${lng},14z`;
    const disclaimer =
      'Pharmacy results are location data only. A map listing does not confirm stock, price, current opening status or availability. Call the pharmacy before travelling.';

    const googleResult = await this.google.nearbyPharmacies(lat, lng, 4000);
    const googlePharmacies = (googleResult.pharmacies ?? []).filter(
      (pharmacy) =>
        !/pet clinic|veterinary|animal hospital/i.test(pharmacy.name) &&
        !pharmacy.types?.includes('veterinary_care'),
    );
    if (googleResult.available && googlePharmacies.length > 0) {
      return {
        ...googleResult,
        pharmacies: googlePharmacies,
        items: googlePharmacies,
        locationLabel: locationLabel || undefined,
        mapsUrl,
        disclaimer,
      };
    }

    const osmResult = cleanCity
      ? await this.osm.searchPharmacies(cleanCity, { latitude: lat, longitude: lng })
      : await this.osm.nearbyPharmacies(lat, lng, 4000);
    return {
      ...osmResult,
      items: osmResult.pharmacies,
      locationLabel: locationLabel || undefined,
      mapsUrl,
      disclaimer,
    };
  }

  async listMyMedicines(user: AuthenticatedUser) {
    const items = await this.store.read<UserMedicine[]>(this.userMedicinesKey(user.id), []);
    return { items: items.sort((a, b) => b.createdAt.localeCompare(a.createdAt)) };
  }

  async addMyMedicine(user: AuthenticatedUser, dto: CreateUserMedicineDto) {
    let catalogue: NormalizedMedicine | null = null;
    if (dto.medicineId) {
      const [sourceId, ...rest] = dto.medicineId.split(':');
      const recordId = rest.join(':');
      if (!recordId) throw new NotFoundException('Catalogue medicine not found.');
      catalogue = await this.sources.get(sourceId, recordId);
    }
    const now = new Date().toISOString();
    const record: UserMedicine = {
      id: randomUUID(),
      userId: user.id,
      medicineId: dto.medicineId || null,
      name: dto.name.trim(),
      genericName: dto.genericName?.trim() || catalogue?.genericName || '',
      strength: dto.strength?.trim() || catalogue?.ingredients.map((item) => item.strength).filter(Boolean).join(', ') || '',
      form: dto.form?.trim() || catalogue?.dosageForm || '',
      instructions: dto.instructions?.trim() || '',
      notes: dto.notes?.trim() || '',
      startDate: dto.startDate || null,
      endDate: dto.endDate || null,
      status: 'active',
      sourceClassification: dto.medicineId ? 'catalogue_linked' : 'user_entered',
      sourcePrescriptionId: null,
      confirmedAt: now,
      createdAt: now,
      updatedAt: now,
    };
    this.validateDates(record.startDate, record.endDate);
    await this.store.update<UserMedicine[]>(this.userMedicinesKey(user.id), [], (current) => [...current, record]);
    await this.audit.record(user.id, 'MEDICATION_CREATED', 'user_medication', record.id, {
      catalogueLinked: !!record.medicineId,
    });
    return record;
  }

  async updateMyMedicine(user: AuthenticatedUser, id: string, dto: UpdateUserMedicineDto) {
    let updated: UserMedicine | null = null;
    await this.store.update<UserMedicine[]>(this.userMedicinesKey(user.id), [], (current) => {
      const index = current.findIndex((item) => item.id === id);
      if (index === -1) throw new NotFoundException('Medicine record not found.');
      const next = [...current];
      next[index] = {
        ...next[index],
        ...dto,
        name: dto.name?.trim() || next[index].name,
        genericName: dto.genericName?.trim() ?? next[index].genericName,
        strength: dto.strength?.trim() ?? next[index].strength,
        form: dto.form?.trim() ?? next[index].form,
        instructions: dto.instructions?.trim() ?? next[index].instructions,
        notes: dto.notes?.trim() ?? next[index].notes,
        startDate: dto.startDate !== undefined ? dto.startDate : next[index].startDate,
        endDate: dto.endDate !== undefined ? dto.endDate : next[index].endDate,
        updatedAt: new Date().toISOString(),
      };
      this.validateDates(next[index].startDate, next[index].endDate);
      updated = next[index];
      return next;
    });
    if (!updated) throw new NotFoundException('Medicine record not found.');
    await this.audit.record(user.id, 'MEDICATION_UPDATED', 'user_medication', id, {});
    return updated;
  }

  async deleteMyMedicine(user: AuthenticatedUser, id: string) {
    let removed = false;
    await this.store.update<UserMedicine[]>(this.userMedicinesKey(user.id), [], (current) => {
      removed = current.some((item) => item.id === id);
      return current.filter((item) => item.id !== id);
    });
    if (!removed) throw new NotFoundException('Medicine record not found.');
    await this.store.update<MedicationReminder[]>(this.remindersKey(user.id), [], (current) =>
      current.filter((item) => item.userMedicineId !== id),
    );
    await this.audit.record(user.id, 'MEDICATION_DELETED', 'user_medication', id, {});
    return { deleted: true };
  }

  async listPrescriptions(user: AuthenticatedUser) {
    const items = await this.store.read<PrescriptionRecord[]>(this.prescriptionsKey(user.id), []);
    return {
      items: items
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
        .map(({ extraction: _extraction, ...record }) => record),
    };
  }

  async uploadPrescription(user: AuthenticatedUser, file: Express.Multer.File | undefined) {
    if (!file || !file.buffer?.length) throw new BadRequestException('No prescription file was provided.');
    if (file.size > MAX_BYTES) throw new PayloadTooLargeException('Prescription files must be 25 MB or smaller.');
    const mime = (file.mimetype || '').toLowerCase();
    if (!ALLOWED_MIME.has(mime)) {
      throw new BadRequestException('Upload a PDF, JPG, PNG, WEBP, HEIC or TXT prescription.');
    }
    this.assertFileSignature(file.buffer, mime);
    const id = randomUUID();
    const extension = this.extensionFor(mime);
    const storagePath = `prescriptions/${user.id}/${id}${extension}`;
    const { error } = await this.supabase.admin.storage
      .from(this.supabase.bucket)
      .upload(storagePath, file.buffer, { contentType: mime, upsert: false });
    if (error) {
      this.logger.error(`Prescription upload failed: ${error.message}`);
      throw new ServiceUnavailableException('The private prescription store is unavailable. Please try again.');
    }
    const now = new Date().toISOString();
    const record: PrescriptionRecord = {
      id,
      userId: user.id,
      fileName: file.originalname || `prescription${extension}`,
      mimeType: mime,
      size: file.size,
      storagePath,
      status: 'uploaded',
      extraction: null,
      error: null,
      createdAt: now,
      processedAt: null,
      confirmedAt: null,
    };
    await this.store.update<PrescriptionRecord[]>(this.prescriptionsKey(user.id), [], (current) => [...current, record]);
    await this.audit.record(user.id, 'PRESCRIPTION_UPLOADED', 'prescription', record.id, {
      fileType: mime,
      size: file.size,
    });
    return record;
  }

  async processPrescription(user: AuthenticatedUser, id: string) {
    const record = await this.findPrescription(user, id);
    if (record.status === 'confirmed') {
      throw new BadRequestException('This prescription has already been confirmed. Upload a new file to re-scan.');
    }
    const { data: blob, error } = await this.supabase.admin.storage
      .from(this.supabase.bucket)
      .download(record.storagePath);
    if (error || !blob) {
      record.status = 'failed';
      record.error = 'The stored prescription could not be read. Please upload it again.';
      await this.savePrescription(user, record);
      return record;
    }
    const buffer = Buffer.from(await blob.arrayBuffer());
    record.status = 'processing';
    record.error = null;
    await this.savePrescription(user, record);
    await this.audit.record(user.id, 'PRESCRIPTION_PROCESSING_STARTED', 'prescription', record.id, {});

    try {
      const extraction = await this.extractPrescription(buffer, record);
      record.extraction = extraction;
      record.status = 'extracted';
      record.processedAt = new Date().toISOString();
      await this.audit.record(user.id, 'PRESCRIPTION_PROCESSING_COMPLETED', 'prescription', record.id, {
        candidateCount: extraction.medicines.length,
        method: extraction.method,
      });
    } catch (error) {
      record.status = 'failed';
      record.processedAt = new Date().toISOString();
      record.error =
        error instanceof Error
          ? error.message
          : 'The prescription could not be read. You can enter the medicines manually.';
      await this.audit.record(user.id, 'PRESCRIPTION_PROCESSING_FAILED', 'prescription', record.id, {});
    }
    await this.savePrescription(user, record);
    return record;
  }

  async getPrescription(user: AuthenticatedUser, id: string) {
    const record = await this.findPrescription(user, id);
    return { ...record, extraction: record.extraction };
  }

  async confirmPrescription(user: AuthenticatedUser, id: string, dto: ConfirmPrescriptionDto) {
    const record = await this.findPrescription(user, id);
    if (record.status === 'confirmed') {
      throw new BadRequestException('This prescription has already been confirmed.');
    }
    const now = new Date().toISOString();
    const created: UserMedicine[] = dto.medicines.map((item) => {
      if (item.reviewed !== true) {
        throw new BadRequestException('Every candidate must be reviewed against the original prescription before confirmation.');
      }
      const medicine: UserMedicine = {
        id: randomUUID(),
        userId: user.id,
        medicineId: item.medicineId || null,
        name: item.name.trim(),
        genericName: item.genericName?.trim() || '',
        strength: item.strength?.trim() || '',
        form: item.form?.trim() || '',
        instructions: item.instructions?.trim() || '',
        notes: 'Confirmed from a prescription scan after user review.',
        startDate: item.startDate || null,
        endDate: item.endDate || null,
        status: 'active',
        sourceClassification: 'prescription_confirmed',
        sourcePrescriptionId: record.id,
        confirmedAt: now,
        createdAt: now,
        updatedAt: now,
      };
      this.validateDates(medicine.startDate, medicine.endDate);
      return medicine;
    });
    await this.store.update<UserMedicine[]>(this.userMedicinesKey(user.id), [], (current) => [...current, ...created]);
    record.status = 'confirmed';
    record.confirmedAt = now;
    record.error = null;
    await this.savePrescription(user, record);
    await this.audit.record(user.id, 'PRESCRIPTION_CONFIRMED', 'prescription', record.id, {
      medicineCount: created.length,
    });
    return { prescription: record, medicines: created };
  }

  async deletePrescription(user: AuthenticatedUser, id: string) {
    const record = await this.findPrescription(user, id);
    const { error } = await this.supabase.admin.storage
      .from(this.supabase.bucket)
      .remove([record.storagePath]);
    if (error) this.logger.warn(`Prescription object removal failed: ${error.message}`);
    await this.store.update<PrescriptionRecord[]>(this.prescriptionsKey(user.id), [], (current) =>
      current.filter((item) => item.id !== id),
    );
    await this.audit.record(user.id, 'PRESCRIPTION_DELETED', 'prescription', record.id, {});
    return { deleted: true };
  }

  async listReminders(user: AuthenticatedUser) {
    const items = await this.store.read<MedicationReminder[]>(this.remindersKey(user.id), []);
    return { items: items.sort((a, b) => a.createdAt.localeCompare(b.createdAt)) };
  }

  async createReminder(user: AuthenticatedUser, dto: CreateReminderDto) {
    const medicines = await this.store.read<UserMedicine[]>(this.userMedicinesKey(user.id), []);
    const medicine = medicines.find((item) => item.id === dto.userMedicineId);
    if (!medicine) throw new NotFoundException('Medicine record not found.');
    this.validateDates(dto.startDate, dto.endDate || null);
    const now = new Date().toISOString();
    const reminder: MedicationReminder = {
      id: randomUUID(),
      userId: user.id,
      userMedicineId: medicine.id,
      medicineName: medicine.name,
      times: [...new Set(dto.times)].sort(),
      frequency: dto.frequency,
      startDate: dto.startDate,
      endDate: dto.endDate || null,
      timezone: dto.timezone || 'Asia/Kolkata',
      enabled: dto.enabled ?? true,
      lastStatus: null,
      lastStatusAt: null,
      history: [],
      createdAt: now,
      updatedAt: now,
    };
    await this.store.update<MedicationReminder[]>(this.remindersKey(user.id), [], (current) => [...current, reminder]);
    await this.audit.record(user.id, 'REMINDER_CREATED', 'medication_reminder', reminder.id, {
      frequency: reminder.frequency,
      times: reminder.times.length,
    });
    return reminder;
  }

  async updateReminder(user: AuthenticatedUser, id: string, dto: UpdateReminderDto) {
    let updated: MedicationReminder | null = null;
    await this.store.update<MedicationReminder[]>(this.remindersKey(user.id), [], (current) => {
      const index = current.findIndex((item) => item.id === id);
      if (index === -1) throw new NotFoundException('Reminder not found.');
      const next = [...current];
      next[index] = {
        ...next[index],
        ...dto,
        times: dto.times ? [...new Set(dto.times)].sort() : next[index].times,
        endDate: dto.endDate !== undefined ? dto.endDate : next[index].endDate,
        timezone: dto.timezone || next[index].timezone,
        updatedAt: new Date().toISOString(),
      };
      this.validateDates(next[index].startDate, next[index].endDate);
      updated = next[index];
      return next;
    });
    if (!updated) throw new NotFoundException('Reminder not found.');
    await this.audit.record(user.id, 'REMINDER_UPDATED', 'medication_reminder', id, {});
    return updated;
  }

  async markReminder(user: AuthenticatedUser, id: string, dto: ReminderStatusDto) {
    let updated: MedicationReminder | null = null;
    const now = new Date().toISOString();
    await this.store.update<MedicationReminder[]>(this.remindersKey(user.id), [], (current) => {
      const index = current.findIndex((item) => item.id === id);
      if (index === -1) throw new NotFoundException('Reminder not found.');
      const next = [...current];
      next[index] = {
        ...next[index],
        lastStatus: dto.status,
        lastStatusAt: now,
        history: [
          ...next[index].history,
          { status: dto.status, at: now, ...(dto.scheduledTime ? { scheduledTime: dto.scheduledTime } : {}) },
        ].slice(-60),
        updatedAt: now,
      };
      updated = next[index];
      return next;
    });
    if (!updated) throw new NotFoundException('Reminder not found.');
    await this.audit.record(user.id, 'REMINDER_STATUS_RECORDED', 'medication_reminder', id, {
      status: dto.status,
    });
    return updated;
  }

  async deleteReminder(user: AuthenticatedUser, id: string) {
    let removed = false;
    await this.store.update<MedicationReminder[]>(this.remindersKey(user.id), [], (current) => {
      removed = current.some((item) => item.id === id);
      return current.filter((item) => item.id !== id);
    });
    if (!removed) throw new NotFoundException('Reminder not found.');
    await this.audit.record(user.id, 'REMINDER_DELETED', 'medication_reminder', id, {});
    return { deleted: true };
  }

  private async extractPrescription(
    buffer: Buffer,
    record: PrescriptionRecord,
  ): Promise<PrescriptionExtraction> {
    const baseUrl = (this.config.get<string>('AI_SERVICE_URL') || '').replace(/\/$/, '');
    const token = this.config.get<string>('INTERNAL_SERVICE_TOKEN') || '';
    if (!baseUrl || !token) {
      throw new Error('The prescription extraction service is not configured. Enter the medicines manually.');
    }
    const form = new FormData();
    form.append(
      'file',
      new Blob([new Uint8Array(buffer) as unknown as BlobPart], { type: record.mimeType }),
      record.fileName,
    );
    form.append('language', 'en');
    form.append('filename', record.fileName);
    form.append('mime_type', record.mimeType);

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 90_000);
    try {
      const response = await fetch(`${baseUrl}/medicine/prescription/extract`, {
        method: 'POST',
        headers: { 'x-internal-token': token },
        body: form,
        signal: controller.signal,
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) {
        throw new Error(
          typeof data?.detail === 'string'
            ? data.detail
            : 'The prescription could not be read. You can enter the medicines manually.',
        );
      }
      return {
        text: typeof data.text === 'string' ? data.text : '',
        medicines: Array.isArray(data.medicines) ? data.medicines : [],
        notes: Array.isArray(data.notes) ? data.notes : [],
        method: typeof data.method === 'string' ? data.method : 'unknown',
        provider: typeof data.provider === 'string' ? data.provider : undefined,
        model: typeof data.model === 'string' ? data.model : undefined,
      };
    } finally {
      clearTimeout(timer);
    }
  }

  private async findPrescription(user: AuthenticatedUser, id: string): Promise<PrescriptionRecord> {
    const items = await this.store.read<PrescriptionRecord[]>(this.prescriptionsKey(user.id), []);
    const record = items.find((item) => item.id === id);
    if (!record) throw new NotFoundException('Prescription not found.');
    return record;
  }

  private async savePrescription(user: AuthenticatedUser, record: PrescriptionRecord): Promise<void> {
    await this.store.update<PrescriptionRecord[]>(this.prescriptionsKey(user.id), [], (current) => {
      const index = current.findIndex((item) => item.id === record.id);
      if (index === -1) return [...current, record];
      const next = [...current];
      next[index] = record;
      return next;
    });
  }

  private validateDates(start: string | null | undefined, end: string | null | undefined): void {
    if (start && end && new Date(end).getTime() < new Date(start).getTime()) {
      throw new BadRequestException('The end date cannot be before the start date.');
    }
  }

  private assertFileSignature(buffer: Buffer, mime: string): void {
    const isPdf = buffer.subarray(0, 5).toString('ascii') === '%PDF-';
    const isJpeg = buffer.length >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff;
    const isPng =
      buffer.length >= 8 &&
      buffer.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
    const isWebp =
      buffer.length >= 12 &&
      buffer.subarray(0, 4).toString('ascii') === 'RIFF' &&
      buffer.subarray(8, 12).toString('ascii') === 'WEBP';
    const isHeic = buffer.length >= 12 && buffer.subarray(4, 8).toString('ascii') === 'ftyp';
    const isText = !buffer.subarray(0, 4096).includes(0);
    const valid =
      (mime === 'application/pdf' && isPdf) ||
      (mime === 'image/jpeg' && isJpeg) ||
      (mime === 'image/png' && isPng) ||
      (mime === 'image/webp' && isWebp) ||
      (mime === 'image/heic' && isHeic) ||
      (mime === 'text/plain' && isText);
    if (!valid) {
      throw new BadRequestException('The file contents do not match the declared file type.');
    }
  }

  private extensionFor(mime: string): string {
    if (mime === 'application/pdf') return '.pdf';
    if (mime === 'image/jpeg') return '.jpg';
    if (mime === 'image/png') return '.png';
    if (mime === 'image/webp') return '.webp';
    if (mime === 'image/heic') return '.heic';
    return '.txt';
  }

  private userMedicinesKey(userId: string): string {
    return `medicine-user-${userId}`;
  }

  private prescriptionsKey(userId: string): string {
    return `medicine-prescriptions-${userId}`;
  }

  private remindersKey(userId: string): string {
    return `medicine-reminders-${userId}`;
  }
}
