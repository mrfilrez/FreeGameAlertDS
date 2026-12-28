import { describe, expect, it } from 'vitest';
import { evaluateSteamPlusOne, SteamEnricher } from '../../src/services/steamEnricher.js';
import type { GameDeal } from '../../src/types/deal.js';

describe('evaluateSteamPlusOne', () => {
  it('returns na for non-Steam platforms', () => {
    const res = evaluateSteamPlusOne({
      platform: 'epic',
      source: 'epic',
      dealType: 'free_to_keep',
    });
    expect(res).toEqual({
      status: 'na',
      givesPlusOne: false,
      dropsCards: false,
      reasonCode: 'not_steam',
    });
  });

  it('returns yes (+1) and dropsCards=true for valid retail Steam key with cards', () => {
    const res = evaluateSteamPlusOne({
      platform: 'steam',
      source: 'fanatical',
      dealType: 'steam_key',
      appType: 'game',
      hasPaidPrice: true,
      hasTradingCards: true,
      profileFeaturesLimited: false,
      steamIsLearning: false,
      verified: true,
    });
    expect(res).toEqual({
      status: 'yes',
      givesPlusOne: true,
      dropsCards: true,
      reasonCode: 'retail_steam_key',
    });
  });

  it('returns yes (+1) and dropsCards=false for valid retail Steam key without cards', () => {
    const res = evaluateSteamPlusOne({
      platform: 'steam',
      source: 'lenovo',
      dealType: 'steam_key',
      appType: 'game',
      hasPaidPrice: true,
      hasTradingCards: false,
      verified: true,
    });
    expect(res.status).toBe('yes');
    expect(res.givesPlusOne).toBe(true);
    expect(res.dropsCards).toBe(false);
    expect(res.reasonCode).toBe('retail_steam_key');
  });

  it('returns no for direct Steam Store no-cost promo', () => {
    const res = evaluateSteamPlusOne({
      platform: 'steam',
      source: 'steam',
      dealType: 'free_to_keep',
      appType: 'game',
      hasTradingCards: true,
      isNoCostStorePromo: true,
      verified: true,
    });
    expect(res).toEqual({
      status: 'no',
      givesPlusOne: false,
      dropsCards: false,
      reasonCode: 'steam_store_no_cost',
    });
  });

  it('returns no for Free Weekend', () => {
    const res = evaluateSteamPlusOne({
      platform: 'steam',
      source: 'steam',
      dealType: 'free_weekend',
      appType: 'game',
      hasTradingCards: true,
      verified: true,
    });
    expect(res.status).toBe('no');
    expect(res.reasonCode).toBe('free_weekend');
    expect(res.dropsCards).toBe(false);
  });

  it('returns no for Profile Features Limited even on retail Steam key', () => {
    const res = evaluateSteamPlusOne({
      platform: 'steam',
      source: 'fanatical',
      dealType: 'steam_key',
      appType: 'game',
      profileFeaturesLimited: true,
      verified: true,
    });
    expect(res.status).toBe('no');
    expect(res.reasonCode).toBe('profile_features_limited');
  });

  it('returns no for Steam is learning about this game', () => {
    const res = evaluateSteamPlusOne({
      platform: 'steam',
      source: 'alienware',
      dealType: 'steam_key',
      appType: 'game',
      steamIsLearning: true,
      verified: true,
    });
    expect(res.status).toBe('no');
    expect(res.reasonCode).toBe('steam_learning');
  });

  it('returns no for DLC, loot, beta, or non-game appType', () => {
    for (const dealType of ['dlc', 'loot', 'beta'] as const) {
      const res = evaluateSteamPlusOne({
        platform: 'steam',
        source: 'steam',
        dealType,
        appType: 'game',
        verified: true,
      });
      expect(res.status).toBe('no');
      expect(res.reasonCode).toBe('not_base_game');
    }

    const dlcApp = evaluateSteamPlusOne({
      platform: 'steam',
      source: 'fanatical',
      dealType: 'steam_key',
      appType: 'dlc',
      verified: true,
    });
    expect(dlcApp.status).toBe('no');
    expect(dlcApp.reasonCode).toBe('not_base_game');
  });

  it('returns no for permanent Free-to-Play games', () => {
    const res = evaluateSteamPlusOne({
      platform: 'steam',
      source: 'steam',
      dealType: 'free_to_keep',
      appType: 'game',
      isFreeToPlay: true,
      hasPaidPrice: false,
      verified: true,
    });
    expect(res.status).toBe('no');
    expect(res.reasonCode).toBe('f2p_game');
  });

  it('returns unknown when Steam page verification failed', () => {
    const res = evaluateSteamPlusOne({
      platform: 'steam',
      source: 'fanatical',
      dealType: 'steam_key',
      verified: false,
    });
    expect(res).toEqual({
      status: 'unknown',
      givesPlusOne: null,
      dropsCards: null,
      reasonCode: 'unverified',
    });
  });
});

