// Arcade kart physics: responsive, forgiving, drift-focused.
// Not a simulation — velocity is decomposed into forward/lateral components
// with tunable grip so the kart always feels planted and snappy.

import * as THREE from 'three';

const GRAVITY = 32;
const V = new THREE.Vector3();

export const DRIFT_TIERS = [
  null,
  { time: 0.9, power: 9,  duration: 0.85, color: 0x40c4ff, name: 'blue' },
  { time: 2.0, power: 13, duration: 1.2,  color: 0xffab40, name: 'orange' },
  { time: 3.2, power: 18, duration: 1.7,  color: 0xe040fb, name: 'purple' }
];

export class KartPhysics {
  constructor(stats) {
    this.stats = stats; // { maxSpeed, accel, turnRate, weight }
    this.pos = new THREE.Vector3();
    this.vel = new THREE.Vector3();
    this.heading = 0;
    this.grounded = true;
    this.airTime = 0;
    this.hint = 0;              // track sample hint
    this.info = null;           // latest track info
    this.prevGroundY = 0;
    this.groundVy = 0;

    // Drift state
    this.driftActive = false;
    this.driftDir = 0;
    this.driftCharge = 0;
    this.driftTier = 0;

    // Modifiers
    this.boostTimer = 0;
    this.boostPower = 0;
    this.spinTimer = 0;
    this.spinAngle = 0;
    this.slipTimer = 0;
    this.stormTimer = 0;
    this.ghostTimer = 0;
    this.invulnTimer = 0;
    this.shielded = false;
    this.draft = 0;
    this.magnetPull = 0;
    this.energy = 0;            // energy bolts held (max 10)
    this.finished = false;
    this.eliminated = false;

    this.events = [];
  }

  get speed() { return Math.hypot(this.vel.x, this.vel.z); }

  forwardVec(out = V) {
    out.set(Math.sin(this.heading), 0, Math.cos(this.heading));
    return out;
  }

  currentMaxSpeed() {
    let max = this.stats.maxSpeed + this.energy * 0.32 + this.draft;
    if (this.boostTimer > 0) max += this.boostPower;
    if (this.ghostTimer > 0) max += 6;
    if (this.stormTimer > 0) max *= 0.68;
    const info = this.info;
    if (info && !info.onRoad && !info.onShortcut && this.ghostTimer <= 0) {
      max *= this.boostTimer > 0 ? 0.85 : 0.52;
    }
    if (info && info.onShortcut && info.shortcutWater) max *= 0.88;
    if (info && info.ice && this.boostTimer <= 0) max *= 1.02;
    return max;
  }

  applyBoost(power, duration) {
    if (power >= this.boostPower || this.boostTimer <= 0.05) {
      this.boostPower = power;
      this.boostTimer = duration;
    } else {
      this.boostTimer = Math.max(this.boostTimer, duration * 0.6);
    }
  }

  spinOut(strength = 1) {
    if (this.ghostTimer > 0 || this.invulnTimer > 0) return false;
    if (this.shielded) {
      this.shielded = false;
      this.events.push({ type: 'shieldPop' });
      return false;
    }
    this.spinTimer = 1.1 * strength;
    this.spinAngle = 0;
    this.driftActive = false;
    this.driftCharge = 0;
    this.driftTier = 0;
    this.boostTimer = 0;
    this.vel.multiplyScalar(0.35);
    this.events.push({ type: 'spun' });
    return true;
  }

