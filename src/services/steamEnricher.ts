import { STEAM_REGION_CONFIG } from '../config/constants.js';
import type { DealsRepo } from '../database/dealsRepo.js';
import {
  fetchJson,
  fetchText,
  STEAM_AGE_COOKIE,
} from '../providers/base.js';
import type {
  DealSource,
  DealType,
  GameDeal,
  SteamEnrichment,
  SteamPlusOneInfo,
  TargetPlatform,
} from '../types/deal.js';
import type { Locale, SteamRegion } from '../types/settings.js';
import {
  decodeHtmlEntities,
  stripHtml,
  titleSimilarity,
} from '../utils/text.js';
import { parseRelativeDurationToEndDate, parseSteamPromoDate } from '../utils/time.js';
import { getLogger } from '../utils/logger.js';

const STEAM_CACHE_TTL_MS = 6 * 60 * 60 * 1000;
const TRADING_CARDS_CATEGORY_ID = 29;

export interface PlusOneEvaluationInput {
  platform: TargetPlatform;
  source: DealSource;
  dealType: DealType;
  appType?: string | null;
  isFreeToPlay?: boolean;
  hasPaidPrice?: boolean;
  profileFeaturesLimited?: boolean;
  steamIsLearning?: boolean;
  hasTradingCards?: boolean;
  isNoCostStorePromo?: boolean;
  verified?: boolean;
}

/**
 * Pure evaluator for Steam Game Collector Badge (+1) eligibility.
 *
 * Rules:
 * - Non-Steam platforms -> N/A
 * - Free weekends -> No (temporary license)
 * - DLC / loot / beta / non-game appType -> No
 * - Profile Features Limited / Steam is learning -> No
 * - Permanent Free-to-Play (without retail key) -> No
 * - Direct Steam Store 100% Free-to-Keep (No Cost) promo -> No (+0, no card drops)
 * - Retail Steam key (Fanatical/Lenovo/Alienware/Humble/etc.) for a valid non-limited paid game -> Yes (+1, cards if supported)
 */
export function evaluateSteamPlusOne(
  input: PlusOneEvaluationInput,
): SteamPlusOneInfo {
  if (input.platform !== 'steam') {
    return {
      status: 'na',
      givesPlusOne: false,
      dropsCards: false,
      reasonCode: 'not_steam',
    };
  }

  if (input.dealType === 'free_weekend') {
    return {
      status: 'no',
      givesPlusOne: false,
      dropsCards: false,
      reasonCode: 'free_weekend',
    };
  }

  if (
    input.dealType === 'dlc' ||
    input.dealType === 'loot' ||
    input.dealType === 'beta' ||
    (input.appType && input.appType.toLowerCase() !== 'game')
  ) {
    return {
      status: 'no',
      givesPlusOne: false,
      dropsCards: false,
      reasonCode: 'not_base_game',
    };
  }

  if (input.verified === false) {
    return {
      status: 'unknown',
      givesPlusOne: null,
      dropsCards: null,
      reasonCode: 'unverified',
    };
  }

  if (input.profileFeaturesLimited) {
    return {
      status: 'no',
      givesPlusOne: false,
      dropsCards: false,
      reasonCode: 'profile_features_limited',
    };
  }

  if (input.steamIsLearning) {
    return {
      status: 'no',
      givesPlusOne: false,
      dropsCards: false,
      reasonCode: 'steam_learning',
    };
  }

  if (
    input.isFreeToPlay &&
    !input.hasPaidPrice &&
    input.dealType !== 'steam_key'
  ) {
    return {
      status: 'no',
      givesPlusOne: false,
      dropsCards: false,
      reasonCode: 'f2p_game',
    };
  }

  if (
    (input.source === 'steam' && input.dealType === 'free_to_keep') ||
    input.isNoCostStorePromo
  ) {
    return {
      status: 'no',
      givesPlusOne: false,
      dropsCards: false,
      reasonCode: 'steam_store_no_cost',
    };
  }

  if (input.dealType === 'steam_key') {
    return {
      status: 'yes',
      givesPlusOne: true,
      dropsCards: Boolean(input.hasTradingCards),
      reasonCode: 'retail_steam_key',
    };
  }

  return {
    status: 'unknown',
    givesPlusOne: null,
    dropsCards: null,
    reasonCode: 'unverified',
  };
}