describe('SteamEnricher prioritization', () => {
  it('enriches steam_key before loot when maxEnrichPerCycle is limited and keeps original order', async () => {
    const requestedUrls: string[] = [];
    const fetchFn = (async (input: string | URL | Request) => {
      const url = String(input);
      requestedUrls.push(url);
      if (url.includes('appdetails?appids=480490')) {
        return new Response(
          JSON.stringify({
            '480490': {
              success: true,
              data: {
                type: 'game',
                name: 'Prey',
                is_free: false,
                short_description: 'Sci-fi thriller aboard Talos I.',
                price_overview: { initial: 2999, final: 2999, discount_percent: 0, initial_formatted: '$29.99' },
              },
            },
          }),
          { status: 200 },
        );
      }
      return new Response('<html>90% of the 33,400 user reviews</html>', { status: 200 });
    }) as typeof fetch;

    const baseDeal: GameDeal = {
      id: 'd-loot',
      dedupeKey: 'k-loot',
      title: 'Loot Box',
      normalizedTitle: 'loot box',
      description: null,
      instructions: null,
      dealType: 'loot',
      source: 'alienware',
      sourceName: 'Alienware Arena',
      platform: 'steam',
      url: 'https://na.alienwarearena.com/',
      directUrl: 'https://na.alienwarearena.com/',
      storeUrl: null,
      imageUrl: null,
      thumbnailUrl: null,
      originalPriceText: null,
      originalPriceUsd: null,
      discountPercent: null,
      startsAt: null,
      endsAt: null,
      publishedAt: null,
      steamAppId: 111111,
      steam: null,
      providers: ['gamerpower'],
      attribution: null,
      isActive: true,
    };

    const keyDeal: GameDeal = {
      ...baseDeal,
      id: 'd-key',
      dedupeKey: 'k-key',
      title: 'Prey',
      normalizedTitle: 'prey',
      dealType: 'steam_key',
      source: 'fanatical',
      sourceName: 'Fanatical',
      steamAppId: 480490,
    };

    const enricher = new SteamEnricher({ fetchFn, delayMs: 0, maxEnrichPerCycle: 1 });
    const out = await enricher.enrichDeals([baseDeal, keyDeal]);

    // Original order preserved
    expect(out[0].id).toBe('d-loot');
    expect(out[1].id).toBe('d-key');
    // Budget spent on steam_key (480490), not loot (111111)
    expect(out[0].steam).toBeNull();
    expect(out[1].steam?.plusOne.status).toBe('yes');
    expect(requestedUrls.some((u) => u.includes('111111'))).toBe(false);
    expect(requestedUrls.some((u) => u.includes('480490'))).toBe(true);
  });

  it('picks all-time reviews for this game over last 30 days and replaces img.gg.deals banner with clean Steam header', async () => {
    const fetchFn = (async (input: string | URL | Request) => {
      const url = String(input);
      if (url.includes('appdetails?appids=480490')) {
        return new Response(
          JSON.stringify({
            '480490': {
              success: true,
              data: {
                type: 'game',
                name: 'Prey',
                is_free: false,
                header_image: 'https://shared.akamai.steamstatic.com/store_item_assets/steam/apps/480490/header.jpg',
                price_overview: { initial: 2999, final: 599, discount_percent: 80, initial_formatted: '$29.99' },
              },
            },
          }),
          { status: 200 },
        );
      }
      return new Response(
        '<html><span class="game_review_summary positive">Very Positive</span> 92% of the 176 user reviews in the last 30 days are positive. 91% of the 22,596 user reviews for this game are positive.</html>',
        { status: 200 },
      );
    }) as typeof fetch;

    const deal: GameDeal = {
      id: 'd-prey',
      dedupeKey: 'k-prey',
      title: 'Prey',
      normalizedTitle: 'prey',
      description: null,
      instructions: null,
      dealType: 'free_to_keep',
      source: 'other',
      sourceName: 'r/FreeGameFindings (Reddit)',
      platform: 'steam',
      url: 'https://gg.deals/freebie/prey-lenovo/',
      directUrl: 'https://gg.deals/freebie/prey-lenovo/',
      storeUrl: null,
      imageUrl: 'https://img.gg.deals/prey_banner.jpg',
      thumbnailUrl: null,
      originalPriceText: null,
      originalPriceUsd: null,
      discountPercent: null,
      startsAt: null,
      endsAt: null,
      publishedAt: null,
      steamAppId: 480490,
      steam: null,
      providers: ['ggdeals_rss'],
      attribution: null,
      isActive: true,
    };

    const [out] = await new SteamEnricher({ fetchFn, delayMs: 0 }).enrichDeals([deal]);
    expect(out.steam?.reviewPercent).toBe(91);
    expect(out.steam?.reviewCount).toBe(22596);
    expect(out.imageUrl).toContain('steamstatic.com');
    expect(out.dealType).toBe('steam_key');
    expect(out.steam?.plusOne.status).toBe('yes');
  });
});
