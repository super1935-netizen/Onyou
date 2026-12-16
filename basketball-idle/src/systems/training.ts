import type { GameState } from '../core/state';
import type { StatId } from '../data/stats';
import { upgradeCost } from './economy';

export function canUpgrade(s: GameState, id: StatId): boolean {
  return s.gold >= upgradeCost(id, s.stats[id]);
}

/** 능력치 1레벨 훈련. 성공 시 true */
export function upgradeStat(s: GameState, id: StatId): boolean {
  const cost = upgradeCost(id, s.stats[id]);
  if (s.gold < cost) return false;
  s.gold -= cost;
  s.stats[id] += 1;
  return true;
}

/** 살 수 있는 만큼 연속 훈련. 올린 레벨 수 반환 */
export function upgradeStatMax(s: GameState, id: StatId): number {
  let n = 0;
  while (upgradeStat(s, id)) n++;
  return n;
}
