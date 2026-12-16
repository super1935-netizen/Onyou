import { describe, expect, it } from 'vitest';
import { createInitialState } from '../src/core/state';
import { migrate } from '../src/core/save';
import { retire } from '../src/systems/prestige';
import {
  ATTENDANCE_REWARDS,
  MISSIONS,
  canCheckIn,
  checkIn,
  claimBonus,
  claimMission,
  hasDailyNotice,
  trackMission,
} from '../src/systems/daily';

const day = (d: number, h = 12) => new Date(2026, 0, d, h).getTime();

describe('attendance', () => {
  it('checks in once per day and cycles 7 days', () => {
    const s = createInitialState();
    const e0 = s.energy;
    expect(checkIn(s, day(1))!.day).toBe(1);
    expect(checkIn(s, day(1, 20))).toBeNull();
    expect(canCheckIn(s, day(2, 0))).toBe(true);
    expect(checkIn(s, day(2))!.day).toBe(2);
    expect(s.energy).toBe(e0 + ATTENDANCE_REWARDS[1].energy!);
    // 하루 빠져도 이어짐
    for (let d = 5; d < 10; d++) checkIn(s, day(d));
    expect(s.attendance.count).toBe(7);
    expect(checkIn(s, day(10))!.day).toBe(1);
  });
});

describe('daily missions', () => {
  it('tracks, claims once, gives bonus when all done, resets next day', () => {
    const s = createInitialState();
    const now = day(3);
    trackMission(s, 'taps', 199, now);
    expect(claimMission(s, 'taps', now)).toBeNull();
    trackMission(s, 'taps', 1, now);
    const g = s.gold;
    expect(claimMission(s, 'taps', now)).not.toBeNull();
    expect(s.gold).toBeGreaterThan(g);
    expect(claimMission(s, 'taps', now)).toBeNull();
    expect(claimBonus(s, now)).toBeNull();
    for (const m of MISSIONS) {
      trackMission(s, m.id, m.goal, now);
      claimMission(s, m.id, now);
    }
    expect(claimBonus(s, now)).not.toBeNull();
    expect(claimBonus(s, now)).toBeNull();
    trackMission(s, 'wins', 1, day(4));
    expect(s.daily.progress).toEqual({ wins: 1 });
    expect(s.daily.claimed).toEqual([]);
  });

  it('notice dot reflects claimable rewards', () => {
    const s = createInitialState();
    expect(hasDailyNotice(s, day(5))).toBe(true); // 출석 가능
    checkIn(s, day(5));
    expect(hasDailyNotice(s, day(5))).toBe(false);
    trackMission(s, 'matches', 3, day(5));
    expect(hasDailyNotice(s, day(5))).toBe(true);
  });

  it('survives retirement and migrates old saves', () => {
    const s = createInitialState();
    checkIn(s, day(6));
    s.league = 6;
    s.careerGold = 1e8;
    expect(retire(s)!.attendance.count).toBe(1);
    const old = createInitialState() as unknown as Record<string, unknown>;
    delete old.daily;
    delete old.attendance;
    const m = migrate(old as never);
    expect(m.attendance.count).toBe(0);
    expect(m.daily.claimed).toEqual([]);
  });
});
