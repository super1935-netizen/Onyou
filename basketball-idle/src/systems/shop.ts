import type { GameState } from '../core/state';
import { formatNumber } from '../core/format';
import { addGold, incomePerSecond } from './economy';

/**
 * 인앱 상품 정의. id 는 Play Console 에 등록할 "제품 ID" 와 똑같아야 한다.
 * permanent: 한 번 사면 영구 (Play 에서 '소비하지 않는' 상품) — 재설치해도 복원됨
 * consumable: 여러 번 살 수 있는 상품 (구매 후 소비 처리)
 */
export type ProductId = 'starter_pack' | 'remove_ads' | 'income_boost' | 'gold_small' | 'gold_large' | 'energy_pack';

export interface ProductDef {
  id: ProductId;
  kind: 'permanent' | 'consumable';
  name: string;
  icon: string;
  /** Play Console 에서 가격을 못 불러올 때(개발 모드) 보여줄 권장가 */
  fallbackPrice: string;
  badge?: string;
}

export const PRODUCTS: ProductDef[] = [
  { id: 'starter_pack', kind: 'permanent', name: '스타터 패키지', icon: '🎁', fallbackPrice: '₩1,200', badge: '1회 한정' },
  { id: 'remove_ads', kind: 'permanent', name: '광고 제거', icon: '🚫', fallbackPrice: '₩5,900', badge: '인기' },
  { id: 'income_boost', kind: 'permanent', name: 'VIP 수익 2배', icon: '👑', fallbackPrice: '₩9,900' },
  { id: 'gold_small', kind: 'consumable', name: '골드 주머니', icon: '💰', fallbackPrice: '₩1,200' },
  { id: 'gold_large', kind: 'consumable', name: '골드 금고', icon: '🏦', fallbackPrice: '₩5,900', badge: '최고 효율' },
  { id: 'energy_pack', kind: 'consumable', name: '에너지 드링크', icon: '🔋', fallbackPrice: '₩1,200' },
];

export function getProduct(id: string): ProductDef | undefined {
  return PRODUCTS.find((p) => p.id === id);
}

/** 골드 상품은 "N시간 치 방치 수익"으로 지급 → 진행도와 관계없이 항상 가치가 있음 */
const GOLD_HOURS: Partial<Record<ProductId, number>> = { starter_pack: 4, gold_small: 2, gold_large: 18 };
const MIN_GOLD: Partial<Record<ProductId, number>> = { starter_pack: 5_000, gold_small: 2_000, gold_large: 20_000 };
export const ENERGY_PACK_AMOUNT = 15;
export const STARTER_ENERGY = 10;

export function productGold(s: GameState, id: ProductId): number {
  const h = GOLD_HOURS[id];
  if (!h) return 0;
  return Math.max(MIN_GOLD[id] ?? 0, Math.floor(incomePerSecond(s) * 3600 * h));
}

/** 상품 설명 (현재 진행도 기준 지급량 포함) */
export function productDesc(s: GameState, id: ProductId): string {
  switch (id) {
    case 'starter_pack':
      return `🪙 ${formatNumber(productGold(s, id))} + 🔋 ${STARTER_ENERGY} + 영구 수익 +20%`;
    case 'remove_ads':
      return '광고 없이 모든 광고 보상을 즉시 받기';
    case 'income_boost':
      return '방치 수익 · 탭 수익 영구 2배';
    case 'gold_small':
      return `🪙 ${formatNumber(productGold(s, id))} (방치 수익 2시간 분량)`;
    case 'gold_large':
      return `🪙 ${formatNumber(productGold(s, id))} (방치 수익 18시간 분량)`;
    case 'energy_pack':
      return `🔋 에너지 +${ENERGY_PACK_AMOUNT} (최대치 초과 가능)`;
  }
}

export function isOwned(s: GameState, id: ProductId): boolean {
  const p = s.purchases;
  return (id === 'remove_ads' && p.removeAds) || (id === 'income_boost' && p.incomeBoost) || (id === 'starter_pack' && p.starterPack);
}

/**
 * 상품 효과 적용. restore=true 는 재설치 후 "구매 복원" — 영구 효과만 되살리고 골드 등은 다시 주지 않는다.
 * 반환: 지급 내용 요약
 */
export function grantProduct(s: GameState, id: ProductId, restore = false): string {
  const p = s.purchases;
  switch (id) {
    case 'remove_ads':
      p.removeAds = true;
      return '광고 제거 적용';
    case 'income_boost':
      p.incomeBoost = true;
      return 'VIP 수익 2배 적용';
    case 'starter_pack': {
      p.starterPack = true;
      if (restore) return '스타터 패키지 영구 보너스 복원';
      const gold = productGold(s, id);
      addGold(s, gold);
      s.energy += STARTER_ENERGY;
      return `🪙 ${formatNumber(gold)} · 🔋 ${STARTER_ENERGY} 지급`;
    }
    case 'gold_small':
    case 'gold_large': {
      const gold = productGold(s, id);
      addGold(s, gold);
      return `🪙 ${formatNumber(gold)} 지급`;
    }
    case 'energy_pack':
      s.energy += ENERGY_PACK_AMOUNT;
      return `🔋 ${ENERGY_PACK_AMOUNT} 지급`;
  }
}

/** 구매로 얻은 영구 수익 배율 */
export function purchaseIncomeMultiplier(s: GameState): number {
  return (s.purchases.incomeBoost ? 2 : 1) * (s.purchases.starterPack ? 1.2 : 1);
}
