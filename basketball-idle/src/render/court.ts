import { drawBall, drawBallShadow } from './ball';
import { drawPlayer, lerpPose, playerLook, POSES, type Look, type Pose } from './player';
import { withReflection } from './paint';
import { clamp, easeInOut, lerp, mulberry32, shade, withAlpha, type Vec } from './util';

// ───────────────────────── 경기장 배경 ─────────────────────────

export interface ArenaOpts {
  /** 바닥이 시작되는 높이 비율 (0~1) */
  floorTop: number;
  teamColor: string;
  /** 골밑 페인트존을 그릴 x (없으면 생략) */
  baselineX?: number;
  /** 1m 당 px */
  meter: number;
  /** 선수가 서는 바닥 y */
  floorY: number;
}

/** 관중석·조명·나무 바닥을 오프스크린 캔버스에 한 번만 그려 캐시한다 */
export function renderArena(w: number, h: number, dpr: number, o: ArenaOpts): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = Math.round(w * dpr);
  c.height = Math.round(h * dpr);
  const ctx = c.getContext('2d')!;
  ctx.scale(dpr, dpr);
  const rng = mulberry32(42);
  const ft = h * o.floorTop;

  // 관중석 배경
  const sky = ctx.createLinearGradient(0, 0, 0, ft);
  sky.addColorStop(0, '#07090f');
  sky.addColorStop(1, '#1a2133');
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, w, ft);

  // 관중 (원근감: 위쪽일수록 작고 어둡게)
  ctx.save();
  ctx.filter = 'blur(0.8px)';
  const palette = ['#e53935', '#1e88e5', '#fdd835', '#ffffff', '#43a047', '#8e24aa', '#fb8c00', '#90a4ae', '#6d4c41'];
  const rows = 6;
  for (let r = 0; r < rows; r++) {
    const y = ft * (0.18 + (r / rows) * 0.78);
    const size = lerp(4, 9, r / (rows - 1)) * (h / 240);
    const dark = lerp(0.65, 0.25, r / (rows - 1));
    for (let x = -size + (r % 2) * size; x < w + size; x += size * 1.9) {
      const col = shade(palette[Math.floor(rng() * palette.length)], -dark);
      const jitter = (rng() - 0.5) * size * 0.5;
      ctx.fillStyle = col;
      ctx.beginPath();
      ctx.ellipse(x, y + jitter + size * 1.1, size * 0.95, size * 0.8, 0, Math.PI, 0);
      ctx.fill();
      ctx.fillStyle = shade('#c58c62', -dark - rng() * 0.25);
      ctx.beginPath();
      ctx.arc(x, y + jitter, size * 0.48, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  ctx.restore();

  // 천장 조명 빛줄기
  for (let i = 0; i < 4; i++) {
    const lx = w * (0.15 + i * 0.25);
    const g = ctx.createLinearGradient(lx, 0, lx, ft);
    g.addColorStop(0, 'rgba(255,248,220,0.16)');
    g.addColorStop(1, 'rgba(255,248,220,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.moveTo(lx - w * 0.02, 0);
    ctx.lineTo(lx + w * 0.02, 0);
    ctx.lineTo(lx + w * 0.12, ft);
    ctx.lineTo(lx - w * 0.12, ft);
    ctx.fill();
  }

  // ── 나무 바닥 (소실점 원근) ──
  const vpX = w * 0.5;
  const vpY = ft - h * 2.2;
  const wood = ctx.createLinearGradient(0, ft, 0, h);
  wood.addColorStop(0, '#b97a43');
  wood.addColorStop(1, '#dca06a');
  ctx.fillStyle = wood;
  ctx.fillRect(0, ft, w, h - ft);
  const proj = (xb: number, y: number) => vpX + (xb - vpX) * ((y - vpY) / (h - vpY));
  const plank = Math.max(10, w / 26);
  for (let i = -40; i <= 40; i++) {
    const x0 = vpX + i * plank;
    const x1 = x0 + plank;
    ctx.fillStyle = i % 2 ? 'rgba(120,60,20,0.09)' : 'rgba(255,220,170,0.06)';
    ctx.beginPath();
    ctx.moveTo(proj(x0, ft), ft);
    ctx.lineTo(proj(x1, ft), ft);
    ctx.lineTo(x1, h);
    ctx.lineTo(x0, h);
    ctx.fill();
    // 판자 이음매
    for (let k = 0; k < 3; k++) {
      const yy = lerp(ft, h, rng());
      ctx.strokeStyle = 'rgba(90,45,15,0.18)';
      ctx.lineWidth = 0.6;
      ctx.beginPath();
      ctx.moveTo(proj(x0, yy), yy);
      ctx.lineTo(proj(x1, yy), yy);
      ctx.stroke();
    }
  }
  ctx.strokeStyle = 'rgba(80,40,10,0.25)';
  ctx.lineWidth = 0.6;
  for (let i = -40; i <= 40; i++) {
    const xb = vpX + i * plank;
    ctx.beginPath();
    ctx.moveTo(proj(xb, ft), ft);
    ctx.lineTo(xb, h);
    ctx.stroke();
  }

  // 코트 라인 · 페인트존
  if (o.baselineX !== undefined) {
    const bx = o.baselineX;
    const keyX = bx - 5.8 * o.meter;
    const yTop = ft + (h - ft) * 0.12;
    const yBot = h;
    const projAt = (x: number, y: number) => vpX + (x - vpX) * ((y - vpY) / (o.floorY - vpY));
    ctx.fillStyle = withAlpha(o.teamColor, 0.3);
    ctx.beginPath();
    ctx.moveTo(projAt(keyX, yTop), yTop);
    ctx.lineTo(projAt(bx, yTop), yTop);
    ctx.lineTo(projAt(bx, yBot), yBot);
    ctx.lineTo(projAt(keyX, yBot), yBot);
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.85)';
    ctx.lineWidth = 2;
    for (const x of [keyX, bx]) {
      ctx.beginPath();
      ctx.moveTo(projAt(x, ft), ft);
      ctx.lineTo(projAt(x, h), h);
      ctx.stroke();
    }
    // 3점 라인
    ctx.beginPath();
    ctx.ellipse(bx - 1.2 * o.meter, o.floorY, 6.75 * o.meter, (h - ft) * 0.42, 0, Math.PI * 0.5, Math.PI * 1.5);
    ctx.stroke();
  }

  // 바닥 광택 (조명 반사)
  for (const [gx, gr] of [[w * 0.3, w * 0.35], [w * 0.75, w * 0.3]] as const) {
    const g = ctx.createRadialGradient(gx, ft + (h - ft) * 0.35, 0, gx, ft + (h - ft) * 0.35, gr);
    g.addColorStop(0, 'rgba(255,240,210,0.28)');
    g.addColorStop(1, 'rgba(255,240,210,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, ft, w, h - ft);
  }

  // 비네트
  const v = ctx.createRadialGradient(w / 2, h * 0.55, h * 0.2, w / 2, h * 0.55, Math.max(w, h) * 0.85);
  v.addColorStop(0, 'rgba(0,0,0,0)');
  v.addColorStop(1, 'rgba(0,0,0,0.45)');
  ctx.fillStyle = v;
  ctx.fillRect(0, 0, w, h);
  return c;
}

/** 관중석과 바닥 사이의 LED 광고판 (흐르는 글씨) */
export function drawLedBoard(ctx: CanvasRenderingContext2D, w: number, y: number, hh: number, t: number, color: string): void {
  const g = ctx.createLinearGradient(0, y, 0, y + hh);
  g.addColorStop(0, '#0b0f1a');
  g.addColorStop(1, '#151c2c');
  ctx.fillStyle = g;
  ctx.fillRect(0, y, w, hh);
  ctx.save();
  ctx.beginPath();
  ctx.rect(0, y, w, hh);
  ctx.clip();
  ctx.font = `900 ${Math.round(hh * 0.62)}px sans-serif`;
  ctx.textBaseline = 'middle';
  ctx.shadowColor = color;
  ctx.shadowBlur = 8;
  ctx.fillStyle = color;
  const text = 'IDLE BASKETBALL  ★  ROAD TO LEGEND  ★  ';
  const tw = ctx.measureText(text).width;
  const off = -((t * 40) % tw);
  for (let x = off; x < w; x += tw) ctx.fillText(text, x, y + hh / 2 + 1);
  ctx.restore();
  ctx.fillStyle = 'rgba(255,255,255,0.08)';
  ctx.fillRect(0, y, w, 1);
}

// ───────────────────────── 골대 ─────────────────────────

export interface HoopGeom {
  /** 림 중심 */
  x: number;
  y: number;
  /** 림 반지름(가로) */
  r: number;
  /** 1m 당 px */
  m: number;
  floorY: number;
  color: string;
}

export function drawHoopBack(ctx: CanvasRenderingContext2D, g: HoopGeom): void {
  const { m } = g;
  const bx = g.x + 0.375 * m + g.r * 0.2;
  const yb = g.floorY - 2.9 * m;
  const yt = g.floorY - 3.95 * m;
  const depth = 0.42 * m;

  // 지지대 (뒤쪽 기둥 + 받침)
  const baseX = bx + 1.6 * m;
  ctx.strokeStyle = '#3a3f4a';
  ctx.lineWidth = 0.11 * m;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(bx + depth * 0.6, (yb + yt) / 2);
  ctx.lineTo(bx + 1.05 * m, (yb + yt) / 2 - 0.05 * m);
  ctx.lineTo(baseX, g.floorY - 1.0 * m);
  ctx.lineTo(baseX + 0.2 * m, g.floorY - 0.4 * m);
  ctx.stroke();
  // 받침 패드
  const pg = ctx.createLinearGradient(baseX, 0, baseX + 1.2 * m, 0);
  pg.addColorStop(0, shade(g.color, 0.1));
  pg.addColorStop(1, shade(g.color, -0.5));
  ctx.fillStyle = pg;
  roundRect(ctx, baseX - 0.15 * m, g.floorY - 1.05 * m, 1.3 * m, 1.05 * m, 0.12 * m);
  ctx.fill();

  // 백보드 (비스듬한 유리판)
  ctx.save();
  const quad = (inset: number) => {
    ctx.beginPath();
    ctx.moveTo(bx + inset * 0.3, yb - inset);
    ctx.lineTo(bx + inset * 0.3, yt + inset);
    ctx.lineTo(bx + depth - inset * 0.3, yt - 0.18 * m + inset);
    ctx.lineTo(bx + depth - inset * 0.3, yb - 0.18 * m - inset);
    ctx.closePath();
  };
  quad(0);
  const glass = ctx.createLinearGradient(bx, yt, bx + depth, yb);
  glass.addColorStop(0, 'rgba(220,240,255,0.55)');
  glass.addColorStop(0.5, 'rgba(180,210,235,0.25)');
  glass.addColorStop(1, 'rgba(220,240,255,0.45)');
  ctx.fillStyle = glass;
  ctx.fill();
  ctx.strokeStyle = '#f5f5f5';
  ctx.lineWidth = 0.05 * m;
  ctx.stroke();
  // 슈팅 박스
  ctx.strokeStyle = 'rgba(230,60,40,0.9)';
  ctx.lineWidth = 0.035 * m;
  const sy = yb - 0.15 * m;
  ctx.beginPath();
  ctx.moveTo(bx + depth * 0.25, sy - 0.03 * m);
  ctx.lineTo(bx + depth * 0.25, sy - 0.47 * m);
  ctx.lineTo(bx + depth * 0.75, sy - 0.55 * m);
  ctx.lineTo(bx + depth * 0.75, sy - 0.11 * m);
  ctx.stroke();
  ctx.restore();

  // 림 브래킷
  ctx.fillStyle = '#5a5f6a';
  ctx.fillRect(g.x + g.r * 0.7, g.y - 0.02 * m, bx - g.x - g.r * 0.7 + 0.03 * m, 0.06 * m);
  // 림 뒤쪽 반
  ctx.strokeStyle = '#c4401f';
  ctx.lineWidth = 0.045 * m;
  ctx.beginPath();
  ctx.ellipse(g.x, g.y, g.r, g.r * 0.26, 0, Math.PI, Math.PI * 2);
  ctx.stroke();
}

/** 그물 + 림 앞쪽 반. swish: 0~1 그물이 흔들리는 정도 */
export function drawHoopFront(ctx: CanvasRenderingContext2D, g: HoopGeom, swish: number, t: number): void {
  const { m } = g;
  const len = 0.45 * m * (1 + swish * 0.35);
  const sway = Math.sin(t * 30) * swish * 0.06 * m;
  const strands = 10;
  ctx.strokeStyle = 'rgba(255,255,255,0.85)';
  ctx.lineWidth = Math.max(0.7, 0.018 * m);
  const top = (i: number) => {
    const a = Math.PI * (i / (strands - 1));
    return { x: g.x - Math.cos(a) * g.r, y: g.y + Math.sin(a) * g.r * 0.26 };
  };
  const bot = (i: number) => {
    const a = Math.PI * (i / (strands - 1));
    return { x: g.x + sway - Math.cos(a) * g.r * 0.55, y: g.y + len + Math.sin(a) * g.r * 0.12 };
  };
  ctx.beginPath();
  for (let i = 0; i < strands; i++) {
    const a = top(i);
    const b = bot(Math.min(strands - 1, i + 1));
    const c = bot(Math.max(0, i - 1));
    ctx.moveTo(a.x, a.y);
    ctx.lineTo(b.x, b.y);
    ctx.moveTo(a.x, a.y);
    ctx.lineTo(c.x, c.y);
  }
  ctx.stroke();

  // 림 앞쪽 반
  const rg = ctx.createLinearGradient(g.x - g.r, g.y, g.x + g.r, g.y);
  rg.addColorStop(0, '#ff7a3d');
  rg.addColorStop(1, '#d8461f');
  ctx.strokeStyle = rg;
  ctx.lineWidth = 0.05 * m;
  ctx.beginPath();
  ctx.ellipse(g.x, g.y, g.r, g.r * 0.26, 0, 0, Math.PI);
  ctx.stroke();
}

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number): void {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

// ───────────────────────── 슛 궤적 ─────────────────────────

/** swish: 클린슛, rim: 림 맞고 들어감, bank: 백보드 맞고 들어감, miss: 림 맞고 튕겨나감 */
export type ShotKind = 'swish' | 'rim' | 'bank' | 'miss';

interface Flight {
  t0: number;
  p0?: Vec;
  kind: ShotKind;
  dur: number;
  scored: boolean;
}

const arc = (a: Vec, b: Vec, h: number, u: number): Vec => ({ x: lerp(a.x, b.x, u), y: lerp(a.y, b.y, u) - 4 * h * u * (1 - u) });
const GRAV = 9.8;

/** 비행 중인 공의 위치. 반환값 null 이면 사라짐 */
function flightPos(f: Flight, g: HoopGeom, t: number): { p: Vec; alpha: number; netHit: boolean } | null {
  if (!f.p0) return null;
  const tau = t - f.t0;
  const rimC = { x: g.x, y: g.y - g.r * 0.15 };
  const H = Math.max(g.m * 0.8, (f.p0.y - g.y) * 0.45 + g.m * 0.55);
  const D = f.dur;
  const fall = (from: Vec, s: number) => {
    const y = from.y + 0.5 * GRAV * g.m * s * s;
    const floor = g.floorY - g.r * 0.45;
    if (y < floor) return { x: from.x, y };
    // 바닥에 닿으면 작게 튀며 사라짐
    return { x: from.x - (s - 0.4) * g.m * 0.8, y: floor - Math.abs(Math.sin((s - 0.4) * 9)) * g.m * 0.25 * Math.max(0, 1 - (s - 0.4)) };
  };
  const after = (into: Vec, s: number) => ({ p: fall(into, s), alpha: clamp(1.6 - s, 0, 1), netHit: s < 0.35 });

  switch (f.kind) {
    case 'swish':
      if (tau < D) return { p: arc(f.p0, rimC, H, tau / D), alpha: 1, netHit: false };
      return tau < D + 1.6 ? after(rimC, tau - D) : null;
    case 'rim': {
      const front = { x: g.x - g.r * 0.75, y: g.y - g.r * 0.35 };
      if (tau < D) return { p: arc(f.p0, front, H, tau / D), alpha: 1, netHit: false };
      if (tau < D + 0.32) return { p: arc(front, rimC, g.m * 0.35, (tau - D) / 0.32), alpha: 1, netHit: false };
      return tau < D + 1.9 ? after(rimC, tau - D - 0.32) : null;
    }
    case 'bank': {
      const board = { x: g.x + 0.33 * g.m, y: g.y - 0.45 * g.m };
      if (tau < D) return { p: arc(f.p0, board, H * 0.85, tau / D), alpha: 1, netHit: false };
      if (tau < D + 0.22) return { p: arc(board, rimC, g.m * 0.05, (tau - D) / 0.22), alpha: 1, netHit: false };
      return tau < D + 1.8 ? after(rimC, tau - D - 0.22) : null;
    }
    case 'miss': {
      const edge = { x: g.x - g.r * 1.05, y: g.y - g.r * 0.4 };
      if (tau < D) return { p: arc(f.p0, edge, H, tau / D), alpha: 1, netHit: false };
      const s = tau - D;
      if (s > 1.4) return null;
      const y = Math.min(g.floorY - g.r * 0.45, edge.y - 2.6 * g.m * s + 0.5 * GRAV * g.m * s * s);
      return { p: { x: edge.x - 2.2 * g.m * s, y }, alpha: clamp(1.4 - s, 0, 1), netHit: false };
    }
  }
}

// ───────────────────────── 메인 코트 장면 ─────────────────────────

/**
 * 옆에서 본 하프코트: 선수가 드리블하다가 shoot() 호출 시 점프슛.
 * 메인 화면과 슛 미니게임에서 함께 사용한다.
 */
export class CourtScene {
  w = 0;
  h = 0;
  dribblePeriod = 0.56;
  look: Look = playerLook(0);
  /** 슛 결과 콜백 (공이 그물을 통과하거나 튕겨나갈 때) */
  onShotResult?: (kind: ShotKind) => void;

  private bg?: HTMLCanvasElement;
  private dpr = 1;
  private hoop!: HoopGeom;
  private playerX = 0;
  private playerH = 0;
  private shotT = -99;
  private flights: Flight[] = [];
  private netT = -99;
  private ballR = 0;

  resize(w: number, h: number, dpr: number): void {
    this.w = w;
    this.h = h;
    this.dpr = dpr;
    const floorY = h * 0.88;
    // 림이 화면 위쪽 15% 지점에 오도록 (백보드 윗부분은 살짝 잘려도 선수를 크게)
    const m = (floorY - h * 0.15) / 3.05;
    this.playerH = 1.95 * m;
    this.ballR = 0.12 * m;
    this.playerX = w * 0.3;
    this.hoop = { x: Math.min(w * 0.74, this.playerX + 5.2 * m), y: floorY - 3.05 * m, r: 0.23 * m, m, floorY, color: this.look.jersey };
    this.bg = undefined;
  }

  setLook(look: Look): void {
    if (look.jersey !== this.look.jersey) this.bg = undefined;
    this.look = look;
    if (this.hoop) this.hoop.color = look.jersey;
  }

  /** 슛 시작. 실제 공은 짧은 준비 동작 뒤에 손을 떠난다. */
  shoot(t: number, kind: ShotKind = 'swish', releaseDelay = 0.12): void {
    this.shotT = t;
    this.flights.push({ t0: t + releaseDelay, kind, dur: 0.62, scored: false });
    if (this.flights.length > 12) this.flights.shift();
  }

  draw(ctx: CanvasRenderingContext2D, t: number): void {
    const { w, h, hoop } = this;
    if (!this.bg) {
      this.bg = renderArena(w, h, this.dpr, {
        floorTop: 0.6,
        teamColor: this.look.jersey,
        baselineX: hoop.x + 0.375 * hoop.m + 1.2 * hoop.m,
        meter: hoop.m,
        floorY: hoop.floorY,
      });
    }
    ctx.drawImage(this.bg, 0, 0, w, h);
    drawLedBoard(ctx, w, h * 0.6 - h * 0.075, h * 0.075, t, '#ffb35c');
    drawHoopBack(ctx, hoop);

    // ── 선수 ──
    const tau = t - this.shotT;
    const P = this.dribblePeriod;
    const phase = (((t % P) + P) % P) / P;
    const dribPose = lerpPose(POSES.dribbleHigh, POSES.dribbleLow, 0.5 + 0.5 * Math.cos(phase * Math.PI * 2));
    let pose: Pose = dribPose;
    let jump = 0;
    let ballMode: 'dribble' | 'hand' | 'none' = 'dribble';
    const SET = 0.12;
    const RISE = 0.14;
    const LAND = 0.32;
    if (tau >= 0 && tau < SET + RISE + LAND) {
      if (tau < SET) {
        pose = lerpPose(dribPose, POSES.shootSet, easeInOut(tau / SET));
        ballMode = 'hand';
      } else if (tau < SET + RISE) {
        const u = (tau - SET) / RISE;
        pose = lerpPose(POSES.shootSet, POSES.shootRelease, easeInOut(u));
        jump = Math.sin(u * Math.PI * 0.5) * this.playerH * 0.16;
        ballMode = 'none';
      } else {
        const u = (tau - SET - RISE) / LAND;
        pose = lerpPose(POSES.shootRelease, POSES.dribbleHigh, easeInOut(u));
        jump = Math.cos(u * Math.PI * 0.5) * this.playerH * 0.16 * (1 - u);
        ballMode = u > 0.75 ? 'dribble' : 'none';
      }
    }
    withReflection(ctx, hoop.floorY, 0.13, () => drawPlayer(ctx, pose, this.playerX, hoop.floorY, this.playerH, this.look, 1, jump, false));
    const j = drawPlayer(ctx, pose, this.playerX, hoop.floorY, this.playerH, this.look, 1, jump);
    const r = this.ballR;

    // 손을 떠나는 순간의 위치를 기록
    for (const f of this.flights) {
      if (!f.p0 && t >= f.t0) f.p0 = { x: j.handN.x + r * 0.3, y: j.handN.y - r * 1.1 };
    }

    if (ballMode === 'dribble') {
      const floor = hoop.floorY - r;
      const handY = j.handN.y + r * 0.9;
      const b = phase < 0.5 ? Math.pow(phase * 2, 2) : Math.pow(1 - (phase - 0.5) * 2, 2);
      const by = lerp(handY, floor, b);
      const bx = j.handN.x + r * 0.35;
      drawBallShadow(ctx, bx, hoop.floorY, r, floor - by);
      drawBall(ctx, bx, by, r, t * 6);
    } else if (ballMode === 'hand') {
      drawBall(ctx, j.handN.x + r * 0.2, j.handN.y - r * 1.05, r, 0);
    }

    // ── 날아가는 공 ──
    let swish = clamp(1 - (t - this.netT) / 0.6, 0, 1);
    this.flights = this.flights.filter((f) => {
      if (t < f.t0) return true;
      const fp = flightPos(f, hoop, t);
      if (!fp) return false;
      if (fp.netHit && !f.scored) {
        f.scored = true;
        this.netT = t;
        swish = 1;
        this.onShotResult?.(f.kind);
      }
      if (f.kind === 'miss' && !f.scored && t - f.t0 > f.dur) {
        f.scored = true;
        this.onShotResult?.('miss');
      }
      drawBallShadow(ctx, fp.p.x, hoop.floorY, r, hoop.floorY - fp.p.y);
      drawBall(ctx, fp.p.x, fp.p.y, r, (t - f.t0) * -9, fp.alpha);
      return true;
    });

    drawHoopFront(ctx, hoop, swish, t);
  }
}
