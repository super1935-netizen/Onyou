const UNITS = ['', 'K', 'M', 'B', 'T'];

/** 방치형 게임용 큰 수 표기: 1.23K, 4.56M ... T 이후로는 aa, ab, ac ... */
export function formatNumber(n: number): string {
  if (!isFinite(n)) return '∞';
  if (n < 0) return '-' + formatNumber(-n);
  if (n < 1000) return n < 10 && n % 1 !== 0 ? n.toFixed(1) : Math.floor(n).toString();
  const tier = Math.floor(Math.log10(n) / 3);
  const scaled = n / Math.pow(1000, tier);
  const digits = scaled >= 100 ? 0 : scaled >= 10 ? 1 : 2;
  return scaled.toFixed(digits) + unitName(tier);
}

function unitName(tier: number): string {
  if (tier < UNITS.length) return UNITS[tier];
  const i = tier - UNITS.length;
  const a = 'a'.charCodeAt(0);
  return String.fromCharCode(a + Math.floor(i / 26)) + String.fromCharCode(a + (i % 26));
}

export function formatDuration(ms: number): string {
  const s = Math.floor(ms / 1000);
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  if (h > 0) return `${h}시간 ${m}분`;
  if (m > 0) return `${m}분 ${sec}초`;
  return `${sec}초`;
}
