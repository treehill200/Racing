// Item boxes, energy bolts, power-up execution, projectiles and slime
// patches. Meshes are created once and recycled (boxes/bolts respawn).

import * as THREE from 'three';
import { ITEM_TABLES, POWERUPS, pickWeighted } from '../characters/RacerData.js';

const TMP = new THREE.Vector3();
const BOX_RESPAWN = 5;
const BOLT_RESPAWN = 10;

export class ItemManager {
  constructor(scene, track, race) {
    this.scene = scene;
    this.track = track;
    this.race = race;
    this.projectiles = [];
    this.slimes = [];

    // ---- item boxes
    this.boxGeo = new THREE.IcosahedronGeometry(0.85, 0);
    this.boxMat = new THREE.MeshLambertMaterial({
      color: 0x7c4dff, transparent: true, opacity: 0.85, emissive: 0x31108a
    });
    this.boxes = [];
    for (const spot of track.def.boxes || []) {
      const idx = track.fracToIndex(spot.t);
      const s = track.samples[idx];
      for (const lat of spot.lats) {
        const mesh = new THREE.Mesh(this.boxGeo, this.boxMat);
        const pos = s.pos.clone().addScaledVector(s.right, lat);
        pos.y += 1.1;
        mesh.position.copy(pos);
        scene.add(mesh);
        this.boxes.push({ mesh, pos, frac: spot.t, lateral: lat, active: true, timer: 0 });
      }
    }

    // ---- energy bolts
    this.boltGeo = new THREE.OctahedronGeometry(0.42, 0);
    this.boltMat = new THREE.MeshBasicMaterial({ color: 0xffe24d });
    this.bolts = [];
    for (const line of track.def.bolts || []) {
      for (let i = 0; i < line.count; i++) {
        const t = line.t0 + (line.t1 - line.t0) * (i / Math.max(1, line.count - 1));
        const idx = track.fracToIndex(t);
        const s = track.samples[idx];
        const mesh = new THREE.Mesh(this.boltGeo, this.boltMat);
        const pos = s.pos.clone().addScaledVector(s.right, line.lat);
        pos.y += 0.9;
        mesh.position.copy(pos);
        scene.add(mesh);
        this.bolts.push({ mesh, pos, active: true, timer: 0 });
      }
    }

    // ---- projectile prototypes
    this.orbGeo = new THREE.SphereGeometry(0.5, 10, 8);
    this.orbMat = new THREE.MeshBasicMaterial({ color: 0xd576ff });
    this.rocketGeo = new THREE.ConeGeometry(0.4, 1.2, 8);
    this.rocketMat = new THREE.MeshLambertMaterial({ color: 0xffa726 });
    this.slimeGeo = new THREE.CircleGeometry(1.6, 12);
    this.slimeMat = new THREE.MeshLambertMaterial({ color: 0x7ccb2e, transparent: true, opacity: 0.9 });
  }

  // ------------------------------------------------------------- helpers

  tierFor(position, total) {
    if (position <= Math.max(2, total * 0.25)) return 'front';
    if (position >= total - 2) return 'back';
    return 'mid';
  }

  rollItem(kart) {
    const table = ITEM_TABLES[this.tierFor(kart.position, this.race.karts.length)];
    return pickWeighted(table);
  }

  nearestBoxAhead(kart, track, maxDist) {
    const maxFrac = maxDist / track.totalLength;
    let best = null, bestD = Infinity;
    for (const box of this.boxes) {
      if (!box.active) continue;
      const d = (box.frac - kart.frac + 1) % 1;
      if (d > 0.001 && d < maxFrac && d < bestD) { bestD = d; best = box; }
    }
    return best;
  }

