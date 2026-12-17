/*
 * 파트별 연주기 (Web Audio)
 *  - 파트별 음소거/솔로/음량/음색
 *  - 파트 연습 모드: 선택한 파트만 크게, 나머지는 작게
 *  - 빠르기 조절, 구간 반복, 메트로놈, 예비박
 */
(function (global) {
  'use strict';
  const M = global.ScoreModel;
  const EPS = 1e-6;

  const SOUNDS = {
    piano: '피아노',
    organ: '오르간',
    strings: '현악',
    voice: '사람 목소리(아)',
    flute: '플루트',
  };

  class Player {
    constructor() {
      this.ctx = null;
      this.score = null;
      this.notes = [];
      this.tracks = []; // {gain, pan, volume, mute, solo, sound}
      this.playing = false;
      this.speed = 1;
      this.focus = -1; // 파트 연습 모드: 강조할 트랙
      this.othersLevel = 0.25;
      this.transpose = 0; // 조옮김(반음)
      this.metronome = false;
      this.countIn = false;
      this.loop = null; // {fromQ, toQ}
      this.posQ = 0;
      this.onTick = null;
      this.onEnd = null;
      this._timer = null;
      this._active = new Set();
    }

    _ensureCtx() {
      if (!this.ctx) {
        const AC = global.AudioContext || global.webkitAudioContext;
        this.ctx = new AC();
        this.master = this.ctx.createGain();
        this.master.gain.value = 0.8;
        const comp = this.ctx.createDynamicsCompressor();
        this.master.connect(comp);
        comp.connect(this.ctx.destination);
        this.tracks.forEach(t => this._wireTrack(t));
      }
      if (this.ctx.state === 'suspended') this.ctx.resume();
    }

    _wireTrack(t) {
      if (!this.ctx || t.gain) return;
      t.gain = this.ctx.createGain();
      t.pan = this.ctx.createStereoPanner ? this.ctx.createStereoPanner() : null;
      if (t.pan) { t.pan.pan.value = t.panValue; t.gain.connect(t.pan); t.pan.connect(this.master); }
      else t.gain.connect(this.master);
      this._applyGain(t);
    }

    load(score) {
      this.stop();
      this.score = score;
      const n = score.tracks.length;
      const defaultSound = (tr) => {
        const nm = (tr.name || '').toLowerCase();
        if (/소프|알토|테너|베이스|sop|alto|ten|bass|bar|voice|choir|합창|성가/.test(nm)) return 'voice';
        if (/organ|오르간/.test(nm)) return 'organ';
        if (/violin|viola|cello|string|바이올린|첼로|현/.test(nm)) return 'strings';
        if (/flute|플룻|플루트/.test(nm)) return 'flute';
        return 'piano';
      };
      this.tracks.forEach(t => { try { t.gain && t.gain.disconnect(); t.pan && t.pan.disconnect(); } catch (e) { /* noop */ } });
      this.tracks = score.tracks.map((tr, i) => ({
        name: tr.name, volume: 0.8, mute: false, solo: false, sound: defaultSound(tr),
        panValue: n > 1 ? -0.5 + i / (n - 1) : 0, gain: null, pan: null,
      }));
      if (this.ctx) this.tracks.forEach(t => this._wireTrack(t));
      this.focus = -1;
      this.loop = null;
      this.posQ = 0;

      // 음 목록 만들기 (붙임줄은 하나로 합침)
      const notes = [];
      score.tracks.forEach((tr, ti) => {
        const open = new Map(); // midi → note
        const evs = [];
        tr.measures.forEach(m => m.events.forEach(e => evs.push(e)));
        evs.sort((a, b) => a.start - b.start);
        evs.forEach(e => {
          if (e.rest) return;
          e.pitches.forEach(p => {
            const midi = M.midiOf(p);
            const o = open.get(midi);
            if (p.tieStop && o && Math.abs(o.t + o.d - e.start) < 0.01) {
              o.d = e.start + e.dur - o.t;
              if (!p.tieStart) open.delete(midi);
              return;
            }
            const nt = { t: e.start, d: e.dur, midi, track: ti };
            notes.push(nt);
            if (p.tieStart) open.set(midi, nt); else open.delete(midi);
          });
        });
      });
      notes.sort((a, b) => a.t - b.t || a.track - b.track);
      this.notes = notes;
      this._buildTempo();
    }

    _buildTempo() {
      const tempos = this.score.tempos;
      this._tseg = [];
      let sec = 0;
      for (let i = 0; i < tempos.length; i++) {
        const t = tempos[i];
        this._tseg.push({ q: t.q, sec, bpm: t.bpm });
        const nq = i + 1 < tempos.length ? tempos[i + 1].q : Infinity;
        if (nq !== Infinity) sec += (nq - t.q) * 60 / t.bpm;
      }
    }
    secOf(q) { // 원래 빠르기 기준 초
      let s = this._tseg[0];
      for (const x of this._tseg) if (x.q <= q + EPS) s = x;
      return s.sec + (q - s.q) * 60 / s.bpm;
    }
    qOf(sec) {
      let s = this._tseg[0];
      for (const x of this._tseg) if (x.sec <= sec + EPS) s = x;
      return s.q + (sec - s.sec) * s.bpm / 60;
    }
    bpmAt(q) {
      let s = this._tseg[0];
      for (const x of this._tseg) if (x.q <= q + EPS) s = x;
      return s.bpm;
    }

    _effectiveLevel(i) {
      const t = this.tracks[i];
      const anySolo = this.tracks.some(x => x.solo);
      if (t.mute) return 0;
      if (anySolo && !t.solo) return 0;
      let v = t.volume;
      if (this.focus >= 0 && this.focus !== i) v *= this.othersLevel;
      return v;
    }
    _applyGain(t) {
      if (!t.gain || !this.ctx) return;
      const i = this.tracks.indexOf(t);
      t.gain.gain.setTargetAtTime(this._effectiveLevel(i), this.ctx.currentTime, 0.02);
    }
    refreshMix() { this.tracks.forEach(t => this._applyGain(t)); }

    setTrack(i, props) { Object.assign(this.tracks[i], props); this.refreshMix(); }
    setFocus(i) { this.focus = i; this.refreshMix(); }
    setOthersLevel(v) { this.othersLevel = v; this.refreshMix(); }

    setTranspose(semis) {
      this.transpose = semis;
      // 이미 예약된 음은 원래 높이이므로, 연주 중이면 현재 위치에서 다시 시작
      if (this.playing) this.seek(this.currentQ());
    }

    setSpeed(s) {
      const was = this.playing;
      const q = this.currentQ();
      if (was) this._halt();
      this.speed = s;
      if (was) this.play(q, true);
    }

    currentQ() {
      if (!this.playing) return this.posQ;
      const el = (this.ctx.currentTime - this._startTime) * this.speed;
      if (el < 0) return this._startQ;
      return this.qOf(this._startSec + el);
    }

    measureAt(q) {
      const st = this.score.measureStarts;
      let i = 0;
      for (let k = 0; k < st.length; k++) if (st[k] <= q + EPS) i = k;
      return i;
    }

    play(fromQ, skipCountIn) {
      if (!this.score) return;
      this._ensureCtx();
      if (this.playing) this._halt();
      let q = fromQ != null ? fromQ : this.posQ;
      if (this.loop && (q < this.loop.fromQ - EPS || q >= this.loop.toQ - EPS)) q = this.loop.fromQ;
      if (q >= this.score.totalQ - EPS) q = 0;
      this.playing = true;
      let lead = 0.08;
      if (this.countIn && !skipCountIn) {
        // 한 마디 예비박
        const mi = this.measureAt(q);
        const time = this._timeAt(mi);
        const beatQ = 4 / time[1];
        const beatSec = beatQ * 60 / this.bpmAt(q) / this.speed;
        for (let b = 0; b < time[0]; b++) this._click(this.ctx.currentTime + lead + b * beatSec, b === 0);
        lead += time[0] * beatSec;
      }
      this._startTime = this.ctx.currentTime + lead;
      this._startQ = q;
      this._startSec = this.secOf(q);
      this._idx = this.notes.findIndex(n => n.t >= q - EPS);
      if (this._idx < 0) this._idx = this.notes.length;
      // 시작 위치에 걸쳐 있는 음도 남은 길이만큼 연주
      this.notes.forEach(n => {
        if (n.t < q - EPS && n.t + n.d > q + 0.05) this._scheduleNote(n, q, n.t + n.d);
      });
      this._nextBeat = this._firstBeatAfter(q);
      this._timer = setInterval(() => this._pump(), 25);
      this._pump();
      this._raf();
    }

    _timeAt(mi) {
      let time = [4, 4];
      const t0 = this.score.tracks[0];
      if (!t0) return time;
      for (let i = 0; i <= mi && i < t0.measures.length; i++) {
        this.score.tracks.forEach(tr => { if (tr.measures[i] && tr.measures[i].time) time = tr.measures[i].time; });
      }
      return time;
    }
    _firstBeatAfter(q) {
      const mi = this.measureAt(q);
      const time = this._timeAt(mi);
      const beatQ = 4 / time[1];
      const ms = this.score.measureStarts[mi];
      const k = Math.ceil((q - ms) / beatQ - EPS);
      return { q: ms + k * beatQ, mi };
    }

    _audioTimeOfQ(q) {
      return this._startTime + (this.secOf(q) - this._startSec) / this.speed;
    }

    _pump() {
      if (!this.playing) return;
      const ahead = this.ctx.currentTime + 0.25;
      const endQ = this.loop ? this.loop.toQ : this.score.totalQ;
      while (this._idx < this.notes.length) {
        const n = this.notes[this._idx];
        if (n.t >= endQ - EPS) break;
        const at = this._audioTimeOfQ(n.t);
        if (at > ahead) break;
        this._scheduleNote(n, n.t, Math.min(n.t + n.d, endQ));
        this._idx++;
      }
      if (this.metronome) {
        while (this._nextBeat.q < endQ - EPS) {
          const at = this._audioTimeOfQ(this._nextBeat.q);
          if (at > ahead) break;
          const mi = this.measureAt(this._nextBeat.q);
          const isDown = Math.abs(this.score.measureStarts[mi] - this._nextBeat.q) < EPS;
          this._click(at, isDown);
          const time = this._timeAt(mi);
          let nq = this._nextBeat.q + 4 / time[1];
          const nextMs = this.score.measureStarts[mi + 1];
          if (nextMs != null && nq > nextMs - EPS) nq = nextMs;
          this._nextBeat = { q: nq, mi };
        }
      }
      const endAt = this._audioTimeOfQ(endQ);
      if (this.ctx.currentTime >= endAt) {
        if (this.loop) {
          this._halt(true);
          this.play(this.loop.fromQ, true);
        } else {
          this.stop();
          this.posQ = 0;
          if (this.onEnd) this.onEnd();
        }
      }
    }

    _raf() {
      if (!this.playing) return;
      if (this.onTick) this.onTick(this.currentQ());
      requestAnimationFrame(() => this._raf());
    }

    _click(at, accent) {
      const o = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      o.frequency.value = accent ? 1500 : 1000;
      g.gain.setValueAtTime(0.0001, at);
      g.gain.exponentialRampToValueAtTime(accent ? 0.5 : 0.3, at + 0.002);
      g.gain.exponentialRampToValueAtTime(0.0001, at + 0.06);
      o.connect(g); g.connect(this.master);
      o.start(at); o.stop(at + 0.08);
      this._track(o);
    }

    _track(node) {
      this._active.add(node);
      node.onended = () => this._active.delete(node);
    }

    _scheduleNote(n, fromQ, toQ) {
      const tr = this.tracks[n.track];
      if (!tr || !tr.gain) return;
      const start = Math.max(this.ctx.currentTime, this._audioTimeOfQ(fromQ));
      let end = this._audioTimeOfQ(toQ);
      const legato = Math.min(0.06, (end - start) * 0.15);
      end = Math.max(start + 0.03, end - legato);
      const freq = 440 * Math.pow(2, (n.midi + this.transpose - 69) / 12);
      this._voice(tr.sound, freq, start, end, tr.gain);
    }

    _voice(sound, freq, start, end, dest) {
      const ctx = this.ctx;
      const env = ctx.createGain();
      env.connect(dest);
      const oscs = [];
      const add = (type, mult, level, detune) => {
        const o = ctx.createOscillator();
        o.type = type;
        o.frequency.value = freq * mult;
        if (detune) o.detune.value = detune;
        const g = ctx.createGain();
        g.gain.value = level;
        o.connect(g);
        oscs.push({ o, g });
        return { o, g };
      };
      let out = env;
      let release = 0.08;
      const peak = 0.22;
      env.gain.setValueAtTime(0.0001, start);
      if (sound === 'piano') {
        add('triangle', 1, 0.7); add('sine', 2, 0.25); add('sine', 3, 0.08);
        env.gain.exponentialRampToValueAtTime(peak * 1.3, start + 0.005);
        const decayTo = Math.max(0.0005, peak * 0.15);
        env.gain.exponentialRampToValueAtTime(decayTo, Math.min(end, start + 1.8));
        release = 0.12;
      } else if (sound === 'organ') {
        add('sine', 1, 0.6); add('sine', 2, 0.35); add('sine', 4, 0.15); add('sine', 0.5, 0.25);
        env.gain.exponentialRampToValueAtTime(peak, start + 0.02);
        release = 0.05;
      } else if (sound === 'strings') {
        add('sawtooth', 1, 0.35, -6); add('sawtooth', 1, 0.35, 6);
        const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = Math.min(5000, freq * 6); lp.Q.value = 0.5;
        lp.connect(env); out = lp;
        env.gain.exponentialRampToValueAtTime(peak * 0.9, start + 0.12);
        release = 0.2;
      } else if (sound === 'flute') {
        add('sine', 1, 0.8); add('triangle', 2, 0.08);
        env.gain.exponentialRampToValueAtTime(peak, start + 0.06);
        release = 0.1;
      } else { // voice: 부드러운 '아' 모음
        add('sawtooth', 1, 0.5);
        add('triangle', 1, 0.4, 4);
        const f1 = ctx.createBiquadFilter(); f1.type = 'bandpass'; f1.frequency.value = 800; f1.Q.value = 3;
        const f2 = ctx.createBiquadFilter(); f2.type = 'bandpass'; f2.frequency.value = 1150; f2.Q.value = 4;
        const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 2500;
        const mix = ctx.createGain(); mix.gain.value = 1;
        const dry = ctx.createGain(); dry.gain.value = 0.35;
        f1.connect(mix); f2.connect(mix); dry.connect(mix); mix.connect(lp); lp.connect(env);
        out = { connect: () => {}, _multi: [f1, f2, dry] };
        // 비브라토
        const lfo = ctx.createOscillator(); lfo.frequency.value = 5.2;
        const lg = ctx.createGain(); lg.gain.value = freq * 0.006;
        lfo.connect(lg);
        oscs.forEach(x => lg.connect(x.o.frequency));
        lfo.start(start + 0.15); lfo.stop(end + 0.3);
        this._track(lfo);
        env.gain.exponentialRampToValueAtTime(peak * 1.2, start + 0.07);
        release = 0.12;
      }
      oscs.forEach(({ o, g }) => {
        if (out._multi) out._multi.forEach(n => g.connect(n));
        else g.connect(out);
        o.start(start);
        o.stop(end + release + 0.05);
        this._track(o);
      });
      // 음 끝: 현재 음량에서 자연스럽게 줄어들기
      env.gain.setTargetAtTime(0.0001, end, release / 3);
    }

    _halt(keepPos) {
      if (this._timer) clearInterval(this._timer);
      this._timer = null;
      const q = this.playing ? this.currentQ() : this.posQ;
      this.playing = false;
      this._active.forEach(n => { try { n.stop(); } catch (e) { /* noop */ } });
      this._active.clear();
      if (!keepPos) this.posQ = Math.max(0, Math.min(q, this.score ? this.score.totalQ : 0));
    }

    pause() { this._halt(); }
    stop() { if (this.score) this._halt(); this.posQ = 0; }
    seek(q) {
      const was = this.playing;
      if (was) this._halt();
      this.posQ = Math.max(0, Math.min(q, this.score.totalQ));
      if (was) this.play(this.posQ, true);
      else if (this.onTick) this.onTick(this.posQ);
    }
    setLoop(fromMeasure, toMeasure) { // 1부터 시작하는 마디 번호, 포함
      if (fromMeasure == null) { this.loop = null; return; }
      const st = this.score.measureStarts, ln = this.score.measureLens;
      const a = Math.max(0, Math.min(st.length - 1, fromMeasure - 1));
      const b = Math.max(a, Math.min(st.length - 1, toMeasure - 1));
      this.loop = { fromQ: st[a], toQ: st[b] + ln[b] };
    }
    durationSec() { return this.score ? this.secOf(this.score.totalQ) / this.speed : 0; }
  }

  global.ScorePlayer = { Player, SOUNDS };
})(typeof window !== 'undefined' ? window : globalThis);
