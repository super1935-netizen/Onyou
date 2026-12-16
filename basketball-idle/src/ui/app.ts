import type { Game } from '../game';
import { formatDuration, formatNumber as fmt } from '../core/format';
import { LEAGUES } from '../data/leagues';
import { STATS } from '../data/stats';
import { incomePerSecond, maxEnergy, energyRegenMs, playerPower, tapValue, upgradeCost } from '../systems/economy';
import { MATCH_ENERGY_COST, opponentPower, winProbability } from '../systems/match';
import { canRetire, legacyGain, RETIRE_MIN_LEAGUE } from '../systems/prestige';
import { floatText, h, modal, toast } from './dom';
import { CourtScene } from '../render/court';
import { playerLook } from '../render/player';
import { fitCanvas } from '../render/util';
import { DIFFICULTIES, MINIGAMES, MINIGAME_ENERGY_COST } from '../systems/minigame';
import { PRODUCTS, isOwned, productDesc } from '../systems/shop';
import { AD_DAILY_LIMIT, ENERGY_AD_AMOUNT, GOLD_BONUS_MINUTES, adRemaining } from '../systems/adRewards';
import { addGold } from '../systems/economy';
import {
  ALL_CLEAR_REWARD,
  ATTENDANCE_REWARDS,
  MISSIONS,
  attendanceIndex,
  canCheckIn,
  canClaimBonus,
  canClaimMission,
  hasDailyNotice,
  missionProgress,
  rewardText,
} from '../systems/daily';

type TabId = 'train' | 'match' | 'shop' | 'career' | 'settings';
const TABS: { id: TabId; label: string; icon: string }[] = [
  { id: 'train', label: '훈련', icon: '🏋️' },
  { id: 'match', label: '경기', icon: '🏟️' },
  { id: 'shop', label: '상점', icon: '🛒' },
  { id: 'career', label: '커리어', icon: '🏆' },
  { id: 'settings', label: '설정', icon: '⚙️' },
];

/** 화면 구성. 탭 전환 시 DOM 을 다시 만들고, 매 틱마다 update() 로 숫자만 갱신한다. */
export class AppUI {
  private tab: TabId = 'train';
  private content!: HTMLElement;
  private updaters: (() => void)[] = [];
  private headerUpdate!: () => void;
  private scene = new CourtScene();
  private sceneRaf = 0;
  private scenePaused = false;
  private sceneLeague = -1;

  constructor(private root: HTMLElement, private game: Game) {}

  mount(): void {
    const gold = h('span.value');
    const income = h('span.sub');
    const fame = h('span.value');
    const power = h('span.value');
    const league = h('div.league-badge');
    const dailyDot = h('span.dot');
    const dailyBtn = h('button.daily-btn', { onclick: () => this.openDaily(false) }, ['📋 출석·미션', dailyDot]);
    dailyBtn.addEventListener('pointerdown', (e) => e.stopPropagation()); // 코트 탭(슈팅)으로 처리되지 않게
    this.headerUpdate = () => {
      const s = this.game.state;
      dailyDot.hidden = !hasDailyNotice(s);
      gold.textContent = fmt(s.gold);
      income.textContent = `+${fmt(incomePerSecond(s))}/초`;
      fame.textContent = fmt(s.fame);
      power.textContent = fmt(playerPower(s));
      const L = LEAGUES[s.league];
      league.textContent = `${L.icon} ${L.name}`;
    };

    const header = h('header.top', {}, [
      h('div.res', {}, [h('span.icon', { textContent: '🪙' }), gold, income]),
      h('div.res', {}, [h('span.icon', { textContent: '⭐' }), fame]),
      h('div.res', {}, [h('span.icon', { textContent: '⚡' }), power]),
    ]);

    const court = this.buildCourt();
    court.prepend(league, dailyBtn);

    this.content = h('main.content');
    const nav = h(
      'nav.tabs',
      {},
      TABS.map((t) =>
        h('button.tab', { dataset: { tab: t.id }, onclick: () => this.switchTab(t.id) }, [
          h('span.tab-icon', { textContent: t.icon }),
          h('span', { textContent: t.label }),
        ]),
      ),
    );

    this.root.replaceChildren(header, court, this.content, nav);
    this.switchTab(this.tab);
  }

