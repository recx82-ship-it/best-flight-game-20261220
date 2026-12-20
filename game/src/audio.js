// Emberwing Courier — all sound is synthesised with WebAudio oscillators
// and filtered noise. No audio files, no network.

export class FlightAudio {
  constructor() {
    this.ctx = null;
    this.muted = false;
    this.engineOsc = null;
    this.engineGain = null;
    this.windGain = null;
  }

  start() {
    if (this.ctx) { this.ctx.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    this.ctx = new AC();
    const ctx = this.ctx;
    // Engine: two detuned saws through a low-pass, pitch follows throttle.
    this.engineGain = ctx.createGain();
    this.engineGain.gain.value = 0;
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 420;
    this.engineOsc = ctx.createOscillator();
    this.engineOsc.type = 'sawtooth';
    this.engineOsc.frequency.value = 55;
    const sub = ctx.createOscillator();
    sub.type = 'triangle';
    sub.frequency.value = 28;
    this.engineOsc.connect(filter);
    sub.connect(filter);
    filter.connect(this.engineGain);
    this.engineGain.connect(ctx.destination);
    this.engineOsc.start();
    sub.start();
    this.subOsc = sub;
    // Wind: looped noise buffer, gain follows airspeed.
    const len = ctx.sampleRate * 2;
    const buffer = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
    const noise = ctx.createBufferSource();
    noise.buffer = buffer;
    noise.loop = true;
    const band = ctx.createBiquadFilter();
    band.type = 'bandpass';
    band.frequency.value = 700;
    band.Q.value = 0.6;
    this.windGain = ctx.createGain();
    this.windGain.gain.value = 0;
    noise.connect(band);
    band.connect(this.windGain);
    this.windGain.connect(ctx.destination);
    noise.start();
  }

  update(throttle, speed, flying) {
    if (!this.ctx || this.muted) return;
    const t = this.ctx.currentTime;
    const rpm = 50 + throttle * 95;
    this.engineOsc.frequency.setTargetAtTime(rpm, t, 0.08);
    this.subOsc.frequency.setTargetAtTime(rpm / 2, t, 0.08);
    this.engineGain.gain.setTargetAtTime(flying ? 0.028 + throttle * 0.05 : 0, t, 0.1);
    this.windGain.gain.setTargetAtTime(Math.min(0.09, speed / 900), t, 0.15);
  }

  blip(freq, dur = 0.16, type = 'sine', gain = 0.12, when = 0) {
    if (!this.ctx || this.muted) return;
    const ctx = this.ctx;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = type;
    osc.frequency.value = freq;
    const t0 = ctx.currentTime + when;
    g.gain.setValueAtTime(gain, t0);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    osc.connect(g);
    g.connect(ctx.destination);
    osc.start(t0);
    osc.stop(t0 + dur + 0.02);
  }

  ringChime(perfect) {
    this.blip(880, 0.22, 'sine', 0.14);
    this.blip(1318, 0.3, 'sine', 0.12, 0.09);
    if (perfect) this.blip(1760, 0.42, 'triangle', 0.14, 0.18);
  }

  stallWarning() { this.blip(440, 0.12, 'square', 0.045); }
  thud() { this.blip(64, 0.3, 'sine', 0.22); }
  fanfare() {
    [523, 659, 784, 1046].forEach((f, i) => this.blip(f, 0.5, 'triangle', 0.13, i * 0.14));
  }
  crash() {
    this.blip(90, 0.7, 'sawtooth', 0.2);
    this.blip(48, 0.9, 'sine', 0.24, 0.05);
  }

  toggleMute() {
    this.muted = !this.muted;
    if (this.ctx && this.muted) {
      this.engineGain.gain.value = 0;
      this.windGain.gain.value = 0;
    }
    return this.muted;
  }
}
