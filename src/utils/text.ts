import { AGGREGATOR_DOMAINS, SOURCE_META } from '../config/constants.js';
import type { DealSource, TargetPlatform } from '../types/deal.js';

const NAMED_ENTITIES: Record<string, string> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: ' ',
  ndash: '–',
  mdash: '—',
  hellip: '…',
  copy: '©',
  reg: '®',
  trade: '™',
  rsquo: '’',
  lsquo: '‘',
  rdquo: '”',
  ldquo: '“',
};

export function decodeHtmlEntities(input: string): string {
  return input
    .replace(/&#(\d+);/g, (_, dec: string) => {
      const code = Number.parseInt(dec, 10);
      return Number.isFinite(code) ? String.fromCodePoint(code) : '';
    })
    .replace(/&#x([0-9a-fA-F]+);/g, (_, hex: string) => {
      const code = Number.parseInt(hex, 16);
      return Number.isFinite(code) ? String.fromCodePoint(code) : '';
    })
    .replace(/&([a-zA-Z]+);/g, (match, name: string) => {
      return NAMED_ENTITIES[name.toLowerCase()] ?? match;
    });
}

export function stripHtml(input: string): string {
  return decodeHtmlEntities(
    input
      .replace(/<br\s*\/?>/gi, ' ')
      .replace(/<\/p>/gi, ' ')
      .replace(/<[^>]+>/g, ''),
  )
    .replace(/\s+/g, ' ')
    .trim();
}

export function truncateText(text: string, maxLen: number): string {
  const cleaned = text.replace(/\s+/g, ' ').trim();
  if (maxLen <= 0) return '';
  if (cleaned.length <= maxLen) return cleaned;
  if (maxLen === 1) return '…';
  const slice = cleaned.slice(0, maxLen - 1);
  const lastSpace = slice.lastIndexOf(' ');
  const cut = lastSpace > maxLen * 0.55 ? slice.slice(0, lastSpace) : slice;
  return `${cut.trimEnd()}…`;
}

