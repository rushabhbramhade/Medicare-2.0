import {
  MedicineDataProvider,
  MedicineSearchQuery,
  NormalizedMedicine,
  ProviderError,
  ProviderSearchResult,
} from './medicine-source.types';
import { SourceCache, SourceRateLimiter, CircuitBreaker } from './source-cache';
import { fetchJson } from './source-http';

const BASE = 'https://rxnav.nlm.nih.gov/REST';
const TTL_MS = 12 * 60 * 60 * 1000;

interface RxConcept {
  rxcui?: string;
  name?: string;
  synonym?: string;
  tty?: string;
}

interface RxSearchResponse {
  drugGroup?: {
    conceptGroup?: Array<{ tty?: string; conceptProperties?: RxConcept[] }>;
  };
}

interface RxPropertiesResponse {
  properties?: RxConcept;
}

export class RxNormAdapter implements MedicineDataProvider {
  readonly id = 'rxnorm' as const;
  readonly region = 'US' as const;
  readonly displayName = 'RxNav/RxNorm';
  readonly termsUrl = 'https://lhncbc.nlm.nih.gov/RxNav/TermsofService.html';
  private readonly limiter = new SourceRateLimiter(300);
  private readonly breaker = new CircuitBreaker();

  constructor(private readonly cache: SourceCache) {}

  async search(query: MedicineSearchQuery): Promise<ProviderSearchResult> {
    const key = `rxnorm:search:${query.q.toLowerCase()}:${query.limit}`;
    const cached = this.cache.get<ProviderSearchResult>(key);
    if (cached) return this.asCached(cached);
    if (!this.breaker.canAttempt()) {
      return this.statusResult('unavailable', 'Circuit breaker is open.');
    }
    await this.limiter.wait();
    try {
      const { data } = await fetchJson<RxSearchResponse>(
        `${BASE}/drugs.json?name=${encodeURIComponent(query.q)}`,
      );
      const retrievedAt = new Date().toISOString();
      const concepts = (data.drugGroup?.conceptGroup || [])
        .flatMap((group) => group.conceptProperties || [])
        .filter((concept) => concept.rxcui && concept.name);
      const preferred = concepts
        .sort((a, b) => {
          const aName = (a.name || '').toLowerCase();
          const bName = (b.name || '').toLowerCase();
          const aExact = aName.startsWith(query.q.toLowerCase()) ? 0 : 1;
          const bExact = bName.startsWith(query.q.toLowerCase()) ? 0 : 1;
          const aIngredients = aName.split('/').length;
          const bIngredients = bName.split('/').length;
          return aExact - bExact || aIngredients - bIngredients || ttyRank(a.tty) - ttyRank(b.tty);
        })
        .slice(0, query.limit);
      const items = preferred.map((concept) =>
        this.normalize(concept.name || '', concept.rxcui || '', concept.tty, retrievedAt),
      );
      this.breaker.recordSuccess();
      const result: ProviderSearchResult = {
        sourceId: this.id,
        region: this.region,
        status: items.length ? 'ok' : 'no_match',
        items,
        retrievedAt,
        sourceUpdatedAt: null,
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
    const key = `rxnorm:detail:${sourceRecordId}`;
    const cached = this.cache.get<NormalizedMedicine>(key);
    if (cached) return { ...cached, cacheStatus: 'cached' };
    if (!this.breaker.canAttempt()) throw new ProviderError('RxNorm is unavailable.', 'unavailable');
    await this.limiter.wait();
    try {
      const { data } = await fetchJson<RxPropertiesResponse>(
        `${BASE}/rxcui/${encodeURIComponent(sourceRecordId)}/properties.json`,
      );
      this.breaker.recordSuccess();
      if (!data.properties?.name) return null;
      const item = this.normalize(
        data.properties.name,
        data.properties.rxcui || sourceRecordId,
        data.properties.tty,
        new Date().toISOString(),
      );
      this.cache.set(key, item, TTL_MS);
      return item;
    } catch (error) {
      if (error instanceof ProviderError && error.code === 'no_match') return null;
      this.breaker.recordFailure();
      throw error;
    }
  }

  private normalize(
    name: string,
    rxcui: string,
    tty: string | undefined,
    retrievedAt: string,
  ): NormalizedMedicine {
    const bracket = name.match(/\[([^\]]+)\]/)?.[1]?.trim() || null;
    const cleaned = name.replace(/\s*\[[^\]]*\]\s*/g, ' ').replace(/\s+/g, ' ').trim();
    const strengths = [...cleaned.matchAll(/\b\d+(?:\.\d+)?\s*(?:MG|MCG|G|ML|MEQ|%|UNIT)(?:\s*\/\s*\d+(?:\.\d+)?\s*(?:ML|ACTUATION|DOSE))?/gi)].map(
      (match) => match[0].replace(/\s+/g, ' ').trim(),
    );
    const ingredientText = cleaned
      .replace(/\b\d+(?:\.\d+)?\s*(?:MG|MCG|G|ML|MEQ|%|UNIT)(?:\s*\/\s*\d+(?:\.\d+)?\s*(?:ML|ACTUATION|DOSE))?/gi, '')
      .replace(/\b(?:ORAL|TOPICAL|INHALATION|INJECTION|OPHTHALMIC|RECTAL|TRANSDERMAL|SUBCUTANEOUS|INTRAMUSCULAR|INTRAVENOUS)\b/gi, '')
      .replace(/\b(?:TABLET|CAPSULE|SUSPENSION|SOLUTION|CREAM|OINTMENT|GEL|INHALER|SPRAY|DROPS|PATCH|SYRUP|KIT|PACK)\b.*$/i, '')
      .replace(/\s+/g, ' ')
      .trim();
    const names = ingredientText
      .split(/\s*\/\s*|\s+AND\s+/i)
      .map((part) => part.trim())
      .filter(Boolean);
    const ingredients = names.length
      ? names.map((ingredient, index) => ({ name: ingredient, strength: strengths[index] || '' }))
      : [];
    const dosageForm = detectForm(cleaned);
    return {
      id: `rxnorm:${rxcui}`,
      sourceId: this.id,
      sourceRecordId: rxcui,
      displayName: cleaned,
      brandName: bracket,
      genericName: ingredients[0]?.name || cleaned,
      ingredients,
      dosageForm,
      route: detectRoute(cleaned),
      manufacturer: bracket,
      source: {
        name: this.displayName,
        url: `${BASE}/rxcui/${encodeURIComponent(rxcui)}/properties.html`,
        region: this.region,
        lastUpdated: null,
        type: 'official',
      },
      dataStatus: 'source-backed',
      overview: `RxNorm normalized concept (${tty || 'concept'}): ${cleaned}. This is US terminology and is not an Indian product, approval, price or availability record.`,
      uses: [],
      sideEffects: [],
      warnings: [],
      storage: '',
      prescriptionOnly: null,
      labelSections: [],
      sourceRecordUrl: `${BASE}/rxcui/${encodeURIComponent(rxcui)}/properties.html`,
      region: this.region,
      retrievedAt,
      sourceUpdatedAt: null,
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
      return {
        ...this.statusResult(error.code, error.message),
        retryAfterSeconds: error.retryAfterSeconds,
      };
    }
    return this.statusResult('unavailable', 'Unknown provider error.');
  }
}

function ttyRank(tty?: string): number {
  const order = ['SCD', 'SBD', 'GPCK', 'BPCK', 'IN', 'PIN', 'MIN', 'BN'];
  const index = order.indexOf(tty || '');
  return index === -1 ? order.length : index;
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
    [/\bkit\b/i, 'kit'],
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
