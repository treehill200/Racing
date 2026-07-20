// Kart: low-poly procedural kart model + driver, visual state (wheels, lean,
// spin-out, celebration, shield/ghost effects) and shared update logic.

import * as THREE from 'three';
import { KartPhysics, DRIFT_TIERS } from './KartPhysics.js';
import { KART_BODIES, KART_WHEELS, KART_TRAILS } from '../characters/RacerData.js';

const UP = new THREE.Vector3(0, 1, 0);
const TMP = new THREE.Vector3();

function lambert(color, opts = {}) {
  return new THREE.MeshLambertMaterial({ color, ...opts });
}

export class Kart {
  constructor(scene, racer, kartConfig, { isPlayer = false } = {}) {
    this.scene = scene;
    this.racer = racer;
    this.config = kartConfig;
    this.isPlayer = isPlayer;
    this.name = racer.name;

    const body = KART_BODIES.find(b => b.id === kartConfig.body) || KART_BODIES[0];
    const s = racer.stats;
    this.physics = new KartPhysics({
      maxSpeed: 30 + (s.speed + (body.mod.speed || 0)) * 1.15,
      accel: 13 + (s.accel + (body.mod.accel || 0)) * 1.5,
      turnRate: 1.6 + (s.handling + (body.mod.handling || 0)) * 0.11,
      weight: 1 + (s.weight + (body.mod.weight || 0) - 3) * 0.17
    });

    this.trail = KART_TRAILS.find(t => t.id === kartConfig.trail) || KART_TRAILS[0];

    // Race state
    this.lap = 1;
    this.nextCheckpoint = 0;
    this.progress = 0;          // lap - 1 + frac
    this.frac = 0;
    this.position = 1;
    this.lapStartTime = 0;
    this.bestLapMs = null;
    this.lapTimes = [];
    this.finishTimeMs = null;
    this.item = null;           // held power-up id
    this.rouletteTimer = 0;
    this.wrongWayTimer = 0;
    this.respawnGrace = 0;
    this.stuckTimer = 0;

    this.visual = buildKartVisual(racer, kartConfig);
    this.group = this.visual.group;
    scene.add(this.group);

    this._materials = [];
    this.group.traverse(o => {
      if (o.material) this._materials.push(o.material);
    });
    this._ghosted = false;
    this._celebrating = false;
    this._celebrationT = 0;
    this._smokeAcc = 0;
    this._flameAcc = 0;
    this._trailAcc = 0;
  }

  setPose(pos, heading) {
    this.physics.pos.copy(pos);
    this.physics.heading = heading;
    this.physics.vel.set(0, 0, 0);
    this.physics.prevGroundY = pos.y;
    this.group.position.copy(pos);
    this.group.rotation.set(0, heading, 0);
  }

  respawn(track) {
    const cp = track.checkpointPose(this.nextCheckpoint > 0 ? this.nextCheckpoint - 1 : 0, this.gridSlot ?? 0);
    this.physics.pos.copy(cp.pos);
    this.physics.pos.y += 0.5;
    this.physics.heading = cp.heading;
    this.physics.vel.set(0, 0, 0);
    this.physics.hint = cp.index;
    this.physics.grounded = false;
    this.physics.driftActive = false;
    this.physics.driftCharge = 0;
    this.physics.driftTier = 0;
    this.physics.spinTimer = 0;
    this.physics.invulnTimer = 2;
    this.respawnGrace = 1;
  }

  loseEnergy(n) {
    const lost = Math.min(this.physics.energy, n);
    this.physics.energy -= lost;
    return lost;
  }

  startCelebration() {
    this._celebrating = true;
    this._celebrationT = 0;
  }

  // input: { throttle, brake, steer, drift }
  updatePhysics(dt, input, track) {
    this.respawnGrace = Math.max(0, this.respawnGrace - dt);
    return this.physics.update(dt, input, track);
  }

