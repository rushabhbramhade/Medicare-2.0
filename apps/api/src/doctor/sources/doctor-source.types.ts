export type DoctorSourceId = 'medicare_provider' | 'hpr' | 'uhi' | 'nmr_manual';

export interface DoctorSourceStatus {
  id: DoctorSourceId;
  name: string;
  status: 'ok' | 'no_match' | 'not_configured' | 'unavailable' | 'manual';
  itemCount: number;
  retrievedAt: string | null;
  configured: boolean;
  region: 'IN';
  note: string;
}

export interface RegistryLookupResult {
  status: 'not_configured' | 'unavailable' | 'no_match';
  items: never[];
  message: string;
}
