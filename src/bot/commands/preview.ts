import { MessageFlags, SlashCommandBuilder } from 'discord.js';
import { getTranslator } from '../../i18n/index.js';
import { getSampleDeals, renderDealMessage } from '../../services/embedBuilder.js';
import type { EmbedStylePreset } from '../../types/settings.js';
import type { BotCommand } from '../context.js';

export const previewCommand: BotCommand = {
  data: new SlashCommandBuilder()
    .setName('preview')
    .setDescription('Показать пример уведомлений в текущем или выбранном стиле')
    .addStringOption((opt) =>
      opt
        .setName('style')
        .setDescription('Временно переопределить стиль для предпросмотра')
        .addChoices(
          { name: '📋 detailed', value: 'detailed' },
          { name: '⚡ compact', value: 'compact' },
          { name: '🖼️ card', value: 'card' },
          { name: '🌿 minimal', value: 'minimal' },
          { name: '🎯 gamer', value: 'gamer' },
        ),
    ),

  async execute(interaction, ctx) {
    const guildId = interaction.guildId ?? 'dm';
    const current = ctx.settingsRepo.getOrDefault(guildId);
    const override = interaction.options.getString('style') as EmbedStylePreset | null;
    const settings = override ? { ...current, embedStyle: override } : current;
    const t = getTranslator(settings.locale);

    const samples = getSampleDeals();
    const rendered = samples.map((deal) => renderDealMessage(deal, settings));

    await interaction.reply({
      content: `${t.ui.samplePreviewHeader} (\`${settings.embedStyle}\`)`,
      embeds: rendered.flatMap((r) => r.embeds),
      components: rendered[0]?.components ?? [],
      flags: MessageFlags.Ephemeral,
    });
  },
};
