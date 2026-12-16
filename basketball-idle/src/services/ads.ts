import { Capacitor } from '@capacitor/core';
import { AdMob, AdmobConsentStatus } from '@capacitor-community/admob';
import { AD_UNITS, USE_TEST_ADS } from '../config/monetization';
import type { AdPlacement } from '../systems/adRewards';

/**
 * 광고 서비스. 게임 코드는 이 인터페이스만 사용한다.
 * - 안드로이드 앱: Google AdMob 보상형 광고
 * - 브라우저(개발): 가짜 광고 화면 (실제 광고·수익 없음)
 */
export interface AdService {
  readonly kind: 'admob' | 'dev';
  init(): Promise<void>;
  /** 보상형 광고 표시. 끝까지 봐서 보상을 받을 자격이 생기면 true */
  showRewarded(placement: AdPlacement): Promise<boolean>;
  /** 유럽 등에서 사용자가 광고 동의를 다시 설정할 수 있어야 하는 경우 true */
  privacyOptionsRequired: boolean;
  showPrivacyOptions(): Promise<void>;
}

class AdMobService implements AdService {
  readonly kind = 'admob';
  privacyOptionsRequired = false;
  private loaded: Promise<boolean> | null = null;
  private canRequestAds = true;

  async init(): Promise<void> {
    await AdMob.initialize({ initializeForTesting: USE_TEST_ADS });
    // 개인정보 동의 (유럽 GDPR 등 — 필요한 지역에서만 Google 동의 화면이 뜸)
    try {
      let info = await AdMob.requestConsentInfo();
      if (info.isConsentFormAvailable && info.status === AdmobConsentStatus.REQUIRED) info = await AdMob.showConsentForm();
      this.canRequestAds = info.canRequestAds;
      this.privacyOptionsRequired = String(info.privacyOptionsRequirementStatus) === 'REQUIRED';
    } catch (e) {
      console.warn('[ads] consent 확인 실패', e);
    }
    this.preload();
  }

  /** 다음 광고를 미리 받아둔다 (버튼을 눌렀을 때 바로 재생되도록) */
  private preload(): Promise<boolean> {
    if (!this.canRequestAds) return Promise.resolve(false);
    this.loaded = AdMob.prepareRewardVideoAd({ adId: AD_UNITS.rewarded, isTesting: USE_TEST_ADS })
      .then(() => true)
      .catch((e) => {
        console.warn('[ads] 광고 로드 실패', e);
        return false;
      });
    return this.loaded;
  }

  async showRewarded(): Promise<boolean> {
    let ok = await (this.loaded ?? this.preload());
    if (!ok) ok = await this.preload(); // 실패했으면 한 번 더 시도
    if (!ok) return false;
    this.loaded = null;
    try {
      // 끝까지 시청하면 resolve, 중간에 닫으면 reject 된다
      await AdMob.showRewardVideoAd();
      return true;
    } catch {
      return false;
    } finally {
      void this.preload();
    }
  }

  async showPrivacyOptions(): Promise<void> {
    await AdMob.showPrivacyOptionsForm();
  }
}

const PLACEMENT_LABEL: Record<AdPlacement, string> = {
  offline_double: '오프라인 보상 2배',
  energy_refill: '에너지 충전',
  minigame_double: '훈련 보상 2배',
  gold_bonus: '골드 보너스',
};

/** 브라우저 개발용: 3초짜리 가짜 광고 화면 */
class DevAdService implements AdService {
  readonly kind = 'dev';
  privacyOptionsRequired = false;

  async init(): Promise<void> {}

  showRewarded(placement: AdPlacement): Promise<boolean> {
    return new Promise((resolve) => {
      const overlay = document.createElement('div');
      overlay.className = 'fake-ad';
      let left = 3;
      overlay.innerHTML = `<div class="fake-ad-box"><div class="fake-ad-label">테스트 광고 · 개발 모드</div><div class="fake-ad-title">📺 광고 영상</div><div class="desc">${PLACEMENT_LABEL[placement]}</div><div class="fake-ad-count">${left}</div><button class="btn fake-ad-skip">건너뛰기 (보상 없음)</button></div>`;
      document.body.append(overlay);
      const count = overlay.querySelector('.fake-ad-count')!;
      const btn = overlay.querySelector<HTMLButtonElement>('.fake-ad-skip')!;
      const done = (rewarded: boolean) => {
        clearInterval(timer);
        overlay.remove();
        resolve(rewarded);
      };
      const timer = setInterval(() => {
        left--;
        count.textContent = left > 0 ? String(left) : '✓';
        if (left <= 0) {
          clearInterval(timer);
          btn.textContent = '닫고 보상 받기';
          btn.classList.add('primary');
          btn.onclick = () => done(true);
        }
      }, 1000);
      btn.onclick = () => done(false);
    });
  }

  async showPrivacyOptions(): Promise<void> {}
}

export function createAdService(): AdService {
  return Capacitor.isNativePlatform() ? new AdMobService() : new DevAdService();
}
