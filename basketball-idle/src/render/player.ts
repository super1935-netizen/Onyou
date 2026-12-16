import { fillLit, limb, smoothPath } from './paint';
import { lerp, shade, withAlpha, type Vec } from './util';

/**
 * 관절 각도로 정의하는 선수 자세 (오른쪽을 바라보는 옆모습 기준).
 * 팔·다리 각도: 0 = 바로 아래, + = 앞쪽(바라보는 방향)으로 회전. 단위 라디안.
 */
export interface Pose {
  /** 상체 기울기 (+ 앞으로 숙임) */
  lean: number;
  /** 고개 기울기 (- 위를 봄) */
  head: number;
  /** [위팔 각도, 팔꿈치 굽힘(+ 앞쪽)] — N = 카메라 쪽, F = 반대쪽 */
  armN: [number, number];
  armF: [number, number];
  /** [허벅지 각도, 무릎 굽힘(+ 뒤쪽)] */
  legN: [number, number];
  legF: [number, number];
  /** 발끝 내림 (0 = 바닥과 평행) */
  toeN: number;
  toeF: number;
}

export interface Look {
  skin: string;
  hair: string;
  jersey: string;
  trim: string;
  shoes: string;
  sole: string;
  number: string;
  /** 카메라 쪽 팔 압박 슬리브 */
  sleeve?: string;
  headband?: string;
  /** 턱수염 */
  beard?: boolean;
}

/** 신체 비율 (키 ≈ 1.95 단위) */
const B = { thigh: 0.46, shin: 0.45, foot: 0.2, torso: 0.6, neck: 0.065, head: 0.12, upper: 0.32, fore: 0.29 };

const P = Math.PI;
const pose = (p: Partial<Pose>): Pose => ({ lean: 0.1, head: 0, armN: [0.2, 0.3], armF: [-0.1, 0.3], legN: [0.15, 0.2], legF: [-0.1, 0.15], toeN: 0, toeF: 0, ...p });

/** 자세 라이브러리 */
export const POSES = {
  stand: pose({}),
  dribbleHigh: pose({ lean: 0.22, armN: [0.5, 0.75], armF: [-0.25, 0.9], legN: [0.45, 0.65], legF: [-0.2, 0.45] }),
  dribbleLow: pose({ lean: 0.3, armN: [0.35, 0.25], armF: [-0.3, 1.0], legN: [0.55, 0.85], legF: [-0.15, 0.6] }),
  shootSet: pose({ lean: 0.05, head: -0.15, armN: [2.25, 0.85], armF: [2.0, 1.1], legN: [0.55, 0.95], legF: [0.3, 0.8] }),
  shootRelease: pose({ lean: -0.02, head: -0.25, armN: [2.75, 0.08], armF: [2.4, 0.5], legN: [0.05, 0.05], legF: [-0.05, 0.1], toeN: 0.9, toeF: 0.8 }),
  defense: pose({ lean: 0.35, armN: [1.25, 0.35], armF: [0.85, 0.5], legN: [0.75, 1.05], legF: [-0.45, 0.25] }),
  stealReach: pose({ lean: 0.65, head: 0.15, armN: [1.15, 0.0], armF: [0.6, 0.4], legN: [1.0, 1.15], legF: [-0.6, 0.05], toeF: 0.4 }),
  chestPass: pose({ lean: 0.15, armN: [0.45, 1.65], armF: [0.3, 1.75], legN: [0.35, 0.5], legF: [-0.2, 0.3] }),
  passRelease: pose({ lean: 0.3, armN: [1.5, 0.05], armF: [1.4, 0.1], legN: [0.6, 0.6], legF: [-0.35, 0.1], toeF: 0.3 }),
  ready: pose({ lean: 0.12, armN: [1.8, 0.7], armF: [1.6, 0.8], legN: [0.4, 0.55], legF: [-0.2, 0.35] }),
  catch: pose({ lean: 0.0, head: -0.2, armN: [2.4, 0.3], armF: [2.2, 0.4], legN: [0.2, 0.2], legF: [-0.1, 0.15], toeN: 0.3, toeF: 0.3 }),
  boxOut: pose({ lean: 0.3, head: -0.3, armN: [1.95, 0.55], armF: [1.7, 0.7], legN: [0.7, 1.0], legF: [-0.35, 0.45] }),
  reboundReach: pose({ lean: -0.05, head: -0.4, armN: [2.9, 0.08], armF: [2.75, 0.12], legN: [0.2, 0.35], legF: [-0.2, 0.5], toeN: 0.9, toeF: 0.7 }),
} satisfies Record<string, Pose>;