  update(dt, input, track) {
    const events = this.events;
    const info = track.getInfo(this.pos, this.hint);
    this.hint = info.index;
    this.info = info;

    // Timers
    this.boostTimer = Math.max(0, this.boostTimer - dt);
    this.slipTimer = Math.max(0, this.slipTimer - dt);
    this.stormTimer = Math.max(0, this.stormTimer - dt);
    this.ghostTimer = Math.max(0, this.ghostTimer - dt);
    this.invulnTimer = Math.max(0, this.invulnTimer - dt);

    let throttle = input.throttle;
    let brake = input.brake;
    let steer = input.steer;
    let wantDrift = input.drift;

    if (this.spinTimer > 0) {
      this.spinTimer -= dt;
      this.spinAngle += dt * 9;
      throttle = 0; brake = 0; steer = 0; wantDrift = false;
    }
    if (this.finished) { steer = 0; wantDrift = false; }
    if (this.eliminated) { throttle = 0; brake = 0.5; steer = 0; wantDrift = false; }

    const forward = this.forwardVec(new THREE.Vector3());
    const right = new THREE.Vector3(Math.cos(this.heading), 0, -Math.sin(this.heading));
    let vF = this.vel.dot(forward);
    let vL = this.vel.dot(right);
    const maxSpd = this.currentMaxSpeed();

    // ------------------------------------------------------------ drifting
    if (this.driftActive) {
      const tooSlow = vF < 9;
      if (!wantDrift || tooSlow || !this.grounded && this.airTime > 0.9) {
        // Release: award boost by tier.
        if (!wantDrift && this.driftTier > 0 && !tooSlow) {
          const tier = DRIFT_TIERS[this.driftTier];
          this.applyBoost(tier.power, tier.duration);
          events.push({ type: 'driftBoost', tier: this.driftTier });
        }
        this.driftActive = false;
        this.driftCharge = 0;
        this.driftTier = 0;
      } else {
        if (this.grounded) {
          this.driftCharge += dt * (0.75 + 0.55 * Math.abs(steer));
          let tier = 0;
          for (let i = 3; i >= 1; i--) {
            if (this.driftCharge >= DRIFT_TIERS[i].time) { tier = i; break; }
          }
          if (tier !== this.driftTier) {
            this.driftTier = tier;
            events.push({ type: 'driftTier', tier });
          }
        }
      }
    } else if (wantDrift && this.grounded && Math.abs(steer) > 0.22 && vF > 12) {
      this.driftActive = true;
      this.driftDir = Math.sign(steer);
      this.driftCharge = 0;
      this.driftTier = 0;
      // Little hop.
      this.vel.y = 3.2;
      this.grounded = false;
      this.airTime = 0;
      events.push({ type: 'driftStart' });
    }

    // ------------------------------------------------------------- engine
    const accel = this.stats.accel * (info.onRoad || info.onShortcut || this.ghostTimer > 0 ? 1 : 0.6);
    if (this.grounded || this.airTime < 0.25) {
      if (throttle > 0) {
        if (vF < maxSpd) vF = Math.min(maxSpd, vF + accel * throttle * dt * (this.boostTimer > 0 ? 2 : 1));
      }
      if (brake > 0) {
        if (vF > 0.5) vF -= 34 * brake * dt;
        else vF = Math.max(-maxSpd * 0.4, vF - accel * 0.7 * brake * dt);
      }
    }
    // Rolling drag + overspeed decay.
    const drag = this.grounded ? 0.55 : 0.08;
    vF -= vF * drag * dt;
    if (vF > maxSpd) vF = Math.max(maxSpd, vF - 22 * dt);

    // ------------------------------------------------------------ steering
    // Low-speed floor while on throttle so karts can pivot away from walls.
    const steerSpeed = Math.max(Math.abs(vF), throttle > 0 && this.grounded ? 5 : 0);
    const speedFactor = THREE.MathUtils.clamp(steerSpeed / 7, 0, 1);
    const highSpeedDamp = 1 / (1 + Math.abs(vF) * 0.016);
    let yawRate = 0;
    if (this.driftActive) {
      const into = steer * this.driftDir; // 1 steering into drift, -1 against
      yawRate = this.driftDir * this.stats.turnRate * (0.9 + 0.65 * (into * 0.5 + 0.5)) * speedFactor;
    } else {
      const grip = this.slipTimer > 0 ? 0.45 : (info.ice ? 0.72 : 1);
      yawRate = steer * this.stats.turnRate * speedFactor * highSpeedDamp * grip * Math.sign(vF || 1);
      if (!this.grounded) yawRate *= 0.35; // limited air control
    }
    this.heading -= yawRate * dt;

    // --------------------------------------------------------------- grip
    let gripRate;
    if (!this.grounded) gripRate = 0.1;
    else if (this.driftActive) gripRate = 1.7;
    else if (this.slipTimer > 0) gripRate = 1.1;
    else if (info.ice) gripRate = 2.6;
    else gripRate = 9.5;
    vL -= vL * Math.min(1, gripRate * dt);
    if (this.driftActive && this.grounded) {
      vL += this.driftDir * 6.5 * dt; // outward slide
      vL = THREE.MathUtils.clamp(vL, -11, 11);
    }

    // Recompose velocity.
    const newForward = this.forwardVec(new THREE.Vector3());
    const newRight = new THREE.Vector3(Math.cos(this.heading), 0, -Math.sin(this.heading));
    const vy = this.vel.y;
    this.vel.copy(newForward.multiplyScalar(vF)).addScaledVector(newRight, vL);
    this.vel.y = vy;

    // ------------------------------------------------------------ vertical
    const prevY = this.pos.y;
    this.pos.x += this.vel.x * dt;
    this.pos.z += this.vel.z * dt;

    const info2 = track.getInfo(this.pos, this.hint);
    this.hint = info2.index;
    this.info = info2;
    const groundY = info2.groundY;

    if (this.grounded) {
      const dy = groundY - this.prevGroundY;
      this.groundVy = dt > 0 ? dy / dt : 0;
      if (groundY < prevY - 0.42) {
        // Left the ground (ramp crest or ledge).
        this.grounded = false;
        this.vel.y = Math.max(0, Math.min(this.groundVy, 16));
        this.airTime = 0;
        if (this.groundVy > 4) events.push({ type: 'launch' });
      } else {
        this.pos.y = groundY;
        this.vel.y = 0;
      }
    }
    if (!this.grounded) {
      this.airTime += dt;
      this.vel.y -= GRAVITY * dt;
      this.pos.y += this.vel.y * dt;
      if (this.pos.y <= groundY) {
        const impact = -this.vel.y;
        this.pos.y = groundY;
        this.vel.y = 0;
        this.grounded = true;
        this.airTime = 0;
        if (impact > 7) events.push({ type: 'land', impact });
      }
    }
    this.prevGroundY = groundY;

    // ---------------------------------------------------------------- wall
    if (info2.wall) {
      const limit = info2.width / 2 - 0.7;
      if (Math.abs(info2.lateral) > limit) {
        const side = Math.sign(info2.lateral);
        const excess = Math.abs(info2.lateral) - limit;
        this.pos.addScaledVector(info2.right, -side * excess);
        const n = info2.right.clone().multiplyScalar(side);
        const vn = this.vel.dot(n);
        if (vn > 0) {
          this.vel.addScaledVector(n, -vn * 1.5);
          if (vn > 7) events.push({ type: 'wallHit', force: vn });
        }
      }
    }

    // ---------------------------------------------------------------- fall
    if (this.pos.y < track.killY || (info2.void && this.pos.y < groundY + 0.01 && info2.groundY <= track.killY + 1)) {
      events.push({ type: 'fell' });
    }

    return events;
  }

  drainEvents() {
    const e = this.events;
    this.events = [];
    return e;
  }
}
