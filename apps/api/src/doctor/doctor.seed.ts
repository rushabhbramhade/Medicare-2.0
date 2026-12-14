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


const DEMO_NOW = '2026-01-01T00:00:00.000Z';

export const DEMO_CLINICS: Clinic[] = [
  {
    id: 'demo-clinic-mumbai-andheri',
    name: 'Demo Health Clinic — Andheri (test fixture)',
    address: 'Demo House, Andheri West',
    city: 'Mumbai',
    state: 'Maharashtra',
    postalCode: '400058',
    latitude: 19.1197,
    longitude: 72.8464,
    publicPhone: '+91 90000 00001',
    isDemo: true,
    ownerUserId: null,
    website: null,
    timezone: 'Asia/Kolkata',
    sourceType: 'demo',
    isActive: true,
    updatedAt: DEMO_NOW,
  },
  {
    id: 'demo-clinic-mumbai-bandra',
    name: 'Demo Skin Clinic — Bandra (test fixture)',
    address: 'Demo Plaza, Bandra West',
    city: 'Mumbai',
    state: 'Maharashtra',
    postalCode: '400050',
    latitude: 19.0607,
    longitude: 72.8362,
    publicPhone: '+91 90000 00002',
    isDemo: true,
    ownerUserId: null,
    website: null,
    timezone: 'Asia/Kolkata',
    sourceType: 'demo',
    isActive: true,
    updatedAt: DEMO_NOW,
  },
  {
    id: 'demo-clinic-bengaluru-indiranagar',
    name: 'Demo Child Care — Indiranagar (test fixture)',
    address: 'Demo Arcade, Indiranagar',
    city: 'Bengaluru',
    state: 'Karnataka',
    postalCode: '560038',
    latitude: 12.9719,
    longitude: 77.6412,
    publicPhone: '+91 90000 00003',
    isDemo: true,
    ownerUserId: null,
    website: null,
    timezone: 'Asia/Kolkata',
    sourceType: 'demo',
    isActive: true,
    updatedAt: DEMO_NOW,
  },
  {
    id: 'demo-clinic-delhi-cp',
    name: 'Demo Heart Clinic — Connaught Place (test fixture)',
    address: 'Demo Circle, Connaught Place',
    city: 'New Delhi',
    state: 'Delhi',
    postalCode: '110001',
    latitude: 28.6315,
    longitude: 77.2167,
    publicPhone: '+91 90000 00004',
    isDemo: true,
    ownerUserId: null,
    website: null,
    timezone: 'Asia/Kolkata',
    sourceType: 'demo',
    isActive: true,
    updatedAt: DEMO_NOW,
  },
];

function demoDoctor(
  id: string,
  fullName: string,
  primarySpecialtyId: string,
  specialties: string[],
  experienceYears: number,
  qualifications: DoctorQualification[],
  bio: string,
  consultationFee: number,
  languages: string[],
  clinicIds: string[],
  publicPhone: string,
  publicEmail: string,
): DoctorRecord {
  return {
    id,
    userId: null,
    fullName,
    specialties,
    primarySpecialtyId,
    experienceYears,
    qualifications,
    bio,
    consultationFee,
    currency: 'INR',
    verificationStatus: 'demo',
    verificationExplanation: 'Clearly labeled demo fixture. This is not a real doctor and no credential check was performed.',
    profileStatus: 'published',
    isDemo: true,
    publicEmail,
    publicPhone,
    languages,
    clinicIds,
    consultationTypes: ['in_person', 'video'],
    registrationNumberMasked: null,
    registrationNumberHash: null,
    registrationBody: null,
    nmrId: null,
    hprId: null,
    systemOfMedicine: 'Allopathy',
    verificationScope: null,
    verificationMethod: null,
    verificationSource: null,
    verificationCheckedAt: null,
    verificationNextReviewAt: null,
    profileUpdatedAt: DEMO_NOW,
    sourceType: 'demo',
    sourceRecordId: id,
    consentToVerify: false,
    consentAt: null,
    timezone: 'Asia/Kolkata',
    verificationHistory: [
      { status: 'demo', at: DEMO_NOW, note: 'Demo fixture created for interface testing.', reviewerId: null },
    ],
    createdAt: DEMO_NOW,
    updatedAt: DEMO_NOW,
  };
}

export const DEMO_DOCTORS: DoctorRecord[] = [
  demoDoctor(
    'demo-doctor-general-medicine',
    'Dr. Aarav Mehta (Demo)',
    'general-medicine',
    ['General Medicine'],
    12,
    [{ qualification: 'MBBS (demo)', institution: 'Demo Medical College', year: 2010 }],
    'Demo profile for testing general medicine search, booking, and appointment workflows. Not a real clinician.',
    500,
    ['English', 'Hindi', 'Marathi'],
    ['demo-clinic-mumbai-andheri'],
    '+91 90000 00011',
    'demo.general@example.test',
  ),
  demoDoctor(
    'demo-doctor-dermatology',
    'Dr. Ishita Rao (Demo)',
    'dermatology',
    ['Dermatology'],
    8,
    [{ qualification: 'MBBS, MD Dermatology (demo)', institution: 'Demo Skin Institute', year: 2016 }],
    'Demo profile for testing dermatology search and video consultation requests. Not a real clinician.',
    650,
    ['English', 'Hindi'],
    ['demo-clinic-mumbai-bandra'],
    '+91 90000 00012',
    'demo.derma@example.test',
  ),
  demoDoctor(
    'demo-doctor-pediatrics',
    'Dr. Kabir Nair (Demo)',
    'pediatrics',
    ['Pediatrics'],
    10,
    [{ qualification: 'MBBS, MD Pediatrics (demo)', institution: 'Demo Child Health Institute', year: 2014 }],
    'Demo profile for testing pediatric search and clinic booking. Not a real clinician.',
    600,
    ['English', 'Kannada', 'Hindi'],
    ['demo-clinic-bengaluru-indiranagar'],
    '+91 90000 00013',
    'demo.peds@example.test',
  ),
  demoDoctor(
    'demo-doctor-cardiology',
    'Dr. Meera Kapoor (Demo)',
    'cardiology',
    ['Cardiology'],
    15,
    [{ qualification: 'MBBS, DM Cardiology (demo)', institution: 'Demo Heart Institute', year: 2009 }],
    'Demo profile for testing cardiology search and in-person requests. Not a real clinician. Chest pain is an emergency; call 112.',
    900,
    ['English', 'Hindi', 'Punjabi'],
    ['demo-clinic-delhi-cp'],
    '+91 90000 00014',
    'demo.cardio@example.test',
  ),
];

export const DEMO_SCHEDULE_RULES: AvailabilityRule[] = DEMO_CLINICS.flatMap((clinic, clinicIndex) =>
  [1, 2, 3, 4, 5].map((weekday) => ({
    id: `demo-rule-${clinic.id}-${weekday}`,
    doctorId: DEMO_DOCTORS[clinicIndex]?.id || DEMO_DOCTORS[0].id,
    clinicId: clinic.id,
    weekday,
    startTime: '09:00',
    endTime: '13:00',
    slotMinutes: 30,
    consultationTypes: ['in_person', 'video'] as Array<'in_person' | 'video'>,
    timezone: 'Asia/Kolkata',
    effectiveFrom: null,
    effectiveTo: null,
    active: true,
    createdAt: DEMO_NOW,
    updatedAt: DEMO_NOW,
  })),
);
