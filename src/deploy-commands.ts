import { REST, Routes } from 'discord.js';
import { ALL_COMMANDS } from './bot/commands/index.js';
import { loadEnv } from './config/env.js';
import { createLogger } from './utils/logger.js';

async function main(): Promise<void> {
  const env = loadEnv();
  const log = createLogger(env.logLevel);
  const rest = new REST({ version: '10' }).setToken(env.discordToken);

  const body = ALL_COMMANDS.map((cmd) => cmd.data.toJSON());

  if (env.discordGuildId) {
    log.info(
      { guildId: env.discordGuildId, count: body.length },
      'Registering guild slash commands',
    );
    await rest.put(
      Routes.applicationGuildCommands(env.discordClientId, env.discordGuildId),
      { body },
    );
    log.info('Guild slash commands registered successfully');
  } else {
    log.info({ count: body.length }, 'Registering global slash commands');
    await rest.put(Routes.applicationCommands(env.discordClientId), { body });
    log.info('Global slash commands registered successfully');
  }
}

main().catch((err) => {
  console.error('Failed to deploy commands:', err);
  process.exit(1);
});
