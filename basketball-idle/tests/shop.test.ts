import { describe, expect, it } from 'vitest';
import { createInitialState } from '../src/core/state';
import { migrate } from '../src/core/save';
import { incomePerSecond, tapValue } from '../src/systems/economy';
import { retire } from '../src/systems/prestige';
import { ENERGY_PACK_AMOUNT, grantProduct, isOwned, productGold, purchaseIncomeMultiplier } from '../src/systems/shop';
import { AD_DAILY_LIMIT, adRemaining, recordAdView } from '../src/systems/adRewards';

describe('shop', () => {
  it('grants consumables', () => {
    const s = createInitialState();
    const g = productGold(s, 'gold_small');
    grantProduct(s, 'gold_small');
    expect(s.gold).toBeGreaterThanOrEqual(g);
    const e = s.energy;
    grantProduct(s, 'energy_pack');
    expect(s.energy).toBe(e + ENERGY_PACK_AMOUNT);
  });

  it('income boost doubles income and tap', () => {
    const s = createInitialState();
    s.stats.shooting = 30;
    const inc = incomePerSecond(s);
    const tap = tapValue(s);
    grantProduct(s, 'income_boost');
    expect(isOwned(s, 'income_boost')).toBe(true);
    expect(incomePerSecond(s)).toBeCloseTo(inc * 2);
    expect(tapValue(s)).toBeCloseTo(tap * 2, 5);
    expect(purchaseIncomeMultiplier(s)).toBe(2);
  });

  it('restore only gives permanent effect, not gold again', () => {
    const s = createInitialState();
    const gold = s.gold;
    grantProduct(s, 'starter_pack', true);
    expect(s.purchases.starterPack).toBe(true);
    expect(s.gold).toBe(gold);
  });

  it('purchases survive retirement', () => {
    const s = createInitialState();
    grantProduct(s, 'remove_ads');
    s.league = 6;
    s.careerGold = 1e8;
    const next = retire(s)!;
    expect(next.purchases.removeAds).toBe(true);
  });
});

describe('ad rewards', () => {
  it('caps daily views and resets next day', () => {
    const s = createInitialState();
    const day1 = new Date(2026, 0, 1, 12).getTime();
    for (let i = 0; i < AD_DAILY_LIMIT.energy_refill; i++) recordAdView(s, 'energy_refill', day1);
    expect(adRemaining(s, 'energy_refill', day1)).toBe(0);
    expect(adRemaining(s, 'gold_bonus', day1)).toBe(AD_DAILY_LIMIT.gold_bonus);
    const day2 = new Date(2026, 0, 2, 0, 1).getTime();
    expect(adRemaining(s, 'energy_refill', day2)).toBe(AD_DAILY_LIMIT.energy_refill);
  });
});

describe('save migration', () => {
  it('adds purchase fields to old v2 saves', () => {
    const old = createInitialState() as unknown as Record<string, unknown>;
    delete old.purchases;
    delete old.adDaily;
    old.version = 2;
    const s = migrate(old as never);
    expect(s.purchases).toEqual({ removeAds: false, incomeBoost: false, starterPack: false, tokens: [] });
    expect(s.adDaily.counts).toEqual({});
  });
});
