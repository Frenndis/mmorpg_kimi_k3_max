// Procedural audio: generative ambient music per zone + synthesized SFX.
// Everything is Web Audio oscillators/noise — zero asset files.

class AudioEngine {
  constructor() {
    this.ctx = null;
    this.master = null;
    this.musicGain = null;
    this.sfxGain = null;
    this.musicTimer = null;
    this.currentZone = null;
    this.enabled = true;
    this._combatUntil = 0;
  }

  init() {
    if (this.ctx) return;
    const AC = window.AudioContext || window.webkitAudioContext;
    this.ctx = new AC();
    this.master = this.ctx.createGain();
    this.master.gain.value = 0.7;
    this.master.connect(this.ctx.destination);
    this.musicGain = this.ctx.createGain();
    this.musicGain.gain.value = 0.35;
    this.musicGain.connect(this.master);
    this.sfxGain = this.ctx.createGain();
    this.sfxGain.gain.value = 0.9;
    this.sfxGain.connect(this.master);
    // Shared gentle reverb-ish delay for space.
    this.delay = this.ctx.createDelay(0.5);
    this.delay.delayTime.value = 0.22;
    this.delayFb = this.ctx.createGain();
    this.delayFb.gain.value = 0.25;
    this.delayWet = this.ctx.createGain();
    this.delayWet.gain.value = 0.18;
    this.delay.connect(this.delayFb).connect(this.delay);
    this.delay.connect(this.delayWet).connect(this.master);
  }

  resume() {
    this.init();
    if (this.ctx.state === 'suspended') this.ctx.resume();
  }

  // ---------- Music ----------
  // Generative: slow pad chords + occasional pentatonic pluck, seeded per zone.
  setZone(zone) {
    if (zone === this.currentZone) return;
    this.currentZone = zone;
    if (this.musicTimer) clearInterval(this.musicTimer);
    if (!zone) return;
    const configs = {
      vale: {
        root: 220, // A3
        chords: [[0, 4, 7, 11], [-3, 0, 4, 7], [-7, -3, 0, 4], [-5, 0, 4, 9]],
        scale: [0, 2, 4, 7, 9, 12, 14],
        tempo: 4200, brightness: 0.5, pluckChance: 0.55,
      },
      emberwild: {
        root: 196, // G3
        chords: [[0, 3, 7, 10], [-4, 0, 3, 7], [-2, 2, 5, 8], [0, 3, 7, 10]],
        scale: [0, 3, 5, 7, 10, 12, 15],
        tempo: 5000, brightness: 0.32, pluckChance: 0.4,
      },
      town: {
        root: 262, // C4
        chords: [[0, 4, 7, 11], [5, 9, 12, 16], [-5, 0, 4, 7], [0, 4, 7, 11]],
        scale: [0, 2, 4, 7, 9, 12, 14],
        tempo: 3800, brightness: 0.6, pluckChance: 0.7,
      },
    };
    const cfg = configs[zone] || configs.vale;
    let chordIdx = 0;
    const tick = () => {
      if (!this.enabled || !this.ctx || this.ctx.state !== 'running') return;
      const inCombat = performance.now() < this._combatUntil;
      this._pad(cfg, cfg.chords[chordIdx % cfg.chords.length], inCombat);
      chordIdx += inCombat ? 1 : (Math.random() < 0.5 ? 1 : 0);
      if (Math.random() < cfg.pluckChance) this._pluck(cfg);
      if (inCombat && Math.random() < 0.6) this._drum();
    };
    tick();
    this.musicTimer = setInterval(tick, cfg.tempo);
  }

  combatPulse() {
    this._combatUntil = performance.now() + 6000;
  }

  _pad(cfg, chord, tense) {
    const t = this.ctx.currentTime;
    const dur = tense ? 3.2 : 5.5;
    for (const semi of chord) {
      const freq = cfg.root * Math.pow(2, semi / 12) * (tense ? 0.5 : 1);
      const osc = this.ctx.createOscillator();
      osc.type = tense ? 'sawtooth' : 'triangle';
      osc.frequency.value = freq;
      osc.detune.value = (Math.random() - 0.5) * 8;
      const g = this.ctx.createGain();
      const vol = 0.05 * (tense ? 1.3 : 1);
      g.gain.setValueAtTime(0, t);
      g.gain.linearRampToValueAtTime(vol, t + dur * 0.3);
      g.gain.linearRampToValueAtTime(0, t + dur);
      const f = this.ctx.createBiquadFilter();
      f.type = 'lowpass';
      f.frequency.value = 400 + 1400 * cfg.brightness * (tense ? 1.5 : 1);
      osc.connect(f).connect(g).connect(this.musicGain);
      g.connect(this.delay);
      osc.start(t);
      osc.stop(t + dur + 0.1);
    }
  }

