import {
  MedicineDataProvider,
  MedicineSearchQuery,
  NormalizedMedicine,
  ProviderError,
  ProviderSearchResult,
} from './medicine-source.types';
import { SourceCache, SourceRateLimiter, CircuitBreaker } from './source-cache';
import { fetchJson, isoDate } from './source-http';

const BASE = 'https://dailymed.nlm.nih.gov/dailymed/services/v2';
const TTL_MS = 24 * 60 * 60 * 1000;

interface DmSearchItem {
  setid?: string;
  title?: string;
  published_date?: string;
  spl_version?: number;
}

interface DmSearchResponse {
  data?: DmSearchItem[];
  metadata?: { db_published_date?: string };
}

interface DmPackagingResponse {
  data?: {
    setid?: string;
    title?: string;
    published_date?: string;
    products?: Array<{
      product_name?: string;
      product_name_generic?: string;
      active_ingredients?: Array<{ name?: string; strength?: string }>;
      packaging?: Array<{ ndc?: string; package_descriptions?: string[] }>;
    }>;
  };
}

export class DailyMedAdapter implements MedicineDataProvider {
  readonly id = 'dailymed' as const;
  readonly region = 'US' as const;
  readonly displayName = 'DailyMed REST v2';
  readonly termsUrl = 'https://dailymed.nlm.nih.gov/dailymed/app-support-web-services.cfm';
  private readonly limiter = new SourceRateLimiter(300);
  private readonly breaker = new CircuitBreaker();

  constructor(private readonly cache: SourceCache) {}

  async search(query: MedicineSearchQuery): Promise<ProviderSearchResult> {
    const key = `dailymed:search:${query.q.toLowerCase()}:${query.limit}`;
    const cached = this.cache.get<ProviderSearchResult>(key);
    if (cached) return this.asCached(cached);
    if (!this.breaker.canAttempt()) return this.statusResult('unavailable', 'Circuit breaker is open.');
    await this.limiter.wait();
    try {
      const url = `${BASE}/spls.json?drug_name=${encodeURIComponent(query.q)}&pagesize=${Math.min(10, query.limit)}`;
      const { data } = await fetchJson<DmSearchResponse>(url);
      const retrievedAt = new Date().toISOString();
      const items: NormalizedMedicine[] = [];
      for (const item of (data.data || []).slice(0, Math.min(5, query.limit))) {
        if (!item.setid) continue;
        const normalized = await this.load(item.setid, item, retrievedAt);
        if (normalized) items.push(normalized);
      }
      this.breaker.recordSuccess();
      const result: ProviderSearchResult = {
        sourceId: this.id,
        region: this.region,
        status: items.length ? 'ok' : 'no_match',
        items,
        retrievedAt,
        sourceUpdatedAt: items[0]?.sourceUpdatedAt || null,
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
    const key = `dailymed:detail:${sourceRecordId}`;
    const cached = this.cache.get<NormalizedMedicine>(key);
    if (cached) return { ...cached, cacheStatus: 'cached' };
    if (!this.breaker.canAttempt()) throw new ProviderError('DailyMed is unavailable.', 'unavailable');
    await this.limiter.wait();
    try {
      const { data } = await fetchJson<DmSearchResponse>(
        `${BASE}/spls.json?setid=${encodeURIComponent(sourceRecordId)}&pagesize=1`,
      );
      const item = data.data?.find((entry) => entry.setid === sourceRecordId) || data.data?.[0];
      if (!item) return null;
      const normalized = await this.load(sourceRecordId, item, new Date().toISOString());
      if (normalized) this.cache.set(key, normalized, TTL_MS);
      return normalized;
    } catch (error) {
      if (error instanceof ProviderError && error.code === 'no_match') return null;
      this.breaker.recordFailure();
      throw error;
    }
  }

  private async load(
    setid: string,
    summary: DmSearchItem,
    retrievedAt: string,
  ): Promise<NormalizedMedicine | null> {
    let packaging: DmPackagingResponse['data'] | null = null;
    try {
      await this.limiter.wait();
      const response = await fetchJson<DmPackagingResponse>(
        `${BASE}/spls/${encodeURIComponent(setid)}/packaging.json`,
      );
      packaging = response.data?.data || null;
    } catch {
      packaging = null;
    }
    const title = packaging?.title || summary.title || '';
    if (!title) return null;
    const bracket = title.match(/\[([^\]]+)\]/)?.[1]?.trim() || null;
    const namePart = title.replace(/\s*\[[^\]]*\]\s*/g, ' ').replace(/\s+/g, ' ').trim();
    const product = packaging?.products?.[0];
    const displayName = product?.product_name || namePart;
    const ingredients = (product?.active_ingredients || [])
      .filter((item) => item.name)
      .map((item) => ({ name: item.name || '', strength: item.strength || '' }));
    const form = detectForm(title);
    const sourceUpdatedAt = isoDate(packaging?.published_date || summary.published_date || null);
    const packagingText = (packaging?.products || [])
      .flatMap((entry) => (entry.packaging || []).map((pack) => `${pack.ndc || ''} ${(pack.package_descriptions || []).join(', ')}`.trim()))
      .filter(Boolean)
      .join('; ');
    const labelSections = [
      { title: 'SPL title', text: title },
      { title: 'Manufacturer', text: bracket || '' },
      { title: 'Packaging', text: packagingText },
    ].filter((section) => !!section.text);
    return {
      id: `dailymed:${setid}`,
      sourceId: this.id,
      sourceRecordId: setid,
      displayName: form ? `${displayName} (${form})` : displayName,
      brandName: null,
      genericName: product?.product_name_generic || displayName,
      ingredients,
      dosageForm: form,
      route: detectRoute(title),
      manufacturer: bracket,
      source: {
        name: this.displayName,
        url: `${BASE}/spls/${encodeURIComponent(setid)}.xml`,
        region: this.region,
        lastUpdated: sourceUpdatedAt,
        type: 'official',
      },
      dataStatus: 'source-backed',
      overview: `DailyMed SPL label: ${title}. This is US labeling and does not establish Indian approval, availability, price or prescribing guidance.`,
      uses: [],
      sideEffects: [],
      warnings: [],
      storage: '',
      prescriptionOnly: null,
      labelSections,
      sourceRecordUrl: `https://dailymed.nlm.nih.gov/dailymed/drugInfo.cfm?setid=${encodeURIComponent(setid)}`,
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

function detectRoute(text: string): string {
  if (/\boral\b|\btablet\b|\bcapsule\b|\bsyrup\b|\bsuspension\b/i.test(text)) return 'oral';
  if (/\btopical\b|\bcream\b|\bointment\b|\bgel\b|\bpatch\b/i.test(text)) return 'topical';
  if (/\binhalation\b|\binhaler\b/i.test(text)) return 'inhalation';
  if (/\binjection\b|\bintravenous\b|\bintramuscular\b|\bsubcutaneous\b/i.test(text)) return 'injection';
  if (/\bophthalmic\b|\beye\b/i.test(text)) return 'ophthalmic';
  return '';
}