interface SteamAppDetailsPayload {
  [appId: string]: {
    success?: boolean;
    data?: {
      type?: string;
      name?: string;
      steam_appid?: number;
      is_free?: boolean;
      short_description?: string;
      header_image?: string;
      price_overview?: {
        currency?: string;
        initial?: number;
        final?: number;
        discount_percent?: number;
        initial_formatted?: string;
        final_formatted?: string;
      };
      categories?: Array<{ id: number; description: string }>;
      achievements?: { total?: number };
      genres?: Array<{ id: string; description: string }>;
    };
  };
}

interface SteamStoreSearchResponse {
  items?: Array<{
    id?: number;
    name?: string;
    type?: string;
  }>;
}

export interface SteamEnricherOptions {
  dealsRepo?: DealsRepo;
  locale?: Locale;
  region?: SteamRegion;
  fetchFn?: typeof fetch;
  delayMs?: number;
  maxEnrichPerCycle?: number;
}

export class SteamEnricher {
  private readonly log = getLogger();
  private readonly dealsRepo?: DealsRepo;
  private readonly locale: Locale;
  private readonly region: SteamRegion;
  private readonly fetchFn: typeof fetch;
  private readonly delayMs: number;
  private readonly maxEnrichPerCycle: number;

  constructor(options: SteamEnricherOptions = {}) {
    this.dealsRepo = options.dealsRepo;
    this.locale = options.locale ?? 'ru';
    this.region = options.region ?? 'ua';
    this.fetchFn = options.fetchFn ?? fetch;
    this.delayMs = options.delayMs ?? 180;
    this.maxEnrichPerCycle = options.maxEnrichPerCycle ?? 20;
  }

  async resolveAppId(title: string, signal?: AbortSignal): Promise<number | null> {
    const clean = title
      .replace(/\(\s*(?:steam|pc|key|giveaway|dlc|beta).*?\)/gi, '')
      .replace(/\b(?:steam\s+)?key\s+giveaway\b/gi, '')
      .replace(/\bgiveaway\b/gi, '')
      .trim();
    if (!clean || clean.length < 2) return null;

    try {
      const url = `https://store.steampowered.com/api/storesearch/?term=${encodeURIComponent(clean)}&l=english&cc=us`;
      const res = await fetchJson<SteamStoreSearchResponse>(url, {
        signal,
        fetchFn: this.fetchFn,
      });

      const items = res.items ?? [];
      let best: { id: number; score: number } | null = null;
      for (const item of items.slice(0, 5)) {
        if (!item.id || !item.name) continue;
        // Skip demos/soundtracks unless requested in title
        if (/\bdemo\b/i.test(item.name) && !/\bdemo\b/i.test(clean)) continue;
        const score = titleSimilarity(clean, item.name);
        if (score >= 0.84 && (!best || score > best.score)) {
          best = { id: item.id, score };
        }
      }
      return best?.id ?? null;
    } catch {
      return null;
    }
  }

