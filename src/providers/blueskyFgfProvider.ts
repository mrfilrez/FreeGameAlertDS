import { SOURCE_META } from '../config/constants.js';
import type { DealSource, DealType, RawDeal, TargetPlatform } from '../types/deal.js';
import {
  detectPlatformFromText,
  detectSourceFromText,
  detectSourceFromUrl,
  extractSteamAppId,
  isValidHttpUrl,
  decodeHtmlEntities,
  isAggregatorUrl,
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

interface RedditPost {
  id?: string;
  title?: string;
  url?: string;
  url_overridden_by_dest?: string;
  selftext?: string;
  link_flair_text?: string;
}

type RedditListing = Array<{ data?: { children?: Array<{ data?: RedditPost }> } }>;

function redditPostId(url: string): string | null {
  if (!isValidHttpUrl(url)) return null;
  const { hostname, pathname } = new URL(url);
  if (hostname === 'redd.it') return pathname.match(/^\/([a-z0-9]+)\/?$/i)?.[1] ?? null;
  if (hostname === 'reddit.com' || hostname.endsWith('.reddit.com')) {
    return pathname.match(/\/comments\/([a-z0-9]+)(?:\/|$)/i)?.[1] ?? null;
  }
  return null;
}

function isClaimLink(url: string): boolean {
  if (!isValidHttpUrl(url) || isAggregatorUrl(url)) return false;
  const host = new URL(url).hostname.toLowerCase();
  return !['youtube.com', 'youtu.be', 'tiktok.com', 'instagram.com', 'discord.com', 'discord.gg', 'steamdb.info']
    .some((domain) => host === domain || host.endsWith('.' + domain));
}

function textLinks(text: string): string[] {
  return (decodeHtmlEntities(text).match(/https?:\/\/[^\s<>()\]]+/g) ?? [])
    .map((url) => url.replace(/[.,;!]+$/, ''))
    .filter(isValidHttpUrl);
}

function redditDetails(post: RedditPost): { links: string[]; destination: string | null; text: string } {
  const destination = [post.url_overridden_by_dest, post.url].find(
    (url): url is string => typeof url === 'string' && isClaimLink(url),
  ) ?? null;
  return {
    destination,
    links: [...new Set([...(destination ? [destination] : []), ...textLinks(post.selftext ?? '')])],
    text: [post.title, post.link_flair_text, post.selftext].filter(Boolean).join(' '),
  };
}

export class BlueskyFgfProvider implements DealProvider {
  readonly name = 'bluesky_fgf' as const;
  private readonly redditCache = new Map<string, { expiresAt: number; data: ReturnType<typeof redditDetails> | null }>();
  private redditToken: { value: string; expiresAt: number } | null = null;
  private redditRetryAfter = 0;

  constructor(private readonly redditAuth = {
    clientId: process.env.REDDIT_CLIENT_ID,
    clientSecret: process.env.REDDIT_CLIENT_SECRET,
    userAgent: process.env.REDDIT_USER_AGENT,
  }) {}

  private async getRedditToken(ctx: ProviderContext): Promise<string | null> {
    const { clientId, clientSecret, userAgent } = this.redditAuth;
    if (!clientId || !clientSecret || !userAgent) return null;
    const now = Date.now();
    if (this.redditRetryAfter > now) return null;
    if (this.redditToken && this.redditToken.expiresAt > now) return this.redditToken.value;
    try {
      const signal = AbortSignal.timeout(5_000);
      const response = await (ctx.fetchFn ?? fetch)('https://www.reddit.com/api/v1/access_token', {
        method: 'POST',
        headers: {
          Authorization: 'Basic ' + Buffer.from(clientId + ':' + clientSecret).toString('base64'),
          'Content-Type': 'application/x-www-form-urlencoded',
          'User-Agent': userAgent,
        },
        body: 'grant_type=client_credentials',
        redirect: 'error',
        signal: ctx.signal ? AbortSignal.any([signal, ctx.signal]) : signal,
      });
      if (!response.ok) throw new Error('Reddit authorization failed');
      const data = await response.json() as { access_token?: string; expires_in?: number };
      if (!data.access_token || !data.expires_in) throw new Error('Missing Reddit token');
      this.redditToken = { value: data.access_token, expiresAt: now + Math.max(0, data.expires_in - 60) * 1000 };
      return this.redditToken.value;
    } catch {
      this.redditRetryAfter = now + 10 * 60_000;
      return null;
    }
  }

