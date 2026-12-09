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

  /** Coin pickup; pitch climbs with the streak. */
  pickup(streak = 1) {
    if (!this.enabled || !this.ctx) return;
    const f = 880 * Math.pow(1.0595, Math.min(streak - 1, 12));
    this.tone(f, 0, 0.07, 0.07, 'square');
    this.tone(f * 1.5, 0.05, 0.12, 0.07, 'square');
  }

  letter(complete = false) {
    if (!this.enabled || !this.ctx) return;
    const notes = complete ? [523, 659, 784, 1047, 1319] : [784, 1175];
    notes.forEach((f, i) => this.tone(f, i * 0.09, 0.28, 0.11, 'triangle'));
  }

  fire() {
    if (!this.enabled || !this.ctx) return;
    this.tone(196, 0, 0.5, 0.14, 'sawtooth', 784);
    this.tone(392, 0.25, 0.4, 0.12, 'square', 1568);
  }

  overtake() {
    if (!this.enabled || !this.ctx) return;
    this.tone(660, 0, 0.1, 0.1, 'triangle');
    this.tone(990, 0.09, 0.2, 0.1, 'triangle');
  }

  /**
   * Backing beat for a run. Layers come in with intensity:
   * 0 kick + hat, 1 adds bass, 2 adds an arpeggio (On Fire).
   */
  startMusic() {
    if (!this.ctx || this.musicTimer) return;
    this.musicStep = 0;
    this.musicNext = this.ctx.currentTime + 0.08;
    this.musicLevel = 0;
    const stepDur = 60 / 126 / 4;
    const bass = [55, 55, 65.4, 55, 73.4, 55, 65.4, 82.4];
    const arp = [440, 523, 659, 784, 659, 523, 880, 659];
    this.musicTimer = setInterval(() => {
      if (!this.ctx) return;
      while (this.musicNext < this.ctx.currentTime + 0.15) {
        const st = this.musicStep % 16;
        const at = this.musicNext - this.ctx.currentTime;
        if (this.enabled && at >= 0) {
          if (st % 4 === 0) this.tone(150, at, 0.16, 0.16, 'sine', 42);
          if (st % 4 === 2) this.tone(6200, at, 0.03, 0.018, 'square');
          if (this.musicLevel >= 1 && st % 2 === 0) this.tone(bass[(this.musicStep >> 1) % 8], at, 0.2, 0.07, 'sawtooth');
          if (this.musicLevel >= 1 && st % 8 === 4) this.tone(1800, at, 0.09, 0.03, 'triangle', 300);
          if (this.musicLevel >= 2) this.tone(arp[this.musicStep % 8], at, 0.1, 0.035, 'square');
        }
        this.musicStep += 1;
        this.musicNext += stepDur;
      }
    }, 50);
  }

  setMusicLevel(level) {
    this.musicLevel = level;
  }

  stopMusic() {
    clearInterval(this.musicTimer);
    this.musicTimer = null;
  }

  /** Bump into something; size 0..1. */
  thud(size = 0.5) {
    if (!this.enabled || !this.ctx) return;
    this.tone(120, 0, 0.16, 0.12 + size * 0.2, 'square', 45);
    this.tone(64, 0.01, 0.22, 0.1 + size * 0.18, 'sine', 32);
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
