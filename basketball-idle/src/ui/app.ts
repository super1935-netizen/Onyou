import type { Game } from '../game';
import { formatDuration, formatNumber as fmt } from '../core/format';
import { LEAGUES } from '../data/leagues';
import { STATS } from '../data/stats';
import { incomePerSecond, maxEnergy, energyRegenMs, playerPower, tapValue, upgradeCost } from '../systems/economy';
import { MATCH_ENERGY_COST, opponentPower, winProbability } from '../systems/match';
import { canRetire, legacyGain, RETIRE_MIN_LEAGUE } from '../systems/prestige';
import { floatText, h, modal } from './dom';
import { CourtScene } from '../render/court';
import { playerLook } from '../render/player';
import { fitCanvas } from '../render/util';
import { DIFFICULTIES, MINIGAMES, MINIGAME_ENERGY_COST } from '../systems/minigame';

type TabId = 'train' | 'match' | 'career' | 'settings';
const TABS: { id: TabId; label: string; icon: string }[] = [
  { id: 'train', label: '훈련', icon: '🏋️' },
  { id: 'match', label: '경기', icon: '🏟️' },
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
    this.headerUpdate = () => {
      const s = this.game.state;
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
    court.prepend(league);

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
    const view = { train: () => this.trainView(), match: () => this.matchView(), career: () => this.careerView(), settings: () => this.settingsView() }[id]();
    this.content.replaceChildren(view);
    this.update();
  }

  update(): void {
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
      h('label.toggle', {}, [auto, ' 에너지가 차면 자동 경기']),
      h('h3', { textContent: '최근 경기' }),
      history,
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
      h('button.btn', { textContent: '💾 지금 저장', onclick: () => this.game.saveNow(true) }),
      h('button.btn.danger', {
        textContent: '데이터 초기화',
        onclick: () => modal('정말 초기화할까요?', ['모든 진행 상황이 삭제되며 되돌릴 수 없습니다.'], [{ label: '취소' }, { label: '초기화', primary: true, onClick: () => this.game.hardReset() }]),
      }),
      h('div.desc.center', { textContent: 'v0.1.0' }),
    ]);
  }
}
