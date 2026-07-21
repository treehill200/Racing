// UIManager: main menu, play setup (mode/difficulty/track), racer select,
// kart customization, how-to, settings, credits and the pause menu.

import * as THREE from 'three';
import {
  RACERS, KART_BODIES, KART_COLORS, KART_WHEELS, KART_SPOILERS, KART_TRAILS,
  DIFFICULTIES, MODES, getRacer
} from '../characters/RacerData.js';
import { TRACKS } from '../tracks/TrackLoader.js';
import { SaveManager } from '../game/SaveManager.js';
import { AudioManager } from '../game/AudioManager.js';
import { KartPreview } from './KartPreview.js';
import { formatMs } from './HUD.js';

function h(html) {
  const div = document.createElement('div');
  div.innerHTML = html.trim();
  return div.firstElementChild;
}

export class UIManager {
  constructor(root, callbacks) {
    this.root = root;
    this.cb = callbacks;
    this.screens = {};
    this.backTarget = 'menu';
    this.preview = null;

    this.starsPill = h(`<div class="stars-pill" style="display:none">★ 0</div>`);
    root.appendChild(this.starsPill);

    this._buildMenu();
    this._buildSetup();
    this._buildRacers();
    this._buildCustomize();
    this._buildHowTo();
    this._buildSettings();
    this._buildCredits();
    this._buildPause();

    // Button click/hover sounds (delegated).
    root.addEventListener('click', (e) => {
      if (e.target.closest('.tt-btn, .tt-card, .chip, .seg button, .toggle')) AudioManager.sfx('click');
    });
    root.addEventListener('mouseover', (e) => {
      if (e.target.closest('.tt-btn, .tt-card, .chip')) AudioManager.sfx('hover');
    });
  }

  _screen(id, inner) {
    const el = h(`<div class="screen" id="screen-${id}"></div>`);
    el.appendChild(inner);
    this.root.appendChild(el);
    this.screens[id] = el;
    return el;
  }

  refreshStars() {
    this.starsPill.textContent = `★ ${SaveManager.progress.stars}`;
  }

  showScreen(name) {
    for (const key in this.screens) this.screens[key].classList.toggle('visible', key === name);
    this.starsPill.style.display = name ? 'block' : 'none';
    this.refreshStars();
    if (name === 'customize') {
      this._refreshCustomize();
      this.preview.start();
    } else if (this.preview) {
      this.preview.stop();
    }
    if (name === 'setup') this._refreshSetup();
    if (name === 'racers') this._refreshRacers();
    if (name === 'settings') this._refreshSettings();
  }

  hideAll() { this.showScreen(null); }

  // ------------------------------------------------------------ main menu

  _buildMenu() {
    const inner = h(`<div style="text-align:center">
      <div class="tt-logo">
        <span class="line1">Turbo</span>
        <span class="line2">Trails</span>
        <span class="tag">Drift · Boost · Win</span>
      </div>
      <button class="tt-btn" data-nav="setup">▶ Play</button>
      <button class="tt-btn secondary" data-nav="racers">Racer Select</button>
      <button class="tt-btn secondary" data-nav="customize">Kart Customization</button>
      <button class="tt-btn tertiary" data-nav="howto">How to Play</button>
      <button class="tt-btn tertiary" data-nav="settings">Settings</button>
      <button class="tt-btn ghost" data-nav="credits">Credits</button>
    </div>`);
    inner.querySelectorAll('[data-nav]').forEach(btn => {
      btn.addEventListener('click', () => {
        AudioManager.init();
        this.backTarget = 'menu';
        this.showScreen(btn.dataset.nav);
      });
    });
    this._screen('menu', inner);
  }

  // ---------------------------------------------------------------- setup

