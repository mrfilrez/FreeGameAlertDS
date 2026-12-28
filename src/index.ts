import { Events, MessageFlags } from 'discord.js';
import { createDiscordClient } from './bot/client.js';
import { COMMAND_MAP } from './bot/commands/index.js';
import type { BotContext } from './bot/context.js';
import { handleComponentOrModalInteraction } from './bot/interactions/settingsRouter.js';
import { loadEnv } from './config/env.js';
import { openDatabase } from './database/db.js';
import { DealsRepo } from './database/dealsRepo.js';
import { GuildSettingsRepo } from './database/guildSettingsRepo.js';
import { StatsRepo } from './database/statsRepo.js';
import { createProviders } from './providers/index.js';
import { DealAggregator } from './services/dealAggregator.js';
import { Notifier } from './services/notifier.js';
import { PollingScheduler } from './services/scheduler.js';
import { SteamEnricher } from './services/steamEnricher.js';
import { getLogger, setLoggerLevel } from './utils/logger.js';

async function main(): Promise<void> {
  const env = loadEnv();
  setLoggerLevel(env.logLevel);
  const log = getLogger();

  const db = openDatabase(env.databasePath);
  const settingsRepo = new GuildSettingsRepo(db, {
    locale: env.defaultLocale,
    steamRegion: env.defaultSteamRegion,
  });
  const dealsRepo = new DealsRepo(db);
  const statsRepo = new StatsRepo(db);

  const providers = createProviders(env.enabledProviders);
  const enricher = new SteamEnricher({
    dealsRepo,
    locale: env.defaultLocale,
    region: env.defaultSteamRegion,
  });
  const aggregator = new DealAggregator(providers, {
    enricher,
    dealsRepo,
    statsRepo,
  });

  const client = createDiscordClient();
  const notifier = new Notifier(client, settingsRepo, dealsRepo, {
    maxPostsPerCycle: env.maxPostsPerCycle,
  });
  const scheduler = new PollingScheduler(aggregator, notifier, {
    intervalMinutes: env.pollIntervalMinutes,
    locale: env.defaultLocale,
    steamRegion: env.defaultSteamRegion,
    itadApiKey: env.itadApiKey,
  });

  const ctx: BotContext = {
    settingsRepo,
    dealsRepo,
    statsRepo,
    scheduler,
    startedAt: Date.now(),
  };

  client.once(Events.ClientReady, (readyClient) => {
    log.info(
      {
        botTag: readyClient.user.tag,
        guilds: readyClient.guilds.cache.size,
        providers: providers.map((p) => p.name),
      },
      'FreeGameAlertDS is online',
    );
    scheduler.start();
  });

  client.on(Events.InteractionCreate, async (interaction) => {
    try {
      if (interaction.isChatInputCommand()) {
        const command = COMMAND_MAP.get(interaction.commandName);
        if (!command) return;
        await command.execute(interaction, ctx);
        return;
      }
      await handleComponentOrModalInteraction(interaction, ctx);
    } catch (err) {
      log.error(
        {
          interactionId: interaction.id,
          err: err instanceof Error ? err.message : String(err),
        },
        'Interaction handler failed',
      );
      if (interaction.isRepliable()) {
        const payload = {
          content: '❌ Произошла внутренняя ошибка при обработке команды.',
          flags: MessageFlags.Ephemeral as const,
        };
        try {
          if (interaction.replied || interaction.deferred) {
            await interaction.followUp(payload);
          } else {
            await interaction.reply(payload);
          }
        } catch {
          // Ignore expired interaction reply errors
        }
      }
    }
  });

  const shutdown = (signal: string) => {
    log.info({ signal }, 'Shutting down gracefully...');
    scheduler.stop();
    void client.destroy();
    try {
      db.close();
    } catch {
      // ignore close errors
    }
    process.exit(0);
  };

  process.on('SIGINT', () => shutdown('SIGINT'));
  process.on('SIGTERM', () => shutdown('SIGTERM'));

  await client.login(env.discordToken);
}

main().catch((err) => {
  console.error('Fatal startup error:', err);
  process.exit(1);
});
