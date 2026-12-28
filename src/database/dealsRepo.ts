import type { GameDeal, SteamEnrichment } from '../types/deal.js';
import type { SqliteDatabase } from './db.js';

export class DealsRepo {
  constructor(private readonly db: SqliteDatabase) {}

  upsertDeal(deal: GameDeal): void {
    const nowIso = new Date().toISOString();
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