const lerp2 = (a: [number, number], b: [number, number], t: number): [number, number] => [lerp(a[0], b[0], t), lerp(a[1], b[1], t)];

export function lerpPose(a: Pose, b: Pose, t: number): Pose {
  return {
    lean: lerp(a.lean, b.lean, t),
    head: lerp(a.head, b.head, t),
    armN: lerp2(a.armN, b.armN, t),
    armF: lerp2(a.armF, b.armF, t),
    legN: lerp2(a.legN, b.legN, t),
    legF: lerp2(a.legF, b.legF, t),
    toeN: lerp(a.toeN, b.toeN, t),
    toeF: lerp(a.toeF, b.toeF, t),
  };
}

const dir = (a: number): Vec => ({ x: Math.sin(a), y: Math.cos(a) });
const add = (p: Vec, v: Vec, s: number): Vec => ({ x: p.x + v.x * s, y: p.y + v.y * s });
const mix = (a: Vec, b: Vec, t: number): Vec => ({ x: lerp(a.x, b.x, t), y: lerp(a.y, b.y, t) });

interface LegJ { knee: Vec; ankle: Vec; footDir: Vec }
interface ArmJ { elbow: Vec; hand: Vec; foreDir: Vec }

function solveLeg(hip: Vec, [th, kn]: [number, number], toe: number): LegJ {
  const knee = add(hip, dir(th), B.thigh);
  const ankle = add(knee, dir(th - kn), B.shin);
  return { knee, ankle, footDir: dir(P / 2 - toe) };
}

function solveArm(sh: Vec, [up, el]: [number, number]): ArmJ {
  const elbow = add(sh, dir(up), B.upper);
  const foreDir = dir(up + el);
  return { elbow, hand: add(elbow, foreDir, B.fore), foreDir };
}

/** 그려진 선수의 주요 관절 화면 좌표 (공 위치 계산용) */
export interface PlayerJoints {
  handN: Vec;
  handF: Vec;
  head: Vec;
  hip: Vec;
  /** px / 신체단위 */
  scale: number;
}

type ToWorld = (u: Vec) => Vec;

/**
 * 옆모습 선수 그리기.
 * @param x 선수 중심 x, floorY 바닥 y, height 키(px), facing 1=오른쪽 -1=왼쪽, jump 점프 높이(px)
 */
export function drawPlayer(
  ctx: CanvasRenderingContext2D,
  p: Pose,
  x: number,
  floorY: number,
  height: number,
  look: Look,
  facing: 1 | -1 = 1,
  jump = 0,
  shadow = true,
): PlayerJoints {
  const S = height / 1.95;
  const hip: Vec = { x: 0, y: 0 };
  const tDir: Vec = { x: Math.sin(p.lean), y: -Math.cos(p.lean) };
  const fwd: Vec = { x: Math.cos(p.lean), y: Math.sin(p.lean) };
  const neck = add(hip, tDir, B.torso);
  const shoulder = add(hip, tDir, B.torso - 0.07);
  const headA = p.lean + p.head;
  const headC = add(neck, { x: Math.sin(headA), y: -Math.cos(headA) }, B.neck + B.head * 0.8);
  const legN = solveLeg(hip, p.legN, p.toeN);
  const legF = solveLeg(hip, p.legF, p.toeF);
  const shN = add(shoulder, fwd, 0.01);
  const shF = add(shoulder, fwd, -0.03);
  const armN = solveArm(shN, p.armN);
  const armF = solveArm(shF, p.armF);

  // 가장 낮은 발이 바닥에 닿도록
  const sole = (l: LegJ) => Math.max(l.ankle.y + 0.07, add(l.ankle, l.footDir, B.foot).y + 0.03);
  const bottom = Math.max(sole(legN), sole(legF));
  const W: ToWorld = (u) => ({ x: x + u.x * S * facing, y: floorY - jump + (u.y - bottom) * S });

  if (shadow) {
    const sk = Math.max(0.3, 1 - jump / (height * 0.6));
    const g = ctx.createRadialGradient(x, floorY, 0, x, floorY, S * 0.5 * sk);
    g.addColorStop(0, `rgba(0,0,0,${0.45 * sk})`);
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.ellipse(x + 0.05 * S * facing, floorY, S * 0.5 * sk, S * 0.09 * sk, 0, 0, P * 2);
    ctx.fill();
  }

  const far: Look = { ...look, skin: shade(look.skin, -0.3), jersey: shade(look.jersey, -0.32), shoes: shade(look.shoes, -0.28), trim: shade(look.trim, -0.3), sole: shade(look.sole, -0.3), sleeve: undefined };

  drawLeg(ctx, W, S, hip, legF, far);
  drawArm(ctx, W, S, armF, shF, far);
  drawTorso(ctx, W, S, hip, shoulder, neck, tDir, fwd, look);
  drawLeg(ctx, W, S, hip, legN, look);
  drawHead(ctx, W, S, neck, tDir, headC, headA, facing, look);
  drawArm(ctx, W, S, armN, shN, look);

  return { handN: W(armN.hand), handF: W(armF.hand), head: W(headC), hip: W(hip), scale: S };
}

