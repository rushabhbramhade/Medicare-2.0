import { Injectable } from '@nestjs/common';
import { promises as fs } from 'fs';
import * as path from 'path';

/**
 * Small durable JSON store for demo/self-hosted deployments. Production uses
 * the SQL schema in supabase/migrations/0003_intelligence_modules.sql; this
 * store keeps the modules usable when the SQL tables are not provisioned.
 */
@Injectable()
export class JsonStoreService {
  private readonly root = process.env.DATA_DIR
    ? path.resolve(process.env.DATA_DIR)
    : path.resolve(__dirname, '..', '..', '.data');
  private readonly locks = new Map<string, Promise<unknown>>();

  private fileFor(key: string): string {
    return path.join(this.root, `${key.replace(/[^a-zA-Z0-9._-]/g, '_')}.json`);
  }

  async read<T>(key: string, fallback: T): Promise<T> {
    try {
      const raw = await fs.readFile(this.fileFor(key), 'utf8');
      return JSON.parse(raw) as T;
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') return structuredClone(fallback);
      throw error;
    }
  }

  async write<T>(key: string, value: T): Promise<void> {
    await fs.mkdir(this.root, { recursive: true });
    const file = this.fileFor(key);
    const temp = `${file}.${process.pid}.${Date.now()}.tmp`;
    await fs.writeFile(temp, JSON.stringify(value, null, 2), 'utf8');
    await fs.rename(temp, file);
  }

  async update<T>(key: string, fallback: T, mutator: (current: T) => T | Promise<T>): Promise<T> {
    const previous = this.locks.get(key) ?? Promise.resolve();
    const run = previous
      .catch(() => undefined)
      .then(async () => {
        const current = await this.read(key, fallback);
        const next = await mutator(current);
        await this.write(key, next);
        return next;
      });
    this.locks.set(key, run);
    try {
      return await run;
    } finally {
      if (this.locks.get(key) === run) this.locks.delete(key);
    }
  }

  async append<T>(key: string, item: T, max = 1000): Promise<T[]> {
    return this.update<T[]>(key, [], (current) => {
      const list = Array.isArray(current) ? current : [];
      return [...list, item].slice(-max);
    });
  }
}
