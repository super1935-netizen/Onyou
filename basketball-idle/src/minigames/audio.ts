import type { Note } from '../systems/rhythm';
import { mulberry32 } from '../render/util';

/**
 * 음원 파일 없이 Web Audio 로 비트를 합성한다.
 * 드럼(킥·스네어·하이햇) + 베이스 + 노트 위치마다 멜로디 → 노트가 곧 음악의 리듬이 된다.
 * 리듬 게임의 기준 시계도 이 AudioContext.currentTime 을 사용한다 (화면 프레임보다 정확).
 */
export class BeatAudio {
  readonly ctx: AudioContext;
  private master: GainNode;
  private noise: AudioBuffer;
  /** 예약 대기 중인 소리 (곡 기준 시각 + 실행 함수) */
  private events: { t: number; fn: (at: number) => void }[] = [];
  private nextEvent = 0;
  private startAt = 0;

  constructor(muted: boolean) {
    const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    this.ctx = new AC({ latencyHint: 'interactive' });
    this.master = this.ctx.createGain();
    this.master.gain.value = muted ? 0 : 0.7;
    const comp = this.ctx.createDynamicsCompressor();
    this.master.connect(comp).connect(this.ctx.destination);
    this.noise = this.ctx.createBuffer(1, this.ctx.sampleRate * 0.5, this.ctx.sampleRate);
    const d = this.noise.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  }

  async resume(): Promise<void> {
    if (this.ctx.state !== 'running') await this.ctx.resume();
  }

  get now(): number {
    return this.ctx.currentTime;
  }

  /** 소리가 실제로 들리기까지의 지연 (블루투스 이어폰 등에서 큼) */
  get latency(): number {
    return (this.ctx.outputLatency || 0) + (this.ctx.baseLatency || 0);
  }

  close(): void {
    void this.ctx.close().catch(() => undefined);
  }

  /**
   * 곡의 소리 이벤트 목록을 만든다 (가벼움). 실제 오디오 노드는 pump() 가
   * 1초 앞까지만 조금씩 만들어서, 저사양 기기에서도 시작이 밀리지 않는다.
   */
  prepareSong(bpm: number, totalBeats: number, countIn: number, notes: Note[], seed: number): void {
    const beat = 60 / bpm;
    const ev = (t: number, fn: (at: number) => void) => this.events.push({ t, fn });
    const rng = mulberry32(seed);
    // A 단조 펜타토닉
    const scale = [220, 261.63, 293.66, 329.63, 392, 440, 523.25, 587.33];
    const roots = [55, 43.65, 49, 41.2]; // A, F, G, E 베이스 진행

    for (let b = 0; b < totalBeats; b++) {
      const t = b * beat;
      if (b < countIn) {
        ev(t, (at) => this.stick(at, b === 0 ? 1 : 0.7));
        continue;
      }
      const inBar = (b - countIn) % 4;
      const bar = Math.floor((b - countIn) / 4);
      const extraKick = inBar === 2 && rng() < 0.4;
      const root = roots[bar % roots.length];
      ev(t, (at) => {
        if (inBar === 0 || inBar === 2) this.kick(at);
        if (inBar === 1 || inBar === 3) this.snare(at);
        this.hat(at, 0.5);
        this.bass(at, root, beat * 0.45);
      });
      ev(t + beat / 2, (at) => {
        this.hat(at, 0.3);
        if (extraKick) this.kick(at, 0.6);
        this.bass(at, inBar === 3 ? root * 1.5 : root, beat * 0.4);
      });
    }

    // 노트 = 멜로디
    let idx = 0;
    for (const n of notes) {
      idx = (idx + 1 + Math.floor(rng() * 3)) % scale.length;
      const f = scale[(idx + n.lane * 2) % scale.length];
      ev(n.t, (at) => this.pluck(at, f));
    }
    this.events.sort((a, b) => a.t - b.t);
    this.nextEvent = 0;
  }

  start(startAt: number): void {
    this.startAt = startAt;
    this.pump();
  }

  /** 매 프레임 호출: 앞으로 lookahead 초 안의 소리를 예약 */
  pump(lookahead = 1): void {
    const until = this.now + lookahead;
    while (this.nextEvent < this.events.length && this.startAt + this.events[this.nextEvent].t < until) {
      const e = this.events[this.nextEvent++];
      e.fn(Math.max(this.now, this.startAt + e.t));
    }
  }

  // ── 효과음 (판정 피드백) ──
  hitSfx(kind: 'perfect' | 'great' | 'good' | 'miss'): void {
    const t = this.now + 0.005;
    if (kind === 'miss') {
      this.tone(t, 110, 0.12, 'square', 0.12, 70);
      return;
    }
    const f = kind === 'perfect' ? 1320 : kind === 'great' ? 990 : 660;
    this.tone(t, f, 0.08, 'sine', 0.18);
    this.noiseHit(t, 0.06, 4000, 0.12);
  }

  // ── 악기 ──
  private env(t: number, peak: number, dur: number): GainNode {
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(peak, t + 0.004);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    g.connect(this.master);
    return g;
  }

  private tone(t: number, freq: number, dur: number, type: OscillatorType, vol: number, endFreq?: number): void {
    const o = this.ctx.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(freq, t);
    if (endFreq) o.frequency.exponentialRampToValueAtTime(endFreq, t + dur);
    o.connect(this.env(t, vol, dur));
    o.start(t);
    o.stop(t + dur + 0.02);
  }

  private noiseHit(t: number, dur: number, hp: number, vol: number): void {
    const s = this.ctx.createBufferSource();
    s.buffer = this.noise;
    const f = this.ctx.createBiquadFilter();
    f.type = 'highpass';
    f.frequency.value = hp;
    s.connect(f).connect(this.env(t, vol, dur));
    s.start(t);
    s.stop(t + dur + 0.02);
  }

  private kick(t: number, vol = 1): void {
    this.tone(t, 150, 0.32, 'sine', 0.9 * vol, 42);
  }

  private snare(t: number): void {
    this.noiseHit(t, 0.16, 1500, 0.45);
    this.tone(t, 210, 0.08, 'triangle', 0.25, 160);
  }

  private hat(t: number, vol: number): void {
    this.noiseHit(t, 0.04, 8000, 0.16 * vol);
  }

  private stick(t: number, vol: number): void {
    this.tone(t, 1800, 0.04, 'square', 0.12 * vol);
  }

  private bass(t: number, freq: number, dur: number): void {
    const o = this.ctx.createOscillator();
    o.type = 'sawtooth';
    o.frequency.value = freq;
    const f = this.ctx.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.setValueAtTime(600, t);
    f.frequency.exponentialRampToValueAtTime(150, t + dur);
    o.connect(f).connect(this.env(t, 0.32, dur));
    o.start(t);
    o.stop(t + dur + 0.02);
  }

  private pluck(t: number, freq: number): void {
    const o = this.ctx.createOscillator();
    o.type = 'triangle';
    o.frequency.value = freq * 2;
    const o2 = this.ctx.createOscillator();
    o2.type = 'square';
    o2.frequency.value = freq;
    const f = this.ctx.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.setValueAtTime(3500, t);
    f.frequency.exponentialRampToValueAtTime(500, t + 0.25);
    const g = this.env(t, 0.16, 0.3);
    o.connect(f);
    o2.connect(f);
    f.connect(g);
    o.start(t);
    o2.start(t);
    o.stop(t + 0.32);
    o2.stop(t + 0.32);
  }
}
