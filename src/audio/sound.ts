/**
 * Sound effects made with Web Audio (no audio files): the descent engine's
 * rumble, attitude thrusters, alarms, the contact light and a crash.
 */
export class Sound {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private engineGain: GainNode | null = null;
  private engineFilter: BiquadFilterNode | null = null;
  private rumbleGain: GainNode | null = null;
  private rcsGain: GainNode | null = null;
  private noise: AudioBuffer | null = null;
  private muted = false;

  /** Browsers only start audio after a user gesture; call from a key or click handler. */
  unlock(): void {
    if (this.ctx) {
      void this.ctx.resume();
      return;
    }
    const Ctor = globalThis.AudioContext;
    if (!Ctor) return;
    const ctx = new Ctor();
    this.ctx = ctx;
    this.master = ctx.createGain();
    this.master.gain.value = this.muted ? 0 : 0.6;
    this.master.connect(ctx.destination);

    // Two seconds of white noise, reused by every noisy sound.
    const buffer = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    this.noise = buffer;

    // Engine: low-passed noise plus a low hum.
    const engine = this.loopNoise();
    this.engineFilter = ctx.createBiquadFilter();
    this.engineFilter.type = "lowpass";
    this.engineFilter.frequency.value = 300;
    this.engineGain = ctx.createGain();
    this.engineGain.gain.value = 0;
    engine.connect(this.engineFilter).connect(this.engineGain).connect(this.master);
    const hum = ctx.createOscillator();
    hum.type = "sawtooth";
    hum.frequency.value = 42;
    const humFilter = ctx.createBiquadFilter();
    humFilter.type = "lowpass";
    humFilter.frequency.value = 120;
    this.rumbleGain = ctx.createGain();
    this.rumbleGain.gain.value = 0;
    hum.connect(humFilter).connect(this.rumbleGain).connect(this.master);
    hum.start();

    // Thrusters: high-passed noise.
    const rcs = this.loopNoise();
    const rcsFilter = ctx.createBiquadFilter();
    rcsFilter.type = "highpass";
    rcsFilter.frequency.value = 2500;
    this.rcsGain = ctx.createGain();
    this.rcsGain.gain.value = 0;
    rcs.connect(rcsFilter).connect(this.rcsGain).connect(this.master);
  }

  private loopNoise(): AudioBufferSourceNode {
    const ctx = this.ctx as AudioContext;
    const src = ctx.createBufferSource();
    src.buffer = this.noise;
    src.loop = true;
    src.start();
    return src;
  }

  setMuted(muted: boolean): void {
    this.muted = muted;
    if (this.master && this.ctx) this.master.gain.setTargetAtTime(muted ? 0 : 0.6, this.ctx.currentTime, 0.05);
  }

  /** Engine loudness and tone follow the throttle (0..1). */
  engine(throttle: number): void {
    if (!this.ctx || !this.engineGain || !this.engineFilter || !this.rumbleGain) return;
    const t = this.ctx.currentTime;
    this.engineGain.gain.setTargetAtTime(throttle * 0.55, t, 0.08);
    this.engineFilter.frequency.setTargetAtTime(220 + throttle * 700, t, 0.08);
    this.rumbleGain.gain.setTargetAtTime(throttle * 0.25, t, 0.08);
  }

  /** Attitude thrusters firing or not. */
  thrusters(active: boolean): void {
    if (!this.ctx || !this.rcsGain) return;
    this.rcsGain.gain.setTargetAtTime(active ? 0.06 : 0, this.ctx.currentTime, 0.03);
  }

  private tone(freq: number, start: number, duration: number, volume = 0.18, type: OscillatorType = "square"): void {
    if (!this.ctx || !this.master) return;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = type;
    osc.frequency.value = freq;
    gain.gain.setValueAtTime(0, start);
    gain.gain.linearRampToValueAtTime(volume, start + 0.01);
    gain.gain.setValueAtTime(volume, start + duration - 0.02);
    gain.gain.linearRampToValueAtTime(0, start + duration);
    osc.connect(gain).connect(this.master);
    osc.start(start);
    osc.stop(start + duration + 0.02);
  }

  /** Master alarm: two tones, three times. */
  alarm(): void {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    for (let i = 0; i < 3; i++) {
      this.tone(880, t + i * 0.36, 0.16, 0.12);
      this.tone(660, t + i * 0.36 + 0.17, 0.16, 0.12);
    }
  }

  /** A short beep for interface clicks. */
  click(): void {
    if (this.ctx) this.tone(1200, this.ctx.currentTime, 0.04, 0.06, "sine");
  }

  /** "Contact light": the probes touched the surface. */
  contact(): void {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    this.tone(1046, t, 0.12, 0.12, "sine");
    this.tone(1568, t + 0.13, 0.3, 0.12, "sine");
  }

  /** A crash: a burst of noise and a low thump. */
  crash(): void {
    if (!this.ctx || !this.master || !this.noise) return;
    const t = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noise;
    const filter = this.ctx.createBiquadFilter();
    filter.type = "lowpass";
    filter.frequency.setValueAtTime(3000, t);
    filter.frequency.exponentialRampToValueAtTime(80, t + 2);
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.9, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 2.2);
    src.connect(filter).connect(gain).connect(this.master);
    src.start(t);
    src.stop(t + 2.3);
    this.tone(48, t, 0.6, 0.5, "sine");
  }
}
