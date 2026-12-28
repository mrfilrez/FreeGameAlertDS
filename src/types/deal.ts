export type DealSource =
  | 'steam'
  | 'epic'
  | 'fanatical'
  | 'lenovo'
  | 'alienware'
  | 'humble'
  | 'gog'
  | 'indiegala'
  | 'itchio'
  | 'ubisoft'
  | 'other';

export type TargetPlatform =
  | 'steam'
  | 'epic'
  | 'gog'
  | 'ubisoft'
  | 'itchio'
  | 'drm_free'
  | 'mobile'
  | 'console'
  | 'other';

export type DealType =
  | 'free_to_keep'
  | 'steam_key'
  | 'free_weekend'
  | 'dlc'
  | 'loot'
  | 'beta';

export type PlusOneStatus = 'yes' | 'no' | 'na' | 'unknown';

export type PlusOneReasonCode =
  | 'retail_steam_key'
  | 'steam_store_no_cost'
  | 'free_weekend'
  | 'profile_features_limited'
  | 'steam_learning'
  | 'not_base_game'
  | 'f2p_game'
  | 'not_steam'
  | 'unverified';

export interface SteamPlusOneInfo {
  status: PlusOneStatus;
  givesPlusOne: boolean | null;
  dropsCards: boolean | null;
  reasonCode: PlusOneReasonCode;
}

export interface SteamEnrichment {
  appId: number;
  appType: string;
  name: string;
  shortDescription: string | null;
  headerImage: string | null;
  originalPriceText: string | null;
  originalPriceCents: number | null;
  currency: string | null;
  discountPercent: number | null;
  isFreeToPlay: boolean;
  profileFeaturesLimited: boolean;
  steamIsLearning: boolean;
  hasTradingCards: boolean;
  dropsTradingCards: boolean;
  achievementsCount: number | null;
  reviewPercent: number | null;
  reviewCount: number | null;
  reviewSummaryText: string | null;
  genres: string[];
  promoEndsAt: string | null;
  freeWeekendEndsAt: string | null;
  isNoCostStorePromo?: boolean;
  plusOne: SteamPlusOneInfo;
}

export interface RawDeal {
  provider: string;
  externalId: string;
  title: string;
  description?: string | null;
  instructions?: string | null;
  dealType: DealType;
  source: DealSource;
  sourceName?: string;
  platform: TargetPlatform;
  url: string;
  directUrl?: string | null;
  storeUrl?: string | null;
  imageUrl?: string | null;
  thumbnailUrl?: string | null;
  originalPriceText?: string | null;
  originalPriceUsd?: number | null;
  discountPercent?: number | null;
  startsAt?: string | null;
  endsAt?: string | null;
  publishedAt?: string | null;
  steamAppId?: number | null;
  attribution?: string | null;
}

export interface GameDeal {
  id: string;
  dedupeKey: string;
  title: string;
  normalizedTitle: string;
  description: string | null;
  instructions: string | null;
  dealType: DealType;
  source: DealSource;
  sourceName: string;
  platform: TargetPlatform;
  url: string;
  directUrl: string | null;
  storeUrl: string | null;
  imageUrl: string | null;
  thumbnailUrl: string | null;
  originalPriceText: string | null;
  originalPriceUsd: number | null;
  discountPercent: number | null;
  startsAt: string | null;
  endsAt: string | null;
  publishedAt: string | null;
  steamAppId: number | null;
  steam: SteamEnrichment | null;
  providers: string[];
  attribution: string | null;
  isActive: boolean;
}
