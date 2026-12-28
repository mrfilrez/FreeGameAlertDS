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
});
