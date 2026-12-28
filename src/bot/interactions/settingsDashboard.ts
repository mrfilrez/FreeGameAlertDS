import {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  ChannelSelectMenuBuilder,
  ChannelType,
  EmbedBuilder,
  RoleSelectMenuBuilder,
  StringSelectMenuBuilder,
  StringSelectMenuOptionBuilder,
} from 'discord.js';
import {
  ALL_PLATFORMS,
  ALL_SOURCES,
  EMBED_PRESETS,
  PLATFORM_META,
  SOURCE_META,
  STEAM_REGION_CONFIG,
} from '../../config/constants.js';
import { getTranslator } from '../../i18n/index.js';
import type { GuildSettings } from '../../types/settings.js';
import { truncateText } from '../../utils/text.js';

export type DashboardTab =
  | 'overview'
  | 'channels'
  | 'roles'
  | 'style'
  | 'fields'
  | 'filters'
  | 'extras';

type AnyComponentRow = ActionRowBuilder<
  | ButtonBuilder
  | StringSelectMenuBuilder
  | ChannelSelectMenuBuilder
  | RoleSelectMenuBuilder
>;

function buildTabBar(active: DashboardTab, settings: GuildSettings): ActionRowBuilder<ButtonBuilder> {
  const t = getTranslator(settings.locale);
  const tabs: Array<{ id: DashboardTab; label: string }> = [
    { id: 'overview', label: t.ui.tabOverview },
    { id: 'channels', label: t.ui.tabChannels },
    { id: 'style', label: t.ui.tabStyle },
    { id: 'fields', label: t.ui.tabFields },
    { id: 'filters', label: t.ui.tabFilters },
    // Extras stays accessible via a second row button alongside preview
  ];

  const row = new ActionRowBuilder<ButtonBuilder>();
  for (const tab of tabs) {
    row.addComponents(
      new ButtonBuilder()
        .setCustomId(`cfg:tab:${tab.id}`)
        .setLabel(tab.label)
        .setStyle(active === tab.id ? ButtonStyle.Primary : ButtonStyle.Secondary),
    );
  }
  return row;
}

function buildActionFooter(active: DashboardTab, settings: GuildSettings): ActionRowBuilder<ButtonBuilder> {
  const t = getTranslator(settings.locale);
  return new ActionRowBuilder<ButtonBuilder>().addComponents(
    new ButtonBuilder()
      .setCustomId('cfg:tab:extras')
      .setLabel(`🛠️ ${t.ui.tabExtras}`)
      .setStyle(active === 'extras' ? ButtonStyle.Primary : ButtonStyle.Secondary),
    new ButtonBuilder()
      .setCustomId('cfg:toggle:enabled')
      .setLabel(settings.enabled ? t.ui.enabledOn : t.ui.enabledOff)
      .setStyle(settings.enabled ? ButtonStyle.Success : ButtonStyle.Danger),
    new ButtonBuilder()
      .setCustomId('cfg:preview')
      .setLabel(t.ui.previewBtn)
      .setStyle(ButtonStyle.Secondary),
  );
}

