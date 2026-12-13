import { Injectable, Logger, NotFoundException, ServiceUnavailableException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  MedicineDataProvider,
  MedicineSearchQuery,
  NormalizedMedicine,
  ProviderError,
  ProviderSearchResult,
  SourceStatus,
} from './medicine-source.types';
import { SourceCache } from './source-cache';
import { RxNormAdapter } from './rxnorm.adapter';
import { OpenFdaAdapter } from './openfda.adapter';
import { DailyMedAdapter } from './dailymed.adapter';
import { WebProductsAdapter } from './web-products.adapter';

export const NPPA_URL = 'https://nppaipdms.gov.in/NPPA/PharmaSahiDaam/searchMedicine';
export const NPPA_TERMS_URL = 'https://www.nppa.gov.in/';

export interface SourceHealth {
  id: string;
  name: string;
  region: string;
  status: SourceStatus | 'configured';
  configured: boolean;
  url: string;
  termsUrl: string;
  note: string;
}

@Injectable()
export class MedicineSourceRegistry {
  private readonly logger = new Logger(MedicineSourceRegistry.name);
  private readonly cache = new SourceCache();
  private readonly providers: MedicineDataProvider[];

  constructor(private readonly config: ConfigService) {
    this.providers = [
      new WebProductsAdapter(this.cache),
      new RxNormAdapter(this.cache),
      new OpenFdaAdapter(this.cache),
      new DailyMedAdapter(this.cache),
    ];
  }

  async search(query: MedicineSearchQuery) {
    const q = query.q.trim();
    const retrievedAt = new Date().toISOString();
    if (q.length < 2) {
      return {
        items: [],
        sources: this.providers.map((provider) => this.notQueried(provider)),
        coverage: {
          requestedRegion: query.region || 'IN',
          complete: false,
          message: 'Enter at least two characters to query the connected reference sources.',
        },
        retrievedAt,
        total: 0,
        page: 1,
        hasMore: false,
        sourceNotice:
          'Connected public medicine databases do not provide a complete catalogue of every medicine marketed in India. Each result displays its source and region.',
      };
    }

    const settled = await Promise.all(
      this.providers.map(async (provider) => {
        try {
          const providerLimit = provider.id === 'web' ? Math.min(12, query.limit || 12) : Math.min(8, query.limit || 8);
          return await provider.search({ ...query, q, limit: providerLimit });
        } catch (error) {
          this.logger.warn(`${provider.id} search failed: ${(error as Error).message}`);
          return this.providerFailure(provider, error);
        }
      }),
    );

    const seen = new Set<string>();
    let items = settled
      .flatMap((result) => result.items)
      .filter((item) => {
        if (seen.has(item.id)) return false;
        seen.add(item.id);
        return true;
      })
      .filter((item) => this.matchesFilters(item, query));

    const total = items.length;
    const limit = Math.min(50, Math.max(1, query.limit || 20));
    items = items.slice(0, limit);
    const nppa: SourceHealth = {
      id: 'nppa',
      name: 'NPPA Pharma Sahi Daam',
      region: 'IN',
      status: 'link_only',
      configured: true,
      url: NPPA_URL,
      termsUrl: NPPA_TERMS_URL,
      note: 'Official Indian price portal. Medicare links out only; no in-app price is generated.',
    };
    return {
      items,
      sources: [
        ...settled.map((result) => ({
          id: result.sourceId,
          name: this.providerName(result.sourceId),
          region: result.region,
          status: result.status,
          configured: true,
          itemCount: result.items.length,
          retrievedAt: result.retrievedAt,
          sourceUpdatedAt: result.sourceUpdatedAt,
          cacheStatus: result.cacheStatus,
          errorClass: result.errorClass,
          retryAfterSeconds: result.retryAfterSeconds,
        })),
        nppa,
      ],
      coverage: {
        requestedRegion: query.region || 'IN',
        complete: false,
        message:
          'Live web product search returns retail listings from PharmEasy. RxNorm, openFDA and DailyMed add US reference data. A retail listing does not prove composition, Indian approval, stock, price or suitability. Confirm with a pharmacist.',
      },
      retrievedAt,
      total,
      page: 1,
      hasMore: false,
      sourceNotice:
        'Live web product search plus public reference databases. Product links open the retailer page. Verify every product with a pharmacist.',
    };
  }

  async get(sourceId: string, recordId: string): Promise<NormalizedMedicine> {
    const provider = this.providers.find((item) => item.id === sourceId);
    if (!provider) throw new NotFoundException('Unknown medicine source.');
    try {
      const item = await provider.getDetails(recordId);
      if (!item) throw new NotFoundException('Medicine source record not found.');
      return item;
    } catch (error) {
      if (error instanceof NotFoundException) throw error;
      if (error instanceof ProviderError) {
        throw new ServiceUnavailableException({
          message: error.message,
          sourceId,
          status: error.code,
        });
      }
      throw new ServiceUnavailableException('The medicine source is temporarily unavailable.');
    }
  }

