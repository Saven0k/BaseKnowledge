import { QueryClient } from '@tanstack/react-query';
export const queryClient = new QueryClient({ defaultOptions: { queries: { staleTime: 60_000, retry: 1, refetchOnWindowFocus: false } } });
export class ApiError extends Error {
  constructor(message: string, public status: number) { super(message); }
}
let refreshPromise: Promise<Response> | null = null;
async function refreshSession(): Promise<Response> {
  const renew = async () => {
    const session = await fetch('/api/auth/me', { credentials: 'include' });
    return session.ok ? session : fetch('/api/auth/refresh', { method: 'POST', credentials: 'include' });
  };
  return navigator.locks ? navigator.locks.request('opora-auth-refresh', renew) : renew();
}
export async function api<T>(path: string, options: RequestInit = {}, refreshed = false): Promise<T> {
  const response = await fetch(`/api${path}`, {
    ...options, credentials: 'include', headers: { ...(options.body && !(options.body instanceof FormData) ? { 'Content-Type': 'application/json' } : {}), ...options.headers },
  });
  if ((response.status === 401 || response.headers.get('X-Session-Expired') === '1') && !['/auth/login', '/auth/refresh', '/auth/logout'].includes(path) && !refreshed) {
    refreshPromise ??= refreshSession().finally(() => { refreshPromise = null; });
    const renewed = await refreshPromise;
    if (renewed.ok) {
      const session = await renewed.clone().json();
      if (session.user) queryClient.setQueryData(['auth'], session.user);
      return api<T>(path, options, true);
    }
    queryClient.setQueryData(['auth'], null);
  }
  if (response.status === 204) return undefined as T;
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new ApiError(data.error || data.message || 'Не удалось выполнить запрос. Попробуйте еще раз.', response.status);
  return data as T;
}
export function json(method: string, body: unknown): RequestInit { return { method, body: JSON.stringify(body) }; }
