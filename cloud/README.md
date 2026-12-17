---
title: Score Reader OMR
emoji: 🎼
colorFrom: yellow
colorTo: red
sdk: docker
app_port: 8080
pinned: false
license: agpl-3.0
short_description: 악보 리더기 — PDF 악보 인식 서버 (Audiveris)
---

# 악보 리더기 인식 서버

휴대폰 "악보 리더기" 앱이 PDF 악보를 보내면 [Audiveris](https://github.com/Audiveris/audiveris)로 음표를 읽어 MusicXML로 돌려줍니다.
이 페이지 주소로 들어가면 웹에서도 바로 쓸 수 있습니다.

- 올린 PDF와 결과는 1시간 뒤 자동으로 지워집니다.
- 소스: GitHub `super1935-netizen/Onyou` 저장소 (`server/`, `score-app/`, `Dockerfile`)
