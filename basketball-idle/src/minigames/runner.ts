import type { Game } from '../game';
import { formatNumber as fmt } from '../core/format';
import { getStat } from '../data/stats';
import { playerLook } from '../render/player';
import { clamp, fitCanvas } from '../render/util';
import { DIFFICULTIES, MINIGAME_BARS, MINIGAME_ENERGY_COST, type Difficulty, type MinigameDef } from '../systems/minigame';
import { generateChart, RhythmSession, type Grade, type Judgment } from '../systems/rhythm';
import { h, toast } from '../ui/dom';
import { BeatAudio } from './audio';
import { DribbleMode, PassMode, ReboundMode, ShootMode, StealMode, type MinigameMode, type ModeSetup } from './modes';

const COUNT_IN = 4;
const JUDGE_STYLE: Record<Judgment, { text: string; color: string }> = {
  perfect: { text: 'PERFECT', color: '#ffd54f' },
  great: { text: 'GREAT', color: '#4fc3f7' },
  good: { text: 'GOOD', color: '#81c784' },
  miss: { text: 'MISS', color: '#ef5350' },
};
const GRADE_COLOR: Record<Grade, string> = { S: '#ffd54f', A: '#4fc3f7', B: '#81c784', C: '#bdbdbd', D: '#ef5350' };

let lastDifficulty: Difficulty = 'easy';

/** 미니게임 전체 화면: 시작 안내 → 플레이 → 결과 */
export function openMinigame(game: Game, def: MinigameDef): void {
  const overlay = h('div.mg-overlay');
  document.body.append(overlay);
  game.setOverlayOpen(true);
  const close = () => {
    overlay.remove();
    game.setOverlayOpen(false);
  };
  showIntro(game, def, overlay, close);
}

function showIntro(game: Game, def: MinigameDef, overlay: HTMLElement, close: () => void): void {
  const rec = game.state.minigames[def.id];
  const stat = getStat(def.stat);
  const diffBtns = (Object.keys(DIFFICULTIES) as Difficulty[]).map((d) =>
    h(`button.seg${d === lastDifficulty ? '.active' : ''}`, {
      textContent: DIFFICULTIES[d].name,
      onclick: (e: Event) => {
        lastDifficulty = d;
        diffBtns.forEach((b) => b.classList.remove('active'));
        (e.currentTarget as HTMLElement).classList.add('active');
        rewardInfo.textContent = rewardText();
      },
    }),
  );
  const rewardText = () => {
    const m = DIFFICULTIES[lastDifficulty].mult;
    return `S등급 ${stat.icon} ${stat.name} +${Math.round(3 * m)}  ·  A등급 +${Math.round(2 * m)}  ·  B등급 +${Math.round(1 * m)}`;
  };
  const rewardInfo = h('div.desc', { textContent: rewardText() });
  const startBtn = h('button.btn.primary.big', {
    textContent: `훈련 시작 (🔋${MINIGAME_ENERGY_COST})`,
    onclick: () => {
      if (!game.spendEnergy(MINIGAME_ENERGY_COST)) {
        toast('에너지가 부족합니다');
        return;
      }
      void play(game, def, lastDifficulty, overlay, close);
    },
  });
  startBtn.disabled = game.state.energy < MINIGAME_ENERGY_COST;

  overlay.replaceChildren(
    h('div.mg-intro', {}, [
      h('div.mg-icon', { textContent: def.icon }),
      h('h2', { textContent: def.name }),
      h('div.desc', { textContent: def.desc }),
      h('div.card.mg-howto', { textContent: def.howTo }),
      h('div.seg-group', {}, diffBtns),
      rewardInfo,
      h('div.desc', { textContent: rec.plays ? `최고 기록: ${rec.best ?? '-'}등급 · ${fmt(rec.bestScore)}점 · ${rec.plays}회 플레이` : '첫 도전!' }),
      h('div.desc', { textContent: `🔋 에너지 ${game.state.energy}` }),
      startBtn,
      h('button.btn', { textContent: '닫기', onclick: close }),
      h('div.desc.small', { textContent: '🎧 소리를 켜면 박자를 맞추기 훨씬 쉬워요. 판정이 어긋나면 설정 > 리듬 판정 보정을 조절하세요.' }),
    ]),
  );
}

