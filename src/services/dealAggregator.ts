import crypto from 'node:crypto';
import { SOURCE_META } from '../config/constants.js';
import type { DealsRepo } from '../database/dealsRepo.js';
import type { StatsRepo } from '../database/statsRepo.js';
import type { DealProvider, ProviderContext } from '../providers/base.js';
import type { DealType, GameDeal, RawDeal } from '../types/deal.js';
import { getLogger } from '../utils/logger.js';
import {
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

export function buildDedupeKey(raw: RawDeal): string {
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
  return `${raw.platform}:${norm}:${group}`;
}

function rawToGameDeal(raw: RawDeal): GameDeal {
  const dedupeKey = buildDedupeKey(raw);
  const id = crypto.createHash('sha1').update(dedupeKey).digest('hex').slice(0, 16);
  return {
    id,
    dedupeKey,
    title: raw.title.trim(),
    normalizedTitle: normalizeTitle(raw.title),
    description: raw.description?.trim() || null,
    instructions: raw.instructions?.trim() || null,
    dealType: raw.dealType,
    source: raw.source,
    sourceName: raw.sourceName ?? SOURCE_META[raw.source]?.name ?? 'Other Store',
    platform: raw.platform,
    url: raw.url,
    directUrl: raw.directUrl ?? raw.url,
    storeUrl: raw.storeUrl ?? null,
    imageUrl: isValidHttpUrl(raw.imageUrl) ? raw.imageUrl : null,
    thumbnailUrl: isValidHttpUrl(raw.thumbnailUrl) ? raw.thumbnailUrl : null,
    originalPriceText: raw.originalPriceText ?? null,
    originalPriceUsd: raw.originalPriceUsd ?? null,
    discountPercent: raw.discountPercent ?? null,
    startsAt: raw.startsAt ?? null,
    endsAt: raw.endsAt ?? null,
    publishedAt: raw.publishedAt ?? null,
    steamAppId: raw.steamAppId ?? null,
    steam: null,
    providers: [raw.provider],
    attribution: raw.attribution ?? null,
    isActive: true,
  };
}

function pickBetterUrl(current: string, incoming: string): string {
  const currAgg = isAggregatorUrl(current);
  const incAgg = isAggregatorUrl(incoming);
  if (currAgg && !incAgg) return incoming;
  return current;
}

export function mergeDeals(existing: GameDeal, incoming: GameDeal): GameDeal {
  const preferSource =
    existing.source === 'other' && incoming.source !== 'other'
      ? incoming.source
      : existing.source;

  const preferSourceName =
    existing.source === 'other' && incoming.source !== 'other'
      ? incoming.sourceName
      : existing.sourceName;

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
    steam: existing.steam ?? incoming.steam,
    providers,
    attribution,
    dealType:
      existing.dealType === 'free_to_keep' && incoming.dealType === 'steam_key'
        ? 'steam_key'
        : existing.dealType,
  };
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

    let merged = [...map.values()];

    // Also merge secondary Steam deals that match by normalizedTitle when one lacked steamAppId
    const byNorm = new Map<string, GameDeal>();
    const finalList: GameDeal[] = [];
    for (const d of merged) {
      if (d.platform === 'steam') {
        const key = `${d.normalizedTitle}:${dealTypeGroup(d.dealType)}:${d.source}`;
        const prev = byNorm.get(key);
        if (prev) {
          const combined = mergeDeals(prev, d);
          byNorm.set(key, combined);
          const idx = finalList.indexOf(prev);
          if (idx !== -1) finalList[idx] = combined;
          continue;
        }
        byNorm.set(key, d);
      }
      finalList.push(d);
    }

    // Enrich Steam deals with appdetails + HTML +1 badge checks
    let enriched = finalList;
    if (this.options.enricher) {
      enriched = await this.options.enricher.enrichDeals(finalList, ctx.signal);
    }

    // Remove any deals whose Steam-verified promo end date has passed
    const activeDeals = enriched.filter((d) => !isExpired(d.endsAt, nowMs));

    // Persist active deals to SQLite
    if (this.options.dealsRepo) {
      const activeIds = new Set<string>();
      for (const deal of activeDeals) {
        this.options.dealsRepo.upsertDeal(deal);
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
