// RaceManager: owns the karts, race phases (intro → countdown → racing →
// finished), checkpoints/laps, positions, collisions, drafting, hazards,
// boost pads, race modes and rubber-banding.

import * as THREE from 'three';
import { PlayerKart } from '../vehicles/PlayerKart.js';
import { AIKart } from '../vehicles/AIKart.js';
import { ItemManager } from '../items/ItemManager.js';
import { RACERS, KART_BODIES, KART_COLORS, KART_WHEELS, KART_SPOILERS, KART_TRAILS, getRacer } from '../characters/RacerData.js';
import { AudioManager } from './AudioManager.js';

const TMP = new THREE.Vector3();
const CP_WINDOW = 0.075;         // frac window to credit a checkpoint
const ELIMINATION_INTERVAL = 20;
const ENERGY_RUSH_TIME = 90;

export class RaceManager {
  constructor(scene, track, opts) {
    this.scene = scene;
    this.track = track;
    this.mode = opts.mode || 'race';
    this.difficulty = opts.difficulty;
    this.particles = opts.particles;
    this.onEvent = opts.onEvent || (() => {});
    this.attract = !!opts.attract;

    this.phase = 'intro';
    this.phaseTime = 0;
    this.time = 0;               // race clock (after GO)
    this.elapsed = 0;
    this.timeScale = 1;
    this.countdownStep = -1;
    this.eliminationTimer = ELIMINATION_INTERVAL;
    this.energyTimer = ENERGY_RUSH_TIME;
    this.finishedOrder = [];
    this.resultsReady = false;
    this._resultsDelay = 0;

    this._buildKarts(opts);
    this.itemManager = new ItemManager(scene, track, this);

    if (this.attract) {
      this.phase = 'racing';
    }
  }

  _buildKarts(opts) {
    this.karts = [];
    const aiCount = this.mode === 'timetrial' ? 0 : 7;
    const totalKarts = this.attract ? 8 : aiCount + (this.attract ? 0 : 1);
    const grid = this.track.startGrid(Math.max(totalKarts, 1));

    let aiRacers = RACERS.filter(r => this.attract || r.id !== opts.racerId);
    // Shuffle AI roster.
    aiRacers = [...aiRacers].sort(() => Math.random() - 0.5).slice(0, this.attract ? 8 : aiCount);

    const randomKartConfig = (racer) => {
      const color = KART_COLORS[Math.floor(Math.random() * 6)];
      return {
        body: KART_BODIES[Math.floor(Math.random() * KART_BODIES.length)].id,
        color: color.id,
        colorHex: color.hex,
        wheel: KART_WHEELS[Math.floor(Math.random() * 4)].id,
        spoiler: KART_SPOILERS[Math.floor(Math.random() * 4)].id,
        trail: KART_TRAILS[Math.floor(Math.random() * 3)].id
      };
    };

    // AI karts.
    const skills = aiRacers.map((_, i) => 0.25 + (i / Math.max(1, aiRacers.length - 1)) * 0.7);
    for (let i = 0; i < aiRacers.length; i++) {
      const ai = new AIKart(this.scene, aiRacers[i], randomKartConfig(aiRacers[i]), skills[i], this.difficulty);
      ai.baseMaxSpeed = ai.physics.stats.maxSpeed;
      this.karts.push(ai);
    }

    // Player kart (not in attract mode).
    if (!this.attract) {
      const racer = getRacer(opts.racerId);
      this.playerKart = new PlayerKart(this.scene, racer, opts.kartConfig);
      this.karts.push(this.playerKart);
    } else {
      this.playerKart = null;
    }

    // Place on grid: player starts at the back.
    for (let i = 0; i < this.karts.length; i++) {
      const kart = this.karts[i];
      const slot = grid[Math.min(i, grid.length - 1)];
      kart.gridSlot = i;
      kart.setPose(slot.pos, slot.heading);
      kart.physics.hint = slot.index;
      kart.frac = slot.index / this.track.samples.length;
      kart.position = i + 1;
      kart._cpsThisLap = 0;
      kart.nextCheckpoint = 0;
      kart._padCd = 0;
      kart._hazardCd = 0;
      kart._wrongWay = 0;
    }
  }

