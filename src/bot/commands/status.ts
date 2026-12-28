import { EmbedBuilder, MessageFlags, SlashCommandBuilder } from 'discord.js';
import { getTranslator } from '../../i18n/index.js';
import { formatDiscordTimestamp } from '../../utils/time.js';
import type { BotCommand } from '../context.js';

function formatUptime(ms: number): string {
  const sec = Math.floor(ms / 1000);
  const d = Math.floor(sec / 86400);
  const h = Math.floor((sec % 86400) / 3600);
  const m = Math.floor((sec % 3600) / 60);
  const parts: string[] = [];
  if (d > 0) parts.push(`${d}d`);
  if (h > 0 || d > 0) parts.push(`${h}h`);
  parts.push(`${m}m`);
  return parts.join(' ');
}

export const statusCommand: BotCommand = {
  data: new SlashCommandBuilder()
    .setName('status')
    .setDescription('Показать статус бота, источников раздач и статистику БД'),

  async execute(interaction, ctx) {
    const settings = ctx.settingsRepo.getOrDefault(interaction.guildId ?? 'dm');
    const t = getTranslator(settings.locale);
    const totals = ctx.statsRepo.getTotals();
    const runs = ctx.statsRepo.getProviderRuns();
    const uptime = formatUptime(Date.now() - ctx.startedAt);
    const lastTs = ctx.scheduler.lastCycle
      ? formatDiscordTimestamp(ctx.scheduler.lastCycle.finishedAt, 'R') ?? ctx.scheduler.lastCycle.finishedAt
      : '—';

    const providerLines = runs.length
      ? runs.map((r) => {
          const icon = r.lastError ? '🔴' : '🟢';
          const errNote = r.lastError ? ` — \`${r.lastError.slice(0, 60)}\`` : '';
          return `${icon} **${r.providerName}**: ${r.dealsCount}${errNote}`;
        })
      : ['—'];

    const embed = new EmbedBuilder()
      .setColor(0x5865f2)
      .setTitle(t.ui.statusTitle)
      .addFields(
        { name: '⏱️ Uptime', value: uptime, inline: true },
        { name: '🔁 Interval', value: `${ctx.scheduler.intervalMinutes} min`, inline: true },
        { name: '🕒 Last Scan', value: lastTs, inline: true },
        { name: '🎮 Active Deals', value: String(totals.activeDeals), inline: true },
        { name: '📨 Alerts Sent', value: String(totals.sentNotifications), inline: true },
        { name: '🖥️ Servers', value: String(totals.configuredGuilds), inline: true },
        {
          name: '📡 Providers',
          value: providerLines.join('\n').slice(0, 1024),
          inline: false,
        },
        {
          name: '⚙️ This Server',
          value: settings.channelId
            ? `${settings.enabled ? t.ui.enabledOn : t.ui.enabledOff} • <#${settings.channelId}> • \`${settings.embedStyle}\``
            : t.ui.notSet,
          inline: false,
        },
      );

    await interaction.reply({
      embeds: [embed],
      flags: MessageFlags.Ephemeral,
    });
  },
};
