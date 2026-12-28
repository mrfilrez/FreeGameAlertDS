import {
  ActionRowBuilder,
  MessageFlags,
  ModalBuilder,
  PermissionFlagsBits,
  TextInputBuilder,
  TextInputStyle,
  type Interaction,
} from 'discord.js';
import { getTranslator } from '../../i18n/index.js';
import { getSampleDeals, renderDealMessage } from '../../services/embedBuilder.js';
import type { DealSource, TargetPlatform } from '../../types/deal.js';
import type {
  ColorMode,
  EmbedFieldToggles,
  EmbedStylePreset,
  ImageMode,
  SteamRegion,
} from '../../types/settings.js';
import { parseHexColor } from '../../utils/text.js';
import type { BotContext } from '../context.js';
import { buildDealsPage } from '../commands/deals.js';
import { renderSettingsDashboard, type DashboardTab } from './settingsDashboard.js';

function hasManageGuild(interaction: Interaction): boolean {
  if (!interaction.inGuild()) return false;
  return interaction.memberPermissions?.has(PermissionFlagsBits.ManageGuild) ?? false;
}

export async function handleComponentOrModalInteraction(
  interaction: Interaction,
  ctx: BotContext,
): Promise<boolean> {
  if (
    !interaction.isButton() &&
    !interaction.isStringSelectMenu() &&
    !interaction.isChannelSelectMenu() &&
    !interaction.isRoleSelectMenu() &&
    !interaction.isModalSubmit()
  ) {
    return false;
  }

  const customId = interaction.customId;

  // Pagination for /deals (public to anyone in guild)
  if (interaction.isButton() && customId.startsWith('deals:page:')) {
    const [, , pageStr, plat = 'all', dtype = 'all'] = customId.split(':');
    const page = Number.parseInt(pageStr, 10) || 1;
    const settings = ctx.settingsRepo.getOrDefault(interaction.guildId ?? 'dm');
    const view = buildDealsPage(ctx.dealsRepo, settings, page, plat, dtype);
    await interaction.update(view);
    return true;
  }

  if (!customId.startsWith('cfg:')) return false;

  const guildId = interaction.guildId;
  if (!guildId) return false;

  const current = ctx.settingsRepo.getOrDefault(guildId);
  const t = getTranslator(current.locale);

  if (!hasManageGuild(interaction)) {
    await interaction.reply({
      content: t.ui.noPermission,
      flags: MessageFlags.Ephemeral,
    });
    return true;
  }

  // IMPORTANT: Modals must be shown immediately without prior defer/reply!
  if (interaction.isButton() && customId === 'cfg:open_modal:style') {
    const modal = new ModalBuilder()
      .setCustomId('cfg:modal:style')
      .setTitle(t.ui.modalCustomColorTitle);

    modal.addComponents(
      new ActionRowBuilder<TextInputBuilder>().addComponents(
        new TextInputBuilder()
          .setCustomId('customColor')
          .setLabel('HEX Color (#RRGGBB)')
          .setStyle(TextInputStyle.Short)
          .setRequired(false)
          .setValue(current.customColor)
          .setMaxLength(7),
      ),
      new ActionRowBuilder<TextInputBuilder>().addComponents(
        new TextInputBuilder()
          .setCustomId('customFooter')
          .setLabel(t.ui.modalFooterTitle.slice(0, 45))
          .setStyle(TextInputStyle.Short)
          .setRequired(false)
          .setValue(current.customFooter ?? '')
          .setMaxLength(120),
      ),
      new ActionRowBuilder<TextInputBuilder>().addComponents(
        new TextInputBuilder()
          .setCustomId('descriptionMaxLength')
          .setLabel(t.ui.modalDescLenTitle.slice(0, 45))
          .setStyle(TextInputStyle.Short)
          .setRequired(false)
          .setValue(String(current.descriptionMaxLength))
          .setMaxLength(4),
      ),
    );
    await interaction.showModal(modal);
    return true;
  }

  if (interaction.isButton() && customId === 'cfg:open_modal:filters') {
    const modal = new ModalBuilder()
      .setCustomId('cfg:modal:filters')
      .setTitle(t.ui.tabFilters);

    modal.addComponents(
      new ActionRowBuilder<TextInputBuilder>().addComponents(
        new TextInputBuilder()
          .setCustomId('minOriginalPriceUsd')
          .setLabel(t.ui.modalMinPriceTitle.slice(0, 45))
          .setStyle(TextInputStyle.Short)
          .setRequired(false)
          .setValue(String(current.filters.minOriginalPriceUsd))
          .setMaxLength(8),
      ),
      new ActionRowBuilder<TextInputBuilder>().addComponents(
        new TextInputBuilder()
          .setCustomId('excludedKeywords')
          .setLabel(t.ui.modalKeywordsTitle.slice(0, 45))
          .setStyle(TextInputStyle.Paragraph)
          .setRequired(false)
          .setValue(current.filters.excludedKeywords.join(', '))
          .setMaxLength(400),
      ),
      new ActionRowBuilder<TextInputBuilder>().addComponents(
        new TextInputBuilder()
          .setCustomId('autoReactEmojis')
          .setLabel(t.ui.modalEmojisTitle.slice(0, 45))
          .setStyle(TextInputStyle.Short)
          .setRequired(false)
          .setValue(current.autoReactEmojis.join(', '))
          .setMaxLength(100),
      ),
    );
    await interaction.showModal(modal);
    return true;
  }

  // Modal submissions
  if (interaction.isModalSubmit() && customId === 'cfg:modal:style') {
    const rawColor = interaction.fields.getTextInputValue('customColor').trim();
    const rawFooter = interaction.fields.getTextInputValue('customFooter').trim();
    const rawLen = interaction.fields.getTextInputValue('descriptionMaxLength').trim();

    if (rawColor && parseHexColor(rawColor) === null) {
      await interaction.reply({ content: t.ui.invalidColor, flags: MessageFlags.Ephemeral });
      return true;
    }

    let descLen = current.descriptionMaxLength;
    if (rawLen) {
      const n = Number.parseInt(rawLen, 10);
      if (!Number.isFinite(n) || n < 50 || n > 1000) {
        await interaction.reply({ content: t.ui.invalidNumber, flags: MessageFlags.Ephemeral });
        return true;
      }
      descLen = n;
    }

    const updated = ctx.settingsRepo.patch(guildId, {
      customColor: rawColor ? (rawColor.startsWith('#') ? rawColor.toLowerCase() : `#${rawColor.toLowerCase()}`) : current.customColor,
      customFooter: rawFooter || null,
      descriptionMaxLength: descLen,
    });
    await interaction.reply({
      ...renderSettingsDashboard(updated, 'extras', t.ui.saved),
      flags: MessageFlags.Ephemeral,
    });
    return true;
  }

  if (interaction.isModalSubmit() && customId === 'cfg:modal:filters') {
    const rawPrice = interaction.fields.getTextInputValue('minOriginalPriceUsd').trim();
    const rawKeywords = interaction.fields.getTextInputValue('excludedKeywords');
    const rawEmojis = interaction.fields.getTextInputValue('autoReactEmojis');

    let minPrice = current.filters.minOriginalPriceUsd;
    if (rawPrice) {
      const n = Number.parseFloat(rawPrice.replace(',', '.'));
      if (!Number.isFinite(n) || n < 0 || n > 500) {
        await interaction.reply({ content: t.ui.invalidNumber, flags: MessageFlags.Ephemeral });
        return true;
      }
      minPrice = Math.round(n * 100) / 100;
    }

    const excludedKeywords = rawKeywords
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean)
      .slice(0, 30);

    const autoReactEmojis = rawEmojis
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean)
      .slice(0, 5);

    const updated = ctx.settingsRepo.patch(guildId, {
      filters: { minOriginalPriceUsd: minPrice, excludedKeywords },
      autoReactEmojis,
    });
    await interaction.reply({
      ...renderSettingsDashboard(updated, 'extras', t.ui.saved),
      flags: MessageFlags.Ephemeral,
    });
    return true;
  }

  // Preview button
  if (interaction.isButton() && customId === 'cfg:preview') {
    const samples = getSampleDeals().slice(0, 2).map((d) => renderDealMessage(d, current));
    await interaction.reply({
      content: t.ui.samplePreviewHeader,
      embeds: samples.flatMap((s) => s.embeds),
      flags: MessageFlags.Ephemeral,
    });
    return true;
  }

  // Tab navigation
  if (interaction.isButton() && customId.startsWith('cfg:tab:')) {
    const tab = customId.slice('cfg:tab:'.length) as DashboardTab;
    await interaction.update(renderSettingsDashboard(current, tab));
    return true;
  }

  // Quick toggles
  if (interaction.isButton() && customId.startsWith('cfg:toggle:')) {
    const what = customId.slice('cfg:toggle:'.length);
    let updated = current;
    let tab: DashboardTab = 'extras';
    if (what === 'enabled') {
      updated = ctx.settingsRepo.patch(guildId, { enabled: !current.enabled });
      tab = 'overview';
    } else if (what === 'locale') {
      updated = ctx.settingsRepo.patch(guildId, {
        locale: current.locale === 'ru' ? 'en' : 'ru',
      });
    } else if (what === 'onlyPlusOne') {
      updated = ctx.settingsRepo.patch(guildId, {
        filters: { onlySteamPlusOne: !current.filters.onlySteamPlusOne },
      });
    } else if (what === 'autoThread') {
      updated = ctx.settingsRepo.patch(guildId, {
        autoCreateThread: !current.autoCreateThread,
      });
    }
    const ut = getTranslator(updated.locale);
    await interaction.update(renderSettingsDashboard(updated, tab, ut.ui.saved));
    return true;
  }

  // Channel selects
  if (interaction.isChannelSelectMenu() && customId.startsWith('cfg:channel:')) {
    const selectedId = interaction.values[0] ?? null;
    const isMain = customId === 'cfg:channel:main';
    const updated = ctx.settingsRepo.patch(
      guildId,
      isMain ? { channelId: selectedId } : { freeWeekendChannelId: selectedId },
    );
    await interaction.update(renderSettingsDashboard(updated, 'channels', t.ui.saved));
    return true;
  }

  // Role selects
  if (interaction.isRoleSelectMenu() && customId.startsWith('cfg:role:')) {
    const roleId = interaction.values[0] ?? null;
    const key = customId.slice('cfg:role:'.length);
    let updated = current;
    if (key === 'default') {
      updated = ctx.settingsRepo.patch(guildId, { mentions: { defaultRoleId: roleId } });
    } else if (key === 'free_to_keep') {
      updated = ctx.settingsRepo.patch(guildId, { mentions: { freeToKeepRoleId: roleId } });
    } else if (key === 'free_weekend') {
      updated = ctx.settingsRepo.patch(guildId, { mentions: { freeWeekendRoleId: roleId } });
    } else if (key === 'plus_one') {
      updated = ctx.settingsRepo.patch(guildId, { mentions: { plusOneRoleId: roleId } });
    } else {
      return false;
    }
    await interaction.update(renderSettingsDashboard(updated, 'roles', t.ui.saved));
    return true;
  }

  // String selects
  if (interaction.isStringSelectMenu()) {
    if (customId === 'cfg:style:preset') {
      const updated = ctx.settingsRepo.patch(guildId, {
        embedStyle: interaction.values[0] as EmbedStylePreset,
      });
      await interaction.update(renderSettingsDashboard(updated, 'style', t.ui.saved));
      return true;
    }
    if (customId === 'cfg:style:image') {
      const updated = ctx.settingsRepo.patch(guildId, {
        imageMode: interaction.values[0] as ImageMode,
      });
      await interaction.update(renderSettingsDashboard(updated, 'style', t.ui.saved));
      return true;
    }
    if (customId === 'cfg:style:color') {
      const updated = ctx.settingsRepo.patch(guildId, {
        colorMode: interaction.values[0] as ColorMode,
      });
      await interaction.update(renderSettingsDashboard(updated, 'style', t.ui.saved));
      return true;
    }
    if (customId === 'cfg:fields') {
      const selected = new Set(interaction.values);
      const nextFields = { ...current.fields };
      for (const k of Object.keys(nextFields) as Array<keyof EmbedFieldToggles>) {
        nextFields[k] = selected.has(k);
      }
      const updated = ctx.settingsRepo.patch(guildId, { fields: nextFields });
      await interaction.update(renderSettingsDashboard(updated, 'fields', t.ui.saved));
      return true;
    }
    if (customId === 'cfg:sources') {
      const updated = ctx.settingsRepo.patch(guildId, {
        filters: { enabledSources: interaction.values as DealSource[] },
      });
      await interaction.update(renderSettingsDashboard(updated, 'filters', t.ui.saved));
      return true;
    }
    if (customId === 'cfg:platforms') {
      const updated = ctx.settingsRepo.patch(guildId, {
        filters: { enabledPlatforms: interaction.values as TargetPlatform[] },
      });
      await interaction.update(renderSettingsDashboard(updated, 'filters', t.ui.saved));
      return true;
    }
    if (customId === 'cfg:types') {
      const selected = new Set(interaction.values);
      const updated = ctx.settingsRepo.patch(guildId, {
        filters: {
          includeFreeToKeep: selected.has('includeFreeToKeep'),
          includeSteamKeys: selected.has('includeSteamKeys'),
          includeFreeWeekends: selected.has('includeFreeWeekends'),
          includeDlc: selected.has('includeDlc'),
          includeLoot: selected.has('includeLoot'),
          includeBeta: selected.has('includeBeta'),
        },
      });
      await interaction.update(renderSettingsDashboard(updated, 'filters', t.ui.saved));
      return true;
    }
    if (customId === 'cfg:region') {
      const updated = ctx.settingsRepo.patch(guildId, {
        steamRegion: interaction.values[0] as SteamRegion,
      });
      await interaction.update(renderSettingsDashboard(updated, 'extras', t.ui.saved));
      return true;
    }
  }

  return false;
}