  // ------------------------------------------------------------ helpers

  kartAheadOf(kart) {
    let best = null;
    for (const other of this.karts) {
      if (other === kart || other.eliminatedStop) continue;
      if (other.position === kart.position - 1) return other;
      if (other.position < kart.position && (!best || other.position > best.position)) best = other;
    }
    return best;
  }

  sfxFor(kart, name, opts = {}) {
    if (this.attract) return;
    if (kart.isPlayer) { AudioManager.sfx(name, opts); return; }
    if (this.playerKart && kart.physics.pos.distanceToSquared(this.playerKart.physics.pos) < 900) {
      AudioManager.sfx(name, { ...opts, volume: (opts.volume ?? 1) * 0.35 });
    }
  }

  notifyFor(kart, msg, kind = 'info') {
    if (kart.isPlayer) this.onEvent({ type: 'notify', msg, kind });
  }

  onBoltCollected(kart) {
    if (kart.isPlayer) {
      AudioManager.sfx('bolt', { pitch: kart.physics.energy });
      this.onEvent({ type: 'bolt' });
    }
    if (this.particles) {
      this.particles.emit('spark', kart.physics.pos, {
        count: 6, color: 0xffe24d, speed: 4, spread: 3, up: 3, size: 0.8, life: 0.4
      });
    }
  }

  onKartHit(kart, attacker, spun) {
    if (spun) {
      this.sfxFor(kart, 'spin');
      this.notifyFor(kart, 'Spun out!', 'hit');
      if (attacker) this.notifyFor(attacker, `Hit ${kart.name}!`, 'boost');
      this._dropBolts(kart, 3);
      if (kart.isPlayer) this.onEvent({ type: 'shake', power: 0.8 });
    }
  }

  _dropBolts(kart, n) {
    const lost = kart.loseEnergy(n);
    if (lost > 0 && this.particles) {
      this.particles.emit('spark', kart.physics.pos, {
        count: lost * 4, color: 0xffe24d, speed: 6, spread: 5, up: 6, size: 1, life: 0.8
      });
    }
  }

  get standings() {
    return [...this.karts].sort((a, b) => a.position - b.position);
  }

  // -------------------------------------------------------------- update

  update(dt, input) {
    this.elapsed += dt;
    this.phaseTime += dt;

    if (this.phase === 'intro') {
      if (this.phaseTime > 4.2 || (input && input.consumeAny())) {
        this.phase = 'countdown';
        this.phaseTime = 0;
        this.countdownStep = -1;
      }
      this._updateKarts(dt, input, false);
      return;
    }

    if (this.phase === 'countdown') {
      const step = Math.floor(this.phaseTime); // 0,1,2 → 3,2,1 ; 3 → GO
      if (step !== this.countdownStep) {
        this.countdownStep = step;
        if (step < 3) {
          if (!this.attract) AudioManager.sfx('count');
          this.onEvent({ type: 'countdown', value: 3 - step });
        } else {
          if (!this.attract) AudioManager.sfx('go');
          this.track.cheerCrowd();
          this.onEvent({ type: 'countdown', value: 0 });
          this.phase = 'racing';
          this.phaseTime = 0;
          this.time = 0;
          for (const kart of this.karts) kart.lapStartTime = 0;
        }
      }
      this._updateKarts(dt, input, false);
      return;
    }

    // racing / finished
    this.time += dt;
    this._updateKarts(dt, input, true);
    this.itemManager.update(dt, this.elapsed);
    this._collideKarts();
    this._collideHazards(dt);
    this._updatePositions();
    this._updateModes(dt);

    if (this.phase === 'finished') {
      this.timeScale += (1 - this.timeScale) * Math.min(1, dt * 2);
      this._resultsDelay -= dt;
      if (this._resultsDelay <= 0 && !this.resultsReady) {
        this.resultsReady = true;
        this.onEvent({ type: 'results' });
      }
    }
  }

