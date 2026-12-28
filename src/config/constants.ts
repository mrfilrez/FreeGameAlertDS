import type { DealSource, DealType, TargetPlatform } from '../types/deal.js';
import type {
  EmbedFieldToggles,
  EmbedStylePreset,
  GuildSettings,
  Locale,
  SteamRegion,
} from '../types/settings.js';

export interface SourceMeta {
  id: DealSource;
  name: string;
  emoji: string;
  color: number;
  domains: string[];
  isAggregator?: boolean;
}

export const ALL_SOURCES: DealSource[] = [
  'steam',
  'epic',
  'fanatical',
  'lenovo',
  'alienware',
  'humble',
  'gog',
  'indiegala',
  'itchio',
  'ubisoft',
  'other',
];

export const ALL_PLATFORMS: TargetPlatform[] = [
  'steam',
  'epic',
  'gog',
  'ubisoft',
  'itchio',
  'drm_free',
  'mobile',
  'console',
  'other',
];

export const SOURCE_META: Record<DealSource, SourceMeta> = {
  steam: {
    id: 'steam',
    name: 'Steam',
    emoji: '🎮',
    color: 0x66c0f4,
    domains: ['store.steampowered.com', 'steampowered.com', 'steamcommunity.com'],
  },
  epic: {
    id: 'epic',
    name: 'Epic Games Store',
    emoji: '🏪',
    color: 0x0078f2,
    domains: ['store.epicgames.com', 'epicgames.com'],
  },
  fanatical: {
    id: 'fanatical',
    name: 'Fanatical',
    emoji: '🔥',
    color: 0xff9800,
    domains: ['fanatical.com'],
  },
  lenovo: {
    id: 'lenovo',
    name: 'Lenovo Gaming',
    emoji: '💻',
    color: 0xe2231a,
    domains: ['gaming.lenovo.com', 'lenovo.com', 'legion.lenovo.com'],
  },
  alienware: {
    id: 'alienware',
    name: 'Alienware Arena',
    emoji: '👽',
    color: 0x00e5ff,
    domains: ['alienwarearena.com'],
  },
  humble: {
    id: 'humble',
    name: 'Humble Bundle',
    emoji: '📦',
    color: 0xcc2929,
    domains: ['humblebundle.com'],
  },
  gog: {
    id: 'gog',
    name: 'GOG',
    emoji: '🌌',
    color: 0x86328a,
    domains: ['gog.com'],
  },
  indiegala: {
    id: 'indiegala',
    name: 'IndieGala',
    emoji: '🎁',
    color: 0xe41c47,
    domains: ['indiegala.com'],
  },
  itchio: {
    id: 'itchio',
    name: 'Itch.io',
    emoji: '🎲',
    color: 0xfa5c5c,
    domains: ['itch.io'],
  },
  ubisoft: {
    id: 'ubisoft',
    name: 'Ubisoft Connect',
    emoji: '🔷',
    color: 0x0070ff,
    domains: ['store.ubisoft.com', 'ubisoft.com', 'register.ubisoft.com'],
  },
  other: {
    id: 'other',
    name: 'Other Store',
    emoji: '🌐',
    color: 0x5865f2,
    domains: ['gleam.io'],
  },
};

export const AGGREGATOR_DOMAINS = [
  'gamerpower.com',
  'redd.it',
  'reddit.com',
  'gg.deals',
  'cheapshark.com',
  'bsky.app',
  'isthereanydeal.com',
];

export const PLATFORM_META: Record<
  TargetPlatform,
  { id: TargetPlatform; name: string; emoji: string }
> = {
  steam: { id: 'steam', name: 'Steam', emoji: '🎮' },
  epic: { id: 'epic', name: 'Epic Games', emoji: '🏪' },
  gog: { id: 'gog', name: 'GOG', emoji: '🌌' },
  ubisoft: { id: 'ubisoft', name: 'Ubisoft Connect', emoji: '🔷' },
  itchio: { id: 'itchio', name: 'Itch.io', emoji: '🎲' },
  drm_free: { id: 'drm_free', name: 'DRM-Free', emoji: '💿' },
  mobile: { id: 'mobile', name: 'Mobile (iOS/Android)', emoji: '📱' },
  console: { id: 'console', name: 'Console', emoji: '🕹️' },
  other: { id: 'other', name: 'PC / Other', emoji: '🖥️' },
};

export const DEAL_TYPE_META: Record<
  DealType,
  { id: DealType; color: number; emoji: string }
> = {
  free_to_keep: { id: 'free_to_keep', color: 0x2ecc71, emoji: '🆓' },
  steam_key: { id: 'steam_key', color: 0xf1c40f, emoji: '🔑' },
  free_weekend: { id: 'free_weekend', color: 0x3498db, emoji: '⏳' },
  dlc: { id: 'dlc', color: 0x9b59b6, emoji: '🧩' },
  loot: { id: 'loot', color: 0x1abc9c, emoji: '🎒' },
  beta: { id: 'beta', color: 0xe67e22, emoji: '🧪' },
};

export const EMBED_PRESETS: EmbedStylePreset[] = [
  'detailed',
  'compact',
  'card',
  'minimal',
  'gamer',
];

export const STEAM_REGION_CONFIG: Record<
  SteamRegion,
  { cc: string; epicCountry: string; label: string }
> = {
  ua: { cc: 'ua', epicCountry: 'UA', label: 'UA (₴)' },
  us: { cc: 'us', epicCountry: 'US', label: 'US ($)' },
  eu: { cc: 'de', epicCountry: 'DE', label: 'EU (€)' },
  ru: { cc: 'ru', epicCountry: 'RU', label: 'RU (₽)' },
  kz: { cc: 'kz', epicCountry: 'KZ', label: 'KZ (₸)' },
  gb: { cc: 'gb', epicCountry: 'GB', label: 'GB (£)' },
};

export const DEFAULT_FIELDS: EmbedFieldToggles = {
  showDescription: true,
  showOldPrice: true,
  showSource: true,
  showPlatform: true,
  showPlusOne: true,
  showEndTime: true,
  showSteamRating: true,
  showCardsAndAchievements: true,
  showInstructions: false,
  showButtons: true,
  showSteamDbButton: true,
  showFooter: true,
};

export function createDefaultGuildSettings(
  guildId: string,
  defaults?: { locale?: Locale; steamRegion?: SteamRegion },
): GuildSettings {
  return {
    guildId,
    enabled: true,
    channelId: null,
    freeWeekendChannelId: null,
    locale: defaults?.locale ?? 'ru',
    steamRegion: defaults?.steamRegion ?? 'ua',
    embedStyle: 'detailed',
    imageMode: 'preset',
    colorMode: 'source',
    customColor: '#2ecc71',
    customFooter: null,
    descriptionMaxLength: 280,
    fields: { ...DEFAULT_FIELDS },
    filters: {
      enabledSources: [...ALL_SOURCES],
      enabledPlatforms: [...ALL_PLATFORMS],
      includeFreeToKeep: true,
      includeSteamKeys: true,
      includeFreeWeekends: true,
      includeDlc: true,
      includeLoot: false,
      includeBeta: false,
      onlySteamPlusOne: false,
      minOriginalPriceUsd: 0,
      excludedKeywords: [],
    },
    mentions: {
      defaultRoleId: null,
      freeToKeepRoleId: null,
      freeWeekendRoleId: null,
      plusOneRoleId: null,
    },
    autoCreateThread: false,
    autoReactEmojis: [],
    updatedAt: new Date().toISOString(),
  };
}
