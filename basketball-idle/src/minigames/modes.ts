import { drawBall, drawBallShadow } from '../render/ball';
import { CourtScene, drawLedBoard, renderArena, type ShotKind } from '../render/court';
import { drawPlayer, lerpPose, POSES, RIVAL_LOOK, type Look } from '../render/player';
import { clamp, easeInOut, easeOut, lerp, withAlpha, type Vec } from '../render/util';
import type { Judgment, Note } from '../systems/rhythm';

export interface ModeSetup {
  notes: Note[];
  beat: number;
  countIn: number;
  totalBeats: number;
  look: Look;
}

/** 미니게임 모드 공통 인터페이스 */
export interface MinigameMode {
  resize(w: number, h: number, dpr: number): void;
  /** 터치 위치 → 레인 */
  laneAt(x: number, y: number): number;
  draw(ctx: CanvasRenderingContext2D, t: number): void;
  /** 판정 발생 (탭 성공 또는 놓침) */
  onJudge(note: Note, j: Judgment, t: number): void;
  /** 빈 탭(노트 없음)에도 반응 */
  onTap(lane: number, t: number): void;
  /** 판정 글자 띄울 위치 */
  popupAt(note: Note): Vec;
}

const LANE_COLORS = ['#4fc3f7', '#ffd54f', '#ff7043'];

function star(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, color: string, alpha: number): void {
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.fillStyle = color;
  ctx.beginPath();
  for (let i = 0; i < 10; i++) {
    const a = (i * Math.PI) / 5 - Math.PI / 2;
    const rr = i % 2 ? r * 0.45 : r;
    ctx.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr);
  }
  ctx.fill();
  ctx.restore();
}

/** 판정 성공 시 터지는 별 파티클 */
class Bursts {
  private list: { x: number; y: number; t0: number; color: string; n: number }[] = [];
  add(x: number, y: number, t: number, color: string, n = 8): void {
    this.list.push({ x, y, t0: t, color, n });
  }
  draw(ctx: CanvasRenderingContext2D, t: number, size: number): void {
    this.list = this.list.filter((b) => t - b.t0 < 0.5);
    for (const b of this.list) {
      const u = (t - b.t0) / 0.5;
      for (let i = 0; i < b.n; i++) {
        const a = (i / b.n) * Math.PI * 2 + b.t0;
        const d = easeOut(u) * size * 2.2;
        star(ctx, b.x + Math.cos(a) * d, b.y + Math.sin(a) * d, size * 0.28 * (1 - u), b.color, 1 - u);
      }
      ctx.strokeStyle = withAlpha(b.color, 1 - u);
      ctx.lineWidth = 3 * (1 - u);
      ctx.beginPath();
      ctx.arc(b.x, b.y, size * (0.6 + u * 1.6), 0, Math.PI * 2);
      ctx.stroke();
    }
  }
}

const SHOT_FOR: Record<Judgment, ShotKind> = { perfect: 'swish', great: 'rim', good: 'bank', miss: 'miss' };

// ═══════════════════════ 1) 리듬 슛 연습 ═══════════════════════

export class ShootMode implements MinigameMode {
  private scene = new CourtScene();
  private w = 0;
  private h = 0;
  private sceneH = 0;
  private hitX = 0;
  private trackY = 0;
  private bursts = new Bursts();
  private pressT = -9;

  constructor(private s: ModeSetup) {
    this.scene.dribblePeriod = s.beat;
    this.scene.setLook(s.look);
  }

  resize(w: number, h: number, dpr: number): void {
    this.w = w;
    this.h = h;
    this.sceneH = Math.round(h * 0.64);
    this.scene.resize(w, this.sceneH, dpr);
    this.hitX = w * 0.18;
    this.trackY = this.sceneH + (h - this.sceneH) * 0.42;
  }

  laneAt(): number {
    return 0;
  }

  private approach(): number {
    return Math.max(1.1, this.s.beat * 2.2);
  }

  private noteX(n: Note, t: number): number {
    return this.hitX + ((n.t - t) / this.approach()) * (this.w * 0.95 - this.hitX);
  }

