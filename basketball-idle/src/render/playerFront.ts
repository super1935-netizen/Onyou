import { fillLit, limb, smoothPath, solveIK } from './paint';
import type { Look } from './player';
import { lerp, shade, withAlpha, type Vec } from './util';

/** 정면 자세 */
export interface FrontPose {
  /** 상체 앞으로 숙임 (정면에서는 몸통이 짧아 보임) */
  lean: number;
  /** 좌우 기울기 (+ 화면 오른쪽) */
  sway: number;
  /** 무릎 굽힘 0~1 */
  crouch: number;
  /** 다리 벌림 각도 */
  spread: number;
}

export interface FrontOpts {
  /** 손 목표 위치 (화면 좌표). 없으면 허리 옆 기본 자세 */
  handL?: Vec;
  handR?: Vec;
  jump?: number;
  shadow?: boolean;
  /** 몸통과 팔 사이에 그릴 것 (예: 몸 앞에 있는 공) */
  beforeArms?: () => void;
}

export const FRONT_DRIBBLE: FrontPose = { lean: 0.3, sway: 0, crouch: 0.55, spread: 0.3 };

const add = (a: Vec, b: Vec): Vec => ({ x: a.x + b.x, y: a.y + b.y });
const mix = (a: Vec, b: Vec, t: number): Vec => ({ x: lerp(a.x, b.x, t), y: lerp(a.y, b.y, t) });
const P = Math.PI;