  updateVisual(dt, particles, elapsed) {
    const p = this.physics;
    const g = this.group;
    g.position.copy(p.pos);

    // Base orientation: heading + terrain pitch/roll approximation.
    const info = p.info;
    let pitch = 0;
    if (info && p.grounded) {
      // Pitch from track slope along kart forward direction.
      const f = p.forwardVec(TMP);
      pitch = -Math.atan2(info.slopeY !== undefined ? info.slopeY * (f.dot(info.dir)) : 0, 1);
    } else if (!p.grounded) {
      pitch = THREE.MathUtils.clamp(-p.vel.y * 0.02, -0.35, 0.3);
    }

    const steerLean = (this.visual ? 1 : 1) * (p.driftActive ? p.driftDir * 0.16 : 0);
    g.rotation.set(pitch, p.heading + (p.spinTimer > 0 ? p.spinAngle : 0), -steerLean - (this._steerVis || 0) * 0.06);

    // Hop squash on celebration.
    if (this._celebrating) {
      this._celebrationT += dt;
      const t = this._celebrationT;
      const cel = this.racer.celebration;
      if (cel === 'spin') g.rotation.y += t * 6;
      else if (cel === 'bounce') g.position.y += Math.abs(Math.sin(t * 7)) * 0.7;
      else if (cel === 'flip') g.rotation.x += Math.sin(Math.min(t * 4, Math.PI * 2));
      else if (cel === 'orbit') { g.position.y += Math.abs(Math.sin(t * 3)) * 1.1; g.rotation.y += t * 3; }
      else if (cel === 'float') g.position.y += (Math.sin(t * 2) * 0.5 + 0.5) * 1.2;
      else if (cel === 'roar') g.rotation.x -= Math.abs(Math.sin(t * 3)) * 0.2;
      else if (cel === 'wave') g.rotation.z += Math.sin(t * 5) * 0.15;
      else if (cel === 'blaze') { g.rotation.y += Math.sin(t * 10) * 0.2; }
      if (this.visual.driverArms) this.visual.driverArms.rotation.x = -2.4 + Math.sin(this._celebrationT * 8) * 0.4;
    }

    // Wheels.
    const speed = p.speed * Math.sign(p.vel.dot(p.forwardVec(TMP)) || 1);
    const spin = speed * dt / 0.34;
    for (const w of this.visual.wheels) w.rotation.x += spin;
    this._steerVis = this._steerVis || 0;
    for (const fw of this.visual.frontPivots) fw.rotation.y = -(this._steerVis) * 0.45;

    // Effects --------------------------------------------------------------
    if (!particles) return;
    const speedRatio = p.speed / Math.max(1, p.stats.maxSpeed);

    // Drift smoke + sparks.
    if (p.driftActive && p.grounded && p.speed > 8) {
      this._smokeAcc += dt * (14 + p.speed * 0.3);
      const right = TMP.set(Math.cos(p.heading), 0, -Math.sin(p.heading));
      while (this._smokeAcc >= 1) {
        this._smokeAcc -= 1;
        const side = Math.random() < 0.5 ? 1 : -1;
        const wp = new THREE.Vector3().copy(p.pos)
          .addScaledVector(right, side * 0.75)
          .addScaledVector(p.forwardVec(new THREE.Vector3()), -0.7);
        wp.y += 0.15;
        particles.emit('smoke', wp, {
          count: 1, color: info && info.ice ? 0xe3f2fd : 0xcfcfcf, speed: 0.8,
          spread: 1.2, up: 1.4, size: 0.9, life: 0.7, grow: 2.2
        });
        if (p.driftTier > 0) {
          const tier = DRIFT_TIERS[p.driftTier];
          particles.emit('spark', wp, {
            count: 2, color: tier.color, speed: 3.5, spread: 2.5, up: 2.5,
            size: 0.8, life: 0.35
          });
        }
      }
    } else {
      this._smokeAcc = 0;
    }

    // Boost flames.
    if (p.boostTimer > 0) {
      this._flameAcc += dt * 40;
      const back = p.forwardVec(new THREE.Vector3()).multiplyScalar(-1);
      while (this._flameAcc >= 1) {
        this._flameAcc -= 1;
        const fp = new THREE.Vector3().copy(p.pos).addScaledVector(back, 1.25);
        fp.y += 0.35;
        particles.emit('flame', fp, {
          count: 1, colors: [0xffab40, 0xff7043, 0xffd740], dir: back,
          speed: 6, spread: 1, up: 0.5, size: 1.2, life: 0.3, grow: -1.5
        });
      }
    }

    // Boost trail (cosmetic) at speed.
    if (speedRatio > 0.55) {
      this._trailAcc += dt * 22 * speedRatio;
      const back = p.forwardVec(new THREE.Vector3()).multiplyScalar(-1);
      while (this._trailAcc >= 1) {
        this._trailAcc -= 1;
        const tp = new THREE.Vector3().copy(p.pos).addScaledVector(back, 1.1);
        tp.y += 0.4;
        particles.emit('spark', tp, {
          count: 1, colors: this.trail.colors, speed: 0.6, spread: 0.7,
          up: 0.6, size: 0.55, life: 0.45
        });
      }
    }

    // Offroad dust.
    if (info && p.grounded && !info.onRoad && !info.onShortcut && p.speed > 6) {
      this._smokeAcc += dt * 8;
      while (this._smokeAcc >= 1) {
        this._smokeAcc -= 1;
        const dp = p.pos.clone(); dp.y += 0.1;
        particles.emit('smoke', dp, {
          count: 1, color: 0xbfa77a, speed: 1, spread: 1.5, up: 1.2,
          size: 0.8, life: 0.55, grow: 1.6
        });
      }
    }

    // Shield bubble.
    this.visual.shield.visible = p.shielded;
    if (p.shielded) {
      this.visual.shield.rotation.y += dt * 1.5;
      const sc = 1 + Math.sin(elapsed * 6) * 0.04;
      this.visual.shield.scale.setScalar(sc);
    }

    // Ghost transparency.
    const ghost = p.ghostTimer > 0;
    if (ghost !== this._ghosted) {
      this._ghosted = ghost;
      for (const m of this._materials) {
        if (m === this.visual.shield.material) continue;
        m.transparent = ghost;
        m.opacity = ghost ? 0.4 : 1;
        m.needsUpdate = true;
      }
    }
    // Respawn blink.
    const blink = p.invulnTimer > 0 && !ghost;
    this.group.visible = blink ? Math.sin(elapsed * 24) > -0.5 : true;
  }

