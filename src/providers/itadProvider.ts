import { SOURCE_META } from '../config/constants.js';
import type { DealSource, RawDeal, TargetPlatform } from '../types/deal.js';
import { isValidHttpUrl } from '../utils/text.js';
import { fetchJson, type DealProvider, type ProviderContext } from './base.js';

interface ItadDealsResponse {
  list?: Array<{
    id?: string;
    title?: string;
    assets?: { banner300?: string; banner600?: string; boxart?: string };
    deal?: {
      shop?: { id?: number; name?: string };
      price?: { amount?: number; currency?: string };
      regular?: { amount?: number; currency?: string };
      cut?: number;
      expiry?: string | null;
      url?: string;
    };
  }>;
}

function mapShopToSource(shopName?: string): DealSource {
  const s = (shopName ?? '').toLowerCase();
  if (s.includes('steam')) return 'steam';
  if (s.includes('epic')) return 'epic';
  if (s.includes('fanatical')) return 'fanatical';
  if (s.includes('humble')) return 'humble';
  if (s.includes('gog')) return 'gog';
  if (s.includes('indiegala')) return 'indiegala';
  if (s.includes('ubisoft') || s.includes('uplay')) return 'ubisoft';
  return 'other';
}

export class ItadProvider implements DealProvider {
  readonly name = 'itad' as const;

  async fetchDeals(ctx: ProviderContext): Promise<RawDeal[]> {
    if (!ctx.itadApiKey) return [];

    // Shop IDs: Steam(61), Epic(16), GOG(35), Fanatical(6), Humble(37)
    const url = `https://api.isthereanydeal.com/deals/v2?key=${encodeURIComponent(ctx.itadApiKey)}&country=US&limit=50&shops=61,16,35,6,37&price_max=0&cut_min=100`;
    const data = await fetchJson<ItadDealsResponse>(url, {
      signal: ctx.signal,
      fetchFn: ctx.fetchFn,
    });

    const results: RawDeal[] = [];
    for (const item of data.list ?? []) {
      const deal = item.deal;
      if (!item.title || !deal || !isValidHttpUrl(deal.url)) continue;
      if ((deal.cut ?? 0) < 100 && (deal.price?.amount ?? 1) > 0) continue;

      const source = mapShopToSource(deal.shop?.name);
      const platform: TargetPlatform =
        source === 'epic'
          ? 'epic'
          : source === 'gog'
            ? 'gog'
            : source === 'ubisoft'
              ? 'ubisoft'
              : 'steam';

      const regular = deal.regular?.amount;
      const imageUrl =
        (isValidHttpUrl(item.assets?.banner600) ? item.assets!.banner600! : null) ??
        (isValidHttpUrl(item.assets?.banner300) ? item.assets!.banner300! : null) ??
        (isValidHttpUrl(item.assets?.boxart) ? item.assets!.boxart! : null);

      results.push({
        provider: this.name,
        externalId: `itad:${item.id ?? item.title}:${source}`,
        title: item.title.trim(),
        dealType:
          platform === 'steam' && source !== 'steam' ? 'steam_key' : 'free_to_keep',
        source,
        sourceName: SOURCE_META[source]?.name ?? deal.shop?.name ?? 'Other Store',
        platform,
        url: deal.url,
        directUrl: deal.url,
        imageUrl,
        originalPriceText: regular && regular > 0 ? `$${regular.toFixed(2)}` : null,
        originalPriceUsd: regular && regular > 0 ? regular : null,
        discountPercent: 100,
        endsAt: deal.expiry ?? null,
      });
    }

    return results;
  }
}
