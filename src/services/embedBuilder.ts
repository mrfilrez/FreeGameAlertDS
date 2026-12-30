import {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  EmbedBuilder,
} from 'discord.js';
import {
  DEAL_TYPE_META,
  PLATFORM_META,
  SOURCE_META,
} from '../config/constants.js';
import { getTranslator, type Translations } from '../i18n/index.js';
import type { GameDeal } from '../types/deal.js';
import type { GuildSettings } from '../types/settings.js';
import {
  isValidHttpUrl,
  parseHexColor,
  truncateText,
} from '../utils/text.js';
import { formatDiscordTimestamp } from '../utils/time.js';
import { evaluateSteamPlusOne } from './steamEnricher.js';

export interface RenderedDealMessage {
  content?: string;
  embeds: EmbedBuilder[];
  components: ActionRowBuilder<ButtonBuilder>[];
}

export function resolveEmbedColor(deal: GameDeal, settings: GuildSettings): number {
  if (settings.colorMode === 'custom') {
    const parsed = parseHexColor(settings.customColor);
    if (parsed !== null) return parsed;
  }
  if (settings.colorMode === 'type') {
    return DEAL_TYPE_META[deal.dealType]?.color ?? 0x2ecc71;
  }
  return SOURCE_META[deal.source]?.color ?? DEAL_TYPE_META[deal.dealType]?.color ?? 0x5865f2;
}

export function resolveRoleMentions(deal: GameDeal, settings: GuildSettings): string | undefined {
  const roleIds = new Set<string>();
  const m = settings.mentions;
  if (m.defaultRoleId) roleIds.add(m.defaultRoleId);
  if (deal.dealType === 'free_weekend' && m.freeWeekendRoleId) {
    roleIds.add(m.freeWeekendRoleId);
  }
  if (
    (deal.dealType === 'free_to_keep' || deal.dealType === 'steam_key') &&
    m.freeToKeepRoleId
  ) {
    roleIds.add(m.freeToKeepRoleId);
  }
  if (deal.steam?.plusOne.status === 'yes' && m.plusOneRoleId) {
    roleIds.add(m.plusOneRoleId);
  }
  if (roleIds.size === 0) return undefined;
  return [...roleIds].map((id) => `<@&${id}>`).join(' ');
}

function formatPriceText(deal: GameDeal, t: Translations): string {
  const oldPrice = deal.originalPriceText ?? deal.steam?.originalPriceText;
  if (deal.dealType === 'free_weekend') {
    return oldPrice
      ? `${t.free} (${t.labels.oldPrice}: ${oldPrice})`
      : t.free;
  }
  if (oldPrice) {
    return `~~${oldPrice}~~ → **${t.free}** (${t.discount100})`;
  }
  return `**${t.free}** (${t.discount100})`;
}

function formatPlusOneText(
  deal: GameDeal,
  t: Translations,
  includeReason: boolean,
): string {
  if (deal.platform !== 'steam') {
    return includeReason
      ? `${t.plusOne.na}\n*${t.plusOne.reasons.not_steam}*`
      : t.plusOne.na;
  }

  const info =
    deal.steam?.plusOne ??
    evaluateSteamPlusOne({
      platform: deal.platform,
      source: deal.source,
      dealType: deal.dealType,
      verified: false,
    });

  const label = t.plusOne[info.status];
  if (!includeReason) return label;
  const reason = t.plusOne.reasons[info.reasonCode];
  return `${label}\n*${reason}*`;
}

function formatEndTimeText(deal: GameDeal, t: Translations): string {
  if (!deal.endsAt) return t.labels.noEndDate;
  const rel = formatDiscordTimestamp(deal.endsAt, 'R');
  const abs = formatDiscordTimestamp(deal.endsAt, 'f');
  if (!rel || !abs) return t.labels.noEndDate;
  return `${rel} (${abs})`;
}

function formatCardsAndAchievements(deal: GameDeal, t: Translations): string | null {
  const steam = deal.steam;
  if (!steam) return null;
  const parts: string[] = [];
  if (steam.hasTradingCards) {
    parts.push(steam.dropsTradingCards ? `🃏 ${t.labels.cardsYes}` : `🃏 ${t.labels.cardsNoDrops}`);
  } else {
    parts.push(`🃏 ${t.labels.cardsNo}`);
  }
  if (typeof steam.achievementsCount === 'number' && steam.achievementsCount > 0) {
    parts.push(t.labels.achievements(steam.achievementsCount));
  }
  return parts.join(' • ');
}

