import crypto from 'node:crypto';
import { SOURCE_META } from '../config/constants.js';
import type { DealsRepo } from '../database/dealsRepo.js';
import type { StatsRepo } from '../database/statsRepo.js';
import type { DealProvider, ProviderContext } from '../providers/base.js';
import type { DealType, GameDeal, RawDeal } from '../types/deal.js';
import { getLogger } from '../utils/logger.js';
import {
  detectSourceFromUrl,
  isAggregatorUrl,
  isValidHttpUrl,
  normalizeTitle,
} from '../utils/text.js';
import { isExpired } from '../utils/time.js';
import type { SteamEnricher } from './steamEnricher.js';

function dealTypeGroup(dealType: DealType): string {
  if (dealType === 'free_weekend') return 'weekend';
  if (dealType === 'dlc') return 'dlc';
  if (dealType === 'loot') return 'loot';
  if (dealType === 'beta') return 'beta';
  return 'game';
}

export function buildDedupeKey(raw: Pick<RawDeal, 'title' | 'dealType' | 'source' | 'platform' | 'steamAppId'>): string {
  const group = dealTypeGroup(raw.dealType);
  if (raw.platform === 'steam' && raw.steamAppId) {
    // Same Steam game given away on Steam store merges together;
    // keys from different third-party sites (Fanatical vs Lenovo) stay distinct.
    if (raw.dealType === 'steam_key' || raw.source !== 'steam') {
      return `steam:${raw.steamAppId}:${group}:${raw.source}`;
    }
    return `steam:${raw.steamAppId}:${group}:steam`;
  }
  const norm = normalizeTitle(raw.title);
  return raw.platform === 'steam' && group !== 'weekend'
    ? `steam:${norm}:${group}:${raw.source}`
    : `${raw.platform}:${norm}:${group}`;
}

const THIRD_PARTY_KEY_SOURCES = new Set([
  'fanatical',
  'lenovo',
  'alienware',
  'humble',
  'indiegala',
]);

function urlQualityScore(url: string): number {
  if (!isValidHttpUrl(url)) return 0;
  const host = new URL(url).hostname.toLowerCase();
  if (
    host === 'redd.it' ||
    host.endsWith('.redd.it') ||
    host === 'reddit.com' ||
    host.endsWith('.reddit.com') ||
    host === 'bsky.app' ||
    host.endsWith('.bsky.app')
  ) {
    return 1;
  }
  if (isAggregatorUrl(url)) {
    return 2;
  }
  return 3;
}

function rawToGameDeal(raw: RawDeal): GameDeal {
  let platform = raw.platform;
  let dealType = raw.dealType;
  let steamAppId = raw.steamAppId ?? null;
  let storeUrl = raw.storeUrl ?? null;

  // Enforce invariant: native non-Steam storefronts can never be Steam keys.
  if (raw.source === 'epic') {
    if (platform !== 'epic' && platform !== 'mobile') platform = 'epic';
    if (dealType === 'steam_key') dealType = 'free_to_keep';
    steamAppId = null;
    if (storeUrl && /store\.steampowered\.com/i.test(storeUrl)) storeUrl = null;
  } else if (raw.source === 'gog' || raw.source === 'ubisoft' || raw.source === 'itchio') {
    platform = raw.source;
    if (dealType === 'steam_key') dealType = 'free_to_keep';
    steamAppId = null;
    if (storeUrl && /store\.steampowered\.com/i.test(storeUrl)) storeUrl = null;
  }

  const sanitizedRaw: RawDeal = {
    ...raw,
    platform,
    dealType,
    steamAppId,
    storeUrl,
  };
  const dedupeKey = buildDedupeKey(sanitizedRaw);
  const id = crypto.createHash('sha1').update(dedupeKey).digest('hex').slice(0, 16);
  return {
    id,
    dedupeKey,
    title: raw.title.trim(),
    normalizedTitle: normalizeTitle(raw.title),
    description: raw.description?.trim() || null,
    instructions: raw.instructions?.trim() || null,
    dealType,
    source: raw.source,
    sourceName: raw.sourceName ?? SOURCE_META[raw.source]?.name ?? 'Other Store',
    platform,
    url: raw.url,
    directUrl: raw.directUrl ?? raw.url,
    storeUrl,
    imageUrl: isValidHttpUrl(raw.imageUrl) ? raw.imageUrl : null,
    thumbnailUrl: isValidHttpUrl(raw.thumbnailUrl) ? raw.thumbnailUrl : null,
    originalPriceText: raw.originalPriceText ?? null,
    originalPriceUsd: raw.originalPriceUsd ?? null,
    discountPercent: raw.discountPercent ?? null,
    startsAt: raw.startsAt ?? null,
    endsAt: raw.endsAt ?? null,
    publishedAt: raw.publishedAt ?? null,
    steamAppId,
    steam: null,
    providers: [raw.provider],
    attribution: raw.attribution ?? null,
    isActive: true,
  };
}

