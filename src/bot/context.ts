import type { ChatInputCommandInteraction, SlashCommandBuilder, SlashCommandOptionsOnlyBuilder, SlashCommandSubcommandsOnlyBuilder } from 'discord.js';
import type { DealsRepo } from '../database/dealsRepo.js';
import type { GuildSettingsRepo } from '../database/guildSettingsRepo.js';
import type { StatsRepo } from '../database/statsRepo.js';
import type { PollingScheduler } from '../services/scheduler.js';

export interface BotContext {
  settingsRepo: GuildSettingsRepo;
  dealsRepo: DealsRepo;
  statsRepo: StatsRepo;
  scheduler: PollingScheduler;
  startedAt: number;
}

export interface BotCommand {
  data:
    | SlashCommandBuilder
    | SlashCommandOptionsOnlyBuilder
    | SlashCommandSubcommandsOnlyBuilder;
  execute(interaction: ChatInputCommandInteraction, ctx: BotContext): Promise<void>;
}
