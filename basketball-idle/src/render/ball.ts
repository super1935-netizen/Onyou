/** 농구공: 입체 그라데이션 + 솔기 + 하이라이트 */
export function drawBall(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, rot = 0, alpha = 1): void {
  if (alpha <= 0) return;
  ctx.save();
  ctx.globalAlpha *= alpha; // 반사 등 바깥 투명도와 곱해짐
  ctx.translate(x, y);
  ctx.rotate(rot);

  const g = ctx.createRadialGradient(-r * 0.35, -r * 0.4, r * 0.1, 0, 0, r);
  g.addColorStop(0, '#ffb26b');
  g.addColorStop(0.5, '#e86f1c');
  g.addColorStop(1, '#7a3006');
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(0, 0, r, 0, Math.PI * 2);
  ctx.fill();

  // 솔기
  ctx.save();
  ctx.clip();
  ctx.strokeStyle = 'rgba(35,14,2,0.9)';
  ctx.lineWidth = Math.max(0.8, r * 0.08);
  ctx.beginPath();
  ctx.moveTo(-r, 0);
  ctx.lineTo(r, 0);
  ctx.moveTo(0, -r);
  ctx.lineTo(0, r);
  ctx.stroke();
  ctx.beginPath();
  ctx.ellipse(-r * 1.05, 0, r * 0.62, r * 1.1, 0, -Math.PI / 2, Math.PI / 2);
  ctx.stroke();
  ctx.beginPath();
  ctx.ellipse(r * 1.05, 0, r * 0.62, r * 1.1, 0, Math.PI / 2, (Math.PI * 3) / 2);
  ctx.stroke();
  ctx.restore();

  // 하이라이트 (회전과 무관하게 왼쪽 위)
  ctx.rotate(-rot);
  ctx.fillStyle = 'rgba(255,255,255,0.28)';
  ctx.beginPath();
  ctx.ellipse(-r * 0.38, -r * 0.42, r * 0.32, r * 0.18, -0.6, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

/** 바닥 그림자. height 는 공이 바닥에서 떨어진 거리(px) */
export function drawBallShadow(ctx: CanvasRenderingContext2D, x: number, floorY: number, r: number, height: number): void {
  const k = Math.max(0.25, 1 - height / (r * 14));
  ctx.fillStyle = `rgba(0,0,0,${0.35 * k})`;
  ctx.beginPath();
  ctx.ellipse(x, floorY, r * 1.1 * k, r * 0.3 * k, 0, 0, Math.PI * 2);
  ctx.fill();
}