// ───────────────────────── 다리 · 신발 ─────────────────────────

function drawLeg(ctx: CanvasRenderingContext2D, W: ToWorld, S: number, hip: Vec, j: LegJ, look: Look): void {
  const knee = W(j.knee);
  const ankle = W(j.ankle);
  limb(ctx, W(hip), knee, 0.1 * S, 0.105 * S, 0.064 * S, look.skin);
  // 종아리: 위쪽이 불룩한 근육
  limb(ctx, knee, W(mix(j.knee, j.ankle, 0.45)), 0.062 * S, 0.074 * S, 0.06 * S, look.skin, false);
  limb(ctx, W(mix(j.knee, j.ankle, 0.4)), ankle, 0.06 * S, 0.048 * S, 0.036 * S, look.skin);
  // 무릎 뼈 하이라이트
  ctx.fillStyle = 'rgba(255,230,200,0.12)';
  ctx.beginPath();
  ctx.ellipse(knee.x, knee.y, 0.045 * S, 0.035 * S, 0, 0, P * 2);
  ctx.fill();
  // 양말 (트림 줄무늬)
  const sockTop = W(mix(j.ankle, j.knee, 0.24));
  limb(ctx, ankle, sockTop, 0.042 * S, 0.043 * S, 0.045 * S, '#f4f4f4');
  limb(ctx, W(mix(j.ankle, j.knee, 0.18)), W(mix(j.ankle, j.knee, 0.21)), 0.044 * S, 0.044 * S, 0.044 * S, look.trim, false);

  // 반바지 (무릎 근처까지 오는 농구 반바지)
  const hemU = mix(hip, j.knee, 0.82);
  limb(ctx, W(hip), W(hemU), 0.125 * S, 0.12 * S, 0.112 * S, look.jersey);
  // 반바지 옆선 · 밑단
  const side = W(mix(hip, j.knee, 0.15));
  const hem = W(hemU);
  ctx.strokeStyle = look.trim;
  ctx.lineWidth = 0.02 * S;
  ctx.beginPath();
  ctx.moveTo(side.x, side.y);
  ctx.lineTo(hem.x, hem.y);
  ctx.stroke();
  const kd = W(j.knee);
  const ang = Math.atan2(kd.y - hem.y, kd.x - hem.x) + P / 2;
  ctx.lineWidth = 0.018 * S;
  ctx.beginPath();
  ctx.moveTo(hem.x - Math.cos(ang) * 0.1 * S, hem.y - Math.sin(ang) * 0.1 * S);
  ctx.lineTo(hem.x + Math.cos(ang) * 0.1 * S, hem.y + Math.sin(ang) * 0.1 * S);
  ctx.stroke();

  drawShoe(ctx, W, S, j, look);
}

