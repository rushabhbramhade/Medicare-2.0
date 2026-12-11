import { randomUUID } from 'crypto';
import {
  BadRequestException,
  Injectable,
  Logger,
  NotFoundException,
  PayloadTooLargeException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { SupabaseService } from '../common/supabase.service';
import { AuthenticatedUser } from '../common/types';

export interface DocumentView {
  id: string;
  name: string;
  label: string;
  size: number;
  mimeType: string;
  createdAt: string | null;
  path: string;
}

const ALLOWED_MIME = new Set([
  'application/pdf',
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/heic',
  'text/plain',
]);

@Injectable()
export class VaultService {
  private readonly logger = new Logger(VaultService.name);
  private readonly maxBytes: number;

  constructor(
    private readonly supabase: SupabaseService,
    private readonly config: ConfigService,
  ) {
    this.maxBytes = Number(this.config.get<string>('VAULT_MAX_BYTES') || 26_214_400);
  }

  async upload(user: AuthenticatedUser, file: Express.Multer.File | undefined, label?: string): Promise<DocumentView> {
    if (!file || !file.buffer?.length) {
      throw new BadRequestException('No file was provided.');
    }
    if (file.size > this.maxBytes) {
      throw new PayloadTooLargeException(`File exceeds the ${Math.round(this.maxBytes / 1048576)} MB limit.`);
    }

    const detected = this.detectMime(file.buffer);
    const declared = (file.mimetype || '').toLowerCase();
    const mimeType = detected || declared;

    if (!ALLOWED_MIME.has(mimeType)) {
      throw new BadRequestException('Unsupported file type. Upload a PDF, JPG, PNG, WEBP, HEIC or TXT file.');
    }
    if (detected && declared && detected !== declared && declared !== 'application/octet-stream') {
      throw new BadRequestException('The file content does not match its declared type.');
    }

    const docId = randomUUID();
    const safeLabel = this.sanitize(label || 'document') || 'document';
    const safeName = this.sanitize(file.originalname) || `file-${docId}`;
    const objectName = `${docId}__${safeLabel}__${safeName}`;
    const path = `${user.id}/${objectName}`;

    const { error } = await this.supabase.admin.storage.from(this.supabase.bucket).upload(path, file.buffer, {
      contentType: mimeType,
      upsert: false,
      cacheControl: '3600',
      metadata: { originalFilename: file.originalname, label: label || '', ownerId: user.id },
    });

    if (error) {
      this.logger.error(`Vault upload failed for ${user.id}: ${error.message}`);
      throw new ServiceUnavailableException('The document could not be stored. Please try again.');
    }

    // Best-effort metadata row for deployments that applied the SQL migration.
    void this.supabase.admin
      .from('medical_documents')
      .insert({
        id: docId,
        owner_id: user.id,
        original_filename: file.originalname,
        storage_path: path,
        mime_type: mimeType,
        file_size: file.size,
        document_label: label || null,
      })
      .then(({ error: dbError }) => {
        if (dbError) this.logger.debug(`medical_documents insert skipped: ${dbError.message}`);
      });

    return {
      id: docId,
      name: file.originalname,
      label: label || 'Document',
      size: file.size,
      mimeType,
      createdAt: new Date().toISOString(),
      path,
    };
  }

  async list(user: AuthenticatedUser): Promise<{ documents: DocumentView[]; count: number }> {
    const { data, error } = await this.supabase.admin.storage.from(this.supabase.bucket).list(user.id, {
      limit: 200,
      sortBy: { column: 'created_at', order: 'desc' },
    });

    if (error) {
      this.logger.error(`Vault list failed for ${user.id}: ${error.message}`);
      throw new ServiceUnavailableException('Your documents could not be loaded. Please try again.');
    }

    const documents = (data ?? [])
      .filter((object) => object.name && !object.name.endsWith('/'))
      .map((object) => this.toView(user.id, object))
      .filter((doc): doc is DocumentView => Boolean(doc));

    return { documents, count: documents.length };
  }

  async createAccessUrl(
    user: AuthenticatedUser,
    documentId: string,
    download: boolean,
  ): Promise<{ url: string; expiresIn: number; filename: string; mimeType: string }> {
    const object = await this.findOwnedObject(user, documentId);

    const options = download ? { download: object.originalFilename } : undefined;
    const { data, error } = await this.supabase.admin.storage
      .from(this.supabase.bucket)
      .createSignedUrl(object.path, 60, options);

    if (error || !data?.signedUrl) {
      this.logger.error(`Signed URL failed for ${user.id}: ${error?.message}`);
      throw new ServiceUnavailableException('A secure link could not be created. Please try again.');
    }

    return {
      url: data.signedUrl,
      expiresIn: 60,
      filename: object.originalFilename,
      mimeType: object.mimeType,
    };
  }

  async remove(user: AuthenticatedUser, documentId: string): Promise<{ deleted: boolean; id: string }> {
    const object = await this.findOwnedObject(user, documentId);

    const { error } = await this.supabase.admin.storage.from(this.supabase.bucket).remove([object.path]);
    if (error) {
      this.logger.error(`Vault delete failed for ${user.id}: ${error.message}`);
      throw new ServiceUnavailableException('The document could not be deleted. Please try again.');
    }

    void this.supabase.admin
      .from('medical_documents')
      .delete()
      .eq('id', documentId)
      .eq('owner_id', user.id)
      .then(() => undefined);

    return { deleted: true, id: documentId };
  }

  private async findOwnedObject(
    user: AuthenticatedUser,
    documentId: string,
  ): Promise<{ path: string; originalFilename: string; mimeType: string }> {
    const { data, error } = await this.supabase.admin.storage.from(this.supabase.bucket).list(user.id, { limit: 200 });
    if (error) {
      throw new ServiceUnavailableException('Your documents could not be read. Please try again.');
    }
    const object = (data ?? []).find((item) => item.name.startsWith(`${documentId}__`));
    if (!object) {
      throw new NotFoundException('Document not found.');
    }
    const parsed = this.parseObjectName(object.name);
    return {
      path: `${user.id}/${object.name}`,
      originalFilename: parsed.originalFilename,
      mimeType: (object.metadata?.mimetype as string) || 'application/octet-stream',
    };
  }

  private toView(userId: string, object: any): DocumentView | null {
    const parsed = this.parseObjectName(object.name);
    if (!parsed.docId) return null;
    return {
      id: parsed.docId,
      name: parsed.originalFilename,
      label: parsed.label,
      size: Number(object.metadata?.size ?? 0),
      mimeType: (object.metadata?.mimetype as string) || 'application/octet-stream',
      createdAt: object.created_at ?? null,
      path: `${userId}/${object.name}`,
    };
  }

  private parseObjectName(name: string): { docId: string; label: string; originalFilename: string } {
    const parts = name.split('__');
    const docId = parts[0] ?? '';
    const label = parts[1] ? parts[1].replace(/_/g, ' ') : 'Document';
    const originalFilename = parts.slice(2).join('__') || name;
    return { docId, label, originalFilename };
  }

  private sanitize(value: string): string {
    return (value || '')
      .normalize('NFKD')
      .replace(/[^\w.\-]+/g, '_')
      .replace(/_+/g, '_')
      .replace(/^[_.]+|[_.]+$/g, '')
      .slice(0, 120);
  }

  private detectMime(buffer: Buffer): string | null {
    if (buffer.length >= 4 && buffer.subarray(0, 4).toString('latin1') === '%PDF') return 'application/pdf';
    if (buffer.length >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) return 'image/jpeg';
    if (buffer.length >= 8 && buffer[0] === 0x89 && buffer.subarray(1, 4).toString('latin1') === 'PNG') return 'image/png';
    if (
      buffer.length >= 12 &&
      buffer.subarray(0, 4).toString('latin1') === 'RIFF' &&
      buffer.subarray(8, 12).toString('latin1') === 'WEBP'
    ) {
      return 'image/webp';
    }
    if (buffer.length >= 12 && buffer.subarray(4, 8).toString('latin1') === 'ftyp') {
      const brand = buffer.subarray(8, 12).toString('latin1');
      if (['heic', 'heix', 'hevc', 'mif1', 'msf1'].includes(brand)) return 'image/heic';
    }
    return null;
  }
}