  _buildSetup() {
    const inner = h(`<div class="panel" style="text-align:center">
      <h2>Race Setup</h2>
      <h3>Mode</h3>
      <div class="chip-row mode-row" style="justify-content:center"></div>
      <div class="mode-desc" style="font-size:13px;opacity:0.8;min-height:18px;margin-bottom:6px"></div>
      <h3>Difficulty</h3>
      <div class="chip-row diff-row" style="justify-content:center"></div>
      <h3>Track</h3>
      <div class="card-grid track-grid" style="grid-template-columns:repeat(auto-fit,minmax(180px,1fr))"></div>
      <div class="setup-summary" style="margin:12px 0;font-size:14px;color:#9df1ff"></div>
      <div class="row">
        <button class="tt-btn small" data-act="start">🏁 Start Race</button>
        <button class="tt-btn small secondary" data-act="racer">Racer</button>
        <button class="tt-btn small secondary" data-act="kart">Kart</button>
        <button class="tt-btn small ghost" data-act="back">Back</button>
      </div>
    </div>`);

    inner.querySelector('[data-act=start]').addEventListener('click', () => this._startRace());
    inner.querySelector('[data-act=racer]').addEventListener('click', () => { this.backTarget = 'setup'; this.showScreen('racers'); });
    inner.querySelector('[data-act=kart]').addEventListener('click', () => { this.backTarget = 'setup'; this.showScreen('customize'); });
    inner.querySelector('[data-act=back]').addEventListener('click', () => { this.backTarget = 'menu'; this.showScreen('menu'); });
    this._screen('setup', inner);
  }

  _refreshSetup() {
    const sel = SaveManager.selection;
    const el = this.screens.setup;
    const modeRow = el.querySelector('.mode-row');
    modeRow.innerHTML = '';
    for (const mode of MODES) {
      const chip = h(`<div class="chip ${sel.mode === mode.id ? 'selected' : ''}">${mode.name}</div>`);
      chip.addEventListener('click', () => { sel.mode = mode.id; SaveManager.save(); this._refreshSetup(); });
      modeRow.appendChild(chip);
    }
    el.querySelector('.mode-desc').textContent = MODES.find(m => m.id === sel.mode)?.desc || '';

    const diffRow = el.querySelector('.diff-row');
    diffRow.innerHTML = '';
    for (const diff of DIFFICULTIES) {
      const locked = !SaveManager.isUnlocked(diff);
      const chip = h(`<div class="chip ${sel.difficulty === diff.id ? 'selected' : ''} ${locked ? 'locked' : ''}">${diff.name}${locked ? ` 🔒${diff.stars}★` : ''}</div>`);
      if (!locked) chip.addEventListener('click', () => { sel.difficulty = diff.id; SaveManager.save(); this._refreshSetup(); });
      diffRow.appendChild(chip);
    }

    const grid = el.querySelector('.track-grid');
    grid.innerHTML = '';
    for (const track of TRACKS) {
      const best = SaveManager.records.bestLaps[track.id];
      const card = h(`<div class="tt-card track-card ${sel.track === track.id ? 'selected' : ''}">
        <canvas width="200" height="130"></canvas>
        <div class="tname">${track.name}</div>
        <div class="tsub">${track.subtitle}</div>
        <div class="trecord">${best ? 'Best lap ' + formatMs(best) : 'No record yet'}</div>
      </div>`);
      this._drawTrackPreview(card.querySelector('canvas'), track);
      card.addEventListener('click', () => { sel.track = track.id; SaveManager.save(); this._refreshSetup(); });
      grid.appendChild(card);
    }

    const racer = getRacer(sel.racer);
    el.querySelector('.setup-summary').textContent =
      `Racing as ${racer.name} · ${KART_BODIES.find(b => b.id === sel.kart.body)?.name || 'Classic'} kart`;
  }

