import { describe, expect, it } from 'vitest';
import type { DealProvider } from '../../src/providers/base.js';
import { DealAggregator } from '../../src/services/dealAggregator.js';

describe('DealAggregator', () => {
  it('merges duplicate Epic deals across official API and GamerPower, keeping direct URL and worth', async () => {
    const epicProvider: DealProvider = {
      name: 'epic',
      fetchDeals: async () => [
        {
          provider: 'epic',
          externalId: 'epic:1',
          title: 'Monument Valley 3',
          description: 'Relaxing puzzle game',
          dealType: 'free_to_keep',
          source: 'epic',
          platform: 'epic',
          url: 'https://store.epicgames.com/ru/p/monument-valley-3',
          directUrl: 'https://store.epicgames.com/ru/p/monument-valley-3',
          imageUrl: 'https://cdn1.epicgames.com/wide.png',
          originalPriceText: null,
          endsAt: '2027-01-05T16:00:00.000Z',
        },
      ],
    };

    const gpProvider: DealProvider = {
      name: 'gamerpower',
      fetchDeals: async () => [
        {
          provider: 'gamerpower',
          externalId: 'gp:3918',
          title: 'Monument Valley 3 (Epic Games) Giveaway',
          description: 'Monument Valley 3 is free on Epic Games Store right now — claim it to keep forever!',
          instructions: '1. Open Epic Games Store. 2. Click Get.',
          dealType: 'free_to_keep',
          source: 'epic',
          platform: 'epic',
          url: 'https://www.gamerpower.com/open/monument-valley-3',
          directUrl: 'https://www.gamerpower.com/open/monument-valley-3',
          originalPriceText: '$14.99',
          originalPriceUsd: 14.99,
          endsAt: '2027-01-05T23:59:00.000Z',
          attribution: 'GamerPower.com',
        },
      ],
    };

    const aggregator = new DealAggregator([epicProvider, gpProvider]);
    const res = await aggregator.run({
      locale: 'ru',
      steamRegion: 'ua',
      now: new Date('2026-12-28T12:00:00Z'),
    });

    expect(res.rawCount).toBe(2);
    expect(res.deals).toHaveLength(1);
    const deal = res.deals[0];
    expect(deal.title).toBe('Monument Valley 3');
    expect(deal.directUrl).toBe('https://store.epicgames.com/ru/p/monument-valley-3');
    expect(deal.originalPriceText).toBe('$14.99');
    expect(deal.originalPriceUsd).toBe(14.99);
    expect(deal.attribution).toBe('GamerPower.com');
    expect(deal.providers).toContain('epic');
    expect(deal.providers).toContain('gamerpower');
  });

  it('keeps Fanatical and Lenovo keys for the same Steam game separate by source and drops expired deals', async () => {
    const p: DealProvider = {
      name: 'gamerpower',
      fetchDeals: async () => [
        {
          provider: 'gamerpower',
          externalId: '1',
          title: 'Prey',
          dealType: 'steam_key',
          source: 'fanatical',
          platform: 'steam',
          steamAppId: 480490,
          url: 'https://www.fanatical.com/prey',
          endsAt: '2027-01-05T00:00:00Z',
        },
        {
          provider: 'gamerpower',
          externalId: '2',
          title: 'Prey',
          dealType: 'steam_key',
          source: 'lenovo',
          platform: 'steam',
          steamAppId: 480490,
          url: 'https://gaming.lenovo.com/prey',
          endsAt: '2027-01-05T00:00:00Z',
        },
        {
          provider: 'gamerpower',
          externalId: '3',
          title: 'Expired Game',
          dealType: 'free_to_keep',
          source: 'gog',
          platform: 'gog',
          url: 'https://www.gog.com/expired',
          endsAt: '2025-01-01T00:00:00Z',
        },
      ],
    };

    const aggregator = new DealAggregator([p]);
    const res = await aggregator.run({
      locale: 'ru',
      steamRegion: 'ua',
      now: new Date('2026-12-28T12:00:00Z'),
    });

    expect(res.deals).toHaveLength(2);
    expect(res.deals.map((d) => d.source).sort()).toEqual(['fanatical', 'lenovo']);
  });

  it('merges Reddit-only Bluesky Steam deal with GG.deals Lenovo drop, upgrading source and URL', async () => {
    const bsky: DealProvider = {
      name: 'bluesky_fgf',
      fetchDeals: async () => [
        {
          provider: 'bluesky_fgf',
          externalId: 'bsky:prey',
          title: 'Prey',
          dealType: 'steam_key',
          source: 'other',
          sourceName: 'r/FreeGameFindings (Reddit)',
          platform: 'steam',
          url: 'https://redd.it/1yrwsi4',
          directUrl: 'https://redd.it/1yrwsi4',
        },
      ],
    };

    const gg: DealProvider = {
      name: 'ggdeals_rss',
      fetchDeals: async () => [
        {
          provider: 'ggdeals_rss',
          externalId: 'gg:prey',
          title: 'Prey',
          dealType: 'steam_key',
          source: 'lenovo',
          sourceName: 'Lenovo Gaming',
          platform: 'steam',
          url: 'https://gg.deals/freebie/prey-lenovo/',
          directUrl: 'https://gg.deals/freebie/prey-lenovo/',
        },
      ],
    };

    const res = await new DealAggregator([bsky, gg]).run({
      locale: 'ru',
      steamRegion: 'ua',
      now: new Date('2026-12-28T12:00:00Z'),
    });

    expect(res.deals).toHaveLength(1);
    expect(res.deals[0].source).toBe('lenovo');
    expect(res.deals[0].sourceName).toBe('Lenovo Gaming');
    expect(res.deals[0].dealType).toBe('steam_key');
    expect(res.deals[0].directUrl).toBe('https://gg.deals/freebie/prey-lenovo/');
    expect(res.deals[0].providers.sort()).toEqual(['bluesky_fgf', 'ggdeals_rss']);
  });

  it('enforces Epic invariant preventing any provider from producing epic+steam deal', async () => {
    const badProvider: DealProvider = {
      name: 'cheapshark',
      fetchDeals: async () => [
        {
          provider: 'cheapshark',
          externalId: 'cs:bad',
          title: 'Monument Valley 3',
          dealType: 'steam_key',
          source: 'epic',
          platform: 'steam',
          steamAppId: 3132930,
          storeUrl: 'https://store.steampowered.com/app/3132930/',
          url: 'https://www.cheapshark.com/redirect?dealID=bad',
        },
      ],
    };

    const res = await new DealAggregator([badProvider]).run({
      locale: 'ru',
      steamRegion: 'ua',
      now: new Date('2026-12-28T12:00:00Z'),
    });

    expect(res.deals).toHaveLength(1);
    expect(res.deals[0].source).toBe('epic');
    expect(res.deals[0].platform).toBe('epic');
    expect(res.deals[0].dealType).toBe('free_to_keep');
    expect(res.deals[0].steamAppId).toBeNull();
    expect(res.deals[0].storeUrl).toBeNull();
  });
  it('keeps different known Steam key merchants separate even before AppID resolution', async () => {
    const p: DealProvider = {
      name: 'gamerpower',
      fetchDeals: async () => [
        { provider: 'gamerpower', externalId: '1', title: 'Prey', dealType: 'steam_key', source: 'fanatical', platform: 'steam', url: 'https://fanatical.com/prey' },
        { provider: 'gamerpower', externalId: '2', title: 'Prey', dealType: 'steam_key', source: 'lenovo', platform: 'steam', url: 'https://gaming.lenovo.com/prey' },
      ],
    };
    const result = await new DealAggregator([p]).run({ locale: 'ru', steamRegion: 'ua' });
    expect(result.deals).toHaveLength(2);
    expect(new Set(result.deals.map(d => d.dedupeKey)).size).toBe(2);
  });

});
