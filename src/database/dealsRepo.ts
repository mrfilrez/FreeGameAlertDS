import { randomUUID } from 'node:crypto';
import { normalizeTitle } from '../utils/text.js';
import type { GameDeal, SteamEnrichment } from '../types/deal.js';
import type { SqliteDatabase } from './db.js';

const DAY_MS = 24 * 60 * 60 * 1000;

interface WeekendCampaign {
  campaign: number;
  ends_at: string | null;
  last_seen_at: string;
}

function isSteamWeekend(deal: GameDeal): boolean {
  return deal.platform === 'steam' && deal.dealType === 'free_weekend';
}

function dateMs(value: string | null): number {
  return value === null ? NaN : Date.parse(value);
}

export class DealsRepo {
  constructor(private readonly db: SqliteDatabase) {}

  upsertDeal(deal: GameDeal, nowIso: string = new Date().toISOString()): void {
    const upsert = this.db.transaction(() => {
      if (isSteamWeekend(deal)) this.observeWeekend(deal, nowIso);
      this.db
        .prepare(
          `INSERT INTO deals (id, dedupe_key, data_json, first_seen_at, last_seen_at, ends_at, is_active)
           VALUES (?, ?, ?, ?, ?, ?, ?)
           ON CONFLICT(id) DO UPDATE SET
             dedupe_key = excluded.dedupe_key,
             data_json = excluded.data_json,
             last_seen_at = excluded.last_seen_at,
             ends_at = excluded.ends_at,
             is_active = excluded.is_active`,
        )
        .run(
          deal.id,
          deal.dedupeKey,
          JSON.stringify(deal),
          nowIso,
          nowIso,
          deal.endsAt,
          deal.isActive ? 1 : 0,
        );
    });
    upsert();
  }

  private observeWeekend(deal: GameDeal, nowIso: string): void {
    const cached = this.db.prepare(
      'SELECT campaign, ends_at, last_seen_at FROM free_weekend_campaigns WHERE deal_key = ?',
    ).get(deal.dedupeKey) as WeekendCampaign | undefined;
    // On upgrade, retain the legacy sent key for the current campaign.
    const previous = cached ?? this.db.prepare(
      'SELECT 0 AS campaign, ends_at, last_seen_at FROM deals WHERE id = ? AND dedupe_key = ?',
    ).get(deal.id, deal.dedupeKey) as WeekendCampaign | undefined;

    const now = Date.parse(nowIso);
    const previousEnd = dateMs(previous?.ends_at ?? null);
    const previousSeen = dateMs(previous?.last_seen_at ?? null);
    const incomingEnd = dateMs(deal.endsAt);
    const currentEnd = Number.isFinite(incomingEnd) ? deal.endsAt : null;
    // Steam countdowns are rounded (sometimes to whole days), and feeds can
    // temporarily disappear. Treat a later observation as a new campaign only
    // after both the old deadline and last observation are safely in the past.
    // Without a known deadline, require a longer gap instead of using each poll
    // or a changing countdown as a new notification key.
    const newCampaign = previous !== undefined &&
      (!Number.isFinite(incomingEnd) || incomingEnd > now) &&
      (Number.isFinite(previousEnd)
        ? now - Math.max(previousEnd, previousSeen) >= DAY_MS
        : now - previousSeen >= 7 * DAY_MS);

    this.db.prepare(
      `INSERT INTO free_weekend_campaigns (deal_key, campaign, ends_at, last_seen_at)
       VALUES (?, ?, ?, ?)
       ON CONFLICT(deal_key) DO UPDATE SET
         campaign = excluded.campaign,
         ends_at = excluded.ends_at,
         last_seen_at = excluded.last_seen_at`,
    ).run(
      deal.dedupeKey,
      (previous?.campaign ?? 0) + (newCampaign ? 1 : 0),
      currentEnd ?? (newCampaign ? null : previous?.ends_at ?? null),
      nowIso,
    );
  }

  notificationKey(deal: GameDeal): string {
    if (!isSteamWeekend(deal)) return deal.dedupeKey;
    const row = this.db.prepare(
      'SELECT campaign FROM free_weekend_campaigns WHERE deal_key = ?',
    ).get(deal.dedupeKey) as { campaign: number } | undefined;
    // Generation zero deliberately uses the old key to avoid re-notifying
    // guilds that already received the same promotion before upgrading.
    return row?.campaign ? `${deal.dedupeKey}:campaign:${row.campaign}` : deal.dedupeKey;
  }

  getActiveDeals(): GameDeal[] {
    const rows = this.db
      .prepare(
        'SELECT data_json FROM deals WHERE is_active = 1 ORDER BY last_seen_at DESC',
      )
      .all() as Array<{ data_json: string }>;
    const deals: GameDeal[] = [];
    for (const r of rows) {
      try {
        deals.push(JSON.parse(r.data_json) as GameDeal);
      } catch {
        // skip corrupted rows
      }
    }
    return deals;
  }

  markExpiredInactive(nowIso: string = new Date().toISOString()): number {
    const info = this.db
      .prepare(
        `UPDATE deals SET is_active = 0
         WHERE is_active = 1 AND ends_at IS NOT NULL AND ends_at <= ?`,
      )
      .run(nowIso);
    return info.changes;
  }

  markMissingInactive(activeIds: Set<string>): number {
    const rows = this.db
      .prepare('SELECT id FROM deals WHERE is_active = 1')
      .all() as Array<{ id: string }>;
    const stmt = this.db.prepare('UPDATE deals SET is_active = 0 WHERE id = ?');
    let count = 0;
    const tx = this.db.transaction(() => {
      for (const r of rows) {
        if (!activeIds.has(r.id)) {
          stmt.run(r.id);
          count++;
        }
      }
    });
    tx();
    return count;
  }

