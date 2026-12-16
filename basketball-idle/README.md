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
| 광고 (AdMob) | 보상형 광고 4곳: 오프라인 보상 2배, 에너지 +3, 미니게임 보상 2배, 골드 보너스. 하루 횟수 제한 | `src/services/ads.ts`, `src/systems/adRewards.ts` |
| 출석 · 일일 미션 | 7일 주기 출석 보상(빠져도 이어짐), 매일 미션 5개 + 올클리어 보너스, 코트 좌상단 📋 버튼(받을 보상 있으면 빨간 점) | `src/systems/daily.ts` |
| 인앱결제 상점 | 🛒 상점 탭: 스타터 패키지·광고 제거·VIP 수익 2배(영구), 골드·에너지(소모성), 구매 복원 | `src/services/billing.ts`, `src/systems/shop.ts` |
| 그래픽 | 캔버스로 직접 그린 경기장·선수 (옆모습 + 정면). 관절 각도로 자세를 정의, 정면 팔은 역운동학으로 공을 따라감. 근육 굴곡·조명 방향 음영·역광·바닥 반사 | `src/render/` |
| 리듬 미니게임 | 🔋1 소모, 판정(PERFECT/GREAT/GOOD/MISS)·콤보·등급(S~D), 등급에 따라 능력치 레벨업 | `src/systems/rhythm.ts`, `src/minigames/` |

## 리듬 미니게임 훈련

| 미니게임 | 강화 능력치 | 방식 |
|---|---|---|
| 🎯 리듬 슛 연습 | 슈팅 | 트랙의 공이 판정 원에 겹칠 때 탭 → 점프슛 (PERFECT 클린슛 / GREAT 림 맞고 / GOOD 백보드 / MISS 튕겨나감) |
| 🛡️ 스틸 훈련 | 수비 | 상대의 드리블이 바닥에 닿는 순간, 줄어드는 원이 링과 겹칠 때 탭 → 스틸 |
| 🤝 원터치 패스 | 패스 | 3명의 동료가 보내는 공을 해당 줄(왼/가운데/오른쪽)을 탭해 원터치로 되돌려 패스 |
| 🏀 크로스오버 | 드리블 | 정면을 보는 선수가 좌우로 드리블. 공이 떨어질 자리(L/R)의 원에 맞춰 화면 왼쪽/오른쪽 절반을 탭 |
| 🙌 리바운드 | 리바운드 | 림·백보드를 맞고 튀어나온 공이 머리 위 원에 들어올 때 탭 → 최고점에서 잡고 아웃렛 패스 |

- 음악은 음원 파일 없이 Web Audio로 실시간 합성 (드럼·베이스 + 노트 위치마다 멜로디 → 들리는 박자가 곧 노트)
- 판정 기준 시계는 오디오 시계 사용, 블루투스 이어폰 지연은 설정의 **리듬 판정 보정**으로 조절
- 난이도 쉬움/보통/어려움 (BPM·노트 밀도·보상 배율 ×1/×1.5/×2), 노트 배치는 매번 무작위 생성
- 새 미니게임 추가: `src/systems/minigame.ts` 의 `MINIGAMES` 에 항목 추가 + `src/minigames/modes.ts` 에 `MinigameMode` 구현

## 폴더 구조

```
src/
  data/       밸런스 수치 (능력치, 리그) ← 기획 수정은 주로 여기
  systems/    게임 규칙 (순수 함수, UI 없음 → 테스트 가능)
  core/       상태 구조, 저장/불러오기, 숫자 표기
  services/   광고(AdMob)·결제(Google Play) 연결부 — 브라우저에서는 가짜 구현
  render/     캔버스 그래픽 (선수 관절 애니메이션, 경기장, 골대, 공)
  minigames/  리듬 미니게임 (화면 흐름, 모드별 연출, 오디오 합성)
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
# (android/ 프로젝트는 이미 생성되어 저장소에 포함됨. appId 를 바꾸면 android/app/build.gradle 의 namespace·applicationId 도 같이 변경)
npm run cap:sync        # 웹 빌드 후 android 프로젝트에 복사 (코드 수정할 때마다)
npm run cap:open        # Android Studio 열기 → 에뮬레이터/폰에서 실행
```

## 광고 · 인앱결제 설정 (출시 전 필수)

> 계정 가입부터 출시까지 단계별 절차는 **[LAUNCH_GUIDE.md](LAUNCH_GUIDE.md)** 참고.

브라우저(`npm run dev`)에서는 광고·결제가 **가짜 화면**으로 동작합니다 (상점 탭 상단에 "개발 모드" 표시).
안드로이드 앱에서는 진짜 AdMob 광고와 Google Play 결제를 사용합니다.