  draw(ctx: CanvasRenderingContext2D, t: number): void {
    const { w, h, sceneH, hitX, trackY } = this;
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, 0, w, sceneH);
    ctx.clip();
    this.scene.draw(ctx, t);
    ctx.restore();

    // 하단 리듬 트랙 패널
    const pg = ctx.createLinearGradient(0, sceneH, 0, h);
    pg.addColorStop(0, '#141a28');
    pg.addColorStop(1, '#0a0d15');
    ctx.fillStyle = pg;
    ctx.fillRect(0, sceneH, w, h - sceneH);
    ctx.fillStyle = 'rgba(255,179,92,0.5)';
    ctx.fillRect(0, sceneH, w, 2);

    const r = Math.min(22, (h - sceneH) * 0.16);
    // 트랙
    ctx.fillStyle = 'rgba(255,255,255,0.06)';
    ctx.fillRect(0, trackY - r * 1.5, w, r * 3);
    // 박자선
    const beat = this.s.beat;
    const first = Math.floor((t - 0.5) / beat);
    for (let b = first; b < first + 12; b++) {
      const bt = b * beat;
      const x = this.noteX({ t: bt, lane: 0 }, t);
      if (x < 0 || x > w) continue;
      ctx.fillStyle = b % 4 === 0 ? 'rgba(255,255,255,0.28)' : 'rgba(255,255,255,0.1)';
      ctx.fillRect(x - 1, trackY - r * 1.5, 2, r * 3);
    }
    // 판정 링 (박자마다 맥동)
    const pulse = 1 - (((t / beat) % 1) + 1) % 1;
    const pressed = clamp(1 - (t - this.pressT) / 0.15, 0, 1);
    ctx.strokeStyle = `rgba(255,213,79,${0.6 + pulse * 0.4})`;
    ctx.lineWidth = 3 + pressed * 3;
    ctx.beginPath();
    ctx.arc(hitX, trackY, r * (1.25 + pulse * 0.12), 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = `rgba(255,213,79,${0.12 + pressed * 0.3})`;
    ctx.fill();

    // 노트 (공)
    for (const n of this.s.notes) {
      const x = this.noteX(n, t);
      if (x > w + r || x < -r) continue;
      if (n.judged && n.judged !== 'miss') continue;
      const alpha = n.judged === 'miss' ? 0.35 : 1;
      drawBall(ctx, x, trackY, r, -(t - n.t) * 4, alpha);
    }
    this.bursts.draw(ctx, t, r);

    ctx.fillStyle = 'rgba(255,255,255,0.45)';
    ctx.font = `700 ${Math.round(r * 0.6)}px sans-serif`;
    ctx.textAlign = 'center';
    ctx.fillText('어디든 탭!', w / 2, h - r * 0.8);
  }

  onTap(_lane: number, t: number): void {
    this.pressT = t;
  }

  onJudge(_n: Note, j: Judgment, t: number): void {
    this.scene.shoot(t, SHOT_FOR[j], 0.03);
    if (j !== 'miss') this.bursts.add(this.hitX, this.trackY, t, j === 'perfect' ? '#ffd54f' : '#4fc3f7');
  }

  popupAt(): Vec {
    return { x: this.w * 0.5, y: this.sceneH * 0.3 };
  }
}

// ═══════════════════════ 2) 스틸 훈련 ═══════════════════════

export class StealMode implements MinigameMode {
  private w = 0;
  private h = 0;
  private dpr = 1;
  private bg?: HTMLCanvasElement;
  private floorY = 0;
  private ph = 0;
  private bounces: number[] = [];
  private stealT = -9;
  private missT = -9;
  private bursts = new Bursts();
  private bouncePt: Vec = { x: 0, y: 0 };

  constructor(private s: ModeSetup) {
    // 상대 드리블: 매 박자 + 모든 노트 시각에 공이 바닥에 닿는다
    const set = new Set<number>();
    for (let b = 0; b <= s.totalBeats + 2; b++) set.add(Math.round(b * s.beat * 1000));
    for (const n of s.notes) set.add(Math.round(n.t * 1000));
    const arr = [...set].sort((a, b) => a - b).map((v) => v / 1000);
    this.bounces = arr.filter((v, i) => i === 0 || v - arr[i - 1] > s.beat * 0.3);
  }

