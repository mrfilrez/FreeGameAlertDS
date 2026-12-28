import { SOURCE_META } from '../config/constants.js';
import type { DealSource, DealType, RawDeal, TargetPlatform } from '../types/deal.js';
import {
  detectPlatformFromText,
  detectSourceFromText,
  detectSourceFromUrl,
  extractSteamAppId,
  isValidHttpUrl,
} from '../utils/text.js';
import { fetchJson, type DealProvider, type ProviderContext } from './base.js';

interface BskyFacet {
  features?: Array<{ $type?: string; uri?: string }>;
}

interface BskyFeedResponse {
  feed?: Array<{
    post?: {
      uri?: string;
      record?: {
        text?: string;
        createdAt?: string;
        facets?: BskyFacet[];
      };
      embed?: {
        external?: {
          uri?: string;
          title?: string;
          description?: string;
          thumb?: string;
        };
      };
    };
  }>;
}

const FGF_PATTERN = /^\s*\[([^\]]+)\]\s*\(([^)]+)\)\s*(.+?)\s+is\s+free!/i;
const MAX_AGE_MS = 24 * 60 * 60 * 1000;

function extractLinks(post: NonNullable<BskyFeedResponse['feed']>[number]['post']): string[] {
  const links: string[] = [];
  const extUri = post?.embed?.external?.uri;
  if (isValidHttpUrl(extUri)) links.push(extUri);

  for (const facet of post?.record?.facets ?? []) {
    for (const feat of facet.features ?? []) {
      if (isValidHttpUrl(feat.uri)) links.push(feat.uri);
    }
  }

  const textMatches = (post?.record?.text ?? '').match(/https?:\/\/[^\s)]+/g) ?? [];
  for (const u of textMatches) {
    if (isValidHttpUrl(u)) links.push(u);
  }

  return [...new Set(links)];
}

export class BlueskyFgfProvider implements DealProvider {
  readonly name = 'bluesky_fgf' as const;

  async fetchDeals(ctx: ProviderContext): Promise<RawDeal[]> {
    const url =
      'https://public.api.bsky.app/xrpc/app.bsky.feed.getAuthorFeed?actor=freegamefindings.bsky.social&limit=30';

    const data = await fetchJson<BskyFeedResponse>(url, {
      signal: ctx.signal,
      fetchFn: ctx.fetchFn,
    });

    const nowMs = (ctx.now ?? new Date()).getTime();
    const results: RawDeal[] = [];

    for (const item of data.feed ?? []) {
      const post = item.post;
      const text = post?.record?.text ?? '';
      const createdAt = post?.record?.createdAt ?? null;
      if (!text) continue;

      if (createdAt) {
        const ts = Date.parse(createdAt);
        if (Number.isFinite(ts) && nowMs - ts > MAX_AGE_MS) continue;
      }

      const match = text.match(FGF_PATTERN);
      if (!match) continue;

      const [, rawBracketPlatform, rawParenType, rawTitle] = match;
      const title = rawTitle.trim();
      if (!title || /\band\s+more$/i.test(title)) {
        // Multi-game roundup posts are skipped unless specific Steam link is unambiguous
        continue;
      }

      const links = extractLinks(post);
      const nonRedditLink = links.find(
        (l) => !/(?:redd\.it|reddit\.com|bsky\.app|youtube\.com|tiktok\.com|instagram\.com)/i.test(l),
      );
      const primaryUrl = nonRedditLink ?? links[0];
      if (!primaryUrl) continue;

      const platform = detectPlatformFromText(rawBracketPlatform);
      const detectedUrlSource = links
        .map((l) => detectSourceFromUrl(l))
        .find((s): s is DealSource => s !== null);
      const detectedTextSource =
        detectSourceFromText(text) ?? detectSourceFromText(rawBracketPlatform);

      const thirdPartyTextSource =
        detectedTextSource && detectedTextSource !== 'steam'
          ? detectedTextSource
          : null;

      const source: DealSource =
        detectedUrlSource ??
        thirdPartyTextSource ??
        (platform === 'epic'
          ? 'epic'
          : platform === 'gog'
            ? 'gog'
            : platform === 'itchio'
              ? 'itchio'
              : platform === 'ubisoft'
                ? 'ubisoft'
                : 'other');

      const sourceName =
        source === 'other' && !nonRedditLink && /redd\.it|reddit\.com/i.test(primaryUrl)
          ? 'r/FreeGameFindings (Reddit)'
          : (SOURCE_META[source]?.name ?? 'Other Store');

      const typeLower = rawParenType.toLowerCase();
      let dealType: DealType;
      if (/free\s+weekend|\bweekend\b/i.test(text)) {
        dealType = 'free_weekend';
      } else if (typeLower.includes('dlc')) {
        dealType = 'dlc';
      } else if (
        typeLower.includes('beta') ||
        typeLower.includes('alpha') ||
        typeLower.includes('playtest')
      ) {
        dealType = 'beta';
      } else if (typeLower.includes('game')) {
        dealType = platform === 'steam' && source !== 'steam' ? 'steam_key' : 'free_to_keep';
      } else {
        dealType = 'loot';
      }

      const steamAppId =
        links.map((l) => extractSteamAppId(l)).find((id): id is number => id !== null) ??
        null;

      const storeUrl = steamAppId
        ? `https://store.steampowered.com/app/${steamAppId}/`
        : nonRedditLink ?? null;

      results.push({
        provider: this.name,
        externalId: `bsky:${post?.uri ?? title}`,
        title,
        description: post?.embed?.external?.description ?? null,
        dealType,
        source,
        sourceName,
        platform,
        url: primaryUrl,
        directUrl: nonRedditLink ?? primaryUrl,
        storeUrl,
        imageUrl: steamAppId
          ? `https://shared.akamai.steamstatic.com/store_item_assets/steam/apps/${steamAppId}/header.jpg`
          : isValidHttpUrl(post?.embed?.external?.thumb)
            ? post!.embed!.external!.thumb!
            : null,
        publishedAt: createdAt,
        steamAppId,
      });
    }

    return results;
  }
}