function applyImages(
  embed: EmbedBuilder,
  deal: GameDeal,
  settings: GuildSettings,
  presetDefault: 'banner' | 'thumbnail' | 'both' | 'none',
): void {
  const mode = settings.imageMode === 'preset' ? presetDefault : settings.imageMode;
  const banner = isValidHttpUrl(deal.imageUrl)
    ? deal.imageUrl
    : isValidHttpUrl(deal.steam?.headerImage)
      ? deal.steam!.headerImage!
      : null;
  const thumb = isValidHttpUrl(deal.thumbnailUrl)
    ? deal.thumbnailUrl
    : banner;

  if (mode === 'banner' || mode === 'both') {
    if (banner) embed.setImage(banner);
  }
  if (mode === 'thumbnail' || mode === 'both') {
    if (thumb) embed.setThumbnail(thumb);
  }
}

function buildFooterText(deal: GameDeal, settings: GuildSettings, t: Translations): string | null {
  if (!settings.fields.showFooter) return null;
  const parts: string[] = [];
  if (settings.customFooter && settings.customFooter.trim()) {
    parts.push(settings.customFooter.trim());
  } else {
    parts.push('FreeGameAlertDS');
    parts.push(t.dealTypeShort[deal.dealType]);
  }
  if (deal.attribution) {
    parts.push(t.labels.viaAttribution(deal.attribution));
  }
  return truncateText(parts.join(' • '), 2000);
}

const SOURCE_HUB_URLS: Partial<Record<GameDeal['source'], string>> = {
  lenovo: 'https://gaming.lenovo.com/',
  fanatical: 'https://www.fanatical.com/en/',
  alienware: 'https://na.alienwarearena.com/',
  humble: 'https://www.humblebundle.com/',
  indiegala: 'https://freebies.indiegala.com/',
};

function getHost(url: string): string {
  try {
    return new URL(url).hostname.toLowerCase();
  } catch {
    return '';
  }
}

function buildButtons(
  deal: GameDeal,
  settings: GuildSettings,
  t: Translations,
): ActionRowBuilder<ButtonBuilder>[] {
  if (!settings.fields.showButtons) return [];
  const row = new ActionRowBuilder<ButtonBuilder>();

  const claimUrl = isValidHttpUrl(deal.directUrl)
    ? deal.directUrl
    : isValidHttpUrl(deal.url)
      ? deal.url
      : null;

  let isAggregatorClaim = false;
  if (claimUrl) {
    const host = getHost(claimUrl);
    const isReddit =
      host === 'redd.it' ||
      host.endsWith('.redd.it') ||
      host === 'reddit.com' ||
      host.endsWith('.reddit.com');
    const isGgDeals = host === 'gg.deals' || host.endsWith('.gg.deals');
    const isGamerPower = host === 'gamerpower.com' || host.endsWith('.gamerpower.com');
    isAggregatorClaim = isReddit || isGgDeals || isGamerPower;

    const primaryLabel = isReddit
      ? t.labels.redditButton
      : isGgDeals
        ? t.labels.ggDealsButton
        : t.labels.claimButton;

    row.addComponents(
      new ButtonBuilder()
        .setStyle(ButtonStyle.Link)
        .setLabel(truncateText(primaryLabel, 80))
        .setURL(claimUrl),
    );
  }

  const hubUrl = isAggregatorClaim ? SOURCE_HUB_URLS[deal.source] : undefined;
  if (hubUrl && hubUrl !== claimUrl) {
    row.addComponents(
      new ButtonBuilder()
        .setStyle(ButtonStyle.Link)
        .setLabel(truncateText(t.labels.storeHubButton(SOURCE_META[deal.source].name), 80))
        .setURL(hubUrl),
    );
  }

  // A direct merchant link is the claim destination; keep the original
  // Reddit thread available for discussion and instructions.
  if (isValidHttpUrl(deal.url) && deal.url !== claimUrl) {
    const host = getHost(deal.url);
    if (host === 'redd.it' || host === 'reddit.com' || host.endsWith('.reddit.com')) {
      row.addComponents(
        new ButtonBuilder()
          .setStyle(ButtonStyle.Link)
          .setLabel(truncateText(t.labels.redditButton, 80))
          .setURL(deal.url),
      );
    }
  }

  if (deal.steamAppId && deal.platform === 'steam') {
    const steamUrl = `https://store.steampowered.com/app/${deal.steamAppId}/`;
    if (claimUrl !== steamUrl) {
      row.addComponents(
        new ButtonBuilder()
          .setStyle(ButtonStyle.Link)
          .setLabel(truncateText(t.labels.steamButton, 80))
          .setURL(steamUrl),
      );
    }
    if (settings.fields.showSteamDbButton) {
      row.addComponents(
        new ButtonBuilder()
          .setStyle(ButtonStyle.Link)
          .setLabel(truncateText(t.labels.steamDbButton, 80))
          .setURL(`https://steamdb.info/app/${deal.steamAppId}/`),
      );
    }
  }

  return row.components.length > 0 ? [row] : [];
}