  resize(w: number, h: number, dpr: number): void {
    this.w = w;
    this.h = h;
    this.dpr = dpr;
    this.floorY = h * 0.8;
    this.ph = Math.min(h * 0.4, w * 0.48);
    this.bg = undefined;
  }

  laneAt(): number {
    return 0;
  }

  private approach(): number {
    return Math.max(0.8, this.s.beat * 1.6);
  }

  draw(ctx: CanvasRenderingContext2D, t: number): void {
    const { w, h, floorY, ph } = this;
    const m = ph / 1.95;
    if (!this.bg) this.bg = renderArena(w, h, this.dpr, { floorTop: 0.5, teamColor: this.s.look.jersey, meter: m, floorY });
    ctx.drawImage(this.bg, 0, 0, w, h);
    drawLedBoard(ctx, w, h * 0.5 - h * 0.045, h * 0.045, t, '#ff7043');

    // 현재 드리블 구간
    let i = 0;
    while (i < this.bounces.length - 2 && this.bounces[i + 1] <= t) i++;
    const b0 = this.bounces[i];
    const b1 = this.bounces[i + 1] ?? b0 + this.s.beat;
    const u = clamp((t - b0) / (b1 - b0), 0, 1);
    const height = Math.sin(Math.PI * u);

    // 공격수 (빨간 유니폼, 왼쪽을 봄)
    const atkX = w * 0.68;
    const flinch = clamp(1 - (t - this.stealT) / 0.3, 0, 1);
    const atkPose = lerpPose(POSES.dribbleLow, POSES.dribbleHigh, height);
    atkPose.lean -= flinch * 0.35;
    const aj = drawPlayer(ctx, atkPose, atkX + flinch * m * 0.2, floorY, ph, RIVAL_LOOK, -1);

    // 수비수 (내 선수)
    const tau = t - this.stealT;
    let defPose = lerpPose(POSES.defense, { ...POSES.defense, legN: [0.65, 0.95], legF: [-0.5, 0.2] }, 0.5 + 0.5 * Math.sin((t / this.s.beat) * Math.PI));
    let slide = 0;
    if (tau >= 0 && tau < 0.4) {
      const k = tau < 0.1 ? easeInOut(tau / 0.1) : 1 - easeInOut((tau - 0.1) / 0.3);
      defPose = lerpPose(defPose, POSES.stealReach, k);
      slide = k * m * 0.35;
    }
    drawPlayer(ctx, defPose, w * 0.3 + slide, floorY, ph * 1.02, this.s.look, 1);

    // 공
    const r = m * 0.12;
    const bx = aj.handN.x - r * 0.25;
    const top = aj.handN.y + r * 0.9;
    const by = lerp(floorY - r, top, height);
    this.bouncePt = { x: bx, y: floorY - r };
    drawBallShadow(ctx, bx, floorY, r, floorY - r - by);
    drawBall(ctx, bx, by, r, -t * 5);
    if (flinch > 0) {
      ctx.fillStyle = `rgba(255,255,200,${flinch * 0.8})`;
      ctx.beginPath();
      ctx.arc(bx, by, r * 1.15, 0, Math.PI * 2);
      ctx.fill();
    }

    // 접근 원: 노트 시각에 안쪽 링과 겹침
    const A = this.approach();
    const target = r * 1.5;
    let showTarget = false;
    for (const n of this.s.notes) {
      if (n.judged) continue;
      const dt = n.t - t;
      if (dt > A || dt < -0.15) continue;
      showTarget = true;
      const rr = target + Math.max(0, dt / A) * r * 6;
      const a = clamp(1 - dt / A, 0.15, 1);
      ctx.strokeStyle = `rgba(255,213,79,${a})`;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.ellipse(bx, floorY - r * 0.2, rr, rr * 0.45, 0, 0, Math.PI * 2);
      ctx.stroke();
    }
    if (showTarget) {
      ctx.strokeStyle = 'rgba(255,255,255,0.9)';
      ctx.lineWidth = 2;
      ctx.setLineDash([4, 3]);
      ctx.beginPath();
      ctx.ellipse(bx, floorY - r * 0.2, target, target * 0.45, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);
    }

    // 놓쳤을 때 X
    const mk = clamp(1 - (t - this.missT) / 0.4, 0, 1);
    if (mk > 0) {
      ctx.strokeStyle = `rgba(239,83,80,${mk})`;
      ctx.lineWidth = 4;
      const s = r * 1.2;
      ctx.beginPath();
      ctx.moveTo(bx - s, floorY - r - s);
      ctx.lineTo(bx + s, floorY - r + s);
      ctx.moveTo(bx + s, floorY - r - s);
      ctx.lineTo(bx - s, floorY - r + s);
      ctx.stroke();
    }
    this.bursts.draw(ctx, t, r * 1.6);

    ctx.fillStyle = 'rgba(255,255,255,0.55)';
    ctx.font = `700 ${Math.round(h * 0.022)}px sans-serif`;
    ctx.textAlign = 'center';
    ctx.fillText('원이 겹칠 때 탭해서 스틸!', w / 2, h * 0.95);
  }

