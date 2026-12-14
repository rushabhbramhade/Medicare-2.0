import { Injectable } from '@nestjs/common';

@Injectable()
export class NmrAdapter {
  /**
   * The NMC National Medical Register is a manual reviewer source. This adapter
   * deliberately has no scrape or fetch method; a reviewer records the source and
   * reference after checking the official portal.
   */
  readonly mode = 'manual_review' as const;
}
