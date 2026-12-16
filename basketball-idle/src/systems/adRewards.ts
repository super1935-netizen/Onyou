import type { GameState } from '../core/state';

/** 보상형 광고 위치 */
export type AdPlacement = 'offline_double' | 'energy_refill' | 'minigame_double' | 'gold_bonus';

/** 하루 최대 시청 횟수 (자정에 초기화) — 광고 남용 방지 + AdMob 정책상 과도한 노출 방지 */
export const AD_DAILY_LIMIT: Record<AdPlacement, number> = {
  offline_double: 10,
  energy_refill: 5,
  minigame_double: 5,
  gold_bonus: 5,
};

export const ENERGY_AD_AMOUNT = 3;
export const GOLD_BONUS_MINUTES = 30;

export function todayKey(now = Date.now()): string {
  const d = new Date(now);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function rollDay(s: GameState, now: number): void {
  const k = todayKey(now);
  if (s.adDaily.day !== k) s.adDaily = { day: k, counts: {} };
}

export function adRemaining(s: GameState, p: AdPlacement, now = Date.now()): number {
  rollDay(s, now);
  return Math.max(0, AD_DAILY_LIMIT[p] - (s.adDaily.counts[p] ?? 0));
}

export function recordAdView(s: GameState, p: AdPlacement, now = Date.now()): void {
  rollDay(s, now);
  s.adDaily.counts[p] = (s.adDaily.counts[p] ?? 0) + 1;
}