  onTap(): void {}

  onJudge(_n: Note, j: Judgment, t: number): void {
    if (j === 'miss') {
      this.missT = t;
      return;
    }
    this.stealT = t;
    this.bursts.add(this.bouncePt.x, this.bouncePt.y, t, j === 'perfect' ? '#ffd54f' : '#4fc3f7', 10);
  }

  popupAt(): Vec {
    return { x: this.w * 0.5, y: this.h * 0.3 };
  }
}

// ═══════════════════════ 3) 원터치 패스 ═══════════════════════

export class PassMode implements MinigameMode {
  private w = 0;
  private h = 0;
  private dpr = 1;
  private bg?: HTMLCanvasElement;
  private y0 = 0;
  private y1 = 0;
  private pressT = [-9, -9, -9];
  private catchT = [-9, -9, -9];
  private returns: { lane: number; t0: number }[] = [];
  private bursts = new Bursts();
  private mates: Look[];

  constructor(private s: ModeSetup) {
    this.mates = ['11', '23', '4'].map((number) => ({ ...s.look, number, sleeve: undefined, headband: undefined }));
    this.mates[1].skin = '#8d5524';
    this.mates[2].skin = '#f1c27d';
    this.mates[2].hair = '#6b3e1e';
  }

  resize(w: number, h: number, dpr: number): void {
    this.w = w;
    this.h = h;
    this.dpr = dpr;
    this.y0 = h * 0.56;
    this.y1 = h * 0.86;
    this.bg = undefined;
  }

  laneAt(x: number): number {
    return clamp(Math.floor((x / this.w) * 3), 0, 2);
  }

  private approach(): number {
    return Math.max(1.0, this.s.beat * 2.2);
  }

  /** 깊이 d(0=먼 쪽 동료, 1=판정선)에서 레인 중심 */
  private lanePos(lane: number, d: number): Vec {
    const spread = lerp(this.w * 0.24, this.w * 0.32, d);
    return { x: this.w / 2 + (lane - 1) * spread, y: lerp(this.y0, this.y1, d) };
  }

