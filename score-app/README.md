# 악보 리더기

PDF 악보를 올리면 음표를 자동으로 읽어서 **연주하고 파트별로 들려 주는** 앱입니다.
NWC(NoteWorthy Composer)와 MusicXML로 저장할 수도 있습니다.

## 내려받기 (Windows 프로그램 · Android 앱)

저장소의 **Releases**에서 최신 "악보 리더기"를 내려받습니다. GitHub Actions(`.github/workflows/score-reader.yml`)가 자동으로 만듭니다.

| | 파일 | PDF 자동 인식 |
|---|---|---|
| Windows PC | `ScoreReader-Setup-….exe` (설치 파일) | PC 안에서 바로 (인터넷 필요 없음) |
| Android 휴대폰 | `ScoreReader.apk` | Claude API 키로 휴대폰만으로 · 또는 같은 와이파이의 PC에 연결해서 |

- Windows: 처음 실행할 때 "Windows의 PC 보호" 창이 뜨면 **추가 정보 → 실행**. 방화벽 창은 **허용** (휴대폰 연결용).
- 휴대폰: PC 프로그램의 **📱 휴대폰 연결** 버튼에 나오는 주소를 앱의 **⚙ PC 연결**에 적습니다.
  앱을 설치하지 않고 QR을 찍어 휴대폰 브라우저로 열어도 됩니다.
- iPhone 앱은 없습니다 (iPhone은 QR로 브라우저에서 사용).

### 휴대폰에서 PC 없이 읽기 — Claude API 키
앱의 **🔑 API 키 입력**에 Claude API 키(platform.claude.com)를 넣으면, 악보 그림을 Claude(`claude-opus-5-5`)에 보내 음표로 바꿉니다.
키는 그 기기에만 저장됩니다. 사용한 만큼 API 요금이 붙습니다.

### (선택) 인터넷 인식 서버 — Hugging Face
저장소 변수 `CLOUD_SERVER=huggingface`와 비밀값 `HF_TOKEN`이 있으면, 빌드할 때 `cloud/deploy_space.py`가
Hugging Face Space에 인식 서버를 올리고 그 주소를 휴대폰 앱에 넣습니다. Docker Space는 Hugging Face PRO(유료)가 필요합니다.

폴더 구성: `score-app/` 화면 · `server/` 인식 서버 · `desktop/` Windows 프로그램(Electron) · `mobile/` Android 앱(Capacitor) · `cloud/` 인터넷 인식 서버 배포

## 실행 (자동 인식 포함) — Docker

저장소 맨 위 폴더에서:

```bash
docker compose up -d --build      # 처음 빌드는 5~10분 걸립니다
```

브라우저에서 http://localhost:8080 을 열고 PDF를 올리면 됩니다.
(compose 없이: `docker build -t onyou-score .` → `docker run -p 8080:8080 onyou-score`)

- 메모리: 2GB 이상 권장 (인식 1건에 Java가 최대 2GB 사용)
- 인식 시간: 한 쪽에 보통 10~40초
- 올린 PDF와 결과는 서버에 1시간 동안만 보관한 뒤 지웁니다.

## 사용 흐름
1. PDF 올리기 → 서버의 Audiveris가 악보를 읽음
2. **인식 결과 확인**: 파트 이름, 음높이(테너 “한 옥타브 낮게”), 빠르기 확인
3. ▶ 연주 · 🎚 파트(연습 모드/솔로/음소거/음량/음색) · 빠르기 · 구간 반복 · 메트로놈
4. 틀린 음은 **직접 입력 · 편집** 탭 → “현재 악보 가져오기” → 고친 뒤 “악보 그리기”
5. ⬇ NWC로 저장(.nwctxt → NoteWorthy Composer에서 열어 .nwc로 저장) / MusicXML

## 인식 정확도
- 악보 프로그램에서 내보낸 깨끗한 PDF: 매우 잘 읽습니다.
- 스캔·사진·손글씨 악보: 일부 마디를 놓치거나 틀릴 수 있습니다 (300dpi 이상 스캔 권장).
- 테너 보표(높은음자리표 밑의 작은 8)는 자주 놓치므로, 4성부 악보는 앱이 자동으로 한 옥타브 낮춰 줍니다.
- 가사와 파트 이름은 인식이 불안정해서, 파트 이름은 보표 배치를 보고 추천합니다.

## 서버 없이 쓰기
`score-app` 폴더만 아무 웹 서버(GitHub Pages 등)에 올려도 됩니다. 이 경우 PDF는 보기만 되고,
MusicXML 열기 · 직접 입력 · 연주 · NWC 저장은 모두 됩니다.

## Docker 없이 서버 실행
Java 25, Node.js 18 이상, Audiveris가 필요합니다.
```bash
AUDIVERIS_CMD=/경로/Audiveris TESSDATA_PREFIX=/경로/tessdata node server/server.js
```
환경 변수는 `server/server.js` 맨 위 설명을 참고하세요 (PORT, OMR_CONCURRENCY, MAX_UPLOAD_MB 등).

## 구성
- `score-app/` 웹 화면 (`js/model.js` 악보 모델·변환, `js/nwc.js` NWC 저장, `js/player.js` 연주기, `js/app.js` 화면)
- `server/server.js` 화면 제공 + PDF 인식 API (외부 패키지 없음)
- `Dockerfile`, `docker-compose.yml` Audiveris 5.11.0을 빌드해 함께 묶음

Audiveris는 AGPL-3.0 라이선스입니다. 이 서버를 다른 사람에게 서비스하면 그 조건을 따라야 합니다.