  _updateKarts(dt, input, canDrive) {
    for (const kart of this.karts) {
      let kInput;
      if (kart.isPlayer) {
        kInput = kart.computeInput(input, canDrive && !kart.physics.finished);
        if (canDrive && input && input.consumeItem() && kart.item && kart.rouletteTimer <= 0) {
          this.itemManager.use(kart);
          this.onEvent({ type: 'itemUsed' });
        }
        if (input && input.consumeReset() && !kart.physics.finished) {
          kart.respawn(this.track);
          AudioManager.sfx('respawn');
        }
      } else {
        kInput = kart.computeInput(dt, this, canDrive && !kart.physics.finished);
      }

      // Roulette countdown.
      if (kart.rouletteTimer > 0) {
        kart.rouletteTimer -= dt;
        if (kart.rouletteTimer <= 0 && kart.isPlayer) {
          this.onEvent({ type: 'itemFinal', item: kart.item });
        }
      }
      if (kart.stormVisual > 0) {
        kart.stormVisual -= dt;
        if (this.particles && Math.random() < dt * 22) {
          TMP.copy(kart.physics.pos);
          TMP.y += 2.6;
          this.particles.emit('smoke', TMP, {
            count: 2, color: 0x3a3a55, speed: 0.5, spread: 1.6, up: 0.2, size: 1.3, life: 0.5, grow: 1
          });
        }
      }

      kart.updatePhysics(dt, kInput, this.track);
      this._handleKartEvents(kart, kart.physics.drainEvents());

      // Boost pads.
      kart._padCd = Math.max(0, kart._padCd - dt);
      const info = kart.physics.info;
      if (canDrive && info && info.pad >= 0 && kart.physics.grounded && kart._padCd <= 0) {
        kart._padCd = 1.4;
        kart.physics.applyBoost(12, 1.5);
        this.sfxFor(kart, 'padBoost');
        this.notifyFor(kart, 'Boost pad!', 'boost');
        if (kart.isPlayer) this.onEvent({ type: 'boostZoom', power: 0.5 });
      }

      // Drafting.
      kart.physics.draft *= Math.max(0, 1 - dt * 2);
      for (const other of this.karts) {
        if (other === kart) continue;
        TMP.subVectors(other.physics.pos, kart.physics.pos);
        const d = TMP.length();
        if (d < 14 && d > 2) {
          const f = kart.physics.forwardVec(new THREE.Vector3());
          if (TMP.dot(f) > d * 0.85) {
            kart.physics.draft = Math.min(3.5, kart.physics.draft + dt * 4);
          }
        }
      }

      if (canDrive) this._updateLapProgress(kart, dt);
    }
  }