async function play(game: Game, def: MinigameDef, diff: Difficulty, overlay: HTMLElement, close: () => void): Promise<void> {
  // 오디오는 탭 이벤트 안에서 생성해야 재생이 허용된다
  const audio = new BeatAudio(!game.state.settings.sound);
  await Promise.race([audio.resume(), new Promise((r) => setTimeout(r, 400))]);
  const D = DIFFICULTIES[diff];
  const seed = Math.floor(Math.random() * 1e9);
  const notes = generateChart({ bpm: D.bpm, bars: MINIGAME_BARS, density: Math.min(D.density, def.maxDensity), lanes: def.lanes, seed, countIn: COUNT_IN });
  const beat = 60 / D.bpm;
  const totalBeats = COUNT_IN + MINIGAME_BARS * 4 + 1;
  const setup: ModeSetup = { notes, beat, countIn: COUNT_IN, totalBeats, look: playerLook(game.state.league) };
  const MODES: Record<MinigameDef['id'], new (s: ModeSetup) => MinigameMode> = { shoot: ShootMode, steal: StealMode, pass: PassMode, dribble: DribbleMode, rebound: ReboundMode };
  const mode = new MODES[def.id](setup);
  const session = new RhythmSession(notes);

  const canvas = h('canvas.mg-canvas');
  const quit = h('button.mg-quit', { textContent: '✕' });
  overlay.replaceChildren(canvas, quit);
  let { ctx, w, h: H, dpr } = fitCanvas(canvas);
  mode.resize(w, H, dpr);
  const onResize = () => {
    ({ ctx, w, h: H, dpr } = fitCanvas(canvas));
    mode.resize(w, H, dpr);
  };
  window.addEventListener('resize', onResize);

  // 시계: 오디오가 동작하면 오디오 시간, 아니면 performance 시간
  // 시계: 오디오가 동작하면 오디오 시간(가장 정확), 아니면 performance 시간. 시작 시 한 번만 결정.
  const useAudio = audio.ctx.state === 'running';
  const perf0 = performance.now() / 1000;
  const clockNow = () => (useAudio ? audio.now : performance.now() / 1000 - perf0);
  if (useAudio) audio.prepareSong(D.bpm, totalBeats, COUNT_IN, notes, seed);
  mode.draw(ctx, -1); // 배경 캐시 등 무거운 첫 그리기를 시작 전에 끝냄
  const startAt = clockNow() + 0.5;
  if (useAudio) audio.start(startAt);
  const offset = game.state.settings.rhythmOffsetMs / 1000;
  const latency = useAudio ? audio.latency : 0;
  const songTime = () => clockNow() - startAt - latency;

  const popups: { text: string; color: string; x: number; y: number; t0: number }[] = [];
  const popup = (j: Judgment, n: { t: number; lane: number }, t: number) => {
    const p = mode.popupAt(n);
    popups.push({ ...JUDGE_STYLE[j], x: p.x, y: p.y, t0: t });
    if (popups.length > 4) popups.shift();
  };

  const lastT = notes[notes.length - 1].t;
  let raf = 0;
  let ended = false;

  const frame = () => {
    const t = songTime();
    if (useAudio) audio.pump();
    for (const n of session.update(t - offset)) {
      mode.onJudge(n, 'miss', t);
      popup('miss', n, t);
    }
    mode.draw(ctx, t);
    drawHud(ctx, w, H, t, beat, session, lastT, popups);
    if (t > lastT + 1.3) return finish();
    raf = requestAnimationFrame(frame);
  };

  const onPointer = (e: PointerEvent) => {
    e.preventDefault();
    const t = songTime();
    const rect = canvas.getBoundingClientRect();
    const lane = mode.laneAt(e.clientX - rect.left, e.clientY - rect.top);
    mode.onTap(lane, t);
    const r = session.hit(t - offset, lane);
    if (!r) return;
    mode.onJudge(r.note, r.judgment, t);
    popup(r.judgment, r.note, t);
    audio.hitSfx(r.judgment);
    if (game.state.settings.vibration && r.judgment === 'perfect') navigator.vibrate?.(12);
  };
  canvas.addEventListener('pointerdown', onPointer);

  const cleanup = () => {
    ended = true;
    cancelAnimationFrame(raf);
    window.removeEventListener('resize', onResize);
    document.removeEventListener('visibilitychange', onHidden);
    setTimeout(() => audio.close(), 400);
  };
  // 앱이 백그라운드로 가면 중단하고 에너지 환불
  const onHidden = () => {
    if (!document.hidden || ended) return;
    cleanup();
    game.spendEnergy(-MINIGAME_ENERGY_COST);
    showIntro(game, def, overlay, close);
    toast('훈련이 중단되어 에너지를 돌려드렸어요');
  };
  document.addEventListener('visibilitychange', onHidden);
  quit.addEventListener('click', () => {
    cleanup();
    showIntro(game, def, overlay, close);
  });

  const finish = () => {
    cleanup();
    const res = game.finishMinigame(def, diff, session);
    showResult(game, def, overlay, close, session, res);
  };

  if (import.meta.env.DEV || location.search.includes('debug')) {
    (window as unknown as Record<string, unknown>).__mg = { session, songTime, offset, notes, lanes: def.lanes };
  }
  raf = requestAnimationFrame(frame);
}

