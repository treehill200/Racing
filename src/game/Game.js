// Game: renderer, single animation loop, attract-mode menu background,
// race lifecycle, chase camera (shake/zoom/look-back), HUD + UI wiring,
// audio hookup, quality settings and clean world disposal.

import * as THREE from 'three';
import { Track } from '../tracks/Track.js';
import { getTrackDef, TRACKS } from '../tracks/TrackLoader.js';
import { RaceManager } from './RaceManager.js';
import { InputManager } from './InputManager.js';
import { AudioManager } from './AudioManager.js';
import { SaveManager } from './SaveManager.js';
import { ParticleManager } from '../effects/ParticleManager.js';
import { UIManager } from '../ui/MainMenu.js';
import { HUD } from '../ui/HUD.js';
import { ResultsScreen } from '../ui/ResultsScreen.js';
import { DIFFICULTIES } from '../characters/RacerData.js';

const TMP = new THREE.Vector3();
const TMP2 = new THREE.Vector3();

export class Game {
  constructor(canvas, uiRoot) {
    this.canvas = canvas;
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;

    this.camera = new THREE.PerspectiveCamera(68, 1, 0.1, 1500);
    this.input = new InputManager();
    this.hud = new HUD(uiRoot);
    this.ui = new UIManager(uiRoot, {
      startRace: (cfg) => this.startRace(cfg),
      resume: () => this.setPaused(false),
      restart: () => { this.setPaused(false); this.startRace(this.raceConfig); },
      quitToMenu: () => this.quitToMenu(),
      settingsChanged: () => this.applySettings()
    });
    this.results = new ResultsScreen(uiRoot, {
      again: () => this.startRace(this.raceConfig),
      next: () => {
        const idx = TRACKS.findIndex(t => t.id === this.raceConfig.trackId);
        const next = TRACKS[(idx + 1) % TRACKS.length];
        SaveManager.selection.track = next.id;
        SaveManager.save();
        this.startRace({ ...this.raceConfig, trackId: next.id });
      },
      racer: () => { this.quitToMenu(); this.ui.backTarget = 'setup'; this.ui.showScreen('racers'); },
      menu: () => this.quitToMenu()
    });

    this.state = 'menu';
    this.paused = false;
    this.world = null;          // { scene, track, particles, race, trackDef }
    this.raceConfig = null;

    // Camera dynamics.
    this.camPos = new THREE.Vector3(0, 10, -20);
    this.shakePower = 0;
    this.fovKick = 0;
    this.camRoll = 0;

    // Rear-view mirror camera (rendered as a small inset during races).
    this.mirrorCamera = new THREE.PerspectiveCamera(80, 3, 0.1, 400);

    this._clockLast = performance.now();
    this._running = true;
    this._audioReady = false;

    this._onResize = () => this.resize();
    window.addEventListener('resize', this._onResize);
    this._onFirstPointer = () => {
      AudioManager.init();
      if (!this._audioReady) {
        this._audioReady = true;
        if (this.state === 'menu') AudioManager.startMusic('menu');
      }
    };
    window.addEventListener('pointerdown', this._onFirstPointer);
    window.addEventListener('keydown', this._onFirstPointer);

    this.resize();
    this.applySettings();
    this.startAttract();
    this.ui.showScreen('menu');

    this._loop = this._loop.bind(this);
    requestAnimationFrame(this._loop);
  }

  // ------------------------------------------------------------ settings