  use(kart) {
    if (!kart.item || kart.rouletteTimer > 0) return false;
    const id = kart.item;
    kart.item = null;
    const race = this.race;
    const p = kart.physics;

    switch (id) {
      case 'turbo':
        p.applyBoost(14, 2.3);
        race.sfxFor(kart, 'boost3');
        race.notifyFor(kart, 'Turbo Core!', 'boost');
        break;
      case 'shield':
        p.shielded = true;
        race.sfxFor(kart, 'shield');
        break;
      case 'phantom':
        p.ghostTimer = 3.5;
        race.sfxFor(kart, 'phantom');
        race.notifyFor(kart, 'Phantom Shift!', 'boost');
        break;
      case 'slime': {
        const back = p.forwardVec(TMP).clone().multiplyScalar(-2.2);
        const pos = p.pos.clone().add(back);
        const mesh = new THREE.Mesh(this.slimeGeo, this.slimeMat);
        mesh.rotation.x = -Math.PI / 2;
        const info = this.track.getInfo(pos, p.hint);
        pos.y = info.groundY + 0.06;
        mesh.position.copy(pos);
        this.scene.add(mesh);
        this.slimes.push({ mesh, pos, radius: 1.7, timer: 18, owner: kart, armTime: 0.5 });
        race.sfxFor(kart, 'slime');
        break;
      }
      case 'orb': {
        const fwd = p.forwardVec(new THREE.Vector3());
        const pos = p.pos.clone().addScaledVector(fwd, 2.2);
        pos.y += 0.8;
        const mesh = new THREE.Mesh(this.orbGeo, this.orbMat);
        mesh.position.copy(pos);
        this.scene.add(mesh);
        this.projectiles.push({
          type: 'orb', mesh, vel: fwd.clone().multiplyScalar(46 + p.speed),
          owner: kart, life: 3.5, hint: p.hint
        });
        race.sfxFor(kart, 'orb');
        break;
      }
      case 'rocket': {
        const target = race.kartAheadOf(kart);
        const fwd = p.forwardVec(new THREE.Vector3());
        const pos = p.pos.clone().addScaledVector(fwd, 2.2);
        pos.y += 1.2;
        const mesh = new THREE.Mesh(this.rocketGeo, this.rocketMat);
        mesh.position.copy(pos);
        // Little wings so it reads as a beetle.
        const wing = new THREE.Mesh(
          new THREE.BoxGeometry(1.1, 0.06, 0.4),
          new THREE.MeshLambertMaterial({ color: 0x8d6e63 })
        );
        wing.position.y = -0.1;
        mesh.add(wing);
        this.scene.add(mesh);
        this.projectiles.push({
          type: 'rocket', mesh, vel: fwd.clone().multiplyScalar(50),
          owner: kart, target, life: 6, hint: p.hint, wing
        });
        race.sfxFor(kart, 'rocket');
        break;
      }
      case 'storm': {
        let hitAny = false;
        for (const other of race.karts) {
          if (other === kart || other.physics.finished) continue;
          if (other.position < kart.position) {
            if (other.physics.ghostTimer > 0) continue;
            if (other.physics.shielded) {
              other.physics.shielded = false;
              race.sfxFor(other, 'shieldPop');
              continue;
            }
            other.physics.stormTimer = 3.2;
            other.stormVisual = 3.2;
            race.notifyFor(other, 'Storm Cloud! Slowed!', 'hit');
            hitAny = true;
          }
        }
        race.sfxFor(kart, 'storm');
        if (hitAny) race.notifyFor(kart, 'Storm unleashed!', 'boost');
        break;
      }
      case 'magnet': {
        kart.magnetTimer = 4.5;
        p.applyBoost(5, 4.5);
        race.sfxFor(kart, 'magnet');
        race.notifyFor(kart, 'Magnet Beam!', 'boost');
        break;
      }
      default:
        break;
    }
    return true;
  }

  // -------------------------------------------------------------- update

