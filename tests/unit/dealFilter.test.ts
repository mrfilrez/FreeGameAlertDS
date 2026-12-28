import { describe, expect, it } from 'vitest';
import { createDefaultGuildSettings } from '../../src/config/constants.js';
import { matchesGuildFilters } from '../../src/services/dealFilter.js';
import { getSampleDeals } from '../../src/services/embedBuilder.js';

describe('matchesGuildFilters', () => {
  const [fanaticalKey, epicFree, steamWeekend] = getSampleDeals();

  it('passes default filters for game, key, and free weekend', () => {
    const f = createDefaultGuildSettings('g1').filters;
    expect(matchesGuildFilters(fanaticalKey, f)).toBe(true);
    expect(matchesGuildFilters(epicFree, f)).toBe(true);
    expect(matchesGuildFilters(steamWeekend, f)).toBe(true);
  });

  it('filters by source and platform', () => {
    const f = { ...createDefaultGuildSettings('g1').filters, enabledSources: ['epic' as const] };
    expect(matchesGuildFilters(epicFree, f)).toBe(true);
    expect(matchesGuildFilters(fanaticalKey, f)).toBe(false);

    const fp = { ...createDefaultGuildSettings('g1').filters, enabledPlatforms: ['steam' as const] };
    expect(matchesGuildFilters(fanaticalKey, fp)).toBe(true);
    expect(matchesGuildFilters(epicFree, fp)).toBe(false);
  });

  it('filters by deal types', () => {
    const f = {
      ...createDefaultGuildSettings('g1').filters,
      includeFreeWeekends: false,
      includeSteamKeys: false,
    };
    expect(matchesGuildFilters(epicFree, f)).toBe(true);
    expect(matchesGuildFilters(fanaticalKey, f)).toBe(false);
    expect(matchesGuildFilters(steamWeekend, f)).toBe(false);
  });

  it('enforces onlySteamPlusOne', () => {
    const f = { ...createDefaultGuildSettings('g1').filters, onlySteamPlusOne: true };
    expect(matchesGuildFilters(fanaticalKey, f)).toBe(true);
    expect(matchesGuildFilters(epicFree, f)).toBe(false);
    expect(matchesGuildFilters(steamWeekend, f)).toBe(false);
  });

  it('enforces minOriginalPriceUsd and excludedKeywords', () => {
    const fPrice = { ...createDefaultGuildSettings('g1').filters, minOriginalPriceUsd: 20 };
    expect(matchesGuildFilters(fanaticalKey, fPrice)).toBe(true); // $29.99
    expect(matchesGuildFilters(epicFree, fPrice)).toBe(false); // $14.99

    const fKw = { ...createDefaultGuildSettings('g1').filters, excludedKeywords: ['талос', 'portal'] };
    expect(matchesGuildFilters(fanaticalKey, fKw)).toBe(false);
    expect(matchesGuildFilters(steamWeekend, fKw)).toBe(false);
    expect(matchesGuildFilters(epicFree, fKw)).toBe(true);
  });
});
