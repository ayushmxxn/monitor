import { useEffect, useState } from 'react';
import { Globe } from 'lucide-react';
import {
  getBundledSiteFavicon,
  getCachedSiteFavicon,
  isSafeFaviconDataUrl,
  resolveSiteFavicon,
} from '@/lib/favicon';
import type { ResolvedFaviconResult } from '@/lib/messaging';
import type { Theme } from '@/lib/storage/schema';
import { cn } from '@/lib/utils';

interface FaviconProps {
  url: string;
  size?: number;
  className?: string;
  theme?: Theme;
}

let cachedTheme: Theme = 'light';

function hasExtensionStorage(): boolean {
  try {
    const g = globalThis as { chrome?: typeof chrome; browser?: typeof browser };
    return Boolean(g.chrome?.storage?.local || g.browser?.storage?.local);
  } catch {
    return false;
  }
}

function useFaviconTheme(enabled: boolean, explicitTheme?: Theme): Theme {
  const [storedTheme, setStoredTheme] = useState<Theme>(cachedTheme);

  useEffect(() => {
    if (explicitTheme || !enabled || !hasExtensionStorage()) return;

    let cancelled = false;
    let unwatch: (() => void) | undefined;

    void import('@/lib/storage/items')
      .then(({ settingsItem }) => {
        if (cancelled) return;
        void settingsItem
          .getValue()
          .then((settings) => {
            if (cancelled) return;
            const next: Theme = settings?.theme === 'dark' ? 'dark' : 'light';
            cachedTheme = next;
            setStoredTheme(next);
          })
          .catch(() => {});

        try {
          unwatch = settingsItem.watch((settings) => {
            const next: Theme = settings?.theme === 'dark' ? 'dark' : 'light';
            cachedTheme = next;
            if (!cancelled) setStoredTheme(next);
          });
        } catch {
          // Ignore unavailable or invalidated storage watch
        }
      })
      .catch(() => {});

    return () => {
      cancelled = true;
      try {
        unwatch?.();
      } catch {
        // Ignore invalidated context on unmount
      }
    };
  }, [enabled, explicitTheme]);

  return explicitTheme ?? storedTheme;
}

function isHttpUrl(url: string): boolean {
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

/**
 * A site's favicon, sized for inline use next to a monitor's name.
 * Resolves via the background worker (Chrome's local `_favicon/` cache
 * first, then direct same-origin retrieval cached locally) so content
 * scripts render a safe data URL without triggering cross-frame
 * `chrome-extension://` load warnings, using a generic globe glyph
 * only as a last resort.
 */
export function Favicon({ url, size = 14, className, theme }: FaviconProps) {
  const validHttp = isHttpUrl(url);
  const isBundled = validHttp && getBundledSiteFavicon(url) !== null;
  const effectiveTheme = useFaviconTheme(isBundled, theme);
  const bundledSrc = validHttp ? getBundledSiteFavicon(url, effectiveTheme) : null;
  const cached = validHttp && !bundledSrc ? getCachedSiteFavicon(url, effectiveTheme) : null;
  const [resolved, setResolved] = useState<(ResolvedFaviconResult & { forUrl: string }) | null>(() =>
    cached ? { forUrl: url, ...cached } : null,
  );
  const [failedSrc, setFailedSrc] = useState<string | null>(null);

  useEffect(() => {
    if (!validHttp || bundledSrc) return;
    const hit = getCachedSiteFavicon(url, effectiveTheme);
    if (hit) {
      setResolved({ forUrl: url, ...hit });
      return;
    }
    let cancelled = false;
    void resolveSiteFavicon(url, Math.max(32, size * 2), effectiveTheme).then((result) => {
      if (!cancelled && result) {
        setResolved({ forUrl: url, ...result });
      }
    });
    return () => {
      cancelled = true;
    };
  }, [url, size, validHttp, bundledSrc, effectiveTheme]);

  const active = bundledSrc ? null : resolved?.forUrl === url ? resolved : cached;
  const resolvedSrc =
    validHttp &&
    active &&
    active.kind === 'data' &&
    isSafeFaviconDataUrl(active.src)
      ? active.src
      : null;
  const candidateSrc = bundledSrc ?? resolvedSrc;
  const src = candidateSrc && failedSrc !== candidateSrc ? candidateSrc : null;

  if (!src) {
    return (
      <Globe
        className={cn('shrink-0 text-muted-foreground', className)}
        style={{ width: size, height: size }}
        aria-hidden
      />
    );
  }

  return (
    <img
      key={`${url}-${src}`}
      src={src}
      alt=""
      width={size}
      height={size}
      className={cn('shrink-0 rounded-[3px] object-contain', className)}
      style={{ width: size, height: size }}
      onError={() => setFailedSrc(src)}
    />
  );
}