### 1) AdMob (광고 수익)
지금은 Google 공식 **테스트 광고 ID** 가 들어 있어 실제 기기에서 "Test Ad" 가 뜹니다. 테스트 광고로는 수익이 생기지 않습니다.
1. [admob.google.com](https://admob.google.com) 가입 → 앱 추가(Android) → **보상형** 광고 단위 1개 생성
2. 앱 ID(`ca-app-pub-…~…`)를 `android/app/src/main/res/values/strings.xml` 의 `admob_app_id` 에 입력
3. 광고 단위 ID(`ca-app-pub-…/…`)를 `basketball-idle/.env.production.local` 파일에 입력 (git 에 올라가지 않음):
   ```
   VITE_ADMOB_REWARDED_ID=ca-app-pub-xxxxxxxxxxxxxxxx/yyyyyyyyyy
   ```
4. AdMob → 개인정보 및 메시지 → GDPR 동의 메시지 생성 (유럽 사용자에게 동의 창 표시. 설정 탭에 "광고 개인정보 설정" 버튼 자동 표시)
5. AdMob 지급 설정에 은행 계좌·세금 정보 입력

⚠️ 개발·테스트 중에는 **절대 본인 실제 광고를 클릭하지 마세요** (계정 정지 사유). 실제 ID 를 넣은 빌드로 테스트할 때는 AdMob 에 본인 기기를 테스트 기기로 등록하세요.

### 2) Google Play 인앱 상품 등록
Play Console → 앱 → 수익 창출 → 인앱 상품 에서 아래 **제품 ID 를 정확히 똑같이** 만들고 활성화하세요.
(인앱 상품은 결제 라이브러리가 들어간 AAB 를 한 번 이상 업로드해야 만들 수 있습니다. 비공개 테스트 트랙 업로드면 충분)

| 제품 ID | 이름 | 권장가 | 종류 |
|---|---|---|---|
| `starter_pack` | 스타터 패키지 | ₩1,200 | 영구 (1회 구매) |
| `remove_ads` | 광고 제거 | ₩5,900 | 영구 |
| `income_boost` | VIP 수익 2배 | ₩9,900 | 영구 |
| `gold_small` | 골드 주머니 | ₩1,200 | 소모성 (여러 번 구매) |
| `gold_large` | 골드 금고 | ₩5,900 | 소모성 |
| `energy_pack` | 에너지 드링크 | ₩1,200 | 소모성 |

- 가격은 Play Console 에 입력한 값이 앱에 자동 표시됩니다 (위 권장가는 개발 모드용 표시).
- 테스트 결제: Play Console → 설정 → **라이선스 테스트** 에 본인 Gmail 추가 → 실제 돈 없이 결제 테스트 가능.
- 상품 추가·변경: `src/systems/shop.ts` 의 `PRODUCTS` 와 `grantProduct` 수정.

### 3) 알아둘 한계 (규모가 커지면 보완)
- **서버 검증 없음**: 지금은 결제 확인을 앱 안에서만 합니다. 루팅 기기 등에서 결제 위조가 가능하므로 매출이 커지면 서버에서 Google Play Developer API 로 구매 토큰을 검증하세요.
- **세이브가 기기에만 저장**: 앱 삭제 시 골드 등 진행도는 사라집니다. 영구 상품은 "구매 복원"으로 돌아오지만, 소모성 상품 지급분은 복원되지 않습니다 → 클라우드 저장 추가 권장.
- 결제 대기(편의점 결제 등)는 결제 완료 시 자동 지급됩니다.

## 구글 플레이 출시 체크리스트

- [ ] [Play Console](https://play.google.com/console) 개발자 계정 등록 (1회 $25)
- [ ] 판매/인앱결제/광고 수익을 받으려면 결제 프로필(판매자 계정) 설정
- [ ] 업로드 키 생성 후 Android Studio → *Build → Generate Signed Bundle* 로 **AAB** 생성 (키스토어 파일은 절대 분실·커밋 금지)
- [ ] `android/app/build.gradle` 의 `versionCode`(업로드마다 +1), `versionName` 관리
- [ ] 앱 아이콘, 스플래시 (`@capacitor/assets` 로 일괄 생성 가능)
- [ ] 개인정보처리방침 URL (광고 SDK 사용 시 필수), 데이터 보안 양식(광고 ID·기기 식별자 수집, 구매 내역 표시), 콘텐츠 등급 설문, 광고 포함 여부 "예"
- [ ] AdMob 실제 ID 입력 + 인앱 상품 6개 등록 (위 "광고 · 인앱결제 설정")
- [ ] 앱 등록 후 AdMob 에서 Play 스토어 앱과 연결, `app-ads.txt` 를 개발자 웹사이트에 게시
- [ ] 스토어 등록정보: 스크린샷, 512px 아이콘, 1024×500 그래픽 이미지, 설명
- [ ] 신규 개인 개발자 계정은 프로덕션 출시 전 비공개 테스트 요건(테스터 수·기간)이 있으니 Play Console 안내 확인
- [ ] 최신 타깃 API 레벨 요구사항 확인 (Capacitor 최신 버전이면 대부분 충족)

## 다음 단계 제안 (수익화 & 콘텐츠)

1. **수익화 보강**: 서버 구매 검증, 기간 한정 패키지, 월정액(매일 보상) 상품
2. **콘텐츠**: 장비(신발·유니폼), 스킬(덩크·3점슛), 팀원 영입, 업적
3. **연출**: 리그 경기 하이라이트 애니메이션(현재 렌더러 재사용 가능), 선수 커스터마이징(피부·헤어·유니폼), 미니게임 추가(드리블·리바운드)
4. **클라우드 저장**: Google Play Games 연동 (`src/core/save.ts` 만 교체)
5. **분석**: Firebase Analytics로 이탈 구간 확인 후 `src/data/` 수치 조정
