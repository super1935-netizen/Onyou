import type { GameState } from '../core/state';
import type { StatId } from '../data/stats';
import { incomePerSecond } from './economy';
import type { Grade } from './rhythm';

export const MINIGAME_IDS = ['shoot', 'steal', 'pass', 'dribble', 'rebound'] as const;
export type MinigameId = (typeof MINIGAME_IDS)[number];
export type Difficulty = 'easy' | 'normal' | 'hard';

export interface MinigameDef {
  id: MinigameId;
  name: string;
  icon: string;
  stat: StatId;
  desc: string;
  howTo: string;
  lanes: number;
  /** 모드별 최대 밀도 (스틸은 너무 빠르면 드리블 연출이 어색함) */
  maxDensity: number;
}

export const MINIGAMES: MinigameDef[] = [
  { id: 'shoot', name: '리듬 슛 연습', icon: '🎯', stat: 'shooting', lanes: 1, maxDensity: 1, desc: '비트에 맞춰 점프슛!', howTo: '공이 왼쪽 원에 겹치는 순간 화면을 탭하세요.\nPERFECT면 클린슛, 놓치면 림을 맞고 튕겨나갑니다.' },
  { id: 'steal', name: '스틸 훈련', icon: '🛡️', stat: 'defense', lanes: 1, maxDensity: 0.55, desc: '드리블 타이밍을 읽고 가로채기', howTo: '상대 공 주위의 원이 줄어들어\n안쪽 링과 겹치는 순간(공이 바닥에 닿는 순간) 탭하세요.' },
  { id: 'pass', name: '원터치 패스', icon: '🤝', stat: 'passing', lanes: 3, maxDensity: 0.7, desc: '3명의 동료와 박자 맞춰 패스', howTo: '동료가 보낸 공이 아래 원에 닿을 때\n그 줄(왼쪽/가운데/오른쪽)을 탭해 다시 패스하세요.' },
  { id: 'dribble', name: '크로스오버', icon: '🏀', stat: 'dribble', lanes: 2, maxDensity: 0.6, desc: '좌우 크로스오버 드리블', howTo: '공이 떨어질 자리(L/R)에 원이 줄어듭니다.\n원이 겹치는 순간 그쪽 화면 절반(왼쪽/오른쪽)을 탭하세요.' },
  { id: 'rebound', name: '리바운드', icon: '🙌', stat: 'rebound', lanes: 1, maxDensity: 0.3, desc: '튀어나온 공을 최고점에서 낚아채기', howTo: '림을 맞고 튀어나온 공이 머리 위 원에 들어오는 순간 탭하세요.\n타이밍이 맞으면 공을 잡아 아웃렛 패스까지!' },
];

export const DIFFICULTIES: Record<Difficulty, { name: string; bpm: number; density: number; mult: number }> = {
  easy: { name: '쉬움', bpm: 92, density: 0.2, mult: 1 },
  normal: { name: '보통', bpm: 108, density: 0.55, mult: 1.5 },
  hard: { name: '어려움', bpm: 124, density: 0.9, mult: 2 },
};

export const MINIGAME_ENERGY_COST = 1;
export const MINIGAME_BARS = 12;

const GRADE_LEVELS: Record<Grade, number> = { S: 3, A: 2, B: 1, C: 0, D: 0 };
export const GRADE_ORDER: Grade[] = ['D', 'C', 'B', 'A', 'S'];

export interface MinigameReward {
  levels: number;
  gold: number;
}

/** 보상: 등급별 능력치 레벨 + 정확도 비례 골드 (방치 수익 기준이라 후반에도 의미 있음) */
export function minigameReward(s: GameState, grade: Grade, accuracy: number, diff: Difficulty): MinigameReward {
  const mult = DIFFICULTIES[diff].mult;
  return {
    levels: Math.round(GRADE_LEVELS[grade] * mult),
    gold: Math.floor((incomePerSecond(s) * 40 + 20) * accuracy * mult),
  };
}

export function betterGrade(a: Grade | null, b: Grade): Grade {
  if (!a) return b;
  return GRADE_ORDER.indexOf(b) > GRADE_ORDER.indexOf(a) ? b : a;
}