function safeAddField(
  embed: EmbedBuilder,
  name: string,
  value: string,
  inline: boolean,
): void {
  const safeName = truncateText(name, 256) || '—';
  const safeVal = truncateText(value, 1024) || '—';
  embed.addFields({ name: safeName, value: safeVal, inline });
}

export function renderDealMessage(
  deal: GameDeal,
  settings: GuildSettings,
): RenderedDealMessage {
  const t = getTranslator(settings.locale);
  const f = settings.fields;
  const color = resolveEmbedColor(deal, settings);
  const srcMeta = SOURCE_META[deal.source];
  const platMeta = PLATFORM_META[deal.platform];
  const claimUrl = isValidHttpUrl(deal.directUrl)
    ? deal.directUrl
    : isValidHttpUrl(deal.url)
      ? deal.url
      : undefined;

  const embed = new EmbedBuilder().setColor(color);
  const titlePrefix = DEAL_TYPE_META[deal.dealType]?.emoji ?? '🎁';
  embed.setTitle(truncateText(`${titlePrefix} ${deal.title}`, 256));
  if (claimUrl) embed.setURL(claimUrl);

  const sourceLabel = `${srcMeta.emoji} ${deal.sourceName || srcMeta.name}`;
  const platLabel = `${platMeta.emoji} ${platMeta.name}`;
  const descTrimmed = deal.description
    ? truncateText(deal.description, settings.descriptionMaxLength)
    : null;

  if (settings.embedStyle === 'minimal') {
    const parts: string[] = [];
    if (f.showOldPrice) parts.push(formatPriceText(deal, t));
    if (f.showSource) parts.push(sourceLabel);
    if (f.showPlatform && deal.platform !== deal.source) parts.push(platLabel);
    if (f.showPlusOne && deal.platform === 'steam') {
      parts.push(formatPlusOneText(deal, t, false));
    }
    if (f.showEndTime && deal.endsAt) {
      const rel = formatDiscordTimestamp(deal.endsAt, 'R');
      if (rel) parts.push(`⏰ ${rel}`);
    }
    embed.setDescription(truncateText(parts.join(' • '), 4096));
    applyImages(embed, deal, settings, 'none');
  } else if (settings.embedStyle === 'compact') {
    const lines: string[] = [];
    lines.push(`**${t.dealTypes[deal.dealType]}**`);
    if (f.showDescription && descTrimmed) lines.push(descTrimmed);
    if (deal.dealType === 'free_weekend') lines.push(`*${t.labels.freeWeekendNote}*`);
    embed.setDescription(truncateText(lines.join('\n\n'), 4096));

    if (f.showOldPrice) safeAddField(embed, t.labels.price, formatPriceText(deal, t), true);
    if (f.showSource) safeAddField(embed, t.labels.source, sourceLabel, true);
    if (f.showPlatform) safeAddField(embed, t.labels.platform, platLabel, true);
    if (f.showPlusOne && deal.platform === 'steam') {
      safeAddField(embed, t.labels.plusOne, formatPlusOneText(deal, t, false), true);
    }
    if (f.showEndTime) safeAddField(embed, t.labels.endsAt, formatEndTimeText(deal, t), true);
    applyImages(embed, deal, settings, 'thumbnail');
  } else if (settings.embedStyle === 'card') {
    const lines: string[] = [];
    if (f.showDescription && descTrimmed) lines.push(descTrimmed);
    if (f.showOldPrice) lines.push(`${t.labels.price}: ${formatPriceText(deal, t)}`);
    if (f.showEndTime) lines.push(`${t.labels.endsAt}: ${formatEndTimeText(deal, t)}`);
    if (f.showPlusOne && deal.platform === 'steam') {
      lines.push(`${t.labels.plusOne}: ${formatPlusOneText(deal, t, false)}`);
    }
    if (deal.dealType === 'free_weekend') lines.push(`*${t.labels.freeWeekendNote}*`);
    embed.setDescription(truncateText(lines.join('\n'), 4096));

    if (f.showSource) safeAddField(embed, t.labels.source, sourceLabel, true);
    if (f.showPlatform) safeAddField(embed, t.labels.platform, platLabel, true);
    applyImages(embed, deal, settings, 'banner');
  } else if (settings.embedStyle === 'gamer') {
    embed.setAuthor({
      name: truncateText(`${t.dealTypes[deal.dealType]} • ${srcMeta.name}`, 256),
    });
    const descParts: string[] = [];
    if (deal.steam?.genres.length) {
      descParts.push(`🏷️ *${deal.steam.genres.join(' · ')}*`);
    }
    if (f.showDescription && descTrimmed) descParts.push(descTrimmed);
    if (deal.dealType === 'free_weekend') descParts.push(`ℹ️ *${t.labels.freeWeekendNote}*`);
    if (descParts.length) embed.setDescription(truncateText(descParts.join('\n\n'), 4096));

    if (f.showOldPrice) safeAddField(embed, t.labels.oldPrice, formatPriceText(deal, t), true);
    if (f.showSource) safeAddField(embed, t.labels.source, sourceLabel, true);
    if (f.showPlatform) safeAddField(embed, t.labels.platform, platLabel, true);
    if (f.showPlusOne && deal.platform === 'steam') {
      safeAddField(embed, t.labels.plusOne, formatPlusOneText(deal, t, true), false);
    }
    if (f.showSteamRating && deal.steam?.reviewPercent != null) {
      const cnt = (deal.steam.reviewCount ?? 0).toLocaleString(
        settings.locale === 'ru' ? 'ru-RU' : 'en-US',
      );
      const revStr = deal.steam.reviewSummaryText
        ? `${deal.steam.reviewSummaryText} — ${t.labels.reviews(deal.steam.reviewPercent, cnt)}`
        : t.labels.reviews(deal.steam.reviewPercent, cnt);
      safeAddField(embed, t.labels.steamRating, revStr, true);
    }
    if (f.showCardsAndAchievements) {
      const ca = formatCardsAndAchievements(deal, t);
      if (ca) safeAddField(embed, t.labels.cardsAndAchievements, ca, true);
    }
    if (f.showEndTime) safeAddField(embed, t.labels.endsAt, formatEndTimeText(deal, t), false);
    if (f.showInstructions && deal.instructions) {
      safeAddField(embed, t.labels.instructions, truncateText(deal.instructions, 500), false);
    }
    applyImages(embed, deal, settings, 'both');
  } else {
    // 'detailed' (default)
    embed.setAuthor({ name: truncateText(t.dealTypes[deal.dealType], 256) });
    const descParts: string[] = [];
    if (f.showDescription && descTrimmed) descParts.push(descTrimmed);
    if (deal.dealType === 'free_weekend') descParts.push(`ℹ️ *${t.labels.freeWeekendNote}*`);
    if (descParts.length) embed.setDescription(truncateText(descParts.join('\n\n'), 4096));

    if (f.showOldPrice) safeAddField(embed, t.labels.oldPrice, formatPriceText(deal, t), true);
    if (f.showSource) safeAddField(embed, t.labels.source, sourceLabel, true);
    if (f.showPlatform) safeAddField(embed, t.labels.platform, platLabel, true);
    if (f.showPlusOne && deal.platform === 'steam') {
      safeAddField(embed, t.labels.plusOne, formatPlusOneText(deal, t, true), false);
    }
    if (f.showEndTime) safeAddField(embed, t.labels.endsAt, formatEndTimeText(deal, t), false);
    if (f.showSteamRating && deal.steam?.reviewPercent != null) {
      const cnt = (deal.steam.reviewCount ?? 0).toLocaleString(
        settings.locale === 'ru' ? 'ru-RU' : 'en-US',
      );
      safeAddField(embed, t.labels.steamRating, t.labels.reviews(deal.steam.reviewPercent, cnt), true);
    }
    if (f.showCardsAndAchievements && deal.steam) {
      const ca = formatCardsAndAchievements(deal, t);
      if (ca) safeAddField(embed, t.labels.cardsAndAchievements, ca, true);
    }
    if (f.showInstructions && deal.instructions) {
      safeAddField(embed, t.labels.instructions, truncateText(deal.instructions, 500), false);
    }
    applyImages(embed, deal, settings, 'banner');
  }

  const footerText = buildFooterText(deal, settings, t);
  if (footerText) {
    embed.setFooter({ text: footerText });
  }
  if (deal.publishedAt && Number.isFinite(Date.parse(deal.publishedAt))) {
    embed.setTimestamp(new Date(deal.publishedAt));
  }

  return {
    content: resolveRoleMentions(deal, settings),
    embeds: [embed],
    components: buildButtons(deal, settings, t),
  };
}

