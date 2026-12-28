import { SOURCE_META } from '../config/constants.js';
import type { DealSource, DealType, RawDeal, TargetPlatform } from '../types/deal.js';
import {
  detectPlatformFromText,
  detectSourceFromText,
  detectSourceFromUrl,
  extractSteamAppId,
  isAggregatorUrl,
  isValidHttpUrl,
  parseUsdPrice,
  stripHtml,
} from '../utils/text.js';
import { isExpired, parseGamerPowerDate } from '../utils/time.js';
import {
  fetchJson,
  resolveRedirectLocation,
  type DealProvider,
  type ProviderContext,
} from './base.js';

interface GamerPowerItem {
  id: number;
  title: string;
  worth?: string;
  thumbnail?: string;
  image?: string;
  description?: string;
  instructions?: string;
  open_giveaway_url?: string;
  open_giveaway?: string;
  gamerpower_url?: string;
  published_date?: string;
  type?: string;
  platforms?: string;
  end_date?: string;
  status?: string;
}

const REDIRECT_TTL_MS = 24 * 60 * 60 * 1000;
const MAX_FRESH_REDIRECTS = 15;

function classifyDealType(item: GamerPowerItem, source: DealSource, platform: TargetPlatform): DealType {
  const typeLower = (item.type ?? '').toLowerCase();
  const titleLower = (item.title ?? '').toLowerCase();
  const descLower = (item.description ?? '').toLowerCase();

  if (/free\s+weekend/.test(titleLower)) return 'free_weekend';

  if (typeLower.includes('early access') || typeLower.includes('beta') || /\b(?:beta|playtest|alpha)\b/.test(titleLower)) {
    return 'beta';
  }

  if (typeLower.includes('dlc')) {
    if (/\b(?:pack|bundle|skin|kit|points|emblem|outfit|decal|mystery box|bonus code|hat|cape|scroll|boost|coin|currency)\b/.test(titleLower) && !/\b(?:dlc|expansion|episode|chapter|campaign|story)\b/.test(titleLower)) {
      return 'loot';
    }
    return 'dlc';
  }

  if (typeLower.includes('game')) {
    if (platform === 'steam' && source !== 'steam') {
      return 'steam_key';
    }
    if (platform === 'steam' && /\bkey\b/.test(titleLower) && !/\bstore\b/.test(descLower)) {
      return 'steam_key';
    }
    return 'free_to_keep';
  }

  return 'loot';
}

function detectPlatform(platformsStr?: string): TargetPlatform {
  const p = (platformsStr ?? '').toLowerCase();
  if (p.includes('steam')) return 'steam';
  if (p.includes('epic games')) return 'epic';
  if (p.includes('gog')) return 'gog';
  if (p.includes('ubisoft') || p.includes('uplay')) return 'ubisoft';
  if (p.includes('itch.io') || p.includes('itchio')) return 'itchio';
  if (p.includes('drm-free')) return 'drm_free';
  if (p.includes('android') || p.includes('ios')) return 'mobile';
  if (p.includes('playstation') || p.includes('xbox') || p.includes('switch')) return 'console';
  return detectPlatformFromText(p);
}

export class GamerPowerProvider implements DealProvider {
  readonly name = 'gamerpower' as const;