/** 정면을 바라보는 선수. 화면 왼쪽(L) = 선수의 오른팔 */
export function drawPlayerFront(ctx: CanvasRenderingContext2D, p: FrontPose, x: number, floorY: number, height: number, look: Look, o: FrontOpts = {}): { handL: Vec; handR: Vec; scale: number } {
  const S = height / 1.95;
  const jump = o.jump ?? 0;

  // ── 다리 (단위 좌표, 골반 중심 = 0) ──
  const legs = ([-1, 1] as const).map((s) => {
    const hipJ = { x: s * 0.095, y: 0.03 };
    const tl = 0.46 * (1 - 0.4 * p.crouch);
    const knee = { x: hipJ.x + s * (Math.sin(p.spread) * tl + 0.03 * p.crouch), y: hipJ.y + Math.cos(p.spread) * tl };
    const sl = 0.45 * (1 - 0.05 * p.crouch);
    const ankle = { x: knee.x - s * Math.sin(p.spread) * 0.3 * sl, y: knee.y + Math.cos(p.spread * 0.3) * sl };
    return { s, hipJ, knee, ankle };
  });
  const bottom = Math.max(legs[0].ankle.y, legs[1].ankle.y) + 0.085;
  const W = (u: Vec): Vec => ({ x: x + u.x * S, y: floorY - jump + (u.y - bottom) * S });
  const U = (w: Vec): Vec => ({ x: (w.x - x) / S, y: (w.y - floorY + jump) / S + bottom });

  // ── 상체 (sway 회전) ──
  const tv = 0.6 * (1 - 0.3 * p.lean);
  const cs = Math.cos(p.sway);
  const sn = Math.sin(p.sway);
  const R = (v: Vec): Vec => ({ x: v.x * cs - v.y * sn, y: v.x * sn + v.y * cs });
  const shoulders = ([-1, 1] as const).map((s) => R({ x: s * 0.2, y: -tv + 0.08 }));
  const headC = R({ x: 0, y: -tv - 0.165 });

  if (o.shadow !== false) {
    const g = ctx.createRadialGradient(x, floorY, 0, x, floorY, S * 0.55);
    g.addColorStop(0, 'rgba(0,0,0,0.45)');
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.ellipse(x, floorY, S * 0.55, S * 0.1, 0, 0, P * 2);
    ctx.fill();
  }

  // 다리
  for (const l of legs) {
    const k = W(l.knee);
    const a = W(l.ankle);
    limb(ctx, W(l.hipJ), k, 0.1 * S, 0.1 * S, 0.066 * S, look.skin);
    limb(ctx, k, W(mix(l.knee, l.ankle, 0.45)), 0.064 * S, 0.075 * S, 0.06 * S, look.skin, false);
    limb(ctx, W(mix(l.knee, l.ankle, 0.4)), a, 0.06 * S, 0.048 * S, 0.04 * S, look.skin);
    ctx.fillStyle = 'rgba(255,230,200,0.13)';
    ctx.beginPath();
    ctx.ellipse(k.x, k.y, 0.04 * S, 0.045 * S, 0, 0, P * 2);
    ctx.fill();
    limb(ctx, a, W(mix(l.ankle, l.knee, 0.24)), 0.046 * S, 0.047 * S, 0.048 * S, '#f4f4f4');
    limb(ctx, W(mix(l.ankle, l.knee, 0.18)), W(mix(l.ankle, l.knee, 0.21)), 0.048 * S, 0.048 * S, 0.048 * S, look.trim, false);
    drawShoeFront(ctx, W, S, l.ankle, l.s, look);
  }

  // 반바지
  const hem = legs.map((l) => mix(l.hipJ, l.knee, 0.8));
  const shorts = [
    { x: -0.165, y: -0.03 },
    { x: -0.2, y: 0.09 },
    add(hem[0], { x: -0.12, y: 0.01 }),
    add(hem[0], { x: 0.09, y: 0.02 }),
    { x: 0, y: 0.17 },
    add(hem[1], { x: -0.09, y: 0.02 }),
    add(hem[1], { x: 0.12, y: 0.01 }),
    { x: 0.2, y: 0.09 },
    { x: 0.165, y: -0.03 },
  ].map(W);
  smoothPath(ctx, shorts);
  const hc = W({ x: 0, y: 0.1 });
  fillLit(ctx, look.jersey, hc.x, hc.y, 0.3 * S);
  ctx.strokeStyle = look.trim;
  ctx.lineWidth = 0.022 * S;
  for (const [a, b] of [
    [{ x: -0.19, y: 0.0 }, add(hem[0], { x: -0.115, y: 0 })],
    [{ x: 0.19, y: 0.0 }, add(hem[1], { x: 0.115, y: 0 })],
  ]) {
    const A = W(a);
    const Bp = W(b);
    ctx.beginPath();
    ctx.moveTo(A.x, A.y);
    ctx.lineTo(Bp.x, Bp.y);
    ctx.stroke();
  }

  // 어깨(삼각근) · 쇄골 부위 피부
  for (const sh of shoulders) {
    const c = W(sh);
    ctx.beginPath();
    ctx.ellipse(c.x, c.y + 0.01 * S, 0.085 * S, 0.08 * S, 0, 0, P * 2);
    fillLit(ctx, look.skin, c.x, c.y, 0.09 * S);
  }
  // 목
  limb(ctx, W(R({ x: 0, y: -tv + 0.04 })), W(R({ x: 0, y: -tv - 0.08 })), 0.062 * S, 0.058 * S, 0.055 * S, look.skin);
  const chest = W(R({ x: 0, y: -tv + 0.05 }));
  ctx.beginPath();
  ctx.ellipse(chest.x, chest.y, 0.085 * S, 0.06 * S, p.sway, 0, P * 2);
  fillLit(ctx, look.skin, chest.x, chest.y, 0.09 * S, false);

  // 저지
  const jersey = [
    { x: -0.165, y: 0.07 },
    { x: -0.18, y: -0.2 },
    { x: -0.17, y: -tv + 0.22 },
    { x: -0.12, y: -tv + 0.1 },
    { x: -0.105, y: -tv + 0.02 },
    { x: -0.06, y: -tv + 0.02 },
    { x: 0, y: -tv + 0.11 },
    { x: 0.06, y: -tv + 0.02 },
    { x: 0.105, y: -tv + 0.02 },
    { x: 0.12, y: -tv + 0.1 },
    { x: 0.17, y: -tv + 0.22 },
    { x: 0.18, y: -0.2 },
    { x: 0.165, y: 0.07 },
  ].map((v) => W(R(v)));
  smoothPath(ctx, jersey);
  const jc = W(R({ x: 0, y: -tv * 0.5 }));
  fillLit(ctx, look.jersey, jc.x, jc.y, 0.32 * S);
  ctx.save();
  smoothPath(ctx, jersey);
  ctx.clip();
  // 메시 질감 + 양옆 패널 음영
  ctx.fillStyle = 'rgba(0,0,0,0.08)';
  const step = Math.max(2.4, 0.028 * S);
  for (let yy = jc.y - 0.4 * S; yy < jc.y + 0.4 * S; yy += step) {
    for (let xx = jc.x - 0.25 * S + ((yy / step) % 2) * step * 0.5; xx < jc.x + 0.25 * S; xx += step) ctx.fillRect(xx, yy, 0.8, 0.8);
  }
  for (const s of [-1, 1]) {
    const a = W(R({ x: s * 0.15, y: -tv + 0.2 }));
    const b = W(R({ x: s * 0.14, y: 0.08 }));
    ctx.strokeStyle = look.trim;
    ctx.lineWidth = 0.02 * S;
    ctx.beginPath();
    ctx.moveTo(a.x, a.y);
    ctx.lineTo(b.x, b.y);
    ctx.stroke();
  }
  // 허리 주름
  ctx.strokeStyle = 'rgba(0,0,0,0.16)';
  ctx.lineWidth = 0.01 * S;
  for (let i = 0; i < 3; i++) {
    const a = W(R({ x: -0.12 + i * 0.08, y: -0.02 }));
    const b = W(R({ x: -0.06 + i * 0.08, y: 0.05 }));
    ctx.beginPath();
    ctx.moveTo(a.x, a.y);
    ctx.quadraticCurveTo(a.x + 0.03 * S, a.y + 0.01 * S, b.x, b.y);
    ctx.stroke();
  }
  ctx.restore();
  // 넥라인 · 암홀 트림
  ctx.strokeStyle = look.trim;
  ctx.lineWidth = 0.022 * S;
  const nl = [{ x: -0.065, y: -tv + 0.02 }, { x: 0, y: -tv + 0.13 }, { x: 0.065, y: -tv + 0.02 }].map((v) => W(R(v)));
  ctx.beginPath();
  ctx.moveTo(nl[0].x, nl[0].y);
  ctx.quadraticCurveTo(nl[1].x, nl[1].y, nl[2].x, nl[2].y);
  ctx.stroke();
  for (const s of [-1, 1]) {
    const ah = [{ x: s * 0.105, y: -tv + 0.02 }, { x: s * 0.115, y: -tv + 0.16 }, { x: s * 0.17, y: -tv + 0.22 }].map((v) => W(R(v)));
    ctx.beginPath();
    ctx.moveTo(ah[0].x, ah[0].y);
    ctx.quadraticCurveTo(ah[1].x, ah[1].y, ah[2].x, ah[2].y);
    ctx.stroke();
  }
  // 팀명 + 등번호
  ctx.save();
  const np = W(R({ x: 0, y: -tv * 0.4 }));
  ctx.translate(np.x, np.y);
  ctx.rotate(p.sway);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = `900 ${Math.round(0.21 * S)}px sans-serif`;
  ctx.lineWidth = 0.03 * S;
  ctx.strokeStyle = shade(look.jersey, -0.55);
  ctx.strokeText(look.number, 0, 0);
  ctx.fillStyle = look.trim;
  ctx.fillText(look.number, 0, 0);
  ctx.font = `800 ${Math.round(0.055 * S)}px sans-serif`;
  ctx.fillText('STARS', 0, -0.14 * S);
  ctx.restore();

  drawHeadFront(ctx, W(headC), S, p.sway, look);

  o.beforeArms?.();

  // 팔 (역운동학으로 손이 목표를 따라감)
  const l1 = 0.32;
  const l2 = 0.27;
  const hands = shoulders.map((sh, i) => {
    const s = i === 0 ? -1 : 1;
    const target = (i === 0 ? o.handL : o.handR) ? U((i === 0 ? o.handL : o.handR)!) : R({ x: s * 0.3, y: -0.02 });
    const { elbow, hand } = solveIK(sh, target, l1, l2, s);
    const skinOrSleeve = i === 1 && look.sleeve ? look.sleeve : look.skin;
    limb(ctx, W(sh), W(elbow), 0.075 * S, 0.075 * S, 0.048 * S, skinOrSleeve);
    limb(ctx, W(elbow), W(hand), 0.05 * S, 0.056 * S, 0.036 * S, skinOrSleeve);
    if (skinOrSleeve !== look.skin) limb(ctx, W(mix(elbow, hand, 0.82)), W(mix(elbow, hand, 0.98)), 0.04 * S, 0.04 * S, 0.039 * S, look.trim);
    // 손
    const d = { x: hand.x - elbow.x, y: hand.y - elbow.y };
    const dl = Math.hypot(d.x, d.y) || 1;
    const dn = { x: d.x / dl, y: d.y / dl };
    limb(ctx, W(hand), W({ x: hand.x + dn.x * 0.085, y: hand.y + dn.y * 0.085 }), 0.036 * S, 0.046 * S, 0.032 * S, look.skin);
    const th = { x: hand.x + dn.x * 0.02 - s * 0.03, y: hand.y + dn.y * 0.02 };
    limb(ctx, W(th), W({ x: th.x + dn.x * 0.04 - s * 0.015, y: th.y + dn.y * 0.04 }), 0.017 * S, 0.016 * S, 0.012 * S, shade(look.skin, -0.05));
    return W(hand);
  });

  return { handL: hands[0], handR: hands[1], scale: S };
}

