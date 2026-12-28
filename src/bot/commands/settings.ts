import {
  MessageFlags,
  PermissionFlagsBits,
  SlashCommandBuilder,
} from 'discord.js';
import type { BotCommand } from '../context.js';
import { renderSettingsDashboard } from '../interactions/settingsDashboard.js';

export const settingsCommand: BotCommand = {
  data: new SlashCommandBuilder()
    .setName('settings')
    .setDescription('Открыть интерактивную панель настроек бота')
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild),

  async execute(interaction, ctx) {
    if (!interaction.guildId) return;
    const settings = ctx.settingsRepo.getOrDefault(interaction.guildId);
    await interaction.reply({
      ...renderSettingsDashboard(settings, 'overview'),
      flags: MessageFlags.Ephemeral,
    });
  },
};
