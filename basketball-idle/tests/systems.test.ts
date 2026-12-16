import { describe, expect, it } from 'vitest';
import { createInitialState, SAVE_VERSION } from '../src/core/state';
import { formatNumber } from '../src/core/format';
import { migrate } from '../src/core/save';
import { LEAGUES } from '../src/data/leagues';
import { advanceTime, applyOffline, maxEnergy, OFFLINE_CAP_MS, upgradeCost } from '../src/systems/economy';
import { playMatch, winProbability } from '../src/systems/match';
import { legacyGain, retire } from '../src/systems/prestige';
import { upgradeStat, upgradeStatMax } from '../src/systems/training';

describe('format', () => {
  it('formats big numbers', () => {
    expect(formatNumber(999)).toBe('999');
    expect(formatNumber(1500)).toBe('1.50K');
    expect(formatNumber(2_340_000)).toBe('2.34M');
    expect(formatNumber(1e15)).toBe('1.00aa');
  });
});

describe('training', () => {
  it('spends gold and raises level', () => {
    const s = createInitialState();
    s.gold = 10;
    expect(upgradeStat(s, 'shooting')).toBe(true);
    expect(s.stats.shooting).toBe(2);
    expect(s.gold).toBe(0);
    expect(upgradeStat(s, 'shooting')).toBe(false);
  });
  it('max upgrade buys until broke', () => {
    const s = createInitialState();
    s.gold = 1000;
    const n = upgradeStatMax(s, 'dribble');
    expect(n).toBeGreaterThan(5);
    expect(s.gold).toBeLessThan(upgradeCost('dribble', s.stats.dribble));
  });
});

describe('economy', () => {
  it('earns gold over time and regenerates energy', () => {
    const s = createInitialState();
    s.energy = 0;
    advanceTime(s, 120_000);
    expect(s.gold).toBeGreaterThan(0);
    expect(s.energy).toBe(2);
  });
  it('caps offline time', () => {
    const s = createInitialState(0);
    const r = applyOffline(s, OFFLINE_CAP_MS * 3);
    expect(r.elapsedMs).toBe(OFFLINE_CAP_MS);
    expect(s.energy).toBe(maxEnergy(s));
  });
});

describe('match', () => {
  it('win probability is symmetric', () => {
    expect(winProbability(10, 10)).toBeCloseTo(0.5);
    expect(winProbability(20, 10)).toBeCloseTo(16 / 17);
    expect(winProbability(10, 20)).toBeCloseTo(1 / 17);
  });
  it('promotes after enough wins', () => {
    const s = createInitialState();
    s.energy = 100;
    for (let i = 0; i < LEAGUES[0].winsToPromote; i++) {
      const r = playMatch(s, () => 0)!; // rng 0 → 항상 승리
      expect(r.win).toBe(true);
      expect(r.myScore).toBeGreaterThan(r.oppScore);
    }
    expect(s.league).toBe(1);
    expect(s.winsInLeague).toBe(0);
  });
  it('needs energy', () => {
    const s = createInitialState();
    s.energy = 0;
    expect(playMatch(s)).toBeNull();
  });
});

describe('prestige', () => {
  it('keeps legacy and resets progress', () => {
    const s = createInitialState();
    s.league = 2;
    s.careerGold = 1_000_000;
    s.stats.shooting = 50;
    expect(legacyGain(s)).toBe(10);
    const n = retire(s)!;
    expect(n.legacy).toBe(10);
    expect(n.stats.shooting).toBe(1);
    expect(n.league).toBe(0);
  });
});

describe('save migration', () => {
  it('fills missing fields', () => {
    const m = migrate({ gold: 5, stats: { shooting: 3 } as never });
    expect(m.gold).toBe(5);
    expect(m.stats.shooting).toBe(3);
    expect(m.stats.defense).toBe(1);
    expect(m.settings.sound).toBe(true);
    expect(m.settings.rhythmOffsetMs).toBe(0);
    expect(m.minigames.shoot.plays).toBe(0);
    expect(m.version).toBe(SAVE_VERSION);
  });
});
