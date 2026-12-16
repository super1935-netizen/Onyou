import { lerp, shade, type Vec } from './util';

/**
 * 관절 각도로 정의하는 선수 자세 (오른쪽을 바라보는 옆모습 기준).
 * 팔·다리 각도: 0 = 바로 아래, + = 앞쪽(바라보는 방향)으로 회전. 단위 라디안.
 */
export interface Pose {
  /** 상체 기울기 (+ 앞으로 숙임) */
  lean: number;
  /** 고개 기울기 */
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
}

/** 신체 비율 (키 ≈ 1.95 단위) */
const B = { thigh: 0.46, shin: 0.45, foot: 0.2, torso: 0.6, neck: 0.09, head: 0.12, upper: 0.32, fore: 0.3 };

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

interface LegJ { knee: Vec; ankle: Vec; heel: Vec; toe: Vec; footDir: Vec }
interface ArmJ { elbow: Vec; hand: Vec }

function solveLeg(hip: Vec, [th, kn]: [number, number], toe: number): LegJ {
  const knee = add(hip, dir(th), B.thigh);
  const ankle = add(knee, dir(th - kn), B.shin);
  const footDir = dir(P / 2 - toe);
  return { knee, ankle, heel: add(ankle, footDir, -0.05), toe: add(ankle, footDir, B.foot), footDir };
}