  _handleKartEvents(kart, events) {
    for (const ev of events) {
      switch (ev.type) {
        case 'driftStart':
          break;
        case 'driftTier':
          if (ev.tier > 0) {
            this.sfxFor(kart, 'driftTier', { tier: ev.tier - 1 });
            if (kart.isPlayer) this.onEvent({ type: 'driftTier', tier: ev.tier });
          }
          break;
        case 'driftBoost': {
          this.sfxFor(kart, 'boost' + ev.tier);
          if (this.particles) {
            const back = kart.physics.forwardVec(new THREE.Vector3()).multiplyScalar(-1.4).add(kart.physics.pos);
            back.y += 0.4;
            this.particles.emit('flame', back, {
              count: 12, colors: [0xffab40, 0xff7043, 0x40c4ff], speed: 5, spread: 3, up: 2, size: 1.4, life: 0.4
            });
          }
          if (kart.isPlayer) {
            this.onEvent({ type: 'boostZoom', power: 0.4 + ev.tier * 0.25 });
            this.onEvent({ type: 'notify', msg: ['', 'Mini boost!', 'Super boost!', 'ULTRA BOOST!'][ev.tier], kind: 'boost' });
          }
          break;
        }
        case 'land':
          this.sfxFor(kart, 'land');
          if (this.particles) {
            this.particles.emit('smoke', kart.physics.pos, {
              count: 8, color: 0xd8d8d8, speed: 2.5, spread: 3, up: 1, size: 1, life: 0.5, grow: 2
            });
          }
          if (kart.isPlayer && ev.impact > 12) this.onEvent({ type: 'shake', power: 0.35 });
          break;
        case 'wallHit':
          this.sfxFor(kart, 'hit', { volume: Math.min(1, ev.force / 15) });
          if (this.particles) {
            this.particles.emit('spark', kart.physics.pos, {
              count: 8, color: 0xffcc66, speed: 5, spread: 4, up: 3, size: 0.8, life: 0.4
            });
          }
          if (kart.isPlayer) this.onEvent({ type: 'shake', power: Math.min(0.9, ev.force / 16) });
          break;
        case 'spun':
          this.sfxFor(kart, 'spin');
          this._dropBolts(kart, 3);
          if (kart.isPlayer) this.onEvent({ type: 'shake', power: 0.7 });
          break;
        case 'shieldPop':
          this.sfxFor(kart, 'shieldPop');
          this.notifyFor(kart, 'Shield blocked it!', 'boost');
          break;
        case 'fell':
          kart.respawn(this.track);
          this.sfxFor(kart, 'respawn');
          this.notifyFor(kart, 'Rescued!', 'hit');
          break;
        default:
          break;
      }
    }
  }

  _updateLapProgress(kart, dt) {
    const info = kart.physics.info;
    if (!info) return;
    kart.frac = info.frac;

    // Wrong-way detection (player only, grounded, moving).
    if (kart.isPlayer && kart.physics.speed > 5) {
      const d = kart.physics.vel.dot(info.dir);
      if (d < -3) {
        kart._wrongWay += dt;
        if (kart._wrongWay > 1.2) {
          kart._wrongWay = -2; // cooldown
          AudioManager.sfx('wrongway');
          this.onEvent({ type: 'notify', msg: 'Wrong way!', kind: 'hit' });
        }
      } else if (d > 3 && kart._wrongWay > 0) {
        kart._wrongWay = 0;
      } else if (kart._wrongWay < 0) {
        kart._wrongWay += dt;
      }
    }

    // Checkpoints in order.
    const cps = this.track.checkpoints;
    const target = cps[kart.nextCheckpoint];
    let diff = kart.frac - target;
    if (diff < -0.5) diff += 1;
    if (diff > 0.5) diff -= 1;
    if (diff >= 0 && diff < CP_WINDOW && Math.abs(info.lateral) < info.width * 2.5) {
      const wasStart = kart.nextCheckpoint === 0;
      kart.nextCheckpoint = (kart.nextCheckpoint + 1) % cps.length;
      if (wasStart) {
        if (kart._cpsThisLap >= cps.length - 2) {
          this._completeLap(kart);
        }
        kart._cpsThisLap = 1;
      } else {
        kart._cpsThisLap++;
      }
    }

    // Continuous progress for position sorting.
    const lastIdx = (kart.nextCheckpoint + cps.length - 1) % cps.length;
    let partial = kart.frac - cps[lastIdx];
    if (partial < -0.5) partial += 1;
    if (partial > 0.5) partial -= 1;
    partial = THREE.MathUtils.clamp(partial * cps.length, -0.4, 1);
    kart.progress = (kart.lap - 1) + (kart._cpsThisLap + partial) / (cps.length + 1);
  }

  _completeLap(kart) {
    const lapMs = (this.time - kart.lapStartTime) * 1000;
    kart.lapTimes.push(lapMs);
    if (!kart.bestLapMs || lapMs < kart.bestLapMs) kart.bestLapMs = lapMs;
    kart.lapStartTime = this.time;
    kart.lap++;

    const laps = (this.mode === 'energyrush' || this.attract) ? Infinity : this.track.laps;
    if (kart.lap > laps) {
      this._kartFinished(kart);
    } else if (kart.isPlayer) {
      if (kart.lap === laps) {
        AudioManager.sfx('finalLap');
        this.onEvent({ type: 'notify', msg: 'FINAL LAP!', kind: 'boost' });
      } else {
        AudioManager.sfx('lap');
        this.onEvent({ type: 'notify', msg: `Lap ${kart.lap}/${laps}`, kind: 'info' });
      }
      this.onEvent({ type: 'lap', lap: Math.min(kart.lap, laps) });
    }
  }