  async fetchEnrichment(
    appId: number,
    deal: Pick<GameDeal, 'source' | 'platform' | 'dealType'>,
    signal?: AbortSignal,
  ): Promise<SteamEnrichment | null> {
    const regionCfg = STEAM_REGION_CONFIG[this.region] ?? STEAM_REGION_CONFIG.ua;
    const steamLang = this.locale === 'ru' ? 'russian' : 'english';
    const cacheKey = `${steamLang}:${regionCfg.cc}`;

    let cached: SteamEnrichment | null = null;
    if (this.dealsRepo) {
      cached = this.dealsRepo.getSteamCache(appId, cacheKey, STEAM_CACHE_TTL_MS);
    }

    if (cached) {
      const plusOne = evaluateSteamPlusOne({
        platform: deal.platform,
        source: deal.source,
        dealType: deal.dealType,
        appType: cached.appType,
        isFreeToPlay: cached.isFreeToPlay,
        hasPaidPrice: (cached.originalPriceCents ?? 0) > 0,
        profileFeaturesLimited: cached.profileFeaturesLimited,
        steamIsLearning: cached.steamIsLearning,
        hasTradingCards: cached.hasTradingCards,
        isNoCostStorePromo: cached.isNoCostStorePromo,
        verified: true,
      });
      return {
        ...cached,
        plusOne,
        dropsTradingCards: Boolean(plusOne.dropsCards),
      };
    }

    let appData: NonNullable<SteamAppDetailsPayload[string]['data']> | null = null;
    try {
      const apiUrl = `https://store.steampowered.com/api/appdetails?appids=${appId}&l=${steamLang}&cc=${regionCfg.cc}`;
      const payload = await fetchJson<SteamAppDetailsPayload>(apiUrl, {
        signal,
        fetchFn: this.fetchFn,
      });
      const entry = payload?.[String(appId)];
      if (entry?.success && entry.data) {
        appData = entry.data;
      }
    } catch (err) {
      this.log.debug({ appId, err: String(err) }, 'Steam appdetails fetch failed');
    }

    let html = '';
    try {
      html = await fetchText(
        `https://store.steampowered.com/app/${appId}/?l=english`,
        {
          signal,
          fetchFn: this.fetchFn,
          headers: { Cookie: STEAM_AGE_COOKIE },
        },
      );
    } catch (err) {
      this.log.debug({ appId, err: String(err) }, 'Steam HTML fetch failed');
    }

    if (!appData && !html) return null;

    const appType = appData?.type ?? 'game';
    const po = appData?.price_overview;
    const hasPaidPrice = (po?.initial ?? 0) > 0;
    const isFreeToPlay = Boolean(appData?.is_free) && !hasPaidPrice;

    const categories = appData?.categories ?? [];
    const hasTradingCards =
      categories.some((c) => c.id === TRADING_CARDS_CATEGORY_ID) ||
      /Steam Trading Cards/i.test(html);

    const profileFeaturesLimited = /Profile Features Limited/i.test(html);
    const steamIsLearning = /Steam is learning about this game/i.test(html);
    const isNoCostStorePromo =
      /Free to keep when you get it before/i.test(html) ||
      (po?.discount_percent === 100 && deal.source === 'steam');

    let promoEndsAt: string | null = null;
    const freeKeepMatch = html.match(
      /Free to keep when you get it before\s+([^.<\n]{4,45})/i,
    );
    if (freeKeepMatch) {
      promoEndsAt = parseSteamPromoDate(freeKeepMatch[1]);
    }

    let freeWeekendEndsAt: string | null = null;
    if (/game_area_purchase_game_free_weekend/i.test(html) || /play\s+for\s+free!\s*ends\s+in/i.test(html)) {
      const rel = html.match(/ends\s+in\s+(\d+\s+days?(?:\s+\d+\s+hours?)?|\d+\s+hours?(?:\s+\d+\s+min)?)/i);
      if (rel) {
        freeWeekendEndsAt = parseRelativeDurationToEndDate(rel[1]);
      }
    }

    let reviewPercent: number | null = null;
    let reviewCount: number | null = null;
    let reviewSummaryText: string | null = null;
    const revMatch =
      html.match(/(\d{1,3})%\s+of\s+the\s+([\d,]+)\s+user\s+reviews\s+for\s+this\s+game/i) ??
      html.match(/(\d{1,3})%\s+of\s+the\s+([\d,]+)\s+user\s+reviews/i);
    if (revMatch) {
      reviewPercent = Number.parseInt(revMatch[1], 10);
      reviewCount = Number.parseInt(revMatch[2].replace(/,/g, ''), 10);
      const summaryMatch = html.match(
        /class="game_review_summary[^"]*"[^>]*>([^<]+)</i,
      );
      reviewSummaryText = summaryMatch
        ? decodeHtmlEntities(summaryMatch[1].trim())
        : null;
    }

    const originalPriceText =
      po?.initial_formatted && po.initial_formatted.trim().length > 0
        ? po.initial_formatted.trim()
        : po?.final_formatted && po.discount_percent === 0
          ? po.final_formatted.trim()
          : null;

    const plusOne = evaluateSteamPlusOne({
      platform: deal.platform,
      source: deal.source,
      dealType: deal.dealType,
      appType,
      isFreeToPlay,
      hasPaidPrice,
      profileFeaturesLimited,
      steamIsLearning,
      hasTradingCards,
      isNoCostStorePromo,
      verified: html.length > 0 || appData !== null,
    });

    const enrichment: SteamEnrichment = {
      appId,
      appType,
      name: appData?.name ?? '',
      shortDescription: appData?.short_description
        ? stripHtml(appData.short_description)
        : null,
      headerImage: appData?.header_image ?? `https://shared.akamai.steamstatic.com/store_item_assets/steam/apps/${appId}/header.jpg`,
      originalPriceText,
      originalPriceCents: po?.initial ?? null,
      currency: po?.currency ?? null,
      discountPercent: po?.discount_percent ?? null,
      isFreeToPlay,
      profileFeaturesLimited,
      steamIsLearning,
      hasTradingCards,
      dropsTradingCards: Boolean(plusOne.dropsCards),
      achievementsCount: appData?.achievements?.total ?? null,
      reviewPercent,
      reviewCount,
      reviewSummaryText,
      genres: (appData?.genres ?? []).map((g) => g.description).slice(0, 4),
      promoEndsAt,
      freeWeekendEndsAt,
      isNoCostStorePromo,
      plusOne,
    };

