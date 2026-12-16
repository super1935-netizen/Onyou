import { STAT_IDS, type StatId } from '../data/stats';
import { MINIGAME_IDS, type MinigameId } from '../systems/minigame';
import type { Grade } from '../systems/rhythm';
import type { AttendanceState, DailyState } from '../systems/daily';

export const SAVE_VERSION = 4;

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
  /** 인앱 구매 상태. tokens: 이미 지급한 결제 토큰 (중복 지급 방지) */
  purchases: { removeAds: boolean; incomeBoost: boolean; starterPack: boolean; tokens: string[] };
  /** 보상형 광고 일일 시청 횟수 */
  adDaily: { day: string; counts: Partial<Record<string, number>> };
  /** 일일 미션 진행도 (자정 초기화) */
  daily: DailyState;
  /** 출석 보상 */
  attendance: AttendanceState;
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
    minigames: Object.fromEntries(MINIGAME_IDS.map((id) => [id, { best: null, bestScore: 0, plays: 0 }])) as Record<MinigameId, MinigameRecord>,
    purchases: { removeAds: false, incomeBoost: false, starterPack: false, tokens: [] },
    adDaily: { day: '', counts: {} },
    daily: { day: '', progress: {}, claimed: [], bonusClaimed: false },
    attendance: { lastDay: '', count: 0 },
    settings: { sound: true, vibration: true, rhythmOffsetMs: 0 },
    lastSaved: now,
  };
}
