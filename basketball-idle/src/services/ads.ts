/**
 * 광고 서비스 자리표시자.
 * 출시 시 AdMob 플러그인(예: @capacitor-community/admob)으로 구현을 교체한다.
 * 게임 코드는 이 인터페이스만 사용하므로 다른 파일은 바꿀 필요가 없다.
 */
export interface AdService {
  /** 보상형 광고 표시. 끝까지 시청하면 true */
  showRewarded(placement: string): Promise<boolean>;
}

class DevAdService implements AdService {
  async showRewarded(placement: string): Promise<boolean> {
    console.info(`[ads] 보상형 광고 (개발용 가짜): ${placement}`);
    await new Promise((r) => setTimeout(r, 500));
    return true;
  }
}

export const ads: AdService = new DevAdService();
