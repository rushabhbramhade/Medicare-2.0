import { createClient } from './supabase/client';

export class ApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly code?: string,
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

const base = () => process.env.NEXT_PUBLIC_API_BASE || '/backend';

async function authHeaders(): Promise<Record<string, string>> {
  const supabase = createClient();
  const { data } = await supabase.auth.getSession();
  const token = data.session?.access_token;
  return token ? { Authorization: `Bearer ${token}` } : {};
}

function messageFromBody(data: any): { message: string; code?: string } {
  if (!data) return { message: 'Something went wrong. Please try again.' };
  const message = Array.isArray(data.message)
    ? data.message.join(', ')
    : typeof data.message === 'string'
      ? data.message
      : data.error?.message;
  return { message: message || 'Something went wrong. Please try again.', code: data.code || data.error?.code };
}

export async function apiFetch<T>(path: string, init: RequestInit = {}): Promise<T> {
  const headers = new Headers(init.headers);
  if (!(init.body instanceof FormData) && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }
  for (const [key, value] of Object.entries(await authHeaders())) {
    headers.set(key, value);
  }

  const res = await fetch(`${base()}${path}`, { ...init, headers });
  if (!res.ok) {
    const data = await res.json().catch(() => null);
    const { message, code } = messageFromBody(data);
    throw new ApiError(message, res.status, code);
  }
  return res.json() as Promise<T>;
}

export async function apiUpload<T>(
  path: string,
  formData: FormData,
  onProgress?: (percent: number) => void,
): Promise<T> {
  const headers = await authHeaders();
  return new Promise<T>((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('POST', `${base()}${path}`);
    for (const [key, value] of Object.entries(headers)) {
      xhr.setRequestHeader(key, value);
    }
    xhr.upload.onprogress = (event) => {
      if (event.lengthComputable && onProgress) {
        onProgress(Math.round((event.loaded / event.total) * 100));
      }
    };
    xhr.onload = () => {
      let data: any = null;
      try {
        data = JSON.parse(xhr.responseText);
      } catch {
        data = null;
      }
      if (xhr.status >= 200 && xhr.status < 300) {
        resolve(data as T);
        return;
      }
      const { message, code } = messageFromBody(data);
      reject(new ApiError(message, xhr.status, code));
    };
    xhr.onerror = () => reject(new ApiError('Network error during upload. Please try again.', 0));
    xhr.send(formData);
  });
}
