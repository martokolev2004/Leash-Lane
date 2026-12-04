/**
 * Small synthesized sound effects (no audio files). Sound only reinforces
 * what is already visible; the game is fully readable with it off.
 */
export class Sfx {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  enabled = true;
  private lastCreak = 0;

  /** Must be called from a user gesture before sounds can play. */
  unlock(): void {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') void this.ctx.resume();
      return;
    }
    try {
      const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      this.ctx = new AC();
      this.master = this.ctx.createGain();
      this.master.gain.value = 0.35;
      this.master.connect(this.ctx.destination);
    } catch {
      this.ctx = null;
    }
  }

  private tone(freq: number, dur: number, type: OscillatorType = 'sine', vol = 0.5, slideTo?: number, delay = 0): void {
    if (!this.enabled || !this.ctx || !this.master) return;
    const t = this.ctx.currentTime + delay;
    const o = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    o.type = type;
    o.frequency.setValueAtTime(freq, t);
    if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, t + dur);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(this.master);
    o.start(t);
    o.stop(t + dur + 0.02);
  }

  private noise(dur: number, vol: number, filterFreq: number, delay = 0): void {
    if (!this.enabled || !this.ctx || !this.master) return;
    const t = this.ctx.currentTime + delay;
    const len = Math.floor(this.ctx.sampleRate * dur);
    const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / len);
    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    const f = this.ctx.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.value = filterFreq;
    const g = this.ctx.createGain();
    g.gain.value = vol;
    src.connect(f).connect(g).connect(this.master);
    src.start(t);
  }

  treat(): void {
    this.tone(880, 0.09, 'triangle', 0.25);
    this.tone(1320, 0.12, 'triangle', 0.2, undefined, 0.05);
  }
  jump(): void {
    this.noise(0.12, 0.25, 1800);
  }
  land(): void {
    this.noise(0.06, 0.2, 500);
  }
  hit(heavy: boolean): void {
    this.tone(heavy ? 90 : 140, heavy ? 0.35 : 0.18, 'sine', 0.7, 50);
    this.noise(heavy ? 0.3 : 0.15, 0.5, 900);
  }
  bark(small: boolean, excited = false): void {
    const base = small ? 620 : 430;
    const v = excited ? 1.5 : 1;
    this.tone(base, 0.09, 'sawtooth', 0.18 * v, base * 0.7);
    this.tone(base * 1.1, 0.08, 'sawtooth', 0.15 * v, base * 0.75, 0.13);
    if (excited) this.tone(base * 1.2, 0.08, 'sawtooth', 0.2, base * 0.8, 0.26);
  }
  /** Tyres skidding: a car braking hard for you or the dog. */
  screech(): void {
    this.noise(0.55, 0.22, 3200);
    this.tone(1250, 0.5, 'sawtooth', 0.04, 980);
  }
  /** Held the dog back. */
  good(): void {
    this.tone(660, 0.1, 'triangle', 0.2);
    this.tone(990, 0.14, 'triangle', 0.18, undefined, 0.08);
  }
  creak(): void {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    if (now - this.lastCreak < 0.5) return;
    this.lastCreak = now;
    this.tone(200, 0.2, 'square', 0.06, 170);
  }
  finish(): void {
    [523, 659, 784, 1046].forEach((f, i) => this.tone(f, 0.22, 'triangle', 0.25, undefined, i * 0.1));
  }
  fail(): void {
    this.tone(330, 0.25, 'triangle', 0.25, 220);
  }
  honk(): void {
    this.tone(415, 0.32, 'square', 0.12);
    this.tone(349, 0.32, 'square', 0.1);
  }
  bump(): void {
    this.noise(0.1, 0.3, 700);
    this.tone(220, 0.12, 'sine', 0.25, 160);
  }
  click(): void {
    this.tone(660, 0.05, 'square', 0.08);
  }
}
