/** 선수 능력치 정의. 새 능력치는 여기에 추가하면 UI/계산에 자동 반영된다. */
export type StatId = 'shooting' | 'dribble' | 'passing' | 'defense' | 'rebound' | 'stamina';

export interface StatDef {
  id: StatId;
  name: string;
  icon: string;
  desc: string;
  /** 첫 레벨업 비용 */
  baseCost: number;
  /** 레벨당 비용 증가 배율 */
  costGrowth: number;
  /** 전투력(파워) 기여 가중치 */
  powerWeight: number;
}

export const STATS: StatDef[] = [
  { id: 'shooting', name: '슈팅', icon: '🎯', desc: '탭 수익 증가, 경기 득점력', baseCost: 10, costGrowth: 1.2, powerWeight: 1.3 },
  { id: 'dribble', name: '드리블', icon: '🏀', desc: '돌파력', baseCost: 12, costGrowth: 1.2, powerWeight: 1.0 },
  { id: 'passing', name: '패스', icon: '🤝', desc: '팀 플레이', baseCost: 12, costGrowth: 1.2, powerWeight: 0.9 },
  { id: 'defense', name: '수비', icon: '🛡️', desc: '상대 득점 억제', baseCost: 15, costGrowth: 1.21, powerWeight: 1.1 },
  { id: 'rebound', name: '리바운드', icon: '🙌', desc: '공격 기회 확보', baseCost: 15, costGrowth: 1.21, powerWeight: 0.9 },
  { id: 'stamina', name: '체력', icon: '💪', desc: '최대 에너지 & 회복 속도', baseCost: 25, costGrowth: 1.25, powerWeight: 0.6 },
];

export const STAT_IDS = STATS.map((s) => s.id);

export function getStat(id: StatId): StatDef {
  const def = STATS.find((s) => s.id === id);
  if (!def) throw new Error(`Unknown stat ${id}`);
  return def;
}
