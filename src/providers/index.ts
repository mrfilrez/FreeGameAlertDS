import type { ProviderName } from '../config/env.js';
import type { DealProvider } from './base.js';
import { BlueskyFgfProvider } from './blueskyFgfProvider.js';
import { CheapSharkProvider } from './cheapSharkProvider.js';
import { EpicProvider } from './epicProvider.js';
import { GamerPowerProvider } from './gamerPowerProvider.js';
import { GgDealsRssProvider } from './ggDealsRssProvider.js';
import { ItadProvider } from './itadProvider.js';
import { SteamFreeWeekendProvider } from './steamFreeWeekendProvider.js';
import { SteamStoreProvider } from './steamStoreProvider.js';

export type { DealProvider, ProviderContext } from './base.js';

export function createProviders(enabledNames?: ProviderName[]): DealProvider[] {
  const all: DealProvider[] = [
    new EpicProvider(),
    new SteamStoreProvider(),
    new SteamFreeWeekendProvider(),
    new GamerPowerProvider(),
    new CheapSharkProvider(),
    new BlueskyFgfProvider(),
    new GgDealsRssProvider(),
    new ItadProvider(),
  ];

  if (!enabledNames || enabledNames.length === 0) {
    return all;
  }
  const set = new Set<ProviderName>(enabledNames);
  return all.filter((p) => set.has(p.name));
}
