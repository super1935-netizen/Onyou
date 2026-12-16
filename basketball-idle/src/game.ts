import { load, reset, save } from './core/save';
import { createInitialState, type GameState } from './core/state';
import { formatDuration, formatNumber } from './core/format';
import type { StatId } from './data/stats';
import { LEAGUES } from './data/leagues';
import { createAdService } from './services/ads';
import { createBillingService, type OwnedPurchase } from './services/billing';
import { adRemaining, recordAdView, type AdPlacement } from './systems/adRewards';
import { getProduct, grantProduct, isOwned, type ProductId } from './systems/shop';
import { addGold, advanceTime, applyOffline, tapValue } from './systems/economy';
import { MATCH_ENERGY_COST, playMatch } from './systems/match';
import { retire } from './systems/prestige';
import { betterGrade, minigameReward, type Difficulty, type MinigameDef } from './systems/minigame';
import type { RhythmSession } from './systems/rhythm';
import { openMinigame } from './minigames/runner';
import { upgradeStat, upgradeStatMax } from './systems/training';
import { ATTENDANCE_REWARDS, canCheckIn, checkIn, claimBonus, claimMission, trackMission, type MissionId } from './systems/daily';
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
  readonly ads = createAdService();
  readonly billing = createBillingService();
  /** Play 에서 불러온 현지 가격 (없으면 권장가 표시) */
  prices: Partial<Record<ProductId, string>> = {};
  private adBusy = false;

  constructor(root: HTMLElement) {
    this.state = load() ?? createInitialState();
    this.ui = new AppUI(root, this);
  }

  start(): void {
    this.ui.mount();
    this.collectOffline();
    this.showAttendanceIfNew();
    void this.initMonetization();
    setInterval(() => this.tick(), TICK_MS);

    // 앱이 백그라운드로 가면 저장, 돌아오면 오프라인 보상 정산
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) this.saveNow();
      else {
        this.collectOffline();
        this.showAttendanceIfNew(); // 자정을 넘겨 다시 켠 경우
      }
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
          if (await this.watchAd('offline_double')) {
            addGold(this.state, result.gold);
            toast(`보너스 🪙 ${formatNumber(result.gold)} 획득!`);
          }
        },
      },
    ]);
  }

  // ───────── 수익화: 광고 · 인앱결제 ─────────

  private async initMonetization(): Promise<void> {
    try {
      await this.ads.init();
    } catch (e) {
      console.warn('[ads] 초기화 실패', e);
    }
    try {
      await this.billing.init((p) => this.grant(p, false, true));
      this.prices = await this.billing.prices();
      // 재설치·기기 변경 시 영구 상품 자동 복원
      await this.restorePurchases(true);
    } catch (e) {
      console.warn('[billing] 초기화 실패', e);
    }
    this.ui.update(true);
  }

  priceOf(id: ProductId): string {
    return this.prices[id] ?? getProduct(id)!.fallbackPrice;
  }

  /**
   * 보상형 광고 시청. 보상을 줘도 되면 true.
   * 광고 제거 구매자는 광고 없이 바로 true. 하루 횟수 제한 초과 시 false.
   */
  async watchAd(placement: AdPlacement): Promise<boolean> {
    if (this.adBusy) return false;
    if (adRemaining(this.state, placement) <= 0) {
      toast('오늘은 더 이상 볼 수 없어요. 내일 다시 오세요!');
      return false;
    }
    let ok = true;
    if (!this.state.purchases.removeAds) {
      this.adBusy = true;
      this.setScenePausedForAd(true);
      try {
        ok = await this.ads.showRewarded(placement);
      } finally {
        this.adBusy = false;
        this.setScenePausedForAd(false);
      }
      if (!ok) {
        toast('광고를 끝까지 봐야 보상을 받을 수 있어요');
        return false;
      }
    }
    recordAdView(this.state, placement);
    this.saveNow();
    this.ui.update(true);
    return true;
  }

  private setScenePausedForAd(paused: boolean): void {
    if (!this.overlayOpen) this.ui.setScenePaused(paused);
  }

  async buy(id: ProductId): Promise<void> {
    if (isOwned(this.state, id)) return void toast('이미 보유한 상품입니다');
    const r = await this.billing.buy(id);
    switch (r.status) {
      case 'purchased':
        this.grant({ id, token: r.token }, false, false);
        break;
      case 'pending':
        modal('결제 대기 중', ['결제가 완료되면 자동으로 지급됩니다.'], [{ label: '확인', primary: true }]);
        break;
      case 'owned':
        await this.restorePurchases(false);
        break;
      case 'error':
        toast(`결제 실패: ${r.message}`);
        break;
      case 'cancelled':
        break;
    }
  }

  /** 상품 지급. 같은 구매 토큰은 한 번만 지급 */
  private grant(p: OwnedPurchase, restore: boolean, late: boolean): void {
    const tokens = this.state.purchases.tokens;
    if (tokens.includes(p.token)) return;
    tokens.push(p.token);
    if (tokens.length > 100) tokens.splice(0, tokens.length - 100);
    const summary = grantProduct(this.state, p.id, restore);
    this.saveNow();
    this.ui.update(true);
    const def = getProduct(p.id)!;
    if (!restore) {
      modal(late ? '결제 완료 (대기 중이던 구매)' : '구매 완료!', [`${def.icon} ${def.name}`, h2(summary)], [{ label: '확인', primary: true }]);
    }
  }

  /** 구매 복원: Play 계정에 있는 영구 상품을 다시 적용 */
  async restorePurchases(silent: boolean): Promise<void> {
    try {
      const owned = await this.billing.ownedPermanent();
      let n = 0;
      for (const p of owned) {
        if (isOwned(this.state, p.id)) continue;
        // 토큰이 이미 기록돼 있어도(같은 기기) 효과가 빠져 있으면 되살린다
        this.state.purchases.tokens = this.state.purchases.tokens.filter((t) => t !== p.token);
        this.grant(p, true, false);
        n++;
      }
      if (!silent) toast(n > 0 ? `${n}개 상품을 복원했습니다` : '복원할 구매 내역이 없습니다');
    } catch (e) {
      if (!silent) toast('구매 내역을 불러오지 못했습니다');
      console.warn('[billing] 복원 실패', e);
    }
  }

  // ───────── 출석 · 일일 미션 ─────────

  /** 오늘 아직 출석 안 했으면 출석 보상 화면 표시 */
  private showAttendanceIfNew(): void {
    if (canCheckIn(this.state)) this.ui.openDaily(true);
  }

  checkIn(): void {
    const r = checkIn(this.state);
    if (!r) return;
    const big = r.day === ATTENDANCE_REWARDS.length;
    toast(`${big ? '🎉 ' : ''}출석 ${r.day}일차 보상: ${r.text}`);
    this.saveNow();
    this.ui.update();
  }

  claimMission(id: MissionId): void {
    const t = claimMission(this.state, id);
    if (!t) return;
    toast(`미션 완료! ${t}`);
    this.saveNow();
    this.ui.update();
  }

  claimDailyBonus(): void {
    const t = claimBonus(this.state);
    if (!t) return;
    toast(`🎁 올클리어 보너스! ${t}`);
    this.saveNow();
    this.ui.update();
  }

  tap(): number {
    this.ui.shoot();
    const v = tapValue(this.state);
    addGold(this.state, v);
    this.state.totals.taps += 1;
    trackMission(this.state, 'taps');
    return v;
  }

  upgrade(id: StatId): void {
    if (upgradeStat(this.state, id)) {
      trackMission(this.state, 'upgrades');
      this.ui.update();
    }
  }

  upgradeMax(id: StatId): void {
    const n = upgradeStatMax(this.state, id);
    trackMission(this.state, 'upgrades', n);
    if (n > 0) toast(`+${n} 레벨 훈련 완료!`);
    this.ui.update();
  }

  match(silent = false): void {
    const r = playMatch(this.state);
    if (!r) return;
    trackMission(this.state, 'matches');
    if (r.win) trackMission(this.state, 'wins');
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
    this.applyMinigameReward(def, reward);
    const rec = this.state.minigames[def.id];
    const newBest = s.score > rec.bestScore;
    rec.best = betterGrade(rec.best, s.grade);
    rec.bestScore = Math.max(rec.bestScore, s.score);
    rec.plays += 1;
    trackMission(this.state, 'minigames');
    this.saveNow();
    this.ui.update();
    return { ...reward, newBest };
  }

  /** 미니게임 보상 지급 (광고 2배 시 한 번 더 호출) */
  applyMinigameReward(def: MinigameDef, reward: { levels: number; gold: number }): void {
    this.state.stats[def.stat] += reward.levels;
    addGold(this.state, reward.gold);
    this.saveNow();
    this.ui.update();
  }

  adsLeft(p: AdPlacement): number {
    return adRemaining(this.state, p);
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