  applySettings() {
    const s = SaveManager.settings;
    const qualityCap = s.quality === 'low' ? 1 : s.quality === 'medium' ? 1.5 : 2;
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, qualityCap) * s.resolutionScale);
    const shadowSizes = { off: 0, low: 512, medium: 1024, high: 2048 };
    const size = shadowSizes[s.shadows] ?? 1024;
    this.renderer.shadowMap.enabled = size > 0;
    if (this.world && this.world.track.sun) {
      const sun = this.world.track.sun;
      sun.castShadow = size > 0;
      if (size > 0 && sun.shadow.mapSize.x !== size) {
        sun.shadow.mapSize.set(size, size);
        if (sun.shadow.map) { sun.shadow.map.dispose(); sun.shadow.map = null; }
      }
    }
    AudioManager.applyVolumes();
  }

  resize() {
    const w = window.innerWidth, h = window.innerHeight;
    this.renderer.setSize(w, h);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.hud.onResize();
  }

  // -------------------------------------------------------------- worlds

  _createWorld(trackDef, raceOpts) {
    const scene = new THREE.Scene();
    const track = new Track(trackDef, scene, SaveManager.settings.quality);
    const particles = new ParticleManager(scene, SaveManager.settings.quality);
    const race = new RaceManager(scene, track, { ...raceOpts, particles });
    return { scene, track, particles, race, trackDef };
  }

  _disposeWorld() {
    if (!this.world) return;
    this.world.race.dispose();
    this.world.particles.dispose();
    this.world.track.dispose();
    // Dispose anything left in the scene.
    const disposed = new Set();
    this.world.scene.traverse(o => {
      if (o.geometry && !disposed.has(o.geometry)) { o.geometry.dispose(); disposed.add(o.geometry); }
      const mats = Array.isArray(o.material) ? o.material : o.material ? [o.material] : [];
      for (const m of mats) {
        if (!disposed.has(m)) { if (m.map) m.map.dispose(); m.dispose(); disposed.add(m); }
      }
    });
    this.world = null;
  }

  startAttract() {
    this._disposeWorld();
    const def = TRACKS[Math.floor(Math.random() * TRACKS.length)];
    this.world = this._createWorld(def, {
      attract: true,
      mode: 'race',
      difficulty: DIFFICULTIES[1],
      onEvent: () => {}
    });
    this.state = 'menu';
    this.hud.hide();
    this._attractAngle = 0;
    AudioManager.stopEngine();
    AudioManager.stopAmbience();
    if (this._audioReady) AudioManager.startMusic('menu');
    this.applySettings();
  }

  startRace(cfg) {
    this.raceConfig = cfg;
    this.results.hide();
    this.ui.hideAll();
    this.ui.hidePause();
    this.setPausedFlag(false);
    this._disposeWorld();

    const trackDef = getTrackDef(cfg.trackId);
    this.world = this._createWorld(trackDef, {
      mode: cfg.mode,
      difficulty: cfg.difficulty,
      racerId: cfg.racerId,
      kartConfig: cfg.kartConfig,
      onEvent: (ev) => this._onRaceEvent(ev)
    });
    this.state = 'race';
    this.hud.prepareTrack(this.world.track, trackDef.laps);
    this.hud.show();
    this.hud.notify(trackDef.name, 'info');
    this.camPos.copy(this.world.track.samples[0].pos).add(new THREE.Vector3(0, 20, -30));
    this.shakePower = 0;
    this.fovKick = 0;

    AudioManager.init();
    AudioManager.startMusic(trackDef.theme);
    AudioManager.startAmbience(trackDef.ambience === 'waves' ? 'waves' : trackDef.ambience === 'wind' ? 'wind' : 'city');
    AudioManager.startEngine();
    this.applySettings();
  }

  quitToMenu() {
    this.results.hide();
    this.ui.hidePause();
    this.setPausedFlag(false);
    this.startAttract();
    this.ui.showScreen('menu');
  }

  // --------------------------------------------------------------- pause

  setPaused(v) {
    if (this.state !== 'race') return;
    this.setPausedFlag(v);
    if (v) {
      this.ui.showPause();
      AudioManager.suspend();
    } else {
      this.ui.hidePause();
      AudioManager.resume();
    }
  }

  setPausedFlag(v) { this.paused = v; }

  // -------------------------------------------------------------- events

  _onRaceEvent(ev) {
    switch (ev.type) {
      case 'notify': this.hud.notify(ev.msg, ev.kind); break;
      case 'countdown': this.hud.setCountdown(ev.value); break;
      case 'shake':
        if (SaveManager.settings.cameraShake) this.shakePower = Math.max(this.shakePower, ev.power);
        break;
      case 'boostZoom': this.fovKick = Math.max(this.fovKick, 8 + ev.power * 10); break;
      case 'itemFinal':
        this.hud.itemPop();
        AudioManager.sfx('item');
        break;
      case 'itemUsed': this.hud.itemPop(); break;
      case 'driftTier': break; // sound handled in RaceManager
      case 'positionUp':
        AudioManager.sfx('checkpoint');
        break;
      case 'lap': break;
      case 'bolt': break;
      case 'playerFinished':
        this.fovKick = 10;
        break;
      case 'results': {
        this.hud.hide();
        this.results.show(this.world.race, this.world.trackDef);
        this.ui.refreshStars();
        AudioManager.startMusic('results');
        AudioManager.setSkid(0);
        break;
      }
      default: break;
    }
  }

  // ---------------------------------------------------------------- loop

  _loop(now) {
    if (!this._running) return;
    requestAnimationFrame(this._loop);
    let dt = Math.min(0.05, (now - this._clockLast) / 1000);
    this._clockLast = now;

    this.input.update(dt);

    // Pause toggling.
    if (this.input.consumePause()) {
      if (this.state === 'race') this.setPaused(!this.paused);
    }

    if (!this.world) return;

    if (this.state === 'menu') {
      this._updateAttract(dt);
    } else if (!this.paused) {
      this._updateRace(dt);
    }

    this.renderer.setScissorTest(false);
    this.renderer.setViewport(0, 0, window.innerWidth, window.innerHeight);
    this.renderer.render(this.world.scene, this.camera);
    this._renderMirror();
  }

  _renderMirror() {
    const s = SaveManager.settings;
    const race = this.world && this.world.race;
    const player = race && race.playerKart;
    const active = this.state === 'race' && !this.paused && s.rearView && s.quality !== 'low'
      && race && (race.phase === 'racing' || race.phase === 'finished')
      && player && !this.input.lookBack;
    if (!active) { this.hud.hideMirrorFrame(); return; }

    const p = player.physics;
    const fwd = p.forwardVec(TMP);
    // Camera sits just above the kart, aimed backward down the track.
    this.mirrorCamera.position.set(p.pos.x + fwd.x * 0.6, p.pos.y + 2.4, p.pos.z + fwd.z * 0.6);
    TMP2.set(p.pos.x - fwd.x * 12, p.pos.y + 1.2, p.pos.z - fwd.z * 12);
    this.mirrorCamera.lookAt(TMP2);

    const w = window.innerWidth, h = window.innerHeight;
    const pr = this.renderer.getPixelRatio();
    const mwCss = Math.min(320, w * 0.28);
    const mhCss = mwCss * 0.32;
    const mxCss = (w - mwCss) / 2;
    const myTopCss = 96;
    this.mirrorCamera.aspect = mwCss / mhCss;
    this.mirrorCamera.updateProjectionMatrix();

    const x = Math.round(mxCss * pr);
    const y = Math.round((h - myTopCss - mhCss) * pr);
    const vw = Math.round(mwCss * pr);
    const vh = Math.round(mhCss * pr);
    this.renderer.setScissorTest(true);
    this.renderer.setScissor(x, y, vw, vh);
    this.renderer.setViewport(x, y, vw, vh);
    this.renderer.render(this.world.scene, this.mirrorCamera);
    this.renderer.setScissorTest(false);
    this.renderer.setViewport(0, 0, w, h);

    this.hud.setMirrorFrame(mxCss, myTopCss, mwCss, mhCss);
  }

  _updateAttract(dt) {
    const world = this.world;
    world.race.update(dt, null);
    // Follow the leader loosely from above.
    let leader = world.race.karts[0];
    for (const kart of world.race.karts) if (kart.position < leader.position) leader = kart;
    world.race.elapsedVisual = (world.race.elapsedVisual || 0) + dt;
    for (const kart of world.race.karts) kart.updateVisual(dt, world.particles, world.race.elapsed);
    world.track.update(dt, world.race.elapsed, leader.physics.pos);
    world.particles.update(dt);

    this._attractAngle += dt * 0.12;
    const p = leader.physics.pos;
    TMP.set(
      p.x + Math.cos(this._attractAngle) * 26,
      p.y + 12,
      p.z + Math.sin(this._attractAngle) * 26
    );
    this.camPos.lerp(TMP, 1 - Math.exp(-1.6 * dt));
    this.camera.position.copy(this.camPos);
    this.camera.lookAt(p.x, p.y + 2, p.z);
    this.camera.fov = 60;
    this.camera.updateProjectionMatrix();

    if (world.trackDef.snow) this._emitSnow(dt);
  }

  _updateRace(dt) {
    const world = this.world;
    const race = world.race;
    const scaled = dt * race.timeScale;

    race.update(scaled, this.input);
    for (const kart of race.karts) kart.updateVisual(scaled, world.particles, race.elapsed);
    world.track.update(scaled, race.elapsed, race.playerKart.physics.pos);
    world.particles.update(scaled);
    if (world.trackDef.snow) this._emitSnow(dt);

    this._updateRaceCamera(dt, race);
    this.hud.update(dt, race, SaveManager.settings);

    // Player audio.
    const p = race.playerKart.physics;
    AudioManager.updateEngine(Math.min(1, p.speed / (p.stats.maxSpeed + 12)), p.boostTimer > 0, dt);
    const skidding = p.driftActive && p.grounded && p.speed > 8;
    AudioManager.setSkid(skidding ? Math.min(1, p.speed / 30) : 0);
  }

  _updateRaceCamera(dt, race) {
    const player = race.playerKart;
    const p = player.physics;

    if (race.phase === 'intro') {
      // Flyover along the track.
      const t = Math.min(0.999, race.phaseTime / 4.4);
      const idx = race.track.fracToIndex((1 - t) * 0.35);
      const s = race.track.samples[idx];
      TMP.copy(s.pos).addScaledVector(s.right, 14).add(TMP2.set(0, 10 + (1 - t) * 22, 0));
      this.camPos.lerp(TMP, 1 - Math.exp(-3 * dt));
      this.camera.position.copy(this.camPos);
      this.camera.lookAt(s.pos.x, s.pos.y + 1, s.pos.z);
      this.camera.fov = 62;
      this.camera.updateProjectionMatrix();
      return;
    }

    if (race.phase === 'finished' && p.finished) {
      // Celebration orbit.
      this._finishAngle = (this._finishAngle || 0) + dt * 0.7;
      TMP.set(
        p.pos.x + Math.cos(this._finishAngle) * 9,
        p.pos.y + 4,
        p.pos.z + Math.sin(this._finishAngle) * 9
      );
      this.camPos.lerp(TMP, 1 - Math.exp(-3 * dt));
      this.camera.position.copy(this.camPos);
      this.camera.lookAt(p.pos.x, p.pos.y + 1.4, p.pos.z);
      this.camera.updateProjectionMatrix();
      return;
    }

    const speedRatio = Math.min(1.3, p.speed / 34);
    const fwd = p.forwardVec(new THREE.Vector3());
    if (this.input.lookBack) fwd.multiplyScalar(-1);
    const dist = 6.4 + speedRatio * 2.8;
    const height = 3.0 + speedRatio * 0.7;

    TMP.copy(p.pos).addScaledVector(fwd, -dist);
    TMP.y = p.pos.y + height;
    const damp = 1 - Math.exp(-(p.grounded ? 9 : 5.5) * dt);
    this.camPos.lerp(TMP, damp);

    // Keep camera above ground.
    const info = p.info;
    if (info) this.camPos.y = Math.max(this.camPos.y, info.groundY + 1.2);

    this.camera.position.copy(this.camPos);
    if (SaveManager.settings.cameraShake && this.shakePower > 0.01) {
      this.camera.position.x += (Math.random() - 0.5) * this.shakePower * 0.7;
      this.camera.position.y += (Math.random() - 0.5) * this.shakePower * 0.5;
      this.camera.position.z += (Math.random() - 0.5) * this.shakePower * 0.7;
    }
    this.shakePower *= Math.max(0, 1 - dt * 3.2);

    // Look ahead of the kart.
    TMP2.copy(p.pos).addScaledVector(fwd, 7.5);
    TMP2.y += 1.3;
    this.camera.lookAt(TMP2);

    // Drift tilt.
    const targetRoll = p.driftActive ? -p.driftDir * 0.055 : 0;
    this.camRoll += (targetRoll - this.camRoll) * Math.min(1, dt * 6);
    this.camera.rotateZ(this.camRoll);

    // FOV: speed + boost kick.
    this.fovKick *= Math.max(0, 1 - dt * 2.4);
    const targetFov = 66 + speedRatio * 12 + (p.boostTimer > 0 ? 6 : 0) + this.fovKick;
    this.camera.fov += (targetFov - this.camera.fov) * Math.min(1, dt * 5);
    this.camera.updateProjectionMatrix();
  }

  _emitSnow(dt) {
    this._snowAcc = (this._snowAcc || 0) + dt * 40;
    while (this._snowAcc >= 1) {
      this._snowAcc -= 1;
      TMP.set(
        this.camPos.x + (Math.random() - 0.5) * 70,
        this.camPos.y + 14 + Math.random() * 10,
        this.camPos.z + (Math.random() - 0.5) * 70
      );
      this.world.particles.emit('snow', TMP, {
        count: 1, color: 0xffffff, dir: new THREE.Vector3(0.3, -1, 0.1), speed: 3.5,
        spread: 1, up: 0, size: 0.6, life: 6, lifeJitter: 0.3
      });
    }
  }

  dispose() {
    this._running = false;
    window.removeEventListener('resize', this._onResize);
    window.removeEventListener('pointerdown', this._onFirstPointer);
    window.removeEventListener('keydown', this._onFirstPointer);
    this._disposeWorld();
    this.input.dispose();
    this.hud.dispose();
    this.ui.dispose();
    this.results.dispose();
    AudioManager.dispose();
    this.renderer.dispose();
  }
}
