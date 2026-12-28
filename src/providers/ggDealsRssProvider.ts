import { XMLParser } from 'fast-xml-parser';
import { SOURCE_META } from '../config/constants.js';
import type { DealSource, DealType, RawDeal, TargetPlatform } from '../types/deal.js';
import {
  decodeHtmlEntities,
  isValidHttpUrl,
  stripHtml,
} from '../utils/text.js';
import { fetchText, type DealProvider, type ProviderContext } from './base.js';

interface RssItem {
  title?: string;
  link?: string;
  description?: string;
  pubDate?: string;
  guid?: string | { '#text'?: string };
}

const MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000;

function extractImageFromHtml(html?: string): string | null {
  if (!html) return null;
  const match = html.match(/<img[^>]+src="([^"]+)"/i);
  const url = match?.[1];
  return isValidHttpUrl(url) ? url : null;
}

function parseGgDealsTitle(
  rawTitle: string,
): { title: string; source: DealSource; platform: TargetPlatform; dealType: DealType } | null {
  const title = decodeHtmlEntities(rawTitle).trim();
  const lower = title.toLowerCase();

  // Skip generic Epic mystery clickbait headlines & weekly roundups (handled by Epic API / GamerPower)
  if (
    /epic's\s+\w+\s+mystery\s+freebie/i.test(title) ||
    /comprehensive\s+roundup/i.test(title) ||
    /has\s+been\s+announced/i.test(title) ||
    /\bmod\s+of\s+the\s+decade\b/i.test(title)
  ) {
    return null;
  }

  // Lenovo Gaming Steam key drop
  const lenovoMatch =
    title.match(/free\s+(.+?)\s+steam\s+key\s+(?:drop|giveaway).*lenovo/i) ??
    title.match(/lenovo.*free\s+(.+?)\s+steam\s+key/i) ??
    title.match(/grab\s+(.+?)\s+free.*lenovo/i);
  if (lenovoMatch) {
    return {
      title: lenovoMatch[1].trim(),
      source: 'lenovo',
      platform: 'steam',
      dealType: 'steam_key',
    };
  }

  // Fanatical Steam key giveaway
  const fanaticalMatch =
    title.match(/free\s+(.+?)\s+steam\s+key.*fanatical/i) ??
    title.match(/fanatical.*free\s+(.+?)(?:\s+steam\s+key|\s+for\s+free|\s*!|$)/i) ??
    title.match(/grab\s+(.+?)\s+(?:for\s+)?free.*fanatical/i);
  if (fanaticalMatch) {
    return {
      title: fanaticalMatch[1].trim(),
      source: 'fanatical',
      platform: 'steam',
      dealType: 'steam_key',
    };
  }

  // Humble Bundle freebie
  const humbleMatch =
    title.match(/free\s+(.+?)\s+steam\s+key.*humble/i) ??
    title.match(/humble.*free\s+(.+?)(?:\s+steam\s+key|\s*!|$)/i);
  if (humbleMatch) {
    return {
      title: humbleMatch[1].trim(),
      source: 'humble',
      platform: 'steam',
      dealType: 'steam_key',
    };
  }

  // Alienware Arena Steam key drop
  const alienwareMatch =
    title.match(/free\s+(.+?)\s+steam\s+key.*alienware/i) ??
    title.match(/alienware.*free\s+(.+?)(?:\s+steam\s+key|\s*!|$)/i);
  if (alienwareMatch) {
    return {
      title: alienwareMatch[1].trim(),
      source: 'alienware',
      platform: 'steam',
      dealType: 'steam_key',
    };
  }

  // Steam Free Weekend
  if (lower.includes('free weekend') && lower.includes('steam')) {
    const fwMatch =
      title.match(/^(.+?)\s+(?:is\s+)?(?:having\s+a\s+)?free\s+weekend/i) ??
      title.match(/play\s+(.+?)\s+for\s+free\s+this\s+weekend/i);
    if (fwMatch) {
      return {
        title: fwMatch[1].trim(),
        source: 'steam',
        platform: 'steam',
        dealType: 'free_weekend',
      };
    }
  }

  return null;
}

export class GgDealsRssProvider implements DealProvider {
  readonly name = 'ggdeals_rss' as const;

  private readonly xmlParser = new XMLParser({
    ignoreAttributes: false,
    trimValues: true,
  });

  async fetchDeals(ctx: ProviderContext): Promise<RawDeal[]> {
    const xml = await fetchText('https://gg.deals/news/freebies/feed/', {
      signal: ctx.signal,
      fetchFn: ctx.fetchFn,
    });

    const parsed = this.xmlParser.parse(xml) as {
      rss?: { channel?: { item?: RssItem | RssItem[] } };
    };
    const rawItems = parsed?.rss?.channel?.item;
    const items = Array.isArray(rawItems) ? rawItems : rawItems ? [rawItems] : [];

    const nowMs = (ctx.now ?? new Date()).getTime();
    const results: RawDeal[] = [];

    for (const item of items) {
      if (!item.title || !item.link || !isValidHttpUrl(item.link)) continue;

      const pubMs = item.pubDate ? Date.parse(item.pubDate) : NaN;
      if (Number.isFinite(pubMs) && nowMs - pubMs > MAX_AGE_MS) continue;

      const info = parseGgDealsTitle(item.title);
      if (!info) continue;

      const guid =
        typeof item.guid === 'string'
          ? item.guid
          : item.guid?.['#text'] ?? item.link;

      const imageUrl = extractImageFromHtml(item.description);
      const desc = item.description ? stripHtml(item.description) : null;

      results.push({
        provider: this.name,
        externalId: `gg:${guid}`,
        title: info.title,
        description: desc,
        dealType: info.dealType,
        source: info.source,
        sourceName: SOURCE_META[info.source]?.name ?? 'Other Store',
        platform: info.platform,
        url: item.link,
        directUrl: item.link,
        imageUrl,
        publishedAt: Number.isFinite(pubMs) ? new Date(pubMs).toISOString() : null,
      });
    }

    return results;
  }
}