  async fetchDeals(ctx: ProviderContext): Promise<RawDeal[]> {
    const items = await fetchJson<GamerPowerItem[]>(
      'https://www.gamerpower.com/api/giveaways',
      { signal: ctx.signal, fetchFn: ctx.fetchFn },
    );

    if (!Array.isArray(items)) return [];

    const nowMs = (ctx.now ?? new Date()).getTime();
    let freshRedirects = 0;
    const results: RawDeal[] = [];

    const priorityOf = (item: GamerPowerItem): number => {
      const t = (item.type ?? '').toLowerCase();
      if (t.includes('game')) return 0;
      if (t.includes('dlc')) return 1;
      return 2;
    };
    const prioritizedItems = [...items].sort((a, b) => priorityOf(a) - priorityOf(b));

    for (const item of prioritizedItems) {
      if (!item?.id || !item.title) continue;
      if (item.status && item.status.toLowerCase() !== 'active') continue;

      const endsAt = parseGamerPowerDate(item.end_date);
      if (isExpired(endsAt, nowMs)) continue;

      const openUrl = isValidHttpUrl(item.open_giveaway_url)
        ? item.open_giveaway_url
        : isValidHttpUrl(item.open_giveaway)
          ? item.open_giveaway
          : isValidHttpUrl(item.gamerpower_url)
            ? item.gamerpower_url
            : null;
      if (!openUrl) continue;

      const platform = detectPlatform(item.platforms);
      const isGameOrKey =
        (item.type ?? '').toLowerCase().includes('game') ||
        /\b(?:steam|key|fanatical|lenovo|alienware|humble)\b/i.test(item.title);

      let directUrl: string | null = null;
      if (ctx.dealsRepo) {
        const cached = ctx.dealsRepo.getRedirectCache(openUrl, REDIRECT_TTL_MS, nowMs);
        if (cached && isValidHttpUrl(cached)) {
          directUrl = cached;
        }
      }

      if (!directUrl && isGameOrKey && freshRedirects < MAX_FRESH_REDIRECTS) {
        freshRedirects++;
        const resolved = await resolveRedirectLocation(openUrl, {
          signal: ctx.signal,
          fetchFn: ctx.fetchFn,
        });
        if (resolved && isValidHttpUrl(resolved) && !isAggregatorUrl(resolved)) {
          directUrl = resolved;
          ctx.dealsRepo?.setRedirectCache(openUrl, resolved, nowMs);
        }
      }

      const urlSource = detectSourceFromUrl(directUrl);
      const textSources = [
        detectSourceFromText(item.title),
        detectSourceFromText(item.instructions),
        detectSourceFromText(item.description),
      ].filter((s): s is DealSource => s !== null);

      const thirdPartyTextSource = textSources.find((s) =>
        ['fanatical', 'lenovo', 'alienware', 'humble', 'indiegala'].includes(s),
      );

      const source =
        urlSource ??
        thirdPartyTextSource ??
        textSources[0] ??
        (platform === 'epic'
          ? 'epic'
          : platform === 'gog'
            ? 'gog'
            : platform === 'itchio'
              ? 'itchio'
              : platform === 'ubisoft'
                ? 'ubisoft'
                : platform === 'steam'
                  ? 'steam'
                  : 'other');

      const dealType = classifyDealType(item, source, platform);
      const steamAppId =
        extractSteamAppId(directUrl) ??
        extractSteamAppId(item.description) ??
        extractSteamAppId(item.instructions);

      const worthClean =
        item.worth && !/^n\/?a$/i.test(item.worth.trim())
          ? item.worth.trim()
          : null;

      results.push({
        provider: this.name,
        externalId: `gp:${item.id}`,
        title: item.title.trim(),
        description: item.description ? stripHtml(item.description) : null,
        instructions: item.instructions ? stripHtml(item.instructions) : null,
        dealType,
        source,
        sourceName: SOURCE_META[source]?.name ?? 'Other Store',
        platform,
        url: openUrl,
        directUrl: directUrl ?? openUrl,
        storeUrl: directUrl ?? null,
        imageUrl: isValidHttpUrl(item.image) ? item.image : isValidHttpUrl(item.thumbnail) ? item.thumbnail : null,
        thumbnailUrl: isValidHttpUrl(item.thumbnail) ? item.thumbnail : isValidHttpUrl(item.image) ? item.image : null,
        originalPriceText: worthClean,
        originalPriceUsd: parseUsdPrice(worthClean),
        discountPercent: worthClean ? 100 : null,
        publishedAt: parseGamerPowerDate(item.published_date),
        endsAt,
        steamAppId,
        attribution: 'GamerPower.com',
      });
    }

    return results;
  }
}
