import { describe, expect, it } from 'vitest';
import { evaluateSteamPlusOne } from '../../src/services/steamEnricher.js';

describe('evaluateSteamPlusOne', () => {
  it('returns na for non-Steam platforms', () => {
    const res = evaluateSteamPlusOne({
      platform: 'epic',
      source: 'epic',
      dealType: 'free_to_keep',
    });
    expect(res).toEqual({
      status: 'na',
      givesPlusOne: false,
      dropsCards: false,
      reasonCode: 'not_steam',
    });
  });

  it('returns yes (+1) and dropsCards=true for valid retail Steam key with cards', () => {
    const res = evaluateSteamPlusOne({
      platform: 'steam',
      source: 'fanatical',
      dealType: 'steam_key',
      appType: 'game',
      hasPaidPrice: true,
      hasTradingCards: true,
      profileFeaturesLimited: false,
      steamIsLearning: false,
      verified: true,
    });
    expect(res).toEqual({
      status: 'yes',
      givesPlusOne: true,
      dropsCards: true,
      reasonCode: 'retail_steam_key',
    });
  });

  it('returns yes (+1) and dropsCards=false for valid retail Steam key without cards', () => {
    const res = evaluateSteamPlusOne({
      platform: 'steam',
      source: 'lenovo',
      dealType: 'steam_key',
      appType: 'game',
      hasPaidPrice: true,
      hasTradingCards: false,
      verified: true,
    });
    expect(res.status).toBe('yes');
    expect(res.givesPlusOne).toBe(true);
    expect(res.dropsCards).toBe(false);
    expect(res.reasonCode).toBe('retail_steam_key');
  });

  it('returns no for direct Steam Store no-cost promo', () => {
    const res = evaluateSteamPlusOne({
      platform: 'steam',
      source: 'steam',
      dealType: 'free_to_keep',
      appType: 'game',
      hasTradingCards: true,
      isNoCostStorePromo: true,
      verified: true,
    });
    expect(res).toEqual({
      status: 'no',
      givesPlusOne: false,
      dropsCards: false,
      reasonCode: 'steam_store_no_cost',
    });
  });

  it('returns no for Free Weekend', () => {
    const res = evaluateSteamPlusOne({
      platform: 'steam',
      source: 'steam',
      dealType: 'free_weekend',
      appType: 'game',
      hasTradingCards: true,
      verified: true,
    });
    expect(res.status).toBe('no');
    expect(res.reasonCode).toBe('free_weekend');
    expect(res.dropsCards).toBe(false);
  });

  it('returns no for Profile Features Limited even on retail Steam key', () => {
    const res = evaluateSteamPlusOne({
      platform: 'steam',
      source: 'fanatical',
      dealType: 'steam_key',
      appType: 'game',
      profileFeaturesLimited: true,
      verified: true,
    });
    expect(res.status).toBe('no');
    expect(res.reasonCode).toBe('profile_features_limited');
  });

  it('returns no for Steam is learning about this game', () => {
    const res = evaluateSteamPlusOne({
      platform: 'steam',
      source: 'alienware',
      dealType: 'steam_key',
      appType: 'game',
      steamIsLearning: true,
      verified: true,
    });
    expect(res.status).toBe('no');
    expect(res.reasonCode).toBe('steam_learning');
  });

  it('returns no for DLC, loot, beta, or non-game appType', () => {
    for (const dealType of ['dlc', 'loot', 'beta'] as const) {
      const res = evaluateSteamPlusOne({
        platform: 'steam',
        source: 'steam',
        dealType,
        appType: 'game',
        verified: true,
      });
      expect(res.status).toBe('no');
      expect(res.reasonCode).toBe('not_base_game');
    }

    const dlcApp = evaluateSteamPlusOne({
      platform: 'steam',
      source: 'fanatical',
      dealType: 'steam_key',
      appType: 'dlc',
      verified: true,
    });
    expect(dlcApp.status).toBe('no');
    expect(dlcApp.reasonCode).toBe('not_base_game');
  });

  it('returns no for permanent Free-to-Play games', () => {
    const res = evaluateSteamPlusOne({
      platform: 'steam',
      source: 'steam',
      dealType: 'free_to_keep',
      appType: 'game',
      isFreeToPlay: true,
      hasPaidPrice: false,
      verified: true,
    });
    expect(res.status).toBe('no');
    expect(res.reasonCode).toBe('f2p_game');
  });

  it('returns unknown when Steam page verification failed', () => {
    const res = evaluateSteamPlusOne({
      platform: 'steam',
      source: 'fanatical',
      dealType: 'steam_key',
      verified: false,
    });
    expect(res).toEqual({
      status: 'unknown',
      givesPlusOne: null,
      dropsCards: null,
      reasonCode: 'unverified',
    });
  });
});
