import {
  MedicineDataProvider,
  MedicineSearchQuery,
  NormalizedMedicine,
  ProviderError,
  ProviderSearchResult,
} from './medicine-source.types';
import { CircuitBreaker, SourceCache, SourceRateLimiter } from './source-cache';
import { fetchText } from './source-http';

const SEARCH_BASE = 'https://pharmeasy.in/search/all?name=';
const PRODUCT_BASE = 'https://pharmeasy.in';
const TTL_MS = 30 * 60 * 1000;

interface ProductPayload {
  u: string;
  n: string;
  b?: string;
  k?: string;
  pr?: string;
  mr?: string;
  img?: string;
  q?: string;
}

interface ParsedProduct {
  url: string;
  name: string;
  brand: string;
  pack: string;
  price: string;
  mrp: string;
  imageUrl: string;
}

export class WebProductsAdapter implements MedicineDataProvider {
  readonly id = 'web' as const;
  readonly region = 'IN' as const;
  readonly displayName = 'Web product search';
  readonly termsUrl = 'https://pharmeasy.in/';
  readonly note = 'Live public pharmacy product search. Product pages, pack sizes and prices can change; verify with a pharmacist.';
  private readonly limiter = new SourceRateLimiter(700);
  private readonly breaker = new CircuitBreaker(2, 90_000);

  constructor(private readonly cache: SourceCache) {}

