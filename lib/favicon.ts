import { sendMessage, withTimeout, type ResolvedFaviconResult } from '@/lib/messaging';
import type { Theme } from '@/lib/storage/schema';

const MESSAGE_TIMEOUT_MS = 6_000;
const SAFE_IMAGE_DATA_URL_RE = /^data:image\/[a-z0-9.+-]+;base64,[a-z0-9+/=]+$/i;

const GITHUB_MARK_PATH =
  'M12 .297c-6.63 0-12 5.373-12 12 0 5.303 3.438 9.8 8.205 11.385.6.113.82-.258.82-.577 0-.285-.01-1.04-.015-2.04-3.338.724-4.042-1.61-4.042-1.61C4.422 18.07 3.633 17.7 3.633 17.7c-1.087-.744.084-.729.084-.729 1.205.084 1.838 1.236 1.838 1.236 1.07 1.835 2.809 1.305 3.495.998.108-.776.417-1.305.76-1.605-2.665-.3-5.466-1.332-5.466-5.93 0-1.31.465-2.38 1.235-3.22-.135-.303-.54-1.523.105-3.176 0 0 1.005-.322 3.3 1.23.96-.267 1.98-.399 3-.405 1.02.006 2.04.138 3 .405 2.28-1.552 3.285-1.23 3.285-1.23.645 1.653.24 2.873.12 3.176.765.84 1.23 1.91 1.23 3.22 0 4.61-2.805 5.625-5.475 5.92.42.36.81 1.096.81 2.22 0 1.606-.015 2.896-.015 3.286 0 .315.21.69.825.57C20.565 22.092 24 17.592 24 12.297c0-6.627-5.373-12-12-12';

function createSvgDataUrl(fill: string, path: string): string {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none"><path fill="${fill}" d="${path}"/></svg>`;
  return `data:image/svg+xml;base64,${btoa(svg)}`;
}

const GITHUB_LIGHT_BG_ICON = createSvgDataUrl('#24292F', GITHUB_MARK_PATH);
const GITHUB_DARK_BG_ICON = createSvgDataUrl('#FFFFFF', GITHUB_MARK_PATH);

const clientResolvedCache = new Map<string, ResolvedFaviconResult>();
const clientInFlight = new Map<string, Promise<ResolvedFaviconResult | null>>();

export function isSafeFaviconDataUrl(src: unknown): src is string {
  return typeof src === 'string' && SAFE_IMAGE_DATA_URL_RE.test(src);
}

function normalizeHttpPageUrl(pageUrl: string): URL | null {
  try {
    const parsed = new URL(pageUrl);
    if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
      return parsed;
    }
  } catch {
    // Invalid URL
  }
  return null;
}

function isGitHubHostname(hostname: string): boolean {
  const normalized = hostname.toLowerCase();
  return normalized === 'github.com' || normalized.endsWith('.github.com');
}

export function getBundledSiteFavicon(pageUrl: string, theme: Theme = 'light'): string | null {
  const parsed = normalizeHttpPageUrl(pageUrl);
  if (!parsed) return null;
  if (isGitHubHostname(parsed.hostname)) {
    return theme === 'dark' ? GITHUB_DARK_BG_ICON : GITHUB_LIGHT_BG_ICON;
  }
  return null;
}

export function getCachedSiteFavicon(
  pageUrl: string,
  theme: Theme = 'light',
): ResolvedFaviconResult | null {
  const parsed = normalizeHttpPageUrl(pageUrl);
  if (!parsed) return { kind: 'none', src: null };
  const bundled = getBundledSiteFavicon(parsed.href, theme);
  if (bundled) return { kind: 'data', src: bundled };
  return clientResolvedCache.get(parsed.origin) ?? null;
}

/**
 * Content-script / UI helper that requests background favicon resolution
 * with in-memory deduplication and caching. Returns `null` if background
 * messaging is unavailable (e.g. non-background test environments).
 */
export async function resolveSiteFavicon(
  pageUrl: string,
  size = 32,
  theme: Theme = 'light',
): Promise<ResolvedFaviconResult | null> {
  const parsed = normalizeHttpPageUrl(pageUrl);
  if (!parsed) return { kind: 'none', src: null };

  const bundled = getBundledSiteFavicon(parsed.href, theme);
  if (bundled) return { kind: 'data', src: bundled };

  const key = parsed.origin;
  const cached = clientResolvedCache.get(key);
  if (cached) return cached;

  const pending = clientInFlight.get(key);
  if (pending) return pending;

  const task = (async (): Promise<ResolvedFaviconResult | null> => {
    try {
      const result = await withTimeout(
        sendMessage('resolveFavicon', { url: parsed.href, size }),
        MESSAGE_TIMEOUT_MS,
      );
      if (result?.kind === 'data' && isSafeFaviconDataUrl(result.src)) {
        const safe: ResolvedFaviconResult = { kind: 'data', src: result.src };
        clientResolvedCache.set(key, safe);
        return safe;
      }
      if (result?.kind === 'none') {
        return { kind: 'none', src: null };
      }
      return null;
    } catch {
      return null;
    } finally {
      clientInFlight.delete(key);
    }
  })();

  clientInFlight.set(key, task);
  return task;
}

export function resetFaviconCacheForTesting(): void {
  clientResolvedCache.clear();
  clientInFlight.clear();
}
