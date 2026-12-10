import { env } from '@/config/env';

/**
 * Resuelve rutas relativas de archivos subidos en el backend (/uploads/...)
 * usando el origen configurado en VITE_API_BASE_URL (ej. https://pieles-api.cuadrambc.com).
 */
export function resolveAssetUrl(url?: string | null): string | null {
  if (!url) return null;
  if (
    url.startsWith('http://') ||
    url.startsWith('https://') ||
    url.startsWith('blob:') ||
    url.startsWith('data:')
  ) {
    return url;
  }

  if (url.startsWith('/uploads/') && (env.API_BASE_URL.startsWith('http://') || env.API_BASE_URL.startsWith('https://'))) {
    try {
      const origin = new URL(env.API_BASE_URL).origin;
      return `${origin}${url}`;
    } catch {
      return url;
    }
  }

  return url;
}
