import Database from 'better-sqlite3';
import fs from 'node:fs';
import path from 'node:path';

export type SqliteDatabase = Database.Database;

export function openDatabase(dbPath: string): SqliteDatabase {
  if (dbPath !== ':memory:') {
    const dir = path.dirname(path.resolve(dbPath));
    fs.mkdirSync(dir, { recursive: true });
  }

  const db = new Database(dbPath);
  db.pragma('journal_mode = WAL');
  db.pragma('foreign_keys = ON');
  runMigrations(db);
  return db;
}

export function runMigrations(db: SqliteDatabase): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS guild_settings (
      guild_id TEXT PRIMARY KEY,
      config_json TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS deals (
      id TEXT PRIMARY KEY,
      dedupe_key TEXT NOT NULL,
      data_json TEXT NOT NULL,
      first_seen_at TEXT NOT NULL,
      last_seen_at TEXT NOT NULL,
      ends_at TEXT,
      is_active INTEGER NOT NULL DEFAULT 1
    );

    CREATE INDEX IF NOT EXISTS idx_deals_dedupe_key ON deals(dedupe_key);
    CREATE INDEX IF NOT EXISTS idx_deals_is_active ON deals(is_active);

    CREATE TABLE IF NOT EXISTS sent_notifications (
      guild_id TEXT NOT NULL,
      deal_key TEXT NOT NULL,
      deal_id TEXT NOT NULL,
      channel_id TEXT NOT NULL,
      message_id TEXT,
      sent_at TEXT NOT NULL,
      PRIMARY KEY (guild_id, deal_key)
    );

    CREATE INDEX IF NOT EXISTS idx_sent_guild ON sent_notifications(guild_id);

    CREATE TABLE IF NOT EXISTS notification_claims (
      guild_id TEXT NOT NULL,
      deal_key TEXT NOT NULL,
      token TEXT NOT NULL,
      expires_at INTEGER NOT NULL,
      PRIMARY KEY (guild_id, deal_key)
    );

    CREATE TABLE IF NOT EXISTS free_weekend_campaigns (
      deal_key TEXT PRIMARY KEY,
      campaign INTEGER NOT NULL,
      ends_at TEXT,
      last_seen_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS steam_cache (
      app_id INTEGER NOT NULL,
      cache_key TEXT NOT NULL,
      data_json TEXT NOT NULL,
      fetched_at INTEGER NOT NULL,
      PRIMARY KEY (app_id, cache_key)
    );

    CREATE TABLE IF NOT EXISTS redirect_cache (
      url TEXT PRIMARY KEY,
      resolved_url TEXT NOT NULL,
      fetched_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS provider_runs (
      provider_name TEXT PRIMARY KEY,
      last_run_at TEXT,
      last_success_at TEXT,
      last_error TEXT,
      deals_count INTEGER NOT NULL DEFAULT 0
    );
  `);
}
