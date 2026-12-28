import { describe, expect, it, vi } from 'vitest';
import { PermissionFlagsBits, type Client } from 'discord.js';
import { openDatabase } from '../../src/database/db.js';
import { DealsRepo } from '../../src/database/dealsRepo.js';
import { GuildSettingsRepo } from '../../src/database/guildSettingsRepo.js';
import { StatsRepo } from '../../src/database/statsRepo.js';
import type { DealProvider } from '../../src/providers/base.js';
import { DealAggregator } from '../../src/services/dealAggregator.js';
import { Notifier } from '../../src/services/notifier.js';
import { SteamEnricher } from '../../src/services/steamEnricher.js';

describe('end-to-end mocked pipeline', () => {
  it('fetches, deduplicates, enriches Steam +1, filters, dispatches once, and prevents duplicates on second run', async () => {
    const db = openDatabase(':memory:');
    const settingsRepo = new GuildSettingsRepo(db);
    const dealsRepo = new DealsRepo(db);
    const statsRepo = new StatsRepo(db);

    settingsRepo.patch('guild-1', {
      channelId: 'ch-main',
      freeWeekendChannelId: 'ch-weekend',
      embedStyle: 'detailed',
      filters: { onlySteamPlusOne: false },
    });

    const fanaticalProvider: DealProvider = {
      name: 'gamerpower',
      fetchDeals: async () => [
        {
          provider: 'gamerpower',
          externalId: 'gp:100',
          title: 'Prey (Steam) Key Giveaway',
          description: 'Claim a free Steam key on Fanatical',
          dealType: 'steam_key',
          source: 'fanatical',
          platform: 'steam',
          steamAppId: 480490,
          url: 'https://www.fanatical.com/en/game/prey',
          originalPriceText: '$29.99',
          originalPriceUsd: 29.99,
          endsAt: '2027-01-10T00:00:00Z',
          attribution: 'GamerPower.com',
        },
        {
          provider: 'gamerpower',
          externalId: 'gp:101',
          title: 'Portal 2 Free Weekend',
          dealType: 'free_weekend',
          source: 'steam',
          platform: 'steam',
          steamAppId: 620,
          url: 'https://store.steampowered.com/app/620/',
          endsAt: '2027-01-03T00:00:00Z',
        },
      ],
    };

    const mockFetch = (async (input: string | URL | Request) => {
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
                short_description: 'Sci-fi thriller aboard Talos I.',
                header_image: 'https://cdn.steam/480490.jpg',
                price_overview: { initial: 2999, final: 2999, discount_percent: 0, initial_formatted: '$29.99', final_formatted: '$29.99' },
                categories: [{ id: 29, description: 'Steam Trading Cards' }],
                achievements: { total: 58 },
              },
            },
          }),
          { status: 200 },
        );
      }
      if (url.includes('/app/480490/')) {
        return new Response('<html>90% of the 33,400 user reviews for this game are positive.</html>', { status: 200 });
      }
      if (url.includes('appdetails?appids=620')) {
        return new Response(
          JSON.stringify({
            '620': {
              success: true,
              data: {
                type: 'game',
                name: 'Portal 2',
                is_free: false,
                short_description: 'Co-op puzzle adventure.',
                header_image: 'https://cdn.steam/620.jpg',
                price_overview: { initial: 999, final: 999, discount_percent: 0, initial_formatted: '$9.99', final_formatted: '$9.99' },
              },
            },
          }),
          { status: 200 },
        );
      }
      return new Response('<html></html>', { status: 200 });
    }) as typeof fetch;

    const enricher = new SteamEnricher({ dealsRepo, fetchFn: mockFetch, delayMs: 0 });
    const aggregator = new DealAggregator([fanaticalProvider], { enricher, dealsRepo, statsRepo });

    const sentByChannel: Record<string, unknown[]> = { 'ch-main': [], 'ch-weekend': [] };
    const makeChannel = (id: string) => ({
      id,
      isTextBased: () => true,
      isDMBased: () => false,
      guild: { members: { me: {} } },
      permissionsFor: () => ({
        has: (perm: bigint) =>
          perm === PermissionFlagsBits.SendMessages || perm === PermissionFlagsBits.EmbedLinks,
      }),
      send: vi.fn(async (payload: unknown) => {
        sentByChannel[id].push(payload);
        return { id: `msg-${id}-${sentByChannel[id].length}` };
      }),
    });

    const mockClient = {
      channels: {
        fetch: vi.fn(async (id: string) => makeChannel(id)),
      },
    } as unknown as Client;

    const notifier = new Notifier(mockClient, settingsRepo, dealsRepo, { spacingMs: 0 });

    const run1 = await aggregator.run({
      locale: 'ru',
      steamRegion: 'ua',
      now: new Date('2026-12-28T12:00:00Z'),
    });
    expect(run1.deals).toHaveLength(2);
    const prey = run1.deals.find((d) => d.steamAppId === 480490)!;
    expect(prey.steam?.plusOne.status).toBe('yes');
    expect(prey.steam?.dropsTradingCards).toBe(true);

    const n1 = await notifier.dispatch(run1.deals);
    expect(n1.sent).toBe(2);
    expect(n1.failed).toBe(0);
    expect(sentByChannel['ch-main']).toHaveLength(1);
    expect(sentByChannel['ch-weekend']).toHaveLength(1);

    // Second dispatch must send 0 duplicates!
    const n2 = await notifier.dispatch(run1.deals);
    expect(n2.sent).toBe(0);
    expect(n2.skippedDuplicates).toBe(2);
    db.close();
  });
});
