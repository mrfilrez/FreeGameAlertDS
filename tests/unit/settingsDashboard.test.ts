import { describe, expect, it } from 'vitest';
import {
  renderSettingsDashboard,
  type DashboardTab,
} from '../../src/bot/interactions/settingsDashboard.js';
import { createDefaultGuildSettings } from '../../src/config/constants.js';

describe('settingsDashboard', () => {
  const tabs: DashboardTab[] = [
    'overview',
    'channels',
    'roles',
    'style',
    'fields',
    'filters',
    'extras',
  ];

  it('renders every DashboardTab within Discord 5-ActionRow limit and valid embed bounds', () => {
    const settings = createDefaultGuildSettings('g1');
    for (const tab of tabs) {
      const view = renderSettingsDashboard(settings, tab);
      expect(view.embeds).toHaveLength(1);
      expect(view.components.length).toBeGreaterThanOrEqual(1);
      expect(view.components.length).toBeLessThanOrEqual(5);
      const embedJson = view.embeds[0].toJSON();
      expect(embedJson.title?.length ?? 0).toBeLessThanOrEqual(256);
    }
  });

  it('exposes all 4 role select menus on roles tab and clearable weekend channel on channels tab', () => {
    const settings = createDefaultGuildSettings('g1');
    const rolesView = renderSettingsDashboard(settings, 'roles');
    const roleIds = rolesView.components
      .flatMap((row) => row.toJSON().components)
      .map((c) => ('custom_id' in c ? c.custom_id : undefined))
      .filter((id): id is string => typeof id === 'string' && id.startsWith('cfg:role:'));

    expect(roleIds).toEqual([
      'cfg:role:default',
      'cfg:role:free_to_keep',
      'cfg:role:free_weekend',
      'cfg:role:plus_one',
    ]);

    const channelsView = renderSettingsDashboard(settings, 'channels');
    const channelComponents = channelsView.components.flatMap((row) => row.toJSON().components);
    const weekendSelect = channelComponents.find(
      (c) => 'custom_id' in c && c.custom_id === 'cfg:channel:weekend',
    ) as { min_values?: number; max_values?: number } | undefined;
    expect(weekendSelect?.min_values).toBe(0);
    expect(weekendSelect?.max_values).toBe(1);
    const hasRolesButton = channelComponents.some(
      (c) => 'custom_id' in c && c.custom_id === 'cfg:tab:roles',
    );
    expect(hasRolesButton).toBe(true);
  });
});
