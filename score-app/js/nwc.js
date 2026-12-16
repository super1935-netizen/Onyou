/*
 * 내부 모델 → NoteWorthy Composer 텍스트 형식(.nwctxt)
 * NoteWorthy Composer 2.x 에서 [파일 → 열기] 로 바로 열 수 있고,
 * 열어서 [다른 이름으로 저장]하면 .nwc 파일이 됩니다.
 */
(function (global) {
  'use strict';
  const M = global.ScoreModel;
  const EPS = M.EPS;

  const DUR_NWC = { breve: 'Whole', whole: 'Whole', half: 'Half', quarter: '4th', eighth: '8th', '16th': '16th', '32nd': '32nd', '64th': '64th' };
  // 각 음자리표에서 가운데 줄(Pos 0)에 해당하는 음의 diatonic 번호 (octave*7 + 음이름 순번)
  const CLEF_MID = { treble: 4 * 7 + 6, bass: 3 * 7 + 1, alto: 4 * 7 + 0, tenor: 3 * 7 + 5, treble8vb: 3 * 7 + 6 };
  const CLEF_NWC = { treble: 'Treble', bass: 'Bass', alto: 'Alto', tenor: 'Tenor', treble8vb: 'Treble|OctaveShift:Octave Down' };
  const ACC_NWC = { 2: 'x', 1: '#', 0: 'n', '-1': 'b', '-2': 'v' };
  const SHARPS = ['F', 'C', 'G', 'D', 'A', 'E', 'B'];
  const FLATS = ['B', 'E', 'A', 'D', 'G', 'C', 'F'];
  const TONIC = { 0: 'C', 1: 'G', 2: 'D', 3: 'A', 4: 'E', 5: 'B', 6: 'F', 7: 'C', '-1': 'F', '-2': 'B', '-3': 'E', '-4': 'A', '-5': 'D', '-6': 'G', '-7': 'C' };

  function q(s) { return '"' + String(s).replace(/\\/g, '\\\\').replace(/"/g, "\\'").replace(/\|/g, '\\]') + '"'; }

  function keySig(f) {
    if (!f) return 'C';
    if (f > 0) return SHARPS.slice(0, f).map(s => s + '#').join(',');
    return FLATS.slice(0, -f).map(s => s + 'b').join(',');
  }

  function durStr(e, tupletMark) {
    let s = DUR_NWC[e.type] || '4th';
    if (e.dots === 1) s += ',Dotted';
    else if (e.dots >= 2) s += ',DblDotted';
    if (tupletMark) s += ',' + tupletMark;
    return s;
  }

  function scoreToNwctxt(score) {
    const L = [];
    L.push('!NoteWorthyComposer(2.75)');
    L.push('|Editor|ActiveStaff:1|CaretIndex:1|CaretPos:0');
    L.push('|SongInfo|Title:' + q(score.title || '') + '|Author:' + q(score.composer || '') + '|Lyricist:""|Copyright1:""|Copyright2:""|Comments:' + q('Onyou 악보 앱에서 변환'));
    L.push('|PgSetup|StaffSize:16|Zoom:4|TitlePage:Y|JustifyVertically:Y|PrintSystemSepMark:N|ExtendLastSystem:N|DurationPadding:Y|PageNumbers:0|StaffLabels:None|BarNumbers:None|StartingBar:1');
    [
      ['StaffItalic', 10, 'Y', 'Y'], ['StaffBold', 8, 'Y', 'N'], ['StaffLyric', 7.2, 'N', 'N'],
      ['PageTitleText', 24, 'Y', 'N'], ['PageText', 12, 'N', 'N'], ['PageSmallText', 8, 'N', 'N'],
      ['User1', 8, 'N', 'N'], ['User2', 8, 'N', 'N'], ['User3', 8, 'N', 'N'], ['User4', 8, 'N', 'N'], ['User5', 8, 'N', 'N'], ['User6', 8, 'N', 'N'],
    ].forEach(([st, sz, b, i]) => L.push('|Font|Style:' + st + '|Typeface:"Times New Roman"|Size:' + sz + '|Bold:' + b + '|Italic:' + i + '|CharSet:0'));
    L.push('|PgMargins|Left:1.27|Top:1.27|Right:1.27|Bottom:1.27|Mirror:N');

    const warnings = [];
    score.tracks.forEach((t, ti) => {
      let ch = (ti % 15) + 1;
      if (ch >= 10) ch += 1; // 10번 채널(타악기) 건너뛰기
      L.push('|AddStaff|Name:' + q(t.name) + '|Group:"Standard"');
      L.push('|StaffProperties|EndingBar:Section Close|Visible:Y|BoundaryTop:12|BoundaryBottom:12|Lines:5|Color:Default');
      L.push('|StaffProperties|Muted:N|Volume:127|StereoPan:64|Device:0|Channel:' + ch);
      L.push('|StaffInstrument|Trans:0|Patch:' + (t.program || 0) + '|DynVel:10,30,45,60,75,92,108,127');

      let clef = t.clef || 'treble';
      let key = 0;
      const acc = M.makeAccTracker(0);
      let tup = null; // 진행 중인 셋잇단 묶음

      t.measures.forEach((m, mi) => {
        if (m.clef && (mi === 0 || m.clef !== clef)) { clef = m.clef; L.push('|Clef|Type:' + CLEF_NWC[clef]); }
        else if (mi === 0) L.push('|Clef|Type:' + CLEF_NWC[clef]);
        if (m.key != null && (mi === 0 || m.key !== key)) { key = m.key; L.push('|Key|Signature:' + keySig(key) + '|Tonic:' + TONIC[key]); }
        else if (mi === 0) L.push('|Key|Signature:C|Tonic:C');
        acc.setKey(key);
        if (m.time) L.push('|TimeSig|Signature:' + m.time[0] + '/' + m.time[1]);
        if (mi === 0 && ti === 0) L.push('|Tempo|Tempo:' + Math.round(score.tempos[0].bpm) + '|Pos:12');
        if (ti === 0) {
          score.tempos.forEach(tp => {
            if (tp.q > EPS && tp.q >= score.measureStarts[mi] - EPS && tp.q < score.measureStarts[mi] + score.measureLens[mi] - EPS && Math.abs(tp.q - score.measureStarts[mi]) < EPS) {
              L.push('|Tempo|Tempo:' + Math.round(tp.bpm) + '|Pos:12');
            }
          });
        }
        acc.newBar();
        const mid = CLEF_MID[clef];
        const seq = M.measureSequence(score, t, mi);
        seq.forEach(e => {
          let tm = null;
          if (e.tuplet && e.tuplet.actual === 3 && e.tuplet.normal === 2) {
            if (!tup) { tup = { acc: 0, total: 3 * M.TYPE_Q[e.type] }; tm = 'Triplet=First'; }
            else tm = 'Triplet';
            tup.acc += M.typedDur(e.type, e.dots, null);
            if (tup.acc >= tup.total - EPS) { tm = 'Triplet=End'; tup = null; }
          } else {
            if (e.tuplet && !warnings.includes('tuplet')) warnings.push('tuplet');
            tup = null;
          }
          if (e.rest) {
            if (e.wholeMeasure) L.push('|Rest|Dur:Whole');
            else L.push('|Rest|Dur:' + durStr(e, tm));
            return;
          }
          const ps = e.pitches.slice().sort((a, b) => M.diatonic(a) - M.diatonic(b) || (a.alter || 0) - (b.alter || 0)).map(p => {
            const a = acc.mark(p);
            return (a == null ? '' : ACC_NWC[a]) + (M.diatonic(p) - mid) + (p.tieStart ? '^' : '');
          });
          if (ps.length === 1) L.push('|Note|Dur:' + durStr(e, tm) + '|Pos:' + ps[0]);
          else L.push('|Chord|Dur:' + durStr(e, tm) + '|Pos:' + ps.join(','));
        });
        if (mi < t.measures.length - 1) L.push('|Bar');
      });
    });
    L.push('!NoteWorthyComposer-End');
    return { text: L.join('\r\n') + '\r\n', warnings };
  }

  global.NwcExport = { scoreToNwctxt };
})(typeof window !== 'undefined' ? window : globalThis);
