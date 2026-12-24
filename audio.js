/**
 * Procedural Web Audio synthesizer for Cuckoo Solenoid (G0516).
 * Generates all clockwork, solenoid, chime, and collision SFX with zero external assets.
 */
class SoundEngine {
  constructor() {
    this.ctx = null;
    this.muted = this.loadMutedPreference();
    this.masterGain = null;
  }

  loadMutedPreference() {
    try {
      return window.localStorage.getItem("cuckooSolenoidMuted") === "true";
    } catch {
      return false;
    }
  }

  ensureContext() {
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return null;
      this.ctx = new AudioCtx();
      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = this.muted ? 0 : 0.45;
      this.masterGain.connect(this.ctx.destination);
    }
    if (this.ctx.state === "suspended") {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  toggleMute() {
    this.muted = !this.muted;
    try {
      window.localStorage.setItem("cuckooSolenoidMuted", String(this.muted));
    } catch {
      // Ignore storage errors in restricted contexts
    }
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(this.muted ? 0 : 0.45, this.ctx.currentTime, 0.02);
    }
    return this.muted;
  }

  /** Soft mechanical click when pausing or resuming */
  playPause(isPaused) {
    const ctx = this.ensureContext();
    if (!ctx || this.muted) return;

    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = "triangle";
    osc.frequency.setValueAtTime(isPaused ? 440 : 587.33, now);
    osc.frequency.exponentialRampToValueAtTime(isPaused ? 311.13 : 698.46, now + 0.08);
    gain.gain.setValueAtTime(0.14, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.09);
    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.1);
  }

  /** Crisp clockwork escapement tick/tock */
  playTick(isTock = false) {
    const ctx = this.ensureContext();
    if (!ctx || this.muted) return;

    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = "triangle";
    osc.frequency.setValueAtTime(isTock ? 980 : 1220, now);
    osc.frequency.exponentialRampToValueAtTime(isTock ? 260 : 340, now + 0.035);

    gain.gain.setValueAtTime(0.14, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.04);

    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.045);
  }

  /** Subtle resonant brass bell when pendulum hits the chime sweet-spot */
  playChimeCue(combo = 1) {
    const ctx = this.ensureContext();
    if (!ctx || this.muted) return;

    const now = ctx.currentTime;
    const baseFreq = 784 + Math.min(combo, 6) * 24; // G5 upward slightly with combo

    [1, 2.01].forEach((mult, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = idx === 0 ? "sine" : "triangle";
      osc.frequency.setValueAtTime(baseFreq * mult, now);

      gain.gain.setValueAtTime(idx === 0 ? 0.12 : 0.04, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + (idx === 0 ? 0.28 : 0.16));

      osc.connect(gain);
      gain.connect(this.masterGain);
      osc.start(now);
      osc.stop(now + 0.3);
    });
  }

  /** Solenoid magnetic pulse launch */
  playPulse(inSweetSpot) {
    const ctx = this.ensureContext();
    if (!ctx || this.muted) return;

    const now = ctx.currentTime;
    // Coil thump
    const thump = ctx.createOscillator();
    const thumpGain = ctx.createGain();
    thump.type = "sine";
    thump.frequency.setValueAtTime(inSweetSpot ? 220 : 160, now);
    thump.frequency.exponentialRampToValueAtTime(55, now + 0.12);
    thumpGain.gain.setValueAtTime(0.32, now);
    thumpGain.gain.exponentialRampToValueAtTime(0.001, now + 0.13);
    thump.connect(thumpGain);
    thumpGain.connect(this.masterGain);
    thump.start(now);
    thump.stop(now + 0.14);

    // Magnetic zing
    const zing = ctx.createOscillator();
    const zingGain = ctx.createGain();
    zing.type = inSweetSpot ? "sawtooth" : "triangle";
    zing.frequency.setValueAtTime(inSweetSpot ? 520 : 360, now);
    zing.frequency.exponentialRampToValueAtTime(inSweetSpot ? 1480 : 820, now + 0.11);
    zingGain.gain.setValueAtTime(inSweetSpot ? 0.11 : 0.07, now);
    zingGain.gain.exponentialRampToValueAtTime(0.001, now + 0.12);
    zing.connect(zingGain);
    zingGain.connect(this.masterGain);
    zing.start(now);
    zing.stop(now + 0.13);
  }

  /** Pin-lock engaged chime */
  playPinLockHit(nodeIndex, combo, inSweetSpot) {
    const ctx = this.ensureContext();
    if (!ctx || this.muted) return;

    const now = ctx.currentTime;
    const scale = [523.25, 587.33, 659.25, 783.99]; // C5, D5, E5, G5
    const freq = scale[nodeIndex % scale.length] * (1 + Math.min(combo - 1, 6) * 0.03);

    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = inSweetSpot ? "triangle" : "sine";
    osc.frequency.setValueAtTime(freq, now);
    if (inSweetSpot) {
      osc.frequency.setValueAtTime(freq * 1.25, now + 0.06);
    }

    gain.gain.setValueAtTime(0.24, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.28);

    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.3);

    // Add shimmering fifth harmonic on high combos
    if (inSweetSpot && combo >= 4) {
      const overtone = ctx.createOscillator();
      const overGain = ctx.createGain();
      overtone.type = "sine";
      overtone.frequency.setValueAtTime(freq * 1.5, now + 0.03);
      overGain.gain.setValueAtTime(0.09, now + 0.03);
      overGain.gain.exponentialRampToValueAtTime(0.001, now + 0.28);
      overtone.connect(overGain);
      overGain.connect(this.masterGain);
      overtone.start(now + 0.03);
      overtone.stop(now + 0.3);
    }
  }

  /** Wrong pin-lock or off-sequence buzz */
  playMiss() {
    const ctx = this.ensureContext();
    if (!ctx || this.muted) return;

    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = "sawtooth";
    osc.frequency.setValueAtTime(190, now);
    osc.frequency.linearRampToValueAtTime(130, now + 0.16);

    gain.gain.setValueAtTime(0.14, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.18);

    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.19);
  }

  /** Cast-iron cuckoo weight jam clang */
  playWeightJam() {
    const ctx = this.ensureContext();
    if (!ctx || this.muted) return;

    const now = ctx.currentTime;
    // Metallic clang partials
    [142, 279, 415, 623].forEach((freq, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = i % 2 === 0 ? "square" : "sawtooth";
      osc.frequency.setValueAtTime(freq, now);
      osc.frequency.exponentialRampToValueAtTime(freq * 0.78, now + 0.28);

      gain.gain.setValueAtTime(0.12 / (i + 1), now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.32);

      osc.connect(gain);
      gain.connect(this.masterGain);
      osc.start(now);
      osc.stop(now + 0.34);
    });
  }

  /** Clean pass completed: clockwork chime + timer extension cue */
  playPassComplete() {
    const ctx = this.ensureContext();
    if (!ctx || this.muted) return;

    const now = ctx.currentTime;
    const notes = [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((freq, i) => {
      const t = now + i * 0.065;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "triangle";
      osc.frequency.setValueAtTime(freq, t);
      gain.gain.setValueAtTime(0.2, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.32);
      osc.connect(gain);
      gain.connect(this.masterGain);
      osc.start(t);
      osc.stop(t + 0.34);
    });
  }

  /** Level / Game Win cuckoo fanfare */
  playWin() {
    const ctx = this.ensureContext();
    if (!ctx || this.muted) return;

    const now = ctx.currentTime;
    // Cuckoo "cuc-koo" + major fanfare
    const seq = [
      { f: 659.25, t: 0.0, d: 0.14 },
      { f: 523.25, t: 0.16, d: 0.22 },
      { f: 659.25, t: 0.42, d: 0.12 },
      { f: 783.99, t: 0.56, d: 0.12 },
      { f: 1046.5, t: 0.72, d: 0.45 },
    ];
    seq.forEach((n) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "triangle";
      osc.frequency.setValueAtTime(n.f, now + n.t);
      gain.gain.setValueAtTime(0.24, now + n.t);
      gain.gain.exponentialRampToValueAtTime(0.001, now + n.t + n.d);
      osc.connect(gain);
      gain.connect(this.masterGain);
      osc.start(now + n.t);
      osc.stop(now + n.t + n.d + 0.02);
    });
  }

  /** Time-out lose gong */
  playLose() {
    const ctx = this.ensureContext();
    if (!ctx || this.muted) return;

    const now = ctx.currentTime;
    const notes = [392.0, 349.23, 311.13, 261.63];
    notes.forEach((f, i) => {
      const t = now + i * 0.14;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "sawtooth";
      osc.frequency.setValueAtTime(f, t);
      gain.gain.setValueAtTime(0.14, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.35);
      osc.connect(gain);
      gain.connect(this.masterGain);
      osc.start(t);
      osc.stop(t + 0.36);
    });
  }
}
