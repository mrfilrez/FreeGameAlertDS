import type { SqliteDatabase } from './db.js';

export interface ProviderRunRecord {
  providerName: string;
  lastRunAt: string | null;
  lastSuccessAt: string | null;
  lastError: string | null;
  dealsCount: number;
}

export interface DbTotals {
  activeDeals: number;
  totalDeals: number;
  sentNotifications: number;
  configuredGuilds: number;
}

export class StatsRepo {
  constructor(private readonly db: SqliteDatabase) {}

  recordProviderRun(
    providerName: string,
    result: { ok: boolean; dealsCount: number; error?: string },
  ): void {
    const nowIso = new Date().toISOString();
    const existing = this.db
      .prepare(
        'SELECT last_success_at FROM provider_runs WHERE provider_name = ?',
      )
      .get(providerName) as { last_success_at: string | null } | undefined;

    const lastSuccessAt = result.ok ? nowIso : (existing?.last_success_at ?? null);
    const lastError = result.ok ? null : (result.error ?? 'Unknown error');

    this.db
      .prepare(
        `INSERT INTO provider_runs (provider_name, last_run_at, last_success_at, last_error, deals_count)
         VALUES (?, ?, ?, ?, ?)
         ON CONFLICT(provider_name) DO UPDATE SET
           last_run_at = excluded.last_run_at,
           last_success_at = excluded.last_success_at,
           last_error = excluded.last_error,
           deals_count = excluded.deals_count`,
      )
      .run(providerName, nowIso, lastSuccessAt, lastError, result.dealsCount);
  }

  getProviderRuns(): ProviderRunRecord[] {
    const rows = this.db
      .prepare(
        'SELECT provider_name, last_run_at, last_success_at, last_error, deals_count FROM provider_runs ORDER BY provider_name ASC',
      )
      .all() as Array<{
      provider_name: string;
      last_run_at: string | null;
      last_success_at: string | null;
      last_error: string | null;
      deals_count: number;
    }>;

    return rows.map((r) => ({
      providerName: r.provider_name,
      lastRunAt: r.last_run_at,
      lastSuccessAt: r.last_success_at,
      lastError: r.last_error,
      dealsCount: r.deals_count,
    }));
  }

  getTotals(): DbTotals {
    const activeDeals = (
      this.db
        .prepare('SELECT COUNT(*) as c FROM deals WHERE is_active = 1')
        .get() as { c: number }
    ).c;
    const totalDeals = (
      this.db.prepare('SELECT COUNT(*) as c FROM deals').get() as { c: number }
    ).c;
    const sentNotifications = (
      this.db.prepare('SELECT COUNT(*) as c FROM sent_notifications').get() as {
        c: number;
      }
    ).c;
    const configuredGuilds = (
      this.db.prepare('SELECT COUNT(*) as c FROM guild_settings').get() as {
        c: number;
      }
    ).c;

    return { activeDeals, totalDeals, sentNotifications, configuredGuilds };
  }
}
