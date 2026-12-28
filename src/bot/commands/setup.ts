import {
  ChannelType,
  MessageFlags,
  PermissionFlagsBits,
  SlashCommandBuilder,
} from 'discord.js';
import { getTranslator } from '../../i18n/index.js';
import type { EmbedStylePreset, Locale, SteamRegion } from '../../types/settings.js';
import type { BotCommand } from '../context.js';
import { renderSettingsDashboard } from '../interactions/settingsDashboard.js';

export const setupCommand: BotCommand = {
  data: new SlashCommandBuilder()
    .setName('setup')
    .setDescription('Быстрая настройка канала и стиля уведомлений о раздачах')
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild)
    .addChannelOption((opt) =>
      opt
        .setName('channel')
        .setDescription('Основной канал для уведомлений о раздачах')
        .addChannelTypes(ChannelType.GuildText, ChannelType.GuildAnnouncement)
        .setRequired(true),
    )
    .addStringOption((opt) =>
      opt
        .setName('style')
        .setDescription('Вариант отображения эмбеда')
        .addChoices(
          { name: '📋 Подробный (detailed)', value: 'detailed' },
          { name: '⚡ Компактный (compact)', value: 'compact' },
          { name: '🖼️ Карточка (card)', value: 'card' },
          { name: '🌿 Минималистичный (minimal)', value: 'minimal' },
          { name: '🎯 Геймер (gamer)', value: 'gamer' },
        ),
    )
    .addChannelOption((opt) =>
      opt
        .setName('weekend_channel')
        .setDescription('Отдельный канал для бесплатных выходных (необязательно)')
        .addChannelTypes(ChannelType.GuildText, ChannelType.GuildAnnouncement),
    )
    .addRoleOption((opt) =>
      opt
        .setName('ping_role')
        .setDescription('Роль для упоминания при новых раздачах (необязательно)'),
    )
    .addStringOption((opt) =>
      opt
        .setName('locale')
        .setDescription('Язык уведомлений')
        .addChoices(
          { name: '🇷🇺 Русский', value: 'ru' },
          { name: '🇬🇧 English', value: 'en' },
        ),
    )
    .addStringOption((opt) =>
      opt
        .setName('region')
        .setDescription('Регион цен Steam/Epic')
        .addChoices(
          { name: 'UA (₴)', value: 'ua' },
          { name: 'US ($)', value: 'us' },
          { name: 'EU (€)', value: 'eu' },
          { name: 'RU (₽)', value: 'ru' },
          { name: 'KZ (₸)', value: 'kz' },
          { name: 'GB (£)', value: 'gb' },
        ),
    ),

  async execute(interaction, ctx) {
    if (!interaction.guildId) return;
    const channel = interaction.options.getChannel('channel', true);
    const weekendChannel = interaction.options.getChannel('weekend_channel');
    const style = interaction.options.getString('style') as EmbedStylePreset | null;
    const role = interaction.options.getRole('ping_role');
    const locale = interaction.options.getString('locale') as Locale | null;
    const region = interaction.options.getString('region') as SteamRegion | null;

    const current = ctx.settingsRepo.getOrDefault(interaction.guildId);
    const updated = ctx.settingsRepo.patch(interaction.guildId, {
      enabled: true,
      channelId: channel.id,
      freeWeekendChannelId: weekendChannel ? weekendChannel.id : current.freeWeekendChannelId,
      embedStyle: style ?? current.embedStyle,
      locale: locale ?? current.locale,
      steamRegion: region ?? current.steamRegion,
      mentions: role ? { defaultRoleId: role.id } : current.mentions,
    });

    const t = getTranslator(updated.locale);
    await interaction.reply({
      ...renderSettingsDashboard(updated, 'overview', t.ui.setupSuccess(channel.id)),
      flags: MessageFlags.Ephemeral,
    });
  },
};
