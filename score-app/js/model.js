/*
 * 악보 데이터 모델 + 변환기
 *  - MusicXML(.musicxml/.xml/.mxl) → 내부 모델
 *  - 텍스트 입력(간단 표기법) ↔ 내부 모델
 *  - 내부 모델 → MusicXML (화면 렌더링/내보내기용)
 *
 * 내부 모델
 *  Score  { title, composer, tempos:[{q,bpm}], tracks:[Track], measureStarts:[q], measureLens:[q] }
 *  Track  { name, clef, program, measures:[Measure] }
 *  Measure{ key?:fifths, time?:[n,d], clef?:string, events:[Ev] }
 *  Ev     { rest, pitches:[{step,alter,octave,tieStart,tieStop}], type, dots, tuplet, off, dur, start }
 *  (q = 4분음표 1개 길이 단위, off = 마디 안에서의 위치, start = 곡 전체에서의 위치)
 */
(function (global) {
  'use strict';

  const EPS = 1e-6;
  const STEPS = ['C', 'D', 'E', 'F', 'G', 'A', 'B'];
  const STEP_SEMI = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
  const SHARP_ORDER = ['F', 'C', 'G', 'D', 'A', 'E', 'B'];
  const FLAT_ORDER = ['B', 'E', 'A', 'D', 'G', 'C', 'F'];

  const TYPE_Q = { breve: 8, whole: 4, half: 2, quarter: 1, eighth: 0.5, '16th': 0.25, '32nd': 0.125, '64th': 0.0625 };
  const NUM_TYPE = { 1: 'whole', 2: 'half', 4: 'quarter', 8: 'eighth', 16: '16th', 32: '32nd', 64: '64th' };
  const TYPE_NUM = { breve: 1, whole: 1, half: 2, quarter: 4, eighth: 8, '16th': 16, '32nd': 32, '64th': 64 };

  function midiOf(p) {
    return (p.octave + 1) * 12 + STEP_SEMI[p.step] + (p.alter || 0);
  }
  function diatonic(p) {
    return p.octave * 7 + STEPS.indexOf(p.step);
  }
  function keyAlters(fifths) {
    const m = { C: 0, D: 0, E: 0, F: 0, G: 0, A: 0, B: 0 };
    if (fifths > 0) for (let i = 0; i < Math.min(7, fifths); i++) m[SHARP_ORDER[i]] = 1;
    if (fifths < 0) for (let i = 0; i < Math.min(7, -fifths); i++) m[FLAT_ORDER[i]] = -1;
    return m;
  }
  function typedDur(type, dots, tuplet) {
    let base = TYPE_Q[type] || 1;
    let d = base, add = base;
    for (let i = 0; i < (dots || 0); i++) { add /= 2; d += add; }
    if (tuplet) d = d * tuplet.normal / tuplet.actual;
    return d;
  }
  /** 임의의 길이(q)를 표준 음표 길이(점음표 포함)들로 분해 */
  function splitDur(q) {
    const opts = [];
    ['whole', 'half', 'quarter', 'eighth', '16th', '32nd', '64th'].forEach(t => {
      opts.push({ type: t, dots: 1, q: TYPE_Q[t] * 1.5 });
      opts.push({ type: t, dots: 0, q: TYPE_Q[t] });
    });
    opts.sort((a, b) => b.q - a.q);
    const out = [];
    let rem = q;
    let guard = 0;
    while (rem > 0.0625 / 2 - EPS && guard++ < 64) {
      const o = opts.find(o => o.q <= rem + EPS);
      if (!o) break;
      out.push({ type: o.type, dots: o.dots, q: o.q });
      rem -= o.q;
    }
    return out;
  }
  function guessType(q) {
    const parts = splitDur(q);
    return parts.length ? parts[0] : { type: 'quarter', dots: 0 };
  }

  /* ---------------- 공통 마무리: 마디 시작 위치 계산 ---------------- */
  function finalize(score) {
    const n = Math.max(0, ...score.tracks.map(t => t.measures.length));
    score.tracks.forEach(t => {
      while (t.measures.length < n) t.measures.push({ events: [] });
    });
    // 박자표 추적하여 마디 길이 결정 (실제 내용 길이와 박자표 중 큰 값, 못갖춘마디는 내용 기준)
    let time = [4, 4];
    const lens = [];
    for (let i = 0; i < n; i++) {
      score.tracks.forEach(t => { if (t.measures[i].time) time = t.measures[i].time; });
      const nominal = time[0] * 4 / time[1];
      let content = 0;
      score.tracks.forEach(t => {
        t.measures[i].events.forEach(e => { content = Math.max(content, e.off + e.dur); });
      });
      let len;
      if (content <= EPS) len = nominal;
      else if (i === 0 && content < nominal - EPS) len = content; // 못갖춘마디(anacrusis)
      else len = Math.max(content, nominal);
      if (score.measureLenOverride && score.measureLenOverride[i] != null) len = Math.max(content, score.measureLenOverride[i]);
      lens.push(len);
    }
    const starts = [];
    let q = 0;
    lens.forEach(l => { starts.push(q); q += l; });
    score.measureStarts = starts;
    score.measureLens = lens;
    score.totalQ = q;
    score.tracks.forEach(t => t.measures.forEach((m, i) => m.events.forEach(e => { e.start = starts[i] + e.off; })));
    if (!score.tempos || !score.tempos.length) score.tempos = [{ q: 0, bpm: 100 }];
    score.tempos.sort((a, b) => a.q - b.q);
    if (score.tempos[0].q > 0) score.tempos.unshift({ q: 0, bpm: score.tempos[0].bpm });
    delete score.measureLenOverride;
    return score;
  }

  /** 마디 안 이벤트 목록 + 빈 곳은 쉼표로 채운 목록 */
  function measureSequence(score, track, mi) {
    const m = track.measures[mi];
    const len = score.measureLens[mi];
    const evs = m.events.slice().sort((a, b) => a.off - b.off);
    const out = [];
    let cur = 0;
    const fill = (to) => {
      if (to - cur > EPS) {
        splitDur(to - cur).forEach(p => out.push({ rest: true, pitches: [], type: p.type, dots: p.dots, tuplet: null, off: cur, dur: p.q, filler: true }));
      }
    };
    evs.forEach(e => {
      if (e.off < cur - EPS) return; // 겹치는 이벤트(다른 성부)는 건너뜀
      fill(e.off);
      out.push(e);
      cur = e.off + e.dur;
    });
    if (!evs.length && len > EPS) {
      // 온마디 쉼표
      out.push({ rest: true, pitches: [], type: 'whole', dots: 0, tuplet: null, off: 0, dur: len, filler: true, wholeMeasure: true });
      cur = len;
    }
    fill(len);
    return out;
  }

  /* ---------------- MusicXML 가져오기 ---------------- */
  function childText(el, name) {
    if (!el) return null;
    for (const c of el.children) if (c.tagName === name) return c.textContent.trim();
    return null;
  }
  function child(el, name) {
    if (!el) return null;
    for (const c of el.children) if (c.tagName === name) return c;
    return null;
  }
  function children(el, name) {
    const out = [];
    if (!el) return out;
    for (const c of el.children) if (c.tagName === name) out.push(c);
    return out;
  }
  function clefFrom(el) {
    const sign = childText(el, 'sign');
    const line = parseInt(childText(el, 'line') || '0', 10);
    const oct = parseInt(childText(el, 'clef-octave-change') || '0', 10);
    if (sign === 'F') return 'bass';
    if (sign === 'C') return line === 4 ? 'tenor' : 'alto';
    if (sign === 'G' && oct === -1) return 'treble8vb';
    return 'treble';
  }

  function parseMusicXML(text) {
    const doc = new DOMParser().parseFromString(text, 'application/xml');
    if (doc.getElementsByTagName('parsererror').length) throw new Error('MusicXML 파일을 읽을 수 없습니다 (XML 오류).');
    const root = doc.documentElement;
    if (root.tagName === 'score-timewise') throw new Error('score-timewise 형식은 아직 지원하지 않습니다. partwise로 저장해 주세요.');
    if (root.tagName !== 'score-partwise') throw new Error('MusicXML(score-partwise) 파일이 아닙니다.');

    const title = childText(child(root, 'work'), 'work-title') || childText(root, 'movement-title') || '제목 없음';
    let composer = '';
    const ident = child(root, 'identification');
    children(ident, 'creator').forEach(c => { if (!composer || c.getAttribute('type') === 'composer') composer = c.textContent.trim(); });

    const partInfo = {};
    children(child(root, 'part-list'), 'score-part').forEach(sp => {
      const mi = child(sp, 'midi-instrument');
      partInfo[sp.getAttribute('id')] = {
        name: childText(sp, 'part-name') || sp.getAttribute('id'),
        program: mi && childText(mi, 'midi-program') ? parseInt(childText(mi, 'midi-program'), 10) - 1 : 0,
      };
    });

    const score = { title, composer, tempos: [], tracks: [] };
    const parts = children(root, 'part');
    const firstPartMeasureLens = [];

    parts.forEach((part, pi) => {
      const info = partInfo[part.getAttribute('id')] || { name: 'Part ' + (pi + 1), program: 0 };
      const trackMap = new Map(); // key "staff/voice" → track
      let divisions = 1;
      let staves = 1;
      const clefs = {};
      let curKey = 0;
      let curTime = [4, 4];
      const measures = children(part, 'measure');
      const pendingKey = { set: false }, pendingTime = { set: false };
      const pendingClef = {};
      let measureQ = 0; // 이 파트 내 누적 위치(템포 기록용)

      const getTrack = (staff, voice) => {
        const k = staff + '/' + voice;
        if (!trackMap.has(k)) {
          trackMap.set(k, { staff, voice, name: info.name, clef: clefs[staff] || 'treble', program: info.program, measures: [], partIndex: pi });
        }
        return trackMap.get(k);
      };

      measures.forEach((meas, mi) => {
        let pos = 0, maxPos = 0;
        const lastStart = {}; // voice key → 마지막 음 시작 위치
        const lastEv = {};
        const measureAttr = { key: null, time: null, clefs: {} };

        for (const el of meas.children) {
          const tag = el.tagName;
          if (tag === 'attributes') {
            const d = childText(el, 'divisions');
            if (d) divisions = parseFloat(d);
            const st = childText(el, 'staves');
            if (st) staves = parseInt(st, 10);
            const key = child(el, 'key');
            if (key && childText(key, 'fifths') != null) { curKey = parseInt(childText(key, 'fifths'), 10); measureAttr.key = curKey; }
            const time = child(el, 'time');
            if (time && childText(time, 'beats')) {
              curTime = [parseInt(childText(time, 'beats'), 10) || 4, parseInt(childText(time, 'beat-type'), 10) || 4];
              measureAttr.time = curTime.slice();
            }
            children(el, 'clef').forEach(c => {
              const n = parseInt(c.getAttribute('number') || '1', 10);
              clefs[n] = clefFrom(c);
              measureAttr.clefs[n] = clefs[n];
            });
          } else if (tag === 'backup') {
            pos -= parseFloat(childText(el, 'duration') || '0') / divisions;
            if (pos < 0) pos = 0;
          } else if (tag === 'forward') {
            pos += parseFloat(childText(el, 'duration') || '0') / divisions;
            maxPos = Math.max(maxPos, pos);
          } else if (tag === 'direction' || tag === 'sound') {
            const snd = tag === 'sound' ? el : child(el, 'sound');
            if (snd && snd.getAttribute('tempo') && pi === 0) {
              score.tempos.push({ measure: mi, off: pos, bpm: parseFloat(snd.getAttribute('tempo')) });
            } else if (pi === 0 && tag === 'direction') {
              const metro = el.querySelector('metronome');
              const pm = metro && childText(metro, 'per-minute');
              const bu = metro && childText(metro, 'beat-unit');
              if (pm && !el.querySelector('sound[tempo]')) {
                const dots = metro.getElementsByTagName('beat-unit-dot').length;
                const bpm = parseFloat(pm) * typedDur(bu || 'quarter', dots, null);
                if (bpm > 0) score.tempos.push({ measure: mi, off: pos, bpm });
              }
            }
          } else if (tag === 'note') {
            if (child(el, 'grace') || child(el, 'cue')) continue;
            const isChord = !!child(el, 'chord');
            const voice = childText(el, 'voice') || '1';
            const staff = parseInt(childText(el, 'staff') || '1', 10);
            const dur = parseFloat(childText(el, 'duration') || '0') / divisions;
            const vk = staff + '/' + voice;
            const track = getTrack(staff, voice);
            while (track.measures.length <= mi) track.measures.push({ events: [] });
            const tm = track.measures[mi];

            const pitchEl = child(el, 'pitch');
            let pitch = null;
            if (pitchEl) {
              pitch = {
                step: childText(pitchEl, 'step'),
                alter: parseFloat(childText(pitchEl, 'alter') || '0'),
                octave: parseInt(childText(pitchEl, 'octave'), 10),
                tieStart: false, tieStop: false,
              };
              children(el, 'tie').forEach(t => {
                if (t.getAttribute('type') === 'start') pitch.tieStart = true;
                if (t.getAttribute('type') === 'stop') pitch.tieStop = true;
              });
            }
            if (isChord && lastEv[vk] && pitch) {
              lastEv[vk].pitches.push(pitch);
              lastEv[vk].rest = false;
              continue;
            }
            const start = isChord && lastStart[vk] != null ? lastStart[vk] : pos;
            const tmod = child(el, 'time-modification');
            const tuplet = tmod ? { actual: parseInt(childText(tmod, 'actual-notes'), 10) || 3, normal: parseInt(childText(tmod, 'normal-notes'), 10) || 2 } : null;
            let type = childText(el, 'type');
            let dots = children(el, 'dot').length;
            const isMeasureRest = child(el, 'rest') && child(el, 'rest').getAttribute('measure') === 'yes';
            if (!type || !TYPE_Q[type]) { const g = guessType(dur); type = g.type; dots = g.dots; }
            const ev = {
              rest: !pitch, pitches: pitch ? [pitch] : [], type, dots, tuplet,
              off: start, dur, wholeMeasure: !!isMeasureRest,
            };
            if (dur > EPS) tm.events.push(ev);
            lastEv[vk] = ev;
            lastStart[vk] = start;
            if (!isChord) pos = start + dur;
            maxPos = Math.max(maxPos, pos);
          }
        }

        // 마디 속성(조표/박자/음자리표)을 이 파트의 모든 트랙에 반영
        trackMap.forEach(t => {
          while (t.measures.length <= mi) t.measures.push({ events: [] });
          const m = t.measures[mi];
          if (measureAttr.key != null) m.key = measureAttr.key;
          if (measureAttr.time) m.time = measureAttr.time.slice();
          if (measureAttr.clefs[t.staff]) m.clef = measureAttr.clefs[t.staff];
        });
        if (pi === 0) firstPartMeasureLens[mi] = maxPos;
        measureQ += maxPos;
      });

      // 트랙 정리: 처음 마디에 조표/박자/음자리표가 없으면 넣어줌
      const tracks = Array.from(trackMap.values()).sort((a, b) => a.staff - b.staff || String(a.voice).localeCompare(String(b.voice), undefined, { numeric: true }));
      const voicesPerStaff = {};
      tracks.forEach(t => { voicesPerStaff[t.staff] = (voicesPerStaff[t.staff] || 0) + 1; });
      const staffVoiceIdx = {};
      tracks.forEach(t => {
        while (t.measures.length < measures.length) t.measures.push({ events: [] });
        // 첫 마디 상태 채우기
        let firstKey = 0, firstTime = [4, 4], firstClef = clefs[t.staff] || 'treble';
        for (const m of t.measures) { if (m.key != null) { firstKey = m.key; break; } }
        for (const m of t.measures) { if (m.time) { firstTime = m.time; break; } }
        for (const m of t.measures) { if (m.clef) { firstClef = m.clef; break; } }
        const m0 = t.measures[0];
        if (m0.key == null) m0.key = firstKey;
        if (!m0.time) m0.time = firstTime;
        if (!m0.clef) m0.clef = firstClef;
        t.clef = m0.clef;
        staffVoiceIdx[t.staff] = (staffVoiceIdx[t.staff] || 0) + 1;
        let label = info.name;
        if (staves > 1) label += ' ' + (t.staff === 1 ? '오른손/위' : t.staff === 2 ? '왼손/아래' : '보표' + t.staff);
        if (voicesPerStaff[t.staff] > 1) label += ' (성부 ' + staffVoiceIdx[t.staff] + ')';
        t.name = label;
        score.tracks.push(t);
      });
    });

    // 마디 길이: 첫 파트 기준 실제 길이 (못갖춘마디 포함)
    score.measureLenOverride = firstPartMeasureLens.map(v => (v > EPS ? v : null));
    // 박자표 기준을 우선하되 첫 마디 못갖춘마디는 내용 기준이 되도록 finalize에서 처리
    const tempoMarks = score.tempos;
    score.tempos = [];
    finalize(score);
    tempoMarks.forEach(t => {
      const q = (score.measureStarts[t.measure] || 0) + t.off;
      score.tempos = score.tempos.filter(x => Math.abs(x.q - q) > EPS);
      score.tempos.push({ q, bpm: t.bpm });
    });
    if (!tempoMarks.length) score.tempos = [{ q: 0, bpm: 100 }];
    score.tempos.sort((a, b) => a.q - b.q);
    if (score.tempos[0].q > EPS) score.tempos.unshift({ q: 0, bpm: score.tempos[0].bpm });
    return score;
  }

  async function readMXL(arrayBuffer) {
    if (!global.JSZip) throw new Error('JSZip 라이브러리를 불러오지 못했습니다.');
    const zip = await global.JSZip.loadAsync(arrayBuffer);
    let path = null;
    const container = zip.file('META-INF/container.xml');
    if (container) {
      const c = new DOMParser().parseFromString(await container.async('string'), 'application/xml');
      const rf = c.getElementsByTagName('rootfile')[0];
      if (rf) path = rf.getAttribute('full-path');
    }
    if (!path) {
      path = Object.keys(zip.files).find(n => !n.startsWith('META-INF') && /\.(xml|musicxml)$/i.test(n));
    }
    if (!path || !zip.file(path)) throw new Error('MXL 압축 파일 안에서 악보를 찾지 못했습니다.');
    return zip.file(path).async('string');
  }

  /* ---------------- 텍스트 표기법 ---------------- */
  const CLEF_ALIASES = {
    '높은음': 'treble', 'treble': 'treble', 'g': 'treble', '높은음자리표': 'treble',
    '낮은음': 'bass', 'bass': 'bass', 'f': 'bass', '낮은음자리표': 'bass',
    '알토': 'alto', 'alto': 'alto', 'c': 'alto',
    '테너': 'treble8vb', 'tenor': 'treble8vb', 'treble8': 'treble8vb', 'treble8vb': 'treble8vb', '테너8': 'treble8vb',
    '테너c': 'tenor', 'tenorc': 'tenor',
  };
  const KEY_NAMES = {
    'C': 0, 'G': 1, 'D': 2, 'A': 3, 'E': 4, 'B': 5, 'F#': 6, 'C#': 7,
    'F': -1, 'BB': -2, 'EB': -3, 'AB': -4, 'DB': -5, 'GB': -6, 'CB': -7,
    '다': 0, '사': 1, '라': 2, '가': 3, '마': 4, '나': 5, '바': -1,
    '내림나': -2, '내림마': -3, '내림가': -4, '내림라': -5, '내림사': -6, '올림바': 6, '올림다': 7,
  };
  const KEY_NAME_OF = { 0: 'C', 1: 'G', 2: 'D', 3: 'A', 4: 'E', 5: 'B', 6: 'F#', 7: 'C#', '-1': 'F', '-2': 'Bb', '-3': 'Eb', '-4': 'Ab', '-5': 'Db', '-6': 'Gb', '-7': 'Cb' };
  const ACC_SYM = { '##': 2, 'x': 2, '#': 1, 'n': 0, 'b': -1, 'bb': -2 };

  function parseKey(v) {
    v = String(v).trim();
    if (/^-?\d+$/.test(v)) return Math.max(-7, Math.min(7, parseInt(v, 10)));
    const s = v.replace(/\s*(장조|major|maj|dur)$/i, '').trim();
    const k = KEY_NAMES[s.toUpperCase()] != null ? KEY_NAMES[s.toUpperCase()] : KEY_NAMES[s];
    if (k == null) throw new Error('조표를 이해할 수 없습니다: ' + v + ' (예: 2, -3, G, Bb, 라장조)');
    return k;
  }

  /**
   * 텍스트 표기법
   *   제목: ...   작곡: ...   빠르기: 90   박자: 4/4   조표: G (또는 1, -2, 내림나)
   *   [파트이름] 음자리표(높은음/낮은음/알토/테너)
   *   음표: 음이름(C~B)+임시표(#,b,##,bb,n)+옥타브 / 길이(1,2,4,8,16,32) + 점(.) + t(셋잇단) + ~(붙임줄)
   *     예) C4/4  F#5/8.  Bb3/2~  r/4  (C4 E4 G4)/2   | 는 마디선
   *   길이를 생략하면 앞 음표 길이를 그대로 씁니다. 조표에 따라 F → F# 처럼 자동 적용됩니다.
   */
  function parseText(text) {
    const score = { title: '제목 없음', composer: '', tempos: [], tracks: [] };
    let keyF = 0, time = [4, 4], bpm = 100;
    let cur = null;
    const lines = text.split(/\r?\n/);
    const errors = [];

    const tokenRe = /\(([^)]*)\)(\/[0-9]+\.*t?~?)?|[A-Ga-gRr][^\s|()]*|\|/g;

    lines.forEach((raw, ln) => {
      const line = raw.replace(/\/\/.*$/, '').trim();
      if (!line) return;
      let m;
      if ((m = line.match(/^(제목|title)\s*[:：]\s*(.*)$/i))) { score.title = m[2].trim(); return; }
      if ((m = line.match(/^(작곡|작곡가|composer)\s*[:：]\s*(.*)$/i))) { score.composer = m[2].trim(); return; }
      if ((m = line.match(/^(빠르기|템포|tempo|bpm)\s*[:：]\s*([\d.]+)/i))) { bpm = parseFloat(m[2]); return; }
      if ((m = line.match(/^(박자|time)\s*[:：]\s*(\d+)\s*\/\s*(\d+)/i))) {
        time = [parseInt(m[2], 10), parseInt(m[3], 10)];
        if (cur) cur.pendingTime = time.slice();
        return;
      }
      if ((m = line.match(/^(조표|조|key)\s*[:：]\s*(.+)$/i))) {
        try { keyF = parseKey(m[2]); if (cur) cur.pendingKey = keyF; } catch (e) { errors.push((ln + 1) + '번째 줄: ' + e.message); }
        return;
      }
      if ((m = line.match(/^\[([^\]]+)\]\s*(.*)$/))) {
        const opts = m[2].trim().toLowerCase().split(/\s+/).filter(Boolean);
        let clef = 'treble';
        let program = null;
        opts.forEach(o => {
          if (CLEF_ALIASES[o]) clef = CLEF_ALIASES[o];
          const pm = o.match(/^(악기|program)=(\d+)$/);
          if (pm) program = parseInt(pm[2], 10);
        });
        cur = {
          name: m[1].trim(), clef, program: program || 0, measures: [{ events: [], key: keyF, time: time.slice(), clef }],
          lastType: 'quarter', lastDots: 0, lastTuplet: null, pos: 0, barAcc: {}, key: keyF,
        };
        score.tracks.push(cur);
        return;
      }
      if (!cur) {
        // 파트 머리말 없이 음표가 나오면 기본 파트 생성
        cur = { name: '멜로디', clef: 'treble', program: 0, measures: [{ events: [], key: keyF, time: time.slice(), clef: 'treble' }], lastType: 'quarter', lastDots: 0, lastTuplet: null, pos: 0, barAcc: {}, key: keyF };
        score.tracks.push(cur);
      }
      const t = cur;
      let tok;
      tokenRe.lastIndex = 0;
      while ((tok = tokenRe.exec(line))) {
        const s = tok[0];
        try {
          if (s === '|') {
            const last = t.measures[t.measures.length - 1];
            if (last.events.length || t.pos > 0) {
              const nm = { events: [] };
              if (t.pendingKey != null) { nm.key = t.pendingKey; t.key = t.pendingKey; t.pendingKey = null; }
              if (t.pendingTime) { nm.time = t.pendingTime; t.pendingTime = null; }
              t.measures.push(nm);
            }
            t.pos = 0; t.barAcc = {};
            continue;
          }
          let pitchStrs, durStr;
          if (s.startsWith('(')) {
            pitchStrs = tok[1].trim().split(/\s+/).filter(Boolean);
            durStr = tok[2] || '';
          } else {
            const sl = s.indexOf('/');
            pitchStrs = [sl >= 0 ? s.slice(0, sl) : s];
            durStr = sl >= 0 ? s.slice(sl) : '';
          }
          let tie = false;
          if (durStr.endsWith('~')) { tie = true; durStr = durStr.slice(0, -1); }
          pitchStrs = pitchStrs.map(p => { if (p.endsWith('~')) { tie = true; return p.slice(0, -1); } return p; });
          let type = t.lastType, dots = t.lastDots, tuplet = t.lastTuplet;
          if (durStr) {
            const dm = durStr.match(/^\/(\d+)(\.*)(t?)$/);
            if (!dm || !NUM_TYPE[dm[1]]) throw new Error('길이 표기를 이해할 수 없습니다: ' + s);
            type = NUM_TYPE[dm[1]]; dots = dm[2].length; tuplet = dm[3] ? { actual: 3, normal: 2 } : null;
            t.lastType = type; t.lastDots = dots; t.lastTuplet = tuplet;
          }
          const dur = typedDur(type, dots, tuplet);
          const isRest = /^[rR]$/.test(pitchStrs[0]);
          const pitches = [];
          if (!isRest) {
            pitchStrs.forEach(ps => {
              const pm = ps.match(/^([A-Ga-g])(##|bb|#|b|x|n)?(-?\d)$/);
              if (!pm) throw new Error('음 이름을 이해할 수 없습니다: ' + ps + ' (예: C4, F#5, Bb3)');
              const step = pm[1].toUpperCase();
              const octave = parseInt(pm[3], 10);
              const dkey = step + octave;
              let alter;
              if (pm[2] != null) { alter = ACC_SYM[pm[2]]; t.barAcc[dkey] = alter; }
              else if (t.barAcc[dkey] != null) alter = t.barAcc[dkey];
              else alter = keyAlters(t.key)[step];
              pitches.push({ step, alter, octave, tieStart: tie, tieStop: false });
            });
          }
          const m2 = t.measures[t.measures.length - 1];
          // 이전 음이 붙임줄 시작이면 같은 음높이에 tieStop 표시
          const prev = t.prevEv;
          if (prev && !prev.rest) {
            pitches.forEach(p => {
              if (prev.pitches.some(pp => pp.tieStart && midiOf(pp) === midiOf(p))) p.tieStop = true;
            });
          }
          const ev = { rest: isRest, pitches, type, dots, tuplet, off: t.pos, dur };
          m2.events.push(ev);
          t.prevEv = ev;
          t.pos += dur;
        } catch (e) {
          errors.push((ln + 1) + '번째 줄: ' + e.message);
        }
      }
    });

    score.tracks.forEach(t => {
      const last = t.measures[t.measures.length - 1];
      if (t.measures.length > 1 && !last.events.length) t.measures.pop();
      ['lastType', 'lastDots', 'lastTuplet', 'pos', 'barAcc', 'key', 'prevEv', 'pendingKey', 'pendingTime'].forEach(k => delete t[k]);
    });
    if (!score.tracks.length) errors.push('입력된 파트가 없습니다. [파트이름] 줄 다음에 음표를 적어 주세요.');
    score.tempos = [{ q: 0, bpm }];
    finalize(score);
    return { score, errors };
  }

  /** 각 음표에 표시해야 할 임시표 계산 (조표 + 마디 안 임시표 추적) */
  function makeAccTracker(fifths) {
    let ka = keyAlters(fifths);
    let bar = {};
    return {
      setKey(f) { ka = keyAlters(f); bar = {}; },
      newBar() { bar = {}; },
      /** 표시할 임시표(null = 표시 안 함, 0 = 제자리표) */
      mark(p) {
        const k = p.step + p.octave;
        const eff = bar[k] != null ? bar[k] : ka[p.step];
        const a = p.alter || 0;
        if (a === eff) return null;
        bar[k] = a;
        return a;
      },
    };
  }

  function scoreToText(score) {
    const lines = [];
    lines.push('제목: ' + score.title);
    if (score.composer) lines.push('작곡: ' + score.composer);
    lines.push('빠르기: ' + Math.round(score.tempos[0].bpm));
    const t0 = score.tracks[0];
    const time0 = (t0 && t0.measures[0].time) || [4, 4];
    const key0 = (t0 && t0.measures[0].key) || 0;
    lines.push('박자: ' + time0[0] + '/' + time0[1]);
    lines.push('조표: ' + (KEY_NAME_OF[key0] || key0));
    const CLEF_WORD = { treble: '높은음', bass: '낮은음', alto: '알토', tenor: '테너C', treble8vb: '테너' };
    const ACC_TXT = { 2: '##', 1: '#', 0: 'n', '-1': 'b', '-2': 'bb' };
    score.tracks.forEach(t => {
      lines.push('');
      lines.push('[' + t.name.replace(/[\[\]]/g, '') + '] ' + (CLEF_WORD[t.clef] || '높은음'));
      const acc = makeAccTracker(key0);
      let lastDur = null;
      let row = [];
      t.measures.forEach((m, mi) => {
        if (m.key != null && mi > 0) { lines.push(row.join(' ')); row = []; lines.push('조표: ' + (KEY_NAME_OF[m.key] || m.key)); }
        if (m.key != null) acc.setKey(m.key);
        if (m.time && mi > 0) { lines.push(row.join(' ')); row = []; lines.push('박자: ' + m.time[0] + '/' + m.time[1]); }
        acc.newBar();
        const seq = measureSequence(score, t, mi);
        const toks = [];
        seq.forEach(e => {
          const dStr = '/' + TYPE_NUM[e.type] + '.'.repeat(e.dots || 0) + (e.tuplet && e.tuplet.actual === 3 ? 't' : '');
          const ds = dStr === lastDur ? '' : dStr;
          lastDur = dStr;
          if (e.rest) { toks.push('r' + ds); return; }
          const ps = e.pitches.map(p => {
            const a = acc.mark(p);
            return p.step + (a == null ? '' : ACC_TXT[a]) + p.octave;
          });
          const tie = e.pitches.some(p => p.tieStart) ? '~' : '';
          toks.push(ps.length > 1 ? '(' + ps.join(' ') + ')' + (ds || '') + tie : ps[0] + ds + tie);
        });
        row.push(toks.join(' '));
        row.push('|');
        if ((mi + 1) % 4 === 0) { lines.push(row.join(' ')); row = []; }
      });
      if (row.length) lines.push(row.join(' '));
    });
    return lines.join('\n').replace(/\n{3,}/g, '\n\n') + '\n';
  }

  /* ---------------- 내부 모델 → MusicXML ---------------- */
  function esc(s) {
    return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }
  const CLEF_XML = {
    treble: '<clef><sign>G</sign><line>2</line></clef>',
    treble8vb: '<clef><sign>G</sign><line>2</line><clef-octave-change>-1</clef-octave-change></clef>',
    bass: '<clef><sign>F</sign><line>4</line></clef>',
    alto: '<clef><sign>C</sign><line>3</line></clef>',
    tenor: '<clef><sign>C</sign><line>4</line></clef>',
  };
  const ACC_XML = { 2: 'double-sharp', 1: 'sharp', 0: 'natural', '-1': 'flat', '-2': 'flat-flat' };

  function scoreToMusicXML(score) {
    const DIV = 48;
    const out = [];
    out.push('<?xml version="1.0" encoding="UTF-8" standalone="no"?>');
    out.push('<!DOCTYPE score-partwise PUBLIC "-//Recordare//DTD MusicXML 3.1 Partwise//EN" "http://www.musicxml.org/dtds/partwise.dtd">');
    out.push('<score-partwise version="3.1">');
    out.push('<work><work-title>' + esc(score.title) + '</work-title></work>');
    out.push('<identification>' + (score.composer ? '<creator type="composer">' + esc(score.composer) + '</creator>' : '') + '<encoding><software>악보 리더기</software></encoding></identification>');
    out.push('<part-list>');
    score.tracks.forEach((t, i) => {
      out.push('<score-part id="P' + (i + 1) + '"><part-name>' + esc(t.name) + '</part-name>' +
        '<score-instrument id="P' + (i + 1) + '-I1"><instrument-name>' + esc(t.name) + '</instrument-name></score-instrument>' +
        '<midi-instrument id="P' + (i + 1) + '-I1"><midi-channel>' + ((i % 15) + 1 + (i % 15 >= 9 ? 1 : 0)) + '</midi-channel><midi-program>' + ((t.program || 0) + 1) + '</midi-program></midi-instrument>' +
        '</score-part>');
    });
    out.push('</part-list>');
    score.tracks.forEach((t, ti) => {
      out.push('<part id="P' + (ti + 1) + '">');
      const acc = makeAccTracker(0);
      let tupletOpen = null;
      t.measures.forEach((m, mi) => {
        out.push('<measure number="' + (mi + 1) + '"' + (mi === 0 && score.measureLens[0] < ((m.time || [4, 4])[0] * 4 / (m.time || [4, 4])[1]) - EPS ? ' implicit="yes"' : '') + '>');
        if (m.key != null) acc.setKey(m.key);
        acc.newBar();
        if (mi === 0 || m.key != null || m.time || m.clef) {
          let a = '<attributes>';
          if (mi === 0) a += '<divisions>' + DIV + '</divisions>';
          if (m.key != null) a += '<key><fifths>' + m.key + '</fifths></key>';
          if (m.time) a += '<time><beats>' + m.time[0] + '</beats><beat-type>' + m.time[1] + '</beat-type></time>';
          if (m.clef) a += CLEF_XML[m.clef] || CLEF_XML.treble;
          a += '</attributes>';
          out.push(a);
        }
        if (mi === 0 && ti === 0) {
          out.push('<direction placement="above"><direction-type><metronome><beat-unit>quarter</beat-unit><per-minute>' + Math.round(score.tempos[0].bpm) + '</per-minute></metronome></direction-type><sound tempo="' + score.tempos[0].bpm + '"/></direction>');
        }
        const seq = measureSequence(score, t, mi);
        seq.forEach(e => {
          const d = Math.max(1, Math.round(e.dur * DIV));
          const pitches = e.rest ? [null] : e.pitches;
          // 셋잇단 묶음 표시
          let tupStart = false, tupStop = false;
          if (e.tuplet) {
            if (!tupletOpen) { tupletOpen = { acc: 0, total: e.tuplet.normal * TYPE_Q[e.type] }; tupStart = true; }
            tupletOpen.acc += e.dur * e.tuplet.actual / e.tuplet.normal;
            if (tupletOpen.acc >= tupletOpen.total * e.tuplet.actual / e.tuplet.normal - EPS) { tupStop = true; tupletOpen = null; }
          } else tupletOpen = null;
          pitches.forEach((p, pi) => {
            let n = '<note>';
            if (pi > 0) n += '<chord/>';
            if (!p) n += e.wholeMeasure ? '<rest measure="yes"/>' : '<rest/>';
            else n += '<pitch><step>' + p.step + '</step>' + (p.alter ? '<alter>' + p.alter + '</alter>' : '') + '<octave>' + p.octave + '</octave></pitch>';
            n += '<duration>' + d + '</duration>';
            if (p && p.tieStop) n += '<tie type="stop"/>';
            if (p && p.tieStart) n += '<tie type="start"/>';
            if (!e.wholeMeasure) n += '<type>' + (e.type === 'breve' ? 'whole' : e.type) + '</type>';
            for (let i = 0; i < (e.dots || 0); i++) n += '<dot/>';
            if (p) { const a = acc.mark(p); if (a != null) n += '<accidental>' + ACC_XML[a] + '</accidental>'; }
            if (e.tuplet) n += '<time-modification><actual-notes>' + e.tuplet.actual + '</actual-notes><normal-notes>' + e.tuplet.normal + '</normal-notes></time-modification>';
            let nt = '';
            if (p && p.tieStop) nt += '<tied type="stop"/>';
            if (p && p.tieStart) nt += '<tied type="start"/>';
            if (pi === 0 && tupStart) nt += '<tuplet type="start" bracket="yes"/>';
            if (pi === 0 && tupStop) nt += '<tuplet type="stop"/>';
            if (nt) n += '<notations>' + nt + '</notations>';
            n += '</note>';
            out.push(n);
          });
        });
        if (mi === t.measures.length - 1) out.push('<barline location="right"><bar-style>light-heavy</bar-style></barline>');
        out.push('</measure>');
      });
      out.push('</part>');
    });
    out.push('</score-partwise>');
    return out.join('\n');
  }

  /** 트랙 전체를 n 옥타브 옮김. 한 옥타브 낮추면 높은음자리표를 테너용(밑에 8)으로 바꿈 */
  function shiftTrackOctave(track, n) {
    if (!n) return;
    track.measures.forEach(m => {
      m.events.forEach(e => e.pitches.forEach(p => { p.octave += n; }));
      if (n === -1 && m.clef === 'treble') m.clef = 'treble8vb';
      else if (n === 1 && m.clef === 'treble8vb') m.clef = 'treble';
    });
    if (n === -1 && track.clef === 'treble') track.clef = 'treble8vb';
    else if (n === 1 && track.clef === 'treble8vb') track.clef = 'treble';
  }

  /** 음역(가장 낮은/높은 음) */
  function trackRange(track) {
    let lo = Infinity, hi = -Infinity, n = 0;
    track.measures.forEach(m => m.events.forEach(e => e.pitches.forEach(p => {
      const v = midiOf(p); lo = Math.min(lo, v); hi = Math.max(hi, v); n++;
    })));
    return n ? { lo, hi, n } : null;
  }
  function midiName(v) {
    const names = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
    return names[v % 12] + (Math.floor(v / 12) - 1);
  }

  /**
   * 인식된 악보의 파트 이름/옥타브 추천
   *  - 4개 보표(높은음 3 + 낮은음 1) → 소프라노/알토/테너/베이스, 테너는 한 옥타브 낮게
   *  - 2개 보표 × 2성부 → 소프라노/알토/테너/베이스
   *  - 이름에 Tenor/테너가 있고 높은음자리표 → 한 옥타브 낮게
   */
  function suggestParts(score) {
    const tr = score.tracks;
    const generic = (name) => !name || /^(voice|part|staff|p\d+|instrument|music|piano|피아노|악기)\b/i.test(name) || !/[A-Za-z가-힣]{2,}/.test(name) || /[|0-9]/.test(name.replace(/\s*\(성부 \d+\)$/, '').replace(/ (오른손\/위|왼손\/아래|보표\d+)$/, ''));
    const out = tr.map(t => ({ name: t.name, octave: 0 }));
    const clefs = tr.map(t => t.clef);
    const staffKey = tr.map(t => (t.partIndex || 0) + '/' + (t.staff || 1));
    const groups = [...new Set(staffKey)];
    if (tr.length === 4 && groups.length === 4 && clefs[0] === 'treble' && clefs[1] === 'treble' && clefs[2] === 'treble' && clefs[3] === 'bass') {
      ['소프라노', '알토', '테너', '베이스'].forEach((n, i) => { if (generic(tr[i].name)) out[i].name = n; });
      // 테너 음역이 높게 나오면(높은음자리표의 작은 8을 놓친 경우) 한 옥타브 낮춤
      // 보통 테너는 베이스보다 5~9반음 위. 한 옥타브 넘게 떨어져 있으면 작은 8을 놓친 것으로 봄
      const avg = (t) => { let s = 0, n = 0; t.measures.forEach(m => m.events.forEach(e => e.pitches.forEach(p => { s += midiOf(p); n++; }))); return n ? s / n : null; };
      const at = avg(tr[2]), ab = avg(tr[3]);
      if (at != null && ab != null && at - ab > 13) out[2].octave = -1;
      if (/테너|tenor|ten\./i.test(tr[2].name)) out[2].octave = -1;
    } else if (tr.length === 4 && groups.length === 2 && staffKey[0] === staffKey[1] && staffKey[2] === staffKey[3] && clefs[0] !== 'bass' && clefs[2] === 'bass') {
      ['소프라노', '알토', '테너', '베이스'].forEach((n, i) => { if (generic(tr[i].name)) out[i].name = n; });
    } else {
      // 피아노(보표 2개짜리 파트)와 성부를 구분해서 이름 붙이기
      const pianoParts = new Set(tr.filter(t => (t.staff || 1) > 1 || /piano|피아노|keyboard|organ|오르간|반주/i.test(t.name)).map(t => t.partIndex || 0));
      const voiceNo = {};
      let nv = 0;
      tr.forEach(t => { const pi = t.partIndex || 0; if (!pianoParts.has(pi) && voiceNo[pi] == null) voiceNo[pi] = ++nv; });
      const divisi = (t) => { const same = tr.filter(x => (x.partIndex || 0) === (t.partIndex || 0) && (x.staff || 1) === (t.staff || 1)); return same.length > 1 ? same.indexOf(t) + 1 : 0; };
      tr.forEach((t, i) => {
        const pi = t.partIndex || 0;
        const isPiano = pianoParts.has(pi);
        out[i].vocal = !isPiano;
        if (generic(t.name)) {
          const d = divisi(t);
          if (isPiano) out[i].name = '피아노 ' + ((t.staff || 1) === 1 ? '오른손' : '왼손') + (d ? ' (성부 ' + d + ')' : '');
          else out[i].name = (tr.length === 1 ? '멜로디' : voiceNo[pi] + '성부') + (d ? ' (나뉨 ' + d + ')' : '');
        }
        if (/테너|tenor/i.test(t.name) && t.clef === 'treble') out[i].octave = -1;
      });
      return out;
    }
    out.forEach(o => { o.vocal = true; });
    return out;
  }

  /* ---------------- 조옮김 ---------------- */
  // 장조 으뜸음: 조표(fifths) → 음이름 순번(C=0..B=6)
  const TONIC_STEP = { '-7': 0, '-6': 4, '-5': 1, '-4': 5, '-3': 2, '-2': 6, '-1': 3, 0: 0, 1: 4, 2: 1, 3: 5, 4: 2, 5: 6, 6: 3, 7: 0 };
  /** 반음 s만큼 옮긴 조표: 임시표가 가장 적은 쪽 (F#/Gb는 Gb 우선 아님 → 같으면 샵) */
  function transposeKey(f, s) {
    let best = null;
    for (let k = -12; k <= 12; k++) {
      const c = f + 7 * s + 12 * k;
      if (c < -7 || c > 7) continue;
      if (best == null || Math.abs(c) < Math.abs(best) || (Math.abs(c) === Math.abs(best) && c > best)) best = c;
    }
    return best == null ? 0 : best;
  }
  function keyName(f) {
    return KEY_NAME_OF[f] || 'C';
  }
  /** 악보 전체를 반음 semis 만큼 조옮김한 사본 */
  function transposeScore(score, semis) {
    const out = JSON.parse(JSON.stringify(score));
    if (!semis) return out;
    out.tracks.forEach(t => {
      let f = 0;
      let d = 0; // 음이름 이동 칸수
      t.measures.forEach(m => {
        if (m.key != null) {
          const nf = transposeKey(m.key, semis);
          d = (TONIC_STEP[nf] - TONIC_STEP[m.key] + 14) % 7;
          // 반음 방향과 맞추기 (예: +2반음 → 2칸 위, -2반음 → 2칸 아래)
          const cand = [d - 14, d - 7, d, d + 7, d + 14];
          d = cand.reduce((a, b) => (Math.abs(b * 12 / 7 - semis) < Math.abs(a * 12 / 7 - semis) ? b : a));
          f = m.key;
          m.key = nf;
        }
        m.events.forEach(e => e.pitches.forEach(p => {
          const target = midiOf(p) + semis;
          let dia = diatonic(p) + d;
          let step = STEPS[((dia % 7) + 7) % 7], octave = Math.floor(dia / 7);
          let alter = target - midiOf({ step, alter: 0, octave });
          if (Math.abs(alter) > 2) { // 드문 경우: 가장 가까운 음이름으로
            const pc = ((target % 12) + 12) % 12;
            const nat = STEPS.find(st => STEP_SEMI[st] === pc);
            step = nat || STEPS.find(st => STEP_SEMI[st] === pc - 1);
            alter = nat ? 0 : 1;
            octave = Math.floor((target - alter - STEP_SEMI[step]) / 12) - 1;
          }
          p.step = step; p.octave = octave; p.alter = alter;
        }));
      });
      void f;
    });
    return out;
  }

  global.ScoreModel = {
    transposeScore, transposeKey, keyName,
    shiftTrackOctave, trackRange, midiName, suggestParts,
    EPS, STEPS, TYPE_Q, TYPE_NUM, midiOf, diatonic, keyAlters, typedDur, splitDur,
    measureSequence, makeAccTracker, parseMusicXML, readMXL, parseText, scoreToText, scoreToMusicXML, parseKey,
  };
})(typeof window !== 'undefined' ? window : globalThis);
