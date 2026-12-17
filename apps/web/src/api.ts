export async function apiFetch<T = unknown>(
  path: string,
  options: RequestInit = {},
): Promise<T> {
  const headers = new Headers(options.headers);
  headers.set('x-opensetu-console', '1');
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
