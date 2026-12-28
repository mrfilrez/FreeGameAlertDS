import { SOURCE_META } from '../config/constants.js';
import type { DealSource, DealType, RawDeal, TargetPlatform } from '../types/deal.js';
import { isValidHttpUrl } from '../utils/text.js';
import { fetchJson, type DealProvider, type ProviderContext } from './base.js';

interface CheapSharkDeal {
  dealID: string;
  title: string;
  storeID: string;
  salePrice: string;
  normalPrice: string;
  savings: string;
  steamAppID?: string | null;
  lastChange?: number;
  thumb?: string;
}

const STORE_MAP: Record<string, DealSource> = {
  '1': 'steam',
  '7': 'gog',
  '11': 'humble',
  '13': 'ubisoft',
  '15': 'fanatical',
  '25': 'epic',
  '30': 'indiegala',
};

export class CheapSharkProvider implements DealProvider {
  readonly name = 'cheapshark' as const;

  async fetchDeals(ctx: ProviderContext): Promise<RawDeal[]> {
    const deals = await fetchJson<CheapSharkDeal[]>(
      'https://www.cheapshark.com/api/1.0/deals?upperPrice=0&pageSize=60',
      {
        signal: ctx.signal,
        fetchFn: ctx.fetchFn,
        headers: { 'User-Agent': 'FreeGameAlertDS/1.0' },
      },
    );

    if (!Array.isArray(deals)) return [];

    const results: RawDeal[] = [];
    for (const d of deals) {
      if (!d?.dealID || !d.title) continue;
      const salePrice = Number.parseFloat(d.salePrice);
      const normalPrice = Number.parseFloat(d.normalPrice);
      const savings = Number.parseFloat(d.savings);

      if (!Number.isFinite(salePrice) || salePrice !== 0) continue;
      if (!Number.isFinite(normalPrice) || normalPrice <= 0) continue;
      if (!Number.isFinite(savings) || savings < 99.9) continue;

      const source: DealSource = STORE_MAP[d.storeID] ?? 'other';
      const parsedSteamAppId =
        d.steamAppID && /^\d+$/.test(d.steamAppID)
          ? Number.parseInt(d.steamAppID, 10)
          : null;

      let platform: TargetPlatform = 'other';
      let dealType: DealType = 'free_to_keep';
      let steamAppId: number | null = null;

      if (source === 'epic' || source === 'gog' || source === 'ubisoft') {
        // Never attach CheapShark's cross-store steamAppID to native non-Steam storefront deals!
        platform = source;
        dealType = 'free_to_keep';
        steamAppId = null;
      } else if (source === 'steam') {
        platform = 'steam';
        dealType = 'free_to_keep';
        steamAppId = parsedSteamAppId;
      } else {
        platform = parsedSteamAppId
          ? 'steam'
          : source === 'indiegala'
            ? 'drm_free'
            : 'other';
        dealType = platform === 'steam' ? 'steam_key' : 'free_to_keep';
        steamAppId = platform === 'steam' ? parsedSteamAppId : null;
      }

      const redirectUrl = `https://www.cheapshark.com/redirect?dealID=${encodeURIComponent(d.dealID)}`;
      const steamUrl = steamAppId
        ? `https://store.steampowered.com/app/${steamAppId}/`
        : null;
      const claimUrl = source === 'steam' && steamUrl ? steamUrl : redirectUrl;

      results.push({
        provider: this.name,
        externalId: `cs:${d.dealID}`,
        title: d.title.trim(),
        dealType,
        source,
        sourceName: SOURCE_META[source]?.name ?? 'Other Store',
        platform,
        url: claimUrl,
        directUrl: claimUrl,
        storeUrl: steamUrl,
        imageUrl: steamAppId
          ? `https://shared.akamai.steamstatic.com/store_item_assets/steam/apps/${steamAppId}/header.jpg`
          : isValidHttpUrl(d.thumb)
            ? d.thumb
            : null,
        thumbnailUrl: isValidHttpUrl(d.thumb) ? d.thumb : null,
        originalPriceText: `$${normalPrice.toFixed(2)}`,
        originalPriceUsd: Math.round(normalPrice * 100) / 100,
        discountPercent: 100,
        publishedAt: d.lastChange
          ? new Date(d.lastChange * 1000).toISOString()
          : null,
        steamAppId,
      });
    }

    return results;
  }
}