  setSteerVisual(steer) { this._steerVis = steer; }

  dispose() {
    this.scene.remove(this.group);
    this.group.traverse(o => {
      if (o.geometry) o.geometry.dispose();
      if (o.material) {
        if (Array.isArray(o.material)) o.material.forEach(m => m.dispose());
        else o.material.dispose();
      }
    });
  }
}

// --------------------------------------------------------------------------
// Visual construction
// --------------------------------------------------------------------------

export function buildKartVisual(racer, config) {
  const group = new THREE.Group();
  const colorDef = config.colorHex !== undefined ? config.colorHex : 0xd32f2f;
  const bodyMat = lambert(colorDef);
  const darkMat = lambert(0x37474f);
  const accentMat = lambert(racer.accent);

  const bodyGroup = new THREE.Group();
  group.add(bodyGroup);

  // ------- chassis by body type
  const bodyType = config.body || 'classic';
  if (bodyType === 'speedster') {
    const hull = new THREE.Mesh(new THREE.BoxGeometry(1.35, 0.42, 3.0), bodyMat);
    hull.position.y = 0.42;
    bodyGroup.add(hull);
    const nose = new THREE.Mesh(new THREE.ConeGeometry(0.55, 1.1, 4), bodyMat);
    nose.rotation.x = Math.PI / 2; nose.rotation.y = Math.PI / 4;
    nose.position.set(0, 0.42, 1.95);
    bodyGroup.add(nose);
    const cowl = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.25, 1.0), darkMat);
    cowl.position.set(0, 0.68, 0.7);
    bodyGroup.add(cowl);
  } else if (bodyType === 'tank') {
    const hull = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.6, 2.6), bodyMat);
    hull.position.y = 0.5;
    bodyGroup.add(hull);
    const bumper = new THREE.Mesh(new THREE.BoxGeometry(2.0, 0.35, 0.4), darkMat);
    bumper.position.set(0, 0.42, 1.45);
    bodyGroup.add(bumper);
    for (const sx of [-0.75, 0.75]) {
      const pipe = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.12, 0.6, 8), darkMat);
      pipe.position.set(sx, 0.95, -1.15);
      pipe.rotation.x = -0.3;
      bodyGroup.add(pipe);
    }
  } else if (bodyType === 'pod') {
    const hull = new THREE.Mesh(new THREE.SphereGeometry(0.85, 12, 10), bodyMat);
    hull.scale.set(1, 0.72, 1.35);
    hull.position.y = 0.55;
    bodyGroup.add(hull);
    const rim = new THREE.Mesh(new THREE.TorusGeometry(0.72, 0.1, 8, 16), accentMat);
    rim.rotation.x = Math.PI / 2;
    rim.position.y = 0.62;
    rim.scale.set(1, 1.35, 1);
    bodyGroup.add(rim);
  } else { // classic
    const hull = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.45, 2.5), bodyMat);
    hull.position.y = 0.45;
    bodyGroup.add(hull);
    const nose = new THREE.Mesh(new THREE.BoxGeometry(1.0, 0.32, 0.7), bodyMat);
    nose.position.set(0, 0.42, 1.55);
    bodyGroup.add(nose);
    const dash = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.3, 0.5), darkMat);
    dash.position.set(0, 0.72, 0.65);
    bodyGroup.add(dash);
  }

  const seat = new THREE.Mesh(new THREE.BoxGeometry(0.85, 0.6, 0.22), darkMat);
  seat.position.set(0, 0.85, -0.72);
  bodyGroup.add(seat);

  // ------- wheels
  const wheelDef = KART_WHEELS.find(w => w.id === config.wheel) || KART_WHEELS[0];
  const wr = 0.34 * wheelDef.size;
  const tireMat = lambert(wheelDef.color);
  const rimMat = wheelDef.glow
    ? new THREE.MeshBasicMaterial({ color: wheelDef.rim })
    : lambert(wheelDef.rim);
  const wheels = [];
  const frontPivots = [];
  const tireGeo = new THREE.CylinderGeometry(wr, wr, 0.3, 12);
  const rimGeo = new THREE.CylinderGeometry(wr * 0.55, wr * 0.55, 0.32, 8);
  const positions = [
    [-0.85, wr, 1.0, true], [0.85, wr, 1.0, true],
    [-0.85, wr, -0.95, false], [0.85, wr, -0.95, false]
  ];
  for (const [x, y, z, isFront] of positions) {
    const pivot = new THREE.Group();
    pivot.position.set(x, y, z);
    const wheel = new THREE.Group();
    const tire = new THREE.Mesh(tireGeo, tireMat);
    tire.rotation.z = Math.PI / 2;
    const rim = new THREE.Mesh(rimGeo, rimMat);
    rim.rotation.z = Math.PI / 2;
    wheel.add(tire); wheel.add(rim);
    pivot.add(wheel);
    bodyGroup.add(pivot);
    wheels.push(wheel);
    if (isFront) frontPivots.push(pivot);
  }

  // ------- spoiler
  const spoilerType = config.spoiler || 'none';
  if (spoilerType === 'wing') {
    const wing = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.08, 0.4), accentMat);
    wing.position.set(0, 1.05, -1.25);
    bodyGroup.add(wing);
    for (const sx of [-0.5, 0.5]) {
      const strut = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.4, 0.08), darkMat);
      strut.position.set(sx, 0.82, -1.25);
      bodyGroup.add(strut);
    }
  } else if (spoilerType === 'bigwing') {
    const wing = new THREE.Mesh(new THREE.BoxGeometry(2.1, 0.1, 0.55), accentMat);
    wing.position.set(0, 1.35, -1.3);
    bodyGroup.add(wing);
    for (const sx of [-0.7, 0.7]) {
      const strut = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.75, 0.1), darkMat);
      strut.position.set(sx, 0.95, -1.3);
      bodyGroup.add(strut);
    }
    const plate1 = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.3, 0.55), accentMat);
    plate1.position.set(-1.05, 1.42, -1.3);
    bodyGroup.add(plate1);
    const plate2 = plate1.clone();
    plate2.position.x = 1.05;
    bodyGroup.add(plate2);
  } else if (spoilerType === 'fin') {
    const finShape = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.7, 0.9), accentMat);
    finShape.position.set(0, 1.0, -1.15);
    finShape.rotation.x = -0.25;
    bodyGroup.add(finShape);
  } else if (spoilerType === 'rocket') {
    for (const sx of [-0.55, 0.55]) {
      const pod = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.2, 0.8, 10), lambert(0xb0bec5));
      pod.rotation.x = Math.PI / 2;
      pod.position.set(sx, 0.95, -1.2);
      bodyGroup.add(pod);
      const tip = new THREE.Mesh(new THREE.ConeGeometry(0.16, 0.3, 10), lambert(0xff5252));
      tip.rotation.x = Math.PI / 2;
      tip.position.set(sx, 0.95, -0.72);
      bodyGroup.add(tip);
    }
  }

  // ------- driver
  const driver = new THREE.Group();
  driver.position.set(0, 0.85, -0.35);
  bodyGroup.add(driver);
  const suitMat = lambert(racer.color);
  const skinMat = lambert(racer.skin);
  const torso = new THREE.Mesh(new THREE.CylinderGeometry(0.26, 0.34, 0.55, 10), suitMat);
  torso.position.y = 0.25;
  driver.add(torso);
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.26, 12, 10), skinMat);
  head.position.y = 0.75;
  driver.add(head);
  const arms = new THREE.Group();
  arms.position.y = 0.42;
  driver.add(arms);
  for (const sx of [-1, 1]) {
    const arm = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, 0.5, 8), suitMat);
    arm.position.set(sx * 0.3, 0, 0.22);
    arm.rotation.x = -1.0;
    arm.rotation.z = sx * 0.35;
    arms.add(arm);
  }

  // Per-racer flair.
  const flairMat = lambert(racer.accent);
  switch (racer.id) {
    case 'nova': {
      const visor = new THREE.Mesh(new THREE.SphereGeometry(0.28, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.55), lambert(0xffffff));
      visor.position.y = 0.78;
      driver.add(visor);
      const ant = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.3, 6), flairMat);
      ant.position.y = 1.1;
      driver.add(ant);
      const bob = new THREE.Mesh(new THREE.SphereGeometry(0.06, 8, 6), flairMat);
      bob.position.y = 1.26;
      driver.add(bob);
      break;
    }
    case 'bolt': {
      head.geometry = new THREE.BoxGeometry(0.42, 0.42, 0.42);
      head.material = lambert(0xb0bec5);
      const eye = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.1, 0.05), new THREE.MeshBasicMaterial({ color: 0x00e5ff }));
      eye.position.set(0, 0.78, 0.21);
      driver.add(eye);
      const ant = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.24, 6), flairMat);
      ant.position.y = 1.05;
      driver.add(ant);
      break;
    }
    case 'miko': {
      for (const sx of [-1, 1]) {
        const ear = new THREE.Mesh(new THREE.ConeGeometry(0.1, 0.2, 6), lambert(0xff7043));
        ear.position.set(sx * 0.16, 1.0, 0);
        driver.add(ear);
      }
      const tail = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.12, 0.6, 8), lambert(0xff7043));
      tail.position.set(0, 0.15, -0.4);
      tail.rotation.x = 0.9;
      driver.add(tail);
      break;
    }
    case 'reef': {
      const cap = new THREE.Mesh(new THREE.SphereGeometry(0.27, 10, 6, 0, Math.PI * 2, 0, Math.PI * 0.4), lambert(0x26a69a));
      cap.position.y = 0.85;
      driver.add(cap);
      const brim = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.04, 0.25), lambert(0x26a69a));
      brim.position.set(0, 0.86, 0.3);
      driver.add(brim);
      break;
    }
    case 'ember': {
      const hair = new THREE.Mesh(new THREE.ConeGeometry(0.2, 0.45, 8), new THREE.MeshBasicMaterial({ color: 0xffab00 }));
      hair.position.y = 1.08;
      driver.add(hair);
      const hair2 = new THREE.Mesh(new THREE.ConeGeometry(0.12, 0.3, 8), new THREE.MeshBasicMaterial({ color: 0xff1744 }));
      hair2.position.set(0.1, 1.12, 0.05);
      hair2.rotation.z = -0.3;
      driver.add(hair2);
      break;
    }
    case 'sprout': {
      driver.scale.setScalar(0.8);
      const leaf = new THREE.Mesh(new THREE.ConeGeometry(0.12, 0.3, 4), lambert(0x43a047));
      leaf.position.y = 1.1;
      leaf.rotation.z = 0.4;
      driver.add(leaf);
      break;
    }
    case 'rexel': {
      head.material = lambert(0x9ccc65);
      const snout = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.16, 0.3), lambert(0x9ccc65));
      snout.position.set(0, 0.68, 0.3);
      driver.add(snout);
      for (let i = 0; i < 3; i++) {
        const spike = new THREE.Mesh(new THREE.ConeGeometry(0.07, 0.16, 4), flairMat);
        spike.position.set(0, 1.0 - i * 0.06, -0.15 - i * 0.12);
        spike.rotation.x = -0.5;
        driver.add(spike);
      }
      break;
    }
    case 'luna': {
      const hat = new THREE.Mesh(new THREE.ConeGeometry(0.24, 0.55, 10), lambert(0x5c6bc0));
      hat.position.y = 1.1;
      hat.rotation.z = 0.15;
      driver.add(hat);
      const moon = new THREE.Mesh(new THREE.TorusGeometry(0.08, 0.03, 6, 12, Math.PI * 1.4), new THREE.MeshBasicMaterial({ color: 0xfff59d }));
      moon.position.set(0.18, 0.85, 0.18);
      driver.add(moon);
      break;
    }
  }

  // Shield bubble (hidden by default).
  const shield = new THREE.Mesh(
    new THREE.SphereGeometry(1.9, 16, 12),
    new THREE.MeshBasicMaterial({ color: 0x40c4ff, transparent: true, opacity: 0.22, depthWrite: false })
  );
  shield.position.y = 0.7;
  shield.visible = false;
  group.add(shield);

  // Shadows: only the kart body casts, to keep light count cheap.
  bodyGroup.traverse(o => { if (o.isMesh) o.castShadow = true; });

  return { group, bodyGroup, wheels, frontPivots, driver, driverArms: arms, shield, bodyMat };
}