function drawShoeFront(ctx: CanvasRenderingContext2D, W: (u: Vec) => Vec, S: number, ankle: Vec, s: number, look: Look): void {
  const c = W({ x: ankle.x + s * 0.012, y: ankle.y + 0.05 });
  // 발목 칼라
  limb(ctx, W({ x: ankle.x, y: ankle.y - 0.03 }), W({ x: ankle.x, y: ankle.y + 0.04 }), 0.055 * S, 0.058 * S, 0.06 * S, look.shoes);
  // 아웃솔 · 미드솔
  ctx.fillStyle = look.sole;
  ctx.beginPath();
  ctx.ellipse(c.x, c.y + 0.026 * S, 0.072 * S, 0.024 * S, 0, 0, P * 2);
  ctx.fill();
  ctx.strokeStyle = 'rgba(0,0,0,0.35)';
  ctx.lineWidth = Math.max(0.5, 0.007 * S);
  ctx.stroke();
  // 토박스
  ctx.beginPath();
  ctx.ellipse(c.x, c.y, 0.066 * S, 0.045 * S, 0, 0, P * 2);
  fillLit(ctx, look.shoes, c.x, c.y, 0.07 * S);
  // 끈
  ctx.strokeStyle = 'rgba(120,120,120,0.8)';
  ctx.lineWidth = Math.max(0.5, 0.008 * S);
  for (let i = 0; i < 3; i++) {
    const y = c.y - 0.03 * S + i * 0.014 * S;
    ctx.beginPath();
    ctx.moveTo(c.x - 0.018 * S, y);
    ctx.lineTo(c.x + 0.018 * S, y);
    ctx.stroke();
  }
  // 옆 스트라이프
  ctx.strokeStyle = look.trim;
  ctx.lineWidth = 0.016 * S;
  ctx.beginPath();
  ctx.arc(c.x, c.y, 0.05 * S, s > 0 ? -0.2 : P - 0.6, s > 0 ? 0.6 : P + 0.2);
  ctx.stroke();
}

