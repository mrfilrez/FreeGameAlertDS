import { STEAM_REGION_CONFIG } from '../config/constants.js';
import type { RawDeal } from '../types/deal.js';
import { isValidHttpUrl } from '../utils/text.js';
import { fetchJson, type DealProvider, type ProviderContext } from './base.js';

interface EpicPromoOffer {
  startDate?: string;
  endDate?: string;
  discountSetting?: {
    discountType?: string;
    discountPercentage?: number;
  };
}

interface EpicElement {
  id?: string;
  title?: string;
  description?: string;
  productSlug?: string | null;
  urlSlug?: string | null;
  keyImages?: Array<{ type?: string; url?: string }>;
  catalogNs?: {
    mappings?: Array<{ pageSlug?: string; pageType?: string }>;
  };
  price?: {
    totalPrice?: {
      originalPrice?: number;
      discountPrice?: number;
      fmtPrice?: {
        originalPrice?: string;
        discountPrice?: string;
      };
    };
  };
  promotions?: {
    promotionalOffers?: Array<{ promotionalOffers?: EpicPromoOffer[] }>;
    upcomingPromotionalOffers?: Array<{ promotionalOffers?: EpicPromoOffer[] }>;
  } | null;
}

interface EpicResponse {
  data?: {
    Catalog?: {
      searchStore?: {
        elements?: EpicElement[];
      };
    };
  };
}

function pickBestImage(el: EpicElement): { imageUrl: string | null; thumbnailUrl: string | null } {
  const imgs = el.keyImages ?? [];
  const findByTypes = (types: string[]): string | null => {
    for (const t of types) {
      const match = imgs.find((i) => i.type === t && isValidHttpUrl(i.url));
      if (match?.url) return match.url;
    }
    return null;
  };

  const wide =
    findByTypes([
      'OfferImageWide',
      'DieselStoreFrontWide',
      'FeaturedMedia',
      'DieselGameBoxWide',
      'Thumbnail',
    ]) ??
    imgs.find((i) => i.type !== 'VaultClosed' && isValidHttpUrl(i.url))?.url ??
    null;

  const tall =
    findByTypes(['OfferImageTall', 'DieselGameBoxTall', 'Thumbnail']) ?? wide;

  return { imageUrl: wide, thumbnailUrl: tall };
}

function buildEpicUrl(el: EpicElement, locale: string): string {
  const mappedSlug = el.catalogNs?.mappings?.find(
    (m) => typeof m.pageSlug === 'string' && m.pageSlug.trim().length > 0,
  )?.pageSlug;

  const rawProductSlug =
    typeof el.productSlug === 'string' && el.productSlug.trim().length > 0
      ? el.productSlug.replace(/\/home$/i, '').trim()
      : null;

  const rawUrlSlug =
    typeof el.urlSlug === 'string' &&
    el.urlSlug.trim().length > 0 &&
    !/mysterygame/i.test(el.urlSlug)
      ? el.urlSlug.trim()
      : null;

  const slug = mappedSlug || rawProductSlug || rawUrlSlug;
  const langPath = locale === 'ru' ? 'ru' : 'en-US';
  if (slug) {
    return `https://store.epicgames.com/${langPath}/p/${encodeURIComponent(slug)}`;
  }
  return `https://store.epicgames.com/${langPath}/free-games`;
}

export class EpicProvider implements DealProvider {
  readonly name = 'epic' as const;

  async fetchDeals(ctx: ProviderContext): Promise<RawDeal[]> {
    const region = STEAM_REGION_CONFIG[ctx.steamRegion] ?? STEAM_REGION_CONFIG.ua;
    const locale = ctx.locale === 'ru' ? 'ru' : 'en-US';
    const url = `https://store-site-backend-static.ak.epicgames.com/freeGamesPromotions?locale=${locale}&country=${region.epicCountry}&allowCountries=${region.epicCountry}`;

    const json = await fetchJson<EpicResponse>(url, {
      signal: ctx.signal,
      fetchFn: ctx.fetchFn,
    });

    const elements = json?.data?.Catalog?.searchStore?.elements ?? [];
    const nowMs = (ctx.now ?? new Date()).getTime();
    const results: RawDeal[] = [];

    for (const el of elements) {
      const title = (el.title ?? '').trim();
      if (!title) continue;
      if (/^mystery game\b/i.test(title)) continue;

      const offerGroups = el.promotions?.promotionalOffers ?? [];
      let activeOffer: EpicPromoOffer | null = null;

      for (const group of offerGroups) {
        for (const offer of group.promotionalOffers ?? []) {
          const pct = offer.discountSetting?.discountPercentage;
          // In Epic's freeGamesPromotions API, discountPercentage === 0 means 100% off!
          if (pct !== 0) continue;

          const startMs = offer.startDate ? Date.parse(offer.startDate) : NaN;
          const endMs = offer.endDate ? Date.parse(offer.endDate) : NaN;
          if (Number.isFinite(startMs) && nowMs < startMs) continue;
          if (Number.isFinite(endMs) && nowMs >= endMs) continue;

          activeOffer = offer;
          break;
        }
        if (activeOffer) break;
      }

      if (!activeOffer) continue;

      const fmtOrig = el.price?.totalPrice?.fmtPrice?.originalPrice?.trim();
      const rawOrigNum = el.price?.totalPrice?.originalPrice ?? 0;
      const originalPriceText =
        fmtOrig && fmtOrig !== '0' && rawOrigNum > 0 ? fmtOrig : null;

      const storeUrl = buildEpicUrl(el, ctx.locale);
      const { imageUrl, thumbnailUrl } = pickBestImage(el);
      const desc =
        el.description && el.description.trim() !== title
          ? el.description.trim()
          : null;

      results.push({
        provider: this.name,
        externalId: `epic:${el.id ?? title}`,
        title,
        description: desc,
        dealType: 'free_to_keep',
        source: 'epic',
        sourceName: 'Epic Games Store',
        platform: 'epic',
        url: storeUrl,
        directUrl: storeUrl,
        storeUrl,
        imageUrl,
        thumbnailUrl,
        originalPriceText,
        originalPriceUsd: null,
        discountPercent: 100,
        startsAt: activeOffer.startDate ?? null,
        endsAt: activeOffer.endDate ?? null,
        publishedAt: activeOffer.startDate ?? null,
      });
    }

    return results;
  }
}