  /** 상단 코트: 캔버스로 그린 경기장. 탭하면 점프슛 + 골드 획득 */
  private buildCourt(): HTMLElement {
    const canvas = h('canvas.court-canvas');
    const court = h('div.court', {}, [canvas, h('div.court-hint', { textContent: '화면을 탭해서 슈팅 연습!' })]);
    court.addEventListener('pointerdown', (e) => {
      const gained = this.game.tap();
      const rect = court.getBoundingClientRect();
      floatText(court, e.clientX - rect.left, e.clientY - rect.top, `+${fmt(gained)}`);
    });

    let ctx: CanvasRenderingContext2D | null = null;
    const resize = () => {
      const fit = fitCanvas(canvas);
      ctx = fit.ctx;
      this.scene.resize(fit.w, fit.h, fit.dpr);
    };
    new ResizeObserver(resize).observe(canvas);
    cancelAnimationFrame(this.sceneRaf);
    const loop = () => {
      this.sceneRaf = requestAnimationFrame(loop);
      if (!ctx || this.scenePaused || document.hidden || !this.scene.w) return;
      const league = this.game.state.league;
      if (league !== this.sceneLeague) {
        this.sceneLeague = league;
        this.scene.setLook(playerLook(league));
      }
      this.scene.draw(ctx, performance.now() / 1000);
    };
    this.sceneRaf = requestAnimationFrame(loop);
    return court;
  }

  /** 메인 코트 선수 점프슛 (대부분 클린슛, 가끔 림·백보드) */
  shoot(): void {
    const r = Math.random();
    this.scene.shoot(performance.now() / 1000, r < 0.7 ? 'swish' : r < 0.88 ? 'rim' : 'bank');
  }

  setScenePaused(paused: boolean): void {
    this.scenePaused = paused;
  }

  switchTab(id: TabId): void {
    this.tab = id;
    this.updaters = [];
    this.root.querySelectorAll<HTMLElement>('.tab').forEach((b) => b.classList.toggle('active', b.dataset.tab === id));
    const view = { train: () => this.trainView(), match: () => this.matchView(), shop: () => this.shopView(), career: () => this.careerView(), settings: () => this.settingsView() }[id]();
    this.content.replaceChildren(view);
    this.update();
  }

  /** rebuild=true: 구매 등으로 상점 구성이 바뀌었을 때 현재 탭을 다시 그림 */
  update(rebuild = false): void {
    if (rebuild && this.tab === 'shop') return this.switchTab('shop');
    this.headerUpdate();
    for (const u of this.updaters) u();
  }

  // ---------------- 훈련 ----------------
  private trainView(): HTMLElement {
    const list = h('div.list');
    for (const def of STATS) {
      const level = h('span.level');
      const btn = h('button.btn.primary.upgrade', { onclick: () => this.game.upgrade(def.id) });
      const maxBtn = h('button.btn.small', { textContent: 'MAX', onclick: () => this.game.upgradeMax(def.id) });
      list.append(
        h('div.card.row', {}, [
          h('div.stat-icon', { textContent: def.icon }),
          h('div.grow', {}, [h('div.title', {}, [def.name + ' ', level]), h('div.desc', { textContent: def.desc })]),
          h('div.btns', {}, [btn, maxBtn]),
        ]),
      );
      this.updaters.push(() => {
        const s = this.game.state;
        const cost = upgradeCost(def.id, s.stats[def.id]);
        level.textContent = `Lv.${s.stats[def.id]}`;
        btn.textContent = `🪙 ${fmt(cost)}`;
        btn.disabled = s.gold < cost;
        maxBtn.disabled = s.gold < cost;
      });
    }
    const tapInfo = h('div.desc.center');
    this.updaters.push(() => (tapInfo.textContent = `탭 1회당 🪙 ${fmt(tapValue(this.game.state))}`));
    return h('section', {}, [h('h3', { textContent: '🎮 미니게임 훈련' }), this.minigameCards(), h('h3', { textContent: '능력치 훈련 (골드)' }), tapInfo, list]);
  }

