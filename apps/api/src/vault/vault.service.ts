import { randomUUID } from 'crypto';
import {
  BadRequestException,
  HttpException,
  Injectable,
  Logger,
  NotFoundException,
  PayloadTooLargeException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { SupabaseService } from '../common/supabase.service';
import { AuthenticatedUser } from '../common/types';
import { AnalyzeDocumentDto } from './vault.dto';

export interface DocumentView {
  id: string;
  name: string;
  label: string;
  size: number;
  mimeType: string;
  createdAt: string | null;
  path: string;
}

export interface VaultAnalysisResult {
  status: 'completed' | 'partial' | 'unavailable' | 'failed';
  documentType: string;
  contextSummary: string;
  overview: string[];
  findingsNote: string;
  findings: Array<{
    finding: string;
    documentValue: string;
    plainLanguageExplanation: string;
    sourcePage?: number;
    confidence?: 'high' | 'medium' | 'low';
  }>;
  safetyContext: string[];
  extractionNotes: {
    method: string;
    pagesProcessed?: number;
    warnings: string[];
    ocrConfidence?: number;
    charactersExtracted: number;
  };
  disclaimer: string;
  provider: string;
  model: string;
  message?: string | null;
  analysisId?: string;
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
  private readonly analysisBucket = 'medical-analyses-private';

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

    await this.deleteAnalysesFromStorage(user, documentId);
    const { error: rowError } = await this.supabase.admin
      .from('medical_documents')
      .delete()
      .eq('id', documentId)
      .eq('owner_id', user.id);
    if (rowError) {
      this.logger.warn(`Vault metadata delete failed for ${user.id}: ${rowError.message}`);
    }

    return { deleted: true, id: documentId };
  }

  async analyze(
    user: AuthenticatedUser,
    documentId: string,
    dto: AnalyzeDocumentDto,
  ): Promise<VaultAnalysisResult> {
    if (!dto.consent) {
      throw new BadRequestException('Explicit consent is required before a document is sent to the AI provider.');
    }

    const baseUrl = this.aiBaseUrl;
    const token = this.internalToken;
    if (!baseUrl || !token) {
      throw new ServiceUnavailableException('The Vault AI Analyzer is not configured.');
    }

    const object = await this.findOwnedObject(user, documentId);
    const { data: blob, error } = await this.supabase.admin.storage
      .from(this.supabase.bucket)
      .download(object.path);
    if (error || !blob) {
      this.logger.error(`Vault download for analysis failed for ${user.id}: ${error?.message}`);
      throw new ServiceUnavailableException('The document could not be read for analysis. Please try again.');
    }

    const bytes = Buffer.from(await blob.arrayBuffer());
    if (bytes.length > this.maxBytes) {
      throw new PayloadTooLargeException(`File exceeds the ${Math.round(this.maxBytes / 1048576)} MB limit.`);
    }

    const form = new FormData();
    form.append('file', new Blob([bytes], { type: object.mimeType }), object.originalFilename);
    form.append('filename', object.originalFilename);
    form.append('mime_type', object.mimeType);
    form.append('language', 'en');
    form.append('analysis_mode', dto.analysisMode ?? 'text');

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 120_000);
    try {
      const res = await fetch(`${baseUrl}/vault/analyze`, {
        method: 'POST',
        headers: { 'x-internal-token': token },
        body: form,
        signal: controller.signal,
      });
      const data = (await res.json().catch(() => ({}))) as VaultAnalysisResult & { detail?: string };
      if (!res.ok) {
        const message =
          data?.detail ||
          (data as unknown as { error?: { message?: string } })?.error?.message ||
          'The AI analyzer could not process this document.';
        const status =
          res.status === 413
            ? 413
            : res.status === 422
              ? 422
              : res.status === 429
                ? 429
                : res.status === 503
                  ? 503
                  : 502;
        throw new HttpException({ message }, status);
      }

      const analysisId = await this.persistAnalysis(user, documentId, data);
      return analysisId ? { ...data, analysisId } : data;
    } catch (err) {
      if (err instanceof HttpException) throw err;
      this.logger.warn(`Vault analysis failed for ${user.id}: ${(err as Error).message}`);
      throw new ServiceUnavailableException('The AI analyzer is temporarily unavailable. Please try again.');
    } finally {
      clearTimeout(timer);
    }
  }

  async analyzerStatus(): Promise<Record<string, unknown>> {
    const fallback = {
      configured: false,
      provider: 'openrouter',
      model: '',
      modelListed: null,
      visionConfigured: false,
      ocrAvailable: false,
      message: 'The Vault AI Analyzer is not configured.',
    };
    if (!this.aiBaseUrl || !this.internalToken) return fallback;

    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 10_000);
      const res = await fetch(`${this.aiBaseUrl}/vault/analyzer/status`, {
        headers: { 'x-internal-token': this.internalToken },
        signal: controller.signal,
      });
      clearTimeout(timer);
      if (!res.ok) return fallback;
      return (await res.json()) as Record<string, unknown>;
    } catch {
      return fallback;
    }
  }

  async listAnalyses(user: AuthenticatedUser, documentId: string) {
    await this.findOwnedObject(user, documentId);

    const { data, error } = await this.supabase.admin
      .from('document_analyses')
      .select('id, document_id, provider, model, status, result_json, extraction_metadata, created_at')
      .eq('owner_id', user.id)
      .eq('document_id', documentId)
      .order('created_at', { ascending: false })
      .limit(10);

    const stored = await this.listAnalysesFromStorage(user, documentId);
    const merged = [
      ...((error ? [] : data) ?? []),
      ...stored.items,
    ] as Array<Record<string, unknown>>;

    const seen = new Set<string>();
    const analyses = merged
      .filter((row) => {
        const id = String(row.id ?? '');
        if (!id || seen.has(id)) return false;
        seen.add(id);
        return true;
      })
      .sort((a, b) => String(b.created_at ?? '').localeCompare(String(a.created_at ?? '')))
      .slice(0, 10);

    if (analyses.length) {
      return { analyses, available: true, source: error ? 'storage' : 'database' };
    }
    if (!error || stored.available) {
      return { analyses: [], available: true, source: error ? 'storage' : 'database' };
    }

    this.logger.debug(`document_analyses read skipped: ${error.message}`);
    return { analyses: [], available: false };
  }

  private async persistAnalysis(
    user: AuthenticatedUser,
    documentId: string,
    result: VaultAnalysisResult,
  ): Promise<string | undefined> {
    try {
      const id = randomUUID();
      const { error } = await this.supabase.admin.from('document_analyses').insert({
        id,
        owner_id: user.id,
        document_id: documentId,
        provider: result.provider || 'openrouter',
        model: result.model || '',
        status: result.status,
        result_json: result,
        extraction_metadata: result.extractionNotes ?? {},
      });
      if (error) {
        this.logger.debug(`document_analyses insert skipped: ${error.message}`);
        return this.saveAnalysisToStorage(user, documentId, result);
      }
      return id;
    } catch (err) {
      this.logger.debug(`document_analyses insert failed: ${(err as Error).message}`);
      return this.saveAnalysisToStorage(user, documentId, result);
    }
  }

  private async saveAnalysisToStorage(
    user: AuthenticatedUser,
    documentId: string,
    result: VaultAnalysisResult,
  ): Promise<string | undefined> {
    try {
      const id = randomUUID();
      const path = `${user.id}/${documentId}/${Date.now()}-${id}.json`;
      const payload = {
        id,
        document_id: documentId,
        provider: result.provider || 'openrouter',
        model: result.model || '',
        status: result.status,
        result_json: result,
        extraction_metadata: result.extractionNotes ?? {},
        created_at: new Date().toISOString(),
      };
      const { error } = await this.supabase.admin.storage
        .from(this.analysisBucket)
        .upload(path, Buffer.from(JSON.stringify(payload)), {
          contentType: 'application/json',
          upsert: false,
          cacheControl: '60',
        });
      if (error) {
        this.logger.debug(`analysis storage save skipped: ${error.message}`);
        return undefined;
      }
      return id;
    } catch (err) {
      this.logger.debug(`analysis storage save failed: ${(err as Error).message}`);
      return undefined;
    }
  }

  private async listAnalysesFromStorage(
    user: AuthenticatedUser,
    documentId: string,
  ): Promise<{ items: Array<Record<string, unknown>>; available: boolean }> {
    try {
      const prefix = `${user.id}/${documentId}`;
      const { data, error } = await this.supabase.admin.storage.from(this.analysisBucket).list(prefix, { limit: 20 });
      if (error) return { items: [], available: false };
      if (!data?.length) return { items: [], available: true };

      const rows = await Promise.all(
        data
          .filter((object) => object.name.endsWith('.json'))
          .map(async (object) => {
            const { data: blob, error: downloadError } = await this.supabase.admin.storage
              .from(this.analysisBucket)
              .download(`${prefix}/${object.name}`);
            if (downloadError || !blob) return null;
            try {
              const parsed = JSON.parse(
                Buffer.from(await blob.arrayBuffer()).toString('utf8'),
              ) as Record<string, unknown>;
              return {
                id: parsed.id ?? object.name,
                document_id: documentId,
                provider: parsed.provider ?? 'openrouter',
                model: parsed.model ?? '',
                status: parsed.status ?? 'completed',
                result_json: parsed.result_json ?? parsed,
                extraction_metadata: parsed.extraction_metadata ?? {},
                created_at: parsed.created_at ?? object.created_at ?? null,
              };
            } catch {
              return null;
            }
          }),
      );

      const cleaned = rows.filter((row) => row !== null) as Array<Record<string, unknown>>;
      return {
        items: cleaned.sort((a, b) => String(b.created_at ?? '').localeCompare(String(a.created_at ?? ''))),
        available: true,
      };
    } catch (err) {
      this.logger.debug(`analysis storage read failed: ${(err as Error).message}`);
      return { items: [], available: false };
    }
  }

  private async deleteAnalysesFromStorage(user: AuthenticatedUser, documentId: string): Promise<void> {
    try {
      const prefix = `${user.id}/${documentId}`;
      const { data, error } = await this.supabase.admin.storage.from(this.analysisBucket).list(prefix, { limit: 100 });
      if (error || !data?.length) return;
      const paths = data
        .filter((object) => object.name.endsWith('.json'))
        .map((object) => `${prefix}/${object.name}`);
      if (paths.length) {
        await this.supabase.admin.storage.from(this.analysisBucket).remove(paths);
      }
    } catch (err) {
      this.logger.debug(`analysis storage delete failed: ${(err as Error).message}`);
    }
  }

  private get aiBaseUrl(): string {
    return (this.config.get<string>('AI_SERVICE_URL') || '').replace(/\/$/, '');
  }

  private get internalToken(): string {
    return this.config.get<string>('INTERNAL_SERVICE_TOKEN') || '';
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
