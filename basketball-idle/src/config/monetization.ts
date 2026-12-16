/**
 * 수익화 설정 — 출시 전에 바꿀 값은 전부 여기(+ android strings.xml 의 admob_app_id)에 모여 있다.
 *
 * 광고 단위 ID 는 코드에 직접 쓰지 않고 빌드 환경변수로 넣는다:
 *   basketball-idle/.env.production.local 파일에
 *   VITE_ADMOB_REWARDED_ID=ca-app-pub-XXXXXXXXXXXXXXXX/YYYYYYYYYY
 * 값이 없으면 구글 공식 "테스트 광고"가 나온다 (개발 중에는 반드시 테스트 광고 사용 —
 * 내 광고를 내가 계속 보면 AdMob 계정이 정지될 수 있음).
 */
const REAL_REWARDED_ID = import.meta.env.VITE_ADMOB_REWARDED_ID as string | undefined;

export const USE_TEST_ADS = !REAL_REWARDED_ID;

/** 구글 공식 안드로이드 보상형 테스트 광고 단위 */
const TEST_REWARDED_ID = 'ca-app-pub-3940256099942544/5224354917';

export const AD_UNITS = {
  rewarded: REAL_REWARDED_ID || TEST_REWARDED_ID,
};
