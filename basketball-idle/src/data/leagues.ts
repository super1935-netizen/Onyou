/** 리그(커리어 단계) 정의. 승급할수록 상대가 강해지고 보상/방치 수익이 커진다. */
export interface LeagueDef {
  name: string;
  icon: string;
  /** 리그 첫 상대의 파워 */
  basePower: number;
  /** 승급에 필요한 승리 수 */
  winsToPromote: number;
  /** 승리 시 골드 보상 */
  winReward: number;
  /** 방치 수익 배율 */
  incomeMult: number;
  /** 승리 시 명성 */
  fameReward: number;
}

export const LEAGUES: LeagueDef[] = [
  { name: '동네 농구', icon: '🏘️', basePower: 6, winsToPromote: 5, winReward: 30, incomeMult: 1, fameReward: 1 },
  { name: '고교 리그', icon: '🏫', basePower: 30, winsToPromote: 6, winReward: 120, incomeMult: 2, fameReward: 3 },
  { name: '대학 리그', icon: '🎓', basePower: 120, winsToPromote: 7, winReward: 600, incomeMult: 4, fameReward: 8 },
  { name: '프로 2부', icon: '🥈', basePower: 500, winsToPromote: 8, winReward: 3_000, incomeMult: 8, fameReward: 20 },
  { name: '프로 1부', icon: '🥇', basePower: 2_500, winsToPromote: 10, winReward: 15_000, incomeMult: 16, fameReward: 50 },
  { name: '월드 리그', icon: '🌍', basePower: 15_000, winsToPromote: 12, winReward: 80_000, incomeMult: 32, fameReward: 150 },
  { name: '레전드', icon: '👑', basePower: 100_000, winsToPromote: Infinity, winReward: 400_000, incomeMult: 64, fameReward: 500 },
];

/** 같은 리그 안에서 이길수록 상대가 강해지는 비율 */
export const OPPONENT_GROWTH_PER_WIN = 0.12;

const TEAM_NAMES = ['썬더스', '이글스', '타이탄즈', '블레이즈', '울브스', '드래곤즈', '피닉스', '샤크스', '스톰', '라이온즈'];

export function opponentName(leagueIdx: number, winsInLeague: number): string {
  return TEAM_NAMES[(leagueIdx * 3 + winsInLeague) % TEAM_NAMES.length];
}
