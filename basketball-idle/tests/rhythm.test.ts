import { describe, expect, it } from 'vitest';
import { createInitialState } from '../src/core/state';
import { generateChart, gradeFor, judge, RhythmSession, WINDOWS } from '../src/systems/rhythm';
import { betterGrade, minigameReward } from '../src/systems/minigame';

describe('judge', () => {
  it('uses symmetric windows', () => {
    expect(judge(0)).toBe('perfect');
    expect(judge(-0.04)).toBe('perfect');
    expect(judge(0.08)).toBe('great');
    expect(judge(-0.13)).toBe('good');
    expect(judge(WINDOWS.good + 0.01)).toBeNull();
  });
});

describe('session', () => {
  it('hits the closest note in the lane and counts combo', () => {
    const s = new RhythmSession([{ t: 1, lane: 0 }, { t: 1.1, lane: 1 }, { t: 1.2, lane: 0 }]);
    expect(s.hit(1.17, 0)!.note.t).toBe(1.2);
    expect(s.hit(1.1, 1)!.judgment).toBe('perfect');
    expect(s.hit(5, 0)).toBeNull(); // 빈 탭
    expect(s.combo).toBe(2);
    expect(s.update(2)).toHaveLength(1); // t=1 노트 놓침
    expect(s.combo).toBe(0);
    expect(s.maxCombo).toBe(2);
    expect(s.finished).toBe(true);
  });
  it('does not double-hit a note', () => {
    const s = new RhythmSession([{ t: 1, lane: 0 }]);
    expect(s.hit(1, 0)).not.toBeNull();
    expect(s.hit(1.01, 0)).toBeNull();
  });
  it('grades by accuracy', () => {
    const s = new RhythmSession([{ t: 1, lane: 0 }, { t: 2, lane: 0 }]);
    s.hit(1, 0);
    s.hit(2, 0);
    expect(s.accuracy).toBe(1);
    expect(s.grade).toBe('S');
    expect(gradeFor(0.3)).toBe('D');
  });
});

describe('chart', () => {
  it('is deterministic for a seed and stays in lanes', () => {
    const o = { bpm: 120, bars: 8, density: 0.8, lanes: 3, seed: 7 };
    const a = generateChart(o);
    expect(generateChart(o)).toEqual(a);
    expect(a.every((n) => n.lane >= 0 && n.lane < 3)).toBe(true);
    expect(a[0].t).toBeCloseTo(2); // 4박 카운트인 @120bpm
  });
  it('harder charts have more notes', () => {
    const easy = generateChart({ bpm: 100, bars: 12, density: 0, lanes: 1, seed: 1 });
    const hard = generateChart({ bpm: 100, bars: 12, density: 1, lanes: 1, seed: 1 });
    expect(hard.length).toBeGreaterThan(easy.length);
  });
});

describe('reward', () => {
  it('scales with grade and difficulty', () => {
    const s = createInitialState();
    expect(minigameReward(s, 'S', 1, 'hard').levels).toBe(6);
    expect(minigameReward(s, 'D', 0.2, 'easy').levels).toBe(0);
    expect(minigameReward(s, 'S', 1, 'easy').gold).toBeGreaterThan(0);
    expect(betterGrade('A', 'B')).toBe('A');
    expect(betterGrade(null, 'C')).toBe('C');
  });
});