  hasBeenSent(guildId: string, dealKey: string): boolean {
    const row = this.db
      .prepare(
        'SELECT 1 FROM sent_notifications WHERE guild_id = ? AND deal_key = ?',
      )
      .get(guildId, dealKey);
    return Boolean(row);
  }

  private hasSteamGiveawayHistory(guildId: string, deal: GameDeal): boolean {
    if (deal.platform !== 'steam' || !['steam_key', 'free_to_keep'].includes(deal.dealType)) return false;

    // Legacy notifications were keyed before Steam enrichment. Match the stored
    // app ID (or exact normalized title if either side has no ID), not the
    // provider-specific key. Don't suppress two explicitly different stores.
    const rows = this.db.prepare(
      `SELECT d.data_json, s.sent_at FROM sent_notifications s
       JOIN deals d ON d.id = s.deal_id
       WHERE s.guild_id = ? AND json_valid(d.data_json)
       AND json_extract(d.data_json, '$.platform') = 'steam'
       AND json_extract(d.data_json, '$.dealType') IN ('steam_key', 'free_to_keep')
       AND (
         json_extract(d.data_json, '$.steamAppId') = ?
         OR json_extract(d.data_json, '$.normalizedTitle') = ?
       )`,
    ).all(guildId, deal.steamAppId, normalizeTitle(deal.title)) as Array<{ data_json: string; sent_at: string }>;

    for (const row of rows) {
      const previous = JSON.parse(row.data_json) as GameDeal;
      if (previous.steamAppId && deal.steamAppId && previous.steamAppId !== deal.steamAppId) continue;
      if (previous.source === deal.source) return true;
      // A newly resolved store can be the same giveaway that was previously
      // published with source=other. Only reconcile nearby discoveries, not
      // later giveaways from an unrelated known merchant.
      if ((previous.source === 'other' || deal.source === 'other') &&
          Date.now() - Date.parse(row.sent_at) <= 2 * DAY_MS) return true;
    }
    return false;
  }

  claimNotification(guildId: string, deal: GameDeal, dealKey: string): string | null {
    // An IMMEDIATE transaction serializes the check + claim even across bot
    // processes sharing SQLite. A stale claim expires after a crashed sender.
    return this.db.transaction(() => {
      if (this.hasBeenSent(guildId, dealKey) || this.hasSteamGiveawayHistory(guildId, deal)) return null;
      const now = Date.now();
      this.db.prepare('DELETE FROM notification_claims WHERE expires_at <= ?').run(now);
      const token = randomUUID();
      const inserted = this.db.prepare(
        'INSERT OR IGNORE INTO notification_claims (guild_id, deal_key, token, expires_at) VALUES (?, ?, ?, ?)',
      ).run(guildId, dealKey, token, now + 10 * 60 * 1000);
      return inserted.changes ? token : null;
    }).immediate();
  }

  releaseNotification(guildId: string, dealKey: string, token: string): void {
    this.db.prepare(
      'DELETE FROM notification_claims WHERE guild_id = ? AND deal_key = ? AND token = ?',
    ).run(guildId, dealKey, token);
  }

  markSent(
    guildId: string,
    dealKey: string,
    dealId: string,
    channelId: string,
    messageId: string | null,
  ): void {
    this.db
      .prepare(
        `INSERT OR IGNORE INTO sent_notifications (guild_id, deal_key, deal_id, channel_id, message_id, sent_at)
         VALUES (?, ?, ?, ?, ?, ?)`,
      )
      .run(guildId, dealKey, dealId, channelId, messageId, new Date().toISOString());
  }

  getSteamCache(
    appId: number,
    cacheKey: string,
    ttlMs: number,
    nowMs: number = Date.now(),
  ): SteamEnrichment | null {
    const row = this.db
      .prepare(
        'SELECT data_json, fetched_at FROM steam_cache WHERE app_id = ? AND cache_key = ?',
      )
      .get(appId, cacheKey) as { data_json: string; fetched_at: number } | undefined;
    if (!row) return null;
    if (nowMs - row.fetched_at > ttlMs) return null;
    try {
      return JSON.parse(row.data_json) as SteamEnrichment;
    } catch {
      return null;
    }
  }

  setSteamCache(
    appId: number,
    cacheKey: string,
    data: SteamEnrichment,
    nowMs: number = Date.now(),
  ): void {
    this.db
      .prepare(
        `INSERT INTO steam_cache (app_id, cache_key, data_json, fetched_at)
         VALUES (?, ?, ?, ?)
         ON CONFLICT(app_id, cache_key) DO UPDATE SET
           data_json = excluded.data_json,
           fetched_at = excluded.fetched_at`,
      )
      .run(appId, cacheKey, JSON.stringify(data), nowMs);
  }

  getRedirectCache(
    url: string,
    ttlMs: number,
    nowMs: number = Date.now(),
  ): string | null {
    const row = this.db
      .prepare('SELECT resolved_url, fetched_at FROM redirect_cache WHERE url = ?')
      .get(url) as { resolved_url: string; fetched_at: number } | undefined;
    if (!row) return null;
    if (nowMs - row.fetched_at > ttlMs) return null;
    return row.resolved_url;
  }

  setRedirectCache(
    url: string,
    resolvedUrl: string,
    nowMs: number = Date.now(),
  ): void {
    this.db
      .prepare(
        `INSERT INTO redirect_cache (url, resolved_url, fetched_at)
         VALUES (?, ?, ?)
         ON CONFLICT(url) DO UPDATE SET
           resolved_url = excluded.resolved_url,
           fetched_at = excluded.fetched_at`,
      )
      .run(url, resolvedUrl, nowMs);
  }
}