  draw(ctx: CanvasRenderingContext2D, t: number): void {
    const { w, h } = this;
    const ph = h * 0.19;
    const m = ph / 1.95;
    if (!this.bg) this.bg = renderArena(w, h, this.dpr, { floorTop: 0.34, teamColor: this.s.look.jersey, meter: m, floorY: this.y0 });
    ctx.drawImage(this.bg, 0, 0, w, h);
    drawLedBoard(ctx, w, h * 0.34 - h * 0.04, h * 0.04, t, '#4fc3f7');

    // 레인 (원근 하이웨이)
    for (let l = 0; l < 3; l++) {
      const hw = (d: number) => lerp(w * 0.05, w * 0.13, d);
      const a = this.lanePos(l, 0);
      const b = this.lanePos(l, 1.25);
      const pressed = clamp(1 - (t - this.pressT[l]) / 0.18, 0, 1);
      const g = ctx.createLinearGradient(0, a.y, 0, b.y);
      g.addColorStop(0, withAlpha(LANE_COLORS[l], 0.04));
      g.addColorStop(1, withAlpha(LANE_COLORS[l], 0.22 + pressed * 0.35));
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.moveTo(a.x - hw(0), a.y);
      ctx.lineTo(a.x + hw(0), a.y);
      ctx.lineTo(b.x + hw(1.25), b.y);
      ctx.lineTo(b.x - hw(1.25), b.y);
      ctx.fill();
    }

    // 동료 3명 (먼 쪽)
    const A = this.approach();
    for (let l = 0; l < 3; l++) {
      const p = this.lanePos(l, 0);
      let pose = POSES.ready;
      // 공을 보내는 동작: 노트가 출발하는 순간
      for (const n of this.s.notes) {
        if (n.lane !== l) continue;
        const since = t - (n.t - A);
        if (since >= -0.15 && since < 0.3) {
          pose = since < 0 ? lerpPose(POSES.ready, POSES.chestPass, easeInOut((since + 0.15) / 0.15)) : lerpPose(POSES.passRelease, POSES.ready, easeInOut(since / 0.3));
          break;
        }
      }
      const c = t - this.catchT[l];
      if (c >= 0 && c < 0.35) pose = lerpPose(POSES.catch, POSES.ready, easeInOut(c / 0.35));
      drawPlayer(ctx, pose, p.x, p.y + ph * 0.02, ph, this.mates[l], l === 2 ? -1 : 1);
    }

    // 판정 원
    for (let l = 0; l < 3; l++) {
      const p = this.lanePos(l, 1);
      const pressed = clamp(1 - (t - this.pressT[l]) / 0.18, 0, 1);
      ctx.strokeStyle = LANE_COLORS[l];
      ctx.lineWidth = 3 + pressed * 3;
      ctx.beginPath();
      ctx.ellipse(p.x, p.y, w * 0.1, w * 0.04, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.fillStyle = withAlpha(LANE_COLORS[l], 0.1 + pressed * 0.35);
      ctx.fill();
    }

    // 날아오는 공 (노트)
    const notes = this.s.notes.filter((n) => !(n.judged && n.judged !== 'miss')).sort((a, b) => b.t - a.t);
    for (const n of notes) {
      const p = 1 - (n.t - t) / A;
      if (p < 0 || p > 1.35) continue;
      const d = Math.pow(p, 1.25);
      const pos = this.lanePos(n.lane, d);
      const r = lerp(w * 0.022, w * 0.05, d);
      // 동료 가슴 높이에서 출발해 포물선으로 날아옴
      const lift = Math.sin(Math.min(1, p) * Math.PI) * h * 0.05 + Math.max(0, 1 - d) * ph * 0.6;
      ctx.fillStyle = withAlpha(LANE_COLORS[n.lane], 0.35);
      ctx.beginPath();
      ctx.ellipse(pos.x, pos.y, r * 1.2, r * 0.45, 0, 0, Math.PI * 2);
      ctx.fill();
      drawBall(ctx, pos.x, pos.y - r - lift, r, t * 7, n.judged === 'miss' ? 0.35 : 1);
    }

    // 되돌려 보낸 패스
    this.returns = this.returns.filter((f) => t - f.t0 < 0.32);
    for (const f of this.returns) {
      const u = (t - f.t0) / 0.32;
      const d = 1 - easeOut(u);
      const pos = this.lanePos(f.lane, d);
      const r = lerp(w * 0.02, w * 0.05, d);
      drawBall(ctx, pos.x, pos.y - r - Math.sin(u * Math.PI) * h * 0.06 - (1 - d) * ph * 0.75, r, -t * 9);
    }
    this.bursts.draw(ctx, t, w * 0.05);
  }

  onTap(lane: number, t: number): void {
    this.pressT[lane] = t;
  }

  onJudge(n: Note, j: Judgment, t: number): void {
    if (j === 'miss') return;
    this.returns.push({ lane: n.lane, t0: t });
    this.catchT[n.lane] = t + 0.28;
    const p = this.lanePos(n.lane, 1);
    this.bursts.add(p.x, p.y, t, j === 'perfect' ? '#ffd54f' : LANE_COLORS[n.lane]);
  }

  popupAt(n: Note): Vec {
    const p = this.lanePos(n.lane, 1);
    return { x: p.x, y: p.y - this.h * 0.12 };
  }
}
