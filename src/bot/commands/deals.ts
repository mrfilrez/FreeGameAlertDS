import {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  EmbedBuilder,
  MessageFlags,
  SlashCommandBuilder,
} from 'discord.js';
import { PLATFORM_META, SOURCE_META } from '../../config/constants.js';
import type { DealsRepo } from '../../database/dealsRepo.js';
import { getTranslator } from '../../i18n/index.js';
import { matchesGuildFilters } from '../../services/dealFilter.js';
import type { GuildSettings } from '../../types/settings.js';
import { truncateText } from '../../utils/text.js';
import { formatDiscordTimestamp, isExpired } from '../../utils/time.js';
import type { BotCommand } from '../context.js';

const PAGE_SIZE = 6;

export function buildDealsPage(
  dealsRepo: DealsRepo,
  settings: GuildSettings,
  requestedPage: number,
  platformFilter = 'all',
  typeFilter = 'all',
): { embeds: EmbedBuilder[]; components: ActionRowBuilder<ButtonBuilder>[] } {
  const t = getTranslator(settings.locale);
  const nowMs = Date.now();

  const all = dealsRepo
    .getActiveDeals()
    .filter((d) => !isExpired(d.endsAt, nowMs))
    .filter((d) => (platformFilter === 'all' ? true : d.platform === platformFilter))
    .filter((d) => (typeFilter === 'all' ? true : d.dealType === typeFilter))
    .filter((d) =>
      platformFilter === 'all' && typeFilter === 'all'
        ? matchesGuildFilters(d, settings.filters)
        : true,
    );

  if (all.length === 0) {
    return {
      embeds: [
        new EmbedBuilder()
          .setColor(0x95a5a6)
          .setDescription(t.ui.noDealsFound),
      ],
      components: [],
    };
  }

  const totalPages = Math.max(1, Math.ceil(all.length / PAGE_SIZE));
  const page = Math.min(Math.max(1, requestedPage), totalPages);
  const slice = all.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);

  const lines = slice.map((d) => {
    const src = SOURCE_META[d.source];
    const plat = PLATFORM_META[d.platform];
    const price = d.originalPriceText ? `~~${d.originalPriceText}~~ → **${t.free}**` : `**${t.free}**`;
    const plusOne =
      d.platform === 'steam'
        ? d.steam?.plusOne.status === 'yes'
          ? '• 🏅 +1 ✅'
          : d.steam?.plusOne.status === 'no'
            ? '• 🏅 +0'
            : ''
        : '';
    const endRel = d.endsAt ? formatDiscordTimestamp(d.endsAt, 'R') : null;
    const endPart = endRel ? `• ⏰ ${endRel}` : '';
    const url = d.directUrl ?? d.url;
    return `**[${truncateText(d.title, 70)}](${url})**\n${src.emoji} ${d.sourceName} → ${plat.emoji} ${plat.name} • ${t.dealTypeShort[d.dealType]} • ${price} ${plusOne} ${endPart}`.trim();
  });

  const embed = new EmbedBuilder()
    .setColor(0x2ecc71)
    .setTitle(t.ui.activeDealsTitle(page, totalPages, all.length))
    .setDescription(truncateText(lines.join('\n\n'), 4096));

  const components: ActionRowBuilder<ButtonBuilder>[] = [];
  if (totalPages > 1) {
    components.push(
      new ActionRowBuilder<ButtonBuilder>().addComponents(
        new ButtonBuilder()
          .setCustomId(`deals:page:${page - 1}:${platformFilter}:${typeFilter}`)
          .setLabel(t.ui.prev)
          .setStyle(ButtonStyle.Secondary)
          .setDisabled(page <= 1),
        new ButtonBuilder()
          .setCustomId(`deals:page:${page + 1}:${platformFilter}:${typeFilter}`)
          .setLabel(t.ui.next)
          .setStyle(ButtonStyle.Secondary)
          .setDisabled(page >= totalPages),
      ),
    );
  }

  return { embeds: [embed], components };
}

export const dealsCommand: BotCommand = {
  data: new SlashCommandBuilder()
    .setName('deals')
    .setDescription('Показать список всех актуальных бесплатных раздач')
    .addStringOption((opt) =>
      opt
        .setName('platform')
        .setDescription('Фильтр по платформе')
        .addChoices(
          { name: 'Все платформы', value: 'all' },
          { name: 'Steam', value: 'steam' },
          { name: 'Epic Games', value: 'epic' },
          { name: 'GOG', value: 'gog' },
          { name: 'Itch.io', value: 'itchio' },
        ),
    )
    .addStringOption((opt) =>
      opt
        .setName('type')
        .setDescription('Фильтр по типу раздачи')
        .addChoices(
          { name: 'Все типы', value: 'all' },
          { name: '100% скидка', value: 'free_to_keep' },
          { name: 'Ключ Steam', value: 'steam_key' },
          { name: 'Бесплатные выходные', value: 'free_weekend' },
          { name: 'DLC', value: 'dlc' },
        ),
    ),

  async execute(interaction, ctx) {
    const settings = ctx.settingsRepo.getOrDefault(interaction.guildId ?? 'dm');
    const platform = interaction.options.getString('platform') ?? 'all';
    const type = interaction.options.getString('type') ?? 'all';
    const view = buildDealsPage(ctx.dealsRepo, settings, 1, platform, type);
    await interaction.reply({
      ...view,
      flags: MessageFlags.Ephemeral,
    });
  },
};
