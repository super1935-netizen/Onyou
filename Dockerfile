# 악보 리더기 — 웹 화면 + PDF 악보 자동 인식 서버
#   docker build -t onyou-score .
#   docker run -p 8080:8080 onyou-score      → http://localhost:8080

# ---- 1단계: Audiveris(악보 인식 프로그램) 빌드 ----
FROM eclipse-temurin:25-jdk AS audiveris
ARG AUDIVERIS_VERSION=5.11.0
RUN apt-get update && apt-get install -y --no-install-recommends git curl ca-certificates \
 && rm -rf /var/lib/apt/lists/*
RUN git clone --depth 1 --branch ${AUDIVERIS_VERSION} https://github.com/Audiveris/audiveris.git /src
WORKDIR /src
RUN ./gradlew --no-daemon -q --max-workers=2 :app:installDist \
 && mv app/build/install/app /opt/audiveris
# 문자 인식(제목·빠르기·파트 이름)용 언어 데이터: 영어 + 한국어
RUN mkdir -p /opt/tessdata \
 && for l in eng kor; do \
      curl -fsSL -o /opt/tessdata/$l.traineddata https://raw.githubusercontent.com/tesseract-ocr/tessdata/4.1.0/$l.traineddata; \
    done

# ---- 2단계: 실행 이미지 ----
FROM eclipse-temurin:25-jre
RUN apt-get update && apt-get install -y --no-install-recommends nodejs fontconfig libfreetype6 libgtk-3-0t64 \
 && rm -rf /var/lib/apt/lists/* \
 && (userdel -r ubuntu 2>/dev/null || true) && useradd -m -u 1000 app
COPY --from=audiveris /opt/audiveris /opt/audiveris
COPY --from=audiveris /opt/tessdata /opt/tessdata
COPY score-app /app/score-app
COPY server /app/server
ENV PORT=8080 \
    AUDIVERIS_CMD=/opt/audiveris/bin/Audiveris \
    TESSDATA_PREFIX=/opt/tessdata \
    JAVA_TOOL_OPTIONS="-Djava.awt.headless=true -Xmx2g"
USER app
WORKDIR /app/server
EXPOSE 8080
HEALTHCHECK --interval=30s --timeout=5s CMD node -e "fetch('http://127.0.0.1:'+process.env.PORT+'/api/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
CMD ["node", "server.js"]
