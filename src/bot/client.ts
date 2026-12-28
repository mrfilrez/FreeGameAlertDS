import { Client, GatewayIntentBits } from 'discord.js';

export function createDiscordClient(): Client {
  // No privileged intents required — slash commands, components, and posting work with Guilds only.
  return new Client({
    intents: [GatewayIntentBits.Guilds],
  });
}
