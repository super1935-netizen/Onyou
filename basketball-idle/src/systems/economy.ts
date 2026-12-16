import type { GameState } from '../core/state';
import { LEAGUES } from '../data/leagues';
import { STATS, type StatId } from '../data/stats';
import { purchaseIncomeMultiplier } from './shop';

/** 오프라인 보상 최대 시간 */
export const OFFLINE_CAP_MS = 8 * 60 * 60 * 1000;
/** 오프라인 효율 (접속 중 대비) */
export const OFFLINE_EFFICIENCY = 0.5;

export const ENERGY_BASE_MAX = 5;
export const ENERGY_REGEN_BASE_MS = 60_000;

/** 은퇴 보너스: 레거시 포인트 1당 +10% */
export function legacyMultiplier(s: GameState): number {
  return 1 + s.legacy * 0.1;
}

/** 마일스톤 보너스: 능력치 레벨 25마다 해당 능력치 효과 2배 */
export const MILESTONE_EVERY = 25;
export function milestoneMultiplier(level: number): number {
  return Math.pow(2, Math.floor(level / MILESTONE_EVERY));
}

/** 선수 전투력. 경기 승패와 방치 수익의 기준값. */
export function playerPower(s: GameState): number {
  let p = 0;
  for (const def of STATS) {
    const lv = s.stats[def.id];
    p += lv * def.powerWeight * milestoneMultiplier(lv);
  }
  return p * legacyMultiplier(s);
}

/** 능력치 레벨업 비용 (현재 레벨 → 다음 레벨) */
export function upgradeCost(statId: StatId, level: number): number {
  const def = STATS.find((d) => d.id === statId)!;
  return Math.ceil(def.baseCost * Math.pow(def.costGrowth, level - 1));
}

/** 초당 방치 수익 (개인 훈련 + 스폰서) */
export function incomePerSecond(s: GameState): number {
  const league = LEAGUES[s.league];
  return 0.5 * playerPower(s) * league.incomeMult * (1 + s.fame * 0.01) * purchaseIncomeMultiplier(s);
}

/** 화면 탭(슈팅 연습) 1회 수익 */
export function tapValue(s: GameState): number {
  return (1 + s.stats.shooting * 0.5) * LEAGUES[s.league].incomeMult * legacyMultiplier(s) * purchaseIncomeMultiplier(s);
}

export function maxEnergy(s: GameState): number {
  return ENERGY_BASE_MAX + Math.floor((s.stats.stamina - 1) / 5);
}

export function energyRegenMs(s: GameState): number {
  return ENERGY_REGEN_BASE_MS / (1 + (s.stats.stamina - 1) * 0.02);
}

export function addGold(s: GameState, amount: number): void {
  s.gold += amount;
  s.careerGold += amount;
}

/** 시간 경과에 따른 수익/에너지 처리. dtMs 는 경과 시간. */
export function advanceTime(s: GameState, dtMs: number, efficiency = 1): number {
  const earned = incomePerSecond(s) * (dtMs / 1000) * efficiency;
  addGold(s, earned);

  const max = maxEnergy(s);
  if (s.energy < max) {
    s.energyRegenMs += dtMs;
    const per = energyRegenMs(s);
    const gained = Math.floor(s.energyRegenMs / per);
    if (gained > 0) {
      s.energy = Math.min(max, s.energy + gained);
      s.energyRegenMs -= gained * per;
    }
    if (s.energy >= max) s.energyRegenMs = 0;
  } else {
    s.energyRegenMs = 0;
  }
  return earned;
}

export interface OfflineResult {
  elapsedMs: number;
  gold: number;
}

/** 게임 재접속 시 오프라인 보상 계산 및 적용 */
export function applyOffline(s: GameState, now: number): OfflineResult {
  const elapsed = Math.max(0, Math.min(now - s.lastSaved, OFFLINE_CAP_MS));
  const gold = advanceTime(s, elapsed, OFFLINE_EFFICIENCY);
  s.lastSaved = now;
  return { elapsedMs: elapsed, gold };
}