function solveArm(sh: Vec, [up, el]: [number, number]): ArmJ {
  const elbow = add(sh, dir(up), B.upper);
  return { elbow, hand: add(elbow, dir(up + el), B.fore) };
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

/**
 * 선수 그리기.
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
  const armN = solveArm(add(shoulder, fwd, 0.01), p.armN);
  const armF = solveArm(add(shoulder, fwd, -0.03), p.armF);

  // 가장 낮은 발이 바닥에 닿도록
  const bottom = Math.max(legN.ankle.y + 0.07, legN.toe.y + 0.03, legF.ankle.y + 0.07, legF.toe.y + 0.03);
  const W = (u: Vec): Vec => ({ x: x + u.x * S * facing, y: floorY - jump + (u.y - bottom) * S });

  // 그림자
  const sk = Math.max(0.3, 1 - jump / (height * 0.6));
  ctx.fillStyle = `rgba(0,0,0,${0.38 * sk})`;
  ctx.beginPath();
  ctx.ellipse(x + 0.05 * S * facing, floorY, S * 0.42 * sk, S * 0.07 * sk, 0, 0, P * 2);
  ctx.fill();

  const far: Look = { ...look, skin: shade(look.skin, -0.28), jersey: shade(look.jersey, -0.3), shoes: shade(look.shoes, -0.25), trim: shade(look.trim, -0.3), sleeve: undefined };

  drawLeg(ctx, W, S, hip, legF, far);
  drawArm(ctx, W, S, armF, add(shoulder, fwd, -0.03), far);
  drawTorso(ctx, W, S, hip, shoulder, neck, tDir, fwd, look);
  drawLeg(ctx, W, S, hip, legN, look);
  drawHead(ctx, W, S, neck, headC, headA, facing, look);
  drawArm(ctx, W, S, armN, add(shoulder, fwd, 0.01), look);

  return { handN: W(armN.hand), handF: W(armF.hand), head: W(headC), hip: W(hip), scale: S };
}

type ToWorld = (u: Vec) => Vec;

/** 끝이 둥근 사다리꼴 팔다리 (원통 느낌의 그라데이션) */
function limb(ctx: CanvasRenderingContext2D, a: Vec, b: Vec, wa: number, wb: number, base: string): void {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const len = Math.hypot(dx, dy) || 1;
  const nx = -dy / len;
  const ny = dx / len;
  const g = ctx.createLinearGradient(a.x + nx * wa, a.y + ny * wa, a.x - nx * wa, a.y - ny * wa);
  g.addColorStop(0, shade(base, 0.22));
  g.addColorStop(0.45, base);
  g.addColorStop(1, shade(base, -0.35));
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.moveTo(a.x + nx * wa, a.y + ny * wa);
  ctx.lineTo(b.x + nx * wb, b.y + ny * wb);
  ctx.lineTo(b.x - nx * wb, b.y - ny * wb);
  ctx.lineTo(a.x - nx * wa, a.y - ny * wa);
  ctx.closePath();
  ctx.moveTo(a.x + wa, a.y);
  ctx.arc(a.x, a.y, wa, 0, P * 2);
  ctx.moveTo(b.x + wb, b.y);
  ctx.arc(b.x, b.y, wb, 0, P * 2);
  ctx.fill();
}

function drawLeg(ctx: CanvasRenderingContext2D, W: ToWorld, S: number, hip: Vec, j: LegJ, look: Look): void {
  const knee = W(j.knee);
  const ankle = W(j.ankle);
  // 허벅지 · 종아리
  limb(ctx, W(hip), knee, 0.1 * S, 0.06 * S, look.skin);
  limb(ctx, knee, mix(knee, ankle, 0.35), 0.06 * S, 0.062 * S, look.skin);
  limb(ctx, mix(knee, ankle, 0.35), ankle, 0.062 * S, 0.035 * S, look.skin);
  // 무릎 보호대 느낌의 하이라이트
  ctx.fillStyle = 'rgba(255,255,255,0.08)';
  ctx.beginPath();
  ctx.arc(knee.x, knee.y, 0.05 * S, 0, P * 2);
  ctx.fill();
  // 양말
  limb(ctx, ankle, W(mix(j.ankle, j.knee, 0.22)), 0.04 * S, 0.042 * S, '#f2f2f2');
  // 반바지 (허벅지 위쪽을 덮음)
  limb(ctx, W(hip), W(mix(hip, j.knee, 0.86)), 0.13 * S, 0.105 * S, look.jersey);
  const hem = W(mix(hip, j.knee, 0.86));
  ctx.strokeStyle = look.trim;
  ctx.lineWidth = 0.022 * S;
  ctx.beginPath();
  const kd = W(j.knee);
  const ang = Math.atan2(kd.y - hem.y, kd.x - hem.x) + P / 2;
  ctx.moveTo(hem.x - Math.cos(ang) * 0.1 * S, hem.y - Math.sin(ang) * 0.1 * S);
  ctx.lineTo(hem.x + Math.cos(ang) * 0.1 * S, hem.y + Math.sin(ang) * 0.1 * S);
  ctx.lineWidth = 0.015 * S;
  ctx.stroke();
  // 농구화 (발목을 덮는 하이컷)
  const down: Vec = { x: -j.footDir.y, y: j.footDir.x };
  const heel = W(add(j.heel, down, 0.01));
  const toe = W(add(j.toe, down, 0.015));
  limb(ctx, W(add(j.ankle, down, -0.01)), W(mix(j.heel, j.toe, 0.45)), 0.052 * S, 0.05 * S, look.shoes);
  limb(ctx, heel, toe, 0.045 * S, 0.035 * S, look.shoes);
  limb(ctx, W(add(j.heel, down, 0.05)), W(add(j.toe, down, 0.045)), 0.016 * S, 0.014 * S, look.sole);
  // 신발 포인트 라인
  ctx.strokeStyle = look.trim;
  ctx.lineWidth = 0.014 * S;
  ctx.beginPath();
  const s1 = W(add(mix(j.heel, j.toe, 0.15), down, -0.005));
  const s2 = W(add(mix(j.heel, j.toe, 0.75), down, 0.02));
  ctx.moveTo(s1.x, s1.y);
  ctx.lineTo(s2.x, s2.y);
  ctx.stroke();
}

function drawArm(ctx: CanvasRenderingContext2D, W: ToWorld, S: number, j: ArmJ, sh: Vec, look: Look): void {
  const s = W(sh);
  const e = W(j.elbow);
  const h = W(j.hand);
  limb(ctx, s, e, 0.066 * S, 0.044 * S, look.sleeve ?? look.skin);
  limb(ctx, e, h, 0.042 * S, 0.032 * S, look.sleeve ?? look.skin);
  if (look.sleeve) {
    // 손목 밴드 + 손
    ctx.fillStyle = look.trim;
    ctx.beginPath();
    ctx.arc(h.x, h.y, 0.034 * S, 0, P * 2);
    ctx.fill();
  }
  const g = ctx.createRadialGradient(h.x - 0.01 * S, h.y - 0.015 * S, 0.005 * S, h.x, h.y, 0.05 * S);
  g.addColorStop(0, shade(look.skin, 0.15));
  g.addColorStop(1, shade(look.skin, -0.25));
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.ellipse(h.x, h.y, 0.045 * S, 0.04 * S, 0, 0, P * 2);
  ctx.fill();
}

function drawTorso(ctx: CanvasRenderingContext2D, W: ToWorld, S: number, hip: Vec, sh: Vec, neck: Vec, t: Vec, f: Vec, look: Look): void {
  const mid = mix(hip, sh, 0.55);
  const hipF = W(add(hip, f, 0.13));
  const hipB = W(add(hip, f, -0.15));
  const shF = W(add(add(sh, f, 0.14), t, 0.02));
  const shB = W(add(add(sh, f, -0.15), t, 0.04));
  const chest = W(add(mid, f, 0.24));
  const back = W(add(mid, f, -0.2));

  // 엉덩이 (반바지)
  const hp = W(hip);
  ctx.fillStyle = shade(look.jersey, -0.08);
  ctx.beginPath();
  ctx.arc(hp.x, hp.y + 0.03 * S, 0.15 * S, 0, P * 2);
  ctx.fill();

  // 목
  limb(ctx, W(add(neck, t, -0.05)), W(add(neck, t, 0.06)), 0.052 * S, 0.048 * S, look.skin);

  // 저지 몸통
  const g = ctx.createLinearGradient(back.x, back.y, chest.x, chest.y);
  g.addColorStop(0, shade(look.jersey, -0.35));
  g.addColorStop(0.55, look.jersey);
  g.addColorStop(1, shade(look.jersey, 0.18));
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.moveTo(hipF.x, hipF.y);
  ctx.quadraticCurveTo(chest.x, chest.y, shF.x, shF.y);
  ctx.lineTo(shB.x, shB.y);
  ctx.quadraticCurveTo(back.x, back.y, hipB.x, hipB.y);
  ctx.closePath();
  ctx.fill();

  // 옆선 스트라이프 + 허리 밴드 + 암홀
  ctx.strokeStyle = look.trim;
  ctx.lineWidth = 0.025 * S;
  ctx.beginPath();
  const a = W(add(hip, f, -0.01));
  const b = W(add(sh, f, -0.01));
  ctx.moveTo(a.x, a.y);
  ctx.lineTo(b.x, b.y);
  ctx.stroke();
  // 어깨 (삼각근)
  const delt = W(add(sh, t, -0.02));
  ctx.fillStyle = shade(look.skin, -0.05);
  ctx.beginPath();
  ctx.arc(delt.x, delt.y, 0.07 * S, 0, P * 2);
  ctx.fill();
  ctx.strokeStyle = shade(look.jersey, -0.45);
  ctx.lineWidth = 0.03 * S;
  ctx.beginPath();
  const wb1 = W(add(add(hip, t, 0.06), f, 0.12));
  const wb2 = W(add(add(hip, t, 0.06), f, -0.14));
  ctx.moveTo(wb1.x, wb1.y);
  ctx.lineTo(wb2.x, wb2.y);
  ctx.stroke();

  // 등번호 (가슴 옆쪽 작은 번호)
  const np = W(add(add(mid, f, 0.05), t, 0.08));
  ctx.save();
  ctx.translate(np.x, np.y);
  ctx.fillStyle = look.trim;
  ctx.font = `900 ${Math.round(0.16 * S)}px sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(look.number, 0, 0);
  ctx.restore();
}

function drawHead(ctx: CanvasRenderingContext2D, W: ToWorld, S: number, _neck: Vec, c: Vec, ang: number, facing: 1 | -1, look: Look): void {
  const hc = W(c);
  ctx.save();
  ctx.translate(hc.x, hc.y);
  ctx.scale(facing, 1);
  ctx.rotate(ang);
  const rx = 0.1 * S;
  const ry = 0.12 * S;

  // 얼굴
  const g = ctx.createRadialGradient(rx * 0.35, -ry * 0.3, rx * 0.1, 0, 0, ry * 1.1);
  g.addColorStop(0, shade(look.skin, 0.15));
  g.addColorStop(1, shade(look.skin, -0.3));
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.ellipse(0, 0, rx, ry, 0, 0, P * 2);
  ctx.fill();
  // 턱선
  ctx.beginPath();
  ctx.ellipse(rx * 0.35, ry * 0.55, rx * 0.6, ry * 0.4, 0.3, 0, P * 2);
  ctx.fill();
  // 코
  ctx.fillStyle = shade(look.skin, -0.12);
  ctx.beginPath();
  ctx.moveTo(rx * 0.9, -ry * 0.05);
  ctx.lineTo(rx * 1.18, ry * 0.22);
  ctx.lineTo(rx * 0.9, ry * 0.3);
  ctx.fill();
  // 머리카락 (짧은 페이드 컷)
  ctx.fillStyle = look.hair;
  ctx.beginPath();
  ctx.ellipse(-rx * 0.05, -ry * 0.08, rx * 1.06, ry * 1.0, 0, P * 0.72, P * 1.86);
  ctx.quadraticCurveTo(rx * 0.3, -ry * 0.55, -rx * 0.3, -ry * 0.25);
  ctx.closePath();
  ctx.fill();
  // 귀
  ctx.fillStyle = shade(look.skin, -0.2);
  ctx.beginPath();
  ctx.ellipse(-rx * 0.15, ry * 0.08, rx * 0.17, ry * 0.2, 0, 0, P * 2);
  ctx.fill();
  // 눈 · 눈썹
  ctx.fillStyle = '#1b1b1b';
  ctx.beginPath();
  ctx.ellipse(rx * 0.62, -ry * 0.05, rx * 0.09, ry * 0.07, 0, 0, P * 2);
  ctx.fill();
  ctx.strokeStyle = look.hair;
  ctx.lineWidth = 0.018 * S;
  ctx.beginPath();
  ctx.moveTo(rx * 0.45, -ry * 0.22);
  ctx.lineTo(rx * 0.85, -ry * 0.2);
  ctx.stroke();
  // 입
  ctx.strokeStyle = shade(look.skin, -0.45);
  ctx.lineWidth = 0.012 * S;
  ctx.beginPath();
  ctx.moveTo(rx * 0.75, ry * 0.52);
  ctx.lineTo(rx * 0.95, ry * 0.5);
  ctx.stroke();
  // 헤어밴드
  if (look.headband) {
    ctx.save();
    ctx.beginPath();
    ctx.ellipse(-rx * 0.05, -ry * 0.08, rx * 1.08, ry * 1.02, 0, 0, P * 2);
    ctx.clip();
    ctx.strokeStyle = look.headband;
    ctx.lineWidth = 0.05 * S;
    ctx.beginPath();
    ctx.moveTo(-rx * 1.2, -ry * 0.18);
    ctx.lineTo(rx * 1.2, -ry * 0.5);
    ctx.stroke();
    ctx.restore();
  }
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
};
