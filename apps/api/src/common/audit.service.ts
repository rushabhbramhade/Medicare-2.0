import { Injectable } from '@nestjs/common';
import { randomUUID } from 'crypto';
import { JsonStoreService } from './json-store.service';

export interface AuditEntry {
  id: string;
  actorId: string | null;
  action: string;
  entityType: string;
  entityId: string;
  metadata: Record<string, unknown>;
  createdAt: string;
}

@Injectable()
export class AuditService {
  constructor(private readonly store: JsonStoreService) {}

  async record(
    actorId: string | null,
    action: string,
    entityType: string,
    entityId: string,
    metadata: Record<string, unknown> = {},
  ): Promise<void> {
    const entry: AuditEntry = {
      id: randomUUID(),
      actorId,
      action,
      entityType,
      entityId,
      metadata,
      createdAt: new Date().toISOString(),
    };
    await this.store.append('audit-log', entry, 2000);
  }

  async list(limit = 100): Promise<AuditEntry[]> {
    const entries = await this.store.read<AuditEntry[]>('audit-log', []);
    return entries.slice(-limit).reverse();
  }
}