function drawHud(
  ctx: CanvasRenderingContext2D,
  w: number,
  H: number,
  t: number,
  beat: number,
  s: RhythmSession,
  lastT: number,
  popups: { text: string; color: string; x: number; y: number; t0: number }[],
): void {
  // 진행 바
  ctx.fillStyle = 'rgba(0,0,0,0.4)';
  ctx.fillRect(0, 0, w, 4);
  ctx.fillStyle = '#ffb35c';
  ctx.fillRect(0, 0, w * clamp(t / (lastT + 0.5), 0, 1), 4);

  ctx.textAlign = 'right';
  ctx.textBaseline = 'top';
  ctx.font = '900 20px sans-serif';
  ctx.fillStyle = '#fff';
  ctx.shadowColor = 'rgba(0,0,0,0.8)';
  ctx.shadowBlur = 4;
  ctx.fillText(s.score.toLocaleString(), w - 12, 14);
  ctx.textAlign = 'center';
  if (s.combo >= 3) {
    ctx.font = '900 30px sans-serif';
    ctx.fillStyle = '#ffb35c';
    ctx.fillText(`${s.combo}`, w / 2, 12);
    ctx.font = '700 11px sans-serif';
    ctx.fillStyle = '#fff';
    ctx.fillText('COMBO', w / 2, 44);
  }

  // 카운트인 3, 2, 1, GO
  const ci = Math.floor(t / beat);
  if (t > -0.2 && ci < COUNT_IN) {
    const label = ci < 0 ? '' : ci === COUNT_IN - 1 ? 'GO!' : `${COUNT_IN - 1 - ci}`;
    const k = 1 - (((t / beat) % 1) + 1) % 1;
    ctx.font = `900 ${Math.round(56 + k * 24)}px sans-serif`;
    ctx.fillStyle = `rgba(255,255,255,${0.4 + k * 0.6})`;
    ctx.textBaseline = 'middle';
    ctx.fillText(label, w / 2, H * 0.42);
  }

  // 판정 글자
  for (const p of popups) {
    const u = (t - p.t0) / 0.6;
    if (u < 0 || u > 1) continue;
    const scale = u < 0.15 ? 0.7 + (u / 0.15) * 0.5 : 1.2 - Math.min(0.2, (u - 0.15) * 0.6);
    ctx.save();
    ctx.globalAlpha = 1 - Math.max(0, u - 0.6) / 0.4;
    ctx.translate(p.x, p.y - u * 18);
    ctx.scale(scale, scale);
    ctx.font = '900 26px sans-serif';
    ctx.textBaseline = 'middle';
    ctx.lineWidth = 5;
    ctx.strokeStyle = 'rgba(0,0,0,0.75)';
    ctx.strokeText(p.text, 0, 0);
    ctx.fillStyle = p.color;
    ctx.fillText(p.text, 0, 0);
    ctx.restore();
  }
  ctx.shadowBlur = 0;
}

function showResult(
  game: Game,
  def: MinigameDef,
  overlay: HTMLElement,
  close: () => void,
  s: RhythmSession,
  res: { levels: number; gold: number; newBest: boolean },
): void {
  const stat = getStat(def.stat);
  const g = s.grade;
  const rewardLine = h('div', { textContent: res.levels > 0 ? `${stat.icon} ${stat.name} +${res.levels} 레벨` : `${stat.icon} ${stat.name} 레벨업 실패 (B등급 이상 필요)` });
  const goldLine = h('div', { textContent: `🪙 +${fmt(res.gold)}` });
  const doubleBtn = h('button.btn.ad', {
    textContent: `${game.state.purchases.removeAds ? '🎁' : '📺'} 광고 보고 보상 2배`,
    onclick: async () => {
      doubleBtn.disabled = true;
      if (await game.watchAd('minigame_double')) {
        game.applyMinigameReward(def, res);
        rewardLine.textContent = res.levels > 0 ? `${stat.icon} ${stat.name} +${res.levels * 2} 레벨 (2배!)` : rewardLine.textContent;
        goldLine.textContent = `🪙 +${fmt(res.gold * 2)} (2배!)`;
        doubleBtn.remove();
      } else doubleBtn.disabled = false;
    },
  });
  const again = h('button.btn.primary.big', { textContent: `다시 하기 (🔋${MINIGAME_ENERGY_COST})`, onclick: () => showIntro(game, def, overlay, close) });
  overlay.replaceChildren(
    h('div.mg-intro.mg-result', {}, [
      h('div.desc', { textContent: def.name }),
      h('div.grade', { textContent: g, style: `color:${GRADE_COLOR[g]}` }),
      res.newBest ? h('div.new-best', { textContent: '🎉 최고 기록!' }) : h('span'),
      h('div.card', {}, [
        ...(
          [
            ['점수', s.score.toLocaleString()],
            ['정확도', `${(s.accuracy * 100).toFixed(1)}%`],
            ['최대 콤보', `${s.maxCombo}`],
          ] as const
        ).map(([k, v]) => h('div.kv', {}, [h('span', { textContent: k }), h('strong', { textContent: v })])),
        h(
          'div.judge-row',
          {},
          (['perfect', 'great', 'good', 'miss'] as const).map((j) =>
            h('div.judge-chip', { style: `color:${JUDGE_STYLE[j].color}` }, [h('small', { textContent: JUDGE_STYLE[j].text }), h('strong', { textContent: String(s.counts[j]) })]),
          ),
        ),
      ]),
      h('div.card.reward', {}, [
        h('div.title', { textContent: '훈련 보상' }),
        rewardLine,
        goldLine,
      ]),
      ...(res.gold > 0 && game.adsLeft('minigame_double') > 0 ? [doubleBtn] : []),
      again,
      h('button.btn', { textContent: '나가기', onclick: close }),
    ]),
  );
}
