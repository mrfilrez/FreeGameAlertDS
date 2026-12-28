import { EMBED_PRESETS, createDefaultGuildSettings } from '../config/constants.js';
import { loadAppConfig } from '../config/env.js';
import { openDatabase } from '../database/db.js';
import { DealsRepo } from '../database/dealsRepo.js';
import { StatsRepo } from '../database/statsRepo.js';
import { createProviders } from '../providers/index.js';
import { DealAggregator } from '../services/dealAggregator.js';
import { renderDealMessage } from '../services/embedBuilder.js';
import { evaluateSteamPlusOne, SteamEnricher } from '../services/steamEnricher.js';
import { setLoggerLevel } from '../utils/logger.js';

async function main(): Promise<void> {
  const cfg = loadAppConfig();
  setLoggerLevel('warn');

  const db = openDatabase(':memory:');
  const dealsRepo = new DealsRepo(db);
  const statsRepo = new StatsRepo(db);
  const providers = createProviders(cfg.enabledProviders);
  const enricher = new SteamEnricher({
    dealsRepo,
    locale: cfg.defaultLocale,
    region: cfg.defaultSteamRegion,
    maxEnrichPerCycle: 10,
    delayMs: 120,
  });

  const aggregator = new DealAggregator(providers, {
    enricher,
    dealsRepo,
    statsRepo,
  });

  console.log('=== FreeGameAlertDS Live Dry-Run Smoke Test ===');
  const result = await aggregator.run({
    locale: cfg.defaultLocale,
    steamRegion: cfg.defaultSteamRegion,
    itadApiKey: cfg.itadApiKey,
  });

  console.log('\n--- Provider Health ---');
  for (const p of result.providerSummary) {
    console.log(
      `  [${p.ok ? 'OK' : 'FAIL'}] ${p.name}: ${p.count} items${p.error ? ` (${p.error})` : ''}`,
    );
  }

  console.log(`\nTotal raw: ${result.rawCount} | Active merged: ${result.deals.length}`);

  const sampleList = result.deals.slice(0, 12);
  console.log('\n--- Sample Merged Deals ---');
  for (const d of sampleList) {
    const plusOne =
      d.steam?.plusOne.status ??
      evaluateSteamPlusOne({
        platform: d.platform,
        source: d.source,
        dealType: d.dealType,
        verified: false,
      }).status;
    console.log(
      `  • [${d.source} → ${d.platform}] (${d.dealType}) ${d.title} | price=${d.originalPriceText ?? 'N/A'} | +1=${plusOne} | ends=${d.endsAt ?? 'N/A'} | providers=${d.providers.join(',')}`,
    );
  }

  const keyDrops = result.deals.filter(
    (d) =>
      d.dealType === 'steam_key' ||
      d.source === 'fanatical' ||
      d.source === 'lenovo' ||
      d.source === 'alienware',
  );
  console.log(`\n--- Third-Party / Steam Key Drops (${keyDrops.length}) ---`);
  for (const d of keyDrops.slice(0, 10)) {
    const plusOne =
      d.steam?.plusOne.status ??
      evaluateSteamPlusOne({
        platform: d.platform,
        source: d.source,
        dealType: d.dealType,
        verified: false,
      }).status;
    console.log(
      `  • [${d.source} → ${d.platform}] (${d.dealType}) ${d.title} | price=${d.originalPriceText ?? 'N/A'} | +1=${plusOne} | providers=${d.providers.join(',')}`,
    );
  }

  // Validate embed rendering for all 5 presets and enforce Discord size limits.
  const target = result.deals[0];
  if (target) {
    console.log(`\n--- Embed Validation for: "${target.title}" ---`);
    for (const preset of EMBED_PRESETS) {
      const settings = createDefaultGuildSettings('smoke-guild', {
        locale: cfg.defaultLocale,
        steamRegion: cfg.defaultSteamRegion,
      });
      settings.embedStyle = preset;
      const rendered = renderDealMessage(target, settings);
      const embedJson = rendered.embeds[0].toJSON();
      const totalChars =
        (embedJson.title?.length ?? 0) +
        (embedJson.description?.length ?? 0) +
        (embedJson.footer?.text?.length ?? 0) +
        (embedJson.author?.name?.length ?? 0) +
        (embedJson.fields ?? []).reduce(
          (sum, f) => sum + f.name.length + f.value.length,
          0,
        );

      if (totalChars > 6000) {
        throw new Error(`Embed preset "${preset}" exceeded 6000 char Discord limit: ${totalChars}`);
      }
      console.log(
        `  [OK] preset=${preset} chars=${totalChars} fields=${embedJson.fields?.length ?? 0} buttons=${rendered.components[0]?.components.length ?? 0}`,
      );
    }
  } else {
    console.warn('Warning: 0 active deals returned; check network connectivity.');
  }

  db.close();
  console.log('\nSmoke test completed successfully.');
}

main().catch((err) => {
  console.error('Smoke test failed:', err);
  process.exit(1);
});
