import type { GameDeal } from '../types/deal.js';
import type { DealFilters } from '../types/settings.js';

export function matchesGuildFilters(
  deal: GameDeal,
  filters: DealFilters,
): boolean {
  if (
    filters.enabledSources.length > 0 &&
    !filters.enabledSources.includes(deal.source)
  ) {
    return false;
  }

  if (
    filters.enabledPlatforms.length > 0 &&
    !filters.enabledPlatforms.includes(deal.platform)
  ) {
    return false;
  }

  switch (deal.dealType) {
    case 'free_to_keep':
      if (!filters.includeFreeToKeep) return false;
      break;
    case 'steam_key':
      if (!filters.includeSteamKeys) return false;
      break;
    case 'free_weekend':
      if (!filters.includeFreeWeekends) return false;
      break;
    case 'dlc':
      if (!filters.includeDlc) return false;
      break;
    case 'loot':
      if (!filters.includeLoot) return false;
      break;
    case 'beta':
      if (!filters.includeBeta) return false;
      break;
  }

  if (filters.onlySteamPlusOne) {
    if (deal.steam?.plusOne.status !== 'yes') return false;
  }

  if (filters.minOriginalPriceUsd > 0) {
    // If price is known and strictly below threshold, exclude.
    // If price is unknown (null), allow only if min price isn't set or treat unknown as 0.
    const price = deal.originalPriceUsd ?? 0;
    if (price < filters.minOriginalPriceUsd) return false;
  }

  if (filters.excludedKeywords.length > 0) {
    const haystack = `${deal.title} ${deal.description ?? ''} ${deal.sourceName}`.toLowerCase();
    for (const kw of filters.excludedKeywords) {
      const clean = kw.trim().toLowerCase();
      if (clean && haystack.includes(clean)) {
        return false;
      }
    }
  }

  return true;
}