function pickBetterUrl(current: string, incoming: string): string {
  const currScore = urlQualityScore(current);
  const incScore = urlQualityScore(incoming);
  if (incScore > currScore) return incoming;
  return current;
}

function shouldPreferIncomingSource(existing: GameDeal, incoming: GameDeal): boolean {
  if (existing.source === 'other' && incoming.source !== 'other') {
    return true;
  }
  const existingIsGenericSteam =
    existing.source === 'steam' &&
    !existing.providers.includes('steam_store') &&
    !existing.providers.includes('steam_free_weekend') &&
    detectSourceFromUrl(existing.directUrl ?? existing.url) !== 'steam';

  if (
    THIRD_PARTY_KEY_SOURCES.has(incoming.source) &&
    (existing.source === 'other' || existingIsGenericSteam)
  ) {
    return true;
  }
  return false;
}

export function mergeDeals(existing: GameDeal, incoming: GameDeal): GameDeal {
  const useIncomingSource = shouldPreferIncomingSource(existing, incoming);
  const preferSource = useIncomingSource ? incoming.source : existing.source;
  const preferSourceName = useIncomingSource ? incoming.sourceName : existing.sourceName;

  const description =
    !existing.description
      ? incoming.description
      : incoming.description && incoming.description.length > existing.description.length
        ? incoming.description
        : existing.description;

  const directCurr = existing.directUrl ?? existing.url;
  const directInc = incoming.directUrl ?? incoming.url;
  const bestDirect = pickBetterUrl(directCurr, directInc);

  const providers = [...new Set([...existing.providers, ...incoming.providers])];
  const attribution =
    existing.attribution ??
    incoming.attribution ??
    (providers.includes('gamerpower') ? 'GamerPower.com' : null);

  return {
    ...existing,
    // Prefer cleaner shorter title if existing looks like a noisy aggregator title
    title:
      /giveaway/i.test(existing.title) && !/giveaway/i.test(incoming.title)
        ? incoming.title
        : existing.title,
    description,
    instructions: existing.instructions ?? incoming.instructions,
    source: preferSource,
    sourceName: preferSourceName,
    url: pickBetterUrl(existing.url, incoming.url),
    directUrl: bestDirect,
    storeUrl: existing.storeUrl ?? incoming.storeUrl,
    imageUrl: existing.imageUrl ?? incoming.imageUrl,
    thumbnailUrl: existing.thumbnailUrl ?? incoming.thumbnailUrl,
    originalPriceText: existing.originalPriceText ?? incoming.originalPriceText,
    originalPriceUsd: existing.originalPriceUsd ?? incoming.originalPriceUsd,
    discountPercent: existing.discountPercent ?? incoming.discountPercent,
    startsAt: existing.startsAt ?? incoming.startsAt,
    endsAt: existing.endsAt ?? incoming.endsAt,
    publishedAt: existing.publishedAt ?? incoming.publishedAt,
    steamAppId: existing.steamAppId ?? incoming.steamAppId,
    steam: useIncomingSource ? incoming.steam ?? existing.steam : existing.steam ?? incoming.steam,
    providers,
    attribution,
    dealType: preferSource === 'steam' &&
      ((existing.source === 'steam' && existing.dealType === 'free_to_keep') ||
        (incoming.source === 'steam' && incoming.dealType === 'free_to_keep'))
      ? 'free_to_keep'
      : existing.dealType === 'free_to_keep' && incoming.dealType === 'steam_key'
        ? 'steam_key' : existing.dealType,
  };
}

function canonicalizeDeal(deal: GameDeal): GameDeal {
  const dedupeKey = buildDedupeKey(deal);
  return {
    ...deal,
    normalizedTitle: normalizeTitle(deal.title),
    dedupeKey,
    id: crypto.createHash('sha1').update(dedupeKey).digest('hex').slice(0, 16),
  };
}

