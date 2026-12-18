/* Procedural sound effects — no audio files needed. */
(function () {
  "use strict";

  var STORAGE_KEY = "zzb-pqh-sound";

  function loadEnabled() {
    try {
      return localStorage.getItem(STORAGE_KEY) !== "off";
    } catch (e) {
      return true;
    }
  }

  function SoundEngine() {
    this.ctx = null;
    this.master = null;
    this.noiseBuffer = null;
    this.enabled = loadEnabled();
    this.chargeNodes = null;
    this.volume = 0.55;
  }

  SoundEngine.prototype.save = function () {
    try {
      localStorage.setItem(STORAGE_KEY, this.enabled ? "on" : "off");
    } catch (e) { /* ignore */ }
  };

  SoundEngine.prototype.ensure = function () {
    try {
      if (!this.ctx) {
        var AC = window.AudioContext || window.webkitAudioContext;
        if (!AC) return null;
        this.ctx = new AC();
        this.master = this.ctx.createGain();
        this.master.gain.value = this.enabled ? this.volume : 0;
        this.master.connect(this.ctx.destination);
        var len = Math.floor(this.ctx.sampleRate * 2);
        var buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
        var data = buf.getChannelData(0);
        for (var i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
        this.noiseBuffer = buf;
      }
      if (this.ctx.state === "suspended") this.ctx.resume();
      return this.ctx;
    } catch (e) {
      return null;
    }
  };

  SoundEngine.prototype.setEnabled = function (on) {
    this.enabled = !!on;
    if (this.master && this.ctx) {
      try {
        this.master.gain.setTargetAtTime(this.enabled ? this.volume : 0, this.ctx.currentTime, 0.02);
      } catch (e) { /* ignore */ }
    }
    if (!this.enabled) this.cancelCharge();
    this.save();
  };

  SoundEngine.prototype.noise = function () {
    var src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    src.loop = true;
    return src;
  };

  SoundEngine.prototype.gate = function (t, attack, decay, peak) {
    var g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0002, peak), t + Math.max(0.003, attack));
    g.gain.exponentialRampToValueAtTime(0.0001, t + attack + decay);
    return g;
  };

  SoundEngine.prototype.burst = function (opts) {
    var ctx = this.ensure();
    if (!ctx) return;
    try {
      var when = ctx.currentTime + (opts.when || 0);
      var dur = opts.dur || 0.15;
      var src = this.noise();
      var filt = ctx.createBiquadFilter();
      filt.type = opts.type || "bandpass";
      filt.Q.value = opts.q || 0.9;
      filt.frequency.setValueAtTime(Math.max(20, opts.f0 || 800), when);
      filt.frequency.exponentialRampToValueAtTime(Math.max(20, opts.f1 || opts.f0 || 800), when + dur);
      var g = this.gate(when, opts.attack || 0.004, dur, opts.gain || 0.2);
      src.connect(filt);
      filt.connect(g);
      g.connect(this.master);
      src.start(when);
      src.stop(when + dur + 0.08);
    } catch (e) { /* ignore */ }
  };

  SoundEngine.prototype.tone = function (opts) {
    var ctx = this.ensure();
    if (!ctx) return;
    try {
      var when = ctx.currentTime + (opts.when || 0);
      var dur = opts.dur || 0.2;
      var osc = ctx.createOscillator();
      osc.type = opts.type || "sine";
      osc.frequency.setValueAtTime(Math.max(20, opts.f0 || 440), when);
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, opts.f1 || opts.f0 || 440), when + dur);
      var g = this.gate(when, opts.attack || 0.005, dur, opts.gain || 0.2);
      osc.connect(g);
      g.connect(this.master);
      osc.start(when);
      osc.stop(when + dur + 0.08);
    } catch (e) { /* ignore */ }
  };

  /* ---------- UI ---------- */
  SoundEngine.prototype.click = function () {
    if (!this.enabled) return;
    this.tone({ type: "square", f0: 720, f1: 980, dur: 0.055, gain: 0.055 });
    this.burst({ type: "highpass", f0: 2600, f1: 1800, dur: 0.04, gain: 0.06 });
  };

  /* ---------- charge ---------- */
  SoundEngine.prototype.chargeStart = function () {
    if (!this.enabled) return;
    var ctx = this.ensure();
    if (!ctx) return;
    try {
      this.cancelCharge();
      var t = ctx.currentTime;
      var src = this.noise();
      var filt = ctx.createBiquadFilter();
      filt.type = "bandpass";
      filt.Q.value = 1.6;
      filt.frequency.setValueAtTime(220, t);
      filt.frequency.exponentialRampToValueAtTime(1900, t + 0.85);
      var g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(0.075, t + 0.22);
      g.gain.exponentialRampToValueAtTime(0.16, t + 0.85);
      src.connect(filt);
      filt.connect(g);
      g.connect(this.master);
      src.start(t);

      var osc = ctx.createOscillator();
      osc.type = "sawtooth";
      osc.frequency.setValueAtTime(52, t);
      osc.frequency.exponentialRampToValueAtTime(150, t + 0.85);
      var lp = ctx.createBiquadFilter();
      lp.type = "lowpass";
      lp.frequency.value = 460;
      var og = ctx.createGain();
      og.gain.setValueAtTime(0.0001, t);
      og.gain.exponentialRampToValueAtTime(0.05, t + 0.45);
      og.gain.exponentialRampToValueAtTime(0.075, t + 0.85);
      osc.connect(lp);
      lp.connect(og);
      og.connect(this.master);
      osc.start(t);

      this.chargeNodes = { src: src, g: g, osc: osc, og: og };
    } catch (e) { /* ignore */ }
  };

  SoundEngine.prototype.cancelCharge = function () {
    if (!this.chargeNodes || !this.ctx) return;
    try {
      var t = this.ctx.currentTime;
      var n = this.chargeNodes;
      n.g.gain.cancelScheduledValues(t);
      n.g.gain.setTargetAtTime(0.0001, t, 0.018);
      n.og.gain.cancelScheduledValues(t);
      n.og.gain.setTargetAtTime(0.0001, t, 0.018);
      n.src.stop(t + 0.12);
      n.osc.stop(t + 0.12);
    } catch (e) { /* ignore */ }
    this.chargeNodes = null;
  };

  SoundEngine.prototype.chargeFull = function () {
    if (!this.enabled) return;
    this.tone({ type: "sine", f0: 880, f1: 1320, dur: 0.18, gain: 0.13 });
    this.tone({ type: "triangle", f0: 1320, f1: 1760, dur: 0.24, gain: 0.08, when: 0.05 });
    this.burst({ type: "highpass", f0: 5200, f1: 6400, dur: 0.16, gain: 0.05 });
  };

  /* ---------- whip impact ---------- */
  SoundEngine.prototype.whipWhoosh = function (power) {
    if (!this.enabled) return;
    this.burst({
      type: "bandpass",
      f0: 3200 - 800 * power,
      f1: 520,
      q: 1.1,
      dur: 0.15,
      gain: 0.15 + 0.2 * power,
      attack: 0.015
    });
    this.burst({ type: "highpass", f0: 4200, f1: 1800, dur: 0.06, gain: 0.09 + 0.08 * power, when: 0.09 });
    this.tone({ type: "triangle", f0: 900 + 500 * power, f1: 240, dur: 0.09, gain: 0.04 + 0.05 * power });
  };

  SoundEngine.prototype.hitWood = function (power) {
    if (!this.enabled) return;
    this.tone({ type: "triangle", f0: 235, f1: 155, dur: 0.08, gain: 0.16, attack: 0.002 });
    this.burst({ type: "bandpass", f0: 1050, f1: 420, q: 1.8, dur: 0.07, gain: 0.23 + 0.12 * power });
    this.tone({ type: "sine", f0: 115, f1: 48, dur: 0.2, gain: 0.22 + 0.25 * power, attack: 0.003 });
    this.burst({ type: "highpass", f0: 3600, f1: 1600, dur: 0.11, gain: 0.16 + 0.15 * power, when: 0.012 });
  };

  SoundEngine.prototype.hitPerfect = function () {
    if (!this.enabled) return;
    this.burst({ type: "lowpass", f0: 1400, f1: 70, q: 0.7, dur: 0.5, gain: 0.45 });
    this.tone({ type: "sine", f0: 92, f1: 30, dur: 0.5, gain: 0.42 });
    this.burst({ type: "highpass", f0: 5000, f1: 900, dur: 0.22, gain: 0.2 });
    this.tone({ type: "square", f0: 1180, f1: 520, dur: 0.06, gain: 0.055 });
  };

  SoundEngine.prototype.thunder = function (when, gain) {
    if (!this.enabled) return;
    when = when || 0;
    gain = gain == null ? 0.32 : gain;
    this.burst({ type: "bandpass", f0: 360, f1: 110, q: 0.5, dur: 1.05, gain: gain, when: when, attack: 0.03 });
    this.burst({ type: "highpass", f0: 4200, f1: 900, dur: 0.25, gain: gain * 0.55, when: when + 0.02 });
    this.tone({ type: "sine", f0: 60, f1: 28, dur: 1.0, gain: gain * 0.7, when: when, attack: 0.05 });
  };

  SoundEngine.prototype.explosion = function (when, power) {
    if (!this.enabled) return;
    when = when || 0;
    power = power == null ? 1 : power;
    this.burst({ type: "lowpass", f0: 1900, f1: 48, q: 0.5, dur: 0.85, gain: 0.62 * power, when: when, attack: 0.002 });
    this.tone({ type: "sine", f0: 96, f1: 26, dur: 0.75, gain: 0.55 * power, when: when, attack: 0.004 });
    this.burst({ type: "highpass", f0: 5600, f1: 700, dur: 0.3, gain: 0.28 * power, when: when });
    this.burst({ type: "bandpass", f0: 500, f1: 120, q: 0.6, dur: 1.4, gain: 0.3 * power, when: when + 0.08, attack: 0.08 });
  };

  /* ---------- ultimate ---------- */
  SoundEngine.prototype.ready = function () {
    if (!this.enabled) return;
    this.tone({ type: "triangle", f0: 523.25, f1: 523.25, dur: 0.16, gain: 0.08 });
    this.tone({ type: "triangle", f0: 659.25, f1: 659.25, dur: 0.16, gain: 0.08, when: 0.09 });
    this.tone({ type: "triangle", f0: 783.99, f1: 783.99, dur: 0.2, gain: 0.09, when: 0.18 });
    this.burst({ type: "highpass", f0: 6000, f1: 3000, dur: 0.3, gain: 0.04, when: 0.1 });
  };

  SoundEngine.prototype.ultStart = function () {
    if (!this.enabled) return;
    this.burst({ type: "bandpass", f0: 140, f1: 2800, q: 0.8, dur: 0.55, gain: 0.3, attack: 0.12 });
    this.tone({ type: "sawtooth", f0: 55, f1: 220, dur: 0.5, gain: 0.15, attack: 0.1 });
    this.tone({ type: "sine", f0: 160, f1: 34, dur: 0.9, gain: 0.42, when: 0.6 });
    this.thunder(0.15, 0.4);
    this.burst({ type: "lowpass", f0: 4200, f1: 160, q: 0.7, dur: 0.45, gain: 0.4, when: 0.72 });
    this.burst({ type: "highpass", f0: 6000, f1: 2400, dur: 0.2, gain: 0.18, when: 0.72 });
  };

  SoundEngine.prototype.ultHit = function (index) {
    if (!this.enabled) return;
    var lift = 1 + (index % 4) * 0.06;
    this.tone({ type: "triangle", f0: 300 * lift, f1: 165, dur: 0.07, gain: 0.2, attack: 0.002 });
    this.burst({ type: "bandpass", f0: 1500 * lift, f1: 480, q: 1.5, dur: 0.07, gain: 0.25 });
    this.burst({ type: "highpass", f0: 5000, f1: 1600, dur: 0.12, gain: 0.2, when: 0.01 });
    this.tone({ type: "sine", f0: 130, f1: 48, dur: 0.18, gain: 0.3, attack: 0.002 });
    if (index % 2 === 1) {
      this.burst({ type: "lowpass", f0: 1200, f1: 80, q: 0.6, dur: 0.32, gain: 0.22 });
    }
  };

  SoundEngine.prototype.ultFinal = function () {
    if (!this.enabled) return;
    this.explosion(0, 1.05);
    this.thunder(0.05, 0.38);
    this.tone({ type: "square", f0: 1480, f1: 480, dur: 0.1, gain: 0.07 });
  };

  SoundEngine.prototype.ko = function () {
    if (!this.enabled) return;
    var notes = [523.25, 659.25, 783.99, 1046.5, 1318.5];
    for (var i = 0; i < notes.length; i++) {
      this.tone({ type: "triangle", f0: notes[i], f1: notes[i], dur: 0.2, gain: 0.11, when: 0.06 + i * 0.085 });
      this.tone({ type: "square", f0: notes[i] / 2, f1: notes[i] / 2, dur: 0.2, gain: 0.025, when: 0.06 + i * 0.085 });
    }
    this.explosion(0.02, 0.75);
    this.thunder(0.08, 0.28);
  };

  SoundEngine.prototype.fail = function () {
    if (!this.enabled) return;
    var notes = [392, 329.63, 261.63, 174.61];
    for (var i = 0; i < notes.length; i++) {
      this.tone({ type: "triangle", f0: notes[i], f1: notes[i] * 0.96, dur: 0.24, gain: 0.11, when: i * 0.14 });
    }
    this.burst({ type: "lowpass", f0: 500, f1: 90, q: 0.6, dur: 0.5, gain: 0.18, when: 0.02 });
  };

  window.SoundEngine = new SoundEngine();
})();
