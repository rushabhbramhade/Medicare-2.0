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
  createdAt: string;
  updatedAt: string;
}

export const AMBULANCES: AmbulanceService[] = [
  {
    id: 'ambulance-108-national',
    name: 'Government emergency ambulance (108)',
    phone: '108',
    displayPhone: '108',
    address: null,
    city: 'India',
    serviceAreas: ['India'],
    latitude: null,
    longitude: null,
    verificationStatus: 'VERIFIED',
    lastVerifiedAt: '2026-12-13T00:00:00.000Z',
    verifiedByUserId: null,
    isActive: true,
    isDemo: false,
    sourceUrl: 'https://112.gov.in/',
    notes:
      '108 is a public emergency ambulance number in many Indian states. Availability and response times vary. This is a dialer action, not a dispatch guarantee.',
    createdAt: '2026-12-13T00:00:00.000Z',
    updatedAt: '2026-12-13T00:00:00.000Z',
  },
];
