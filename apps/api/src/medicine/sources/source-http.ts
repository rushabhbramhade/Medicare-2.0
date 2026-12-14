import { ProviderError } from './medicine-source.types';

const DEFAULT_TIMEOUT_MS = 8_000;

export async function fetchJson<T>(
  url: string,
  timeoutMs = DEFAULT_TIMEOUT_MS,
): Promise<{ data: T; headers: Headers; status: number }> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetch(url, {
      headers: { Accept: 'application/json', 'User-Agent': 'MedicareAI/2.0 (+https://medicare.ai)' },
      signal: controller.signal,
    });
    if (response.status === 429) {
      const retryAfter = Number(response.headers.get('retry-after') || 0) || undefined;
      throw new ProviderError('The source is rate-limited.', 'rate_limited', retryAfter);
    }
    if (response.status === 404) {
      throw new ProviderError('No matching source record was returned.', 'no_match');
    }
    if (response.status >= 500) {
      throw new ProviderError('The source is temporarily unavailable.', 'unavailable');
    }
    if (!response.ok) {
      throw new ProviderError(`The source returned HTTP ${response.status}.`, 'unavailable');
    }
    const data = (await response.json()) as T;
    return { data, headers: response.headers, status: response.status };
  } catch (error) {
    if (error instanceof ProviderError) throw error;
    if ((error as Error).name === 'AbortError') {
      throw new ProviderError('The source request timed out.', 'unavailable');
    }
    throw new ProviderError('The source could not be reached.', 'unavailable');
  } finally {
    clearTimeout(timer);
  }
}

export async function fetchText(
  url: string,
  timeoutMs = DEFAULT_TIMEOUT_MS,
  accept = 'text/html,application/xhtml+xml',
): Promise<string> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetch(url, {
      headers: {
        Accept: accept,
        'Accept-Language': 'en-IN,en;q=0.9',
        'Cache-Control': 'no-cache',
        'User-Agent':
          'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120 Safari/537.36 MedicareAI/2.0',
      },
      signal: controller.signal,
    });
    if (response.status === 429) {
      const retryAfter = Number(response.headers.get('retry-after') || 0) || undefined;
      throw new ProviderError('The source is rate-limited.', 'rate_limited', retryAfter);
    }
    if (response.status === 404) {
      throw new ProviderError('No matching source record was returned.', 'no_match');
    }
    if (response.status === 403) {
      throw new ProviderError('The source refused the request.', 'unavailable');
    }
    if (response.status >= 500) {
      throw new ProviderError('The source is temporarily unavailable.', 'unavailable');
    }
    if (!response.ok) {
      throw new ProviderError(`The source returned HTTP ${response.status}.`, 'unavailable');
    }
    return await response.text();
  } catch (error) {
    if (error instanceof ProviderError) throw error;
    if ((error as Error).name === 'AbortError') {
      throw new ProviderError('The source request timed out.', 'unavailable');
    }
    throw new ProviderError('The source could not be reached.', 'unavailable');
  } finally {
    clearTimeout(timer);
  }
}

export function isoDate(value: string | null | undefined): string | null {
  if (!value) return null;
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? null : parsed.toISOString();
}

export function cleanText(value: unknown, max = 1200): string {
  const raw = Array.isArray(value) ? value.join(' ') : typeof value === 'string' ? value : '';
  return raw
    .replace(/<[^>]*>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, max);
}

export function firstString(value: unknown): string | null {
  if (Array.isArray(value)) {
    const found = value.find((item) => typeof item === 'string' && item.trim());
    return typeof found === 'string' ? found.trim() : null;
  }
  return typeof value === 'string' && value.trim() ? value.trim() : null;
}

export function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
