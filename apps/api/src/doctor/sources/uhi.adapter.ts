import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { RegistryLookupResult } from './doctor-source.types';

@Injectable()
export class UhiAdapter {
  constructor(private readonly config: ConfigService) {}

  get configured(): boolean {
    return !!(this.config.get<string>('UHI_BASE_URL') && this.config.get<string>('UHI_PARTICIPANT_CODE'));
  }

  /**
   * Boundary for ABDM Unified Health Interface discovery and booking. UHI is a
   * network, not a public directory: a lookup requires participant onboarding.
   */
  async discover(): Promise<RegistryLookupResult> {
    if (!this.configured) {
      return {
        status: 'not_configured',
        items: [],
        message: 'UHI discovery is not configured. No network result is claimed.',
      };
    }
    return {
      status: 'unavailable',
      items: [],
      message: 'UHI credentials are present but no participant onboarding is deployed in this environment.',
    };
  }
}