  private minigameCards(): HTMLElement {
    const wrap = h('div.mg-cards');
    for (const def of MINIGAMES) {
      const best = h('div.mg-best');
      const card = h('button.mg-card', { onclick: () => this.game.openMinigame(def) }, [
        h('div.mg-card-icon', { textContent: def.icon }),
        h('div.mg-card-name', { textContent: def.name }),
        h('div.desc', { textContent: `${STATS.find((s) => s.id === def.stat)!.name} 강화` }),
        best,
      ]);
      wrap.append(card);
      this.updaters.push(() => {
        const rec = this.game.state.minigames[def.id];
        best.textContent = rec.best ? `최고 ${rec.best}` : 'NEW';
        best.className = `mg-best grade-${rec.best ?? 'new'}`;
        card.classList.toggle('no-energy', this.game.state.energy < MINIGAME_ENERGY_COST);
      });
    }
    const note = h('div.desc.center', { textContent: `🔋${MINIGAME_ENERGY_COST} 사용 · 등급에 따라 능력치 레벨업 (어려움 최대 ×${DIFFICULTIES.hard.mult})` });
    return h('div', {}, [wrap, note]);
  }

  // ---------------- 경기 ----------------
  private matchView(): HTMLElement {
    const s = () => this.game.state;
    const energy = h('div.energy');
    const opp = h('div.title');
    const odds = h('div.desc');
    const progress = h('div.progress-bar', {}, [h('div.fill')]);
    const progressText = h('div.desc');
    const playBtn = h('button.btn.primary.big', { onclick: () => this.game.match() });
    const auto = h('input', { type: 'checkbox', onchange: (e: Event) => (s().autoMatch = (e.target as HTMLInputElement).checked) });
    const history = h('div.list');
    const energyAd = this.adButton('energy_refill', `에너지 +${ENERGY_AD_AMOUNT}`, () => {
      this.game.state.energy += ENERGY_AD_AMOUNT;
      return `🔋 +${ENERGY_AD_AMOUNT} 충전!`;
    });

    let lastHistoryLen = -1;
    let lastHistoryTop = 0;
    this.updaters.push(() => {
      const st = s();
      const L = LEAGUES[st.league];
      const regenLeft = st.energy < maxEnergy(st) ? ` (다음 +1: ${formatDuration(energyRegenMs(st) - st.energyRegenMs)})` : '';
      energy.textContent = `🔋 에너지 ${st.energy} / ${maxEnergy(st)}${regenLeft}`;
      const op = opponentPower(st);
      opp.textContent = `VS 상대 전력 ⚡${fmt(op)}`;
      odds.textContent = `예상 승률 ${(winProbability(playerPower(st), op) * 100).toFixed(0)}%  ·  승리 보상 🪙${fmt(L.winReward)} ⭐${L.fameReward}`;
      const promo = isFinite(L.winsToPromote);
      (progress.firstChild as HTMLElement).style.width = promo ? `${(st.winsInLeague / L.winsToPromote) * 100}%` : '100%';
      progressText.textContent = promo ? `승급까지 ${st.winsInLeague} / ${L.winsToPromote}승` : '최고 리그 도달!';
      playBtn.textContent = `경기 시작 (🔋${MATCH_ENERGY_COST})`;
      playBtn.disabled = st.energy < MATCH_ENERGY_COST;
      auto.checked = st.autoMatch;

      const top = st.history[0]?.time ?? 0;
      if (st.history.length !== lastHistoryLen || top !== lastHistoryTop) {
        lastHistoryLen = st.history.length;
        lastHistoryTop = top;
        history.replaceChildren(
          ...st.history.map((r) =>
            h(`div.card.row.${r.win ? 'win' : 'lose'}`, {}, [
              h('div.grow', { textContent: `${r.win ? '승' : '패'}  vs ${r.opponent}` }),
              h('div', { textContent: `${r.myScore} : ${r.oppScore}` }),
              h('div.desc', { textContent: ` 🪙${fmt(r.reward)}` }),
            ]),
          ),
        );
        if (!st.history.length) history.append(h('div.desc.center', { textContent: '아직 경기 기록이 없습니다.' }));
      }
    });

    return h('section', {}, [
      h('h3', { textContent: '리그 경기' }),
      h('div.card', {}, [opp, odds, progress, progressText]),
      energy,
      playBtn,
      energyAd,
      h('label.toggle', {}, [auto, ' 에너지가 차면 자동 경기']),
      h('h3', { textContent: '최근 경기' }),
      history,
    ]);
  }

