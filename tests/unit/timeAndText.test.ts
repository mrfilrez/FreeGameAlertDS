import { describe, expect, it } from 'vitest';
import {
  detectPlatformFromText,
  detectSourceFromText,
  detectSourceFromUrl,
  extractSteamAppId,
  isValidHttpUrl,
  normalizeTitle,
  parseUsdPrice,
  stripHtml,
  truncateText,
} from '../../src/utils/text.js';
import {
  formatDiscordTimestamp,
  isExpired,
  parseGamerPowerDate,
  parseRelativeDurationToEndDate,
  parseSteamPromoDate,
} from '../../src/utils/time.js';

describe('time utilities', () => {
  it('parses Steam winter (PST UTC-8) promo date accurately', () => {
    const iso = parseSteamPromoDate('Jan 4, 2027 @ 10:00am', new Date('2026-12-28T00:00:00Z'));
    expect(iso).toBe('2027-01-04T18:00:00.000Z');
  });

  it('parses Steam summer (PDT UTC-7) promo date accurately', () => {
    const iso = parseSteamPromoDate('15 Jul, 2026 @ 10:00am', new Date('2026-07-10T00:00:00Z'));
    expect(iso).toBe('2026-07-15T17:00:00.000Z');
  });

  it('rolls omitted year forward when date is in past', () => {
    const iso = parseSteamPromoDate('Jan 5 @ 10:00am', new Date('2026-12-28T00:00:00Z'));
    expect(iso).toBe('2027-01-05T18:00:00.000Z');
  });

  it('parses GamerPower UTC dates and N/A', () => {
    expect(parseGamerPowerDate('2027-01-10 23:59:00')).toBe('2027-01-10T23:59:00.000Z');
    expect(parseGamerPowerDate('N/A')).toBeNull();
    expect(parseGamerPowerDate('')).toBeNull();
  });

  it('parses relative duration strings', () => {
    const base = Date.UTC(2026, 11, 28, 12, 0, 0);
    expect(parseRelativeDurationToEndDate('Ends in 2 days 3 hours', base)).toBe(
      new Date(base + (2 * 86400 + 3 * 3600) * 1000).toISOString(),
    );
    expect(parseRelativeDurationToEndDate('no duration here', base)).toBeNull();
  });

  it('formats Discord timestamps and checks expiry', () => {
    expect(formatDiscordTimestamp('2027-01-01T00:00:00Z', 'R')).toBe('<t:1798761600:R>');
    expect(isExpired('2020-01-01T00:00:00Z', Date.UTC(2026, 0, 1))).toBe(true);
    expect(isExpired('2030-01-01T00:00:00Z', Date.UTC(2026, 0, 1))).toBe(false);
    expect(isExpired(null)).toBe(false);
  });
});

describe('text utilities', () => {
  it('normalizes giveaway titles', () => {
    expect(normalizeTitle('Dwarven Realms® (Steam) Key Giveaway')).toBe('dwarven realms');
    expect(normalizeTitle('Monument Valley 3 (Epic Games) Giveaway')).toBe('monument valley 3');
  });

  it('strips HTML and decodes entities', () => {
    expect(stripHtml('<p>Hello &amp; <b>World</b>!<br/>Line 2&#39;s test</p>')).toBe(
      "Hello & World! Line 2's test",
    );
  });

  it('truncates on word boundary', () => {
    expect(truncateText('One two three four five six', 14)).toBe('One two three…');
    expect(truncateText('One two three four five six', 12)).toBe('One two…');
    expect(truncateText('Short', 20)).toBe('Short');
  });

  it('parses USD prices and ignores non-USD symbols', () => {
    expect(parseUsdPrice('$14.99')).toBe(14.99);
    expect(parseUsdPrice('N/A')).toBeNull();
    expect(parseUsdPrice('Free')).toBeNull();
    expect(parseUsdPrice('129₴')).toBeNull();
  });

  it('detects sources from URLs and text', () => {
    expect(detectSourceFromUrl('https://www.fanatical.com/en/game/prey')).toBe('fanatical');
    expect(detectSourceFromUrl('https://gaming.lenovo.com/giveaways/test')).toBe('lenovo');
    expect(detectSourceFromUrl('https://na.alienwarearena.com/ucf/show/123')).toBe('alienware');
    expect(detectSourceFromUrl('https://store.steampowered.com/app/480490/')).toBe('steam');
    expect(detectSourceFromText('Claim your free key on Lenovo Legion Gaming')).toBe('lenovo');
    expect(detectPlatformFromText('PC, Steam')).toBe('steam');
    expect(extractSteamAppId('https://store.steampowered.com/app/480490/Prey/')).toBe(480490);
    expect(isValidHttpUrl('https://example.com')).toBe(true);
    expect(isValidHttpUrl('steam://run/480490')).toBe(false);
  });
});
