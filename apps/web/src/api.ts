export const ACTIVE_PROJECT_STORAGE_KEY = 'opensetu-active-project';

export function getActiveProjectId(): string {
  return localStorage.getItem(ACTIVE_PROJECT_STORAGE_KEY) || 'dev_sandbox_01';
}

export function setActiveProjectId(id: string): void {
  localStorage.setItem(ACTIVE_PROJECT_STORAGE_KEY, id);
}

export async function apiFetch<T = unknown>(
  path: string,
  options: RequestInit = {},
): Promise<T> {
  const headers = new Headers(options.headers);
  headers.set('x-opensetu-console', '1');
  headers.set('x-opensetu-workspace-id', getActiveProjectId());
  if (options.body && typeof options.body === 'string' && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }

  const res = await fetch(path, { ...options, headers });
  const text = await res.text();
  let data: unknown = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    data = text;
  }

  if (!res.ok) {
    const errObj = data as { error?: { code?: string; message?: string } } | null;
    const msg = errObj?.error?.message || `HTTP ${res.status}`;
    const code = errObj?.error?.code ? `[${errObj.error.code}] ` : '';
    throw new Error(`${code}${msg}`);
  }

  return data as T;
}