  /** 출석 보상 + 일일 미션 창. 보상을 받을 때마다 내용을 다시 그린다 */
  openDaily(attendanceFirst: boolean): void {
    if (document.querySelector('.daily-sheet')) return;
    const body = h('div.daily-body');
    const overlay = h('div.overlay', {}, [
      h('div.modal.daily-sheet', {}, [
        h('h2', { textContent: '📋 출석 · 일일 미션' }),
        body,
        h('button.btn.big', { textContent: '닫기', onclick: () => overlay.remove() }),
      ]),
    ]);
    const render = () => {
      const s = this.game.state;
      // 출석
      const today = attendanceIndex(s);
      const can = canCheckIn(s);
      const cells = ATTENDANCE_REWARDS.map((r, i) => {
        const done = i < today || (!can && i === today);
        const cls: `div.${string}` = `div.att-cell${done ? '.done' : ''}${i === today && can ? '.today' : ''}${i === 6 ? '.big' : ''}`;
        return h(cls, {}, [h('small', { textContent: `${i + 1}일` }), h('div', { textContent: rewardText(s, r) }), ...(done ? [h('div.check', { textContent: '✔' })] : [])]);
      });
      const checkBtn = h('button.btn.primary.big', {
        textContent: can ? `출석 보상 받기 (${today + 1}일차)` : '오늘 출석 완료 ✔ 내일 또 오세요!',
        disabled: !can,
        onclick: () => {
          this.game.checkIn();
          render();
        },
      });
      // 미션
      const missions = MISSIONS.map((m) => {
        const p = missionProgress(s, m);
        const claimed = s.daily.claimed.includes(m.id);
        const btn = h(`button.btn.small${canClaimMission(s, m) ? '.primary' : ''}`, {
          textContent: claimed ? '완료' : p >= m.goal ? '받기' : `${p}/${m.goal}`,
          disabled: !canClaimMission(s, m),
          onclick: () => {
            this.game.claimMission(m.id);
            render();
          },
        });
        return h(`div.mission${claimed ? '.claimed' : ''}`, {}, [
          h('div.mission-icon', { textContent: m.icon }),
          h('div.grow', {}, [
            h('div', { textContent: m.name }),
            h('div.progress-bar', {}, [h('div.fill', { style: `width:${(p / m.goal) * 100}%` })]),
            h('div.desc', { textContent: `보상 ${rewardText(s, m.reward)}` }),
          ]),
          btn,
        ]);
      });
      const doneCount = s.daily.claimed.length;
      const bonusBtn = h(`button.btn.big${canClaimBonus(s) ? '.primary' : ''}`, {
        textContent: s.daily.bonusClaimed ? '🎁 올클리어 보너스 받음 ✔' : `🎁 올클리어 보너스 (${doneCount}/${MISSIONS.length})`,
        disabled: !canClaimBonus(s),
        onclick: () => {
          this.game.claimDailyBonus();
          render();
        },
      });
      body.replaceChildren(
        h('h3', { textContent: '출석 보상 (7일마다 반복)' }),
        h('div.att-grid', {}, cells),
        checkBtn,
        h('h3', { textContent: '일일 미션 (매일 자정 초기화)' }),
        ...missions,
        bonusBtn,
        h('div.desc.center', { textContent: `미션 5개를 모두 완료하면 ${rewardText(s, ALL_CLEAR_REWARD)}` }),
      );
    };
    render();
    document.body.append(overlay);
    if (!attendanceFirst) body.querySelector('h3:nth-of-type(2)')?.scrollIntoView({ block: 'nearest' });
  }

  /** 보상형 광고 버튼 (남은 횟수 표시 · 광고 제거 구매 시 즉시 지급) */
  private adButton(placement: Parameters<Game['watchAd']>[0], label: string, reward: () => string): HTMLButtonElement {
    const btn = h('button.btn.ad', {
      onclick: async () => {
        btn.disabled = true;
        if (await this.game.watchAd(placement)) {
          toast(reward());
          this.game.saveNow();
        }
        this.update();
      },
    });
    this.updaters.push(() => {
      const left = adRemaining(this.game.state, placement);
      const free = this.game.state.purchases.removeAds;
      btn.textContent = `${free ? '🎁' : '📺'} ${label} (오늘 ${left}/${AD_DAILY_LIMIT[placement]})`;
      btn.disabled = left <= 0;
    });
    return btn;
  }

