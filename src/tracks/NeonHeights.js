// Track 2 — Neon Heights. Futuristic nighttime city on elevated roads with
// sharp turns, a big jump, glowing tunnels, sliding barriers, a risky
// rooftop shortcut and animated traffic far below.

import * as THREE from 'three';
import { placeInstanced, buildingParts, mergeGeos } from './Scenery.js';

export const NeonHeights = {
  id: 'neon',
  name: 'Neon Heights',
  subtitle: 'Hold your line above the city lights',
  laps: 3,
  theme: 'neon',
  ambience: 'city',
  killY: -18,
  groundLevel: -26,
  groundColor: 0x101423,
  terrainRadius: 1400,
  wallColor: 0x3d4a7a,
  env: {
    skyTop: 0x05060f,
    skyBottom: 0x1a1440,
    fog: { color: 0x131030, near: 120, far: 380 },
    sun: { color: 0x8899ff, intensity: 0.7, x: -50, y: 130, z: -30 },
    hemi: { sky: 0x5555cc, ground: 0x1a1a33, intensity: 0.85 },
    ambient: 0x9999ff,
    ambientIntensity: 0.55
  },
  road: { color: 0x23233a, edgeColor: 0x00e5ff, stripeColor: 0xff4081 },

  points: [
    [0, 0, 6, 11, 'wall'],
    [0, 52, 6, 11, 'wall'],
    [12, 92, 8, 12, 'cliff'],
    [46, 112, 10, 13, 'cliff'],
    [86, 106, 10, 13, 'cliff'],    // sweeping right, wide shoulders
    [102, 72, 8, 11, 'wall'],
    [82, 42, 6, 10, 'wall'],       // chicane
    [112, 16, 6, 10, 'wall'],
    [152, 6, 4.5, 10, 'cliff'],
    [166, -34, 4.5, 10, 'cliff'],
    [156, -54, 6.5, 10, 'cliff'],  // ramp up...
    [140, -72, 2.5, 10, 'wall'],   // ...big jump drop
    [96, -86, 8, 10, 'wall'],      // climbing into the glow tunnel
    [50, -82, 8, 10, 'wall'],
    [14, -62, 7, 11, 'wall'],
    [-16, -30, 6, 11, 'wall']
  ],

  shortcuts: [
    {
      // Rooftop dash: high, narrow, saves the chicane.
      points: [ [100, 78, 8], [122, 52, 12], [138, 28, 12], [152, 12, 5.5] ],
      width: 5.5,
      color: 0x2c2c44
    }
  ],

  pads: [
    { t: 0.06, lat: 0, w: 6 },
    { t: 0.335, lat: 0, w: 6 },
    { t: 0.53, lat: 0, w: 7 },     // before the big jump
    { t: 0.78, lat: 0, w: 6 }
  ],

  boxes: [
    { t: 0.1, lats: [-3, 0, 3] },
    { t: 0.4, lats: [-3, 0, 3] },
    { t: 0.66, lats: [-3, 0, 3] },
    { t: 0.88, lats: [-3, 0, 3] }
  ],

  bolts: [
    { t0: 0.02, t1: 0.08, count: 5, lat: -2 },
    { t0: 0.14, t1: 0.2, count: 5, lat: 2 },
    { t0: 0.28, t1: 0.32, count: 4, lat: 0 },
    { t0: 0.44, t1: 0.5, count: 5, lat: -2 },
    { t0: 0.6, t1: 0.64, count: 4, lat: 0 },
    { t0: 0.72, t1: 0.8, count: 6, lat: 2 },
    { t0: 0.92, t1: 0.97, count: 4, lat: 0 }
  ],

  hazards: [
    { type: 'slider', t: 0.09, width: 3.4, speed: 0.55, range: 3.5, color: 0xffb300 },
    { type: 'slider', t: 0.45, width: 3.4, speed: 0.75, range: 3.2, color: 0xffb300 },
    { type: 'slider', t: 0.83, width: 3.4, speed: 0.6, range: 3.6, color: 0xffb300 },
    { type: 'ball', t: 0.26, radius: 1.2, speed: 0.7, range: 3.5, height: 1.8, color: 0xd500f9, color2: 0x00e5ff, effect: 'bump' }
  ],

  decor(track) {
    const g = track.group;

    // Neon city blocks below and around.
    const palettes = [0x1b1f3a, 0x232048, 0x161a32, 0x2a1b45];
    const windowColors = ['#7cf6ff', '#ff7ce8', '#c3ff7c', '#ffd166'];
    for (let variant = 0; variant < 4; variant++) {
      const placements = [];
      for (let i = 0; i < 30; i++) {
        const a = Math.random() * Math.PI * 2;
        const r = 55 + Math.random() * 220;
        const pos = new THREE.Vector3(75 + Math.cos(a) * r, track.groundLevel, 10 + Math.sin(a) * r);
        // Keep towers off the road corridor.
        let clear = true;
        for (let k = 0; k < track.samples.length; k += 8) {
          const s = track.samples[k];
          const dx = pos.x - s.pos.x, dz = pos.z - s.pos.z;
          if (dx * dx + dz * dz < 20 * 20) { clear = false; break; }
        }
        if (!clear) continue;
        placements.push({ pos, rotY: Math.floor(Math.random() * 4) * Math.PI / 2, scale: 0.7 + Math.random() * 1.9 });
      }
      placeInstanced(g, buildingParts(palettes[variant], 22 + variant * 9, true, windowColors[variant]), placements);
    }

    // Holographic billboards along the track.
    const holoSpots = [
      { t: 0.03, text: 'NEON HEIGHTS', color: '#00e5ff' },
      { t: 0.31, text: 'DRIFT ZONE', color: '#ff4081' },
      { t: 0.5, text: 'JUMP!', color: '#c3ff7c' },
      { t: 0.86, text: 'TURBO TRAILS', color: '#ffd166' }
    ];
    track._holos = [];
    for (const spot of holoSpots) {
      const s = track.samples[track.fracToIndex(spot.t)];
      const c = document.createElement('canvas');
      c.width = 256; c.height = 80;
      const ctx = c.getContext('2d');
      ctx.fillStyle = 'rgba(10,16,40,0.55)';
      ctx.fillRect(0, 0, 256, 80);
      ctx.strokeStyle = spot.color;
      ctx.lineWidth = 4;
      ctx.strokeRect(4, 4, 248, 72);
      ctx.fillStyle = spot.color;
      ctx.font = 'bold 30px "Trebuchet MS", sans-serif';
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText(spot.text, 128, 42);
      const tex = new THREE.CanvasTexture(c);
      tex.colorSpace = THREE.SRGBColorSpace;
      const holo = new THREE.Mesh(
        new THREE.PlaneGeometry(9, 2.8),
        new THREE.MeshBasicMaterial({ map: tex, transparent: true, opacity: 0.85, side: THREE.DoubleSide })
      );
      holo.position.copy(s.pos).addScaledVector(s.right, s.width / 2 + 5);
      holo.position.y += 6;
      // Face the readable side toward oncoming racers.
      holo.rotation.y = Math.atan2(s.dir.x, s.dir.z) - Math.PI / 2;
      g.add(holo);
      track._holos.push(holo);
    }

    // Glowing tunnel rings.
    const ringGeos = [];
    for (let f = 0.66; f < 0.76; f += 0.011) {
      const s = track.samples[track.fracToIndex(f)];
      const ring = new THREE.TorusGeometry(s.width / 2 + 0.6, 0.28, 6, 14, Math.PI);
      ring.rotateY(Math.atan2(s.dir.x, s.dir.z));
      ring.translate(s.pos.x, s.pos.y + 0.2, s.pos.z);
      ringGeos.push(ring);
    }
    const rings = new THREE.Mesh(
      mergeGeos(ringGeos),
      new THREE.MeshBasicMaterial({ color: 0x00e5ff })
    );
    g.add(rings);
    track._tunnelRings = rings;

    // Support pylons under the elevated road.
    const pylonGeo = new THREE.CylinderGeometry(0.8, 1.1, 40, 8);
    pylonGeo.translate(0, -20, 0);
    const pylons = [];
    for (let f = 0; f < 1; f += 0.035) {
      const s = track.samples[track.fracToIndex(f)];
      pylons.push({ pos: s.pos.clone(), rotY: 0, scale: 1 });
    }
    placeInstanced(g, [{ geometry: pylonGeo, material: new THREE.MeshLambertMaterial({ color: 0x1d2340 }) }], pylons);

    // Street lights (emissive dots) along road edges.
    const dotGeo = new THREE.SphereGeometry(0.22, 6, 5);
    const dots = [];
    for (let f = 0; f < 1; f += 0.02) {
      const s = track.samples[track.fracToIndex(f)];
      for (const side of [-1, 1]) {
        const pos = s.pos.clone().addScaledVector(s.right, side * (s.width / 2 + 0.4));
        pos.y += 0.5;
        dots.push({ pos, rotY: 0, scale: 1 });
      }
    }
    placeInstanced(g, [{ geometry: dotGeo, material: new THREE.MeshBasicMaterial({ color: 0xff4081 }) }], dots);

    // Animated traffic on a street grid far below.
    track._traffic = [];
    const carGeo = new THREE.BoxGeometry(1.6, 0.7, 3.2);
    const carColors = [0xff5252, 0xffd740, 0x69f0ae, 0x40c4ff, 0xe040fb];
    for (let i = 0; i < 24; i++) {
      const mat = new THREE.MeshBasicMaterial({ color: carColors[i % carColors.length] });
      const car = new THREE.Mesh(carGeo, mat);
      const lane = (i % 6) - 2.5;
      car.userData = {
        axis: i % 2, lane: lane * 24, speed: 14 + (i % 5) * 4, offset: Math.random() * 500
      };
      car.position.y = track.groundLevel + 0.6;
      g.add(car);
      track._traffic.push(car);
    }
  },

  update(dt, elapsed, track) {
    // Flicker holograms.
    if (track._holos) {
      for (let i = 0; i < track._holos.length; i++) {
        track._holos[i].material.opacity = 0.7 + Math.sin(elapsed * 7 + i * 2) * 0.15;
        track._holos[i].position.y += Math.sin(elapsed * 1.4 + i) * 0.003;
      }
    }
    if (track._tunnelRings) {
      const h = (elapsed * 0.12) % 1;
      track._tunnelRings.material.color.setHSL(h, 1, 0.6);
    }
    // Traffic loops below the track.
    if (track._traffic) {
      for (const car of track._traffic) {
        const u = car.userData;
        const p = ((elapsed * u.speed + u.offset) % 500) - 250;
        if (u.axis === 0) {
          car.position.x = 75 + p;
          car.position.z = 10 + u.lane;
          car.rotation.y = Math.PI / 2;
        } else {
          car.position.x = 75 + u.lane;
          car.position.z = 10 + p;
          car.rotation.y = 0;
        }
      }
    }
  }
};