  async search(query: MedicineSearchQuery): Promise<ProviderSearchResult> {
    const key = `web:search:${query.q.toLowerCase()}:${query.limit}:${query.strength || ''}:${query.form || ''}`;
    const cached = this.cache.get<ProviderSearchResult>(key);
    if (cached) return this.asCached(cached);
    if (!this.breaker.canAttempt()) {
      return this.statusResult('unavailable', 'Web product search is cooling down after repeated failures.');
    }

    await this.limiter.wait();
    try {
      const html = await fetchText(`${SEARCH_BASE}${encodeURIComponent(query.q)}`, 12_000);
      const retrievedAt = new Date().toISOString();
      const scored = parseProducts(html).map((product) => ({
        product,
        score: scoreProduct(product.name, query.q),
      }));
      const relevant = scored.filter((entry) => entry.score > 0);
      const products = (relevant.length >= 3 ? relevant : scored)
        .sort((a, b) => b.score - a.score)
        .map((entry) => entry.product)
        .filter((product) => this.matchesFilters(product, query))
        .slice(0, Math.min(12, query.limit));

      const items = products.map((product) => this.normalize(product, query.q, retrievedAt));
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
    const payload = decodePayload(sourceRecordId);
    if (!payload) return null;
    const cached = this.cache.get<NormalizedMedicine>(`web:detail:${sourceRecordId}`);
    if (cached) return { ...cached, cacheStatus: 'cached' };
    const item = this.normalize(
      {
        url: payload.u,
        name: payload.n,
        brand: payload.b || '',
        pack: payload.k || '',
        price: payload.pr || '',
        mrp: payload.mr || '',
        imageUrl: payload.img || '',
      },
      payload.q || '',
      new Date().toISOString(),
    );
    this.cache.set(`web:detail:${sourceRecordId}`, item, TTL_MS);
    return item;
  }

  private matchesFilters(product: ParsedProduct, query: MedicineSearchQuery): boolean {
    const haystack = `${product.name} ${product.pack}`.toLowerCase();
    if (query.strength && !haystack.includes(query.strength.toLowerCase())) return false;
    if (query.form && !haystack.includes(query.form.toLowerCase())) return false;
    return true;
  }

  private normalize(product: ParsedProduct, query: string, retrievedAt: string): NormalizedMedicine {
    const sourceRecordId = encodePayload({
      u: product.url,
      n: product.name,
      b: product.brand,
      k: product.pack,
      pr: product.price,
      mr: product.mrp,
      img: product.imageUrl,
      q: query,
    });
    const dosageForm = detectForm(`${product.name} ${product.pack}`);
    const details = [
      product.pack ? `Pack: ${product.pack}.` : '',
      product.brand ? `Manufacturer: ${product.brand}.` : '',
      product.price ? `Listed price: ${product.price}.` : '',
    ]
      .filter(Boolean)
      .join(' ');
    return {
      id: `web:${sourceRecordId}`,
      sourceId: this.id,
      sourceRecordId,
      displayName: product.name,
      brandName: product.name,
      genericName: '',
      ingredients: [],
      dosageForm,
      route: detectRoute(`${product.name} ${product.pack}`),
      manufacturer: product.brand || null,
      source: {
        name: 'PharmEasy product search',
        url: product.url,
        region: this.region,
        lastUpdated: null,
        type: 'web_product',
      },
      dataStatus: 'source-backed',
      overview: `Live retail product listing for "${product.name}" on PharmEasy. ${details} Product names, pack sizes and prices are taken from the public listing and can change. This is not a clinical monograph or a prescription. Confirm composition, dose and suitability with a pharmacist or clinician.`,
      uses: [],
      sideEffects: [],
      warnings: [
        'Retail listing only. Confirm the product, composition, pack size and dose with a pharmacist or clinician before use.',
      ],
      storage: '',
      prescriptionOnly: null,
      labelSections: [],
      product: {
        retailer: 'PharmEasy',
        pack: product.pack,
        price: product.price,
        mrp: product.mrp,
        imageUrl: product.imageUrl,
      },
      sourceRecordUrl: product.url,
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
    return this.statusResult('unavailable', 'The live web product search could not be reached.');
  }
}

function parseProducts(html: string): ParsedProduct[] {
  const hrefPattern = /href="(\/online-medicine-order\/[^"?#]+)"/g;
  const positions = new Map<string, number>();
  let match: RegExpExecArray | null;
  while ((match = hrefPattern.exec(html))) {
    if (!positions.has(match[1])) positions.set(match[1], match.index);
  }
  const entries = [...positions.entries()].sort((a, b) => a[1] - b[1]);
  const products: ParsedProduct[] = [];
  for (let index = 0; index < entries.length; index += 1) {
    const [href, start] = entries[index];
    const end = entries[index + 1]?.[1] ?? Math.min(start + 8_000, html.length);
    const segment = html.slice(start, end);
    const name =
      pickText(segment, [
        /<h1[^>]*class="[^"]*medicineName[^"]*"[^>]*>([\s\S]*?)<\/h1>/i,
        /<div[^>]*class="[^"]*productName[^"]*"[^>]*>([\s\S]*?)<\/div>/i,
        /<h3[^>]*class="[^"]*productName[^"]*"[^>]*>([\s\S]*?)<\/h3>/i,
      ]) || nameFromSlug(href);
    if (!name) continue;
    const brand = pickText(segment, [
      /<div[^>]*class="[^"]*brandName[^"]*"[^>]*>([\s\S]*?)<\/div>/i,
      /<span[^>]*class="[^"]*manufacturerName[^"]*"[^>]*>([\s\S]*?)<\/span>/i,
    ]).replace(/^by\s+/i, '');
    products.push({
      url: `${PRODUCT_BASE}${href}`,
      name,
      brand,
      pack: pickText(segment, [
        /<div[^>]*class="[^"]*measurementUnit[^"]*"[^>]*>([\s\S]*?)<\/div>/i,
        /<p[^>]*class="[^"]*packDetails[^"]*"[^>]*>([\s\S]*?)<\/p>/i,
      ]),
      price: normalizePrice(
        pickText(segment, [
          /<div[^>]*class="[^"]*ourPrice[^"]*"[^>]*>([\s\S]*?)<\/div>/i,
          /<span[^>]*class="[^"]*salePrice[^"]*"[^>]*>([\s\S]*?)<\/span>/i,
        ]),
      ),
      mrp: normalizePrice(
        pickText(segment, [
          /<span[^>]*class="[^"]*striked[^"]*"[^>]*>([\s\S]*?)<\/span>/i,
          /<span[^>]*class="[^"]*mrp[^"]*"[^>]*>([\s\S]*?)<\/span>/i,
        ]),
      ),
      imageUrl: pickAttribute(segment, [
        /<img[^>]*class="[^"]*productImage[^"]*"[^>]*src="([^"]+)"/i,
        /<img[^>]*src="([^"]+)"[^>]*class="[^"]*productImage[^"]*"/i,
      ]).replace(/&amp;/g, '&'),
    });
  }
  return dedupe(products);
}

