/**
 * Lightweight Web Audio synthesizer for skate SFX (no external audio assets).
 */
export class SkateAudio {
  constructor() {
    this.ctx = null;
    this.enabled = true;
    this.lastGrindTime = 0;
  }

  unlock() {
    if (!this.ctx && typeof window !== 'undefined') {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (AC) this.ctx = new AC();
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
  }

  toggle() {
    this.enabled = !this.enabled;
    return this.enabled;
  }

  noiseBuffer() {
    if (!this._noise) {
      const len = this.ctx.sampleRate * 2;
      this._noise = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
      const data = this._noise.getChannelData(0);
      for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
    }
    return this._noise;
  }

  /** Looping rain ambience; level is 0..1 and is called every frame. */
  setRain(level) {
    if (!this.ctx) return;
    const target = this.enabled ? Math.max(0, Math.min(1, level)) * 0.09 : 0;
    if (!this.rainGain) {
      if (target <= 0) return;
      const src = this.ctx.createBufferSource();
      src.buffer = this.noiseBuffer();
      src.loop = true;
      const hp = this.ctx.createBiquadFilter();
      hp.type = 'highpass';
      hp.frequency.value = 900;
      const lp = this.ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = 7000;
      this.rainGain = this.ctx.createGain();
      this.rainGain.gain.value = 0;
      src.connect(hp).connect(lp).connect(this.rainGain).connect(this.ctx.destination);
      src.start();
      this.rainTarget = 0;
    }
    if (Math.abs(target - this.rainTarget) > 0.002) {
      this.rainTarget = target;
      this.rainGain.gain.setTargetAtTime(target, this.ctx.currentTime, 0.4);
    }
  }

  thunder() {
    if (!this.enabled || !this.ctx) return;
    const now = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer();
    const lp = this.ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(420, now);
    lp.frequency.exponentialRampToValueAtTime(70, now + 2.4);
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(0.5, now + 0.06);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 2.6);
    src.connect(lp).connect(gain).connect(this.ctx.destination);
    src.start(now);
    src.stop(now + 2.7);
  }

  pop() {
    if (!this.enabled || !this.ctx) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(190, now);
    osc.frequency.exponentialRampToValueAtTime(65, now + 0.09);
    gain.gain.setValueAtTime(0.18, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.1);
    osc.connect(gain).connect(this.ctx.destination);
    osc.start(now);
    osc.stop(now + 0.1);
  }

  land() {
    if (!this.enabled || !this.ctx) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(120, now);
    osc.frequency.exponentialRampToValueAtTime(42, now + 0.12);
    gain.gain.setValueAtTime(0.22, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.12);
    osc.connect(gain).connect(this.ctx.destination);
    osc.start(now);
    osc.stop(now + 0.13);
  }

  /** One short tone; used by the cues below. */
  tone(freq, start, dur, vol = 0.1, type = 'sine', endFreq = freq) {
    const t = this.ctx.currentTime + start;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t);
    if (endFreq !== freq) osc.frequency.exponentialRampToValueAtTime(endFreq, t + dur);
    gain.gain.setValueAtTime(vol, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + dur);
    osc.connect(gain).connect(this.ctx.destination);
    osc.start(t);
    osc.stop(t + dur + 0.02);
  }

  bail() {
    if (!this.enabled || !this.ctx) return;
    this.tone(220, 0, 0.35, 0.2, 'sawtooth', 55);
    this.tone(90, 0.02, 0.25, 0.22, 'square', 40);
  }

  /** Bigger payoff chord for banking a combo; size is 0..1. */
  bank(size = 0) {
    if (!this.enabled || !this.ctx) return;
    const root = 392 * (1 + size * 0.5);
    this.tone(root, 0, 0.18, 0.1, 'triangle');
    this.tone(root * 1.26, 0.06, 0.2, 0.1, 'triangle');
    this.tone(root * 1.5, 0.12, 0.3, 0.12, 'triangle');
  }

  coin() {
    if (!this.enabled || !this.ctx) return;
    this.tone(988, 0, 0.08, 0.09, 'square');
    this.tone(1319, 0.07, 0.22, 0.09, 'square');
  }

  tick() {
    if (!this.enabled || !this.ctx) return;
    this.tone(880, 0, 0.07, 0.07, 'square');
  }

  denied() {
    if (!this.enabled || !this.ctx) return;
    this.tone(160, 0, 0.14, 0.1, 'square', 120);
  }

  /** End-of-run sting; tier 0 = no medal up to 3 = gold. */
  fanfare(tier = 0) {
    if (!this.enabled || !this.ctx) return;
    const notes = [523, 659, 784, 1047].slice(0, tier + 1);
    notes.forEach((f, i) => this.tone(f, i * 0.13, 0.32, 0.12, 'triangle'));
  }

  /** Trick blip; step is the position in the combo chain, so chains climb in pitch. */
  trick(step = 0) {
    if (!this.enabled || !this.ctx) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    const pitch = Math.pow(1.0595, Math.min(step, 14) * 2);
    osc.type = 'sine';
    osc.frequency.setValueAtTime(520 * pitch, now);
    osc.frequency.exponentialRampToValueAtTime(880 * pitch, now + 0.14);
    gain.gain.setValueAtTime(0.1, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.16);
    osc.connect(gain).connect(this.ctx.destination);
    osc.start(now);
    osc.stop(now + 0.17);
  }

  grindTick(time) {
    if (!this.enabled || !this.ctx) return;
    if (time - this.lastGrindTime < 0.07) return;
    this.lastGrindTime = time;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(240 + Math.random() * 140, now);
    gain.gain.setValueAtTime(0.04, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.05);
    osc.connect(gain).connect(this.ctx.destination);
    osc.start(now);
    osc.stop(now + 0.055);
  }
}