function mergeSteamDuplicates(deals: GameDeal[]): GameDeal[] {
  const finalList: GameDeal[] = [];
  for (const deal of deals) {
    if (deal.platform === 'steam') {
      const matchIdx = finalList.findIndex((existing) => {
        if (existing.platform !== 'steam') return false;
        if (dealTypeGroup(existing.dealType) !== dealTypeGroup(deal.dealType)) return false;
        // Verified AppIDs outrank titles. Never merge two different Steam apps.
        if (existing.steamAppId && deal.steamAppId) {
          if (existing.steamAppId !== deal.steamAppId) return false;
        } else if (existing.normalizedTitle !== deal.normalizedTitle) {
          return false;
        }
        return existing.source === deal.source ||
          shouldPreferIncomingSource(existing, deal) ||
          shouldPreferIncomingSource(deal, existing);
      });
      if (matchIdx !== -1) {
        finalList[matchIdx] = canonicalizeDeal(mergeDeals(finalList[matchIdx], deal));
        continue;
      }
    }
    finalList.push(deal);
  }
  return finalList;
}

export interface AggregationResult {
  rawCount: number;
  deals: GameDeal[];
  providerSummary: Array<{ name: string; ok: boolean; count: number; error?: string }>;
}

export class DealAggregator {
  private readonly log = getLogger();

  constructor(
    private readonly providers: DealProvider[],
    private readonly options: {
      enricher?: SteamEnricher;
      dealsRepo?: DealsRepo;
      statsRepo?: StatsRepo;
    } = {},
  ) {}

  async run(ctx: ProviderContext): Promise<AggregationResult> {
    const now = ctx.now ?? new Date();
    const nowMs = now.getTime();
    const providerSummary: AggregationResult['providerSummary'] = [];
    const rawDeals: RawDeal[] = [];

    const settled = await Promise.allSettled(
      this.providers.map(async (provider) => {
        const list = await provider.fetchDeals({ ...ctx, now, dealsRepo: this.options.dealsRepo });
        return { name: provider.name, list };
      }),
    );

    for (let i = 0; i < settled.length; i++) {
      const pName = this.providers[i].name;
      const result = settled[i];
      if (result.status === 'fulfilled') {
        const count = result.value.list.length;
        rawDeals.push(...result.value.list);
        providerSummary.push({ name: pName, ok: true, count });
        this.options.statsRepo?.recordProviderRun(pName, { ok: true, dealsCount: count });
        this.log.info({ provider: pName, count }, 'Provider scan completed');
      } else {
        const errMsg = result.reason instanceof Error ? result.reason.message : String(result.reason);
        providerSummary.push({ name: pName, ok: false, count: 0, error: errMsg });
        this.options.statsRepo?.recordProviderRun(pName, { ok: false, dealsCount: 0, error: errMsg });
        this.log.warn({ provider: pName, err: errMsg }, 'Provider scan failed');
      }
    }

    // Deduplicate & merge across providers
    const map = new Map<string, GameDeal>();
    for (const raw of rawDeals) {
      if (!raw.title || !isValidHttpUrl(raw.url)) continue;
      if (isExpired(raw.endsAt, nowMs)) continue;

      const candidate = rawToGameDeal(raw);
      const existing = map.get(candidate.dedupeKey);
      if (existing) {
        map.set(candidate.dedupeKey, mergeDeals(existing, candidate));
      } else {
        map.set(candidate.dedupeKey, candidate);
      }
    }

    const merged = [...map.values()];

    const finalList = mergeSteamDuplicates(merged);

    // Enrich Steam deals with appdetails + HTML +1 badge checks
    let enriched = finalList;
    if (this.options.enricher) {
      enriched = await this.options.enricher.enrichDeals(finalList, ctx.signal);
    }

    // Remove any deals whose Steam-verified promo end date has passed
    // Resolving an AppID or refining a deal type changes its identity.
    // Reconcile *after* enrichment as well, then persist/notify canonical keys.
    const activeDeals = mergeSteamDuplicates(
      enriched.filter((d) => !isExpired(d.endsAt, nowMs)),
    ).map(canonicalizeDeal);

    // Persist active deals to SQLite
    if (this.options.dealsRepo) {
      const activeIds = new Set<string>();
      for (const deal of activeDeals) {
        this.options.dealsRepo.upsertDeal(deal, now.toISOString());
        activeIds.add(deal.id);
      }
      this.options.dealsRepo.markExpiredInactive(now.toISOString());
      // Only deactivate missing deals if at least half of providers succeeded
      const okCount = providerSummary.filter((p) => p.ok).length;
      if (okCount >= Math.max(1, Math.floor(providerSummary.length / 2))) {
        this.options.dealsRepo.markMissingInactive(activeIds);
      }
    }

    return {
      rawCount: rawDeals.length,
      deals: activeDeals,
      providerSummary,
    };
  }
}