  _pluck(cfg) {
    const t = this.ctx.currentTime;
    const semi = cfg.scale[Math.floor(Math.random() * cfg.scale.length)];
    const freq = cfg.root * 2 * Math.pow(2, semi / 12);
    const osc = this.ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.value = freq;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.08, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 1.6);
    osc.connect(g).connect(this.musicGain);
    g.connect(this.delay);
    osc.start(t);
    osc.stop(t + 1.7);
  }

  _drum() {
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    osc.frequency.setValueAtTime(90, t);
    osc.frequency.exponentialRampToValueAtTime(45, t + 0.15);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.16, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.3);
    osc.connect(g).connect(this.musicGain);
    osc.start(t);
    osc.stop(t + 0.35);
  }

  sfx_bell() {
    // Abbey bell: inharmonic partials with long decay.
    const t = this.ctx.currentTime;
    [0.5, 1.0, 1.19, 1.56, 2.01].forEach((ratio, i) => {
      const osc = this.ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.value = 220 * ratio;
      const g = this.ctx.createGain();
      const vol = i === 0 ? 0.06 : i === 1 ? 0.14 : 0.06 / i;
      g.gain.setValueAtTime(0, t);
      g.gain.linearRampToValueAtTime(vol, t + 0.01);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 3.5 - i * 0.4);
      osc.connect(g).connect(this.sfxGain);
      g.connect(this.delay);
      osc.start(t);
      osc.stop(t + 3.6);
    });
  }

  sfx_bird() {
    const t = this.ctx.currentTime;
    const base = 2200 + Math.random() * 1200;
    for (let i = 0; i < 2 + Math.floor(Math.random() * 3); i++) {
      const t0 = t + i * (0.12 + Math.random() * 0.08);
      const osc = this.ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(base * (1 + Math.random() * 0.2), t0);
      osc.frequency.exponentialRampToValueAtTime(base * 0.7, t0 + 0.08);
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0, t0);
      g.gain.linearRampToValueAtTime(0.035, t0 + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.1);
      osc.connect(g).connect(this.sfxGain);
      osc.start(t0);
      osc.stop(t0 + 0.15);
    }
  }

  // ---------- SFX ----------
  _env(node, vol, attack, decay) {
    const t = this.ctx.currentTime;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(vol, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + attack + decay);
    node.connect(g).connect(this.sfxGain);
    return { g, t };
  }

  _osc(type, f0, f1, dur) {
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    osc.type = type;
    osc.frequency.setValueAtTime(f0, t);
    if (f1) osc.frequency.exponentialRampToValueAtTime(f1, t + dur);
    osc.start(t);
    osc.stop(t + dur + 0.05);
    return osc;
  }

  _noise(dur) {
    const t = this.ctx.currentTime;
    const len = Math.floor(this.ctx.sampleRate * dur);
    const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    src.start(t);
    return src;
  }

  play(name) {
    if (!this.ctx || this.ctx.state !== 'running' || !this.enabled) return;
    const fn = this[`sfx_${name}`];
    if (fn) fn.call(this);
  }

  sfx_swing() {
    const n = this._noise(0.12);
    const f = this.ctx.createBiquadFilter();
    f.type = 'bandpass';
    f.frequency.setValueAtTime(600, this.ctx.currentTime);
    f.frequency.exponentialRampToValueAtTime(2400, this.ctx.currentTime + 0.12);
    n.disconnect?.();
    n.connect(f);
    this._env(f, 0.18, 0.01, 0.12);
  }

  sfx_hit() {
    this._env(this._osc('square', 180, 60, 0.1), 0.22, 0.005, 0.12);
    this._env(this._noise(0.08), 0.12, 0.005, 0.08);
  }

  sfx_crit() {
    this._env(this._osc('square', 300, 80, 0.15), 0.3, 0.005, 0.18);
    this._env(this._osc('sawtooth', 900, 200, 0.1), 0.15, 0.005, 0.12);
  }

  sfx_land() {
    // Boots on dirt: a quiet low thump, no ring.
    const n = this._noise(0.08);
    const f = this.ctx.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.value = 240;
    n.disconnect?.();
    n.connect(f);
    this._env(f, 0.12, 0.004, 0.08);
    this._env(this._osc('sine', 120, 55, 0.07), 0.09, 0.004, 0.08);
  }

  sfx_interrupt() {
    // Spell fizzles out: a fast downward slide with a dusting of noise.
    this._env(this._osc('sawtooth', 720, 150, 0.15), 0.12, 0.005, 0.16);
    this._env(this._noise(0.12), 0.06, 0.005, 0.12);
  }

  sfx_fire() {
    this._env(this._noise(0.4), 0.15, 0.02, 0.4);
    this._env(this._osc('sawtooth', 200, 900, 0.3), 0.1, 0.02, 0.35);
  }

  sfx_frost() {
    this._env(this._osc('sine', 1200, 300, 0.3), 0.14, 0.01, 0.3);
    this._env(this._osc('sine', 1800, 500, 0.2), 0.08, 0.01, 0.2);
  }

  sfx_holy() {
    this._env(this._osc('sine', 660, 880, 0.4), 0.12, 0.05, 0.5);
    this._env(this._osc('sine', 990, 1320, 0.5), 0.07, 0.08, 0.55);
  }

  sfx_shadow() {
    this._env(this._osc('sawtooth', 220, 110, 0.4), 0.14, 0.03, 0.4);
    this._env(this._osc('sine', 110, 55, 0.5), 0.12, 0.03, 0.5);
  }

  sfx_heal() {
    [523, 659, 784].forEach((f, i) => {
      const t0 = this.ctx.currentTime + i * 0.07;
      const osc = this.ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.value = f;
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0, t0);
      g.gain.linearRampToValueAtTime(0.1, t0 + 0.03);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.5);
      osc.connect(g).connect(this.sfxGain);
      osc.start(t0);
      osc.stop(t0 + 0.6);
    });
  }

  sfx_loot() {
    this._env(this._osc('sine', 700, 1100, 0.12), 0.12, 0.01, 0.15);
  }

  sfx_coin() {
    this._env(this._osc('square', 1800, 1400, 0.06), 0.08, 0.005, 0.08);
    this._env(this._osc('square', 2400, 2000, 0.08), 0.06, 0.01, 0.1);
  }

  sfx_ding() {
    [523, 659, 784, 1047].forEach((f, i) => {
      const t0 = this.ctx.currentTime + i * 0.12;
      const osc = this.ctx.createOscillator();
      osc.type = 'triangle';
      osc.frequency.value = f;
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0, t0);
      g.gain.linearRampToValueAtTime(0.2, t0 + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + 1.2);
      osc.connect(g).connect(this.sfxGain);
      g.connect(this.delay);
      osc.start(t0);
      osc.stop(t0 + 1.3);
    });
  }

  sfx_quest() {
    this._env(this._osc('triangle', 392, 392, 0.15), 0.14, 0.01, 0.2);
    this._env(this._osc('triangle', 523, 523, 0.3), 0.14, 0.12, 0.35);
  }

  sfx_questComplete() {
    [392, 523, 659, 784].forEach((f, i) => {
      const t0 = this.ctx.currentTime + i * 0.09;
      const osc = this.ctx.createOscillator();
      osc.type = 'triangle';
      osc.frequency.value = f;
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0, t0);
      g.gain.linearRampToValueAtTime(0.16, t0 + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.7);
      osc.connect(g).connect(this.sfxGain);
      osc.start(t0);
      osc.stop(t0 + 0.8);
    });
  }

  sfx_death() {
    this._env(this._osc('sawtooth', 200, 40, 1.0), 0.2, 0.02, 1.0);
  }

  sfx_aggro() {
    this._env(this._osc('square', 150, 220, 0.12), 0.14, 0.01, 0.14);
  }

  sfx_click() {
    this._env(this._osc('square', 900, 700, 0.03), 0.06, 0.005, 0.04);
  }

  sfx_eat() {
    this._env(this._noise(0.15), 0.1, 0.02, 0.15);
  }

  sfx_levelup() { this.sfx_ding(); }

  sfx_charge() {
    this._env(this._noise(0.3), 0.16, 0.02, 0.3);
    this._env(this._osc('sawtooth', 100, 300, 0.25), 0.12, 0.02, 0.25);
  }

  sfx_blink() {
    this._env(this._osc('sine', 400, 1600, 0.2), 0.14, 0.01, 0.2);
  }
}

export const audio = new AudioEngine();
