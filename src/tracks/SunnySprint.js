// Track 1 — Sunny Sprint. Bright beginner-friendly coastal loop with a
// boardwalk, a tunnel, a shallow-water shortcut and bouncing beach balls.

import * as THREE from 'three';
import {
  placeInstanced, scatterAround, palmTreeParts, roundTreeParts,
  rockParts, cloudParts, signParts, mergeGeos
} from './Scenery.js';

export const SunnySprint = {
  id: 'sunny',
  name: 'Sunny Sprint',
  subtitle: 'Coastal cruise for sunny racers',
  laps: 3,
  theme: 'sunny',
  ambience: 'waves',
  killY: -8,
  groundLevel: 0,
  groundColor: 0xeed9a2,
  terrainRadius: 320,
  wallColor: 0xffe0b2,
  env: {
    skyTop: 0x2e9fff,
    skyBottom: 0xbfe9ff,
    fog: { color: 0xcdeeff, near: 140, far: 420 },
    sun: { color: 0xfff2cc, intensity: 1.9, x: 70, y: 120, z: 30 },
    hemi: { sky: 0xcfeaff, ground: 0xe8d59f, intensity: 0.85 },
    ambient: 0xffffff,
    ambientIntensity: 0.25
  },
  road: { color: 0x5a5a63, edgeColor: 0xfafafa, stripeColor: 0xef5350 },

  // [x, z, y, width, flags]
  points: [
    [0, 0, 0, 13],
    [0, 25, 1.6, 13],          // little beach hump (jump)
    [0, 42, 0, 13],
    [-6, 82, 0.6, 12],
    [8, 120, 2.6, 12],
    [30, 146, 3.2, 11, 'wall'],  // boardwalk
    [62, 152, 3.2, 11, 'wall'],
    [88, 136, 1.2, 12],          // boardwalk drop — launch
    [102, 102, 0, 12],
    [72, 58, 0, 12],             // inland detour (shortcut skips this)
    [95, 24, 0, 12],
    [138, -2, 0, 12],
    [132, -46, 0.6, 11, 'wall'], // tunnel
    [102, -72, 1.2, 11, 'wall'], // tunnel
    [62, -82, 0.6, 12],
    [26, -72, 0, 12],
    [4, -42, 0, 13]
  ],

  shortcuts: [
    {
      // Shallow water cut across the bay.
      points: [ [104, 96, 0], [116, 62, -0.3], [126, 30, -0.3], [138, 4, 0] ],
      width: 8,
      water: true,
      color: 0x6cd3e0
    }
  ],

  pads: [
    { t: 0.115, lat: 0, w: 7 },
    { t: 0.415, lat: 0, w: 7 },
    { t: 0.69, lat: 0, w: 7 },
    { t: 0.9, lat: 0, w: 7 }
  ],

  boxes: [
    { t: 0.08, lats: [-3.5, 0, 3.5] },
    { t: 0.37, lats: [-3.5, 0, 3.5] },
    { t: 0.62, lats: [-3.5, 0, 3.5] },
    { t: 0.85, lats: [-3.5, 0, 3.5] }
  ],

  bolts: [
    { t0: 0.03, t1: 0.09, count: 5, lat: 2 },
    { t0: 0.18, t1: 0.26, count: 6, lat: -2 },
    { t0: 0.3, t1: 0.34, count: 4, lat: 0 },
    { t0: 0.46, t1: 0.52, count: 5, lat: 2.5 },
    { t0: 0.57, t1: 0.6, count: 3, lat: -2 },
    { t0: 0.72, t1: 0.78, count: 6, lat: 0 },
    { t0: 0.93, t1: 0.97, count: 4, lat: -2 }
  ],

  hazards: [
    { type: 'ball', t: 0.2, radius: 1.4, speed: 0.45, range: 5, height: 2.4, color: 0xff5252, color2: 0x40c4ff, effect: 'bump' },
    { type: 'ball', t: 0.52, radius: 1.3, speed: 0.6, range: 4.5, height: 2.0, color: 0xffca28, color2: 0x66bb6a, effect: 'bump' },
    { type: 'ball', t: 0.96, radius: 1.5, speed: 0.38, range: 5.5, height: 2.6, color: 0xab47bc, color2: 0x26c6da, effect: 'bump' },
    { type: 'slider', t: 0.335, width: 3.2, speed: 0.5, range: 3.5, color: 0xff8a65 }
  ],

  decor(track) {
    const g = track.group;

    // Ocean around the island.
    const ocean = new THREE.Mesh(
      new THREE.CircleGeometry(1600, 48),
      new THREE.MeshLambertMaterial({ color: 0x2196c9 })
    );
    ocean.rotation.x = -Math.PI / 2;
    ocean.position.y = track.groundLevel - 0.8;
    g.add(ocean);
    // Shallow water tint under the shortcut bay.
    const bay = new THREE.Mesh(
      new THREE.CircleGeometry(46, 24),
      new THREE.MeshLambertMaterial({ color: 0x6cd3e0, transparent: true, opacity: 0.85 })
    );
    bay.rotation.x = -Math.PI / 2;
    bay.position.set(122, -0.55, 46);
    g.add(bay);

    placeInstanced(g, palmTreeParts(), scatterAround(track, 60, 3, 26), true);
    placeInstanced(g, roundTreeParts(0x7cb342), scatterAround(track, 26, 6, 34));
    placeInstanced(g, rockParts(0xbdb0a0), scatterAround(track, 22, 2, 20));

    // Beach umbrellas.
    const pole = new THREE.CylinderGeometry(0.06, 0.06, 2.4, 6);
    pole.translate(0, 1.2, 0);
    const top = new THREE.ConeGeometry(1.5, 0.8, 8);
    top.translate(0, 2.6, 0);
    placeInstanced(g, [
      { geometry: pole, material: new THREE.MeshLambertMaterial({ color: 0xeceff1 }) },
      { geometry: top, material: new THREE.MeshLambertMaterial({ color: 0xff7043 }) }
    ], scatterAround(track, 14, 4, 18));

    // Clouds.
    const cloudPlacements = [];
    for (let i = 0; i < 12; i++) {
      const a = Math.random() * Math.PI * 2;
      const r = 120 + Math.random() * 160;
      cloudPlacements.push({
        pos: new THREE.Vector3(70 + Math.cos(a) * r, 34 + Math.random() * 26, 35 + Math.sin(a) * r),
        rotY: Math.random() * Math.PI, scale: 1.2 + Math.random() * 1.6
      });
    }
    placeInstanced(g, cloudParts(), cloudPlacements);

    // Signs.
    const signSpots = [
      { t: 0.02, text: 'SUNNY SPRINT', bg: '#ff7043' },
      { t: 0.3, text: 'TURBO!', bg: '#26a69a' },
      { t: 0.55, text: 'BAY CUT →', bg: '#29b6f6' },
      { t: 0.75, text: 'TUNNEL', bg: '#7e57c2' }
    ];
    for (const spot of signSpots) {
      const s = track.samples[track.fracToIndex(spot.t)];
      const pos = s.pos.clone().addScaledVector(s.right, -(s.width / 2 + 2.5));
      pos.y = Math.max(track.groundLevel, pos.y - 1);
      placeInstanced(g, signParts(spot.text, spot.bg), [{ pos, rotY: Math.atan2(s.dir.x, s.dir.z) + Math.PI, scale: 1 }]);
    }

    // Tunnel arches over the tunnel section.
    const archGeos = [];
    for (let f = 0.715; f < 0.815; f += 0.012) {
      const s = track.samples[track.fracToIndex(f)];
      const arch = new THREE.TorusGeometry(s.width / 2 + 1, 0.8, 6, 12, Math.PI);
      arch.rotateY(Math.atan2(s.dir.x, s.dir.z));
      arch.translate(s.pos.x, s.pos.y + 0.4, s.pos.z);
      archGeos.push(arch);
    }
    const tunnel = new THREE.Mesh(mergeGeos(archGeos), new THREE.MeshLambertMaterial({ color: 0xd7a86e }));
    g.add(tunnel);

    // Boardwalk piles under the elevated section.
    const pileGeo = new THREE.CylinderGeometry(0.3, 0.3, 4, 6);
    pileGeo.translate(0, -2, 0);
    const piles = [];
    for (let f = 0.24; f < 0.42; f += 0.02) {
      const s = track.samples[track.fracToIndex(f)];
      for (const side of [-1, 1]) {
        const pos = s.pos.clone().addScaledVector(s.right, side * (s.width / 2 - 0.5));
        piles.push({ pos, rotY: 0, scale: 1 });
      }
    }
    placeInstanced(g, [{ geometry: pileGeo, material: new THREE.MeshLambertMaterial({ color: 0x9a7550 }) }], piles);
  },

  update(dt, elapsed, track) {
    // Nothing bespoke — hazards & pads animate in Track.update.
  }
};