  // ---------------- 상점 ----------------
  private shopView(): HTMLElement {
    const st = this.game.state;
    const goldBonus = () => Math.max(100, Math.floor(incomePerSecond(this.game.state) * 60 * GOLD_BONUS_MINUTES));
    const goldAd = this.adButton('gold_bonus', `골드 보너스`, () => {
      const g = goldBonus();
      addGold(this.game.state, g);
      return `🪙 +${fmt(g)} 획득!`;
    });
    const goldAdDesc = h('div.desc');
    this.updaters.push(() => (goldAdDesc.textContent = `방치 수익 ${GOLD_BONUS_MINUTES}분 분량 (지금 기준 🪙${fmt(goldBonus())})`));
    const energyAd = this.adButton('energy_refill', `에너지 +${ENERGY_AD_AMOUNT}`, () => {
      this.game.state.energy += ENERGY_AD_AMOUNT;
      return `🔋 +${ENERGY_AD_AMOUNT} 충전!`;
    });

    const productCard = (id: (typeof PRODUCTS)[number]['id']) => {
      const def = PRODUCTS.find((p) => p.id === id)!;
      const owned = isOwned(st, id);
      const desc = h('div.desc');
      this.updaters.push(() => (desc.textContent = productDesc(this.game.state, id)));
      const buy = h('button.btn.primary.buy', {
        textContent: owned ? '보유 중' : this.game.priceOf(id),
        disabled: owned,
        onclick: async () => {
          buy.disabled = true;
          await this.game.buy(id);
          buy.disabled = isOwned(this.game.state, id);
        },
      });
      return h(`div.card.row.product${owned ? '.owned' : ''}`, {}, [
        h('div.product-icon', { textContent: def.icon }),
        h('div.grow', {}, [h('div.title', {}, [def.name, ...(def.badge && !owned ? [h('span.badge', { textContent: def.badge })] : [])]), desc]),
        buy,
      ]);
    };

    const dev = this.game.billing.kind === 'dev' || this.game.ads.kind === 'dev';
    return h('section', {}, [
      ...(dev ? [h('div.dev-banner', { textContent: '🧪 개발 모드: 광고·결제가 가짜로 동작합니다 (실제 돈 안 나감)' })] : []),
      h('h3', { textContent: '무료 보상 (광고)' }),
      h('div.card', {}, [goldAdDesc, goldAd, energyAd]),
      h('h3', { textContent: '패키지 · 영구 상품' }),
      h('div.list', {}, PRODUCTS.filter((p) => p.kind === 'permanent').map((p) => productCard(p.id))),
      h('h3', { textContent: '골드 · 에너지' }),
      h('div.list', {}, PRODUCTS.filter((p) => p.kind === 'consumable').map((p) => productCard(p.id))),
      h('button.btn', { textContent: '🔄 구매 복원', onclick: () => void this.game.restorePurchases(false) }),
      h('div.desc.center', { textContent: '결제는 Google Play를 통해 안전하게 처리됩니다. 영구 상품은 같은 Google 계정으로 재설치하면 복원됩니다.' }),
    ]);
  }

