/* 화면 동작 */
(function () {
  'use strict';
  const M = window.ScoreModel;
  const $ = (id) => document.getElementById(id);

  const SAMPLE = `제목: 예제 — 4성부 찬양 연습
작곡: 악보 리더기 예제
빠르기: 84
박자: 4/4
조표: G

[소프라노] 높은음
B4/4 B4 A4/8 G4 A4/4 | C5/2 B4/2 | C5/4 A4 D5/4. C5/8 | B4/1 |
D5/4 C5 B4 A4 | G4/8 A4 B4/4 A4/2 | B4/4 C5 A4/4. G4/8 | G4/1 |

[알토] 높은음
G4/4 G4 F4 F4 | E4/2 D4/2 | E4/4 E4 F4/2 | D4/1 |
G4/4 E4 D4 F4 | E4/4 D4 D4/2 | G4/4 G4 F4/4. G4/8 | D4/1 |

[테너] 테너
D4/4 D4 D4 D4 | G3/4 A3 B3/2 | A3/4 C4 A3/2 | G3/1 |
B3/4 C4 D4 D4 | C4/4 B3 A3/2 | D4/4 C4 C4/4. B3/8 | B3/1 |

[베이스] 낮은음
G3/4 G3 D3 D3 | C3/2 G2/2 | A2/4 C3 D3/2 | G2/1 |
G3/4 A3 B3 D3 | C3/4 G2 D3/2 | G3/4 E3 D3/2 | G2/1 |
`;
  const SATB = `제목: 새 악보
작곡:
빠르기: 90
박자: 4/4
조표: C

[소프라노] 높은음
E4/4 F4 G4 A4 | G4/1 |

[알토] 높은음
C4/4 D4 E4 F4 | E4/1 |

[테너] 테너
G3/4 A3 C4 C4 | C4/1 |

[베이스] 낮은음
C3/4 F3 E3 F3 | C3/1 |
`;

  const state = {
    score: null,
    xml: null,      // 렌더링/내보내기용 MusicXML
    fileName: '',
    pdf: null,
    pdfScale: 1.3,
    sidePage: 1,
    sideScale: 1.2,
    cursorTimes: [],
    cursorIdx: 0,
  };

  const player = new window.ScorePlayer.Player();
  let osmd = null;

  /* ---------- 공통 ---------- */
  let toastTimer = null;
  function toast(msg, isErr) {
    const t = $('toast');
    t.textContent = msg;
    t.className = 'toast' + (isErr ? ' err' : '');
    t.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { t.hidden = true; }, isErr ? 6000 : 2800);
  }
  function switchTab(name) {
    document.querySelectorAll('.tab').forEach(b => b.classList.toggle('active', b.dataset.tab === name));
    document.querySelectorAll('.panel').forEach(p => p.classList.toggle('active', p.id === 'panel-' + name));
    if (name === 'score' && osmd && state.xml) {
      // 숨겨져 있던 동안 크기가 바뀌었을 수 있으므로 다시 그림
      requestAnimationFrame(() => { try { osmd.render(); setupCursor(); } catch (e) { /* noop */ } });
    }
    if (name === 'edit' && $('chk-side-pdf').checked) renderSide();
  }
  document.querySelectorAll('.tab').forEach(b => b.addEventListener('click', () => switchTab(b.dataset.tab)));

  // claude.ai 아티팩트 안에서는 일반 다운로드가 막혀 있어 downloads 기능으로 저장 (허용 형식이 아니므로 zip으로 묶음)
  let artifactDownloads;
  async function getArtifactDownloads() {
    if (artifactDownloads !== undefined) return artifactDownloads;
    artifactDownloads = null;
    if (window.claude && typeof window.claude.use === 'function') {
      try { artifactDownloads = await window.claude.use('downloads'); } catch (e) { artifactDownloads = null; }
    }
    return artifactDownloads;
  }
  if (window.claude && typeof window.claude.use === 'function') getArtifactDownloads();
  async function download(name, text, mime) {
    const dl = await getArtifactDownloads();
    if (dl) {
      try {
        const zip = new window.JSZip();
        zip.file(name, text);
        const blob = await zip.generateAsync({ type: 'blob', compression: 'DEFLATE' });
        await dl.save({ filename: name.replace(/\.[^.]+$/, '') + '.zip', data: blob });
        toast('zip 파일로 저장했습니다. 압축을 풀면 ' + name + ' 이(가) 있습니다.');
      } catch (e) {
        if (e && e.code === 'declined') return;
        toast('저장하지 못했습니다: ' + ((e && e.message) || e), true);
      }
      return true;
    }
    // 휴대폰 앱: 파일을 만들어 공유 창으로 (드라이브·파일·카카오톡 등에 저장)
    const P = window.Capacitor && window.Capacitor.Plugins;
    if (P && P.Filesystem && P.Share && window.Capacitor.isNativePlatform && window.Capacitor.isNativePlatform()) {
      try {
        const b64 = btoa(unescape(encodeURIComponent(text)));
        const w = await P.Filesystem.writeFile({ path: name, data: b64, directory: 'CACHE' });
        await P.Share.share({ title: name, files: [w.uri], dialogTitle: name + ' 저장/보내기' });
      } catch (e) {
        if (!/cancel/i.test(String(e && (e.message || e)))) toast('저장하지 못했습니다: ' + ((e && e.message) || e), true);
      }
      return true;
    }
    const blob = new Blob([text], { type: mime || 'text/plain;charset=utf-8' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = name;
    document.body.appendChild(a);
    a.click();
    setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
    return false;
  }
  /** 브라우저 확인창 대신: 한 번 더 누르면 실행 (아티팩트 안에서는 confirm()이 막혀 있음) */
  function confirmByDoubleClick(btn, ask) {
    if (btn.dataset.armed === '1') { btn.dataset.armed = ''; btn.textContent = btn.dataset.label; return true; }
    btn.dataset.label = btn.dataset.label || btn.textContent;
    btn.dataset.armed = '1';
    btn.textContent = ask;
    clearTimeout(btn._t);
    btn._t = setTimeout(() => { btn.dataset.armed = ''; btn.textContent = btn.dataset.label; }, 3500);
    return false;
  }
  const store = {
    get(k) { try { return localStorage.getItem(k); } catch (e) { return null; } },
    set(k, v) { try { localStorage.setItem(k, v); } catch (e) { /* 저장 불가 환경 */ } },
  };
  function safeName(s) {
    return (s || 'score').replace(/[\\/:*?"<>|]+/g, '_').trim().slice(0, 80) || 'score';
  }

  /* ---------- 악보 렌더링 ---------- */
  function ensureOSMD() {
    if (osmd) return osmd;
    if (!window.opensheetmusicdisplay) throw new Error('악보 표시 라이브러리를 불러오지 못했습니다.');
    osmd = new window.opensheetmusicdisplay.OpenSheetMusicDisplay($('osmd'), {
      autoResize: true,
      backend: 'svg',
      drawTitle: true,
      drawComposer: true,
      drawPartNames: true,
      followCursor: true,
      cursorsOptions: [{ type: 0, color: '#e11d48', alpha: 0.45, follow: true }],
    });
    return osmd;
  }

  async function showScore(score, xml, sourceLabel) {
    player.load(score);
    state.score = score;
    state.xml = xml;
    state.transpose = 0;
    state.view = null;
    player.setTranspose(0);
    updateKeyUI();
    $('score-title').textContent = score.title + (score.composer ? ' — ' + score.composer : '') + (sourceLabel ? '  ·  ' + sourceLabel : '');
    document.title = score.title + ' — 악보 리더기';
    ['btn-export-nwc', 'btn-export-xml', 'btn-play', 'btn-stop', 'btn-mixer', 'key-down', 'key-up', 'key-val'].forEach(id => { $(id).disabled = false; });
    $('seek').disabled = false;
    $('loop-to').value = Math.min(4, score.measureStarts.length);
    $('loop-from').max = $('loop-to').max = score.measureStarts.length;
    buildMixer();
    updatePos(0);
    $('score-empty').hidden = true;
    switchTab('score');
    await drawScore(xml, score);
  }

  /** 화면용 MusicXML 정리: 악보 인식 결과의 8va(옥타브 이동) 표시는 그리기 라이브러리를 멈추게 할 수 있어 뺌.
   *  (음높이는 이미 실제 음으로 적혀 있어 연주에는 영향 없음) */
  function cleanForDisplay(xml) {
    if (xml.indexOf('octave-shift') < 0) return xml;
    try {
      const doc = new DOMParser().parseFromString(xml, 'application/xml');
      Array.from(doc.getElementsByTagName('octave-shift')).forEach(os => {
        const dt = os.parentNode, dir = dt && dt.parentNode;
        if (dt) dt.removeChild(os);
        if (dt && !dt.children.length && dir) dir.removeChild(dt);
        if (dir && dir.tagName === 'direction' && !Array.from(dir.children).some(c => c.tagName === 'direction-type') && dir.parentNode) dir.parentNode.removeChild(dir);
      });
      return new XMLSerializer().serializeToString(doc);
    } catch (e) { return xml; }
  }
  /** 악보 그리기. 실패하면 앱이 변환한 악보로 다시 시도 */
  async function drawScore(xml, score) {
    const o = ensureOSMD();
    try {
      await o.load(cleanForDisplay(xml));
      o.render();
      setupCursor();
      return true;
    } catch (e) {
      console.warn('원본 악보 그리기 실패, 변환본으로 다시 시도', e);
    }
    try {
      await o.load(M.scoreToMusicXML(score));
      o.render();
      setupCursor();
      return true;
    } catch (e) {
      console.error(e);
      toast('악보를 화면에 그리지 못했습니다 (연주와 NWC 변환은 가능합니다): ' + e.message, true);
      return false;
    }
  }

  /* 커서: 연주 위치를 악보에 표시 */
  function setupCursor() {
    state.cursorTimes = [];
    state.cursorIdx = 0;
    if (!osmd || !osmd.cursor) return;
    try {
      const c = osmd.cursor;
      c.reset();
      let guard = 0;
      while (!c.Iterator.EndReached && guard++ < 20000) {
        state.cursorTimes.push(c.Iterator.currentTimeStamp.RealValue * 4);
        c.next();
      }
      c.reset();
      c.show();
      state.cursorIdx = 0;
    } catch (e) {
      console.warn('cursor', e);
    }
  }
  function moveCursorTo(q) {
    if (!osmd || !state.cursorTimes.length) return;
    const times = state.cursorTimes;
    let k = 0;
    // 이진 탐색
    let lo = 0, hi = times.length - 1;
    while (lo <= hi) { const mid = (lo + hi) >> 1; if (times[mid] <= q + 1e-6) { k = mid; lo = mid + 1; } else hi = mid - 1; }
    if (k === state.cursorIdx) return;
    try {
      const c = osmd.cursor;
      if (k < state.cursorIdx) { c.reset(); state.cursorIdx = 0; }
      while (state.cursorIdx < k) { c.next(); state.cursorIdx++; }
    } catch (e) { /* noop */ }
  }

  /* 악보 클릭 → 그 마디부터 */
  $('osmd').addEventListener('click', (ev) => {
    if (!osmd || !state.score || !osmd.GraphicSheet) return;
    const svg = ev.target.closest('svg');
    if (!svg) return;
    const r = svg.getBoundingClientRect();
    const unit = 10 * osmd.zoom;
    const x = (ev.clientX - r.left) / unit, y = (ev.clientY - r.top) / unit;
    const list = osmd.GraphicSheet.MeasureList;
    for (let i = 0; i < list.length; i++) {
      for (const gm of list[i]) {
        if (!gm || !gm.PositionAndShape) continue;
        const ps = gm.PositionAndShape;
        const ax = ps.AbsolutePosition.x, ay = ps.AbsolutePosition.y;
        const x0 = ax + ps.BorderLeft, x1 = ax + ps.BorderRight, y0 = ay + ps.BorderTop - 2, y1 = ay + ps.BorderBottom + 2;
        if (x >= x0 && x <= x1 && y >= y0 && y <= y1) {
          const idx = gm.parentSourceMeasure && gm.parentSourceMeasure.measureListIndex != null ? gm.parentSourceMeasure.measureListIndex : i;
          if (idx < state.score.measureStarts.length) {
            player.seek(state.score.measureStarts[idx]);
            updatePos(player.currentQ());
            toast((idx + 1) + '마디부터');
          }
          return;
        }
      }
    }
  });

  /* ---------- 파일 열기 ---------- */
  async function openFile(file) {
    if (!file) return;
    const name = file.name;
    const ext = (name.split('.').pop() || '').toLowerCase();
    try {
      if (ext === 'pdf') {
        // 먼저 "PDF 확인 중" 표시 → PDF를 열고 인식 기능을 다시 확인한 뒤, 읽을지 묻습니다
        readingShow('PDF를 여는 중…');
        const viewing = openPDF(file, false).catch(e => { console.warn(e); });
        if (!state.omr) await checkServer().catch(() => {});
        await viewing;
        readingHide();
        askRead(file);
        return;
      }
      let xml;
      if (ext === 'mxl') xml = await M.readMXL(await file.arrayBuffer());
      else if (ext === 'xml' || ext === 'musicxml') xml = await file.text();
      else throw new Error('지원하지 않는 파일 형식입니다: .' + ext + ' (PDF, MusicXML, MXL 가능)');
      const score = M.parseMusicXML(xml);
      state.fileName = name;
      await showScore(score, xml, name);
      toast('“' + score.title + '” 을(를) 열었습니다. 파트 ' + score.tracks.length + '개, ' + score.measureStarts.length + '마디');
    } catch (e) {
      console.error(e);
      toast(e.message || String(e), true);
    }
  }
  $('file-input').addEventListener('change', (e) => { openFile(e.target.files[0]); e.target.value = ''; });
  $('file-input2').addEventListener('change', (e) => { openFile(e.target.files[0]); e.target.value = ''; });

  let dragDepth = 0;
  window.addEventListener('dragenter', (e) => { e.preventDefault(); dragDepth++; $('drop-overlay').hidden = false; });
  window.addEventListener('dragleave', () => { dragDepth = Math.max(0, dragDepth - 1); if (!dragDepth) $('drop-overlay').hidden = true; });
  window.addEventListener('dragover', (e) => e.preventDefault());
  window.addEventListener('drop', (e) => {
    e.preventDefault(); dragDepth = 0; $('drop-overlay').hidden = true;
    if (e.dataTransfer.files[0]) openFile(e.dataTransfer.files[0]);
  });

  /* ---------- PDF ---------- */
  async function openPDF(file, showTab) {
    const lib = window.pdfjsLib;
    if (!lib) throw new Error('PDF 라이브러리를 불러오지 못했습니다.');
    lib.GlobalWorkerOptions.workerSrc = 'vendor/pdf.worker.min.js';
    const data = new Uint8Array(await file.arrayBuffer());
    state.pdf = await lib.getDocument({ data, isEvalSupported: false }).promise;
    state.sidePage = 1;
    $('pdf-name').textContent = file.name + ' · ' + state.pdf.numPages + '쪽';
    $('pdf-name').classList.remove('muted');
    if (showTab) switchTab('pdf');
    await renderPDF();
  }
  async function renderPage(page, canvas, scale) {
    const vp = page.getViewport({ scale });
    const dpr = window.devicePixelRatio || 1;
    canvas.width = Math.floor(vp.width * dpr);
    canvas.height = Math.floor(vp.height * dpr);
    canvas.style.width = Math.floor(vp.width) + 'px';
    canvas.style.height = Math.floor(vp.height) + 'px';
    const ctx = canvas.getContext('2d');
    await page.render({ canvasContext: ctx, viewport: vp, transform: dpr !== 1 ? [dpr, 0, 0, dpr, 0, 0] : null }).promise;
  }
  let pdfRenderToken = 0;
  async function renderPDF() {
    if (!state.pdf) return;
    const token = ++pdfRenderToken;
    const box = $('pdf-pages');
    box.innerHTML = '';
    $('pdf-zoom').textContent = Math.round(state.pdfScale / 1.3 * 100) + '%';
    const n = Math.min(state.pdf.numPages, 60);
    for (let i = 1; i <= n; i++) {
      if (token !== pdfRenderToken) return;
      const page = await state.pdf.getPage(i);
      const c = document.createElement('canvas');
      box.appendChild(c);
      await renderPage(page, c, state.pdfScale);
    }
  }
  async function renderSide() {
    const has = !!state.pdf;
    $('side-empty').hidden = has;
    $('side-canvas').hidden = !has;
    if (!has) { $('side-page').textContent = '-'; return; }
    state.sidePage = Math.max(1, Math.min(state.pdf.numPages, state.sidePage));
    $('side-page').textContent = state.sidePage + ' / ' + state.pdf.numPages;
    const page = await state.pdf.getPage(state.sidePage);
    await renderPage(page, $('side-canvas'), state.sideScale);
  }
  $('pdf-zoom-in').onclick = () => { state.pdfScale = Math.min(4, state.pdfScale * 1.2); renderPDF(); };
  $('pdf-zoom-out').onclick = () => { state.pdfScale = Math.max(0.5, state.pdfScale / 1.2); renderPDF(); };
  $('pdf-to-edit').onclick = () => { $('chk-side-pdf').checked = true; $('edit-side').hidden = false; switchTab('edit'); };
  $('chk-side-pdf').onchange = (e) => { $('edit-side').hidden = !e.target.checked; if (e.target.checked) renderSide(); };
  $('side-prev').onclick = () => { state.sidePage--; renderSide(); };
  $('side-next').onclick = () => { state.sidePage++; renderSide(); };
  $('side-zoom-in').onclick = () => { state.sideScale = Math.min(4, state.sideScale * 1.2); renderSide(); };
  $('side-zoom-out').onclick = () => { state.sideScale = Math.max(0.4, state.sideScale / 1.2); renderSide(); };

  /* ---------- PDF 자동 인식 (서버의 Audiveris) ---------- */
  state.omr = false;
  // 휴대폰 앱(Capacitor)인지: 이 경우 인식은 같은 와이파이의 PC 악보 리더기에 맡김
  const isApp = !!(window.Capacitor && typeof window.Capacitor.isNativePlatform === 'function' && window.Capacitor.isNativePlatform());
  const isLocalHost = /^(localhost|127\.0\.0\.1)$/.test(location.hostname);
  const DEFAULT_PORT = 17800;
  // 인터넷 인식 서버(클라우드): 휴대폰 앱이 PC 없이도 PDF를 읽을 수 있게 함
  const CLOUD = (() => {
    const c = window.SCORE_READER_CLOUD || {};
    const u = String(c.url || '').trim();
    return u ? { url: u.replace(/\/?$/, '/'), page: String(c.page || '') } : null;
  })();
  function apiBase() {
    const b = store.get('onyou-api-base');
    if (b) return b;
    return isApp || location.protocol === 'file:' ? null : '';
  }
  // 실제로 쓰는 인식 서버 주소 (checkServer가 정함). null이면 아직 없음
  state.activeBase = null;
  state.omrSource = '';   // 'here' | 'pc' | 'cloud'
  function api(path) {
    const b = state.activeBase != null ? state.activeBase : apiBase();
    return (b == null ? '' : b) + path;
  }
  async function healthOf(base, ms) {
    try {
      const r = await fetchTimeout(base + 'api/health', { cache: 'no-store' }, ms);
      if (!r.ok) return false;
      const j = await r.json();
      return !!j.audiveris;
    } catch (e) { return false; }
  }
  /** 잠든 클라우드 서버를 깨움 (무료 서버는 오래 안 쓰면 잠듦). 최대 약 4분 기다림 */
  async function wakeCloud(token) {
    if (!CLOUD) return false;
    const t0 = Date.now();
    readingShow('인식 서버를 깨우는 중 (오래 안 쓰면 1~3분 걸립니다)');
    while (Date.now() - t0 < 240000) {
      if (token != null && token !== omrToken) return false;
      if (await healthOf(CLOUD.url, 12000)) {
        state.activeBase = CLOUD.url; state.omrSource = 'cloud'; state.omr = true;
        return true;
      }
      await new Promise(r => setTimeout(r, 5000));
    }
    return false;
  }
  function normalizeBase(v) {
    v = String(v || '').trim();
    if (!v) return '';
    if (!/^https?:\/\//i.test(v)) v = 'http://' + v;
    try {
      const u = new URL(v);
      if (!u.port && u.protocol === 'http:' && !/\.[a-z]{2,}$/i.test(u.hostname)) u.port = String(DEFAULT_PORT);
      return u.origin + '/';
    } catch (e) { return ''; }
  }
  async function fetchTimeout(url, opts, ms) {
    const ctl = new AbortController();
    const t = setTimeout(() => ctl.abort(), ms || 5000);
    try { return await fetch(url, { ...(opts || {}), signal: ctl.signal }); } finally { clearTimeout(t); }
  }
  let cloudWaking = false;
  async function checkServer() {
    const line = $('omr-status-line');
    // 확인이 끝난 뒤 한 번에 바꿈 (확인 도중에 인식이 시작돼도 주소가 비지 않도록)
    const remote = !!store.get('onyou-api-base');
    const base = apiBase();
    let found = null;
    if (base != null && await healthOf(base, 5000)) found = [base, remote ? 'pc' : 'here'];
    else if (CLOUD && await healthOf(CLOUD.url, 8000)) found = [CLOUD.url, 'cloud'];
    state.omr = !!found;
    state.activeBase = found ? found[0] : null;
    state.omrSource = found ? found[1] : '';
    const ai = state.omr || CLOUD ? null : await getAI();
    line.innerHTML = state.omr
      ? '<span class="ok-dot">●</span> 자동 인식 사용 가능' + ({ pc: ' (PC에 연결됨)', cloud: ' (인터넷 서버)' }[state.omrSource] || '') + ' — PDF를 올리면 읽어서 연주할 수 있게 바꿉니다'
      : CLOUD
        ? '<span class="ok-dot">●</span> 자동 인식 사용 가능 (인터넷 서버) — PDF를 올리면 읽어서 연주할 수 있게 바꿉니다'
      : ai
        ? '<span class="ok-dot">●</span> AI 인식 사용 가능' + (ai.kind === 'api' ? ' (Claude API 키)' : '') + ' — Claude가 PDF 악보를 읽어 연주할 수 있게 바꿉니다'
        : isApp || remote
          ? '<span class="warn-dot">●</span> PC의 악보 리더기에 연결되지 않았습니다. “⚙ PC 연결”을 눌러 주세요 (MusicXML은 바로 연주 가능)'
          : '<span class="warn-dot">●</span> 인식 서버에 연결되지 않았습니다. PDF는 보기만 됩니다 (MusicXML은 바로 연주 가능)';
    $('btn-connect').hidden = !(isApp || remote || (!state.omr && !ai));
    if (CLOUD && !state.omr && !cloudWaking) { cloudWaking = true; wakeCloud().then(ok => { cloudWaking = false; if (!omrBusy) readingHide(); if (ok) checkServer(); }); }
    if (state.omr && isLocalHost && !isApp) showPhoneButton();
  }
  checkServer();

  /* PC 연결 (휴대폰 앱) */
  $('btn-connect').onclick = () => {
    $('connect-url').value = (store.get('onyou-api-base') || '').replace(/^http:\/\//, '').replace(/\/$/, '');
    $('connect-msg').textContent = '';
    $('connect-modal').hidden = false;
  };
  $('connect-cancel').onclick = () => { $('connect-modal').hidden = true; };
  $('connect-test').onclick = async () => {
    const raw = $('connect-url').value;
    if (!raw.trim()) { store.set('onyou-api-base', ''); $('connect-modal').hidden = true; checkServer(); return; }
    const base = normalizeBase(raw);
    if (!base) { $('connect-msg').textContent = '주소를 이해할 수 없습니다. 예: 192.168.0.10:17800'; return; }
    $('connect-msg').textContent = base + ' 에 연결하는 중…';
    try {
      const r = await fetchTimeout(base + 'api/health', { cache: 'no-store' }, 6000);
      const j = await r.json();
      if (!j.audiveris) throw new Error('악보 인식 기능이 꺼져 있습니다');
      store.set('onyou-api-base', base);
      $('connect-modal').hidden = true;
      toast('PC의 악보 리더기에 연결했습니다. 이제 PDF를 올리면 PC가 인식합니다.');
      await checkServer();
      if (state.pendingPdf && state.omr) askRead(state.pendingPdf);
    } catch (e) {
      $('connect-msg').textContent = '연결하지 못했습니다. PC에서 악보 리더기가 켜져 있는지, 같은 와이파이인지, 주소가 맞는지 확인해 주세요.' + (e && e.message && e.name !== 'AbortError' ? ' (' + e.message + ')' : '');
    }
  };

  /* 휴대폰 연결 안내 (PC 프로그램) */
  async function showPhoneButton() {
    try {
      const r = await fetchTimeout(api('api/info'), { cache: 'no-store' }, 3000);
      const j = await r.json();
      if (!j.lan || !j.lan.length) return;
      state.phoneUrl = 'http://' + j.lan[0] + ':' + j.port;
      state.phoneAlt = j.lan.slice(1).map(ip => ip + ':' + j.port);
      $('btn-phone').hidden = false;
    } catch (e) { /* 없음 */ }
  }
  $('btn-phone').onclick = () => {
    if (!state.phoneUrl) return;
    const box = $('phone-qr');
    box.innerHTML = '';
    try {
      const qr = window.qrcode(0, 'M');
      qr.addData(state.phoneUrl);
      qr.make();
      box.innerHTML = qr.createSvgTag({ cellSize: 6, margin: 2, scalable: true });
    } catch (e) { box.textContent = ''; }
    $('phone-url').textContent = state.phoneUrl.replace(/^http:\/\//, '');
    $('phone-note').textContent = '처음 실행할 때 Windows 방화벽 창이 뜨면 “허용”을 눌러야 휴대폰에서 연결됩니다.' +
      (state.phoneAlt.length ? ' 연결이 안 되면 다른 주소도 시도해 보세요: ' + state.phoneAlt.join(', ') : '');
    $('phone-modal').hidden = false;
  };
  $('phone-close').onclick = () => { $('phone-modal').hidden = true; };

  let omrToken = 0;
  /* ---------- 읽는 중 표시 줄 ---------- */
  let readingTimer = null, readingStartAt = 0, readingLabel = '';
  function readingShow(text) {
    readingLabel = text;
    if (!readingTimer) {
      readingStartAt = Date.now();
      readingTimer = setInterval(readingPaint, 1000);
    }
    $('reading-bar').hidden = false;
    document.body.classList.add('is-reading');
    readingPaint();
  }
  function readingPaint() {
    const sec = Math.floor((Date.now() - readingStartAt) / 1000);
    $('reading-text').textContent = '⏳ ' + readingLabel + (sec >= 2 ? ' · ' + (sec >= 60 ? Math.floor(sec / 60) + '분 ' : '') + (sec % 60) + '초' : '');
  }
  function readingHide() {
    clearInterval(readingTimer); readingTimer = null;
    $('reading-bar').hidden = true;
    document.body.classList.remove('is-reading');
  }
  $('reading-bar').onclick = () => { if (omrBusy) { omrHidden = false; $('omr-modal').hidden = false; } };
  let omrBusy = false, omrHidden = false;
  function omrFinish() { omrBusy = false; omrHidden = false; readingHide(); $('omr-modal').hidden = true; }

  /* ---------- PDF를 올렸을 때: 읽을지 묻기 ---------- */
  function estimateText(pages, perPageSec) {
    const lo = pages * perPageSec[0], hi = pages * perPageSec[1];
    const f = (x) => x < 60 ? x + '초' : Math.round(x / 60) + '분';
    return lo === hi ? f(lo) : f(lo) + '~' + f(hi);
  }
  async function askRead(file) {
    const pages = state.pdf ? state.pdf.numPages : 0;
    const ai = state.omr ? null : await getAI();
    $('ask-file').textContent = '📄 ' + file.name + (pages ? ' · ' + pages + '쪽' : '');
    $('ask-read').hidden = false;
    $('ask-connect').hidden = true;
    $('ask-apikey').hidden = true;
    $('ask-view').textContent = '원본만 보기';
    if (state.omr) {
      $('ask-title').textContent = '이 악보를 읽을까요?';
      $('ask-msg').textContent = '음표를 읽어서 바로 연주하고 파트별로 들을 수 있게 바꿉니다.' +
        (pages ? ' 예상 시간: 약 ' + estimateText(pages, [8, 20]) + '.' : '') +
        ({ pc: ' (연결된 PC가 읽습니다)', cloud: ' (인터넷 서버가 읽습니다)' }[state.omrSource] || '');
      $('ask-read').textContent = '🎵 악보 읽기';
      $('ask-read').onclick = () => { $('ask-modal').hidden = true; recognizePDF(file); };
    } else if (CLOUD) {
      $('ask-title').textContent = '이 악보를 읽을까요?';
      $('ask-msg').textContent = '인터넷의 인식 서버가 음표를 읽어서 바로 연주할 수 있게 바꿉니다.' +
        (pages ? ' 예상 시간: 약 ' + estimateText(pages, [8, 20]) + '.' : '') +
        ' 서버가 잠들어 있으면 깨우는 데 1~3분이 더 걸립니다.';
      $('ask-read').textContent = '🎵 악보 읽기';
      $('ask-read').onclick = () => { $('ask-modal').hidden = true; recognizePDF(file); };
    } else if (ai) {
      const viaKey = ai.kind === 'api';
      $('ask-title').textContent = viaKey ? '이 악보를 읽을까요?' : 'AI로 이 악보를 읽을까요?';
      $('ask-msg').textContent = (viaKey
        ? 'Claude가 악보 그림을 보고 음표로 바꿉니다 (API 키 사용, 쓴 만큼 요금이 붙습니다).'
        : 'Claude가 악보 그림을 보고 음표로 바꿉니다. 회원님의 Claude 사용량이 쓰입니다.') +
        (pages ? ' 예상 시간: 약 ' + estimateText(Math.min(pages, 12), [30, 120]) + (pages > 12 ? ' (앞 12쪽만 읽습니다)' : '') + '.' : '') +
        (viaKey ? '' : ' 처음 한 번은 허용 여부를 묻습니다.');
      if (viaKey) { $('ask-apikey').hidden = false; $('ask-apikey').textContent = '🔑 API 키'; }
      $('ask-read').textContent = '✨ AI로 읽기';
      $('ask-read').onclick = () => { $('ask-modal').hidden = true; recognizeWithAI(file); };
    } else {
      $('ask-title').textContent = '지금은 악보를 읽을 수 없습니다';
      $('ask-apikey').hidden = !window.Anthropic;
      $('ask-apikey').textContent = '🔑 API 키 입력';
      $('ask-msg').textContent = isApp
        ? '악보를 읽으려면 둘 중 하나가 필요합니다: ① Claude API 키를 넣으면 휴대폰만으로 읽습니다. ② 같은 와이파이의 PC에서 “악보 리더기”를 켜고 “⚙ PC 연결”에 주소를 적으면 PC가 읽습니다.'
        : store.get('onyou-api-base')
          ? '연결해 둔 PC의 악보 리더기에 닿지 않습니다. PC에서 프로그램이 켜져 있는지, 같은 와이파이인지 확인한 뒤 다시 연결해 주세요.'
          : '이 화면에는 악보 인식 기능이 연결되어 있지 않습니다. PC의 악보 리더기에 연결하면 읽을 수 있습니다. 지금은 원본 보기만 됩니다.';
      $('ask-read').hidden = true;
      $('ask-connect').hidden = false;
      $('ask-view').textContent = '원본 보기';
    }
    state.pendingPdf = file;
    $('ask-modal').hidden = false;
    (($('ask-read').hidden ? $('ask-connect') : $('ask-read'))).focus();
  }
  $('ask-view').onclick = () => { $('ask-modal').hidden = true; state.pendingPdf = null; switchTab('pdf'); };
  $('ask-connect').onclick = () => { $('ask-modal').hidden = true; $('btn-connect').onclick(); };
  $('ask-apikey').onclick = () => { $('ask-modal').hidden = true; openApiKey(state.pendingPdf); };

  /* ---------- Claude API 키 ---------- */
  let apiKeyFor = null;
  function openApiKey(file) {
    apiKeyFor = file || null;
    const k = store.get(API_KEY_STORE) || '';
    $('apikey-input').value = '';
    $('apikey-input').placeholder = k ? '저장된 키: ' + k.slice(0, 10) + '…' + k.slice(-4) : 'sk-ant-로 시작하는 키';
    $('apikey-clear').hidden = !k;
    $('apikey-msg').textContent = '';
    $('apikey-modal').hidden = false;
    $('apikey-input').focus();
  }
  $('apikey-cancel').onclick = () => { $('apikey-modal').hidden = true; };
  $('apikey-clear').onclick = () => {
    store.set(API_KEY_STORE, ''); resetAI(); $('apikey-modal').hidden = true;
    toast('API 키를 지웠습니다.'); checkServer();
  };
  $('apikey-save').onclick = async () => {
    const k = $('apikey-input').value.trim();
    if (!k) { if (store.get(API_KEY_STORE)) { $('apikey-modal').hidden = true; } else $('apikey-msg').textContent = '키를 붙여 넣어 주세요.'; return; }
    if (!/^sk-ant-/.test(k)) { $('apikey-msg').textContent = 'Claude API 키는 sk-ant- 로 시작합니다.'; return; }
    store.set(API_KEY_STORE, k); resetAI();
    $('apikey-modal').hidden = true;
    toast('API 키를 저장했습니다. 이제 PC 없이 악보를 읽을 수 있습니다.');
    await checkServer();
    if (apiKeyFor) askRead(apiKeyFor);
  };
  $('connect-to-apikey').onclick = () => { $('connect-modal').hidden = true; openApiKey(state.pendingPdf); };

  function omrUI(title, msg, failed) {
    omrBusy = !failed;
    if (failed) omrHidden = false;
    if (failed) readingHide(); else readingShow(title.replace(/…$/, '') + (msg ? ' — ' + msg.replace(/ · \d+초$/, '').replace(/[.。]$/, '') : ''));
    $('omr-modal').hidden = omrHidden;
    $('omr-title').textContent = title;
    $('omr-msg').textContent = msg;
    $('omr-spinner').classList.toggle('stop', !!failed);
    $('omr-cancel').textContent = failed ? '닫기' : '취소';
    $('omr-start').hidden = true;
    $('omr-hide').hidden = !!failed;
    $('omr-live').hidden = true;
  }
  $('omr-cancel').onclick = () => { omrToken++; if (aiCtl) aiCtl.abort(); omrFinish(); };
  $('omr-hide').onclick = () => { omrHidden = true; $('omr-modal').hidden = true; toast('위쪽 줄에 진행 상황이 보입니다. 다 읽으면 결과 창이 뜹니다.'); };

  async function recognizePDF(file) {
    const token = ++omrToken;
    omrHidden = false;
    try {
      if (!state.omr && CLOUD) {
        omrUI('인식 서버를 깨우는 중…', '무료 서버라 오래 쓰지 않으면 잠듭니다. 1~3분 정도 기다려 주세요.');
        const ok = await wakeCloud(token);
        if (token !== omrToken) return;
        if (!ok) throw Object.assign(new Error('인식 서버가 깨어나지 않았습니다. 잠시 후 다시 시도해 주세요.'), { cloudDown: true });
        checkServer();
      }
      omrUI('악보를 읽는 중…', 'PDF를 서버로 보내고 있습니다.');
      const up = await fetch(api('api/omr'), { method: 'POST', headers: { 'Content-Type': 'application/pdf' }, body: file });
      const uj = await up.json().catch(() => ({}));
      if (!up.ok) throw new Error(uj.error || ('업로드 실패 (' + up.status + ')'));
      const id = uj.id;
      let st;
      for (;;) {
        await new Promise(r => setTimeout(r, 1500));
        if (token !== omrToken) return;
        const r = await fetch(api('api/omr/' + id), { cache: 'no-store' });
        st = await r.json();
        if (!r.ok) throw new Error(st.error || '상태 확인 실패');
        if (st.status === 'queued') omrUI('잠시 기다려 주세요', '앞에 ' + st.position + '개의 악보가 인식 중입니다.');
        else if (st.status === 'running') omrUI('악보를 읽는 중…', '음표를 인식하고 있습니다 · ' + st.elapsed + '초');
        else break;
      }
      if (st.status === 'error') throw new Error(st.message || '인식에 실패했습니다.');
      const res = await fetch(api('api/omr/' + id + '/result?n=0'), { cache: 'no-store' });
      if (!res.ok) throw new Error('결과를 받지 못했습니다.');
      const xml = await M.readMXL(await res.arrayBuffer());
      if (token !== omrToken) return;
      const score = M.parseMusicXML(xml);
      if (!score.tracks.length || !score.tracks.some(t => M.trackRange(t))) throw new Error('음표를 찾지 못했습니다. 악보가 선명한지 확인해 주세요.');
      omrFinish();
      state.fileName = file.name;
      if (score.title === '제목 없음' || /^score$/i.test(score.title)) score.title = file.name.replace(/\.pdf$/i, '');
      openPartsDialog(score, xml, file.name + ' (자동 인식)', st.results);
    } catch (e) {
      if (token !== omrToken) return;
      console.error(e);
      const offline = e instanceof TypeError || e.cloudDown;
      omrUI('인식하지 못했습니다', (e instanceof TypeError ? '인식 서버에 연결하지 못했습니다. 인터넷 연결을 확인해 주세요.' : e.message) +
        '  — PDF 원본 탭에서 원본을 보거나, 직접 입력 탭에서 보면서 입력할 수 있습니다.', true);
      if (offline && state.omrSource === 'cloud' || e.cloudDown) {
        state.omr = false;
        $('omr-start').hidden = false;
        $('omr-start').textContent = '다시 시도';
        $('omr-start').onclick = () => recognizePDF(file);
        if (CLOUD && CLOUD.page) {
          const msg = $('omr-msg');
          const a = document.createElement('a');
          a.href = CLOUD.page; a.target = '_blank'; a.rel = 'noopener';
          a.textContent = ' 서버 페이지 열기(깨우기)';
          msg.appendChild(a);
        }
      }
    }
  }

  /* ---------- AI 인식 (claude.ai 아티팩트 안에서: Claude가 악보 이미지를 읽음) ---------- */
  let aiPromise = null, aiCtl = null;
  const API_KEY_STORE = 'onyou-claude-key';
  const API_MODEL = 'claude-opus-5-5';
  /** Claude API 키로 직접 읽기 (휴대폰 앱 등): 아티팩트의 sample과 같은 모양으로 감쌈 */
  function makeApiSampler(key) {
    const A = window.Anthropic;
    const client = new A({ apiKey: key, dangerouslyAllowBrowser: true, maxRetries: 2 });
    const toBlock = async (blob) => {
      const buf = new Uint8Array(await blob.arrayBuffer());
      let bin = '';
      for (let i = 0; i < buf.length; i += 0x8000) bin += String.fromCharCode.apply(null, buf.subarray(i, i + 0x8000));
      return { type: 'image', source: { type: 'base64', media_type: blob.type || 'image/png', data: btoa(bin) } };
    };
    const sample = async (prompt, opts) => {
      const { images = [], signal, onText } = opts || {};
      const content = [...await Promise.all(images.map(toBlock)), { type: 'text', text: prompt }];
      try {
        const stream = client.beta.messages.stream({
          model: API_MODEL,
          max_tokens: 32000,
          output_config: { effort: 'medium' },
          // 안전 검사로 거절되면 서버가 다른 모델로 다시 시도
          betas: ['server-side-fallback-2026-07-01'],
          fallbacks: 'default',
          messages: [{ role: 'user', content }],
        }, { signal });
        stream.on('text', (_d, snapshot) => { if (onText) onText({ text: snapshot }); });
        const msg = await stream.finalMessage();
        if (msg.stop_reason === 'refusal') throw { code: 'refused' };
        const text = msg.content.filter(b => b.type === 'text').map(b => b.text).join('');
        return { text, truncated: msg.stop_reason === 'max_tokens' };
      } catch (e) {
        if (e && e.code && !(e instanceof Error)) throw e;
        if (e instanceof A.APIUserAbortError || (signal && signal.aborted)) throw { code: 'cancelled' };
        if (e instanceof A.AuthenticationError) throw { code: 'bad_key' };
        if (e instanceof A.PermissionDeniedError) throw { code: 'bad_key' };
        if (e instanceof A.RateLimitError) throw { code: 'rate_limited' };
        if (e instanceof A.APIConnectionError) throw { code: 'network' };
        if (e instanceof A.APIError && (e.status === 402 || e.type === 'billing_error')) throw { code: 'billing' };
        if (e instanceof A.APIError && /credit balance/i.test(e.message || '')) throw { code: 'billing' };
        throw e;
      }
    };
    return sample;
  }
  function resetAI() { aiPromise = null; }
  function getAI() {
    if (aiPromise) return aiPromise;
    aiPromise = (async () => {
      const key = store.get(API_KEY_STORE);
      if (key && window.Anthropic && !(window.claude && typeof window.claude.use === 'function')) {
        return { kind: 'api', maxImages: 2, sample: makeApiSampler(key) };
      }
      if (!window.claude || typeof window.claude.use !== 'function') return null;
      try {
        const s = await window.claude.use('sample');
        if (!s) return null;
        const lim = await s.limits().catch(() => null);
        if (!lim || !lim.images) return null;
        return { sample: s, maxImages: lim.images.maxCount || 1 };
      } catch (e) { return null; }
    })();
    return aiPromise;
  }

  const AI_FORMAT = `출력 형식 (이 앱의 악보 표기법, 다른 말은 쓰지 말 것):
제목: (제목)
빠르기: (♩ 기준 숫자, 표시가 없으면 90)
박자: 4/4
조표: (샵 개수는 양수, 플랫 개수는 음수 숫자. 예: 샵 2개 → 2, 플랫 3개 → -3, 없으면 0)

[파트이름] 음자리표
음표들...

- 음자리표: 높은음 / 낮은음 / 테너 (높은음자리표 아래 작은 8이 있는 보표) / 알토
- 음표: 음이름(C D E F G A B) + 임시표(# b n) + 옥타브 숫자 / 길이. 가운데 도 = C4.
  길이: 1=온음표 2=2분 4=4분 8=8분 16=16분, 점음표는 뒤에 . (예 G4/4.), 셋잇단은 t (예 C5/8t)
- 쉼표: r/4, 화음: (C4 E4 G4)/2, 붙임줄: 앞 음 뒤에 ~ (예 G4/2~ G4/4), 마디선: |
- 조표가 붙는 음에는 임시표를 쓰지 않는다 (조표가 G면 F4라고만 써도 F#). 악보에 직접 적힌 임시표만 쓴다.
- '테너' 음자리표 보표는 적힌 그대로의 음이름·옥타브로 쓴다 (앱이 한 옥타브 낮춰 연주함).
- 가사, 셈여림, 연주 기호는 쓰지 않는다. 도돌이표는 무시하고 적힌 순서대로.
- 보표마다 [파트이름] 블록을 하나씩. 한 보표에 성부가 둘(기둥 위/아래)이면 위 성부와 아래 성부를 별도 파트로 나눈다
  (예: 4성부 합창이 두 보표면 소프라노·알토 / 테너·베이스, 이때 테너는 '낮은음').
- 파트 이름은 악보에 적힌 이름을 한국어로(소프라노, 알토, 테너, 베이스, 피아노 오른손 등). 없으면 파트1, 파트2.
- 각 마디는 박자표에 맞게 길이를 정확히 맞춘다. 못갖춘마디는 실제 길이대로.`;

  /** 캔버스에서 가운데쯤의 가장 하얀 가로줄 위치(오선 사이)를 찾음 */
  function findSplitRow(canvas) {
    const ctx = canvas.getContext('2d');
    const w = canvas.width, h = canvas.height;
    const y0 = Math.floor(h * 0.35), y1 = Math.floor(h * 0.65);
    const data = ctx.getImageData(0, y0, w, y1 - y0).data;
    let best = Math.floor(h / 2), bestDark = Infinity;
    for (let y = 0; y < y1 - y0; y++) {
      let dark = 0;
      for (let x = 0; x < w; x += 2) { const i = (y * w + x) * 4; if (data[i] + data[i + 1] + data[i + 2] < 600) dark++; }
      // 가운데에 가까울수록 약간 우대
      const score = dark + Math.abs(y + y0 - h / 2) / h * 4;
      if (score < bestDark) { bestDark = score; best = y + y0; }
    }
    return best;
  }
  function cropToBlob(canvas, y, hgt) {
    const c = document.createElement('canvas');
    c.width = canvas.width; c.height = hgt;
    const cx = c.getContext('2d');
    cx.fillStyle = '#fff'; cx.fillRect(0, 0, c.width, c.height);
    cx.drawImage(canvas, 0, y, canvas.width, hgt, 0, 0, canvas.width, hgt);
    return new Promise(r => c.toBlob(b => r(b), 'image/png'));
  }
  async function pageImages(pageNo) {
    const page = await state.pdf.getPage(pageNo);
    const vp1 = page.getViewport({ scale: 1 });
    const scale = 1800 / vp1.width; // 가로 1800px 정도로 그림
    const vp = page.getViewport({ scale });
    const c = document.createElement('canvas');
    c.width = Math.floor(vp.width); c.height = Math.floor(vp.height);
    const cx = c.getContext('2d');
    cx.fillStyle = '#fff'; cx.fillRect(0, 0, c.width, c.height);
    await page.render({ canvasContext: cx, viewport: vp }).promise;
    const split = findSplitRow(c);
    return [await cropToBlob(c, 0, split), await cropToBlob(c, split, c.height - split)];
  }

  /** 여러 쪽의 결과를 파트별로 이어 붙임 */
  function mergePages(texts) {
    const header = [];
    const parts = new Map(); // name → {head, lines}
    texts.forEach((t, pi) => {
      let cur = null;
      t.replace(/```[a-z]*\n?/g, '').split(/\r?\n/).forEach(line => {
        const l = line.trim();
        if (!l) return;
        const m = l.match(/^\[([^\]]+)\]/);
        if (m) {
          const name = m[1].trim();
          if (!parts.has(name)) parts.set(name, { head: l, lines: [] });
          cur = parts.get(name);
          return;
        }
        if (!cur) { if (pi === 0 && /^(제목|작곡|빠르기|박자|조표)\s*[:：]/.test(l)) header.push(l); return; }
        if (/^(제목|작곡|빠르기)\s*[:：]/.test(l)) return;
        cur.lines.push(l);
      });
      // 쪽이 끝날 때 마디선이 없으면 붙여 줌
      parts.forEach(p => { const last = p.lines[p.lines.length - 1]; if (last && !/\|\s*$/.test(last) && !/^(박자|조표)/.test(last)) p.lines[p.lines.length - 1] = last + ' |'; });
    });
    const out = header.slice();
    parts.forEach(p => { out.push(''); out.push(p.head); p.lines.forEach(l => out.push(l)); });
    return out.join('\n') + '\n';
  }

  async function recognizeWithAI(file) {
    const ai = await getAI();
    if (!ai) return;
    const token = ++omrToken;
    omrHidden = false;
    const n = Math.min(state.pdf.numPages, 12);
    const texts = [];
    let partHeads = '';
    try {
      for (let pg = 1; pg <= n; pg++) {
        omrUI('AI가 악보를 읽는 중…', pg + ' / ' + n + '쪽 이미지를 준비하고 있습니다.');
        const imgs = await pageImages(pg);
        if (token !== omrToken) return;
        const images = ai.maxImages >= 2 ? imgs : imgs.slice(0, 1);
        const prompt = 'PDF 악보의 ' + pg + '쪽' + (n > 1 ? ' (전체 ' + n + '쪽 중)' : '') + '을 ' +
          (images.length > 1 ? '위쪽 절반(첫 번째 이미지)과 아래쪽 절반(두 번째 이미지)으로 나눈 그림입니다. ' : '그림입니다. ') +
          '이 쪽에 적힌 모든 음표를 빠짐없이 아래 형식으로 옮겨 적어 주세요.\n' +
          (pg > 1 && partHeads ? '앞쪽에서 이어지는 곡입니다. 제목/빠르기 줄은 쓰지 말고, 파트 머리말은 반드시 다음과 똑같이 쓰세요:\n' + partHeads + '\n' : '') +
          '\n' + AI_FORMAT;
        aiCtl = new AbortController();
        $('omr-msg').textContent = pg + ' / ' + n + '쪽을 읽고 있습니다. (생각하는 중…)';
        readingLabel = 'AI가 악보를 읽는 중 — ' + pg + ' / ' + n + '쪽';
        const { text, truncated } = await ai.sample(prompt, {
          images, modelTier: 'complex', signal: aiCtl.signal,
          onText: ({ text }) => {
            if (token !== omrToken) return;
            $('omr-msg').textContent = pg + ' / ' + n + '쪽을 옮겨 적는 중…';
            readingLabel = 'AI가 악보를 읽는 중 — ' + pg + ' / ' + n + '쪽';
            const live = $('omr-live'); live.hidden = false; live.textContent = text.slice(-1200);
            live.scrollTop = live.scrollHeight;
          },
        });
        if (token !== omrToken) return;
        texts.push(text);
        if (pg === 1) partHeads = (text.match(/^\s*\[[^\]]+\].*$/gm) || []).map(x => x.trim()).join('\n');
        if (truncated) toast(pg + '쪽 결과가 길어서 일부 잘렸습니다.', true);
      }
      const merged = mergePages(texts);
      const { score, errors } = M.parseText(merged);
      if (!score.tracks.length || !score.tracks.some(t => M.trackRange(t))) throw { code: 'no_notes' };
      // AI는 테너(작은 8) 보표를 적힌 그대로 읽으므로 실제 음높이(한 옥타브 아래)로 옮김
      let shifted = false;
      score.tracks.forEach(t => {
        if (t.clef === 'treble8vb') {
          t.measures.forEach(m => m.events.forEach(e => e.pitches.forEach(pp => { pp.octave -= 1; })));
          shifted = true;
        }
      });
      const fixedText = shifted ? M.scoreToText(score) : merged;
      editor.value = fixedText; store.set('onyou-score-text', fixedText);
      omrFinish();
      if (score.title === '제목 없음') score.title = file.name.replace(/\.pdf$/i, '');
      state.fileName = file.name;
      openPartsDialog(score, M.scoreToMusicXML(score), file.name + ' (AI 인식)', 1);
      if (errors.length) toast('일부 음표 표기를 읽지 못했습니다 (' + errors.length + '곳). 직접 입력 · 편집 탭에서 고칠 수 있습니다.', true);
    } catch (e) {
      if (token !== omrToken) return;
      const code = e && e.code;
      if (code === 'cancelled') { omrFinish(); return; }
      const msg = {
        not_granted: 'Claude 사용을 허용하지 않아서 인식할 수 없습니다.',
        sampling_disabled: '이 계정에서는 Claude를 쓸 수 없습니다.',
        rate_limited: '지금은 사용량 한도에 걸렸습니다. 잠시 후 다시 시도해 주세요.',
        image_rejected: 'PDF 이미지를 보낼 수 없었습니다.',
        refused: 'Claude가 이 악보를 처리하지 않았습니다.',
        no_notes: '음표를 찾지 못했습니다. 더 선명한 악보로 시도해 주세요.',
        bad_key: 'API 키가 올바르지 않습니다. 🔑 API 키를 다시 확인해 주세요.',
        billing: 'API 계정에 남은 크레딧이 없습니다. platform.claude.com에서 크레딧을 충전해 주세요.',
        network: 'Claude에 연결하지 못했습니다. 인터넷 연결을 확인해 주세요.',
      }[code] || ('인식에 실패했습니다' + (e && e.message ? ': ' + e.message : '.'));
      omrUI('인식하지 못했습니다', msg, true);
      if (code === 'bad_key' || code === 'billing') { $('omr-start').hidden = false; $('omr-start').textContent = '🔑 API 키 확인'; $('omr-start').onclick = () => { omrFinish(); openApiKey(file); }; }
      else if (code !== 'not_granted' && code !== 'sampling_disabled') { $('omr-start').hidden = false; $('omr-start').textContent = '다시 시도'; $('omr-start').onclick = () => recognizeWithAI(file); }
    }
  }

  /** 파트 확인 결과(이름·옥타브·제목·빠르기)를 원본 MusicXML에 직접 반영. 파트 일부만 옥타브를 바꾸는 등 표현할 수 없으면 null */
  function patchXml(xml, score, octs) {
    try {
      const doc = new DOMParser().parseFromString(xml, 'application/xml');
      if (doc.getElementsByTagName('parsererror').length) return null;
      const root = doc.documentElement;
      const parts = Array.from(root.children).filter(e => e.tagName === 'part');
      const scoreParts = Array.from(doc.getElementsByTagName('score-part'));
      const byPart = new Map();
      score.tracks.forEach((t, i) => {
        const pi = t.partIndex != null ? t.partIndex : i;
        if (!byPart.has(pi)) byPart.set(pi, []);
        byPart.get(pi).push(i);
      });
      for (const [pi, idxs] of byPart) {
        const part = parts[pi];
        if (!part) return null;
        const o = octs[idxs[0]] || 0;
        if (idxs.some(i => (octs[i] || 0) !== o)) return null; // 파트 안에서 서로 다르게 옮김
        if (o) {
          Array.from(part.getElementsByTagName('pitch')).forEach(pt => {
            const oc = pt.getElementsByTagName('octave')[0];
            if (oc) oc.textContent = String(parseInt(oc.textContent, 10) + o);
          });
          // 쉼표 표시 위치도 같이 옮김 (안 그러면 오선 밖에 그려짐)
          Array.from(part.getElementsByTagName('display-octave')).forEach(d => {
            d.textContent = String(parseInt(d.textContent, 10) + o);
          });
          if (o === -1) Array.from(part.getElementsByTagName('clef')).forEach(c => {
            const sign = c.getElementsByTagName('sign')[0];
            if (!sign || sign.textContent.trim() !== 'G' || c.getElementsByTagName('clef-octave-change').length) return;
            const co = doc.createElementNS(root.namespaceURI, 'clef-octave-change');
            co.textContent = '-1';
            const line = c.getElementsByTagName('line')[0];
            if (line && line.nextSibling) c.insertBefore(co, line.nextSibling); else c.appendChild(co);
          });
        }
        // 파트 이름: 한 파트에 트랙이 여럿이면 공통 이름(괄호, 오른손/왼손 뺀 것)
        const names = idxs.map(i => score.tracks[i].name);
        let nm = names[0];
        if (names.length > 1) nm = names[0].replace(/\s*\([^)]*\)\s*$/, '').replace(/\s*(오른손|왼손)(\/위|\/아래)?$/, '');
        const sp = scoreParts[pi];
        if (sp) {
          let pn = sp.getElementsByTagName('part-name')[0];
          if (!pn) { pn = doc.createElementNS(root.namespaceURI, 'part-name'); sp.insertBefore(pn, sp.firstChild); }
          pn.textContent = nm;
          const ab = sp.getElementsByTagName('part-abbreviation')[0];
          if (ab) ab.textContent = nm;
        }
      }
      // 제목
      let work = root.getElementsByTagName('work')[0];
      if (!work) { work = doc.createElementNS(root.namespaceURI, 'work'); root.insertBefore(work, root.firstElementChild); }
      let wt = work.getElementsByTagName('work-title')[0];
      if (!wt) { wt = doc.createElementNS(root.namespaceURI, 'work-title'); work.appendChild(wt); }
      wt.textContent = score.title;
      const mt = root.getElementsByTagName('movement-title')[0];
      if (mt) mt.parentNode.removeChild(mt);
      // 인식된 제목/부제 글자(깨진 경우가 많음)는 지우고 위 제목만 표시
      const pw = parseFloat((root.getElementsByTagName('page-width')[0] || {}).textContent) || 1400;
      Array.from(root.getElementsByTagName('credit')).forEach(cr => {
        const ty = cr.getElementsByTagName('credit-type')[0];
        const typ = ty && ty.textContent.trim();
        const w = cr.getElementsByTagName('credit-words')[0];
        const txt = w ? w.textContent.trim() : '';
        const x = w ? parseFloat(w.getAttribute('default-x')) : NaN;
        const centered = !isNaN(x) && Math.abs(x - pw / 2) < pw * 0.15;      // 가운데 = 제목/부제 자리
        const readable = /[가-힣]{2,}|[A-Za-z]{3,}|\d{4}[.\-/]\d/.test(txt);   // 깨진 글자 걸러내기
        const page = parseInt(cr.getAttribute('page') || '1', 10);
        if (typ === 'title' || typ === 'subtitle' || centered || !readable || page > 1) cr.parentNode.removeChild(cr);
      });
      // 빠르기 표시
      const bpm0 = Math.round(score.tempos[0].bpm);
      const pmin = root.getElementsByTagName('per-minute')[0];
      if (pmin) pmin.textContent = String(bpm0);
      return new XMLSerializer().serializeToString(doc);
    } catch (e) {
      console.warn('patchXml', e);
      return null;
    }
  }

  function openPartsDialog(score, xml, label, movements) {
    const sug = M.suggestParts(score);
    const rows = $('parts-rows');
    rows.innerHTML = '';
    score.tracks.forEach((t, i) => {
      const r = M.trackRange(t);
      const row = document.createElement('div');
      row.className = 'part-row';
      row.innerHTML = '<span class="idx">' + (i + 1) + '</span><input type="text" maxlength="40">' +
        '<select><option value="0">음높이 그대로</option><option value="-1">한 옥타브 낮게 (테너)</option><option value="1">한 옥타브 높게</option></select>' +
        '<span class="range"></span>';
      row.querySelector('input').value = sug[i].name;
      row.querySelector('select').value = String(sug[i].octave);
      const upd = () => {
        const o = parseInt(row.querySelector('select').value, 10) * 12;
        row.querySelector('.range').textContent = r ? '음역 ' + M.midiName(r.lo + o) + '~' + M.midiName(r.hi + o) + ' · ' + r.n + '음' : '음표 없음';
      };
      row.querySelector('select').onchange = upd;
      upd();
      rows.appendChild(row);
    });
    $('parts-bpm').value = Math.round(score.tempos[0].bpm);
    // 제목: 인식이 깨졌으면 비워 두고 고치게 함
    const tGood = score.title && score.title !== '제목 없음' && /[가-힣]{2,}|[A-Za-z]{3,}/.test(score.title);
    $('parts-title').value = tGood ? score.title : '';
    $('parts-title').placeholder = '곡 제목을 입력하세요';
    const vocalIdx = sug.map((x, i) => (x.vocal ? i : -1)).filter(i => i >= 0);
    $('parts-male').hidden = !vocalIdx.length || score.tracks.length < 2;
    $('parts-male').onclick = () => {
      const sels = Array.from(rows.children).map(r => r.querySelector('select'));
      const allDown = vocalIdx.every(i => sels[i].value === '-1');
      vocalIdx.forEach(i => { sels[i].value = allDown ? '0' : '-1'; sels[i].onchange(); });
      $('parts-male').classList.toggle('on', !allDown);
    };
    $('parts-male').classList.remove('on');
    $('parts-summary').textContent = '파트 ' + score.tracks.length + '개 · ' + score.measureStarts.length + '마디를 읽었습니다. 이름과 음높이를 확인해 주세요.' +
      (movements > 1 ? ' (악장/곡이 ' + movements + '개로 나뉘어 첫 번째만 열었습니다)' : '') +
      (sug.some(s => s.octave) ? ' 테너 파트를 한 옥타브 낮게 고쳐 두었습니다.' : '');
    $('parts-modal').hidden = false;

    $('parts-ok').onclick = async () => {
      $('parts-modal').hidden = true;
      let changed = false;
      const octs = [];
      Array.from(rows.children).forEach((row, i) => {
        const t = score.tracks[i];
        const nm = row.querySelector('input').value.trim() || t.name;
        if (nm !== t.name) { t.name = nm; changed = true; }
        const o = parseInt(row.querySelector('select').value, 10);
        octs[i] = o;
        if (o) { M.shiftTrackOctave(t, o); changed = true; }
      });
      const ttl = $('parts-title').value.trim();
      if (ttl && ttl !== score.title) { score.title = ttl; changed = true; }
      const bpm = parseFloat($('parts-bpm').value);
      if (bpm > 0 && Math.abs(bpm - score.tempos[0].bpm) > 0.5) {
        const ratio = bpm / score.tempos[0].bpm;
        score.tempos.forEach(tp => { tp.bpm *= ratio; });
        changed = true;
      }
      // 고친 내용이 있으면: 가능하면 원본 MusicXML에 직접 반영(모양 유지), 안 되면 변환본으로
      let outXml = xml;
      if (changed) outXml = patchXml(xml, score, octs) || M.scoreToMusicXML(score);
      await showScore(score, outXml, label);
      toast('▶ 를 눌러 들어보세요. 🎚 파트에서 내 파트만 크게 들을 수 있습니다.');
    };
    $('parts-skip').onclick = async () => {
      $('parts-modal').hidden = true;
      await showScore(score, xml, label);
    };
  }

  /* ---------- 직접 입력 ---------- */
  const editor = $('editor');
  editor.value = store.get('onyou-score-text') || SAMPLE;
  editor.addEventListener('input', () => store.set('onyou-score-text', editor.value));
  editor.addEventListener('keydown', (e) => {
    if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') { e.preventDefault(); renderFromText(); }
  });

  async function renderFromText() {
    const { score, errors } = M.parseText(editor.value);
    const box = $('edit-errors');
    if (errors.length) {
      box.hidden = false;
      box.textContent = '확인이 필요한 부분:\n' + errors.slice(0, 12).join('\n') + (errors.length > 12 ? '\n… 외 ' + (errors.length - 12) + '개' : '');
    } else box.hidden = true;
    if (!score.tracks.length) return;
    // 마디 길이 검사
    const warn = [];
    score.tracks.forEach(t => t.measures.forEach((m, i) => {
      const used = m.events.reduce((s, e) => s + e.dur, 0);
      let time = null;
      for (let k = i; k >= 0 && !time; k--) time = t.measures[k].time;
      const nominal = time ? time[0] * 4 / time[1] : 4;
      if (i > 0 && i < t.measures.length - 1 && used > 1e-6 && Math.abs(used - nominal) > 1e-3) {
        warn.push('[' + t.name + '] ' + (i + 1) + '마디: 박자가 ' + (used > nominal ? '넘칩니다' : '모자랍니다') + ' (' + (+used.toFixed(3)) + ' / ' + nominal + '박)');
      }
    }));
    if (warn.length) {
      box.hidden = false;
      box.textContent = (errors.length ? box.textContent + '\n\n' : '') + '박자 확인:\n' + warn.slice(0, 10).join('\n') + (warn.length > 10 ? '\n…' : '');
    }
    state.fileName = '';
    await showScore(score, M.scoreToMusicXML(score), '직접 입력');
    if (!errors.length) toast('악보를 그렸습니다 — ▶ 를 눌러 들어보세요');
  }
  $('btn-render').onclick = renderFromText;
  $('btn-template').onclick = () => {
    if (editor.value.trim() && !confirmByDoubleClick($('btn-template'), '한 번 더 누르면 바뀝니다')) return;
    editor.value = SATB; store.set('onyou-score-text', editor.value);
  };
  $('btn-from-score').onclick = () => {
    if (!state.score) { toast('먼저 악보를 열어 주세요.', true); return; }
    if (editor.value.trim() && !confirmByDoubleClick($('btn-from-score'), '한 번 더 누르면 바뀝니다')) return;
    editor.value = M.scoreToText(currentView().score);
    store.set('onyou-score-text', editor.value);
    toast('현재 악보를 편집용 텍스트로 가져왔습니다.');
  };
  const openSample = async () => {
    const { score } = M.parseText(SAMPLE);
    await showScore(score, M.scoreToMusicXML(score), '예제');
    toast('예제 악보입니다. 🎚 파트에서 내 파트만 크게 들어보세요.');
  };
  $('btn-sample').onclick = openSample;
  $('btn-sample2').onclick = openSample;

  /* ---------- 내보내기 ---------- */
  $('btn-export-nwc').onclick = async () => {
    if (!state.score) return;
    const v = currentView();
    const { text, warnings } = window.NwcExport.scoreToNwctxt(v.score);
    if (await download(safeName(state.score.title) + keySuffix() + '.nwctxt', text)) return;
    toast('NWC 텍스트(.nwctxt)로 저장했습니다. NoteWorthy Composer에서 열어 .nwc로 저장할 수 있습니다.' +
      (warnings.includes('tuplet') ? ' (셋잇단 외 잇단음표는 일반 음표로 바뀌었습니다)' : ''));
  };
  $('btn-export-xml').onclick = () => {
    if (!state.score) return;
    download(safeName(state.score.title) + keySuffix() + '.musicxml', currentView().xml, 'application/vnd.recordare.musicxml+xml');
  };

  /* ---------- 조옮김 ---------- */
  state.transpose = 0;
  function baseKey() {
    const t = state.score && state.score.tracks[0];
    return t && t.measures[0].key != null ? t.measures[0].key : 0;
  }
  /** 화면/저장에 쓰는 (조옮김된) 악보 */
  function currentView() {
    if (!state.transpose) return { score: state.score, xml: state.xml };
    if (!state.view || state.view.semis !== state.transpose) {
      const sc = M.transposeScore(state.score, state.transpose);
      state.view = { semis: state.transpose, score: sc, xml: M.scoreToMusicXML(sc) };
    }
    return state.view;
  }
  function keySuffix() {
    if (!state.transpose) return '';
    return ' (' + M.keyName(M.transposeKey(baseKey(), state.transpose)) + '장조 ' + (state.transpose > 0 ? '+' : '') + state.transpose + ')';
  }
  function updateKeyUI() {
    const b = $('key-val');
    const k0 = M.keyName(baseKey());
    if (!state.score) { b.textContent = '원래 키'; return; }
    if (!state.transpose) b.textContent = '원래 키 ' + k0;
    else b.textContent = k0 + ' → ' + M.keyName(M.transposeKey(baseKey(), state.transpose)) + ' (' + (state.transpose > 0 ? '+' : '') + state.transpose + ')';
    b.classList.toggle('changed', !!state.transpose);
    $('key-down').disabled = !state.score || state.transpose <= -12;
    $('key-up').disabled = !state.score || state.transpose >= 12;
  }
  let keyRenderTimer = null;
  function setTranspose(semis) {
    if (!state.score) return;
    state.transpose = Math.max(-12, Math.min(12, semis));
    player.setTranspose(state.transpose); // 소리는 바로
    updateKeyUI();
    // 악보는 연속으로 누를 때를 위해 잠깐 기다렸다가 다시 그림
    clearTimeout(keyRenderTimer);
    keyRenderTimer = setTimeout(async () => {
      if (!osmd) return;
      try {
        const v = currentView();
        await drawScore(v.xml, v.score);
        moveCursorTo(player.currentQ());
      } catch (e) { console.error(e); toast('조옮김한 악보를 그리지 못했습니다: ' + e.message, true); }
    }, 500);
  }
  $('key-down').onclick = () => setTranspose(state.transpose - 1);
  $('key-up').onclick = () => setTranspose(state.transpose + 1);
  $('key-val').onclick = () => setTranspose(0);

  /* ---------- 연주 ---------- */
  function fmtTime(s) { s = Math.max(0, Math.round(s)); return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); }
  function updatePos(q) {
    const sc = state.score;
    if (!sc) return;
    const mi = player.measureAt(q);
    $('pos').textContent = '마디 ' + (mi + 1) + ' / ' + sc.measureStarts.length + '  ·  ' + fmtTime(player.secOf(q) / player.speed) + ' / ' + fmtTime(player.durationSec());
    if (!seeking) $('seek').value = sc.totalQ ? Math.round(q / sc.totalQ * 1000) : 0;
    $('bpm-val').textContent = '♩=' + Math.round(player.bpmAt(q) * player.speed);
    moveCursorTo(q);
  }
  player.onTick = updatePos;
  player.onEnd = () => { setPlayIcon(); updatePos(0); };

  function setPlayIcon() { $('btn-play').textContent = player.playing ? '❚❚' : '▶'; }
  function togglePlay() {
    if (!state.score) return;
    if (player.playing) player.pause(); else player.play();
    setPlayIcon();
  }
  $('btn-play').onclick = togglePlay;
  $('btn-stop').onclick = () => { player.stop(); setPlayIcon(); updatePos(0); };
  document.addEventListener('keydown', (e) => {
    if (e.code === 'Space' && !/INPUT|TEXTAREA|SELECT|BUTTON/.test(document.activeElement.tagName)) { e.preventDefault(); togglePlay(); }
  });

  let seeking = false;
  $('seek').addEventListener('input', () => {
    seeking = true;
    const q = $('seek').value / 1000 * state.score.totalQ;
    const mi = player.measureAt(q);
    $('pos').textContent = '마디 ' + (mi + 1) + ' / ' + state.score.measureStarts.length;
  });
  $('seek').addEventListener('change', () => {
    seeking = false;
    const q = $('seek').value / 1000 * state.score.totalQ;
    player.seek(state.score.measureStarts[player.measureAt(q)]);
    updatePos(player.currentQ());
  });

  $('speed').addEventListener('input', (e) => {
    const v = e.target.value / 100;
    $('speed-val').textContent = e.target.value + '%';
    player.setSpeed(v);
    if (state.score) updatePos(player.currentQ());
  });
  $('chk-metro').onchange = (e) => { player.metronome = e.target.checked; if (player.playing) player.seek(player.currentQ()); };
  $('chk-countin').onchange = (e) => { player.countIn = e.target.checked; };
  function applyLoop() {
    if (!state.score) return;
    if ($('chk-loop').checked) {
      const a = parseInt($('loop-from').value, 10) || 1;
      const b = Math.max(a, parseInt($('loop-to').value, 10) || a);
      player.setLoop(a, b);
      if (player.playing) {
        const q = player.currentQ();
        if (q < player.loop.fromQ || q >= player.loop.toQ) player.seek(player.loop.fromQ);
      }
    } else player.setLoop(null);
  }
  ['chk-loop', 'loop-from', 'loop-to'].forEach(id => $(id).addEventListener('change', applyLoop));

  /* ---------- 파트 믹서 ---------- */
  function buildMixer() {
    const rows = $('mixer-rows');
    rows.innerHTML = '';
    player.tracks.forEach((t, i) => {
      const row = document.createElement('div');
      row.className = 'mix-row';
      row.innerHTML =
        '<span class="name" title="' + t.name.replace(/"/g, '&quot;') + '"></span>' +
        '<button class="btn sm tg focus" title="이 파트만 크게, 나머지는 작게">연습</button>' +
        '<button class="btn sm tg solo" title="이 파트만 듣기">솔로</button>' +
        '<button class="btn sm tg mute" title="이 파트 끄기">끄기</button>' +
        '<input type="range" min="0" max="100" value="' + Math.round(t.volume * 100) + '" title="음량">' +
        '<select title="음색"></select>';
      row.querySelector('.name').textContent = t.name;
      const sel = row.querySelector('select');
      Object.entries(window.ScorePlayer.SOUNDS).forEach(([k, v]) => {
        const o = document.createElement('option'); o.value = k; o.textContent = v; if (k === t.sound) o.selected = true; sel.appendChild(o);
      });
      sel.onchange = () => player.setTrack(i, { sound: sel.value });
      row.querySelector('input').oninput = (e) => player.setTrack(i, { volume: e.target.value / 100 });
      const bFocus = row.querySelector('.focus'), bSolo = row.querySelector('.solo'), bMute = row.querySelector('.mute');
      bFocus.onclick = () => { player.setFocus(player.focus === i ? -1 : i); syncMixer(); };
      bSolo.onclick = () => { player.setTrack(i, { solo: !t.solo }); syncMixer(); };
      bMute.onclick = () => { player.setTrack(i, { mute: !t.mute }); syncMixer(); };
      rows.appendChild(row);
    });
    syncMixer();
  }
  function syncMixer() {
    const rows = $('mixer-rows').children;
    player.tracks.forEach((t, i) => {
      const r = rows[i];
      if (!r) return;
      r.classList.toggle('focused', player.focus === i);
      r.querySelector('.focus').classList.toggle('on', player.focus === i);
      r.querySelector('.solo').classList.toggle('on', t.solo);
      r.querySelector('.mute').classList.toggle('on', t.mute);
    });
    const f = player.focus >= 0 ? player.tracks[player.focus].name : null;
    $('btn-mixer').textContent = f ? '🎚 연습: ' + f : '🎚 파트';
  }
  $('btn-mixer').onclick = () => { $('mixer').hidden = !$('mixer').hidden; };
  $('btn-mixer-close').onclick = () => { $('mixer').hidden = true; };
  $('others-level').oninput = (e) => player.setOthersLevel(e.target.value / 100);

  // 테스트/디버깅용
  window.__onyou = { state, player, M, openPartsDialog };
})();
