export type MedicineSourceId = 'rxnorm' | 'openfda' | 'dailymed' | 'nppa' | 'web';
export type SourceRegion = 'US' | 'IN';
export type SourceStatus =
  | 'ok'
  | 'no_match'
  | 'rate_limited'
  | 'unavailable'
  | 'not_configured'
  | 'link_only'
  | 'not_queried';

export interface MedicineIngredient {
  name: string;
  strength: string;
}

export interface MedicineSourceInfo {
  name: string;
  url: string;
  region: SourceRegion;
  lastUpdated: string | null;
  type: 'official' | 'web_product';
}

export interface LabelSection {
  title: string;
  text: string;
}

export interface MedicineProductInfo {
  retailer: string;
  pack: string;
  price: string;
  mrp: string;
  imageUrl: string;
}

export interface NormalizedMedicine {
  id: string;
  sourceId: MedicineSourceId;
  sourceRecordId: string;
  displayName: string;
  brandName: string | null;
  genericName: string;
  ingredients: MedicineIngredient[];
  dosageForm: string;
  route: string;
  manufacturer: string | null;
  source: MedicineSourceInfo;
  dataStatus: 'source-backed';
  overview: string;
  uses: string[];
  sideEffects: string[];
  warnings: string[];
  storage: string;
  prescriptionOnly: boolean | null;
  labelSections: LabelSection[];
  product?: MedicineProductInfo;
  sourceRecordUrl: string;
  region: SourceRegion;
  retrievedAt: string;
  sourceUpdatedAt: string | null;
  cacheStatus: 'live' | 'cached';
}

export interface MedicineSearchQuery {
  q: string;
  limit: number;
  strength?: string;
  form?: string;
  region?: SourceRegion;
}

export interface ProviderSearchResult {
  sourceId: MedicineSourceId;
  region: SourceRegion;
  status: SourceStatus;
  items: NormalizedMedicine[];
  retrievedAt: string;
  sourceUpdatedAt: string | null;
  cacheStatus: 'live' | 'cached' | 'none';
  errorClass?: string;
  retryAfterSeconds?: number;
}

export interface MedicineDataProvider {
  readonly id: MedicineSourceId;
  readonly region: SourceRegion;
  readonly displayName: string;
  readonly termsUrl: string;
  readonly note?: string;
  search(query: MedicineSearchQuery): Promise<ProviderSearchResult>;
  getDetails(sourceRecordId: string): Promise<NormalizedMedicine | null>;
}

export class ProviderError extends Error {
  constructor(
    message: string,
    readonly code: SourceStatus,
    readonly retryAfterSeconds?: number,
  ) {
    super(message);
    this.name = 'ProviderError';
  }
}
