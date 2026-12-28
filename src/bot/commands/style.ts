import {
  MessageFlags,
  PermissionFlagsBits,
  SlashCommandBuilder,
} from 'discord.js';
import { getTranslator } from '../../i18n/index.js';
import type { ColorMode, EmbedStylePreset, ImageMode } from '../../types/settings.js';
import { parseHexColor } from '../../utils/text.js';
import type { BotCommand } from '../context.js';
import { renderSettingsDashboard } from '../interactions/settingsDashboard.js';

export const styleCommand: BotCommand = {
  data: new SlashCommandBuilder()
    .setName('style')
    .setDescription('Настроить внешний вид эмбедов уведомлений')
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild)
    .addStringOption((opt) =>
      opt
        .setName('preset')
        .setDescription('Пресет отображения')
        .addChoices(
          { name: '📋 detailed', value: 'detailed' },
          { name: '⚡ compact', value: 'compact' },
          { name: '🖼️ card', value: 'card' },
          { name: '🌿 minimal', value: 'minimal' },
          { name: '🎯 gamer', value: 'gamer' },
        ),
    )
    .addStringOption((opt) =>
      opt
        .setName('image_mode')
        .setDescription('Режим изображений')
        .addChoices(
          { name: 'По умолчанию пресета (preset)', value: 'preset' },
          { name: 'Большой баннер (banner)', value: 'banner' },
          { name: 'Миниатюра (thumbnail)', value: 'thumbnail' },
          { name: 'Баннер + миниатюра (both)', value: 'both' },
          { name: 'Без картинок (none)', value: 'none' },
        ),
    )
    .addStringOption((opt) =>
      opt
        .setName('color_mode')
        .setDescription('От чего зависит цвет полосы эмбеда')
        .addChoices(
          { name: 'По источнику (source)', value: 'source' },
          { name: 'По типу раздачи (type)', value: 'type' },
          { name: 'Свой HEX-цвет (custom)', value: 'custom' },
        ),
    )
    .addStringOption((opt) =>
      opt.setName('custom_color').setDescription('Свой HEX-цвет, например #ff9800'),
    )
    .addStringOption((opt) =>
      opt.setName('footer').setDescription('Свой текст подвала (footer)'),
    )
    .addIntegerOption((opt) =>
      opt
        .setName('description_length')
        .setDescription('Макс. длина мини-описания (50–1000)')
        .setMinValue(50)
        .setMaxValue(1000),
    ),

  async execute(interaction, ctx) {
    if (!interaction.guildId) return;
    const current = ctx.settingsRepo.getOrDefault(interaction.guildId);
    const t = getTranslator(current.locale);

    const customColorRaw = interaction.options.getString('custom_color');
    if (customColorRaw && parseHexColor(customColorRaw) === null) {
      await interaction.reply({ content: t.ui.invalidColor, flags: MessageFlags.Ephemeral });
      return;
    }

    const preset = interaction.options.getString('preset') as EmbedStylePreset | null;
    const imageMode = interaction.options.getString('image_mode') as ImageMode | null;
    const colorMode = interaction.options.getString('color_mode') as ColorMode | null;
    const footer = interaction.options.getString('footer');
    const descLen = interaction.options.getInteger('description_length');

    const updated = ctx.settingsRepo.patch(interaction.guildId, {
      embedStyle: preset ?? current.embedStyle,
      imageMode: imageMode ?? current.imageMode,
      colorMode: colorMode ?? current.colorMode,
      customColor: customColorRaw
        ? customColorRaw.startsWith('#')
          ? customColorRaw.toLowerCase()
          : `#${customColorRaw.toLowerCase()}`
        : current.customColor,
      customFooter: footer !== null ? footer.trim() || null : current.customFooter,
      descriptionMaxLength: descLen ?? current.descriptionMaxLength,
    });

    await interaction.reply({
      ...renderSettingsDashboard(updated, 'style', t.ui.saved),
      flags: MessageFlags.Ephemeral,
    });
  },
};
