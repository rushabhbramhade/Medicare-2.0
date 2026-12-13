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

export interface Clinic {
  id: string;
  name: string;
  address: string;
  city: string;
  state: string;
  postalCode: string;
  latitude: number;
  longitude: number;
  publicPhone: string;
  isDemo: boolean;
  ownerUserId?: string | null;
  website?: string | null;
  timezone?: string;
  sourceType?: 'medicare_provider' | 'demo';
  isActive?: boolean;
  updatedAt?: string;
}

export interface AvailabilityRule {
  id: string;
  doctorId: string;
  clinicId: string;
  weekday: number;
  startTime: string;
  endTime: string;
  slotMinutes: number;
  consultationTypes: Array<'in_person' | 'video'>;
  timezone: string;
  effectiveFrom: string | null;
  effectiveTo: string | null;
  active: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface AvailabilityException {
  id: string;
  doctorId: string;
  clinicId: string;
  date: string;
  type: 'closed' | 'custom';
  startTime: string | null;
  endTime: string | null;
  reason: string | null;
  createdAt: string;
}

export interface VerificationHistoryEntry {
  status: string;
  at: string;
  note: string;
  reviewerId: string | null;
}

export interface DoctorRecord {
  id: string;
  userId?: string | null;
  fullName: string;
  specialties: string[];
  primarySpecialtyId: string;
  experienceYears: number;
  qualifications: DoctorQualification[];
  bio: string;
  consultationFee: number;
  currency: 'INR';
  verificationStatus: 'demo' | 'pending' | 'verified' | 'unverified' | 'rejected';
  verificationExplanation: string;
  profileStatus: 'published' | 'pending_verification' | 'suspended' | 'archived';
  isDemo: boolean;
  publicEmail: string;
  publicPhone: string;
  languages: string[];
  clinicIds: string[];
  consultationTypes: Array<'in_person' | 'video'>;
  registrationNumberMasked: string | null;
  registrationNumberHash?: string | null;
  registrationBody?: string | null;
  nmrId?: string | null;
  hprId?: string | null;
  systemOfMedicine?: string | null;
  verificationScope?: string | null;
  verificationMethod?: 'nmr_manual' | 'hpr' | 'other' | null;
  verificationSource?: string | null;
  verificationCheckedAt?: string | null;
  verificationNextReviewAt?: string | null;
  profileUpdatedAt?: string;
  sourceType?: 'medicare_provider' | 'demo';
  sourceRecordId?: string;
  consentToVerify?: boolean;
  consentAt?: string | null;
  timezone?: string;
  verificationHistory: VerificationHistoryEntry[];
  createdAt: string;
  updatedAt: string;
}

export const SPECIALTIES: Specialty[] = [
  { id: 'general-medicine', name: 'General Medicine', slug: 'general-medicine', description: 'General adult health concerns, common illnesses, and first-point assessment.', isActive: true },
  { id: 'dermatology', name: 'Dermatology', slug: 'dermatology', description: 'Skin, hair, nail, and some allergic conditions.', isActive: true },
  { id: 'pediatrics', name: 'Pediatrics', slug: 'pediatrics', description: 'Health concerns for infants, children, and adolescents.', isActive: true },
  { id: 'cardiology', name: 'Cardiology', slug: 'cardiology', description: 'Heart and blood-vessel concerns. Chest pain is an emergency.', isActive: true },
  { id: 'orthopedics', name: 'Orthopedics', slug: 'orthopedics', description: 'Bones, joints, muscles, and movement concerns.', isActive: true },
  { id: 'obstetrics-gynecology', name: 'Obstetrics & Gynecology', slug: 'obstetrics-gynecology', description: 'Women’s health, pregnancy, and reproductive concerns.', isActive: true },
  { id: 'ent', name: 'ENT', slug: 'ent', description: 'Ear, nose, throat, and related concerns.', isActive: true },
  { id: 'psychiatry', name: 'Psychiatry', slug: 'psychiatry', description: 'Mental health concerns and emotional wellbeing.', isActive: true },
];

export const CLINICS: Clinic[] = [];

export const DOCTORS: DoctorRecord[] = [];

