import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { RegistryLookupResult } from './doctor-source.types';

@Injectable()
export class HprAdapter {
  constructor(private readonly config: ConfigService) {}

  get configured(): boolean {
    return !!(this.config.get<string>('HPR_BASE_URL') && this.config.get<string>('HPR_CLIENT_ID'));
  }

  /**
   * Boundary for ABDM Healthcare Professional Registry enrichment. No request is
   * attempted without issued credentials, and no registry claim is fabricated.
   */
  async lookup(): Promise<RegistryLookupResult> {
    if (!this.configured) {
      return {
        status: 'not_configured',
        items: [],
        message: 'HPR enrichment is not configured. No registry result is claimed.',
      };
    }
    return {
      status: 'unavailable',
      items: [],
      message: 'HPR credentials are present but no credentialed mapping is deployed in this environment.',
    };
  }
}