function drawHeadFront(ctx: CanvasRenderingContext2D, c: Vec, S: number, tilt: number, look: Look): void {
  ctx.save();
  ctx.translate(c.x, c.y);
  ctx.scale(S, S);
  ctx.rotate(tilt);
  const v = (x: number, y: number): Vec => ({ x, y });

  // 뒷머리 볼륨 · 귀
  ctx.fillStyle = look.hair;
  ctx.beginPath();
  ctx.ellipse(0, -0.045, 0.1, 0.088, 0, P, 0);
  ctx.fill();
  for (const s of [-1, 1]) {
    ctx.fillStyle = shade(look.skin, -0.15);
    ctx.beginPath();
    ctx.ellipse(s * 0.094, 0.005, 0.018, 0.03, s * 0.2, 0, P * 2);
    ctx.fill();
    ctx.strokeStyle = shade(look.skin, -0.45);
    ctx.lineWidth = 0.004;
    ctx.beginPath();
    ctx.ellipse(s * 0.096, 0.005, 0.009, 0.018, 0, 0, P * 2);
    ctx.stroke();
  }
  // 얼굴
  const face = [v(0, -0.125), v(0.075, -0.108), v(0.092, -0.03), v(0.084, 0.05), v(0.05, 0.106), v(0, 0.123), v(-0.05, 0.106), v(-0.084, 0.05), v(-0.092, -0.03), v(-0.075, -0.108)];
  smoothPath(ctx, face);
  const g = ctx.createRadialGradient(-0.025, -0.03, 0.01, 0, 0, 0.13);
  g.addColorStop(0, shade(look.skin, 0.16));
  g.addColorStop(0.65, look.skin);
  g.addColorStop(1, shade(look.skin, -0.32));
  ctx.fillStyle = g;
  ctx.fill();
  ctx.strokeStyle = 'rgba(18,10,6,0.45)';
  ctx.lineWidth = 0.006;
  ctx.stroke();

  ctx.save();
  smoothPath(ctx, face);
  ctx.clip();
  // 머리카락 (헤어라인 위)
  ctx.fillStyle = look.hair;
  ctx.beginPath();
  ctx.moveTo(-0.2, -0.02);
  ctx.lineTo(-0.088, -0.03);
  ctx.quadraticCurveTo(-0.075, -0.08, 0, -0.085);
  ctx.quadraticCurveTo(0.075, -0.08, 0.088, -0.03);
  ctx.lineTo(0.2, -0.02);
  ctx.lineTo(0.2, -0.2);
  ctx.lineTo(-0.2, -0.2);
  ctx.fill();
  if (look.headband) {
    ctx.fillStyle = look.headband;
    ctx.fillRect(-0.2, -0.083, 0.4, 0.024);
    ctx.fillStyle = 'rgba(0,0,0,0.12)';
    ctx.fillRect(-0.2, -0.063, 0.4, 0.004);
  }
  // 턱수염
  if (look.beard) {
    ctx.fillStyle = withAlpha(look.hair, 0.55);
    ctx.beginPath();
    ctx.moveTo(-0.085, 0.04);
    ctx.quadraticCurveTo(-0.06, 0.13, 0, 0.13);
    ctx.quadraticCurveTo(0.06, 0.13, 0.085, 0.04);
    ctx.quadraticCurveTo(0.04, 0.09, 0, 0.085);
    ctx.quadraticCurveTo(-0.04, 0.09, -0.085, 0.04);
    ctx.fill();
  }
  // 볼 음영
  for (const s of [-1, 1]) {
    const cg = ctx.createRadialGradient(s * 0.09, 0.04, 0, s * 0.09, 0.04, 0.06);
    cg.addColorStop(0, 'rgba(0,0,0,0.16)');
    cg.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = cg;
    ctx.fillRect(-0.2, -0.2, 0.4, 0.4);
  }
  ctx.restore();

  // 눈썹 · 눈
  ctx.lineCap = 'round';
  for (const s of [-1, 1]) {
    ctx.strokeStyle = look.hair;
    ctx.lineWidth = 0.011;
    ctx.beginPath();
    ctx.moveTo(s * 0.016, -0.04);
    ctx.quadraticCurveTo(s * 0.04, -0.05, s * 0.062, -0.042);
    ctx.stroke();
    ctx.fillStyle = '#f3efe9';
    ctx.beginPath();
    ctx.ellipse(s * 0.038, -0.016, 0.017, 0.0085, 0, 0, P * 2);
    ctx.fill();
    ctx.fillStyle = '#2a1a10';
    ctx.beginPath();
    ctx.arc(s * 0.037, -0.016, 0.0078, 0, P * 2);
    ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.8)';
    ctx.beginPath();
    ctx.arc(s * 0.035, -0.019, 0.0025, 0, P * 2);
    ctx.fill();
    ctx.strokeStyle = '#1a100a';
    ctx.lineWidth = 0.004;
    ctx.beginPath();
    ctx.moveTo(s * 0.02, -0.02);
    ctx.quadraticCurveTo(s * 0.038, -0.029, s * 0.056, -0.019);
    ctx.stroke();
  }
  // 코
  ctx.strokeStyle = shade(look.skin, -0.35);
  ctx.lineWidth = 0.005;
  ctx.beginPath();
  ctx.moveTo(0.008, -0.01);
  ctx.quadraticCurveTo(0.014, 0.02, 0.01, 0.034);
  ctx.stroke();
  ctx.lineWidth = 0.004;
  for (const s of [-1, 1]) {
    ctx.beginPath();
    ctx.arc(s * 0.012, 0.038, 0.008, s > 0 ? -0.3 : P - 0.9, s > 0 ? 0.9 : P + 0.3);
    ctx.stroke();
  }
  ctx.fillStyle = 'rgba(255,230,200,0.25)';
  ctx.beginPath();
  ctx.ellipse(0, 0.028, 0.008, 0.006, 0, 0, P * 2);
  ctx.fill();
  // 입
  ctx.strokeStyle = shade(look.skin, -0.5);
  ctx.lineWidth = 0.005;
  ctx.beginPath();
  ctx.moveTo(-0.024, 0.068);
  ctx.quadraticCurveTo(0, 0.073, 0.024, 0.068);
  ctx.stroke();
  ctx.fillStyle = shade(look.skin, -0.18);
  ctx.beginPath();
  ctx.ellipse(0, 0.077, 0.016, 0.005, 0, 0, P * 2);
  ctx.fill();
  ctx.lineCap = 'butt';
  ctx.restore();
}
