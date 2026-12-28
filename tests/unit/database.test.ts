import { describe, expect, it } from 'vitest';
import { openDatabase } from '../../src/database/db.js';
import { DealsRepo } from '../../src/database/dealsRepo.js';
import { GuildSettingsRepo } from '../../src/database/guildSettingsRepo.js';
import { StatsRepo } from '../../src/database/statsRepo.js';
import { getSampleDeals } from '../../src/services/embedBuilder.js';

describe('SQLite repositories', () => {
  it('supports guildSettings CRUD, patching, and enabled filtering', () => {
    const db = openDatabase(':memory:');
    const repo = new GuildSettingsRepo(db, { locale: 'ru', steamRegion: 'ua' });

    const def = repo.getOrDefault('g1');
    expect(def.locale).toBe('ru');
    expect(def.channelId).toBeNull();

    repo.patch('g1', { channelId: 'ch1', embedStyle: 'gamer', fields: { showInstructions: true } });
    const loaded = repo.get('g1')!;
    expect(loaded.channelId).toBe('ch1');
    expect(loaded.embedStyle).toBe('gamer');
    expect(loaded.fields.showInstructions).toBe(true);
    expect(loaded.fields.showDescription).toBe(true);

    repo.patch('g2', { channelId: 'ch2', enabled: false });
    expect(repo.getAllEnabled()).toHaveLength(1);
    expect(repo.getAllEnabled()[0].guildId).toBe('g1');

    expect(repo.delete('g2')).toBe(true);
    expect(repo.get('g2')).toBeNull();
    db.close();
  });

  it('persists deals, sent dedupe keys, Steam cache TTL, and redirect cache TTL', () => {
    const db = openDatabase(':memory:');
    const dealsRepo = new DealsRepo(db);
    const [deal] = getSampleDeals();

    dealsRepo.upsertDeal(deal);
    expect(dealsRepo.getActiveDeals()).toHaveLength(1);

    expect(dealsRepo.hasBeenSent('g1', deal.dedupeKey)).toBe(false);
    dealsRepo.markSent('g1', deal.dedupeKey, deal.id, 'ch1', 'msg1');
    expect(dealsRepo.hasBeenSent('g1', deal.dedupeKey)).toBe(true);
    expect(dealsRepo.hasBeenSent('g2', deal.dedupeKey)).toBe(false);

    const t0 = 1_700_000_000_000;
    dealsRepo.setSteamCache(480490, 'russian:ua', deal.steam!, t0);
    expect(dealsRepo.getSteamCache(480490, 'russian:ua', 60_000, t0 + 30_000)?.appId).toBe(480490);
    expect(dealsRepo.getSteamCache(480490, 'russian:ua', 60_000, t0 + 120_000)).toBeNull();

    dealsRepo.setRedirectCache('https://gp/1', 'https://www.fanatical.com/test', t0);
    expect(dealsRepo.getRedirectCache('https://gp/1', 60_000, t0 + 10_000)).toBe(
      'https://www.fanatical.com/test',
    );
    expect(dealsRepo.getRedirectCache('https://gp/1', 60_000, t0 + 90_000)).toBeNull();
    db.close();
  });

  it('keeps legacy notification history for the current Steam weekend after upgrade', () => {
    const db = openDatabase(':memory:');
    try {
      const repo = new DealsRepo(db);
      const sample = getSampleDeals().find((d) => d.dealType === 'free_weekend')!;
      const weekend = { ...sample, endsAt: '2027-01-03T12:00:00Z' };
      repo.upsertDeal(weekend, '2027-01-01T12:00:00Z');
      repo.markSent('g1', weekend.dedupeKey, weekend.id, 'ch1', 'msg1');
      // A database created before this fix has no persisted campaign rows.
      db.exec('DELETE FROM free_weekend_campaigns');
      repo.upsertDeal(weekend, '2027-01-02T12:00:00Z');
      expect(repo.hasBeenSent('g1', repo.notificationKey(weekend))).toBe(true);
    } finally {
      db.close();
    }
  });

  it('uses a conservative gap for undated weekends and never rekeys ordinary giveaways', () => {
    const db = openDatabase(':memory:');
    try {
      const repo = new DealsRepo(db);
      const sample = getSampleDeals().find((d) => d.dealType === 'free_weekend')!;
      const weekend = { ...sample, endsAt: null };
      const [ordinary] = getSampleDeals();
      repo.upsertDeal(weekend, '2027-01-01T12:00:00Z');
      const original = repo.notificationKey(weekend);
      repo.markSent('g1', original, weekend.id, 'ch1', 'msg1');
      repo.upsertDeal(weekend, '2027-01-02T12:00:00Z');
      expect(repo.notificationKey(weekend)).toBe(original);
      repo.upsertDeal(weekend, '2027-01-10T12:00:00Z');
      expect(repo.notificationKey(weekend)).not.toBe(original);
      expect(repo.hasBeenSent('g1', repo.notificationKey(weekend))).toBe(false);

      repo.upsertDeal(ordinary, '2027-01-01T12:00:00Z');
      repo.upsertDeal(ordinary, '2027-02-01T12:00:00Z');
      expect(repo.notificationKey(ordinary)).toBe(ordinary.dedupeKey);
    } finally {
      db.close();
    }
  });

  it('records provider health and totals in StatsRepo', () => {
    const db = openDatabase(':memory:');
    const stats = new StatsRepo(db);

    stats.recordProviderRun('epic', { ok: true, dealsCount: 2 });
    stats.recordProviderRun('steam_store', { ok: false, dealsCount: 0, error: 'HTTP 503' });

    const runs = stats.getProviderRuns();
    expect(runs).toHaveLength(2);
    expect(runs.find((r) => r.providerName === 'epic')?.dealsCount).toBe(2);
    expect(runs.find((r) => r.providerName === 'steam_store')?.lastError).toBe('HTTP 503');
    expect(stats.getTotals().activeDeals).toBe(0);
    db.close();
  });
});
