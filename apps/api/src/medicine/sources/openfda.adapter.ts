import {
  MedicineDataProvider,
  MedicineSearchQuery,
  NormalizedMedicine,
  ProviderError,
  ProviderSearchResult,
} from './medicine-source.types';
import { SourceCache, SourceRateLimiter, CircuitBreaker } from './source-cache';
import { cleanText, fetchJson, firstString, isoDate } from './source-http';

const BASE = 'https://api.fda.gov/drug/label.json';
const TTL_MS = 24 * 60 * 60 * 1000;

interface OpenFdaResponse {
  meta?: { last_updated?: string };
  results?: Array<Record<string, unknown>>;
}

export class OpenFdaAdapter implements MedicineDataProvider {
  readonly id = 'openfda' as const;
  readonly region = 'US' as const;
  readonly displayName = 'openFDA drug label';
  readonly termsUrl = 'https://open.fda.gov/terms/';
  private readonly limiter = new SourceRateLimiter(300);
  private readonly breaker = new CircuitBreaker();

  constructor(private readonly cache: SourceCache) {}

  async search(query: MedicineSearchQuery): Promise<ProviderSearchResult> {
    const key = `openfda:search:${query.q.toLowerCase()}:${query.limit}`;
    const cached = this.cache.get<ProviderSearchResult>(key);
    if (cached) return this.asCached(cached);
    if (!this.breaker.canAttempt()) return this.statusResult('unavailable', 'Circuit breaker is open.');
    await this.limiter.wait();
    try {
      const safe = query.q.replace(/["\\]/g, ' ').trim();
      const search = `openfda.brand_name:"${safe}" OR openfda.generic_name:"${safe}"`;
      const url = `${BASE}?search=${encodeURIComponent(search)}&limit=${Math.min(10, query.limit)}`;
      const { data } = await fetchJson<OpenFdaResponse>(url);
      const retrievedAt = new Date().toISOString();
      const sourceUpdatedAt = isoDate(data.meta?.last_updated);
      const items = (data.results || [])
        .map((record) => this.normalize(record, retrievedAt, sourceUpdatedAt))
        .filter((item): item is NormalizedMedicine => !!item);
      this.breaker.recordSuccess();
      const result: ProviderSearchResult = {
        sourceId: this.id,
        region: this.region,
        status: items.length ? 'ok' : 'no_match',
        items,
        retrievedAt,
        sourceUpdatedAt,
        cacheStatus: 'live',
      };
      this.cache.set(key, result, TTL_MS);
      return result;
    } catch (error) {
      this.breaker.recordFailure();
      return this.errorResult(error);
    }
  }

  async getDetails(sourceRecordId: string): Promise<NormalizedMedicine | null> {
    const key = `openfda:detail:${sourceRecordId}`;
    const cached = this.cache.get<NormalizedMedicine>(key);
    if (cached) return { ...cached, cacheStatus: 'cached' };
    if (!this.breaker.canAttempt()) throw new ProviderError('openFDA is unavailable.', 'unavailable');
    await this.limiter.wait();
    try {
      const search = `set_id:"${sourceRecordId.replace(/["\\]/g, ' ')}"`;
      const { data } = await fetchJson<OpenFdaResponse>(`${BASE}?search=${encodeURIComponent(search)}&limit=1`);
      this.breaker.recordSuccess();
      const record = data.results?.[0];
      if (!record) return null;
      const item = this.normalize(record, new Date().toISOString(), isoDate(data.meta?.last_updated));
      if (item) this.cache.set(key, item, TTL_MS);
      return item;
    } catch (error) {
      if (error instanceof ProviderError && error.code === 'no_match') return null;
      this.breaker.recordFailure();
      throw error;
    }
  }

  private normalize(
    record: Record<string, unknown>,
    retrievedAt: string,
    sourceUpdatedAt: string | null,
  ): NormalizedMedicine | null {
    const openfda = (record.openfda || {}) as Record<string, unknown>;
    const setid = firstString(openfda.spl_set_id) || firstString(record.set_id);
    const brand = firstString(openfda.brand_name);
    const generic = firstString(openfda.generic_name);
    const substance = firstString(openfda.substance_name);
    const displayName = brand || generic || cleanText(record.spl_product_data_elements, 120);
    if (!displayName) return null;
    const activeText = cleanText(record.active_ingredient, 600);
    const productText = cleanText(record.spl_product_data_elements, 1500);
    const strengths = [...activeText.matchAll(/\b\d+(?:\.\d+)?\s*(?:MG|MCG|G|ML|MEQ|%|UNIT)(?:\s*\/\s*\d+(?:\.\d+)?\s*(?:ML|ACTUATION|DOSE))?/gi)].map(
      (match) => match[0].replace(/\s+/g, ' ').trim(),
    );
    const names = (Array.isArray(openfda.substance_name) ? openfda.substance_name : [substance])
      .filter((name): name is string => typeof name === 'string' && !!name.trim())
      .map((name) => name.trim());
    const ingredients = names.map((name, index) => ({ name, strength: strengths[index] || '' }));
    const dosageForm = detectForm(`${productText} ${activeText}`);
    const productType = firstString(openfda.product_type);
    const labelSections = [
      ['Indications and usage', record.indications_and_usage],
      ['Warnings', record.warnings],
      ['Contraindications', record.contraindications],
      ['Adverse reactions', record.adverse_reactions],
      ['Dosage and administration', record.dosage_and_administration],
      ['Storage and handling', record.storage_and_handling],
    ]
      .map(([title, value]) => ({ title: String(title), text: cleanText(value, 1600) }))
      .filter((section) => !!section.text);
    const recordId = setid || firstString(record.id) || displayName;
    return {
      id: `openfda:${recordId}`,
      sourceId: this.id,
      sourceRecordId: recordId,
      displayName,
      brandName: brand,
      genericName: generic || substance || displayName,
      ingredients,
      dosageForm,
      route: (firstString(openfda.route) || '').toLowerCase(),
      manufacturer: firstString(openfda.manufacturer_name),
      source: {
        name: this.displayName,
        url: `https://api.fda.gov/drug/label.json?search=${encodeURIComponent(`set_id:"${recordId}"`)}`,
        region: this.region,
        lastUpdated: sourceUpdatedAt,
        type: 'official',
      },
      dataStatus: 'source-backed',
      overview: cleanText(record.indications_and_usage || record.purpose || record.description, 1200),
      uses: splitSentences(cleanText(record.indications_and_usage || record.purpose, 800)),
      sideEffects: splitSentences(cleanText(record.adverse_reactions, 800)),
      warnings: splitSentences(cleanText(record.warnings || record.boxed_warning, 1600)),
      storage: cleanText(record.storage_and_handling, 500),
      prescriptionOnly:
        productType === 'HUMAN PRESCRIPTION DRUG'
          ? true
          : productType === 'HUMAN OTC DRUG'
            ? false
            : null,
      labelSections,
      sourceRecordUrl: `https://dailymed.nlm.nih.gov/dailymed/drugInfo.cfm?setid=${encodeURIComponent(recordId)}`,
      region: this.region,
      retrievedAt,
      sourceUpdatedAt,
      cacheStatus: 'live',
    };
  }

  private asCached(result: ProviderSearchResult): ProviderSearchResult {
    return {
      ...result,
      cacheStatus: 'cached',
      items: result.items.map((item) => ({ ...item, cacheStatus: 'cached' })),
    };
  }

  private statusResult(status: ProviderSearchResult['status'], errorClass: string): ProviderSearchResult {
    return {
      sourceId: this.id,
      region: this.region,
      status,
      items: [],
      retrievedAt: new Date().toISOString(),
      sourceUpdatedAt: null,
      cacheStatus: 'none',
      errorClass,
    };
  }

  private errorResult(error: unknown): ProviderSearchResult {
    if (error instanceof ProviderError) {
      return { ...this.statusResult(error.code, error.message), retryAfterSeconds: error.retryAfterSeconds };
    }
    return this.statusResult('unavailable', 'Unknown provider error.');
  }
}

function detectForm(text: string): string {
  const forms: Array<[RegExp, string]> = [
    [/\btablet\b/i, 'tablet'],
    [/\bcapsule\b/i, 'capsule'],
    [/\bgelcap\b/i, 'capsule'],
    [/\bsuspension\b/i, 'suspension'],
    [/\bsolution\b/i, 'solution'],
    [/\bcream\b/i, 'cream'],
    [/\bointment\b/i, 'ointment'],
    [/\bgel\b/i, 'gel'],
    [/\binhaler\b/i, 'inhaler'],
    [/\bspray\b/i, 'spray'],
    [/\bdrops?\b/i, 'drops'],
    [/\bpatch\b/i, 'patch'],
    [/\bsyrup\b/i, 'syrup'],
  ];
  return forms.find(([pattern]) => pattern.test(text))?.[1] || '';
}

function splitSentences(text: string): string[] {
  if (!text) return [];
  return text
    .split(/(?<=[.!?])\s+/)
    .map((item) => item.trim())
    .filter(Boolean)
    .slice(0, 8);
}