/** 하이컷 농구화: 발 방향 좌표계(앞, 위)로 정의한 실루엣 */
function drawShoe(ctx: CanvasRenderingContext2D, W: ToWorld, S: number, j: LegJ, look: Look): void {
  const f = j.footDir;
  const up = { x: f.y, y: -f.x };
  const L = (a: number, b: number) => W({ x: j.ankle.x + f.x * a + up.x * b, y: j.ankle.y + f.y * a + up.y * b });
  // 갑피
  smoothPath(ctx, [L(-0.065, 0.1), L(-0.095, 0.02), L(-0.085, -0.07), L(0.2, -0.07), L(0.225, -0.035), L(0.17, 0.0), L(0.08, 0.04), L(0.035, 0.11)]);
  const c = L(0.06, 0);
  fillLit(ctx, look.shoes, c.x, c.y, 0.14 * S);
  // 미드솔
  smoothPath(ctx, [L(-0.092, -0.035), L(0.205, -0.04), L(0.228, -0.058), L(0.2, -0.078), L(-0.088, -0.078)]);
  ctx.fillStyle = look.sole;
  ctx.fill();
  ctx.strokeStyle = 'rgba(0,0,0,0.35)';
  ctx.lineWidth = Math.max(0.5, 0.008 * S);
  ctx.stroke();
  // 측면 스트라이프
  const a = L(-0.04, 0.02);
  const m = L(0.05, -0.02);
  const b = L(0.14, -0.025);
  ctx.strokeStyle = look.trim;
  ctx.lineWidth = 0.022 * S;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(a.x, a.y);
  ctx.quadraticCurveTo(m.x, m.y, b.x, b.y);
  ctx.stroke();
  // 끈
  ctx.strokeStyle = 'rgba(255,255,255,0.85)';
  ctx.lineWidth = Math.max(0.6, 0.01 * S);
  for (let i = 0; i < 3; i++) {
    const p1 = L(0.05 + i * 0.035, 0.065 - i * 0.022);
    const p2 = L(0.075 + i * 0.035, 0.05 - i * 0.022);
    ctx.beginPath();
    ctx.moveTo(p1.x, p1.y);
    ctx.lineTo(p2.x, p2.y);
    ctx.stroke();
  }
  // 뒤꿈치 탭
  const h1 = L(-0.07, 0.1);
  const h2 = L(-0.09, 0.04);
  ctx.strokeStyle = look.sole;
  ctx.lineWidth = 0.02 * S;
  ctx.beginPath();
  ctx.moveTo(h1.x, h1.y);
  ctx.lineTo(h2.x, h2.y);
  ctx.stroke();
  ctx.lineCap = 'butt';
}

// ───────────────────────── 팔 · 손 ─────────────────────────

function drawArm(ctx: CanvasRenderingContext2D, W: ToWorld, S: number, j: ArmJ, sh: Vec, look: Look): void {
  const s = W(sh);
  const e = W(j.elbow);
  const skinOrSleeve = look.sleeve ?? look.skin;
  // 위팔 (이두·삼두 굴곡), 아래팔 (전완근)
  limb(ctx, s, e, 0.072 * S, 0.074 * S, 0.046 * S, skinOrSleeve);
  limb(ctx, e, W(add(j.elbow, j.foreDir, B.fore * 0.95)), 0.048 * S, 0.056 * S, 0.034 * S, skinOrSleeve);
  if (look.sleeve) {
    // 손목 밴드
    limb(ctx, W(add(j.elbow, j.foreDir, B.fore * 0.82)), W(add(j.elbow, j.foreDir, B.fore * 0.97)), 0.04 * S, 0.04 * S, 0.038 * S, look.trim);
  }
  drawHand(ctx, W, S, j.hand, j.foreDir, look.skin);
}

function drawHand(ctx: CanvasRenderingContext2D, W: ToWorld, S: number, wrist: Vec, d: Vec, skin: string): void {
  const n = { x: -d.y, y: d.x };
  // 손바닥 + 손가락 (벙어리장갑 형태) + 엄지
  limb(ctx, W(wrist), W(add(wrist, d, 0.09)), 0.034 * S, 0.042 * S, 0.028 * S, skin);
  limb(ctx, W(add(add(wrist, d, 0.015), n, 0.03)), W(add(add(wrist, d, 0.06), n, 0.045)), 0.017 * S, 0.016 * S, 0.012 * S, shade(skin, -0.05));
  // 손가락 마디선
  ctx.strokeStyle = withAlpha(shade(skin, -0.5), 0.5);
  ctx.lineWidth = Math.max(0.5, 0.006 * S);
  for (let i = 0; i < 2; i++) {
    const c = W(add(add(wrist, d, 0.06), n, -0.012 + i * 0.016));
    const c2 = W(add(add(wrist, d, 0.088), n, -0.012 + i * 0.016));
    ctx.beginPath();
    ctx.moveTo(c.x, c.y);
    ctx.lineTo(c2.x, c2.y);
    ctx.stroke();
  }
}

