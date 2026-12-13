/**
 * Procedural Web Audio synthesizer for coastal stone steps, shattering sea glass,
 * brass sluice locks, prism pings, and lighthouse victory chimes.
 */
export class SoundEngine {
  constructor() {
    this.ctx = null;
    this.muted = false;
  }

  ensureContext() {
    if (this.muted) return null;
    if (!this.ctx && typeof window !== 'undefined') {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (AudioCtx) {
        this.ctx = new AudioCtx();
      }
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  toggleMute() {
    this.muted = !this.muted;
    return this.muted;
  }

  playTone(freqStart, freqEnd, duration, type = 'sine', gainPeak = 0.08, delay = 0) {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freqStart, now);
    osc.frequency.exponentialRampToValueAtTime(Math.max(20, freqEnd), now + duration);
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(gainPeak, now + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + duration + 0.02);
  }

  playStep(flooded = false) {
    if (flooded) {
      this.playTone(230, 145, 0.075, 'triangle', 0.045);
    } else {
      this.playTone(340, 210, 0.05, 'sine', 0.03);
    }
  }

  playChiselShatter() {
    this.playTone(1320, 420, 0.16, 'triangle', 0.09, 0);
    this.playTone(1860, 740, 0.14, 'sine', 0.07, 0.03);
    this.playTone(980, 310, 0.18, 'sawtooth', 0.04, 0.05);
  }

  playSluiceToggle(coralOpen) {
    const base = coralOpen ? 290 : 350;
    this.playTone(base, base * 1.45, 0.13, 'triangle', 0.075, 0);
    this.playTone(base * 0.75, base * 0.55, 0.15, 'sine', 0.055, 0.05);
  }

  playPrismPing() {
    this.playTone(660, 1320, 0.34, 'sine', 0.08, 0);
    this.playTone(990, 1680, 0.3, 'sine', 0.05, 0.06);
  }

  playKeyPickup() {
    this.playTone(587.33, 880, 0.14, 'triangle', 0.085, 0);
    this.playTone(880, 1174.66, 0.22, 'sine', 0.08, 0.09);
  }

  playDeadEndEcho() {
    this.playTone(155, 112, 0.2, 'sine', 0.045, 0);
  }

  playWardenAlert() {
    this.playTone(460, 210, 0.22, 'sawtooth', 0.08, 0);
    this.playTone(620, 280, 0.2, 'square', 0.05, 0.08);
  }

  playVictoryFanfare() {
    const notes = [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((n, idx) => {
      this.playTone(n, n * 1.02, 0.32, 'triangle', 0.08, idx * 0.09);
    });
  }
}
