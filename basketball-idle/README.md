# 🏀 방치형 농구선수 키우기 (Idle Basketball Star)

웹 기술(TypeScript + Vite)로 만들고 **Capacitor**로 감싸 안드로이드 앱(AAB)으로 구글 플레이에 출시하는 구조입니다.

## 게임 루프 (현재 구현된 기초 틀)

```
 탭(슈팅 연습) ─┐
 방치 수익 ─────┼─▶ 🪙 골드 ─▶ 능력치 훈련 ─▶ ⚡ 전투력 ↑
 경기 보상 ─────┘                               │
        ▲                                      ▼
        └──── 리그 경기 (🔋 에너지 소모) ◀── 승리 → ⭐ 명성, 리그 승급
                                               │
                    대학 리그 이상 ─▶ 은퇴(환생) ─▶ 레거시 포인트 (영구 +10%/점)
```

| 시스템 | 내용 | 파일 |
|---|---|---|
| 능력치 6종 | 슈팅·드리블·패스·수비·리바운드·체력. 레벨업 비용 지수 증가, 25레벨마다 효과 2배 | `src/data/stats.ts`, `src/systems/training.ts` |
| 방치 수익 | 전투력 × 리그 배율 × 명성 보너스. 오프라인 최대 8시간, 50% 효율 | `src/systems/economy.ts` |
| 리그 7단계 | 동네 → 고교 → 대학 → 프로2부 → 프로1부 → 월드 → 레전드 | `src/data/leagues.ts` |
| 경기 | 에너지 1 소모, 전투력 비교로 승률 계산(같으면 50%, 2배면 94%), 자동 경기 | `src/systems/match.ts` |
| 은퇴(프레스티지) | 대학 리그부터 가능, 번 골드에 비례한 레거시 포인트 | `src/systems/prestige.ts` |
| 저장 | 로컬 자동 저장(10초 + 앱 백그라운드 시), 세이브 버전 마이그레이션 | `src/core/save.ts` |
| 광고 자리 | 오프라인 보상 2배 보상형 광고 (현재는 가짜 구현) | `src/services/ads.ts` |

## 폴더 구조

```
src/
  data/       밸런스 수치 (능력치, 리그) ← 기획 수정은 주로 여기
  systems/    게임 규칙 (순수 함수, UI 없음 → 테스트 가능)
  core/       상태 구조, 저장/불러오기, 숫자 표기
  services/   광고 등 외부 SDK 연결부
  ui/         화면
  game.ts     게임 루프·저장·UI 연결
tests/        게임 규칙 단위 테스트
scripts/      밸런스 시뮬레이터
```

## 실행

```bash
npm install
npm run dev      # 브라우저에서 개발 (http://localhost:5173)
npm test         # 단위 테스트
npm run sim      # 밸런스 시뮬레이션 (기본 72시간, npm run sim -- 24 처럼 시간 지정)
npm run build    # 배포용 빌드 → dist/
```

현재 밸런스 (시뮬레이터, 계속 접속해 최적 플레이 가정): 프로 1부 약 20분, 월드 리그 약 2시간, 레전드 약 18시간.
초반은 빠르게 승급시켜 재미를 주고, 이후 은퇴로 다시 빨라지도록 설계했습니다.

## 안드로이드 앱 만들기

준비물: [Android Studio](https://developer.android.com/studio) (JDK, Android SDK 포함)

```bash
# 1) capacitor.config.ts 의 appId 를 고유한 값으로 변경 (예: com.내도메인.basketball) — 출시 후 변경 불가!
npx cap add android     # 최초 1회: android/ 프로젝트 생성
npm run cap:sync        # 웹 빌드 후 android 프로젝트에 복사 (코드 수정할 때마다)
npm run cap:open        # Android Studio 열기 → 에뮬레이터/폰에서 실행
```

## 구글 플레이 출시 체크리스트

- [ ] [Play Console](https://play.google.com/console) 개발자 계정 등록 (1회 $25)
- [ ] 판매/인앱결제/광고 수익을 받으려면 결제 프로필(판매자 계정) 설정
- [ ] 업로드 키 생성 후 Android Studio → *Build → Generate Signed Bundle* 로 **AAB** 생성 (키스토어 파일은 절대 분실·커밋 금지)
- [ ] `android/app/build.gradle` 의 `versionCode`(업로드마다 +1), `versionName` 관리
- [ ] 앱 아이콘, 스플래시 (`@capacitor/assets` 로 일괄 생성 가능)
- [ ] 개인정보처리방침 URL (광고 SDK 사용 시 필수), 데이터 보안 양식, 콘텐츠 등급 설문
- [ ] 스토어 등록정보: 스크린샷, 512px 아이콘, 1024×500 그래픽 이미지, 설명
- [ ] 신규 개인 개발자 계정은 프로덕션 출시 전 비공개 테스트 요건(테스터 수·기간)이 있으니 Play Console 안내 확인
- [ ] 최신 타깃 API 레벨 요구사항 확인 (Capacitor 최신 버전이면 대부분 충족)

## 다음 단계 제안 (수익화 & 콘텐츠)

1. **광고**: `src/services/ads.ts` 를 AdMob 플러그인(`@capacitor-community/admob`)으로 교체 — 오프라인 2배, 에너지 충전 등에 보상형 광고
2. **인앱결제**: 광고 제거, 보석(프리미엄 재화) 상점 — Google Play Billing 플러그인 사용
3. **콘텐츠**: 장비(신발·유니폼), 스킬(덩크·3점슛), 팀원 영입, 일일 미션/출석 보상, 업적
4. **연출**: 실제 선수/코트 그래픽, 경기 하이라이트 애니메이션, 효과음
5. **클라우드 저장**: Google Play Games 연동 (`src/core/save.ts` 만 교체)
6. **분석**: Firebase Analytics로 이탈 구간 확인 후 `src/data/` 수치 조정
