import { createHash } from 'node:crypto';
import { PermissionFlagsBits, type Client, type GuildTextBasedChannel } from 'discord.js';
import type { DealsRepo } from '../database/dealsRepo.js';
import type { GuildSettingsRepo } from '../database/guildSettingsRepo.js';
import type { GameDeal } from '../types/deal.js';
import { getLogger } from '../utils/logger.js';
import { truncateText } from '../utils/text.js';
import { matchesGuildFilters } from './dealFilter.js';
import { renderDealMessage } from './embedBuilder.js';

export interface NotificationResult {
  sent: number;
  failed: number;
  skippedDuplicates: number;
  skippedFiltered: number;
}

export class Notifier {
  private readonly log = getLogger();

  constructor(
    private readonly client: Client,
    private readonly settingsRepo: GuildSettingsRepo,
    private readonly dealsRepo: DealsRepo,
    private readonly options: { maxPostsPerCycle?: number; spacingMs?: number } = {},
  ) {}

  async dispatch(deals: GameDeal[]): Promise<NotificationResult> {
    const result: NotificationResult = {
      sent: 0,
      failed: 0,
      skippedDuplicates: 0,
      skippedFiltered: 0,
    };

    if (deals.length === 0) return result;

    const guilds = this.settingsRepo.getAllEnabled();
    const maxPerCycle = this.options.maxPostsPerCycle ?? 10;
    const spacingMs = this.options.spacingMs ?? 1200;

    for (const settings of guilds) {
      let sentForGuild = 0;

      for (const deal of deals) {
        if (sentForGuild >= maxPerCycle) break;

        if (!matchesGuildFilters(deal, settings.filters)) {
          result.skippedFiltered++;
          continue;
        }

        const notificationKey = this.dealsRepo.notificationKey(deal);
        const targetChannelId =
          deal.dealType === 'free_weekend' && settings.freeWeekendChannelId
            ? settings.freeWeekendChannelId
            : settings.channelId;

        if (!targetChannelId) continue;

        const claim = this.dealsRepo.claimNotification(settings.guildId, deal, notificationKey);
        if (!claim) {
          result.skippedDuplicates++;
          continue;
        }

        try {
          const channel = await this.client.channels.fetch(targetChannelId);
          if (!channel || !channel.isTextBased() || channel.isDMBased()) {
            this.log.warn(
              { guildId: settings.guildId, channelId: targetChannelId },
              'Target channel is missing or not a guild text channel',
            );
            result.failed++;
            continue;
          }

          const textChannel = channel as GuildTextBasedChannel;
          const me = textChannel.guild.members.me;
          if (me) {
            const perms = textChannel.permissionsFor(me);
            if (
              !perms?.has(PermissionFlagsBits.SendMessages) ||
              !perms?.has(PermissionFlagsBits.EmbedLinks)
            ) {
              this.log.warn(
                { guildId: settings.guildId, channelId: targetChannelId },
                'Missing SendMessages or EmbedLinks permission',
              );
              result.failed++;
              continue;
            }
          }

          const payload = renderDealMessage(deal, settings);
          // Discord additionally deduplicates equal nonces for a few minutes.
          // This covers an ambiguous network retry or overlapping instances
          // even when they don't share a SQLite file.
          const nonce = createHash('sha256')
            .update(JSON.stringify([targetChannelId, notificationKey]))
            .digest('hex').slice(0, 25);
          const message = await textChannel.send({ ...payload, nonce, enforceNonce: true });

          this.dealsRepo.markSent(
            settings.guildId,
            notificationKey,
            deal.id,
            targetChannelId,
            message.id ?? null,
          );

          sentForGuild++;
          result.sent++;

          if (settings.autoCreateThread && 'startThread' in message) {
            try {
              await message.startThread({
                name: truncateText(`💬 ${deal.title}`, 95),
              });
            } catch (err) {
              this.log.debug({ err: String(err) }, 'Could not create discussion thread');
            }
          }

          if (settings.autoReactEmojis.length > 0 && 'react' in message) {
            for (const emoji of settings.autoReactEmojis.slice(0, 5)) {
              try {
                await message.react(emoji.trim());
              } catch {
                // Ignore invalid or restricted emoji reactions
              }
            }
          }

          if (spacingMs > 0) {
            await new Promise((r) => setTimeout(r, spacingMs));
          }
        } catch (err) {
          result.failed++;
          this.log.error(
            {
              guildId: settings.guildId,
              channelId: targetChannelId,
              dealId: deal.id,
              err: err instanceof Error ? err.message : String(err),
            },
            'Failed to deliver deal notification',
          );
        } finally {
          this.dealsRepo.releaseNotification(settings.guildId, notificationKey, claim);
        }
      }
    }

    return result;
  }
}
