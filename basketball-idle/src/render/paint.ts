import { shade, type Vec } from './util';

/** 주 조명 방향 (화면 왼쪽 위에서 비춤) — 모든 입체 음영이 이 방향을 기준으로 맞춰진다 */
export const LIGHT: Vec = { x: -0.6, y: -0.8 };
const OUTLINE = 'rgba(18,10,6,0.45)';

/**
 * 근육 굴곡이 있는 팔다리.
 * a→b 를 잇고, 시작 두께 wa · 중간 두께 wm(근육) · 끝 두께 wb.
 * 조명 쪽은 밝게, 반대쪽은 어둡게 + 반대쪽 가장자리에 경기장 역광(림 라이트).
 */
export function limb(ctx: CanvasRenderingContext2D, a: Vec, b: Vec, wa: number, wm: number, wb: number, color: string, outline = true): void {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const len = Math.hypot(dx, dy) || 1e-6;
  const nx = -dy / len;
  const ny = dx / len;
  const an = Math.atan2(ny, nx);
  const mx = (a.x + b.x) / 2;
  const my = (a.y + b.y) / 2;
  const co = 2 * wm - 0.5 * (wa + wb); // 2차 곡선 중간점이 wm 이 되도록 하는 제어점

  ctx.beginPath();
  ctx.moveTo(a.x + nx * wa, a.y + ny * wa);
  ctx.quadraticCurveTo(mx + nx * co, my + ny * co, b.x + nx * wb, b.y + ny * wb);
  ctx.arc(b.x, b.y, wb, an, an - Math.PI, true);
  ctx.quadraticCurveTo(mx - nx * co, my - ny * co, a.x - nx * wa, a.y - ny * wa);
  ctx.arc(a.x, a.y, wa, an + Math.PI, an, true);
  ctx.closePath();

  const lit = nx * LIGHT.x + ny * LIGHT.y > 0 ? 1 : -1;
  const w = Math.max(wa, wm, wb);
  const g = ctx.createLinearGradient(mx + nx * w * lit, my + ny * w * lit, mx - nx * w * lit, my - ny * w * lit);
  g.addColorStop(0, shade(color, 0.28));
  g.addColorStop(0.3, color);
  g.addColorStop(0.8, shade(color, -0.3));
  g.addColorStop(1, shade(color, -0.45));
  ctx.fillStyle = g;
  ctx.fill();
  if (outline) {
    ctx.strokeStyle = OUTLINE;
    ctx.lineWidth = Math.max(0.6, w * 0.1);
    ctx.stroke();
  }

  // 역광 (그림자 쪽 가장자리의 얇은 밝은 선)
  const s = -lit;
  ctx.beginPath();
  ctx.moveTo(a.x + nx * wa * s * 0.82, a.y + ny * wa * s * 0.82);
  ctx.quadraticCurveTo(mx + nx * co * s * 0.82, my + ny * co * s * 0.82, b.x + nx * wb * s * 0.82, b.y + ny * wb * s * 0.82);
  ctx.strokeStyle = 'rgba(255,236,210,0.28)';
  ctx.lineWidth = Math.max(0.5, w * 0.16);
  ctx.stroke();
}

/** 점 목록을 부드러운 닫힌 곡선으로 (중점 2차 곡선 보간) */
export function smoothPath(ctx: CanvasRenderingContext2D, pts: Vec[]): void {
  const n = pts.length;
  const mid = (i: number) => {
    const a = pts[i % n];
    const b = pts[(i + 1) % n];
    return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
  };
  ctx.beginPath();
  const m0 = mid(n - 1);
  ctx.moveTo(m0.x, m0.y);
  for (let i = 0; i < n; i++) {
    const m = mid(i);
    ctx.quadraticCurveTo(pts[i].x, pts[i].y, m.x, m.y);
  }
  ctx.closePath();
}

/** 면 채우기 + 조명 방향 그라데이션 + 외곽선 */
export function fillLit(ctx: CanvasRenderingContext2D, color: string, cx: number, cy: number, r: number, outline = true): void {
  const g = ctx.createLinearGradient(cx + LIGHT.x * r, cy + LIGHT.y * r, cx - LIGHT.x * r, cy - LIGHT.y * r);
  g.addColorStop(0, shade(color, 0.22));
  g.addColorStop(0.45, color);
  g.addColorStop(1, shade(color, -0.4));
  ctx.fillStyle = g;
  ctx.fill();
  if (outline) {
    ctx.strokeStyle = OUTLINE;
    ctx.lineWidth = Math.max(0.6, r * 0.05);
    ctx.stroke();
  }
}

/** 2관절 역운동학: 어깨 s 에서 목표 t 로 팔을 뻗을 때 팔꿈치 위치. outward: 팔꿈치가 향할 x 방향 */
export function solveIK(s: Vec, t: Vec, l1: number, l2: number, outward: number): { elbow: Vec; hand: Vec } {
  let dx = t.x - s.x;
  let dy = t.y - s.y;
  let d = Math.hypot(dx, dy) || 1e-6;
  const maxD = l1 + l2 - 1e-4;
  const minD = Math.abs(l1 - l2) + 1e-4;
  if (d > maxD) {
    dx *= maxD / d;
    dy *= maxD / d;
    d = maxD;
  } else if (d < minD) {
    dx *= minD / d;
    dy *= minD / d;
    d = minD;
  }
  const base = Math.atan2(dy, dx);
  const alpha = Math.acos(Math.max(-1, Math.min(1, (l1 * l1 + d * d - l2 * l2) / (2 * l1 * d))));
  const e1 = { x: s.x + Math.cos(base + alpha) * l1, y: s.y + Math.sin(base + alpha) * l1 };
  const e2 = { x: s.x + Math.cos(base - alpha) * l1, y: s.y + Math.sin(base - alpha) * l1 };
  const elbow = (e1.x - e2.x) * outward > 0 ? e1 : e2;
  return { elbow, hand: { x: s.x + dx, y: s.y + dy } };
}

/** 바닥 반사: 광택 있는 코트에 비친 모습 */
export function withReflection(ctx: CanvasRenderingContext2D, floorY: number, alpha: number, draw: () => void): void {
  ctx.save();
  ctx.translate(0, floorY * 2);
  ctx.scale(1, -1);
  ctx.globalAlpha = alpha;
  draw();
  ctx.restore();
}
