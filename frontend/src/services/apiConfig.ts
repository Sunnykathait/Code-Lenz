const RAW_API_BASE =
  (import.meta as unknown as { env?: Record<string, string | undefined> }).env
    ?.VITE_API_BASE_URL ?? '';

const NORMALIZED_API_BASE = RAW_API_BASE.replace(/\/+$/, '');

/**
 * Build an API URL, supporting both same-origin reverse-proxy (`/api/...`)
 * and split-origin deployment (`VITE_API_BASE_URL=https://api.example.com`).
 */
export function buildApiUrl(path: string): string {
  const normalizedPath = path.startsWith('/') ? path : `/${path}`;
  return `${NORMALIZED_API_BASE}${normalizedPath}`;
}