  _drawTrackPreview(canvas, def) {
    const pts = def.points.map(p => new THREE.Vector3(p[0], 0, p[1]));
    const curve = new THREE.CatmullRomCurve3(pts, true, 'centripetal', 0.5);
    const samples = curve.getPoints(160);
    let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
    for (const p of samples) {
      minX = Math.min(minX, p.x); maxX = Math.max(maxX, p.x);
      minZ = Math.min(minZ, p.z); maxZ = Math.max(maxZ, p.z);
    }
    const scale = Math.min(170 / (maxX - minX), 100 / (maxZ - minZ));
    const ox = (200 - (maxX - minX) * scale) / 2 - minX * scale;
    const oz = (130 - (maxZ - minZ) * scale) / 2 - minZ * scale;
    const ctx = canvas.getContext('2d');
    ctx.clearRect(0, 0, 200, 130);
    ctx.lineJoin = 'round';
    ctx.strokeStyle = 'rgba(0,0,0,0.6)';
    ctx.lineWidth = 9;
    ctx.beginPath();
    samples.forEach((p, i) => {
      const x = p.x * scale + ox, y = p.z * scale + oz;
      i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y);
    });
    ctx.closePath();
    ctx.stroke();
    ctx.strokeStyle = def.id === 'neon' ? '#00e5ff' : def.id === 'frost' ? '#90caf9' : '#ffd180';
    ctx.lineWidth = 5;
    ctx.stroke();
    // Start dot.
    ctx.fillStyle = '#ffd740';
    ctx.beginPath();
    ctx.arc(samples[0].x * scale + ox, samples[0].z * scale + oz, 5, 0, Math.PI * 2);
    ctx.fill();
  }

  _startRace() {
    const sel = SaveManager.selection;
    const colorDef = KART_COLORS.find(c => c.id === sel.kart.color) || KART_COLORS[0];
    this.cb.startRace({
      mode: sel.mode,
      difficulty: DIFFICULTIES.find(d => d.id === sel.difficulty) || DIFFICULTIES[1],
      trackId: sel.track,
      racerId: sel.racer,
      kartConfig: { ...sel.kart, colorHex: colorDef.hex }
    });
  }

  // --------------------------------------------------------------- racers

  _buildRacers() {
    const inner = h(`<div class="panel">
      <h2>Choose Your Racer</h2>
      <div class="racer-layout">
        <div class="card-grid racer-grid" style="max-width:460px;grid-template-columns:repeat(4,1fr)"></div>
        <div class="racer-info">
          <div class="rname"></div>
          <div class="rtag"></div>
          <div class="rdesc"></div>
          <div class="rstats"></div>
        </div>
      </div>
      <div class="row" style="margin-top:14px">
        <button class="tt-btn small" data-act="ok">Confirm</button>
      </div>
    </div>`);
    inner.querySelector('[data-act=ok]').addEventListener('click', () => this.showScreen(this.backTarget));
    this._screen('racers', inner);
  }

  _refreshRacers() {
    const el = this.screens.racers;
    const sel = SaveManager.selection;
    const grid = el.querySelector('.racer-grid');
    grid.innerHTML = '';
    for (const racer of RACERS) {
      const hex = '#' + racer.color.toString(16).padStart(6, '0');
      const card = h(`<div class="tt-card ${sel.racer === racer.id ? 'selected' : ''}">
        <div class="swatch" style="background:${hex}"></div>
        <div class="name">${racer.name}</div>
      </div>`);
      card.addEventListener('click', () => {
        sel.racer = racer.id;
        SaveManager.save();
        this._refreshRacers();
      });
      grid.appendChild(card);
    }
    const racer = getRacer(sel.racer);
    el.querySelector('.rname').textContent = racer.name;
    el.querySelector('.rtag').textContent = racer.tagline;
    el.querySelector('.rdesc').textContent = racer.desc;
    const stats = el.querySelector('.rstats');
    stats.innerHTML = '';
    for (const [label, key] of [['Speed', 'speed'], ['Acceleration', 'accel'], ['Handling', 'handling'], ['Weight', 'weight']]) {
      stats.appendChild(h(`<div class="stat-row">
        <span class="label">${label}</span>
        <div class="stat-bar"><div class="fill" style="width:${racer.stats[key] * 20}%"></div></div>
      </div>`));
    }
  }

  // ------------------------------------------------------------ customize

  _buildCustomize() {
    const inner = h(`<div class="panel">
      <h2>Kart Customization</h2>
      <div class="custom-layout">
        <canvas id="kart-preview-canvas" width="320" height="300"></canvas>
        <div class="custom-opts">
          <h3>Body</h3><div class="chip-row" data-kind="body"></div>
          <h3>Color</h3><div class="chip-row" data-kind="color"></div>
          <h3>Wheels</h3><div class="chip-row" data-kind="wheel"></div>
          <h3>Spoiler</h3><div class="chip-row" data-kind="spoiler"></div>
          <h3>Boost Trail</h3><div class="chip-row" data-kind="trail"></div>
        </div>
      </div>
      <div class="row" style="margin-top:12px">
        <button class="tt-btn small" data-act="ok">Confirm</button>
      </div>
    </div>`);
    inner.querySelector('[data-act=ok]').addEventListener('click', () => this.showScreen(this.backTarget));
    this._screen('customize', inner);
    this.preview = new KartPreview(inner.querySelector('#kart-preview-canvas'));
  }

  _refreshCustomize() {
    const el = this.screens.customize;
    const sel = SaveManager.selection;
    const sets = {
      body: KART_BODIES, color: KART_COLORS, wheel: KART_WHEELS,
      spoiler: KART_SPOILERS, trail: KART_TRAILS
    };
    for (const kind in sets) {
      const row = el.querySelector(`[data-kind="${kind}"]`);
      row.innerHTML = '';
      for (const opt of sets[kind]) {
        const locked = !SaveManager.isUnlocked(opt);
        const isSel = sel.kart[kind] === opt.id;
        const dot = kind === 'color' || opt.hex !== undefined
          ? `<span class="dot" style="background:#${(opt.hex ?? 0xffffff).toString(16).padStart(6, '0')}"></span>` : '';
        const chip = h(`<div class="chip ${isSel ? 'selected' : ''} ${locked ? 'locked' : ''}" title="${opt.desc || ''}">${dot}${opt.name}${locked ? ` 🔒${opt.stars}★` : ''}</div>`);
        if (!locked) {
          chip.addEventListener('click', () => {
            sel.kart[kind] = opt.id;
            SaveManager.save();
            this._refreshCustomize();
          });
        }
        row.appendChild(chip);
      }
    }
    this.preview.setKart(sel.racer, sel.kart);
  }

  // ----------------------------------------------------------------- misc

  _buildHowTo() {
    const inner = h(`<div class="panel">
      <h2>How to Play</h2>
      <div class="keys-grid">
        <span><kbd>W</kbd> / <kbd>↑</kbd></span><span>Accelerate</span>
        <span><kbd>S</kbd> / <kbd>↓</kbd></span><span>Brake / reverse</span>
        <span><kbd>A</kbd> <kbd>D</kbd> / <kbd>←</kbd> <kbd>→</kbd></span><span>Steer</span>
        <span><kbd>Shift</kbd></span><span>Drift (hold while turning)</span>
        <span><kbd>Space</kbd></span><span>Use power-up</span>
        <span><kbd>V</kbd></span><span>Look behind (hides the rear-view mirror)</span>
        <span><kbd>R</kbd></span><span>Respawn at last checkpoint</span>
        <span><kbd>Esc</kbd></span><span>Pause</span>
      </div>
      <h3>Drifting</h3>
      <p style="font-size:14px;line-height:1.6;max-width:520px">
        Hold <kbd>Shift</kbd> while turning to slide. Keep the drift going to charge
        <b style="color:#40c4ff">blue</b> → <b style="color:#ffab40">orange</b> →
        <b style="color:#e040fb">purple</b> sparks, then release Shift for a boost.
        Longer drifts mean bigger boosts!</p>
      <h3>Tips</h3>
      <p style="font-size:14px;line-height:1.6;max-width:520px">
        Grab <b style="color:#ffe24d">⚡ energy bolts</b> to raise your top speed (max 10 — you drop
        some when hit). Drive through item capsules for power-ups. Follow rivals closely to
        draft, and look for glowing boost pads and sneaky shortcuts. A gamepad works too!</p>
      <div class="row"><button class="tt-btn small" data-act="back">Back</button></div>
    </div>`);
    inner.querySelector('[data-act=back]').addEventListener('click', () => this.showScreen('menu'));
    this._screen('howto', inner);
  }

  _buildSettings() {
    const inner = h(`<div class="panel">
      <h2>Settings</h2>
      <div class="settings-body"></div>
      <div class="row" style="margin-top:14px">
        <button class="tt-btn small" data-act="back">Back</button>
        <button class="tt-btn small ghost" data-act="reset">Reset Save Data</button>
      </div>
    </div>`);
    inner.querySelector('[data-act=back]').addEventListener('click', () => this.showScreen(this.backTarget === 'pause' ? 'menu' : this.backTarget));
    inner.querySelector('[data-act=reset]').addEventListener('click', () => {
      if (confirm('Reset all progress, records and settings?')) {
        SaveManager.resetAll();
        this._refreshSettings();
        this.refreshStars();
      }
    });
    this._screen('settings', inner);
  }

  _refreshSettings() {
    const body = this.screens.settings.querySelector('.settings-body');
    const s = SaveManager.settings;
    body.innerHTML = '';

    const seg = (label, key, options) => {
      const row = h(`<div class="setting-row"><label>${label}</label><div class="seg"></div></div>`);
      const segEl = row.querySelector('.seg');
      for (const opt of options) {
        const btn = h(`<button class="${s[key] === opt ? 'on' : ''}">${opt}</button>`);
        btn.addEventListener('click', () => {
          s[key] = opt;
          SaveManager.save();
          this._refreshSettings();
          this.cb.settingsChanged();
        });
        segEl.appendChild(btn);
      }
      body.appendChild(row);
    };
    const slider = (label, key, min, max, step) => {
      const row = h(`<div class="setting-row"><label>${label}</label>
        <input type="range" min="${min}" max="${max}" step="${step}" value="${s[key]}"></div>`);
      row.querySelector('input').addEventListener('input', (e) => {
        s[key] = parseFloat(e.target.value);
        SaveManager.save();
        this.cb.settingsChanged();
      });
      body.appendChild(row);
    };
    const toggle = (label, key) => {
      const row = h(`<div class="setting-row"><label>${label}</label><div class="toggle ${s[key] ? 'on' : ''}"></div></div>`);
      row.querySelector('.toggle').addEventListener('click', (e) => {
        s[key] = !s[key];
        e.target.classList.toggle('on', s[key]);
        SaveManager.save();
        this.cb.settingsChanged();
      });
      body.appendChild(row);
    };

    seg('Graphics quality', 'quality', ['low', 'medium', 'high']);
    slider('Resolution scale', 'resolutionScale', 0.5, 1, 0.05);
    seg('Shadow quality', 'shadows', ['off', 'low', 'medium', 'high']);
    toggle('Camera shake', 'cameraShake');
    toggle('Speed lines', 'speedLines');
    toggle('Rear-view mirror', 'rearView');
    slider('Master volume', 'masterVolume', 0, 1, 0.05);
    slider('Music volume', 'musicVolume', 0, 1, 0.05);
    slider('Sound effects', 'sfxVolume', 0, 1, 0.05);

    const fsRow = h(`<div class="setting-row"><label>Fullscreen</label><button class="tt-btn small secondary" style="margin:0">Toggle</button></div>`);
    fsRow.querySelector('button').addEventListener('click', () => {
      if (document.fullscreenElement) document.exitFullscreen();
      else document.documentElement.requestFullscreen().catch(() => {});
    });
    body.appendChild(fsRow);
  }

  _buildCredits() {
    const inner = h(`<div class="panel" style="text-align:center;max-width:520px">
      <h2>Credits</h2>
      <p style="line-height:1.9;font-size:15px">
        <b>Turbo Trails</b> — an original arcade kart racer.<br><br>
        Game design, code, art direction & audio synthesis<br>
        crafted with Three.js and the Web Audio API.<br><br>
        All characters, tracks, music and assets are original creations.<br>
        No engines were harmed in the making of this game. 🏁
      </p>
      <div class="row"><button class="tt-btn small" data-act="back">Back</button></div>
    </div>`);
    inner.querySelector('[data-act=back]').addEventListener('click', () => this.showScreen('menu'));
    this._screen('credits', inner);
  }

  // ---------------------------------------------------------------- pause

  _buildPause() {
    this.pauseEl = h(`<div id="pause-menu">
      <div class="panel" style="text-align:center;min-width:300px">
        <h2>Paused</h2>
        <button class="tt-btn" data-act="resume">Resume</button>
        <button class="tt-btn secondary" data-act="restart">Restart Race</button>
        <button class="tt-btn ghost" data-act="quit">Main Menu</button>
      </div>
    </div>`);
    this.root.appendChild(this.pauseEl);
    this.pauseEl.querySelector('[data-act=resume]').addEventListener('click', () => this.cb.resume());
    this.pauseEl.querySelector('[data-act=restart]').addEventListener('click', () => this.cb.restart());
    this.pauseEl.querySelector('[data-act=quit]').addEventListener('click', () => this.cb.quitToMenu());
  }

  showPause() { this.pauseEl.classList.add('visible'); }
  hidePause() { this.pauseEl.classList.remove('visible'); }

  dispose() {
    if (this.preview) this.preview.dispose();
  }
}
