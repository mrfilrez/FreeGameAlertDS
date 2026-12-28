import { XMLParser } from 'fast-xml-parser';
import type { RawDeal } from '../types/deal.js';
import {
  decodeHtmlEntities,
  extractSteamAppId,
  stripHtml,
} from '../utils/text.js';
import {
  parseRelativeDurationToEndDate,
  parseSteamPromoDate,
} from '../utils/time.js';
import {
  fetchJson,
  fetchText,
  STEAM_AGE_COOKIE,
  type DealProvider,
  type ProviderContext,
} from './base.js';

interface SteamFeaturedItem {
  id?: number;
  name?: string;
  discount_percent?: number;
  original_price?: number | null;
  final_price?: number | null;
  large_capsule_image?: string;
  header_image?: string;
  discount_expiration?: number;
}

interface SteamFeaturedResponse {
  large_capsules?: SteamFeaturedItem[];
  featured_win?: SteamFeaturedItem[];
  specials?: { items?: SteamFeaturedItem[] };
}

interface SteamNewsItem {
  title?: string;
  link?: string;
  description?: string;
  pubDate?: string;
}

const FW_REGEX =
  /\b(?:free\s+weekend|play\s+for\s+free\s+(?:until|this\s+weekend|now)|free\s+to\s+play\s+this\s+weekend|free\s+trial\s+weekend)\b/i;

export class SteamFreeWeekendProvider implements DealProvider {
  readonly name = 'steam_free_weekend' as const;

  private readonly xmlParser = new XMLParser({
    ignoreAttributes: false,
    trimValues: true,
  });

  async fetchDeals(ctx: ProviderContext): Promise<RawDeal[]> {
    const now = ctx.now ?? new Date();
    const candidates = new Map<number, { title?: string; pubDate?: string | null; endHint?: number }>();

    // 1. Check Steam News RSS for Free Weekend announcements
    try {
      const xml = await fetchText('https://store.steampowered.com/feeds/news.xml', {
        signal: ctx.signal,
        fetchFn: ctx.fetchFn,
      });
      const parsed = this.xmlParser.parse(xml) as {
        rss?: { channel?: { item?: SteamNewsItem | SteamNewsItem[] } };
      };
      const rawItems = parsed?.rss?.channel?.item;
      const items = Array.isArray(rawItems) ? rawItems : rawItems ? [rawItems] : [];

      for (const item of items) {
        const text = `${item.title ?? ''} ${stripHtml(item.description ?? '')}`;
        if (!FW_REGEX.test(text)) continue;

        const pubMs = item.pubDate ? Date.parse(item.pubDate) : NaN;
        if (Number.isFinite(pubMs) && now.getTime() - pubMs > 10 * 86_400 * 1000) {
          continue;
        }

        const appId =
          extractSteamAppId(item.link) ??
          extractSteamAppId(item.description ?? '');
        if (appId) {
          candidates.set(appId, {
            title: item.title ? decodeHtmlEntities(item.title) : undefined,
            pubDate: Number.isFinite(pubMs) ? new Date(pubMs).toISOString() : null,
          });
        }
      }
    } catch {
      // Continue with featured endpoints
    }

    // 2. Check Steam featured & featuredcategories endpoints
    for (const endpoint of [
      'https://store.steampowered.com/api/featured/?cc=us&l=english',
      'https://store.steampowered.com/api/featuredcategories/?cc=us&l=english',
    ]) {
      try {
        const data = await fetchJson<SteamFeaturedResponse>(endpoint, {
          signal: ctx.signal,
          fetchFn: ctx.fetchFn,
        });
        const items = [
          ...(data.large_capsules ?? []),
          ...(data.featured_win ?? []),
          ...(data.specials?.items ?? []),
        ];
        for (const item of items) {
          if (!item.id || !item.name) continue;
          if (FW_REGEX.test(item.name)) {
            candidates.set(item.id, {
              title: item.name,
              endHint: item.discount_expiration,
            });
          }
        }
      } catch {
        // Ignore single endpoint errors
      }
    }

    // 3. Verify each candidate against live Steam store page HTML to eliminate false positives
    const results: RawDeal[] = [];
    for (const [appId, meta] of [...candidates.entries()].slice(0, 12)) {
      try {
        const html = await fetchText(
          `https://store.steampowered.com/app/${appId}/?l=english`,
          {
            signal: ctx.signal,
            fetchFn: ctx.fetchFn,
            headers: { Cookie: STEAM_AGE_COOKIE },
          },
        );

        const isActiveFreeWeekend =
          /game_area_purchase_game_free_weekend/i.test(html) ||
          /play\s+for\s+free!\s*ends\s+in/i.test(html) ||
          /free\s+weekend\s*-\s*ends\s+in/i.test(html) ||
          /class="game_purchase_discount_quantity[^"]*"[^>]*>[^<]*free\s+to\s+play\s+for\s+the\s+next/i.test(html);

        if (!isActiveFreeWeekend) continue;

        const nameMatch = html.match(
          /<div[^>]*id="appHubAppName"[^>]*>([\s\S]*?)<\/div>/i,
        );
        const title = nameMatch
          ? decodeHtmlEntities(stripHtml(nameMatch[1]))
          : (meta.title ?? `Steam App ${appId}`);

        let endsAt: string | null = null;
        const relMatch = html.match(/ends\s+in\s+(\d+\s+days?(?:\s+\d+\s+hours?)?|\d+\s+hours?(?:\s+\d+\s+min)?)/i);
        if (relMatch) {
          endsAt = parseRelativeDurationToEndDate(relMatch[1], now.getTime());
        }
        if (!endsAt) {
          const untilMatch = html.match(
            /(?:free\s+to\s+play\s+until|play\s+for\s+free\s+until|offer\s+ends)\s+([^.<\n]{4,40})/i,
          );
          if (untilMatch) {
            endsAt = parseSteamPromoDate(untilMatch[1], now);
          }
        }
        if (!endsAt && meta.endHint && meta.endHint > Math.floor(now.getTime() / 1000)) {
          endsAt = new Date(meta.endHint * 1000).toISOString();
        }

        results.push({
          provider: this.name,
          externalId: `steam_fw:${appId}`,
          title,
          dealType: 'free_weekend',
          source: 'steam',
          sourceName: 'Steam',
          platform: 'steam',
          url: `https://store.steampowered.com/app/${appId}/`,
          directUrl: `https://store.steampowered.com/app/${appId}/`,
          storeUrl: `https://store.steampowered.com/app/${appId}/`,
          imageUrl: `https://shared.akamai.steamstatic.com/store_item_assets/steam/apps/${appId}/header.jpg`,
          thumbnailUrl: `https://shared.akamai.steamstatic.com/store_item_assets/steam/apps/${appId}/capsule_231x87.jpg`,
          discountPercent: 100,
          endsAt,
          publishedAt: meta.pubDate ?? now.toISOString(),
          steamAppId: appId,
        });
      } catch {
        // Skip candidate if verification fails
      }
    }

    return results;
  }
}