  async compare(ids: string[]) {
    const items: NormalizedMedicine[] = [];
    for (const id of [...new Set(ids)]) {
      const [sourceId, ...rest] = id.split(':');
      const recordId = rest.join(':');
      if (!recordId) throw new NotFoundException(`Medicine record ${id} is not a source record.`);
      items.push(await this.get(sourceId, recordId));
    }
    return {
      items,
      differences: {
        ingredients: items.map((item) => item.ingredients.map((ingredient) => `${ingredient.name} ${ingredient.strength}`.trim()).join(', ') || 'Not provided'),
        dosageForm: items.map((item) => item.dosageForm || 'Not provided'),
        route: items.map((item) => item.route || 'Not provided'),
        manufacturer: items.map((item) => item.manufacturer || 'Not provided'),
        region: items.map((item) => item.region),
        prescriptionOnly: items.map((item) =>
          item.prescriptionOnly === null ? 'Not provided' : item.prescriptionOnly ? 'Prescription only' : 'Over the counter',
        ),
      },
      caution:
        'This is a factual comparison only. Different products are not automatically equivalent or interchangeable. Unknown values are not matches. Ask a pharmacist or prescriber before switching, stopping, or combining medicines.',
      disclaimer:
        'US reference sources do not establish Indian approval, Indian market availability, price, or Indian prescribing guidance.',
    };
  }

  sourceHealth(): { items: SourceHealth[]; disclaimer: string } {
    return {
      items: [
        ...this.providers.map((provider) => ({
          id: provider.id,
          name: provider.displayName,
          region: provider.region,
          status: 'configured' as const,
          configured: true,
          url: provider.termsUrl,
          termsUrl: provider.termsUrl,
          note: provider.note || 'Public documented REST API. Queried server-side with timeout, cache and rate limiting.',
        })),
        {
          id: 'nppa',
          name: 'NPPA Pharma Sahi Daam',
          region: 'IN',
          status: 'link_only',
          configured: true,
          url: NPPA_URL,
          termsUrl: NPPA_TERMS_URL,
          note: 'Official Indian price portal. Outbound link only; no scraping or invented price.',
        },
      ],
      disclaimer:
        'No source here is a complete Indian medicine catalogue. Source status describes connectivity, not clinical validation.',
    };
  }

  priceReference() {
    return {
      references: [
        {
          name: 'NPPA Pharma Sahi Daam',
          url: NPPA_URL,
          description:
            'Official Indian medicine price checker for market prices, ceiling prices and trade-margin information. Medicare opens the official portal and does not display an in-app price.',
          region: 'IN',
          priceType: 'official_portal',
        },
        {
          name: 'NPPA',
          url: NPPA_TERMS_URL,
          description: 'National Pharmaceutical Pricing Authority official resources.',
          region: 'IN',
          priceType: 'reference',
        },
        {
          name: 'CDSCO approved new drugs',
          url: 'https://cdsco.gov.in/opencms/opencms/en/Approval_new/Approved-New-Drugs',
          description: 'Official Indian regulator publication. Not a live retail catalogue.',
          region: 'IN',
          priceType: 'reference',
        },
      ],
      disclaimer:
        'Medicare AI does not display a live retail price, stock level, or pharmacy availability. Use the official NPPA portal and confirm the pack price with a licensed pharmacy.',
    };
  }

  private matchesFilters(item: NormalizedMedicine, query: MedicineSearchQuery): boolean {
    if (query.strength) {
      const strength = query.strength.toLowerCase();
      if (!item.displayName.toLowerCase().includes(strength) && !item.ingredients.some((i) => i.strength.toLowerCase().includes(strength))) {
        return false;
      }
    }
    if (query.form) {
      const form = query.form.toLowerCase();
      if (!item.dosageForm.toLowerCase().includes(form) && !item.displayName.toLowerCase().includes(form)) return false;
    }
    return true;
  }

  private notQueried(provider: MedicineDataProvider) {
    return {
      id: provider.id,
      name: provider.displayName,
      region: provider.region,
      status: 'not_queried' as const,
      configured: true,
      itemCount: 0,
      retrievedAt: null,
      sourceUpdatedAt: null,
      cacheStatus: 'none' as const,
    };
  }

  private providerFailure(provider: MedicineDataProvider, error: unknown): ProviderSearchResult {
    const code = error instanceof ProviderError ? error.code : 'unavailable';
    return {
      sourceId: provider.id,
      region: provider.region,
      status: code,
      items: [],
      retrievedAt: new Date().toISOString(),
      sourceUpdatedAt: null,
      cacheStatus: 'none',
      errorClass: (error as Error).message,
    };
  }

  private providerName(id: string): string {
    return this.providers.find((provider) => provider.id === id)?.displayName || id;
  }
}