export function normalizeTitle(title: string): string {
  let out = decodeHtmlEntities(title)
    .replace(/[®™©]/g, '')
    .replace(/\(\s*(?:steam|epic games?|epic|gog|ubisoft|uplay|itch\.io|pc|drm-free|mobile|android|ios|ps[45]|xbox|switch|dlc|beta|early access|playtest|demo|free)\s*\)/gi, ' ')
    .replace(/\b(?:steam\s+)?key\s+giveaway\b/gi, ' ')
    .replace(/\b(?:dlc\s+)?giveaway\b/gi, ' ')
    .replace(/\bfree\s+to\s+keep\b/gi, ' ')
    .replace(/\bfree\s+weekend\b/gi, ' ')
    .replace(/\bgame\s+keys?\b/gi, ' ')
    .replace(/[:\-–—|•]+$/g, ' ')
    .toLowerCase()
    .replace(/[^a-z0-9а-яёіїєґ]+/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  if (!out) {
    out = title.toLowerCase().replace(/\s+/g, ' ').trim();
  }
  return out;
}

export function titleSimilarity(a: string, b: string): number {
  const na = normalizeTitle(a);
  const nb = normalizeTitle(b);
  if (!na || !nb) return 0;
  if (na === nb) return 1;
  if (na.includes(nb) || nb.includes(na)) {
    const ratio = Math.min(na.length, nb.length) / Math.max(na.length, nb.length);
    return Math.max(0.7, ratio);
  }
  const tokensA = new Set(na.split(' '));
  const tokensB = new Set(nb.split(' '));
  let intersection = 0;
  for (const t of tokensA) {
    if (tokensB.has(t)) intersection++;
  }
  const union = tokensA.size + tokensB.size - intersection;
  return union === 0 ? 0 : intersection / union;
}

export function parseUsdPrice(text?: string | null): number | null {
  if (!text) return null;
  const trimmed = text.trim();
  if (!trimmed || /^(?:n\/?a|free|бесплатно|0(?:\.0+)?)$/i.test(trimmed)) {
    return null;
  }
  const match = trimmed.match(/\$?\s*(\d+(?:[.,]\d{1,2})?)/);
  if (!match) return null;
  const value = Number.parseFloat(match[1].replace(',', '.'));
  if (!Number.isFinite(value) || value <= 0) return null;
  // Avoid accidentally treating non-USD prices (e.g. UAH/RUB) as USD if symbol clearly isn't USD
  if (/[₴₽₸€£]/.test(trimmed) && !/\$|usd/i.test(trimmed)) {
    return null;
  }
  return Math.round(value * 100) / 100;
}

export function isValidHttpUrl(url?: string | null): url is string {
  if (!url || typeof url !== 'string') return false;
  try {
    const parsed = new URL(url.trim());
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

export function isAggregatorUrl(url?: string | null): boolean {
  if (!isValidHttpUrl(url)) return true;
  const host = new URL(url).hostname.toLowerCase();
  return AGGREGATOR_DOMAINS.some((d) => host === d || host.endsWith(`.${d}`));
}

export function detectSourceFromUrl(url?: string | null): DealSource | null {
  if (!isValidHttpUrl(url)) return null;
  const host = new URL(url).hostname.toLowerCase();
  for (const meta of Object.values(SOURCE_META)) {
    if (meta.id === 'other') continue;
    if (meta.domains.some((d) => host === d || host.endsWith(`.${d}`))) {
      return meta.id;
    }
  }
  return null;
}

export function detectSourceFromText(text?: string | null): DealSource | null {
  if (!text) return null;
  const lower = text.toLowerCase();
  if (/\bfanatical\b/.test(lower)) return 'fanatical';
  if (/\blenovo(?:\s+legion|\s+gaming)?\b/.test(lower)) return 'lenovo';
  if (/\balienware(?:\s+arena)?\b|\barp\b.*arena reward/.test(lower)) return 'alienware';
  if (/\bhumble(?:\s+bundle|\s+store)?\b/.test(lower)) return 'humble';
  if (/\bindiegala\b/.test(lower)) return 'indiegala';
  if (/\bepic\s+games(?:\s+store)?\b|\begs\b/.test(lower)) return 'epic';
  if (/\bgog(?:\.com)?\b/.test(lower)) return 'gog';
  if (/\bitch\.io\b|\bitchio\b/.test(lower)) return 'itchio';
  if (/\bubisoft(?:\s+connect)?\b|\buplay\b/.test(lower)) return 'ubisoft';
  if (/\bsteam\b/.test(lower)) return 'steam';
  return null;
}

export function detectPlatformFromText(text?: string | null): TargetPlatform {
  if (!text) return 'other';
  const lower = text.toLowerCase();
  if (/\bsteam\b/.test(lower)) return 'steam';
  if (/\bepic\s+games|\bepic\b|\begs\b/.test(lower)) return 'epic';
  if (/\bgog\b/.test(lower)) return 'gog';
  if (/\bubisoft|\buplay\b/.test(lower)) return 'ubisoft';
  if (/\bitch\.?io\b/.test(lower)) return 'itchio';
  if (/\bandroid\b|\bios\b|\bmobile\b/.test(lower)) return 'mobile';
  if (/\bplaystation|\bps[45]\b|\bxbox\b|\bswitch\b|\bnintendo\b/.test(lower)) return 'console';
  if (/\bdrm[\s-]?free\b/.test(lower)) return 'drm_free';
  return 'other';
}

export function extractSteamAppId(urlOrText?: string | null): number | null {
  if (!urlOrText) return null;
  const match = urlOrText.match(
    /(?:store\.steampowered\.com\/app\/|steamdb\.info\/app\/|steamcommunity\.com\/app\/)(\d{2,10})/i,
  );
  if (!match) return null;
  const id = Number.parseInt(match[1], 10);
  return Number.isFinite(id) && id > 0 ? id : null;
}

export function parseHexColor(hex?: string | null): number | null {
  if (!hex) return null;
  const match = hex.trim().match(/^#?([0-9a-fA-F]{6})$/);
  if (!match) return null;
  return Number.parseInt(match[1], 16);
}
