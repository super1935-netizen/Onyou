import type { GameState, MatchRecord } from '../core/state';
import { LEAGUES, OPPONENT_GROWTH_PER_WIN, opponentName } from '../data/leagues';
import { addGold, playerPower } from './economy';

export const MATCH_ENERGY_COST = 1;
const HISTORY_LIMIT = 20;

export function opponentPower(s: GameState): number {
  const league = LEAGUES[s.league];
  return league.basePower * (1 + OPPONENT_GROWTH_PER_WIN * s.winsInLeague);
}

/** 승률 곡선의 가파름. 클수록 전력 차이가 승패를 확실하게 가른다. */
export const WIN_STEEPNESS = 4;

/** 승률: Bradley-Terry 모델. 전력이 같으면 50%, 2배면 약 94% */
export function winProbability(my: number, opp: number): number {
  const r = Math.pow(opp / my, WIN_STEEPNESS);
  return 1 / (1 + r);
}

export interface MatchResult extends MatchRecord {
  promoted: boolean;
  fame: number;
}

/** 경기 1회 시뮬레이션. 에너지가 없으면 null. rng 는 테스트용 주입 */
export function playMatch(s: GameState, rng: () => number = Math.random): MatchResult | null {
  if (s.energy < MATCH_ENERGY_COST) return null;
  s.energy -= MATCH_ENERGY_COST;

  const league = LEAGUES[s.league];
  const my = playerPower(s);
  const opp = opponentPower(s);
  const win = rng() < winProbability(my, opp);

  // 점수 연출: 승패와 일치하는 그럴듯한 스코어 생성
  const loserScore = 60 + Math.floor(rng() * 30);
  const margin = 1 + Math.floor(rng() * 18);
  const myScore = win ? loserScore + margin : loserScore;
  const oppScore = win ? loserScore : loserScore + margin;

  const reward = Math.floor(league.winReward * (win ? 1 : 0.25));
  const fame = win ? league.fameReward : 0;
  addGold(s, reward);
  s.fame += fame;
  s.totals.matches += 1;

  const name = opponentName(s.league, s.winsInLeague);
  let promoted = false;
  if (win) {
    s.totals.wins += 1;
    s.winsInLeague += 1;
    if (s.winsInLeague >= league.winsToPromote && s.league < LEAGUES.length - 1) {
      s.league += 1;
      s.winsInLeague = 0;
      promoted = true;
    }
  }

  const record: MatchRecord = { opponent: name, myScore, oppScore, win, reward, time: Date.now() };
  s.history.unshift(record);
  if (s.history.length > HISTORY_LIMIT) s.history.length = HISTORY_LIMIT;

  return { ...record, promoted, fame };
}