  private async readReddit(url: string, ctx: ProviderContext): Promise<ReturnType<typeof redditDetails> | null> {
    const id = redditPostId(url);
    if (!id) return null;
    const now = Date.now();
    const cached = this.redditCache.get(id);
    if (cached && cached.expiresAt > now) return cached.data;
    // Reddit requires an approved OAuth integration for hosted bots. Without
    // credentials, retain the Bluesky result and let other providers enrich it.
    const token = await this.getRedditToken(ctx);
    if (!token) return null;
    let data: ReturnType<typeof redditDetails> | null = null;
    try {
      const listing = await fetchJson<RedditListing>(
        `https://oauth.reddit.com/comments/${id}?raw_json=1&limit=1`,
        { signal: ctx.signal, fetchFn: ctx.fetchFn, timeoutMs: 5_000, retries: 0,
          headers: { Authorization: 'Bearer ' + token, 'User-Agent': this.redditAuth.userAgent! } },
      );
      const post = listing?.[0]?.data?.children?.[0]?.data;
      if (post && (!post.id || post.id === id)) data = redditDetails(post);
    } catch {
      // Feed still works with a Reddit link if the post is not accessible.
      this.redditRetryAfter = now + 10 * 60_000;
    }
    if (this.redditCache.size >= 200) this.redditCache.delete(this.redditCache.keys().next().value!);
    this.redditCache.set(id, { data, expiresAt: now + (data ? 24 * 60 : 10) * 60_000 });
    return data;
  }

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

      const feedLinks = extractLinks(post);
      const redditUrl = feedLinks.find((link) => redditPostId(link));
      const feedClaim = feedLinks.find(isClaimLink);
      const reddit = redditUrl && !feedClaim ? await this.readReddit(redditUrl, ctx) : null;
      const links = [...new Set([...feedLinks, ...(reddit?.links ?? [])])];
      const platform = detectPlatformFromText(rawBracketPlatform);
      const claims = links.filter(isClaimLink);
      // Third-party giveaway links take priority over a Steam store reference
      // in the Reddit body. A Steam app link alone isn't proof that Steam
      // distributes the key.
      const merchantLink = claims.find((link) => {
        const source = detectSourceFromUrl(link);
        return source && source !== 'steam';
      });
      const contextText = [rawBracketPlatform, reddit?.text, text, post?.embed?.external?.title, post?.embed?.external?.description]
        .filter(Boolean).join(' ');
      const textSource = detectSourceFromText(contextText);
      const outsideSteam = textSource && textSource !== 'steam' ? textSource : null;
      const explicitDestination = reddit?.destination ?? feedClaim;
      const nativeDestination = detectSourceFromUrl(explicitDestination);
      const source: DealSource =
        detectSourceFromUrl(merchantLink) ??
        outsideSteam ??
        nativeDestination ??
        (platform === 'epic' || platform === 'gog' || platform === 'itchio' || platform === 'ubisoft'
          ? platform : 'other');
      const nonRedditLink = merchantLink ??
        (explicitDestination && (source === 'steam' || detectSourceFromUrl(explicitDestination) !== 'steam')
          ? explicitDestination : null) ??
        claims.find((link) => detectSourceFromUrl(link) !== 'steam');
      const primaryUrl = nonRedditLink ?? redditUrl ?? feedLinks[0];
      if (!primaryUrl) continue;

      const sourceName = source === 'other'
        ? (nonRedditLink && isClaimLink(nonRedditLink)
          ? new URL(nonRedditLink).hostname.replace(/^www\./, '')
          : redditUrl ? 'r/FreeGameFindings (Reddit)' : 'Other Store')
        : SOURCE_META[source].name;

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
        : platform === 'steam' ? null : nonRedditLink ?? null;

      results.push({
        provider: this.name,
        externalId: `bsky:${post?.uri ?? title}`,
        title,
        description: post?.embed?.external?.description ?? null,
        dealType,
        source,
        sourceName,
        platform,
        url: redditUrl ?? primaryUrl,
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
