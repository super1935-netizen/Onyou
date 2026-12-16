// 밸런스 시뮬레이션: 매번 가장 싼 능력치를 사고, 에너지가 있으면 바로 경기하는 플레이어를 가정
// 실행: npm run sim  (시간 지정: npm run sim -- 24)
import { createInitialState } from '../src/core/state';
import { advanceTime, tapValue, addGold, playerPower, upgradeCost } from '../src/systems/economy';
import { playMatch, opponentPower } from '../src/systems/match';
import { upgradeStat } from '../src/systems/training';
import { STATS } from '../src/data/stats';
import { LEAGUES } from '../src/data/leagues';
const HOURS = Number(process.argv[2] ?? 72);
const s = createInitialState();
let lastLeague = -1;
for (let t = 0; t < HOURS * 3600; t++) {
  advanceTime(s, 1000);
  if (t < 600) for (let i = 0; i < 5; i++) addGold(s, tapValue(s));
  while (s.energy >= 1) playMatch(s);
  for (;;) { const c = STATS.map(d => [d.id, upgradeCost(d.id, s.stats[d.id])] as const).sort((a,b)=>a[1]-b[1])[0]; if (!upgradeStat(s, c[0])) break; }
  if (s.league !== lastLeague) { lastLeague = s.league; console.log(`t=${(t/60).toFixed(0)}min league=${LEAGUES[s.league].name} power=${playerPower(s).toFixed(0)} opp=${opponentPower(s).toFixed(0)}`); }
}
console.log(`${HOURS}h:`, LEAGUES[s.league].name, s.winsInLeague, 'power', playerPower(s).toFixed(0), 'careerGold', s.careerGold.toExponential(2));
