import type { GameState } from '../core/state';
import { formatNumber } from '../core/format';
import { addGold, incomePerSecond } from './economy';
import { todayKey } from './adRewards';

/** 보상: 골드는 "방치 수익 N분 치"로 줘서 진행도와 상관없이 항상 쓸모 있게 */
export interface DailyReward {
  goldMinutes?: number;
  energy?: number;
}

const MIN_GOLD_PER_MINUTE = 60; // 초반(수익이 거의 없을 때)에도 의미 있는 최소 골드

export function rewardGold(s: GameState, r: DailyReward): number {
  if (!r.goldMinutes) return 0;
  return Math.floor(Math.max(incomePerSecond(s) * 60, MIN_GOLD_PER_MINUTE) * r.goldMinutes);
}

export function rewardText(s: GameState, r: DailyReward): string {
  const parts: string[] = [];
  if (r.goldMinutes) parts.push(`🪙 ${formatNumber(rewardGold(s, r))}`);
  if (r.energy) parts.push(`🔋 ${r.energy}`);
  return parts.join(' + ');
}

function giveReward(s: GameState, r: DailyReward): string {
  const text = rewardText(s, r);
  addGold(s, rewardGold(s, r));
  if (r.energy) s.energy += r.energy;
  return text;
}

// ───────── 일일 미션 ─────────

export type MissionId = 'taps' | 'upgrades' | 'matches' | 'wins' | 'minigames';

export interface MissionDef {
  id: MissionId;
  icon: string;
  name: string;
  goal: number;
  reward: DailyReward;
}

export const MISSIONS: MissionDef[] = [
  { id: 'taps', icon: '👆', name: '슈팅 연습 200회 (코트 탭)', goal: 200, reward: { goldMinutes: 10 } },
  { id: 'upgrades', icon: '🏋️', name: '능력치 훈련 10회', goal: 10, reward: { goldMinutes: 15 } },
  { id: 'matches', icon: '🏟️', name: '리그 경기 3회', goal: 3, reward: { energy: 2 } },
  { id: 'wins', icon: '🏆', name: '경기 승리 2회', goal: 2, reward: { goldMinutes: 20 } },
  { id: 'minigames', icon: '🎵', name: '리듬 훈련 2회', goal: 2, reward: { energy: 3 } },
];

/** 미션을 모두 완료하고 받는 보너스 상자 */
export const ALL_CLEAR_REWARD: DailyReward = { goldMinutes: 60, energy: 5 };

export interface DailyState {
  day: string;
  progress: Partial<Record<MissionId, number>>;
  claimed: MissionId[];
  bonusClaimed: boolean;
}

export function emptyDaily(day = ''): DailyState {
  return { day, progress: {}, claimed: [], bonusClaimed: false };
}

/** 날짜가 바뀌면 미션 초기화 (기기 시간 기준 자정) */
export function rollDaily(s: GameState, now = Date.now()): void {
  const k = todayKey(now);
  if (s.daily.day !== k) s.daily = emptyDaily(k);
}

export function trackMission(s: GameState, id: MissionId, n = 1, now = Date.now()): void {
  if (n <= 0) return;
  rollDaily(s, now);
  s.daily.progress[id] = (s.daily.progress[id] ?? 0) + n;
}

export function missionProgress(s: GameState, m: MissionDef): number {
  return Math.min(m.goal, s.daily.progress[m.id] ?? 0);
}

export function canClaimMission(s: GameState, m: MissionDef, now = Date.now()): boolean {
  rollDaily(s, now);
  return missionProgress(s, m) >= m.goal && !s.daily.claimed.includes(m.id);
}

export function claimMission(s: GameState, id: MissionId, now = Date.now()): string | null {
  const m = MISSIONS.find((x) => x.id === id)!;
  if (!canClaimMission(s, m, now)) return null;
  s.daily.claimed.push(id);
  return giveReward(s, m.reward);
}

export function canClaimBonus(s: GameState, now = Date.now()): boolean {
  rollDaily(s, now);
  return !s.daily.bonusClaimed && MISSIONS.every((m) => s.daily.claimed.includes(m.id));
}

export function claimBonus(s: GameState, now = Date.now()): string | null {
  if (!canClaimBonus(s, now)) return null;
  s.daily.bonusClaimed = true;
  return giveReward(s, ALL_CLEAR_REWARD);
}

// ───────── 출석 보상 (7일 주기) ─────────

/** 하루 빠져도 초기화되지 않고 다음 칸부터 이어짐 (이탈 유저 복귀에 유리) */
export const ATTENDANCE_REWARDS: DailyReward[] = [
  { goldMinutes: 30 },
  { energy: 5 },
  { goldMinutes: 60 },
  { energy: 8 },
  { goldMinutes: 120 },
  { energy: 10 },
  { goldMinutes: 240, energy: 15 },
];

export interface AttendanceState {
  lastDay: string;
  /** 지금까지 출석한 총 일수 */
  count: number;
}

export function canCheckIn(s: GameState, now = Date.now()): boolean {
  return s.attendance.lastDay !== todayKey(now);
}

/** 오늘 받을(또는 마지막으로 받은) 칸 번호 0~6 */
export function attendanceIndex(s: GameState, now = Date.now()): number {
  return canCheckIn(s, now) ? s.attendance.count % 7 : (s.attendance.count - 1) % 7;
}

export function checkIn(s: GameState, now = Date.now()): { day: number; text: string } | null {
  if (!canCheckIn(s, now)) return null;
  const idx = s.attendance.count % 7;
  s.attendance = { lastDay: todayKey(now), count: s.attendance.count + 1 };
  return { day: idx + 1, text: giveReward(s, ATTENDANCE_REWARDS[idx]) };
}

/** 받을 수 있는 보상이 있는지 (알림 빨간 점) */
export function hasDailyNotice(s: GameState, now = Date.now()): boolean {
  return canCheckIn(s, now) || canClaimBonus(s, now) || MISSIONS.some((m) => canClaimMission(s, m, now));
}
