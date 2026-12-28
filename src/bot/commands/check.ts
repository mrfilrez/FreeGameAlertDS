import {
  MessageFlags,
  PermissionFlagsBits,
  SlashCommandBuilder,
} from 'discord.js';
import { getTranslator } from '../../i18n/index.js';
import type { BotCommand } from '../context.js';

export const checkCommand: BotCommand = {
  data: new SlashCommandBuilder()
    .setName('check')
    .setDescription('Немедленно проверить все источники и отправить новые раздачи')
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild),

  async execute(interaction, ctx) {
    const settings = ctx.settingsRepo.getOrDefault(interaction.guildId ?? 'dm');
    const t = getTranslator(settings.locale);

    await interaction.reply({
      content: t.ui.checkRunning,
      flags: MessageFlags.Ephemeral,
    });

    const report = await ctx.scheduler.runNow();
    if (!report) {
      await interaction.editReply({
        content: '⏳ Проверка уже выполняется в фоне. Подождите несколько секунд и повторите `/status`.',
      });
      return;
    }

    await interaction.editReply({
      content: t.ui.checkDone(
        report.aggregation.rawCount,
        report.aggregation.deals.length,
        report.notification.sent,
        report.notification.failed,
      ),
    });
  },
};
