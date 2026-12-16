import { createInitialState, type GameState } from '../core/state';

/** 은퇴 가능 최소 리그 (대학 리그) */
export const RETIRE_MIN_LEAGUE = 2;

/** 지금 은퇴하면 얻는 레거시 포인트 */
export function legacyGain(s: GameState): number {
  if (s.league < RETIRE_MIN_LEAGUE) return 0;
  return Math.floor(Math.sqrt(s.careerGold / 10_000));
}

export function canRetire(s: GameState): boolean {
  return legacyGain(s) > 0;
}

/** 은퇴: 레거시 포인트를 얻고 커리어를 처음부터 다시 시작 (영구 보너스 유지) */
export function retire(s: GameState): GameState | null {
  const gain = legacyGain(s);
  if (gain <= 0) return null;
  const next = createInitialState();
  next.playerName = s.playerName;
  next.legacy = s.legacy + gain;
  next.totals = { ...s.totals, retirements: s.totals.retirements + 1 };
  next.settings = { ...s.settings };
  next.minigames = s.minigames;
  next.purchases = s.purchases;
  next.adDaily = s.adDaily;
  next.daily = s.daily;
  next.attendance = s.attendance;
  return next;
}
