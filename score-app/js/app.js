/* 화면 동작 */
(function () {
  'use strict';
  const M = window.ScoreModel;
  const $ = (id) => document.getElementById(id);

  const SAMPLE = `제목: 예제 — 4성부 찬양 연습
작곡: 온유 악보 예제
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
    document.title = score.title + ' — 온유 악보';
    ['btn-export-nwc', 'btn-export-xml', 'btn-play', 'btn-stop', 'btn-mixer', 'key-down', 'key-up', 'key-val'].forEach(id => { $(id).disabled = false; });
    $('seek').disabled = false;
    $('loop-to').value = Math.min(4, score.measureStarts.length);
    $('loop-from').max = $('loop-to').max = score.measureStarts.length;
    buildMixer();
    updatePos(0);
    $('score-empty').hidden = true;
    switchTab('score');
    try {
      const o = ensureOSMD();
      await o.load(xml);
      o.render();
      setupCursor();
    } catch (e) {
      console.error(e);
      toast('악보 그리기 중 문제가 생겼습니다: ' + e.message + ' (연주와 NWC 변환은 가능합니다)', true);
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
        const viewing = openPDF(file, !state.omr).catch(e => { console.warn(e); });
        if (state.omr) await recognizePDF(file);
        else {
          await viewing;
          toast('이 화면에서는 PDF 자동 인식을 쓸 수 없습니다 (인식 서버 없음). PDF 원본 탭의 안내를 참고하세요.', true);
        }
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
  async function checkServer() {
    const line = $('omr-status-line');
    try {
      const r = await fetch('api/health', { cache: 'no-store' });
      const j = await r.json();
      state.omr = !!j.audiveris;
    } catch (e) { state.omr = false; }
    line.innerHTML = state.omr
      ? '<span class="ok-dot">●</span> 자동 인식 사용 가능 — 올리면 음표를 읽어 바로 연주합니다'
      : '<span class="warn-dot">●</span> 인식 서버에 연결되지 않았습니다. PDF는 보기만 됩니다 (MusicXML은 바로 연주 가능)';
  }
  checkServer();

  let omrToken = 0;
  function omrUI(title, msg, failed) {
    $('omr-modal').hidden = false;
    $('omr-title').textContent = title;
    $('omr-msg').textContent = msg;
    $('omr-spinner').classList.toggle('stop', !!failed);
    $('omr-cancel').textContent = failed ? '닫기' : '취소';
  }
  $('omr-cancel').onclick = () => { omrToken++; $('omr-modal').hidden = true; };

  async function recognizePDF(file) {
    const token = ++omrToken;
    omrUI('악보를 읽는 중…', 'PDF를 서버로 보내고 있습니다.');
    try {
      const up = await fetch('api/omr', { method: 'POST', headers: { 'Content-Type': 'application/pdf' }, body: file });
      const uj = await up.json().catch(() => ({}));
      if (!up.ok) throw new Error(uj.error || ('업로드 실패 (' + up.status + ')'));
      const id = uj.id;
      let st;
      for (;;) {
        await new Promise(r => setTimeout(r, 1500));
        if (token !== omrToken) return;
        const r = await fetch('api/omr/' + id, { cache: 'no-store' });
        st = await r.json();
        if (!r.ok) throw new Error(st.error || '상태 확인 실패');
        if (st.status === 'queued') omrUI('잠시 기다려 주세요', '앞에 ' + st.position + '개의 악보가 인식 중입니다.');
        else if (st.status === 'running') omrUI('악보를 읽는 중…', '음표를 인식하고 있습니다 · ' + st.elapsed + '초');
        else break;
      }
      if (st.status === 'error') throw new Error(st.message || '인식에 실패했습니다.');
      const res = await fetch('api/omr/' + id + '/result?n=0', { cache: 'no-store' });
      if (!res.ok) throw new Error('결과를 받지 못했습니다.');
      const xml = await M.readMXL(await res.arrayBuffer());
      if (token !== omrToken) return;
      const score = M.parseMusicXML(xml);
      if (!score.tracks.length || !score.tracks.some(t => M.trackRange(t))) throw new Error('음표를 찾지 못했습니다. 악보가 선명한지 확인해 주세요.');
      $('omr-modal').hidden = true;
      state.fileName = file.name;
      if (score.title === '제목 없음' || /^score$/i.test(score.title)) score.title = file.name.replace(/\.pdf$/i, '');
      openPartsDialog(score, xml, file.name + ' (자동 인식)', st.results);
    } catch (e) {
      if (token !== omrToken) return;
      console.error(e);
      omrUI('인식하지 못했습니다', e.message + '  — PDF 원본 탭에서 원본을 보거나, 직접 입력 탭에서 보면서 입력할 수 있습니다.', true);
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
    $('parts-summary').textContent = '파트 ' + score.tracks.length + '개 · ' + score.measureStarts.length + '마디를 읽었습니다. 이름과 음높이를 확인해 주세요.' +
      (movements > 1 ? ' (악장/곡이 ' + movements + '개로 나뉘어 첫 번째만 열었습니다)' : '') +
      (sug.some(s => s.octave) ? ' 테너 파트를 한 옥타브 낮게 고쳐 두었습니다.' : '');
    $('parts-modal').hidden = false;

    $('parts-ok').onclick = async () => {
      $('parts-modal').hidden = true;
      let changed = false;
      Array.from(rows.children).forEach((row, i) => {
        const t = score.tracks[i];
        const nm = row.querySelector('input').value.trim() || t.name;
        if (nm !== t.name) { t.name = nm; changed = true; }
        const o = parseInt(row.querySelector('select').value, 10);
        if (o) { M.shiftTrackOctave(t, o); changed = true; }
      });
      const bpm = parseFloat($('parts-bpm').value);
      if (bpm > 0 && Math.abs(bpm - score.tempos[0].bpm) > 0.5) {
        const ratio = bpm / score.tempos[0].bpm;
        score.tempos.forEach(tp => { tp.bpm *= ratio; });
        changed = true;
      }
      // 고친 내용이 있으면 고친 악보로 다시 그림
      await showScore(score, changed ? M.scoreToMusicXML(score) : xml, label);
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
        await osmd.load(currentView().xml);
        osmd.render();
        setupCursor();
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
  window.__onyou = { state, player, M };
})();
