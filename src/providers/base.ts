import type { RawDeal } from '../types/deal.js';
import type { Locale, SteamRegion } from '../types/settings.js';
import type { DealsRepo } from '../database/dealsRepo.js';
import type { ProviderName } from '../config/env.js';

export interface ProviderContext {
  locale: Locale;
  steamRegion: SteamRegion;
  dealsRepo?: DealsRepo;
  itadApiKey?: string;
  now?: Date;
  signal?: AbortSignal;
  fetchFn?: typeof fetch;
}

export interface DealProvider {
  readonly name: ProviderName;
  fetchDeals(ctx: ProviderContext): Promise<RawDeal[]>;
}

const DEFAULT_USER_AGENT =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/128.0.0.0 Safari/537.36 FreeGameAlertDS/1.0';

export interface HttpOptions {
  timeoutMs?: number;
  headers?: Record<string, string>;
  retries?: number;
  signal?: AbortSignal;
  fetchFn?: typeof fetch;
}

function combineSignals(
  timeoutMs: number,
  outer?: AbortSignal,
): { signal: AbortSignal; cleanup: () => void } {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(new Error(`Request timeout after ${timeoutMs}ms`)), timeoutMs);

  const onAbort = () => controller.abort(outer?.reason);
  if (outer) {
    if (outer.aborted) {
      controller.abort(outer.reason);
    } else {
      outer.addEventListener('abort', onAbort, { once: true });
    }
  }

  return {
    signal: controller.signal,
    cleanup: () => {
      clearTimeout(timer);
      if (outer) outer.removeEventListener('abort', onAbort);
    },
  };
}

export async function fetchText(
  url: string,
  options: HttpOptions = {},
): Promise<string> {
  const {
    timeoutMs = 12_000,
    headers = {},
    retries = 1,
    signal: outerSignal,
    fetchFn = fetch,
  } = options;

  let lastErr: unknown;
  for (let attempt = 0; attempt <= retries; attempt++) {
    const { signal, cleanup } = combineSignals(timeoutMs, outerSignal);
    try {
      const res = await fetchFn(url, {
        method: 'GET',
        headers: {
          'User-Agent': DEFAULT_USER_AGENT,
          Accept: 'text/html,application/json,application/xml;q=0.9,*/*;q=0.8',
          ...headers,
        },
        signal,
      });

      if (!res.ok) {
        if (res.status >= 500 && attempt < retries) {
          lastErr = new Error(`HTTP ${res.status} for ${url}`);
          continue;
        }
        throw new Error(`HTTP ${res.status} for ${url}`);
      }
      return await res.text();
    } catch (err) {
      lastErr = err;
      if (attempt < retries && !outerSignal?.aborted) {
        await new Promise((r) => setTimeout(r, 400 * (attempt + 1)));
        continue;
      }
      throw lastErr;
    } finally {
      cleanup();
    }
  }
  throw lastErr;
}

export async function fetchJson<T>(
  url: string,
  options: HttpOptions = {},
): Promise<T> {
  const text = await fetchText(url, {
    ...options,
    headers: {
      Accept: 'application/json,text/plain;q=0.8,*/*;q=0.5',
      ...(options.headers ?? {}),
    },
  });
  return JSON.parse(text) as T;
}

export async function resolveRedirectLocation(
  url: string,
  options: HttpOptions = {},
): Promise<string | null> {
  const {
    timeoutMs = 8_000,
    headers = {},
    signal: outerSignal,
    fetchFn = fetch,
  } = options;
  const { signal, cleanup } = combineSignals(timeoutMs, outerSignal);
  try {
    const res = await fetchFn(url, {
      method: 'GET',
      redirect: 'manual',
      headers: {
        'User-Agent': DEFAULT_USER_AGENT,
        ...headers,
      },
      signal,
    });
    const loc = res.headers.get('location');
    if (loc) {
      try {
        return new URL(loc, url).toString();
      } catch {
        return null;
      }
    }
    return null;
  } catch {
    return null;
  } finally {
    cleanup();
  }
}

export const STEAM_AGE_COOKIE =
  'birthtime=568022401; lastagecheckage=1-January-1988; wants_mature_content=1; mature_content=1';