  _kartFinished(kart) {
    if (kart.physics.finished) return;
    kart.physics.finished = true;
    kart.finishTimeMs = this.time * 1000;
    this.finishedOrder.push(kart);
    kart.startCelebration();

    if (kart.isPlayer) {
      AudioManager.sfx('finish');
      this.track.cheerCrowd();
      this.phase = 'finished';
      this.timeScale = 0.35;
      this._resultsDelay = 2.8;
      this.onEvent({ type: 'playerFinished' });
      if (this.particles) {
        // Confetti burst at the finish line.
        for (let i = 0; i < 5; i++) {
          TMP.copy(kart.physics.pos);
          TMP.x += (Math.random() - 0.5) * 10;
          TMP.y += 4 + Math.random() * 4;
          TMP.z += (Math.random() - 0.5) * 10;
          this.particles.emit('confetti', TMP, {
            count: 30, colors: [0xff5252, 0xffd740, 0x69f0ae, 0x40c4ff, 0xe040fb, 0xffffff],
            speed: 5, spread: 6, up: 5, size: 1, life: 2.6, lifeJitter: 0.6
          });
        }
      }
    } else if (this.mode !== 'timetrial' && this.playerKart && !this.playerKart.physics.finished && this.phase !== 'finished') {
      this.notifyFor(this.playerKart, `${kart.name} finished!`, 'info');
    }
  }

  _collideKarts() {
    const n = this.karts.length;
    for (let i = 0; i < n; i++) {
      const a = this.karts[i];
      if (a.physics.ghostTimer > 0 || a.eliminatedStop) continue;
      for (let j = i + 1; j < n; j++) {
        const b = this.karts[j];
        if (b.physics.ghostTimer > 0 || b.eliminatedStop) continue;
        TMP.subVectors(b.physics.pos, a.physics.pos);
        if (Math.abs(TMP.y) > 1.6) continue;
        TMP.y = 0;
        const d = TMP.length();
        const minD = 1.9;
        if (d < minD && d > 0.001) {
          TMP.divideScalar(d);
          const overlap = minD - d;
          const wa = a.physics.stats.weight, wb = b.physics.stats.weight;
          const total = wa + wb;
          a.physics.pos.addScaledVector(TMP, -overlap * (wb / total));
          b.physics.pos.addScaledVector(TMP, overlap * (wa / total));
          // Velocity exchange along the normal.
          const va = a.physics.vel.dot(TMP);
          const vb = b.physics.vel.dot(TMP);
          const rel = va - vb;
          if (rel > 0) {
            a.physics.vel.addScaledVector(TMP, -rel * (wb / total) * 1.1);
            b.physics.vel.addScaledVector(TMP, rel * (wa / total) * 1.1);
            if (rel > 6 && (a.isPlayer || b.isPlayer)) {
              AudioManager.sfx('hit', { volume: 0.5 });
              this.onEvent({ type: 'shake', power: 0.25 });
            }
          }
        }
      }
    }
  }