function pickText(segment: string, patterns: RegExp[]): string {
  for (const pattern of patterns) {
    const match = segment.match(pattern);
    if (match?.[1]) {
      const value = cleanHtml(match[1]);
      if (value) return value;
    }
  }
  return '';
}

function pickAttribute(segment: string, patterns: RegExp[]): string {
  for (const pattern of patterns) {
    const match = segment.match(pattern);
    if (match?.[1]) return match[1].trim();
  }
  return '';
}

function cleanHtml(value: string): string {
  return value
    .replace(/<!--[\s\S]*?-->/g, ' ')
    .replace(/<[^>]*>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&#x([0-9a-f]+);/gi, (_, hex: string) => String.fromCharCode(parseInt(hex, 16)))
    .replace(/&#(\d+);/g, (_, dec: string) => String.fromCharCode(parseInt(dec, 10)))
    .replace(/\s+/g, ' ')
    .trim();
}

function normalizePrice(value: string): string {
  const cleaned = value.replace(/\*/g, '').trim();
  const match = cleaned.match(/(?:₹|rs\.?|inr)?\s*([\d,]+(?:\.\d+)?)/i);
  return match ? `₹${match[1]}` : cleaned;
}

function nameFromSlug(href: string): string {
  const slug = href.split('/').filter(Boolean).pop() || '';
  const words = slug
    .replace(/-\d+$/, '')
    .split('-')
    .filter((part) => part && !/^\d+$/.test(part));
  return words
    .map((word) => (/^[a-z]/i.test(word) ? word[0].toUpperCase() + word.slice(1) : word))
    .join(' ');
}

function scoreProduct(name: string, query: string): number {
  const normalizedName = name.toLowerCase();
  const normalizedQuery = query.toLowerCase().trim();
  if (!normalizedQuery) return 0;
  let score = 0;
  if (normalizedName.startsWith(normalizedQuery)) score += 100;
  else if (normalizedName.includes(normalizedQuery)) score += 50;
  for (const token of normalizedQuery.split(/\s+/)) {
    if (token.length > 1 && normalizedName.includes(token)) score += 10;
  }
  return score;
}

function dedupe(products: ParsedProduct[]): ParsedProduct[] {
  const seen = new Set<string>();
  return products.filter((product) => {
    if (seen.has(product.url)) return false;
    seen.add(product.url);
    return true;
  });
}

function detectForm(text: string): string {
  const forms: Array<[RegExp, string]> = [
    [/\btablets?\b/i, 'tablet'],
    [/\bcapsules?\b/i, 'capsule'],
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

function encodePayload(payload: ProductPayload): string {
  return Buffer.from(JSON.stringify(payload), 'utf8')
    .toString('base64')
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/g, '');
}

function decodePayload(value: string): ProductPayload | null {
  try {
    const base64 = value.replace(/-/g, '+').replace(/_/g, '/');
    const parsed = JSON.parse(Buffer.from(base64, 'base64').toString('utf8')) as Partial<ProductPayload>;
    if (typeof parsed.u === 'string' && typeof parsed.n === 'string') {
      return {
        u: parsed.u,
        n: parsed.n,
        b: typeof parsed.b === 'string' ? parsed.b : '',
        k: typeof parsed.k === 'string' ? parsed.k : '',
        pr: typeof parsed.pr === 'string' ? parsed.pr : '',
        mr: typeof parsed.mr === 'string' ? parsed.mr : '',
        img: typeof parsed.img === 'string' ? parsed.img : '',
        q: typeof parsed.q === 'string' ? parsed.q : '',
      };
    }
  } catch {
    return null;
  }
  return null;
}
