import { describe, expect, it } from 'vitest';
import { BlueskyFgfProvider } from '../../src/providers/blueskyFgfProvider.js';
import { CheapSharkProvider } from '../../src/providers/cheapSharkProvider.js';
import { EpicProvider } from '../../src/providers/epicProvider.js';
import { GamerPowerProvider } from '../../src/providers/gamerPowerProvider.js';
import { GgDealsRssProvider } from '../../src/providers/ggDealsRssProvider.js';
import { SteamFreeWeekendProvider } from '../../src/providers/steamFreeWeekendProvider.js';
import { SteamStoreProvider } from '../../src/providers/steamStoreProvider.js';

function mockJsonResponse(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

function mockTextResponse(text: string, status = 200, headers: Record<string, string> = {}): Response {
  return new Response(text, { status, headers });
}

describe('providers (mocked HTTP)', () => {
  const fixedNow = new Date('2026-12-28T12:00:00Z');

  it('EpicProvider extracts active discountPercentage===0 offers and skips mystery placeholders', async () => {
    const fetchFn = (async () =>
      mockJsonResponse({
        data: {
          Catalog: {
            searchStore: {
              elements: [
                {
                  id: 'mv3',
                  title: 'Monument Valley 3',
                  description: 'Puzzle game',
                  productSlug: 'monument-valley-3',
                  keyImages: [{ type: 'OfferImageWide', url: 'https://cdn.epicgames.com/mv3.png' }],
                  price: { totalPrice: { originalPrice: 1499, fmtPrice: { originalPrice: '$14.99' } } },
                  promotions: {
                    promotionalOffers: [
                      {
                        promotionalOffers: [
                          {
                            startDate: '2026-12-27T16:00:00.000Z',
                            endDate: '2026-12-29T16:00:00.000Z',
                            discountSetting: { discountPercentage: 0 },
                          },
                        ],
                      },
                    ],
                  },
                },
                {
                  id: 'myst',
                  title: 'Mystery Game 13 - Holiday Sale 2026',
                  promotions: {
                    promotionalOffers: [
                      {
                        promotionalOffers: [
                          {
                            startDate: '2026-12-27T16:00:00.000Z',
                            endDate: '2026-12-29T16:00:00.000Z',
                            discountSetting: { discountPercentage: 0 },
                          },
                        ],
                      },
                    ],
                  },
                },
                {
                  id: 'paid',
                  title: 'Half Off Game',
                  promotions: {
                    promotionalOffers: [
                      {
                        promotionalOffers: [
                          {
                            startDate: '2026-12-27T16:00:00.000Z',
                            endDate: '2026-12-29T16:00:00.000Z',
                            discountSetting: { discountPercentage: 50 },
                          },
                        ],
                      },
                    ],
                  },
                },
              ],
            },
          },
        },
      })) as typeof fetch;

    const deals = await new EpicProvider().fetchDeals({
      locale: 'ru',
      steamRegion: 'ua',
      now: fixedNow,
      fetchFn,
    });

    expect(deals).toHaveLength(1);
    expect(deals[0].title).toBe('Monument Valley 3');
    expect(deals[0].source).toBe('epic');
    expect(deals[0].originalPriceText).toBe('$14.99');
  });

  it('SteamStoreProvider keeps only $0.00/-100% deals and drops partial discounts', async () => {
    const html = `
      <a href="https://store.steampowered.com/app/24010/Train_Sim/" data-ds-appid="24010">
        <span class="title">Train Sim</span>
        <div class="discount_original_price">$29.99</div>
        <div class="discount_final_price">$5.99</div>
      </a>
      <a href="https://store.steampowered.com/app/222621/Holiday_Express/" data-ds-appid="222621">
        <span class="title">Holiday Express</span>
        <div class="discount_pct">-100%</div>
        <div class="discount_original_price">$6.99</div>
        <div class="discount_final_price">$0.00</div>
      </a>
    `;
    const fetchFn = (async () => mockJsonResponse({ success: 1, results_html: html })) as typeof fetch;
    const deals = await new SteamStoreProvider().fetchDeals({
      locale: 'ru',
      steamRegion: 'ua',
      now: fixedNow,
      fetchFn,
    });
    expect(deals).toHaveLength(1);
    expect(deals[0].steamAppId).toBe(222621);
    expect(deals[0].originalPriceUsd).toBe(6.99);
  });

  it('SteamFreeWeekendProvider verifies candidates against live store HTML marker', async () => {
    const rss = `<rss><channel>
      <item><title>Portal 2 Free Weekend is live!</title><link>https://store.steampowered.com/app/620/</link><pubDate>Mon, 28 Dec 2026 08:00:00 +0000</pubDate></item>
      <item><title>Old Game Free Weekend recap</title><link>https://store.steampowered.com/app/999/</link><pubDate>Mon, 28 Dec 2026 08:00:00 +0000</pubDate></item>
    </channel></rss>`;

    const fetchFn = (async (input: string | URL | Request) => {
      const url = String(input);
      if (url.includes('feeds/news.xml')) return mockTextResponse(rss);
      if (url.includes('/featured')) return mockJsonResponse({});
      if (url.includes('/app/620/')) {
        return mockTextResponse(
          '<div id="appHubAppName">Portal 2</div><div class="game_area_purchase_game_free_weekend">Play for free! Ends in 2 days 4 hours</div>',
        );
      }
      return mockTextResponse('<div id="appHubAppName">Old Game</div>');
    }) as typeof fetch;

    const deals = await new SteamFreeWeekendProvider().fetchDeals({
      locale: 'ru',
      steamRegion: 'ua',
      now: fixedNow,
      fetchFn,
    });
    expect(deals).toHaveLength(1);
    expect(deals[0].steamAppId).toBe(620);
    expect(deals[0].dealType).toBe('free_weekend');
    expect(deals[0].endsAt).toBeTruthy();
  });

  it('GamerPowerProvider resolves redirects for Fanatical/Lenovo/Alienware and skips expired entries', async () => {
    const fetchFn = (async (input: string | URL | Request) => {
      const url = String(input);
      if (url.includes('/api/giveaways')) {
        return mockJsonResponse([
          {
            id: 1,
            title: 'Prey (Steam) Key Giveaway',
            worth: '$29.99',
            open_giveaway_url: 'https://www.gamerpower.com/open/prey-fanatical',
            type: 'Game',
            platforms: 'PC, Steam',
            end_date: '2027-01-05 23:59:00',
            status: 'Active',
          },
          {
            id: 2,
            title: 'Old Expired Game',
            worth: '$9.99',
            open_giveaway_url: 'https://www.gamerpower.com/open/expired',
            type: 'Game',
            platforms: 'PC, Steam',
            end_date: '2025-01-01 00:00:00',
            status: 'Active',
          },
        ]);
      }
      if (url.includes('prey-fanatical')) {
        return mockTextResponse('', 301, {
          location: 'https://www.fanatical.com/en/game/prey',
        });
      }
      return mockTextResponse('', 404);
    }) as typeof fetch;

    const deals = await new GamerPowerProvider().fetchDeals({
      locale: 'ru',
      steamRegion: 'ua',
      now: fixedNow,
      fetchFn,
    });

    expect(deals).toHaveLength(1);
    expect(deals[0].source).toBe('fanatical');
    expect(deals[0].dealType).toBe('steam_key');
    expect(deals[0].directUrl).toBe('https://www.fanatical.com/en/game/prey');
    expect(deals[0].attribution).toBe('GamerPower.com');
  });

  it('CheapSharkProvider captures 100% off Fanatical Steam keys and ignores cross-store steamAppID for Epic', async () => {
    const fetchFn = (async () =>
      mockJsonResponse([
        {
          dealID: 'abc',
          title: 'Metro Exodus',
          storeID: '15',
          salePrice: '0.00',
          normalPrice: '29.99',
          savings: '100.000000',
          steamAppID: '412020',
          thumb: 'https://example.com/t.jpg',
        },
        {
          dealID: 'epic-mv3',
          title: 'Monument Valley 3',
          storeID: '25',
          salePrice: '0.00',
          normalPrice: '14.99',
          savings: '100.000000',
          steamAppID: '3132930',
          thumb: 'https://cdn1.epicgames.com/mv3.png',
        },
        {
          dealID: 'def',
          title: 'Not Free',
          storeID: '15',
          salePrice: '1.99',
          normalPrice: '19.99',
          savings: '90.0',
        },
      ])) as typeof fetch;

    const deals = await new CheapSharkProvider().fetchDeals({
      locale: 'ru',
      steamRegion: 'ua',
      now: fixedNow,
      fetchFn,
    });
    expect(deals).toHaveLength(2);
    expect(deals[0].source).toBe('fanatical');
    expect(deals[0].platform).toBe('steam');
    expect(deals[0].dealType).toBe('steam_key');
    expect(deals[0].steamAppId).toBe(412020);

    expect(deals[1].source).toBe('epic');
    expect(deals[1].platform).toBe('epic');
    expect(deals[1].dealType).toBe('free_to_keep');
    expect(deals[1].steamAppId).toBeNull();
    expect(deals[1].storeUrl).toBeNull();
    expect(deals[1].imageUrl).toBe('https://cdn1.epicgames.com/mv3.png');
  });

  it('BlueskyFgfProvider parses [Platform] (Type) posts, labels Reddit-only Steam posts as other, and skips posts >24h old', async () => {
    const fetchFn = (async () =>
      mockJsonResponse({
        feed: [
          {
            post: {
              uri: 'at://1',
              record: {
                text: '[Steam] (Game) Fast Taxi Driver is free! https://store.steampowered.com/app/123456/',
                createdAt: '2026-12-27T14:30:00Z',
              },
            },
          },
          {
            post: {
              uri: 'at://reddit-only',
              record: {
                text: '[Steam] (Game) Prey is free! https://redd.it/1yrwsi4',
                createdAt: '2026-12-28T06:00:00Z',
              },
            },
          },
          {
            post: {
              uri: 'at://stale',
              record: {
                text: '[Steam] (Game) Old Drop is free! https://redd.it/old123',
                createdAt: '2026-12-25T10:00:00Z',
              },
            },
          },
          {
            post: {
              uri: 'at://2',
              record: {
                text: 'Cool video review! Check our TikTok.',
                createdAt: '2026-12-27T15:00:00Z',
              },
            },
          },
        ],
      })) as typeof fetch;

    const deals = await new BlueskyFgfProvider().fetchDeals({
      locale: 'ru',
      steamRegion: 'ua',
      now: fixedNow,
      fetchFn,
    });
    expect(deals).toHaveLength(2);
    expect(deals[0].title).toBe('Fast Taxi Driver');
    expect(deals[0].steamAppId).toBe(123456);
    expect(deals[0].platform).toBe('steam');
    expect(deals[0].source).toBe('steam');

    expect(deals[1].title).toBe('Prey');
    expect(deals[1].platform).toBe('steam');
    expect(deals[1].source).toBe('other');
    expect(deals[1].sourceName).toBe('r/FreeGameFindings (Reddit)');
    expect(deals[1].dealType).toBe('steam_key');
  });

  it('resolves a Reddit-only FGF post to its actual giveaway source, not the Steam reference', async () => {
    const fetchFn = (async (input: string | URL | Request) => {
      const url = String(input);
      if (url.includes('getAuthorFeed')) return mockJsonResponse({ feed: [
        { post: { uri: 'at://evoland', record: { text: '[Steam] (Game) Evoland 2 is free! https://redd.it/1yxdqzj', createdAt: fixedNow.toISOString() } } },
        { post: { uri: 'at://deep', record: { text: '[Steam] (Game) Deep Drift Signal Below is free! https://redd.it/1yx7kfo', createdAt: fixedNow.toISOString() } } },
      ] });
      if (url.includes('/api/v1/access_token')) return mockJsonResponse({ access_token: 'test-token', expires_in: 3600 });
      if (url.includes('/comments/1yxdqzj?')) return mockJsonResponse([{ data: { children: [{ data: {
        id: '1yxdqzj', title: '[Steam] (Game) Evoland 2', link_flair_text: 'Lenovo Queue',
        url_overridden_by_dest: 'https://gaming.lenovo.com/evoland-2-key-drops',
        selftext: 'Steam reference: https://store.steampowered.com/app/359310/',
      } }] } }]);
      if (url.includes('/comments/1yx7kfo?')) return mockJsonResponse([{ data: { children: [{ data: {
        id: '1yx7kfo', title: '[Steam] (Game) Deep Drift Signal Below', link_flair_text: 'F2P To Paid',
        url_overridden_by_dest: 'https://store.steampowered.com/app/4777880/',
      } }] } }]);
      return mockTextResponse('', 404);
    }) as typeof fetch;
    const deals = await new BlueskyFgfProvider({ clientId: 'test', clientSecret: 'secret', userAgent: 'test-agent' }).fetchDeals({
      locale: 'ru', steamRegion: 'ua', now: fixedNow, fetchFn,
    });
    expect(deals).toHaveLength(2);
    expect(deals[0]).toMatchObject({
      source: 'lenovo', sourceName: 'Lenovo Gaming', dealType: 'steam_key',
      url: 'https://redd.it/1yxdqzj',
      directUrl: 'https://gaming.lenovo.com/evoland-2-key-drops', steamAppId: 359310,
    });
    expect(deals[1]).toMatchObject({
      source: 'steam', dealType: 'free_to_keep', steamAppId: 4777880,
    });
  });

  it('keeps the original Reddit thread if public post metadata is unavailable', async () => {
    const fetchFn = (async (input: string | URL | Request) => String(input).includes('getAuthorFeed')
      ? mockJsonResponse({feed: [{post: {record: {text: '[Steam] (Game) Unknown Drop is free! https://redd.it/xyz123', createdAt: fixedNow.toISOString()}}}]})
      : String(input).includes('/api/v1/access_token')
        ? mockJsonResponse({ access_token: 'test-token', expires_in: 3600 })
        : mockTextResponse('Forbidden', 403)) as typeof fetch;
    const [deal] = await new BlueskyFgfProvider({ clientId: 'test', clientSecret: 'secret', userAgent: 'test-agent' }).fetchDeals({
      locale: 'ru', steamRegion: 'ua', now: fixedNow, fetchFn,
    });
    expect(deal.source).toBe('other');
    expect(deal.directUrl).toBe('https://redd.it/xyz123');
  });

  it('GgDealsRssProvider extracts Lenovo drops, skips Epic clickbait, and drops posts >36h old', async () => {
    const xml = `<rss><channel>
      <item>
        <title>FREE Prey Steam key drop is now live on Lenovo Gaming (updated)</title>
        <link>https://gg.deals/freebie/prey-lenovo/</link>
        <pubDate>Mon, 28 Dec 2026 10:00:00 +0000</pubDate>
        <description><![CDATA[<img src="https://img.gg.deals/prey.jpg" /><p>Grab Prey free!</p>]]></description>
      </item>
      <item>
        <title>FREE OldGame Steam key drop is now live on Lenovo Gaming</title>
        <link>https://gg.deals/freebie/oldgame-lenovo/</link>
        <pubDate>Wed, 23 Dec 2026 10:00:00 +0000</pubDate>
      </item>
      <item>
        <title>Epic's twelfth mystery freebie (December 27) is an award-winning game!</title>
        <link>https://gg.deals/freebie/epic-mystery/</link>
        <pubDate>Mon, 28 Dec 2026 10:00:00 +0000</pubDate>
      </item>
    </channel></rss>`;

    const fetchFn = (async () => mockTextResponse(xml)) as typeof fetch;
    const deals = await new GgDealsRssProvider().fetchDeals({
      locale: 'ru',
      steamRegion: 'ua',
      now: fixedNow,
      fetchFn,
    });
    expect(deals).toHaveLength(1);
    expect(deals[0].source).toBe('lenovo');
    expect(deals[0].platform).toBe('steam');
    expect(deals[0].dealType).toBe('steam_key');
    expect(deals[0].title).toBe('Prey');
    expect(deals[0].imageUrl).toBe('https://img.gg.deals/prey.jpg');
  });

  it('GamerPowerProvider resolves redirects for Game items before DLC/Loot items', async () => {
    const redirectOrder: string[] = [];
    const fetchFn = (async (input: string | URL | Request) => {
      const url = String(input);
      if (url.includes('/api/giveaways')) {
        const dlcItems = Array.from({ length: 16 }, (_, idx) => ({
          id: 100 + idx,
          title: `Loot Pack ${idx} (Steam) Key Giveaway`,
          open_giveaway_url: `https://www.gamerpower.com/open/dlc-${idx}`,
          type: 'DLC',
          platforms: 'PC, Steam',
          end_date: '2027-01-10 00:00:00',
          status: 'Active',
        }));
        return mockJsonResponse([
          ...dlcItems,
          {
            id: 999,
            title: 'Real Game (Steam) Key Giveaway',
            worth: '$19.99',
            open_giveaway_url: 'https://www.gamerpower.com/open/real-game',
            type: 'Game',
            platforms: 'PC, Steam',
            end_date: '2027-01-10 00:00:00',
            status: 'Active',
          },
        ]);
      }
      redirectOrder.push(url);
      if (url.includes('real-game')) {
        return mockTextResponse('', 301, { location: 'https://www.fanatical.com/en/game/real-game' });
      }
      return mockTextResponse('', 301, { location: 'https://na.alienwarearena.com/dlc' });
    }) as typeof fetch;

    const deals = await new GamerPowerProvider().fetchDeals({
      locale: 'ru',
      steamRegion: 'ua',
      now: fixedNow,
      fetchFn,
    });

    expect(redirectOrder[0]).toContain('real-game');
    expect(redirectOrder).toHaveLength(15);
    const realGame = deals.find((d) => d.externalId === 'gp:999');
    expect(realGame?.source).toBe('fanatical');
    expect(realGame?.directUrl).toBe('https://www.fanatical.com/en/game/real-game');
  });
});
