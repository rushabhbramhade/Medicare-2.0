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
}

export interface HospitalResult {
  id: string;
  name: string;
  address: string;
  lat: number;
  lng: number;
  rating?: number;
  openNow?: boolean;
  phone?: string;
  website?: string;
  types: string[];
  distanceMeters?: number;
  source: 'google' | 'openstreetmap';
}

export interface SearchResponse {
  results: HospitalResult[];
  center: { lat: number; lng: number; label?: string };
  source: 'google' | 'openstreetmap';
  count: number;
  degraded: boolean;
  notice: string;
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

export interface ChatTurn {
  role: 'user' | 'assistant';
  content: string;
}

export interface ChatResponse {
  reply: string;
  model: string;
  provider: string;
  language: Language;
  request_id: string;
  latency_ms: number;
  safety_notice: string;
}
