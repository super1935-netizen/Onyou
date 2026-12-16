# 온유 악보 (score-app)

악보를 그려 주고, 파트별로 연주하고, NWC(NoteWorthy Composer)로 바꿔 주는 웹 앱입니다.

## 실행
`index.html`을 웹 서버로 열어 주세요 (예: `cd score-app && python3 -m http.server` 후 http://localhost:8000).
GitHub Pages에 올려도 됩니다. PDF 보기는 파일을 바로 더블클릭(file://)하면 브라우저에 따라 막힐 수 있습니다.

## 기능
- MusicXML(.musicxml/.xml/.mxl) 열기 → 악보 표시, 파트 연주, NWC 변환
- PDF 열기 → 원본 보기, 옆에 띄워 놓고 직접 입력 (자동 인식은 Audiveris 등으로 MusicXML 변환 후 열기)
- 직접 입력(텍스트 표기법) → 악보 그리기
- 파트 연습 모드(내 파트만 크게), 솔로/음소거/음량/음색, 빠르기, 구간 반복, 메트로놈, 예비박
- 내보내기: `.nwctxt` (NoteWorthy Composer 2에서 열어 .nwc로 저장), MusicXML

## 구성
- `js/model.js` 악보 모델, MusicXML/텍스트 변환
- `js/nwc.js` NWC 텍스트 내보내기
- `js/player.js` Web Audio 파트 연주기
- `js/app.js` 화면 동작
- `vendor/` OpenSheetMusicDisplay, pdf.js, JSZip