  _collideHazards(dt) {
    for (const kart of this.karts) {
      kart._hazardCd = Math.max(0, kart._hazardCd - dt);
      if (kart._hazardCd > 0 || kart.physics.ghostTimer > 0 || kart.physics.invulnTimer > 0) continue;
      for (const hz of this.track.hazards) {
        TMP.subVectors(hz.mesh.position, kart.physics.pos);
        if (Math.abs(TMP.y) > hz.radius + 1.4) continue;
        TMP.y = 0;
        const d = TMP.length();
        if (d < hz.radius + 1.1) {
          kart._hazardCd = 1.2;
          if (kart.physics.shielded) {
            kart.physics.shielded = false;
            this.sfxFor(kart, 'shieldPop');
            break;
          }
          if (hz.effect === 'spin') {
            const spun = kart.physics.spinOut(1);
            this.onKartHit(kart, null, spun);
          } else {
            // Bump: shove away and slow down.
            TMP.normalize();
            kart.physics.vel.addScaledVector(TMP, -9);
            kart.physics.vel.multiplyScalar(0.65);
            this.sfxFor(kart, 'hit', { volume: 0.7 });
            this.notifyFor(kart, 'Bonk!', 'hit');
            if (kart.isPlayer) this.onEvent({ type: 'shake', power: 0.45 });
            this._dropBolts(kart, 1);
          }
          break;
        }
      }
    }
  }

  _updatePositions() {
    const ranked = [...this.karts].sort((a, b) => {
      const ae = a.eliminatedStop ? 1 : 0, be = b.eliminatedStop ? 1 : 0;
      if (ae !== be) return ae - be;
      if (this.mode === 'energyrush') {
        return (b.boltsCollected || 0) - (a.boltsCollected || 0);
      }
      const af = a.physics.finished, bf = b.physics.finished;
      if (af && bf) return a.finishTimeMs - b.finishTimeMs;
      if (af) return -1;
      if (bf) return 1;
      return b.progress - a.progress;
    });
    for (let i = 0; i < ranked.length; i++) {
      const kart = ranked[i];
      if (kart.isPlayer && kart.position !== i + 1 && this.phase === 'racing' && this.time > 3) {
        if (i + 1 < kart.position) this.onEvent({ type: 'positionUp', position: i + 1 });
      }
      kart.position = i + 1;
    }

    // Rubber-banding relative to the player.
    if (this.playerKart && this.mode !== 'timetrial') {
      const pp = this.playerKart.progress;
      for (const kart of this.karts) {
        if (kart.isPlayer || kart.eliminatedStop) continue;
        const gap = pp - kart.progress; // positive: AI is behind
        const adjust = THREE.MathUtils.clamp(gap * 0.55, -0.055, 0.1) * this.difficulty.rubber;
        kart.physics.stats.maxSpeed = kart.baseMaxSpeed * (1 + adjust);
      }
    }
  }

  _updateModes(dt) {
    if (this.phase !== 'racing') return;

    if (this.mode === 'elimination') {
      const alive = this.karts.filter(k => !k.eliminatedStop && !k.physics.finished);
      if (alive.length > 1) {
        this.eliminationTimer -= dt;
        if (this.eliminationTimer <= 0) {
          this.eliminationTimer = ELIMINATION_INTERVAL;
          // Eliminate last place among alive.
          let last = alive[0];
          for (const kart of alive) if (kart.position > last.position) last = kart;
          last.eliminatedStop = true;
          last.physics.eliminated = true;
          AudioManager.sfx('eliminate');
          this.onEvent({ type: 'notify', msg: `${last.name} eliminated!`, kind: 'hit' });
          if (last.isPlayer) {
            this.phase = 'finished';
            this.timeScale = 0.5;
            this._resultsDelay = 2;
            this.onEvent({ type: 'playerFinished' });
          } else if (alive.length - 1 === 1) {
            // Player survived everyone.
            this._kartFinished(this.playerKart);
          }
        }
      }
    }

    if (this.mode === 'energyrush') {
      this.energyTimer -= dt;
      if (this.energyTimer <= 0) {
        this.energyTimer = 0;
        this.phase = 'finished';
        this.timeScale = 0.5;
        this._resultsDelay = 2;
        this.playerKart.physics.finished = true;
        this.playerKart.startCelebration();
        AudioManager.sfx('finish');
        this.onEvent({ type: 'playerFinished' });
      }
    }
  }

  // Final results: finished karts by order, then everyone else by progress.
  finalStandings() {
    return this.standings;
  }

  dispose() {
    this.itemManager.dispose();
    for (const kart of this.karts) kart.dispose();
    this.karts = [];
  }
}
