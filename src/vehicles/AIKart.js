// AI-controlled kart. Follows the racing line with a wandering lateral
// offset, brakes for corners, drifts, dodges karts and hazards, grabs
// items, takes shortcuts, makes believable mistakes and recovers when stuck.

import * as THREE from 'three';
import { Kart } from './Kart.js';

const TMP = new THREE.Vector3();
const TMP2 = new THREE.Vector3();

function normAngle(a) {
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

export class AIKart extends Kart {
  constructor(scene, racer, kartConfig, skill, difficulty) {
    super(scene, racer, kartConfig, { isPlayer: false });
    this.skill = skill;             // 0..1
    this.difficulty = difficulty;   // { aiSpeed, aiMistake, rubber }
    this.aiSpeedMul = difficulty.aiSpeed;

    this.lateralOffset = (Math.random() - 0.5) * 4;
    this.lateralTarget = this.lateralOffset;
    this.wanderTimer = 1 + Math.random() * 2;
    this.mistakeTimer = 4 + Math.random() * 8;
    this.mistakeActive = 0;
    this.mistakeSteer = 0;
    this.itemTimer = 0;
    this.driftHold = 0;
    this.reverseTimer = 0;
    this.shortcutRef = null;        // active shortcut object
    this.shortcutHint = 0;
    this.shortcutTime = 0;
    this.wantsShortcut = Math.random() < 0.35 + skill * 0.45;
    this.cautionTimer = 0;

    // Base speed scale by skill so the pack spreads out.
    this.physics.stats.maxSpeed *= (0.94 + skill * 0.08) * difficulty.aiSpeed;
    this.physics.stats.accel *= 0.95 + skill * 0.1;
  }

  respawn(track) {
    super.respawn(track);
    this.shortcutRef = null;
    this.shortcutTime = 0;
    this.reverseTimer = 0;
    this.stuckTimer = 0;
    this.lateralOffset = 0;
    this.lateralTarget = 0;
    this.driftHold = 0;
    // Drive cautiously for a few seconds so we don't fall off the same
    // cliff turn immediately after recovering.
    this.cautionTimer = 3.5;
    this.wantsShortcut = false;
  }

  computeInput(dt, race, canDrive) {
    const p = this.physics;
    if (!canDrive || this.eliminatedStop) {
      return { throttle: 0, brake: 0, steer: 0, drift: false };
    }
    const track = race.track;
    const info = p.info || track.getInfo(p.pos, p.hint);

    // ------------------------------------------------- stuck detection
    if (p.speed < 2.5 && p.spinTimer <= 0) this.stuckTimer += dt;
    else this.stuckTimer = 0;
    if (this.stuckTimer > 3.5) {
      this.respawn(track);
      this.stuckTimer = 0;
      this.reverseTimer = 0;
    } else if (this.stuckTimer > 1.8 && this.reverseTimer <= 0) {
      this.reverseTimer = 1.1;
    }
    if (this.reverseTimer > 0) {
      this.reverseTimer -= dt;
      return { throttle: 0, brake: 1, steer: this.lateralOffset > 0 ? 0.8 : -0.8, drift: false };
    }

    // ------------------------------------------------- shortcut choice
    if (!this.shortcutRef && this.wantsShortcut) {
      for (const sc of track.shortcuts) {
        const d = (sc.entryFrac - this.frac + 1) % 1;
        if (d < 0.015 &&
            sc.samples[0].pos.distanceToSquared(p.pos) < 20 * 20 &&
            Math.random() < 0.6 + this.skill * 0.4) {
          this.shortcutRef = sc;
          this.shortcutHint = 0;
          this.shortcutTime = 0;
          break;
        }
      }
    }
    if (this.shortcutRef) {
      const sc = this.shortcutRef;
      this.shortcutTime += dt;
      // Find nearest shortcut sample & aim ahead along it.
      let best = this.shortcutHint, bestD = Infinity;
      const lo = Math.max(0, this.shortcutHint - 4);
      const hi = Math.min(sc.samples.length - 1, this.shortcutHint + 20);
      for (let i = lo; i <= hi; i++) {
        const d = sc.samples[i].pos.distanceToSquared(p.pos);
        if (d < bestD) { bestD = d; best = i; }
      }
      this.shortcutHint = best;
      // Bail out if it's taking too long or we drifted far off the shortcut.
      if (best >= sc.samples.length - 3 || this.shortcutTime > 10 || bestD > 28 * 28) {
        this.shortcutRef = null;
      } else {
        const aheadI = Math.min(sc.samples.length - 1, best + 6);
        const target = sc.samples[aheadI].pos;
        return this._steerTo(dt, target, race, info, true);
      }
    }

    // ------------------------------------------------- racing line target
    this.wanderTimer -= dt;
    if (this.wanderTimer <= 0) {
      this.wanderTimer = 1.5 + Math.random() * 2.5;
      const margin = Math.max(1.5, info.width / 2 - 2.2);
      this.lateralTarget = (Math.random() - 0.5) * 2 * margin * 0.55;
    }

    // Bias toward nearby item box / bolts ahead.
    if (!this.item && race.itemManager) {
      const spot = race.itemManager.nearestBoxAhead(this, track, 30);
      if (spot) this.lateralTarget = THREE.MathUtils.clamp(spot.lateral, -info.width / 2 + 1.5, info.width / 2 - 1.5);
    }

    // Avoid karts directly ahead.
    for (const other of race.karts) {
      if (other === this || other.physics.ghostTimer > 0) continue;
      TMP.subVectors(other.physics.pos, p.pos);
      const dist = TMP.length();
      if (dist < 7) {
        const f = p.forwardVec(TMP2);
        const alongD = TMP.dot(f);
        if (alongD > 1.5) {
          const side = TMP.dot(new THREE.Vector3(Math.cos(p.heading), 0, -Math.sin(p.heading)));
          if (Math.abs(side) < 2.2) {
            this.lateralTarget += side > 0 ? -1.6 : 1.6;
          }
        }
      }
    }

    // Avoid hazards ahead.
    if (track.hazards) {
      for (const hz of track.hazards) {
        if (!hz.dangerous) continue;
        TMP.subVectors(hz.mesh.position, p.pos);
        const dist = TMP.length();
        if (dist < 14) {
          const f = p.forwardVec(TMP2);
          if (TMP.dot(f) > 2) {
            const side = TMP.dot(new THREE.Vector3(Math.cos(p.heading), 0, -Math.sin(p.heading)));
            if (Math.abs(side) < hz.radius + 2) {
              this.lateralTarget += (side > 0 ? -1 : 1) * (hz.radius + 2.5);
            }
          }
        }
      }
    }

    // Recovery: pinned against a wall or off the road → aim for the center.
    if (Math.abs(info.lateral) > info.width / 2 - 1.2) {
      this.lateralTarget = 0;
      this.lateralOffset += (0 - this.lateralOffset) * Math.min(1, 3.5 * dt);
      this.wanderTimer = Math.max(this.wanderTimer, 0.8);
    }

    this.lateralOffset += (this.lateralTarget - this.lateralOffset) * Math.min(1, 2.2 * dt);
    // Hug the center hard on unrailed cliff sections (and just after a fall).
    let inset = info.cliff ? 3.2 : 1.4;
    if (this.cautionTimer > 0 && info.cliff) inset = info.width / 2 - 0.6; // basically dead center
    const margin = Math.max(0.5, info.width / 2 - inset);
    if (info.cliff) this.lateralTarget *= 0.4;
    this.lateralOffset = THREE.MathUtils.clamp(this.lateralOffset, -margin, margin);

    // Look-ahead scales with speed.
    const aheadDist = THREE.MathUtils.clamp(p.speed * 0.5, 7, 20);
    const aheadIdx = track.indexAhead(info.index, aheadDist);
    const s = track.samples[aheadIdx];
    const target = TMP2.copy(s.pos).addScaledVector(s.right, this.lateralOffset);

    return this._steerTo(dt, target, race, info, false);
  }

  _steerTo(dt, target, race, info, onShortcut) {
    const p = this.physics;
    const track = race.track;
    const dx = target.x - p.pos.x;
    const dz = target.z - p.pos.z;
    const targetHeading = Math.atan2(dx, dz);
    let diff = normAngle(targetHeading - p.heading);

    // Mistakes: brief steering error / late brake.
    this.mistakeTimer -= dt;
    if (this.mistakeTimer <= 0) {
      this.mistakeTimer = (5 + Math.random() * 10) / Math.max(0.2, this.difficulty.aiMistake) * (0.6 + this.skill);
      this.mistakeActive = 0.5 + Math.random() * 0.5;
      this.mistakeSteer = (Math.random() - 0.5) * 1.4;
    }
    if (this.mistakeActive > 0) {
      this.mistakeActive -= dt;
      diff += this.mistakeSteer * this.difficulty.aiMistake * 0.4;
    }

    let steer = THREE.MathUtils.clamp(-diff * 2.4, -1, 1);
    this.setSteerVisual(steer);

    // Corner speed: measure curvature ahead; extra caution on cliffs & ice.
    if (this.cautionTimer > 0) this.cautionTimer -= dt;
    const curve = onShortcut ? 0.5 : track.curvatureAhead(info.index, Math.max(10, p.speed * 0.7));
    let maxCorner = 12 + (1 - curve) * 34 + this.skill * 3;
    // Scan a little ahead for an unrailed cliff section and brake early for it.
    let cliffAhead = info.cliff;
    if (!onShortcut) {
      for (let d = 4; d <= 18; d += 4) {
        if (track.samples[track.indexAhead(info.index, d)].cliff) { cliffAhead = true; break; }
      }
    }
    if (cliffAhead) maxCorner = Math.min(maxCorner * 0.7, 24);
    if (info.ice) maxCorner *= 0.85;
    if (this.cautionTimer > 0) maxCorner = Math.min(maxCorner, 18);
    let throttle = 1, brake = 0;
    if (p.speed > maxCorner * 1.12) { throttle = 0; brake = 0.7; }
    else if (p.speed > maxCorner) throttle = 0.35;
    // Way off the road and pointing badly: ease off to get back on line.
    if (info && !info.onRoad && !onShortcut && Math.abs(diff) > 0.7) throttle = Math.min(throttle, 0.55);

    // Drift on sustained corners (skill-based) — never on cliffs, where the
    // outward slide would throw the kart off the unrailed edge.
    let drift = false;
    if (this.skill > 0.25 && !onShortcut && !cliffAhead) {
      if (curve > 0.35 && p.speed > 15 && Math.abs(diff) > 0.12) {
        this.driftHold = 0.4 + this.skill * 0.4;
      }
      if (this.driftHold > 0) {
        this.driftHold -= dt;
        if (curve < 0.12 && p.driftTier > 0) this.driftHold = 0; // release for boost
        else drift = true;
      }
    }

    // Use held item.
    if (this.item && race.itemManager) {
      this.itemTimer += dt;
      if (this.itemTimer > 1.2 + (1 - this.skill) * 2.5 && Math.random() < 1.2 * dt) {
        race.itemManager.use(this);
        this.itemTimer = 0;
      }
    } else {
      this.itemTimer = 0;
    }

    return { throttle, brake, steer, drift };
  }
}
