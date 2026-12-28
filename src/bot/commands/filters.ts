import {
  MessageFlags,
  PermissionFlagsBits,
  SlashCommandBuilder,
} from 'discord.js';
import { getTranslator } from '../../i18n/index.js';
import type { BotCommand } from '../context.js';
import { renderSettingsDashboard } from '../interactions/settingsDashboard.js';

export const filtersCommand: BotCommand = {
  data: new SlashCommandBuilder()
    .setName('filters')
    .setDescription('Настроить фильтры источников, типов раздач, +1 и стоп-слов')
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild)
    .addBooleanOption((opt) =>
      opt.setName('free_to_keep').setDescription('100% скидки (игры навсегда)'),
    )
    .addBooleanOption((opt) =>
      opt.setName('steam_keys').setDescription('Раздачи ключей Steam (Fanatical, Lenovo и др.)'),
    )
    .addBooleanOption((opt) =>
      opt.setName('free_weekends').setDescription('Бесплатные выходные'),
    )
    .addBooleanOption((opt) =>
      opt.setName('dlc').setDescription('Бесплатные DLC'),
    )
    .addBooleanOption((opt) =>
      opt.setName('loot').setDescription('Внутриигровой лут и наборы'),
    )
    .addBooleanOption((opt) =>
      opt.setName('beta').setDescription('Бета-тесты и ранний доступ'),
    )
    .addBooleanOption((opt) =>
      opt.setName('only_plus_one').setDescription('Показывать ТОЛЬКО игры, дающие +1 к значку Steam'),
    )
    .addNumberOption((opt) =>
      opt
        .setName('min_price_usd')
        .setDescription('Минимальная старая цена игры в USD')
        .setMinValue(0)
        .setMaxValue(500),
    )
    .addStringOption((opt) =>
      opt
        .setName('exclude_keywords')
        .setDescription('Стоп-слова через запятую (очистить: "-")'),
    ),

  async execute(interaction, ctx) {
    if (!interaction.guildId) return;
    const current = ctx.settingsRepo.getOrDefault(interaction.guildId);
    const t = getTranslator(current.locale);

    const kwRaw = interaction.options.getString('exclude_keywords');
    const excludedKeywords =
      kwRaw === null
        ? current.filters.excludedKeywords
        : kwRaw.trim() === '-'
          ? []
          : kwRaw
              .split(',')
              .map((s) => s.trim())
              .filter(Boolean)
              .slice(0, 30);

    const updated = ctx.settingsRepo.patch(interaction.guildId, {
      filters: {
        includeFreeToKeep:
          interaction.options.getBoolean('free_to_keep') ?? current.filters.includeFreeToKeep,
        includeSteamKeys:
          interaction.options.getBoolean('steam_keys') ?? current.filters.includeSteamKeys,
        includeFreeWeekends:
          interaction.options.getBoolean('free_weekends') ?? current.filters.includeFreeWeekends,
        includeDlc:
          interaction.options.getBoolean('dlc') ?? current.filters.includeDlc,
        includeLoot:
          interaction.options.getBoolean('loot') ?? current.filters.includeLoot,
        includeBeta:
          interaction.options.getBoolean('beta') ?? current.filters.includeBeta,
        onlySteamPlusOne:
          interaction.options.getBoolean('only_plus_one') ?? current.filters.onlySteamPlusOne,
        minOriginalPriceUsd:
          interaction.options.getNumber('min_price_usd') ?? current.filters.minOriginalPriceUsd,
        excludedKeywords,
      },
    });

    await interaction.reply({
      ...renderSettingsDashboard(updated, 'filters', t.ui.saved),
      flags: MessageFlags.Ephemeral,
    });
  },
};