  update(dt, elapsed) {
    const race = this.race;
    const karts = race.karts;

    // Spin/respawn boxes.
    for (const box of this.boxes) {
      if (!box.active) {
        box.timer -= dt;
        if (box.timer <= 0) {
          box.active = true;
          box.mesh.visible = true;
          box.mesh.scale.setScalar(0.01);
        }
        continue;
      }
      if (box.mesh.scale.x < 1) box.mesh.scale.setScalar(Math.min(1, box.mesh.scale.x + dt * 3));
      box.mesh.rotation.y += dt * 2;
      box.mesh.rotation.x += dt * 0.9;
      box.mesh.position.y = box.pos.y + Math.sin(elapsed * 2.4 + box.pos.x) * 0.15;
      for (const kart of karts) {
        if (kart.physics.finished || kart.item || kart.rouletteTimer > 0) continue;
        if (box.mesh.position.distanceToSquared(kart.physics.pos) < 4.6) {
          box.active = false;
          box.timer = BOX_RESPAWN;
          box.mesh.visible = false;
          kart.item = this.rollItem(kart);
          kart.rouletteTimer = 1.15;
          race.sfxFor(kart, 'item');
          break;
        }
      }
    }

    // Bolts.
    const respawn = race.mode === 'energyrush' ? 3.5 : BOLT_RESPAWN;
    for (const bolt of this.bolts) {
      if (!bolt.active) {
        bolt.timer -= dt;
        if (bolt.timer <= 0) { bolt.active = true; bolt.mesh.visible = true; }
        continue;
      }
      bolt.mesh.rotation.y += dt * 3;
      bolt.mesh.position.y = bolt.pos.y + Math.sin(elapsed * 3 + bolt.pos.z) * 0.12;
      for (const kart of karts) {
        if (kart.physics.finished || kart.physics.energy >= 10) continue;
        let d2 = bolt.mesh.position.distanceToSquared(kart.physics.pos);
        // Magnet pulls bolts in.
        if (kart.magnetTimer > 0 && d2 < 160 && d2 > 3) {
          TMP.subVectors(kart.physics.pos, bolt.mesh.position).normalize();
          bolt.mesh.position.addScaledVector(TMP, dt * 24);
          d2 = bolt.mesh.position.distanceToSquared(kart.physics.pos);
        }
        if (d2 < 4.2) {
          bolt.active = false;
          bolt.timer = respawn;
          bolt.mesh.visible = false;
          bolt.mesh.position.copy(bolt.pos);
          kart.physics.energy = Math.min(10, kart.physics.energy + 1);
          kart.boltsCollected = (kart.boltsCollected || 0) + 1;
          race.onBoltCollected(kart);
          break;
        }
      }
    }

    // Magnet: reel toward the kart ahead.
    for (const kart of karts) {
      if (kart.magnetTimer > 0) {
        kart.magnetTimer -= dt;
        const ahead = race.kartAheadOf(kart);
        if (ahead) {
          TMP.subVectors(ahead.physics.pos, kart.physics.pos);
          const d = TMP.length();
          if (d > 4 && d < 45) {
            kart.physics.vel.addScaledVector(TMP.normalize(), dt * 7);
          }
        }
      }
    }

    // Projectiles.
    for (let i = this.projectiles.length - 1; i >= 0; i--) {
      const pr = this.projectiles[i];
      pr.life -= dt;
      if (pr.life <= 0) { this._removeProjectile(i); continue; }

      if (pr.type === 'rocket' && pr.target && !pr.target.physics.finished) {
        TMP.subVectors(pr.target.physics.pos, pr.mesh.position);
        TMP.y = 0;
        const dist = TMP.length();
        TMP.normalize();
        const steer = Math.min(1, dt * (dist < 20 ? 6 : 3));
        pr.vel.lerp(TMP.multiplyScalar(52), steer);
      }
      pr.mesh.position.addScaledVector(pr.vel, dt);
      // Hug the ground.
      const info = this.track.getInfo(pr.mesh.position, pr.hint);
      pr.hint = info.index;
      const targetY = info.groundY + (pr.type === 'rocket' ? 1.4 : 0.7);
      pr.mesh.position.y += (targetY - pr.mesh.position.y) * Math.min(1, dt * 8);
      if (pr.type === 'rocket') {
        pr.mesh.rotation.y = Math.atan2(pr.vel.x, pr.vel.z);
        pr.mesh.rotation.x = Math.PI / 2;
        if (pr.wing) pr.wing.rotation.z = Math.sin(elapsed * 40) * 0.6;
      } else {
        pr.mesh.rotation.y += dt * 8;
      }
      // Wall check: die when far off road.
      if (!info.onRoad && !info.onShortcut && Math.abs(info.lateral) > info.width / 2 + 6) {
        this._explode(pr);
        this._removeProjectile(i);
        continue;
      }
      // Kart hits.
      for (const kart of karts) {
        if (kart === pr.owner || kart.physics.finished) continue;
        if (kart.physics.ghostTimer > 0) continue;
        if (pr.mesh.position.distanceToSquared(kart.physics.pos) < 3.4) {
          const spun = kart.physics.spinOut(1);
          race.onKartHit(kart, pr.owner, spun);
          this._explode(pr);
          this._removeProjectile(i);
          break;
        }
      }
    }

    // Slime patches.
    for (let i = this.slimes.length - 1; i >= 0; i--) {
      const sl = this.slimes[i];
      sl.timer -= dt;
      sl.armTime -= dt;
      if (sl.timer <= 0) {
        this.scene.remove(sl.mesh);
        this.slimes.splice(i, 1);
        continue;
      }
      sl.mesh.material = this.slimeMat;
      for (const kart of karts) {
        if (kart.physics.ghostTimer > 0 || kart.physics.slipTimer > 0) continue;
        if (sl.armTime > 0 && kart === sl.owner) continue;
        TMP.subVectors(kart.physics.pos, sl.pos);
        TMP.y = 0;
        if (TMP.lengthSq() < sl.radius * sl.radius && Math.abs(kart.physics.pos.y - sl.pos.y) < 1.5) {
          if (kart.physics.shielded) {
            kart.physics.shielded = false;
            race.sfxFor(kart, 'shieldPop');
          } else {
            kart.physics.slipTimer = 1.6;
            kart.physics.vel.multiplyScalar(0.72);
            race.sfxFor(kart, 'slime');
            race.notifyFor(kart, 'Slimed!', 'hit');
          }
        }
      }
    }
  }

  _explode(pr) {
    if (this.race.particles) {
      this.race.particles.emit('spark', pr.mesh.position, {
        count: 14, colors: [0xd576ff, 0xffffff, 0xffa726], speed: 7, spread: 5, up: 4, size: 1, life: 0.5
      });
    }
  }

  _removeProjectile(i) {
    const pr = this.projectiles[i];
    this.scene.remove(pr.mesh);
    this.projectiles.splice(i, 1);
  }

  dispose() {
    for (const box of this.boxes) this.scene.remove(box.mesh);
    for (const bolt of this.bolts) this.scene.remove(bolt.mesh);
    for (const pr of this.projectiles) this.scene.remove(pr.mesh);
    for (const sl of this.slimes) this.scene.remove(sl.mesh);
    this.boxGeo.dispose(); this.boxMat.dispose();
    this.boltGeo.dispose(); this.boltMat.dispose();
    this.orbGeo.dispose(); this.orbMat.dispose();
    this.rocketGeo.dispose(); this.rocketMat.dispose();
    this.slimeGeo.dispose(); this.slimeMat.dispose();
    this.boxes = []; this.bolts = []; this.projectiles = []; this.slimes = [];
  }
}
