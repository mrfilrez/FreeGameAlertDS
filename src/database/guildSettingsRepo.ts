import { createDefaultGuildSettings } from '../config/constants.js';
import type {
  GuildSettings,
  Locale,
  PartialGuildSettings,
  SteamRegion,
} from '../types/settings.js';
import type { SqliteDatabase } from './db.js';

export class GuildSettingsRepo {
  constructor(
    private readonly db: SqliteDatabase,
    private readonly defaults?: { locale?: Locale; steamRegion?: SteamRegion },
  ) {}

  private hydrate(guildId: string, rawJson: string): GuildSettings {
    const base = createDefaultGuildSettings(guildId, this.defaults);
    try {
      const parsed = JSON.parse(rawJson) as PartialGuildSettings;
      return {
        ...base,
        ...parsed,
        guildId,
        fields: { ...base.fields, ...(parsed.fields ?? {}) },
        filters: { ...base.filters, ...(parsed.filters ?? {}) },
        mentions: { ...base.mentions, ...(parsed.mentions ?? {}) },
        autoReactEmojis: Array.isArray(parsed.autoReactEmojis)
          ? parsed.autoReactEmojis
          : base.autoReactEmojis,
      };
    } catch {
      return base;
    }
  }

  get(guildId: string): GuildSettings | null {
    const row = this.db
      .prepare('SELECT config_json FROM guild_settings WHERE guild_id = ?')
      .get(guildId) as { config_json: string } | undefined;
    if (!row) return null;
    return this.hydrate(guildId, row.config_json);
  }

  getOrDefault(guildId: string): GuildSettings {
    return this.get(guildId) ?? createDefaultGuildSettings(guildId, this.defaults);
  }

  upsert(settings: GuildSettings): GuildSettings {
    const updated: GuildSettings = {
      ...settings,
      updatedAt: new Date().toISOString(),
    };
    this.db
      .prepare(
        `INSERT INTO guild_settings (guild_id, config_json, updated_at)
         VALUES (?, ?, ?)
         ON CONFLICT(guild_id) DO UPDATE SET
           config_json = excluded.config_json,
           updated_at = excluded.updated_at`,
      )
      .run(updated.guildId, JSON.stringify(updated), updated.updatedAt);
    return updated;
  }

  patch(guildId: string, partial: PartialGuildSettings): GuildSettings {
    const current = this.getOrDefault(guildId);
    const merged: GuildSettings = {
      ...current,
      ...partial,
      guildId,
      fields: { ...current.fields, ...(partial.fields ?? {}) },
      filters: { ...current.filters, ...(partial.filters ?? {}) },
      mentions: { ...current.mentions, ...(partial.mentions ?? {}) },
      updatedAt: new Date().toISOString(),
    };
    return this.upsert(merged);
  }

  getAllEnabled(): GuildSettings[] {
    const rows = this.db
      .prepare('SELECT guild_id, config_json FROM guild_settings')
      .all() as Array<{ guild_id: string; config_json: string }>;
    return rows
      .map((r) => this.hydrate(r.guild_id, r.config_json))
      .filter((s) => s.enabled && Boolean(s.channelId));
  }

  countAll(): number {
    const row = this.db
      .prepare('SELECT COUNT(*) as cnt FROM guild_settings')
      .get() as { cnt: number };
    return row.cnt;
  }

  delete(guildId: string): boolean {
    const info = this.db
      .prepare('DELETE FROM guild_settings WHERE guild_id = ?')
      .run(guildId);
    return info.changes > 0;
  }
}