export function renderSettingsDashboard(
  settings: GuildSettings,
  tab: DashboardTab = 'overview',
  notice?: string,
): { embeds: EmbedBuilder[]; components: AnyComponentRow[] } {
  const t = getTranslator(settings.locale);
  const tabTitle =
    tab === 'extras'
      ? t.ui.tabExtras
      : tab === 'channels'
        ? t.ui.tabChannels
        : tab === 'roles'
          ? (settings.locale === 'ru' ? 'Роли пингов' : 'Ping Roles')
          : tab === 'style'
            ? t.ui.tabStyle
            : tab === 'fields'
              ? t.ui.tabFields
              : tab === 'filters'
                ? t.ui.tabFilters
                : t.ui.tabOverview;

  const embed = new EmbedBuilder()
    .setColor(0x5865f2)
    .setTitle(`${t.ui.dashboardTitle} — ${tabTitle}`);

  const rows: AnyComponentRow[] = [buildTabBar(tab, settings)];

  if (notice) {
    embed.setDescription(notice);
  }

  if (tab === 'overview') {
    const ch = settings.channelId ? `<#${settings.channelId}>` : t.ui.notSet;
    const wk = settings.freeWeekendChannelId
      ? `<#${settings.freeWeekendChannelId}>`
      : t.ui.notSet;
    const presetInfo = t.presets[settings.embedStyle];
    const enabledFieldCount = Object.values(settings.fields).filter(Boolean).length;

    embed.addFields(
      { name: t.ui.toggleLabels.enabled, value: settings.enabled ? t.ui.enabledOn : t.ui.enabledOff, inline: true },
      { name: t.ui.mainChannelLabel, value: ch, inline: true },
      { name: t.ui.weekendChannelLabel, value: wk, inline: true },
      { name: t.ui.presetLabel, value: presetInfo.name, inline: true },
      { name: t.ui.imageModeLabel, value: `\`${settings.imageMode}\``, inline: true },
      { name: t.ui.colorModeLabel, value: `\`${settings.colorMode}\` (${settings.customColor})`, inline: true },
      { name: t.ui.regionLabel, value: STEAM_REGION_CONFIG[settings.steamRegion].label, inline: true },
      { name: t.ui.localeLabel, value: settings.locale === 'ru' ? '🇷🇺 Русский' : '🇬🇧 English', inline: true },
      { name: t.ui.tabFields, value: `${enabledFieldCount}/12`, inline: true },
      {
        name: t.ui.sourcesLabel,
        value: truncateText(
          settings.filters.enabledSources.map((s) => `${SOURCE_META[s].emoji} ${SOURCE_META[s].name}`).join(', ') || '—',
          1024,
        ),
        inline: false,
      },
      {
        name: t.ui.toggleLabels.onlyPlusOne,
        value: settings.filters.onlySteamPlusOne ? '✅' : '❌',
        inline: true,
      },
      {
        name: 'Min USD',
        value: settings.filters.minOriginalPriceUsd > 0 ? `$${settings.filters.minOriginalPriceUsd.toFixed(2)}` : '—',
        inline: true,
      },
      {
        name: 'Stop-words',
        value: settings.filters.excludedKeywords.length
          ? truncateText(settings.filters.excludedKeywords.join(', '), 200)
          : '—',
        inline: true,
      },
    );
  } else if (tab === 'channels') {
    const m = settings.mentions;
    embed.addFields(
      { name: t.ui.mainChannelLabel, value: settings.channelId ? `<#${settings.channelId}>` : t.ui.notSet, inline: true },
      { name: t.ui.weekendChannelLabel, value: settings.freeWeekendChannelId ? `<#${settings.freeWeekendChannelId}>` : t.ui.notSet, inline: true },
      { name: '\u200B', value: '\u200B', inline: true },
      { name: t.ui.defaultRoleLabel, value: m.defaultRoleId ? `<@&${m.defaultRoleId}>` : t.ui.notSet, inline: true },
      { name: t.ui.freeToKeepRoleLabel, value: m.freeToKeepRoleId ? `<@&${m.freeToKeepRoleId}>` : t.ui.notSet, inline: true },
      { name: t.ui.freeWeekendRoleLabel, value: m.freeWeekendRoleId ? `<@&${m.freeWeekendRoleId}>` : t.ui.notSet, inline: true },
      { name: t.ui.plusOneRoleLabel, value: m.plusOneRoleId ? `<@&${m.plusOneRoleId}>` : t.ui.notSet, inline: true },
    );

    rows.push(
      new ActionRowBuilder<ChannelSelectMenuBuilder>().addComponents(
        new ChannelSelectMenuBuilder()
          .setCustomId('cfg:channel:main')
          .setPlaceholder(t.ui.mainChannelLabel)
          .addChannelTypes(ChannelType.GuildText, ChannelType.GuildAnnouncement),
      ),
      new ActionRowBuilder<ChannelSelectMenuBuilder>().addComponents(
        new ChannelSelectMenuBuilder()
          .setCustomId('cfg:channel:weekend')
          .setPlaceholder(t.ui.weekendChannelLabel)
          .addChannelTypes(ChannelType.GuildText, ChannelType.GuildAnnouncement)
          .setMinValues(0)
          .setMaxValues(1),
      ),
      new ActionRowBuilder<ButtonBuilder>().addComponents(
        new ButtonBuilder()
          .setCustomId('cfg:tab:roles')
          .setLabel(settings.locale === 'ru' ? '🔔 Роли пингов (4)' : '🔔 Ping Roles (4)')
          .setStyle(ButtonStyle.Primary),
      ),
    );
  } else if (tab === 'roles') {
    const m = settings.mentions;
    embed.addFields(
      { name: t.ui.defaultRoleLabel, value: m.defaultRoleId ? `<@&${m.defaultRoleId}>` : t.ui.notSet, inline: true },
      { name: t.ui.freeToKeepRoleLabel, value: m.freeToKeepRoleId ? `<@&${m.freeToKeepRoleId}>` : t.ui.notSet, inline: true },
      { name: t.ui.freeWeekendRoleLabel, value: m.freeWeekendRoleId ? `<@&${m.freeWeekendRoleId}>` : t.ui.notSet, inline: true },
      { name: t.ui.plusOneRoleLabel, value: m.plusOneRoleId ? `<@&${m.plusOneRoleId}>` : t.ui.notSet, inline: true },
    );

    rows.push(
      new ActionRowBuilder<RoleSelectMenuBuilder>().addComponents(
        new RoleSelectMenuBuilder()
          .setCustomId('cfg:role:default')
          .setPlaceholder(t.ui.defaultRoleLabel)
          .setMinValues(0)
          .setMaxValues(1),
      ),
      new ActionRowBuilder<RoleSelectMenuBuilder>().addComponents(
        new RoleSelectMenuBuilder()
          .setCustomId('cfg:role:free_to_keep')
          .setPlaceholder(t.ui.freeToKeepRoleLabel)
          .setMinValues(0)
          .setMaxValues(1),
      ),
      new ActionRowBuilder<RoleSelectMenuBuilder>().addComponents(
        new RoleSelectMenuBuilder()
          .setCustomId('cfg:role:free_weekend')
          .setPlaceholder(t.ui.freeWeekendRoleLabel)
          .setMinValues(0)
          .setMaxValues(1),
      ),
      new ActionRowBuilder<RoleSelectMenuBuilder>().addComponents(
        new RoleSelectMenuBuilder()
          .setCustomId('cfg:role:plus_one')
          .setPlaceholder(t.ui.plusOneRoleLabel)
          .setMinValues(0)
          .setMaxValues(1),
      ),
    );
  } else if (tab === 'style') {
    embed.addFields(
      { name: t.ui.presetLabel, value: `${t.presets[settings.embedStyle].name}\n*${t.presets[settings.embedStyle].desc}*`, inline: false },
      { name: t.ui.imageModeLabel, value: `\`${settings.imageMode}\``, inline: true },
      { name: t.ui.colorModeLabel, value: `\`${settings.colorMode}\` (${settings.customColor})`, inline: true },
      { name: 'Footer', value: settings.customFooter ?? 'FreeGameAlertDS', inline: true },
    );

    rows.push(
      new ActionRowBuilder<StringSelectMenuBuilder>().addComponents(
        new StringSelectMenuBuilder()
          .setCustomId('cfg:style:preset')
          .setPlaceholder(t.ui.presetLabel)
          .addOptions(
            EMBED_PRESETS.map((p) =>
              new StringSelectMenuOptionBuilder()
                .setLabel(t.presets[p].name.slice(0, 100))
                .setDescription(t.presets[p].desc.slice(0, 100))
                .setValue(p)
                .setDefault(settings.embedStyle === p),
            ),
          ),
      ),
      new ActionRowBuilder<StringSelectMenuBuilder>().addComponents(
        new StringSelectMenuBuilder()
          .setCustomId('cfg:style:image')
          .setPlaceholder(t.ui.imageModeLabel)
          .addOptions(
            (['preset', 'banner', 'thumbnail', 'both', 'none'] as const).map((m) =>
              new StringSelectMenuOptionBuilder()
                .setLabel(`Image: ${m}`)
                .setValue(m)
                .setDefault(settings.imageMode === m),
            ),
          ),
      ),
      new ActionRowBuilder<StringSelectMenuBuilder>().addComponents(
        new StringSelectMenuBuilder()
          .setCustomId('cfg:style:color')
          .setPlaceholder(t.ui.colorModeLabel)
          .addOptions(
            (['source', 'type', 'custom'] as const).map((c) =>
              new StringSelectMenuOptionBuilder()
                .setLabel(`Color: ${c}`)
                .setValue(c)
                .setDefault(settings.colorMode === c),
            ),
          ),
      ),
    );
  } else if (tab === 'fields') {
    const entries = Object.entries(settings.fields) as Array<[keyof GuildSettings['fields'], boolean]>;
    embed.setDescription(
      [
        notice ?? '',
        entries
          .map(([k, v]) => `${v ? '✅' : '❌'} **${t.ui.fieldNames[k] ?? k}**`)
          .join('\n'),
      ]
        .filter(Boolean)
        .join('\n\n'),
    );

    rows.push(
      new ActionRowBuilder<StringSelectMenuBuilder>().addComponents(
        new StringSelectMenuBuilder()
          .setCustomId('cfg:fields')
          .setPlaceholder(t.ui.tabFields)
          .setMinValues(0)
          .setMaxValues(entries.length)
          .addOptions(
            entries.map(([k, v]) =>
              new StringSelectMenuOptionBuilder()
                .setLabel((t.ui.fieldNames[k] ?? k).slice(0, 100))
                .setValue(k)
                .setDefault(v),
            ),
          ),
      ),
    );
  } else if (tab === 'filters') {
    const fl = settings.filters;
    embed.addFields(
      { name: t.ui.sourcesLabel, value: fl.enabledSources.map((s) => SOURCE_META[s].emoji).join(' ') || '—', inline: true },
      { name: t.ui.platformsLabel, value: fl.enabledPlatforms.map((p) => PLATFORM_META[p].emoji).join(' ') || '—', inline: true },
      { name: t.ui.toggleLabels.onlyPlusOne, value: fl.onlySteamPlusOne ? '✅' : '❌', inline: true },
      {
        name: t.ui.typesLabel,
        value: [
          `${fl.includeFreeToKeep ? '✅' : '❌'} free_to_keep`,
          `${fl.includeSteamKeys ? '✅' : '❌'} steam_key`,
          `${fl.includeFreeWeekends ? '✅' : '❌'} free_weekend`,
          `${fl.includeDlc ? '✅' : '❌'} dlc`,
          `${fl.includeLoot ? '✅' : '❌'} loot`,
          `${fl.includeBeta ? '✅' : '❌'} beta`,
        ].join(' • '),
        inline: false,
      },
      { name: 'Min USD', value: `$${fl.minOriginalPriceUsd.toFixed(2)}`, inline: true },
      { name: 'Stop-words', value: fl.excludedKeywords.join(', ') || '—', inline: true },
    );

    const typeItems = [
      { key: 'includeFreeToKeep', label: t.dealTypeShort.free_to_keep, active: fl.includeFreeToKeep },
      { key: 'includeSteamKeys', label: t.dealTypeShort.steam_key, active: fl.includeSteamKeys },
      { key: 'includeFreeWeekends', label: t.dealTypeShort.free_weekend, active: fl.includeFreeWeekends },
      { key: 'includeDlc', label: t.dealTypeShort.dlc, active: fl.includeDlc },
      { key: 'includeLoot', label: t.dealTypeShort.loot, active: fl.includeLoot },
      { key: 'includeBeta', label: t.dealTypeShort.beta, active: fl.includeBeta },
    ];

    rows.push(
      new ActionRowBuilder<StringSelectMenuBuilder>().addComponents(
        new StringSelectMenuBuilder()
          .setCustomId('cfg:sources')
          .setPlaceholder(t.ui.sourcesLabel)
          .setMinValues(1)
          .setMaxValues(ALL_SOURCES.length)
          .addOptions(
            ALL_SOURCES.map((s) =>
              new StringSelectMenuOptionBuilder()
                .setLabel(`${SOURCE_META[s].emoji} ${SOURCE_META[s].name}`.slice(0, 100))
                .setValue(s)
                .setDefault(fl.enabledSources.includes(s)),
            ),
          ),
      ),
      new ActionRowBuilder<StringSelectMenuBuilder>().addComponents(
        new StringSelectMenuBuilder()
          .setCustomId('cfg:platforms')
          .setPlaceholder(t.ui.platformsLabel)
          .setMinValues(1)
          .setMaxValues(ALL_PLATFORMS.length)
          .addOptions(
            ALL_PLATFORMS.map((p) =>
              new StringSelectMenuOptionBuilder()
                .setLabel(`${PLATFORM_META[p].emoji} ${PLATFORM_META[p].name}`.slice(0, 100))
                .setValue(p)
                .setDefault(fl.enabledPlatforms.includes(p)),
            ),
          ),
      ),
      new ActionRowBuilder<StringSelectMenuBuilder>().addComponents(
        new StringSelectMenuBuilder()
          .setCustomId('cfg:types')
          .setPlaceholder(t.ui.typesLabel)
          .setMinValues(0)
          .setMaxValues(typeItems.length)
          .addOptions(
            typeItems.map((it) =>
              new StringSelectMenuOptionBuilder()
                .setLabel(it.label.slice(0, 100))
                .setValue(it.key)
                .setDefault(it.active),
            ),
          ),
      ),
    );
  } else {
    // 'extras' tab: locale, region, threads, modals for custom color/footer/keywords/min price/desc length/reactions
    embed.addFields(
      { name: t.ui.localeLabel, value: settings.locale === 'ru' ? '🇷🇺 Русский' : '🇬🇧 English', inline: true },
      { name: t.ui.regionLabel, value: STEAM_REGION_CONFIG[settings.steamRegion].label, inline: true },
      { name: t.ui.toggleLabels.autoThread, value: settings.autoCreateThread ? '✅' : '❌', inline: true },
      { name: 'Custom HEX', value: `\`${settings.customColor}\``, inline: true },
      { name: 'Max Desc', value: `${settings.descriptionMaxLength}`, inline: true },
      { name: 'Auto-React', value: settings.autoReactEmojis.join(' ') || '—', inline: true },
    );

    rows.push(
      new ActionRowBuilder<StringSelectMenuBuilder>().addComponents(
        new StringSelectMenuBuilder()
          .setCustomId('cfg:region')
          .setPlaceholder(t.ui.regionLabel)
          .addOptions(
            (Object.keys(STEAM_REGION_CONFIG) as Array<keyof typeof STEAM_REGION_CONFIG>).map((r) =>
              new StringSelectMenuOptionBuilder()
                .setLabel(STEAM_REGION_CONFIG[r].label)
                .setValue(r)
                .setDefault(settings.steamRegion === r),
            ),
          ),
      ),
      new ActionRowBuilder<ButtonBuilder>().addComponents(
        new ButtonBuilder()
          .setCustomId('cfg:toggle:locale')
          .setLabel(settings.locale === 'ru' ? '🌐 RU → EN' : '🌐 EN → RU')
          .setStyle(ButtonStyle.Secondary),
        new ButtonBuilder()
          .setCustomId('cfg:toggle:onlyPlusOne')
          .setLabel(`🏅 ${settings.filters.onlySteamPlusOne ? '✅' : '❌'} +1`)
          .setStyle(settings.filters.onlySteamPlusOne ? ButtonStyle.Success : ButtonStyle.Secondary),
        new ButtonBuilder()
          .setCustomId('cfg:toggle:autoThread')
          .setLabel(`🧵 ${settings.autoCreateThread ? '✅' : '❌'} Thread`)
          .setStyle(settings.autoCreateThread ? ButtonStyle.Success : ButtonStyle.Secondary),
        new ButtonBuilder()
          .setCustomId('cfg:open_modal:style')
          .setLabel('🎨 HEX / Footer / Len')
          .setStyle(ButtonStyle.Primary),
        new ButtonBuilder()
          .setCustomId('cfg:open_modal:filters')
          .setLabel('🚫 Filters / Emoji')
          .setStyle(ButtonStyle.Primary),
      ),
    );
  }

  // Discord allows at most 5 ActionRows per message.
  if (rows.length < 5) {
    rows.push(buildActionFooter(tab, settings));
  }

  return { embeds: [embed], components: rows.slice(0, 5) };
}
