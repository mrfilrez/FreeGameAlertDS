import type { DealSource, TargetPlatform } from './deal.js';

export type Locale = 'ru' | 'en';

export type SteamRegion = 'ua' | 'us' | 'eu' | 'ru' | 'kz' | 'gb';

export type EmbedStylePreset =
  | 'detailed'
  | 'compact'
  | 'card'
  | 'minimal'
  | 'gamer';

export type ImageMode = 'preset' | 'banner' | 'thumbnail' | 'both' | 'none';

export type ColorMode = 'source' | 'type' | 'custom';

export interface EmbedFieldToggles {
  showDescription: boolean;
  showOldPrice: boolean;
  showSource: boolean;
  showPlatform: boolean;
  showPlusOne: boolean;
  showEndTime: boolean;
  showSteamRating: boolean;
  showCardsAndAchievements: boolean;
  showInstructions: boolean;
  showButtons: boolean;
  showSteamDbButton: boolean;
  showFooter: boolean;
}

export interface DealFilters {
  enabledSources: DealSource[];
  enabledPlatforms: TargetPlatform[];
  includeFreeToKeep: boolean;
  includeSteamKeys: boolean;
  includeFreeWeekends: boolean;
  includeDlc: boolean;
  includeLoot: boolean;
  includeBeta: boolean;
  onlySteamPlusOne: boolean;
  minOriginalPriceUsd: number;
  excludedKeywords: string[];
}

export interface RoleMentions {
  defaultRoleId: string | null;
  freeToKeepRoleId: string | null;
  freeWeekendRoleId: string | null;
  plusOneRoleId: string | null;
}

export interface GuildSettings {
  guildId: string;
  enabled: boolean;
  channelId: string | null;
  freeWeekendChannelId: string | null;
  locale: Locale;
  steamRegion: SteamRegion;
  embedStyle: EmbedStylePreset;
  imageMode: ImageMode;
  colorMode: ColorMode;
  customColor: string;
  customFooter: string | null;
  descriptionMaxLength: number;
  fields: EmbedFieldToggles;
  filters: DealFilters;
  mentions: RoleMentions;
  autoCreateThread: boolean;
  autoReactEmojis: string[];
  updatedAt: string;
}

export type PartialGuildSettings = Partial<
  Omit<GuildSettings, 'guildId' | 'fields' | 'filters' | 'mentions'>
> & {
  fields?: Partial<EmbedFieldToggles>;
  filters?: Partial<DealFilters>;
  mentions?: Partial<RoleMentions>;
};