// ───────────────────────── 몸통 ─────────────────────────

function drawTorso(ctx: CanvasRenderingContext2D, W: ToWorld, S: number, hip: Vec, sh: Vec, neck: Vec, t: Vec, f: Vec, look: Look): void {
  const mid = mix(hip, sh, 0.55);
  const at = (base: Vec, fo: number, to: number) => W(add(add(base, f, fo), t, to));

  // 엉덩이 (반바지)
  const hp = W(hip);
  ctx.beginPath();
  ctx.arc(hp.x, hp.y + 0.02 * S, 0.13 * S, 0, P * 2);
  fillLit(ctx, shade(look.jersey, -0.08), hp.x, hp.y, 0.16 * S);

  // 목 (흉쇄유돌근 음영)
  limb(ctx, W(add(neck, t, -0.06)), W(add(neck, t, 0.07)), 0.058 * S, 0.052 * S, 0.05 * S, look.skin);

  // 몸통 실루엣: 가슴은 앞으로, 등은 날개뼈 굴곡
  smoothPath(ctx, [
    at(hip, 0.14, -0.04),
    at(mid, 0.2, -0.08),
    at(mid, 0.235, 0.1),
    at(sh, 0.16, 0.0),
    at(sh, 0.06, 0.06),
    at(sh, -0.1, 0.07),
    at(sh, -0.17, -0.02),
    at(mid, -0.2, 0.08),
    at(mid, -0.19, -0.1),
    at(hip, -0.16, -0.04),
  ]);
  const c = W(mid);
  fillLit(ctx, look.jersey, c.x, c.y, 0.3 * S);

  // 메시 원단 질감 (미세한 점)
  ctx.save();
  ctx.clip();
  ctx.fillStyle = 'rgba(0,0,0,0.08)';
  const step = Math.max(2.2, 0.03 * S);
  for (let yy = c.y - 0.35 * S; yy < c.y + 0.35 * S; yy += step) {
    for (let xx = c.x - 0.3 * S + ((yy / step) % 2) * step * 0.5; xx < c.x + 0.3 * S; xx += step) ctx.fillRect(xx, yy, 0.8, 0.8);
  }
  // 옷 주름 (허리 쪽)
  ctx.strokeStyle = 'rgba(0,0,0,0.18)';
  ctx.lineWidth = 0.012 * S;
  for (let i = 0; i < 2; i++) {
    const a = at(hip, -0.05 + i * 0.09, 0.12 + i * 0.05);
    const b = at(hip, 0.06 + i * 0.07, 0.2 + i * 0.05);
    const m = at(hip, 0.02 + i * 0.08, 0.13 + i * 0.05);
    ctx.beginPath();
    ctx.moveTo(a.x, a.y);
    ctx.quadraticCurveTo(m.x, m.y, b.x, b.y);
    ctx.stroke();
  }
  ctx.restore();

  // 옆구리 패널 스트라이프
  ctx.strokeStyle = look.trim;
  ctx.lineWidth = 0.028 * S;
  const s1 = at(hip, -0.01, 0.02);
  const s2 = at(sh, -0.02, -0.12);
  ctx.beginPath();
  ctx.moveTo(s1.x, s1.y);
  ctx.lineTo(s2.x, s2.y);
  ctx.stroke();

  // 어깨 (삼각근): 민소매라 피부가 드러남
  const delt = at(sh, -0.01, -0.01);
  ctx.beginPath();
  ctx.ellipse(delt.x, delt.y, 0.08 * S, 0.075 * S, 0, 0, P * 2);
  fillLit(ctx, look.skin, delt.x, delt.y, 0.08 * S);

  // 암홀 트림 (어깨 둘레)
  const ah1 = at(sh, 0.11, -0.12);
  const ah2 = at(sh, 0.0, 0.1);
  const ah3 = at(sh, -0.12, -0.1);
  ctx.strokeStyle = look.trim;
  ctx.lineWidth = 0.022 * S;
  ctx.beginPath();
  ctx.moveTo(ah1.x, ah1.y);
  ctx.quadraticCurveTo(ah2.x, ah2.y, ah3.x, ah3.y);
  ctx.stroke();
  // 넥라인 트림
  const n1 = at(neck, 0.07, -0.07);
  const n2 = at(neck, 0.0, -0.01);
  const n3 = at(neck, -0.06, -0.02);
  ctx.beginPath();
  ctx.moveTo(n1.x, n1.y);
  ctx.quadraticCurveTo(n2.x, n2.y, n3.x, n3.y);
  ctx.stroke();
  // 허리 밴드
  ctx.strokeStyle = shade(look.jersey, -0.5);
  ctx.lineWidth = 0.035 * S;
  const wb1 = at(hip, 0.13, 0.03);
  const wb2 = at(hip, -0.15, 0.03);
  ctx.beginPath();
  ctx.moveTo(wb1.x, wb1.y);
  ctx.lineTo(wb2.x, wb2.y);
  ctx.stroke();

  // 등번호 (옆구리 쪽 작은 번호)
  const np = at(mid, 0.06, 0.05);
  ctx.save();
  ctx.translate(np.x, np.y);
  ctx.font = `900 ${Math.round(0.16 * S)}px sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.lineWidth = 0.025 * S;
  ctx.strokeStyle = shade(look.jersey, -0.5);
  ctx.strokeText(look.number, 0, 0);
  ctx.fillStyle = look.trim;
  ctx.fillText(look.number, 0, 0);
  ctx.restore();
}

// ───────────────────────── 머리 (옆얼굴) ─────────────────────────

function drawHead(ctx: CanvasRenderingContext2D, W: ToWorld, S: number, _neck: Vec, _t: Vec, c: Vec, ang: number, facing: 1 | -1, look: Look): void {
  const hc = W(c);
  ctx.save();
  ctx.translate(hc.x, hc.y);
  ctx.scale(facing * S, S);
  ctx.rotate(ang);
  const lw = (px: number) => px / S;
  const v = (x: number, y: number): Vec => ({ x, y });

  // 옆얼굴 윤곽: 뒤통수 → 이마 → 눈썹뼈 → 코 → 입술 → 턱 → 목
  const profile = [
    v(-0.07, -0.105), v(0.02, -0.128), v(0.082, -0.085), v(0.1, -0.035), v(0.096, -0.015), v(0.128, 0.03), v(0.1, 0.045),
    v(0.106, 0.062), v(0.097, 0.072), v(0.104, 0.084), v(0.088, 0.118), v(0.03, 0.128), v(-0.025, 0.09), v(-0.07, 0.065), v(-0.112, -0.01),
  ];
  smoothPath(ctx, profile);
  const g = ctx.createRadialGradient(0.05, -0.04, 0.01, 0, 0, 0.14);
  g.addColorStop(0, shade(look.skin, 0.18));
  g.addColorStop(0.6, look.skin);
  g.addColorStop(1, shade(look.skin, -0.35));
  ctx.fillStyle = g;
  ctx.fill();
  ctx.strokeStyle = 'rgba(18,10,6,0.45)';
  ctx.lineWidth = lw(Math.max(0.6, 0.01 * S));
  ctx.stroke();

  ctx.save();
  smoothPath(ctx, profile);
  ctx.clip();
  // 광대·볼 하이라이트, 턱 그림자
  ctx.fillStyle = 'rgba(255,225,190,0.18)';
  ctx.beginPath();
  ctx.ellipse(0.065, 0.02, 0.025, 0.018, 0, 0, P * 2);
  ctx.fill();
  ctx.fillStyle = 'rgba(0,0,0,0.12)';
  ctx.beginPath();
  ctx.ellipse(0.02, 0.11, 0.06, 0.025, 0, 0, P * 2);
  ctx.fill();
  if (look.beard) {
    ctx.fillStyle = withAlpha(look.hair, 0.55);
    ctx.beginPath();
    ctx.moveTo(0.104, 0.084);
    ctx.quadraticCurveTo(0.09, 0.125, 0.03, 0.13);
    ctx.lineTo(-0.03, 0.07);
    ctx.quadraticCurveTo(0.03, 0.08, 0.06, 0.06);
    ctx.closePath();
    ctx.fill();
  }
  // 머리카락: 짧은 크롭컷 (헤어라인을 따라)
  ctx.fillStyle = look.hair;
  ctx.beginPath();
  ctx.moveTo(0.078, -0.07);
  ctx.quadraticCurveTo(0.05, -0.09, 0.0, -0.085);
  ctx.quadraticCurveTo(-0.03, -0.05, -0.02, -0.01);
  ctx.quadraticCurveTo(-0.045, 0.035, -0.08, 0.05);
  ctx.lineTo(-0.2, 0.05);
  ctx.lineTo(-0.2, -0.2);
  ctx.lineTo(0.12, -0.2);
  ctx.closePath();
  ctx.fill();
  // 머리카락 질감
  ctx.strokeStyle = withAlpha(shade(look.hair, 0.35), 0.45);
  ctx.lineWidth = lw(0.7);
  for (let i = 0; i < 14; i++) {
    const a = P * (1.05 + (i / 13) * 0.75);
    const r = 0.1 + (i % 3) * 0.008;
    const x0 = Math.cos(a) * r - 0.01;
    const y0 = Math.sin(a) * r;
    ctx.beginPath();
    ctx.arc(x0, y0, 0.008, 0, P);
    ctx.stroke();
  }
  // 헤어밴드
  if (look.headband) {
    ctx.strokeStyle = look.headband;
    ctx.lineWidth = 0.028;
    ctx.beginPath();
    ctx.moveTo(-0.2, -0.04);
    ctx.lineTo(0.2, -0.085);
    ctx.stroke();
    ctx.strokeStyle = 'rgba(0,0,0,0.15)';
    ctx.lineWidth = 0.006;
    ctx.beginPath();
    ctx.moveTo(-0.2, -0.027);
    ctx.lineTo(0.2, -0.072);
    ctx.stroke();
  }
  ctx.restore();

  // 귀
  ctx.fillStyle = shade(look.skin, -0.12);
  ctx.beginPath();
  ctx.ellipse(-0.012, 0.005, 0.022, 0.032, 0.15, 0, P * 2);
  ctx.fill();
  ctx.strokeStyle = shade(look.skin, -0.45);
  ctx.lineWidth = 0.005;
  ctx.beginPath();
  ctx.arc(-0.01, 0.005, 0.013, -P * 0.4, P * 0.6);
  ctx.stroke();
  // 눈: 흰자 + 홍채 + 눈꺼풀
  ctx.fillStyle = '#f3efe9';
  ctx.beginPath();
  ctx.ellipse(0.07, -0.02, 0.016, 0.009, 0.1, 0, P * 2);
  ctx.fill();
  ctx.fillStyle = '#2a1a10';
  ctx.beginPath();
  ctx.arc(0.077, -0.019, 0.0075, 0, P * 2);
  ctx.fill();
  ctx.strokeStyle = '#1a100a';
  ctx.lineWidth = 0.005;
  ctx.beginPath();
  ctx.moveTo(0.054, -0.026);
  ctx.quadraticCurveTo(0.072, -0.033, 0.087, -0.024);
  ctx.stroke();
  // 눈썹
  ctx.strokeStyle = look.hair;
  ctx.lineWidth = 0.011;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(0.048, -0.043);
  ctx.quadraticCurveTo(0.072, -0.05, 0.095, -0.04);
  ctx.stroke();
  // 콧망울 · 입
  ctx.strokeStyle = shade(look.skin, -0.45);
  ctx.lineWidth = 0.005;
  ctx.beginPath();
  ctx.arc(0.104, 0.034, 0.01, P * 0.6, P * 1.6);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(0.085, 0.073);
  ctx.lineTo(0.1, 0.072);
  ctx.stroke();
  ctx.lineCap = 'butt';
  ctx.restore();
}

/** 리그별 팀 컬러 */
export const TEAM_COLORS = ['#2e7d32', '#1565c0', '#6a1b9a', '#c62828', '#ef6c00', '#00838f', '#212121'];

export function playerLook(league: number, number = '7'): Look {
  return {
    skin: '#c98b5e',
    hair: '#1a120c',
    jersey: TEAM_COLORS[league % TEAM_COLORS.length],
    trim: league === TEAM_COLORS.length - 1 ? '#ffd54f' : '#ffffff',
    shoes: '#f5f5f5',
    sole: '#d84315',
    number,
    sleeve: '#151515',
    headband: '#ffffff',
  };
}

export const RIVAL_LOOK: Look = {
  skin: '#e0ac69',
  hair: '#3b2414',
  jersey: '#b71c1c',
  trim: '#ffeb3b',
  shoes: '#212121',
  sole: '#ffffff',
  number: '3',
  beard: true,
};
