import { load, reset, save } from './core/save';
import { createInitialState, type GameState } from './core/state';
import { formatDuration, formatNumber } from './core/format';
import type { StatId } from './data/stats';
import { LEAGUES } from './data/leagues';
import { ads } from './services/ads';
import { addGold, advanceTime, applyOffline, tapValue } from './systems/economy';
import { MATCH_ENERGY_COST, playMatch } from './systems/match';
import { retire } from './systems/prestige';
import { betterGrade, minigameReward, type Difficulty, type MinigameDef } from './systems/minigame';
import type { RhythmSession } from './systems/rhythm';
import { openMinigame } from './minigames/runner';
import { upgradeStat, upgradeStatMax } from './systems/training';
import { AppUI } from './ui/app';
import { modal, toast } from './ui/dom';

const TICK_MS = 200;
const AUTOSAVE_MS = 10_000;
const MIN_OFFLINE_POPUP_MS = 60_000;

/** 게임 컨트롤러: 상태 보관, 게임 루프, 저장, UI 연결 */
export class Game {
  state: GameState;
  private ui: AppUI;
  private lastTick = Date.now();
  private lastSave = Date.now();

  constructor(root: HTMLElement) {
    this.state = load() ?? createInitialState();
    this.ui = new AppUI(root, this);
  }

  start(): void {
    this.ui.mount();
    this.collectOffline();
    setInterval(() => this.tick(), TICK_MS);

    // 앱이 백그라운드로 가면 저장, 돌아오면 오프라인 보상 정산
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) this.saveNow();
      else this.collectOffline();
    });
    window.addEventListener('pagehide', () => this.saveNow());
  }

  private tick(): void {
    const now = Date.now();
    const dt = now - this.lastTick;
    this.lastTick = now;
    // 너무 긴 공백(백그라운드 등)은 오프라인 보상 로직이 처리
    if (dt > 0 && dt < 5_000) advanceTime(this.state, dt);

    if (this.state.autoMatch && !this.overlayOpen && this.state.energy >= MATCH_ENERGY_COST) this.match(true);
    if (now - this.lastSave > AUTOSAVE_MS) this.saveNow();
    this.ui.update();
  }

  private collectOffline(): void {
    const now = Date.now();
    const result = applyOffline(this.state, now);
    this.lastTick = now;
    if (result.elapsedMs < MIN_OFFLINE_POPUP_MS || result.gold <= 0) return;
    modal('다시 오셨군요!', [`${formatDuration(result.elapsedMs)} 동안 훈련해서`, h2(`🪙 ${formatNumber(result.gold)}`), '골드를 벌었습니다.'], [
      { label: '받기' },
      {
        label: '📺 광고 보고 2배',
        primary: true,
        onClick: async () => {
          if (await ads.showRewarded('offline_double')) {
            addGold(this.state, result.gold);
            toast(`보너스 🪙 ${formatNumber(result.gold)} 획득!`);
          }
        },
      },
    ]);
  }

  tap(): number {
    this.ui.shoot();
    const v = tapValue(this.state);
    addGold(this.state, v);
    this.state.totals.taps += 1;
    return v;
  }

  upgrade(id: StatId): void {
    if (upgradeStat(this.state, id)) this.ui.update();
  }

  upgradeMax(id: StatId): void {
    const n = upgradeStatMax(this.state, id);
    if (n > 0) toast(`+${n} 레벨 훈련 완료!`);
    this.ui.update();
  }

  match(silent = false): void {
    const r = playMatch(this.state);
    if (!r) return;
    if (r.promoted) {
      const L = LEAGUES[this.state.league];
      modal('🎉 승급!', [`${L.icon} ${L.name}에 진출했습니다!`, h2('상대가 강해지는 대신 수익이 크게 늘어납니다.')], [{ label: '좋아요', primary: true }]);
    } else if (!silent) {
      toast(`${r.win ? '🏆 승리' : '😢 패배'} ${r.myScore}:${r.oppScore}  🪙${formatNumber(r.reward)}`);
    }
    this.ui.update();
  }

  /** 에너지 사용 (음수면 환불). 부족하면 false */
  spendEnergy(n: number): boolean {
    if (n > 0 && this.state.energy < n) return false;
    this.state.energy -= n;
    this.ui.update();
    return true;
  }

  openMinigame(def: MinigameDef): void {
    openMinigame(this, def);
  }

  /** 미니게임 종료 → 보상 지급 및 기록 */
  finishMinigame(def: MinigameDef, diff: Difficulty, s: RhythmSession): { levels: number; gold: number; newBest: boolean } {
    const reward = minigameReward(this.state, s.grade, s.accuracy, diff);
    this.state.stats[def.stat] += reward.levels;
    addGold(this.state, reward.gold);
    const rec = this.state.minigames[def.id];
    const newBest = s.score > rec.bestScore;
    rec.best = betterGrade(rec.best, s.grade);
    rec.bestScore = Math.max(rec.bestScore, s.score);
    rec.plays += 1;
    this.saveNow();
    this.ui.update();
    return { ...reward, newBest };
  }

  /** 미니게임 화면이 열려 있는 동안 메인 코트 애니메이션 정지 + 자동 경기 일시정지 */
  overlayOpen = false;
  setOverlayOpen(open: boolean): void {
    this.overlayOpen = open;
    this.ui.setScenePaused(open);
  }

  retire(): void {
    const next = retire(this.state);
    if (!next) return;
    this.state = next;
    this.saveNow();
    this.ui.mount();
    toast(`레전드 탄생! 레거시 포인트 ${next.legacy}`);
  }

  saveNow(notify = false): void {
    save(this.state);
    this.lastSave = Date.now();
    if (notify) toast('저장되었습니다');
  }

  hardReset(): void {
    reset();
    this.state = createInitialState();
    this.saveNow();
    this.ui.mount();
  }
}

function h2(text: string): HTMLElement {
  const el = document.createElement('div');
  el.className = 'highlight';
  el.textContent = text;
  return el;
}