  // ---------------- 커리어 / 은퇴 ----------------
  private careerView(): HTMLElement {
    const stats = h('div.card');
    const retireInfo = h('div.desc');
    const retireBtn = h('button.btn.danger.big', {
      textContent: '은퇴하고 레전드로 재시작',
      onclick: () =>
        modal('은퇴하시겠습니까?', [`레거시 포인트 ${legacyGain(this.game.state)}을(를) 얻고 커리어를 처음부터 다시 시작합니다.`, h('br'), '레거시 포인트는 모든 능력과 수익을 영구적으로 올려줍니다.'], [
          { label: '취소' },
          { label: '은퇴', primary: true, onClick: () => this.game.retire() },
        ]),
    });
    const leagues = h('div.list');
    this.updaters.push(() => {
      const s = this.game.state;
      stats.replaceChildren(
        ...[
          ['선수', s.playerName],
          ['총 경기', `${s.totals.matches}전 ${s.totals.wins}승`],
          ['총 탭', fmt(s.totals.taps)],
          ['은퇴 횟수', `${s.totals.retirements}회`],
          ['레거시 포인트', `${s.legacy} (보너스 +${s.legacy * 10}%)`],
        ].map(([k, v]) => h('div.kv', {}, [h('span', { textContent: k }), h('strong', { textContent: v })])),
      );
      retireInfo.textContent =
        s.league < RETIRE_MIN_LEAGUE
          ? `${LEAGUES[RETIRE_MIN_LEAGUE].name}부터 은퇴할 수 있습니다.`
          : `지금 은퇴 시 레거시 +${legacyGain(s)}`;
      retireBtn.disabled = !canRetire(s);
      leagues.replaceChildren(
        ...LEAGUES.map((L, i) =>
          h(`div.card.row${i === s.league ? '.current' : i < s.league ? '.done' : '.locked'}`, {}, [
            h('div.stat-icon', { textContent: i <= s.league ? L.icon : '🔒' }),
            h('div.grow', { textContent: L.name }),
            h('div.desc', { textContent: i < s.league ? '완료' : i === s.league ? '진행 중' : '' }),
          ]),
        ),
      );
    });
    return h('section', {}, [
      h('h3', { textContent: '커리어' }),
      stats,
      h('h3', { textContent: '리그 로드맵' }),
      leagues,
      h('h3', { textContent: '은퇴 (환생)' }),
      retireInfo,
      retireBtn,
    ]);
  }

  // ---------------- 설정 ----------------
  private settingsView(): HTMLElement {
    const s = this.game.state;
    const name = h('input.text', { value: s.playerName, maxLength: 12, onchange: (e: Event) => (s.playerName = (e.target as HTMLInputElement).value.trim() || '루키') });
    const sound = h('input', { type: 'checkbox', checked: s.settings.sound, onchange: (e: Event) => (s.settings.sound = (e.target as HTMLInputElement).checked) });
    const vib = h('input', { type: 'checkbox', checked: s.settings.vibration, onchange: (e: Event) => (s.settings.vibration = (e.target as HTMLInputElement).checked) });
    const offsetLabel = h('strong');
    const showOffset = () => (offsetLabel.textContent = `${s.settings.rhythmOffsetMs > 0 ? '+' : ''}${s.settings.rhythmOffsetMs}ms`);
    const offset = h('input.range', {
      type: 'range',
      min: '-200',
      max: '200',
      step: '10',
      value: String(s.settings.rhythmOffsetMs),
      oninput: (e: Event) => {
        s.settings.rhythmOffsetMs = Number((e.target as HTMLInputElement).value);
        showOffset();
      },
    });
    showOffset();
    return h('section', {}, [
      h('h3', { textContent: '설정' }),
      h('div.card', {}, [
        h('label.kv', {}, ['선수 이름', name]),
        h('label.kv', {}, ['사운드', sound]),
        h('label.kv', {}, ['진동', vib]),
        h('div.kv', {}, ['리듬 판정 보정', offsetLabel]),
        offset,
        h('div.desc', { textContent: '탭이 자꾸 늦게(SLOW) 판정되면 + 쪽으로, 빠르면 - 쪽으로 옮기세요. 블루투스 이어폰은 보통 +.' }),
      ]),
      ...(this.game.ads.privacyOptionsRequired
        ? [h('button.btn', { textContent: '🔒 광고 개인정보 설정', onclick: () => void this.game.ads.showPrivacyOptions() })]
        : []),
      h('button.btn', { textContent: '💾 지금 저장', onclick: () => this.game.saveNow(true) }),
      h('button.btn.danger', {
        textContent: '데이터 초기화',
        onclick: () => modal('정말 초기화할까요?', ['모든 진행 상황이 삭제되며 되돌릴 수 없습니다.'], [{ label: '취소' }, { label: '초기화', primary: true, onClick: () => this.game.hardReset() }]),
      }),
      h('div.desc.center', { textContent: 'v0.1.0' }),
    ]);
  }
}