export function getSampleDeals(): GameDeal[] {
  const inTwoDays = new Date(Date.now() + 2 * 86_400 * 1000).toISOString();
  const inFiveDays = new Date(Date.now() + 5 * 86_400 * 1000).toISOString();
  const nowIso = new Date().toISOString();

  return [
    {
      id: 'sample-fanatical-1',
      dedupeKey: 'sample:fanatical:steam_key',
      title: 'Prey (Sample Steam Key)',
      normalizedTitle: 'prey',
      description:
        'Научно-фантастический экшен-триллер на борту космической станции «Талос-1». Пример уведомления о бесплатном ключе Steam с сайта Fanatical.',
      instructions: '1. Войдите на Fanatical и подпишитесь на рассылку. 2. Привяжите Steam и заберите ключ.',
      dealType: 'steam_key',
      source: 'fanatical',
      sourceName: 'Fanatical',
      platform: 'steam',
      url: 'https://www.fanatical.com/',
      directUrl: 'https://www.fanatical.com/',
      storeUrl: 'https://store.steampowered.com/app/480490/',
      imageUrl: 'https://shared.akamai.steamstatic.com/store_item_assets/steam/apps/480490/header.jpg',
      thumbnailUrl: 'https://shared.akamai.steamstatic.com/store_item_assets/steam/apps/480490/capsule_231x87.jpg',
      originalPriceText: '$29.99',
      originalPriceUsd: 29.99,
      discountPercent: 100,
      startsAt: nowIso,
      endsAt: inTwoDays,
      publishedAt: nowIso,
      steamAppId: 480490,
      steam: {
        appId: 480490,
        appType: 'game',
        name: 'Prey',
        shortDescription: 'Awaken aboard Talos I, a space station orbiting the moon in the year 2032.',
        headerImage: 'https://shared.akamai.steamstatic.com/store_item_assets/steam/apps/480490/header.jpg',
        originalPriceText: '$29.99',
        originalPriceCents: 2999,
        currency: 'USD',
        discountPercent: 0,
        isFreeToPlay: false,
        profileFeaturesLimited: false,
        steamIsLearning: false,
        hasTradingCards: true,
        dropsTradingCards: true,
        achievementsCount: 58,
        reviewPercent: 90,
        reviewCount: 33400,
        reviewSummaryText: 'Very Positive',
        genres: ['Action', 'Adventure', 'Sci-Fi'],
        promoEndsAt: null,
        freeWeekendEndsAt: null,
        plusOne: {
          status: 'yes',
          givesPlusOne: true,
          dropsCards: true,
          reasonCode: 'retail_steam_key',
        },
      },
      providers: ['gamerpower', 'steam_enricher'],
      attribution: 'GamerPower.com',
      isActive: true,
    },
    {
      id: 'sample-epic-1',
      dedupeKey: 'sample:epic:free_to_keep',
      title: 'Monument Valley 3 (Sample Epic)',
      normalizedTitle: 'monument valley 3',
      description:
        'Атмосферная головоломка с невозможной архитектурой. Пример еженедельной/праздничной 100% раздачи в Epic Games Store.',
      instructions: null,
      dealType: 'free_to_keep',
      source: 'epic',
      sourceName: 'Epic Games Store',
      platform: 'epic',
      url: 'https://store.epicgames.com/ru/free-games',
      directUrl: 'https://store.epicgames.com/ru/free-games',
      storeUrl: 'https://store.epicgames.com/ru/free-games',
      imageUrl: 'https://cdn1.epicgames.com/spt-assets/4b555b48044646f78cb7a98425cc083e/monument-valley-3-128ta.png',
      thumbnailUrl: 'https://cdn1.epicgames.com/spt-assets/4b555b48044646f78cb7a98425cc083e/monument-valley-3-192ie.png',
      originalPriceText: '$14.99',
      originalPriceUsd: 14.99,
      discountPercent: 100,
      startsAt: nowIso,
      endsAt: inFiveDays,
      publishedAt: nowIso,
      steamAppId: null,
      steam: null,
      providers: ['epic'],
      attribution: null,
      isActive: true,
    },
    {
      id: 'sample-weekend-1',
      dedupeKey: 'sample:steam:free_weekend',
      title: 'Portal 2 (Sample Free Weekend)',
      normalizedTitle: 'portal 2',
      description:
        'Пример уведомления о бесплатных выходных в Steam — игра доступна временно до конца акции.',
      instructions: null,
      dealType: 'free_weekend',
      source: 'steam',
      sourceName: 'Steam',
      platform: 'steam',
      url: 'https://store.steampowered.com/app/620/',
      directUrl: 'https://store.steampowered.com/app/620/',
      storeUrl: 'https://store.steampowered.com/app/620/',
      imageUrl: 'https://shared.akamai.steamstatic.com/store_item_assets/steam/apps/620/header.jpg',
      thumbnailUrl: 'https://shared.akamai.steamstatic.com/store_item_assets/steam/apps/620/capsule_231x87.jpg',
      originalPriceText: '$9.99',
      originalPriceUsd: 9.99,
      discountPercent: 100,
      startsAt: nowIso,
      endsAt: inTwoDays,
      publishedAt: nowIso,
      steamAppId: 620,
      steam: {
        appId: 620,
        appType: 'game',
        name: 'Portal 2',
        shortDescription: 'The Perpetual Testing Initiative.',
        headerImage: 'https://shared.akamai.steamstatic.com/store_item_assets/steam/apps/620/header.jpg',
        originalPriceText: '$9.99',
        originalPriceCents: 999,
        currency: 'USD',
        discountPercent: 0,
        isFreeToPlay: false,
        profileFeaturesLimited: false,
        steamIsLearning: false,
        hasTradingCards: true,
        dropsTradingCards: false,
        achievementsCount: 51,
        reviewPercent: 98,
        reviewCount: 340000,
        reviewSummaryText: 'Overwhelmingly Positive',
        genres: ['Action', 'Adventure', 'Puzzle'],
        promoEndsAt: null,
        freeWeekendEndsAt: inTwoDays,
        plusOne: {
          status: 'no',
          givesPlusOne: false,
          dropsCards: false,
          reasonCode: 'free_weekend',
        },
      },
      providers: ['steam_free_weekend'],
      attribution: null,
      isActive: true,
    },
    {
      id: 'sample-lenovo-1',
      dedupeKey: 'sample:lenovo:steam_key',
      title: 'Dredge (Sample Lenovo Drop)',
      normalizedTitle: 'dredge',
      description:
        'Пример уведомления о раздаче ключа Steam на Lenovo Legion Gaming Community (количество ключей ограничено).',
      instructions: '1. Перейдите в Lenovo Gaming Community. 2. Возьмите ваучер и активируйте ключ в Steam.',
      dealType: 'steam_key',
      source: 'lenovo',
      sourceName: 'Lenovo Gaming',
      platform: 'steam',
      url: 'https://gaming.lenovo.com/',
      directUrl: 'https://gaming.lenovo.com/',
      storeUrl: 'https://store.steampowered.com/app/1562430/',
      imageUrl: 'https://shared.akamai.steamstatic.com/store_item_assets/steam/apps/1562430/header.jpg',
      thumbnailUrl: 'https://shared.akamai.steamstatic.com/store_item_assets/steam/apps/1562430/capsule_231x87.jpg',
      originalPriceText: '$24.99',
      originalPriceUsd: 24.99,
      discountPercent: 100,
      startsAt: nowIso,
      endsAt: null,
      publishedAt: nowIso,
      steamAppId: 1562430,
      steam: {
        appId: 1562430,
        appType: 'game',
        name: 'DREDGE',
        shortDescription: 'A single-player fishing adventure with a sinister undercurrent.',
        headerImage: 'https://shared.akamai.steamstatic.com/store_item_assets/steam/apps/1562430/header.jpg',
        originalPriceText: '$24.99',
        originalPriceCents: 2499,
        currency: 'USD',
        discountPercent: 0,
        isFreeToPlay: false,
        profileFeaturesLimited: false,
        steamIsLearning: false,
        hasTradingCards: true,
        dropsTradingCards: true,
        achievementsCount: 60,
        reviewPercent: 95,
        reviewCount: 38000,
        reviewSummaryText: 'Overwhelmingly Positive',
        genres: ['Adventure', 'Indie', 'RPG'],
        promoEndsAt: null,
        freeWeekendEndsAt: null,
        plusOne: {
          status: 'yes',
          givesPlusOne: true,
          dropsCards: true,
          reasonCode: 'retail_steam_key',
        },
      },
      providers: ['ggdeals_rss'],
      attribution: null,
      isActive: true,
    },
  ];
}
