import type { BotCommand } from '../context.js';
import { checkCommand } from './check.js';
import { dealsCommand } from './deals.js';
import { filtersCommand } from './filters.js';
import { previewCommand } from './preview.js';
import { settingsCommand } from './settings.js';
import { setupCommand } from './setup.js';
import { statusCommand } from './status.js';
import { styleCommand } from './style.js';

export const ALL_COMMANDS: BotCommand[] = [
  setupCommand,
  settingsCommand,
  styleCommand,
  filtersCommand,
  previewCommand,
  dealsCommand,
  checkCommand,
  statusCommand,
];

export const COMMAND_MAP = new Map<string, BotCommand>(
  ALL_COMMANDS.map((cmd) => [cmd.data.name, cmd]),
);
