import dotenv from 'dotenv';
import { z } from 'zod';
import type { Locale, SteamRegion } from '../types/settings.js';

dotenv.config({ quiet: true });

const ALL_PROVIDER_NAMES = [
  'epic',
  'steam_store',
  'steam_free_weekend',
  'gamerpower',
  'cheapshark',
  'bluesky_fgf',
  'ggdeals_rss',
  'itad',
] as const;

export type ProviderName = (typeof ALL_PROVIDER_NAMES)[number];

const baseAppSchema = z.object({
  POLL_INTERVAL_MINUTES: z.coerce.number().int().min(1).max(1440).default(10),
  MAX_POSTS_PER_CYCLE: z.coerce.number().int().min(1).max(50).default(10),
  DEFAULT_LOCALE: z.enum(['ru', 'en']).default('ru'),
  DEFAULT_STEAM_REGION: z
    .enum(['ua', 'us', 'eu', 'ru', 'kz', 'gb'])
    .default('ua'),
  DATABASE_PATH: z.string().min(1).default('./data/freegamealert.db'),
  LOG_LEVEL: z
    .enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent'])
    .default('info'),
  ITAD_API_KEY: z.string().optional().transform((v) => (v && v.trim() ? v.trim() : undefined)),
  ENABLE_PROVIDERS: z.string().optional(),
  DISCORD_GUILD_ID: z.string().optional().transform((v) => (v && v.trim() ? v.trim() : undefined)),
});

const discordEnvSchema = baseAppSchema.extend({
  DISCORD_TOKEN: z.string().min(10, 'DISCORD_TOKEN is required'),
  DISCORD_CLIENT_ID: z.string().min(10, 'DISCORD_CLIENT_ID is required'),
});

export interface AppConfig {
  pollIntervalMinutes: number;
  maxPostsPerCycle: number;
  defaultLocale: Locale;
  defaultSteamRegion: SteamRegion;
  databasePath: string;
  logLevel: string;
  itadApiKey?: string;
  enabledProviders: ProviderName[];
  discordGuildId?: string;
}

export interface BotEnv extends AppConfig {
  discordToken: string;
  discordClientId: string;
}

function parseProviders(raw?: string): ProviderName[] {
  if (!raw || !raw.trim()) {
    return [...ALL_PROVIDER_NAMES];
  }
  const set = new Set<string>(ALL_PROVIDER_NAMES);
  const parsed = raw
    .split(',')
    .map((s) => s.trim().toLowerCase())
    .filter((s): s is ProviderName => set.has(s));
  return parsed.length > 0 ? [...new Set(parsed)] : [...ALL_PROVIDER_NAMES];
}

export function loadAppConfig(source: NodeJS.ProcessEnv = process.env): AppConfig {
  const parsed = baseAppSchema.parse(source);
  return {
    pollIntervalMinutes: parsed.POLL_INTERVAL_MINUTES,
    maxPostsPerCycle: parsed.MAX_POSTS_PER_CYCLE,
    defaultLocale: parsed.DEFAULT_LOCALE,
    defaultSteamRegion: parsed.DEFAULT_STEAM_REGION,
    databasePath: parsed.DATABASE_PATH,
    logLevel: parsed.LOG_LEVEL,
    itadApiKey: parsed.ITAD_API_KEY,
    enabledProviders: parseProviders(parsed.ENABLE_PROVIDERS),
    discordGuildId: parsed.DISCORD_GUILD_ID,
  };
}

export function loadEnv(source: NodeJS.ProcessEnv = process.env): BotEnv {
  const parsed = discordEnvSchema.parse(source);
  return {
    ...loadAppConfig(source),
    discordToken: parsed.DISCORD_TOKEN,
    discordClientId: parsed.DISCORD_CLIENT_ID,
  };
}

export { ALL_PROVIDER_NAMES };
