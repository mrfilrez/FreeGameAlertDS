import { describe, expect, it } from 'vitest';
import { createDefaultGuildSettings, EMBED_PRESETS } from '../../src/config/constants.js';
import { getSampleDeals, renderDealMessage } from '../../src/services/embedBuilder.js';

describe('embedBuilder', () => {
  const [fanaticalKey, epicFree, steamWeekend] = getSampleDeals();

  it('renders all 5 presets cleanly within Discord size limits', () => {
    for (const preset of EMBED_PRESETS) {
      const settings = createDefaultGuildSettings('g1');
      settings.embedStyle = preset;
      for (const deal of [fanaticalKey, epicFree, steamWeekend]) {
        const msg = renderDealMessage(deal, settings);
        expect(msg.embeds).toHaveLength(1);
        const j = msg.embeds[0].toJSON();
        const total =
          (j.title?.length ?? 0) +
          (j.description?.length ?? 0) +
          (j.footer?.text?.length ?? 0) +
          (j.author?.name?.length ?? 0) +
          (j.fields ?? []).reduce((s, f) => s + f.name.length + f.value.length, 0);
        expect(total).toBeLessThanOrEqual(6000);
        expect(j.title?.length ?? 0).toBeLessThanOrEqual(256);
      }
    }
  });

  it('supports colorMode source, type, and custom', () => {
    const s1 = createDefaultGuildSettings('g1');
    s1.colorMode = 'source';
    expect(renderDealMessage(fanaticalKey, s1).embeds[0].toJSON().color).toBe(0xff9800);

    const s2 = createDefaultGuildSettings('g1');
    s2.colorMode = 'type';
    expect(renderDealMessage(fanaticalKey, s2).embeds[0].toJSON().color).toBe(0xf1c40f);

    const s3 = createDefaultGuildSettings('g1');
    s3.colorMode = 'custom';
    s3.customColor = '#123456';
    expect(renderDealMessage(fanaticalKey, s3).embeds[0].toJSON().color).toBe(0x123456);
  });

  it('supports imageMode overrides', () => {
    const sBanner = { ...createDefaultGuildSettings('g1'), imageMode: 'banner' as const };
    const jB = renderDealMessage(fanaticalKey, sBanner).embeds[0].toJSON();
    expect(jB.image?.url).toBeTruthy();
    expect(jB.thumbnail).toBeUndefined();

    const sThumb = { ...createDefaultGuildSettings('g1'), imageMode: 'thumbnail' as const };
    const jT = renderDealMessage(fanaticalKey, sThumb).embeds[0].toJSON();
    expect(jT.thumbnail?.url).toBeTruthy();
    expect(jT.image).toBeUndefined();

    const sBoth = { ...createDefaultGuildSettings('g1'), imageMode: 'both' as const };
    const jBoth = renderDealMessage(fanaticalKey, sBoth).embeds[0].toJSON();
    expect(jBoth.image?.url).toBeTruthy();
    expect(jBoth.thumbnail?.url).toBeTruthy();

    const sNone = { ...createDefaultGuildSettings('g1'), imageMode: 'none' as const };
    const jNone = renderDealMessage(fanaticalKey, sNone).embeds[0].toJSON();
    expect(jNone.image).toBeUndefined();
    expect(jNone.thumbnail).toBeUndefined();
  });

  it('respects field toggles and hides buttons when disabled', () => {
    const s = createDefaultGuildSettings('g1');
    s.fields.showButtons = false;
    s.fields.showFooter = false;
    s.fields.showDescription = false;
    const msg = renderDealMessage(fanaticalKey, s);
    expect(msg.components).toHaveLength(0);
    expect(msg.embeds[0].toJSON().footer).toBeUndefined();
    expect(msg.embeds[0].toJSON().description).toBeUndefined();
  });

  it('deduplicates role mentions and skips non-http button URLs', () => {
    const s = createDefaultGuildSettings('g1');
    s.mentions = {
      defaultRoleId: '111',
      freeToKeepRoleId: '111',
      freeWeekendRoleId: '222',
      plusOneRoleId: '333',
    };
    const msg = renderDealMessage({ ...fanaticalKey, directUrl: 'steam://run/480490' }, s);
    expect(msg.content).toBe('<@&111> <@&333>');
    // Falls back to valid https url for button
    const btnJson = msg.components[0].components[0].toJSON() as { url?: string };
    expect(btnJson.url?.startsWith('https://')).toBe(true);
  });

  it('localizes embeds into English when locale is en', () => {
    const s = createDefaultGuildSettings('g1', { locale: 'en' });
    const msg = renderDealMessage(fanaticalKey, s);
    const json = msg.embeds[0].toJSON();
    expect(json.author?.name).toContain('Free Steam Key');
    expect(JSON.stringify(json.fields)).toContain('+1 Game Collector');
  });

  it('shows deterministic +0 status for unenriched Steam free_weekend and loot deals', () => {
    const s = createDefaultGuildSettings('g1');
    const unenrichedWeekend = { ...steamWeekend, steam: null };
    const weekendFields = JSON.stringify(renderDealMessage(unenrichedWeekend, s).embeds[0].toJSON().fields);
    expect(weekendFields).toContain('❌ Нет (+0)');
    expect(weekendFields).not.toContain('❔ Не проверено');

    const unenrichedLoot = { ...fanaticalKey, dealType: 'loot' as const, steam: null };
    const lootFields = JSON.stringify(renderDealMessage(unenrichedLoot, s).embeds[0].toJSON().fields);
    expect(lootFields).toContain('❌ Нет (+0)');
    expect(lootFields).not.toContain('❔ Не проверено');
  });

  it('omits +1 field and Steam/SteamDB buttons on non-Steam detailed and gamer embeds', () => {
    for (const style of ['detailed', 'gamer'] as const) {
      const s = { ...createDefaultGuildSettings('g1'), embedStyle: style };
      const msg = renderDealMessage({ ...epicFree, steamAppId: 3132930 }, s);
      const fieldsJson = JSON.stringify(msg.embeds[0].toJSON().fields ?? []);
      expect(fieldsJson).not.toContain('+1 к значку коллекционера');
      expect(msg.components[0].components).toHaveLength(1);
    }
  });

  it('shows Reddit label for redd.it links and GG.deals label plus Lenovo hub button for Lenovo deals', () => {
    const s = createDefaultGuildSettings('g1');

    const redditMsg = renderDealMessage(
      { ...fanaticalKey, source: 'other', url: 'https://redd.it/1yrwsi4', directUrl: 'https://redd.it/1yrwsi4' },
      s,
    );
    const redditBtns = redditMsg.components[0].components.map((c) => c.toJSON() as { label?: string; url?: string });
    expect(redditBtns[0].label).toBe('💬 Тред на Reddit');

    const lenovoMsg = renderDealMessage(
      {
        ...fanaticalKey,
        source: 'lenovo',
        sourceName: 'Lenovo Gaming',
        url: 'https://gg.deals/freebie/prey-lenovo/',
        directUrl: 'https://gg.deals/freebie/prey-lenovo/',
      },
      s,
    );
    const lenovoBtns = lenovoMsg.components[0].components.map((c) => c.toJSON() as { label?: string; url?: string });
    expect(lenovoBtns[0].label).toBe('📰 Инструкция на GG.deals');
    expect(lenovoBtns[1].label).toBe('🔗 Сайт Lenovo Gaming');
    expect(lenovoBtns[1].url).toBe('https://gaming.lenovo.com/');
  });
});