    if (this.dealsRepo && (appData || html)) {
      this.dealsRepo.setSteamCache(appId, cacheKey, enrichment);
    }

    return enrichment;
  }

  async enrichDeals(deals: GameDeal[], signal?: AbortSignal): Promise<GameDeal[]> {
    const priorityOf = (d: GameDeal): number => {
      switch (d.dealType) {
        case 'steam_key':
          return 0;
        case 'free_to_keep':
          return 1;
        case 'free_weekend':
          return 2;
        case 'dlc':
          return 3;
        case 'beta':
          return 4;
        case 'loot':
          return 5;
      }
    };

    const output: GameDeal[] = [...deals];
    const steamIndices = deals
      .map((deal, idx) => ({ deal, idx }))
      .filter(({ deal }) => deal.platform === 'steam')
      .sort((a, b) => priorityOf(a.deal) - priorityOf(b.deal));

    let enrichedCount = 0;

    for (const { deal, idx } of steamIndices) {
      if (enrichedCount >= this.maxEnrichPerCycle) {
        output[idx] = {
          ...deal,
          steam: deal.steam ?? null,
        };
        continue;
      }

      let appId = deal.steamAppId;
      if (!appId) {
        appId = await this.resolveAppId(deal.title, signal);
        if (this.delayMs > 0) {
          await new Promise((r) => setTimeout(r, Math.floor(this.delayMs / 2)));
        }
      }

      if (!appId) {
        output[idx] = deal;
        continue;
      }

      const enrichment = await this.fetchEnrichment(
        appId,
        {
          source: deal.source,
          platform: deal.platform,
          dealType: deal.dealType,
        },
        signal,
      );
      enrichedCount++;

      if (this.delayMs > 0) {
        await new Promise((r) => setTimeout(r, this.delayMs));
      }

      if (!enrichment) {
        output[idx] = { ...deal, steamAppId: appId };
        continue;
      }

      // Refine dealType if Steam reveals it's actually a DLC or an external key for a paid game
      let dealType = deal.dealType;
      if (enrichment.appType.toLowerCase() === 'dlc' && dealType !== 'loot') {
        dealType = 'dlc';
      } else if (
        dealType === 'free_to_keep' &&
        deal.source === 'other' &&
        enrichment.appType.toLowerCase() === 'game' &&
        enrichment.discountPercent !== null &&
        enrichment.discountPercent < 100 &&
        !enrichment.isFreeToPlay
      ) {
        dealType = 'steam_key';
      }

      const updatedPlusOne = evaluateSteamPlusOne({
        platform: deal.platform,
        source: deal.source,
        dealType,
        appType: enrichment.appType,
        isFreeToPlay: enrichment.isFreeToPlay,
        hasPaidPrice: (enrichment.originalPriceCents ?? 0) > 0,
        profileFeaturesLimited: enrichment.profileFeaturesLimited,
        steamIsLearning: enrichment.steamIsLearning,
        hasTradingCards: enrichment.hasTradingCards,
        isNoCostStorePromo: enrichment.isNoCostStorePromo,
        verified: true,
      });

      const finalEnrichment: SteamEnrichment = {
        ...enrichment,
        plusOne: updatedPlusOne,
        dropsTradingCards: Boolean(updatedPlusOne.dropsCards),
      };

      const endsAt =
        deal.endsAt ??
        (dealType === 'free_weekend'
          ? finalEnrichment.freeWeekendEndsAt
          : finalEnrichment.promoEndsAt) ??
        null;

      const preferSteamHeader =
        !deal.imageUrl || /img\.gg\.deals/i.test(deal.imageUrl);

      output[idx] = {
        ...deal,
        dealType,
        steamAppId: appId,
        storeUrl: deal.storeUrl ?? `https://store.steampowered.com/app/${appId}/`,
        description:
          finalEnrichment.shortDescription && finalEnrichment.shortDescription.length > 20
            ? finalEnrichment.shortDescription
            : deal.description,
        imageUrl: preferSteamHeader
          ? (finalEnrichment.headerImage ?? deal.imageUrl)
          : deal.imageUrl,
        originalPriceText: deal.originalPriceText ?? finalEnrichment.originalPriceText,
        endsAt,
        steam: finalEnrichment,
      };
    }

    return output;
  }
}
