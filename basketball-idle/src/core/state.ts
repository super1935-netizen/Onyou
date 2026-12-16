import { STAT_IDS, type StatId } from '../data/stats';
import type { MinigameId } from '../systems/minigame';
import type { Grade } from '../systems/rhythm';

export const SAVE_VERSION = 2;

export interface MinigameRecord {
  best: Grade | null;
  bestScore: number;
  plays: number;
}

export interface MatchRecord {
  opponent: string;
  myScore: number;
  oppScore: number;
  win: boolean;
  reward: number;
  time: number;
}

export interface GameState {
  version: number;
  playerName: string;
  gold: number;
  fame: number;
  stats: Record<StatId, number>;
  /** 현재 리그 인덱스 (LEAGUES) */
  league: number;
  /** 현재 리그에서의 승리 수 */
  winsInLeague: number;
  energy: number;
  /** 다음 에너지 1 회복까지 누적된 시간(ms) */
  energyRegenMs: number;
  autoMatch: boolean;
  /** 은퇴(프레스티지)로 얻은 영구 포인트 */
  legacy: number;
  /** 이번 커리어에서 번 총 골드 (은퇴 보상 계산용) */
  careerGold: number;
  totals: { taps: number; matches: number; wins: number; retirements: number };
  history: MatchRecord[];
  minigames: Record<MinigameId, MinigameRecord>;
  /** rhythmOffsetMs: 리듬 판정 보정 (+ 면 늦게 쳐도 인정) */
  settings: { sound: boolean; vibration: boolean; rhythmOffsetMs: number };
  lastSaved: number;
}

export function createInitialState(now = Date.now()): GameState {
  const stats = Object.fromEntries(STAT_IDS.map((id) => [id, 1])) as Record<StatId, number>;
  return {
    version: SAVE_VERSION,
    playerName: '루키',
    gold: 0,
    fame: 0,
    stats,
    league: 0,
    winsInLeague: 0,
    energy: 5,
    energyRegenMs: 0,
    autoMatch: false,
    legacy: 0,
    careerGold: 0,
    totals: { taps: 0, matches: 0, wins: 0, retirements: 0 },
    history: [],
    minigames: {
      shoot: { best: null, bestScore: 0, plays: 0 },
      steal: { best: null, bestScore: 0, plays: 0 },
      pass: { best: null, bestScore: 0, plays: 0 },
    },
    settings: { sound: true, vibration: true, rhythmOffsetMs: 0 },
    lastSaved: now,
  };
}
