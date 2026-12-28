import { STEAM_REGION_CONFIG } from '../config/constants.js';
import type { RawDeal } from '../types/deal.js';
import { decodeHtmlEntities, parseUsdPrice } from '../utils/text.js';
import { fetchJson, type DealProvider, type ProviderContext } from './base.js';

interface SteamSearchResponse {
  success?: number;
  results_html?: string;
}

export class SteamStoreProvider implements DealProvider {
  readonly name = 'steam_store' as const;

  async fetchDeals(ctx: ProviderContext): Promise<RawDeal[]> {
    const region = STEAM_REGION_CONFIG[ctx.steamRegion] ?? STEAM_REGION_CONFIG.us;
    const url = `https://store.steampowered.com/search/results/?query=&start=0&count=50&maxprice=free&specials=1&infinite=1&cc=us&l=english`;

    const json = await fetchJson<SteamSearchResponse>(url, {
      signal: ctx.signal,
      fetchFn: ctx.fetchFn,
    });

    const html = json.results_html ?? '';
    if (!html) return [];

    const rowRegex =
      /<a\b[^>]*href="([^"]+)"[^>]*data-ds-appid="(\d+)"[^>]*>([\s\S]*?)<\/a>/gi;

    const seen = new Set<number>();
    const results: RawDeal[] = [];
    let match: RegExpExecArray | null;

    while ((match = rowRegex.exec(html)) !== null) {
      const [, rawHref, appIdStr, body] = match;
      const appId = Number.parseInt(appIdStr, 10);
      if (!Number.isFinite(appId) || appId <= 0 || seen.has(appId)) continue;

      const titleMatch = body.match(/<span class="title">([\s\S]*?)<\/span>/i);
      const title = titleMatch ? decodeHtmlEntities(titleMatch[1].trim()) : '';
      if (!title) continue;

      const finalMatch = body.match(/discount_final_price">([^<]+)</i);
      const origMatch = body.match(/discount_original_price">([^<]+)</i);
      const pctMatch = body.match(/discount_pct">([^<]+)</i);

      const finalText = finalMatch ? decodeHtmlEntities(finalMatch[1].trim()) : '';
      const origText = origMatch ? decodeHtmlEntities(origMatch[1].trim()) : '';
      const pctText = pctMatch ? pctMatch[1].trim() : '';

      const isFreeFinal =
        /^free(?:\s+to\s+play)?$/i.test(finalText) ||
        /^\$?\s*0(?:[.,]00?)?$/.test(finalText) ||
        /^0\s*[₴₽€£₸]?$/.test(finalText);
      const is100Pct = /^-?100%$/.test(pctText);
      const hasPositiveOrig = (parseUsdPrice(origText) ?? 0) > 0;

      // Require final price to truly be 0 and either -100% badge or a positive original price.
      if (!isFreeFinal && !is100Pct) continue;
      if (!hasPositiveOrig && !is100Pct) continue;

      seen.add(appId);
      const storeUrl = `https://store.steampowered.com/app/${appId}/?cc=${region.cc}`;
      const cleanOrig = origText || null;

      results.push({
        provider: this.name,
        externalId: `steam_store:${appId}`,
        title,
        dealType: 'free_to_keep',
        source: 'steam',
        sourceName: 'Steam',
        platform: 'steam',
        url: isValidSteamUrl(rawHref) ? storeUrl : `https://store.steampowered.com/app/${appId}/`,
        directUrl: `https://store.steampowered.com/app/${appId}/`,
        storeUrl: `https://store.steampowered.com/app/${appId}/`,
        imageUrl: `https://shared.akamai.steamstatic.com/store_item_assets/steam/apps/${appId}/header.jpg`,
        thumbnailUrl: `https://shared.akamai.steamstatic.com/store_item_assets/steam/apps/${appId}/capsule_231x87.jpg`,
        originalPriceText: cleanOrig,
        originalPriceUsd: parseUsdPrice(cleanOrig),
        discountPercent: 100,
        steamAppId: appId,
      });
    }

    return results;
  }
}

function isValidSteamUrl(url: string): boolean {
  return /^https:\/\/store\.steampowered\.com\/app\/\d+/i.test(url);
}
