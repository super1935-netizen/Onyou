import { mulberry32 } from '../render/util';

/**
 * 리듬 게임 핵심 규칙 (화면·소리와 무관한 순수 로직 → 단위 테스트 대상)
 */
export type Judgment = 'perfect' | 'great' | 'good' | 'miss';
export type Grade = 'S' | 'A' | 'B' | 'C' | 'D';

/** 판정 범위 (초, ±) */
export const WINDOWS = { perfect: 0.05, great: 0.095, good: 0.145 } as const;
const WEIGHT: Record<Judgment, number> = { perfect: 1, great: 0.7, good: 0.4, miss: 0 };
const POINTS: Record<Judgment, number> = { perfect: 300, great: 200, good: 100, miss: 0 };

export interface Note {
  /** 노트 시각 (곡 시작 기준 초) */
  t: number;
  /** 레인 (단일 레인 모드는 0) */
  lane: number;
  judged?: Judgment;
  /** 판정된 시각 */
  hitAt?: number;
}

export function judge(delta: number): Judgment | null {
  const d = Math.abs(delta);
  if (d <= WINDOWS.perfect) return 'perfect';
  if (d <= WINDOWS.great) return 'great';
  if (d <= WINDOWS.good) return 'good';
  return null;
}

export interface HitResult {
  note: Note;
  judgment: Judgment;
  /** 입력 - 노트 시각 (음수 = 빠름) */
  delta: number;
}

export class RhythmSession {
  combo = 0;
  maxCombo = 0;
  score = 0;
  counts: Record<Judgment, number> = { perfect: 0, great: 0, good: 0, miss: 0 };
  private cursor = 0;

  constructor(readonly notes: Note[]) {
    notes.sort((a, b) => a.t - b.t);
  }

  /** 탭 입력 처리. 판정 범위 안의 가장 가까운 미판정 노트를 친다. 빈 탭이면 null (패널티 없음) */
  hit(time: number, lane = 0): HitResult | null {
    let best: Note | null = null;
    for (let i = this.cursor; i < this.notes.length; i++) {
      const n = this.notes[i];
      if (n.t - time > WINDOWS.good) break;
      if (n.judged || n.lane !== lane) continue;
      if (Math.abs(n.t - time) <= WINDOWS.good && (!best || Math.abs(n.t - time) < Math.abs(best.t - time))) best = n;
    }
    if (!best) return null;
    const delta = time - best.t;
    const j = judge(delta)!;
    this.apply(best, j, time);
    return { note: best, judgment: j, delta };
  }

  /** 시간 경과 처리. 놓친 노트 목록 반환 */
  update(time: number): Note[] {
    const missed: Note[] = [];
    for (let i = this.cursor; i < this.notes.length; i++) {
      const n = this.notes[i];
      if (n.t + WINDOWS.good >= time) break;
      if (!n.judged) {
        this.apply(n, 'miss', time);
        missed.push(n);
      }
    }
    while (this.cursor < this.notes.length && this.notes[this.cursor].judged) this.cursor++;
    return missed;
  }

  private apply(n: Note, j: Judgment, time: number): void {
    n.judged = j;
    n.hitAt = time;
    this.counts[j]++;
    if (j === 'miss') {
      this.combo = 0;
    } else {
      this.combo++;
      this.maxCombo = Math.max(this.maxCombo, this.combo);
      this.score += Math.round(POINTS[j] * (1 + Math.min(this.combo, 50) / 100));
    }
  }

  get finished(): boolean {
    return this.notes.every((n) => n.judged);
  }

  /** 정확도 0~1 */
  get accuracy(): number {
    if (!this.notes.length) return 0;
    let sum = 0;
    for (const n of this.notes) sum += n.judged ? WEIGHT[n.judged] : 0;
    return sum / this.notes.length;
  }

  get grade(): Grade {
    return gradeFor(this.accuracy);
  }
}

export function gradeFor(acc: number): Grade {
  if (acc >= 0.93) return 'S';
  if (acc >= 0.82) return 'A';
  if (acc >= 0.68) return 'B';
  if (acc >= 0.5) return 'C';
  return 'D';
}

// ───────────── 채보(노트 배치) 생성 ─────────────

export interface ChartOpts {
  bpm: number;
  /** 노트가 나오는 마디 수 (4/4박) */
  bars: number;
  /** 0(쉬움) ~ 1(어려움): 8분음표 밀도 */
  density: number;
  lanes: number;
  seed: number;
  /** 시작 전 카운트인 박자 수 */
  countIn?: number;
}

// 한 마디 = 8칸(8분음표). 1 = 노트
const PATTERNS: { p: number[]; d: number }[] = [
  { p: [1, 0, 0, 0, 1, 0, 0, 0], d: 0 },
  { p: [1, 0, 1, 0, 1, 0, 0, 0], d: 0.1 },
  { p: [1, 0, 1, 0, 1, 0, 1, 0], d: 0.2 },
  { p: [1, 0, 0, 0, 1, 0, 1, 0], d: 0.15 },
  { p: [1, 0, 1, 1, 1, 0, 0, 0], d: 0.45 },
  { p: [1, 0, 0, 1, 1, 0, 1, 0], d: 0.5 },
  { p: [1, 1, 0, 1, 1, 0, 1, 0], d: 0.65 },
  { p: [1, 0, 1, 1, 0, 1, 1, 0], d: 0.75 },
  { p: [1, 1, 1, 0, 1, 1, 1, 0], d: 0.85 },
];

export function generateChart(o: ChartOpts): Note[] {
  const rng = mulberry32(o.seed);
  const beat = 60 / o.bpm;
  const start = (o.countIn ?? 4) * beat;
  const pool = PATTERNS.filter((p) => p.d <= o.density + 0.05);
  const notes: Note[] = [];
  let lastLane = -1;
  let sameRun = 0;
  for (let bar = 0; bar < o.bars; bar++) {
    // 마지막 마디는 마무리 한 방
    const pat = bar === o.bars - 1 ? [1, 0, 0, 0, 0, 0, 0, 0] : pool[Math.floor(rng() * pool.length)].p;
    // 앞쪽 마디는 쉽게 시작
    const p = bar < 2 ? PATTERNS[bar === 0 ? 0 : 2].p : pat;
    p.forEach((on, slot) => {
      if (!on) return;
      let lane = 0;
      if (o.lanes > 1) {
        lane = Math.floor(rng() * o.lanes);
        if (lane === lastLane && ++sameRun >= 2) lane = (lane + 1 + Math.floor(rng() * (o.lanes - 1))) % o.lanes;
        if (lane !== lastLane) sameRun = 0;
        lastLane = lane;
      }
      notes.push({ t: start + (bar * 8 + slot) * (beat / 2), lane });
    });
  }
  return notes;
}
