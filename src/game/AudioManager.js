// Procedural audio: engine, skids, SFX, ambience and original chiptune-style
// music, all synthesized with the Web Audio API (no external files).

import { SaveManager } from './SaveManager.js';

class AudioManagerClass {
  constructor() {
    this.ctx = null;
    this.master = null;
    this.musicGain = null;
    this.sfxGain = null;
    this.engine = null;
    this.skid = null;
    this.ambience = null;
    this.music = null;
    this._noiseBuffer = null;
  }

  init() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') this.ctx.resume();
      return;
    }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    this.ctx = new AC();
    this.master = this.ctx.createGain();
    this.master.connect(this.ctx.destination);
    this.musicGain = this.ctx.createGain();
    this.musicGain.connect(this.master);
    this.sfxGain = this.ctx.createGain();
    this.sfxGain.connect(this.master);
    this.applyVolumes();

    // Shared white-noise buffer.
    const len = this.ctx.sampleRate * 2;
    this._noiseBuffer = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const d = this._noiseBuffer.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
  }

  applyVolumes() {
    if (!this.ctx) return;
    const s = SaveManager.settings;
    this.master.gain.value = s.masterVolume;
    this.musicGain.gain.value = s.musicVolume;
    this.sfxGain.gain.value = s.sfxVolume;
  }

  suspend() { if (this.ctx && this.ctx.state === 'running') this.ctx.suspend(); }
  resume() { if (this.ctx && this.ctx.state === 'suspended') this.ctx.resume(); }

  // ---------------------------------------------------------------- helpers

  _env(gainNode, t0, attack, peak, decay, sustain = 0) {
    const g = gainNode.gain;
    g.cancelScheduledValues(t0);
    g.setValueAtTime(0.0001, t0);
    g.exponentialRampToValueAtTime(Math.max(peak, 0.0001), t0 + attack);
    g.exponentialRampToValueAtTime(Math.max(sustain, 0.0001), t0 + attack + decay);
  }

  _osc(type, freq, t0, dur, peak = 0.2, freqEnd = null, dest = null) {
    if (!this.ctx) return;
    const o = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    o.type = type;
    o.frequency.setValueAtTime(freq, t0);
    if (freqEnd) o.frequency.exponentialRampToValueAtTime(Math.max(freqEnd, 1), t0 + dur);
    this._env(g, t0, 0.005, peak, dur - 0.005);
    o.connect(g);
    g.connect(dest || this.sfxGain);
    o.start(t0);
    o.stop(t0 + dur + 0.05);
  }

  _noise(t0, dur, peak = 0.2, filterFreq = 2000, type = 'lowpass', q = 1) {
    if (!this.ctx) return;
    const src = this.ctx.createBufferSource();
    src.buffer = this._noiseBuffer;
    src.loop = true;
    const f = this.ctx.createBiquadFilter();
    f.type = type;
    f.frequency.value = filterFreq;
    f.Q.value = q;
    const g = this.ctx.createGain();
    this._env(g, t0, 0.005, peak, dur - 0.005);
    src.connect(f); f.connect(g); g.connect(this.sfxGain);
    src.start(t0, Math.random());
    src.stop(t0 + dur + 0.05);
  }

  // ------------------------------------------------------------------- SFX

  sfx(name, opts = {}) {
    if (!this.ctx || this.ctx.state !== 'running') return;
    const t = this.ctx.currentTime + 0.001;
    const v = opts.volume ?? 1;
    switch (name) {
      case 'click': this._osc('square', 660, t, 0.06, 0.12 * v, 440); break;
      case 'hover': this._osc('sine', 880, t, 0.04, 0.05 * v); break;
      case 'back': this._osc('square', 330, t, 0.08, 0.1 * v, 220); break;
      case 'count': this._osc('square', 440, t, 0.16, 0.2 * v); break;
      case 'go':
        this._osc('square', 880, t, 0.5, 0.22 * v);
        this._osc('square', 1108, t, 0.5, 0.15 * v);
        break;
      case 'item':
        this._osc('sine', 523, t, 0.09, 0.16 * v);
        this._osc('sine', 784, t + 0.08, 0.09, 0.16 * v);
        this._osc('sine', 1046, t + 0.16, 0.14, 0.16 * v);
        break;
      case 'roulette': this._osc('square', 700 + Math.random() * 300, t, 0.03, 0.05 * v); break;
      case 'bolt': this._osc('sine', 1300 + (opts.pitch || 0) * 60, t, 0.1, 0.14 * v, 1900 + (opts.pitch || 0) * 60); break;
      case 'boost1':
        this._osc('sawtooth', 200, t, 0.4, 0.2 * v, 700);
        this._noise(t, 0.35, 0.12 * v, 3000, 'bandpass', 2);
        break;
      case 'boost2':
        this._osc('sawtooth', 180, t, 0.55, 0.25 * v, 900);
        this._noise(t, 0.5, 0.16 * v, 3500, 'bandpass', 2);
        break;
      case 'boost3':
        this._osc('sawtooth', 150, t, 0.75, 0.3 * v, 1200);
        this._osc('square', 300, t, 0.7, 0.12 * v, 1600);
        this._noise(t, 0.7, 0.2 * v, 4000, 'bandpass', 2);
        break;
      case 'driftTier': {
        const base = [520, 660, 880][opts.tier || 0] || 520;
        this._osc('square', base, t, 0.08, 0.14 * v);
        this._osc('square', base * 1.5, t + 0.07, 0.1, 0.14 * v);
        break;
      }
      case 'hit':
        this._noise(t, 0.25, 0.3 * v, 900, 'lowpass');
        this._osc('sine', 120, t, 0.25, 0.3 * v, 50);
        break;
      case 'spin':
        this._osc('sawtooth', 500, t, 0.45, 0.2 * v, 90);
        this._noise(t, 0.3, 0.15 * v, 1200, 'bandpass', 1.5);
        break;
      case 'shield': this._osc('sine', 700, t, 0.25, 0.18 * v, 1400); break;
      case 'shieldPop':
        this._osc('sine', 1200, t, 0.15, 0.2 * v, 300);
        this._noise(t, 0.12, 0.15 * v, 4000, 'highpass');
        break;
      case 'orb': this._osc('sawtooth', 300, t, 0.3, 0.2 * v, 1000); this._noise(t, 0.15, 0.1 * v, 2500, 'bandpass', 3); break;
      case 'rocket':
        this._noise(t, 0.8, 0.2 * v, 1800, 'bandpass', 1.2);
        this._osc('sawtooth', 140, t, 0.8, 0.15 * v, 400);
        break;
      case 'slime': this._osc('sine', 300, t, 0.2, 0.2 * v, 80); this._noise(t, 0.18, 0.1 * v, 500); break;
      case 'storm':
        this._noise(t, 0.9, 0.25 * v, 400, 'lowpass');
        this._osc('sine', 70, t, 0.9, 0.25 * v, 45);
        break;
      case 'phantom': this._osc('sine', 600, t, 0.5, 0.15 * v, 1800); this._osc('sine', 450, t + 0.1, 0.5, 0.1 * v, 1350); break;
      case 'magnet': this._osc('sawtooth', 220, t, 0.4, 0.12 * v, 440); break;
      case 'land': this._noise(t, 0.12, 0.18 * v, 600); break;
      case 'splash': this._noise(t, 0.35, 0.22 * v, 1200, 'bandpass', 0.8); break;
      case 'padBoost': this._osc('sawtooth', 260, t, 0.3, 0.18 * v, 780); break;
      case 'checkpoint': this._osc('sine', 987, t, 0.12, 0.1 * v); break;
      case 'lap':
        this._osc('square', 659, t, 0.12, 0.15 * v);
        this._osc('square', 880, t + 0.12, 0.2, 0.15 * v);
        break;
      case 'finalLap':
        [659, 659, 880, 1046].forEach((f, i) => this._osc('square', f, t + i * 0.11, 0.1, 0.15 * v));
        break;
      case 'finish':
        [523, 659, 784, 1046, 1318].forEach((f, i) => this._osc('square', f, t + i * 0.1, 0.25, 0.16 * v));
        this.sfx('cheer');
        break;
      case 'cheer': {
        // Crowd: layered filtered noise swells.
        for (let i = 0; i < 3; i++) {
          this._noise(t + i * 0.12, 1.4, 0.1 * v, 900 + i * 500, 'bandpass', 0.5);
        }
        break;
      }
      case 'eliminate': this._osc('sawtooth', 400, t, 0.6, 0.2 * v, 60); break;
      case 'wrongway': this._osc('square', 220, t, 0.15, 0.12 * v); this._osc('square', 208, t + 0.18, 0.15, 0.12 * v); break;
      case 'respawn': this._osc('sine', 400, t, 0.3, 0.12 * v, 800); break;
      case 'star': this._osc('sine', 1046, t, 0.12, 0.14 * v); this._osc('sine', 1568, t + 0.1, 0.18, 0.14 * v); break;
      default: break;
    }
  }

  // ----------------------------------------------------------------- engine

  startEngine() {
    if (!this.ctx || this.engine) return;
    const ctx = this.ctx;
    const out = ctx.createGain();
    out.gain.value = 0;
    out.connect(this.sfxGain);
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 900;
    filter.connect(out);
    const o1 = ctx.createOscillator(); o1.type = 'sawtooth'; o1.frequency.value = 60;
    const o2 = ctx.createOscillator(); o2.type = 'square'; o2.frequency.value = 31;
    const g1 = ctx.createGain(); g1.gain.value = 0.5;
    const g2 = ctx.createGain(); g2.gain.value = 0.35;
    o1.connect(g1); g1.connect(filter);
    o2.connect(g2); g2.connect(filter);
    o1.start(); o2.start();
    this.engine = { out, filter, o1, o2 };

    // Skid loop.
    const sg = ctx.createGain(); sg.gain.value = 0;
    const sf = ctx.createBiquadFilter(); sf.type = 'bandpass'; sf.frequency.value = 2400; sf.Q.value = 1.4;
    const src = ctx.createBufferSource(); src.buffer = this._noiseBuffer; src.loop = true;
    src.connect(sf); sf.connect(sg); sg.connect(this.sfxGain);
    src.start();
    this.skid = { src, gain: sg, filter: sf };
  }

  updateEngine(speedRatio, boosting, dt) {
    if (!this.engine || !this.ctx) return;
    const t = this.ctx.currentTime;
    const rpm = 0.15 + speedRatio * 0.85;
    const base = 55 + rpm * 140 + (boosting ? 40 : 0);
    this.engine.o1.frequency.setTargetAtTime(base, t, 0.05);
    this.engine.o2.frequency.setTargetAtTime(base * 0.5, t, 0.05);
    this.engine.filter.frequency.setTargetAtTime(600 + rpm * 1800, t, 0.08);
    this.engine.out.gain.setTargetAtTime(0.10 + rpm * 0.10 + (boosting ? 0.05 : 0), t, 0.1);
  }

  setSkid(amount) {
    if (!this.skid || !this.ctx) return;
    this.skid.gain.gain.setTargetAtTime(Math.min(amount, 1) * 0.14, this.ctx.currentTime, 0.05);
  }

  stopEngine() {
    if (!this.engine) return;
    try {
      this.engine.o1.stop(); this.engine.o2.stop();
      this.engine.out.disconnect();
      this.skid.src.stop(); this.skid.gain.disconnect();
    } catch (e) { /* already stopped */ }
    this.engine = null;
    this.skid = null;
  }

  // --------------------------------------------------------------- ambience

  startAmbience(type) {
    this.stopAmbience();
    if (!this.ctx) return;
    const ctx = this.ctx;
    const g = ctx.createGain(); g.gain.value = 0;
    g.connect(this.sfxGain);
    const f = ctx.createBiquadFilter();
    const src = ctx.createBufferSource(); src.buffer = this._noiseBuffer; src.loop = true;
    src.connect(f); f.connect(g);
    const lfo = ctx.createOscillator(); lfo.type = 'sine';
    const lfoGain = ctx.createGain();
    lfo.connect(lfoGain);
    if (type === 'waves') {
      f.type = 'lowpass'; f.frequency.value = 500;
      lfo.frequency.value = 0.13; lfoGain.gain.value = 0.02;
      lfoGain.connect(g.gain);
      g.gain.setTargetAtTime(0.035, ctx.currentTime, 1);
    } else if (type === 'wind') {
      f.type = 'bandpass'; f.frequency.value = 700; f.Q.value = 0.6;
      lfo.frequency.value = 0.21; lfoGain.gain.value = 200;
      lfoGain.connect(f.frequency);
      g.gain.setTargetAtTime(0.03, ctx.currentTime, 1);
    } else { // city hum
      f.type = 'lowpass'; f.frequency.value = 260;
      lfo.frequency.value = 0.4; lfoGain.gain.value = 0.008;
      lfoGain.connect(g.gain);
      g.gain.setTargetAtTime(0.025, ctx.currentTime, 1);
    }
    src.start(); lfo.start();
    this.ambience = { src, g, lfo };
  }

  stopAmbience() {
    if (!this.ambience) return;
    try { this.ambience.src.stop(); this.ambience.lfo.stop(); this.ambience.g.disconnect(); } catch (e) { /* ok */ }
    this.ambience = null;
  }

  // ------------------------------------------------------------------ music

  // Original arcade-style loops defined as simple step patterns.
  startMusic(theme = 'menu') {
    this.stopMusic();
    if (!this.ctx) return;
    const themes = {
      menu:   { bpm: 112, root: 0, bright: 0.7, prog: [0, -4, 5, 7], lead: [0, 4, 7, 12, 7, 4, 9, 7], hat: 2 },
      sunny:  { bpm: 128, root: 2, bright: 0.8, prog: [0, 5, -3, 7], lead: [0, 7, 4, 12, 9, 7, 4, 2], hat: 2 },
      neon:   { bpm: 138, root: -3, bright: 0.5, prog: [0, 0, -2, 3], lead: [0, 3, 7, 10, 12, 10, 7, 3], hat: 1 },
      frost:  { bpm: 120, root: 5, bright: 0.6, prog: [0, -4, -2, 3], lead: [0, 3, 7, 8, 7, 3, 2, 0], hat: 2 },
      results:{ bpm: 100, root: 0, bright: 0.9, prog: [0, 5, 7, 5], lead: [0, 4, 7, 12, 16, 12, 7, 4], hat: 4 }
    };
    const cfg = themes[theme] || themes.menu;
    const ctx = this.ctx;
    const stepDur = 60 / cfg.bpm / 4; // 16th notes
    const state = { step: 0, nextTime: ctx.currentTime + 0.1, timer: null, cfg, stepDur };

    const note = (semi) => 220 * Math.pow(2, (semi + cfg.root) / 12);

    const scheduleStep = (i, t) => {
      const bar = Math.floor(i / 16) % 4;
      const s16 = i % 16;
      const chord = cfg.prog[bar];
      // Kick on beats.
      if (s16 % 4 === 0) {
        this._osc('sine', 130, t, 0.12, 0.3, 40, this.musicGain);
      }
      // Hat.
      if (s16 % cfg.hat === 0) {
        const src = ctx.createBufferSource(); src.buffer = this._noiseBuffer; src.loop = true;
        const f = ctx.createBiquadFilter(); f.type = 'highpass'; f.frequency.value = 7000;
        const g = ctx.createGain();
        this._env(g, t, 0.002, 0.04, 0.03);
        src.connect(f); f.connect(g); g.connect(this.musicGain);
        src.start(t, Math.random()); src.stop(t + 0.08);
      }
      // Snare on 2 & 4.
      if (s16 === 4 || s16 === 12) {
        const src = ctx.createBufferSource(); src.buffer = this._noiseBuffer; src.loop = true;
        const f = ctx.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 1800;
        const g = ctx.createGain();
        this._env(g, t, 0.002, 0.09, 0.09);
        src.connect(f); f.connect(g); g.connect(this.musicGain);
        src.start(t, Math.random()); src.stop(t + 0.15);
      }
      // Bass on 8ths.
      if (s16 % 2 === 0) {
        const semi = chord - 12 + (s16 % 8 === 6 ? 7 : 0);
        this._osc('triangle', note(semi) / 2, t, stepDur * 1.8, 0.16, null, this.musicGain);
      }
      // Lead melody.
      const li = (i % 8);
      if (s16 % 2 === 0 && (Math.floor(i / 8) % 2 === 0 || s16 % 4 === 0)) {
        const semi = chord + cfg.lead[li];
        this._osc('square', note(semi), t, stepDur * 1.5, 0.05 * cfg.bright + 0.02, null, this.musicGain);
      }
      // Sparkle arpeggio every 4 bars.
      if (i % 64 >= 48 && s16 % 2 === 1) {
        const semi = chord + 12 + cfg.lead[(li + 2) % 8];
        this._osc('sine', note(semi), t, stepDur, 0.04, null, this.musicGain);
      }
    };

    state.timer = setInterval(() => {
      if (!this.ctx) return;
      while (state.nextTime < ctx.currentTime + 0.15) {
        scheduleStep(state.step, state.nextTime);
        state.nextTime += stepDur;
        state.step++;
      }
    }, 40);
    this.music = state;
  }

  stopMusic() {
    if (this.music) {
      clearInterval(this.music.timer);
      this.music = null;
    }
  }

  dispose() {
    this.stopMusic();
    this.stopEngine();
    this.stopAmbience();
  }
}

export const AudioManager = new AudioManagerClass();
