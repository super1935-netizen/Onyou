import { Capacitor } from '@capacitor/core';
import { NativePurchases, PURCHASE_TYPE, type Transaction } from '@capgo/native-purchases';
import { PRODUCTS, getProduct, type ProductId } from '../systems/shop';

/** 구매 결과 */
export type BuyResult =
  | { status: 'purchased'; token: string }
  | { status: 'pending' } // 편의점 결제 등 — 결제가 끝나면 onLateGrant 로 지급
  | { status: 'cancelled' }
  | { status: 'owned' } // 이미 가진 영구 상품 → 복원 필요
  | { status: 'error'; message: string };

export interface OwnedPurchase {
  id: ProductId;
  token: string;
}

/**
 * 결제 서비스. 게임 코드는 이 인터페이스만 사용한다.
 * - 안드로이드 앱: Google Play 결제
 * - 브라우저(개발): 가짜 결제 (실제 돈 안 나감)
 */
export interface BillingService {
  readonly kind: 'play' | 'dev';
  /** onLateGrant: 대기 중이던 결제가 나중에 완료되었을 때 호출 */
  init(onLateGrant: (p: OwnedPurchase) => void): Promise<void>;
  /** Play Console 에 등록된 현지 가격 (예: "₩5,900") */
  prices(): Promise<Partial<Record<ProductId, string>>>;
  buy(id: ProductId): Promise<BuyResult>;
  /** 이 계정이 보유한 영구 상품 (재설치 후 복원용) */
  ownedPermanent(): Promise<OwnedPurchase[]>;
}

function errCode(e: unknown): string {
  const any = e as { code?: string; message?: string };
  return `${any?.code ?? ''} ${any?.message ?? ''}`;
}

class PlayBilling implements BillingService {
  readonly kind = 'play';

  async init(onLateGrant: (p: OwnedPurchase) => void): Promise<void> {
    // 결제 대기(pending) 상태였던 구매가 나중에 완료되면 이 이벤트로 들어온다.
    await NativePurchases.addListener('transactionUpdated', (tx) => {
      const p = this.toOwned(tx);
      if (!p) return;
      onLateGrant(p);
      // 소모성 상품은 다시 살 수 있도록 소비 처리 (영구 상품은 플러그인이 자동 확인 처리)
      if (getProduct(p.id)?.kind === 'consumable') void NativePurchases.consumePurchase({ purchaseToken: p.token }).catch(() => {});
    });
    // 앱이 결제 직후 꺼져서 지급·소비가 안 된 소모성 구매가 남아 있으면 지금 처리
    try {
      const { purchases } = await NativePurchases.getPurchases({ productType: PURCHASE_TYPE.INAPP });
      for (const tx of purchases) {
        const p = this.toOwned(tx);
        if (p && getProduct(p.id)?.kind === 'consumable') {
          onLateGrant(p);
          await NativePurchases.consumePurchase({ purchaseToken: p.token }).catch(() => {});
        }
      }
    } catch (e) {
      console.warn('[billing] 미처리 구매 확인 실패', e);
    }
  }

  /** 결제 완료된 거래만 상품으로 변환 (purchaseState "1" = 결제 완료) */
  private toOwned(tx: Transaction): OwnedPurchase | null {
    const def = getProduct(tx.productIdentifier);
    const token = tx.purchaseToken ?? tx.transactionId;
    if (!def || !token) return null;
    if (tx.purchaseState !== undefined && tx.purchaseState !== '1') return null;
    return { id: def.id, token };
  }

  async prices(): Promise<Partial<Record<ProductId, string>>> {
    const out: Partial<Record<ProductId, string>> = {};
    try {
      const { products } = await NativePurchases.getProducts({
        productIdentifiers: PRODUCTS.map((p) => p.id),
        productType: PURCHASE_TYPE.INAPP,
      });
      for (const p of products) {
        const def = getProduct(p.identifier);
        if (def) out[def.id] = p.priceString;
      }
    } catch (e) {
      console.warn('[billing] 상품 정보 로드 실패', e);
    }
    return out;
  }

  async buy(id: ProductId): Promise<BuyResult> {
    const def = getProduct(id)!;
    try {
      const tx = await NativePurchases.purchaseProduct({
        productIdentifier: id,
        productType: PURCHASE_TYPE.INAPP,
        isConsumable: def.kind === 'consumable', // true 면 결제 후 자동 소비 → 다시 구매 가능
        quantity: 1,
      });
      if (tx.purchaseState === '0') return { status: 'pending' };
      const token = tx.purchaseToken ?? tx.transactionId;
      return { status: 'purchased', token };
    } catch (e) {
      const c = errCode(e);
      if (/USER_CANCEL|cancel/i.test(c)) return { status: 'cancelled' };
      if (/ALREADY_OWNED/.test(c)) return { status: 'owned' };
      if (/PENDING/.test(c)) return { status: 'pending' };
      return { status: 'error', message: c.trim() || '결제 오류' };
    }
  }

  async ownedPermanent(): Promise<OwnedPurchase[]> {
    const { purchases } = await NativePurchases.getPurchases({ productType: PURCHASE_TYPE.INAPP });
    return purchases
      .map((tx) => this.toOwned(tx))
      .filter((p): p is OwnedPurchase => !!p && getProduct(p.id)?.kind === 'permanent');
  }
}

/** 브라우저 개발용 가짜 결제: 확인창에서 "결제"를 누르면 성공 처리 */
class DevBilling implements BillingService {
  readonly kind = 'dev';
  private owned: OwnedPurchase[] = [];

  async init(): Promise<void> {}

  async prices(): Promise<Partial<Record<ProductId, string>>> {
    return {};
  }

  buy(id: ProductId): Promise<BuyResult> {
    const def = getProduct(id)!;
    return new Promise((resolve) => {
      const overlay = document.createElement('div');
      overlay.className = 'fake-ad';
      overlay.innerHTML = `<div class="fake-ad-box"><div class="fake-ad-label">테스트 결제 · 개발 모드 (실제 결제 없음)</div><div class="fake-ad-title">${def.icon} ${def.name}</div><div class="desc">${def.fallbackPrice}</div><div class="fake-ad-actions"><button class="btn" data-a="cancel">취소</button><button class="btn primary" data-a="ok">결제</button></div></div>`;
      document.body.append(overlay);
      overlay.querySelectorAll<HTMLButtonElement>('button').forEach((b) => {
        b.onclick = () => {
          overlay.remove();
          if (b.dataset.a !== 'ok') return resolve({ status: 'cancelled' });
          const token = `dev-${id}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
          if (def.kind === 'permanent') this.owned.push({ id, token });
          resolve({ status: 'purchased', token });
        };
      });
    });
  }

  async ownedPermanent(): Promise<OwnedPurchase[]> {
    return this.owned;
  }
}

export function createBillingService(): BillingService {
  return Capacitor.isNativePlatform() ? new PlayBilling() : new DevBilling();
}
