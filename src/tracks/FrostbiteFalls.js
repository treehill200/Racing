// Track 3 — Frostbite Falls. Snowy mountain descent with slippery ice,
// rolling snowballs, an ice cave, wooden bridges, a waterfall and a
// hidden cave shortcut.

import * as THREE from 'three';
import {
  placeInstanced, scatterAround, snowTreeParts, rockParts,
  cloudParts, signParts, mergeGeos
} from './Scenery.js';

export const FrostbiteFalls = {
  id: 'frost',
  name: 'Frostbite Falls',
  subtitle: 'Keep your grip on the mountain',
  laps: 3,
  theme: 'frost',
  ambience: 'wind',
  snow: true,
  killY: -10,
  groundLevel: 0,
  groundColor: 0xf2f7fb,
  terrainRadius: 600,
  wallColor: 0xcfe4f5,
  env: {
    skyTop: 0x3a6fb5,
    skyBottom: 0xd8ecf7,
    fog: { color: 0xdbedf7, near: 100, far: 360 },
    sun: { color: 0xf2f7ff, intensity: 1.5, x: -60, y: 100, z: 50 },
    hemi: { sky: 0xd6e9ff, ground: 0xe8f2fa, intensity: 0.9 },
    ambient: 0xdfeeff,
    ambientIntensity: 0.3
  },
  road: { color: 0x8b93a5, edgeColor: 0xffffff, stripeColor: 0x42a5f5 },

  points: [
    [0, 0, 0.2, 12],
    [0, 48, 1.2, 12],
    [-16, 88, 3.2, 11, 'wall'],
    [-6, 126, 5.2, 11, 'wall'],
    [30, 142, 7.2, 10, 'wall'],
    [72, 132, 9.2, 10, 'cliff'],
    [98, 102, 10.2, 9, 'cliff'],   // mountain ledge
    [108, 66, 9.2, 10, 'cliff'],
    [92, 32, 7.2, 10, 'wall'],     // ice cave entrance
    [106, -6, 5, 11, 'ice wall'],  // frozen lake
    [96, -46, 3, 12, 'ice'],
    [62, -72, 2, 11],
    [22, -78, 1, 11, 'wall'],      // wooden bridge
    [-16, -58, 0.4, 12],
    [-22, -20, 0.2, 12]
  ],

  shortcuts: [
    {
      // Hidden cave cut behind the ledge.
      points: [ [104, 58, 8.8], [118, 30, 7], [122, -2, 5], [110, -32, 3.4] ],
      width: 6,
      color: 0x5b6675
    }
  ],

  pads: [
    { t: 0.05, lat: 0, w: 7 },
    { t: 0.3, lat: 0, w: 6 },
    { t: 0.62, lat: 0, w: 7 },
    { t: 0.87, lat: 0, w: 7 }
  ],

  boxes: [
    { t: 0.09, lats: [-3, 0, 3] },
    { t: 0.36, lats: [-3, 0, 3] },
    { t: 0.6, lats: [-3.5, 0, 3.5] },
    { t: 0.84, lats: [-3, 0, 3] }
  ],

  bolts: [
    { t0: 0.02, t1: 0.07, count: 4, lat: 2 },
    { t0: 0.13, t1: 0.19, count: 5, lat: -2 },
    { t0: 0.26, t1: 0.32, count: 5, lat: 1 },
    { t0: 0.42, t1: 0.47, count: 4, lat: 0 },
    { t0: 0.55, t1: 0.6, count: 4, lat: -2.5 },
    { t0: 0.7, t1: 0.76, count: 5, lat: 2 },
    { t0: 0.9, t1: 0.96, count: 5, lat: 0 }
  ],

  hazards: [
    { type: 'roller', t0: 0.42, t1: 0.62, radius: 1.7, speed: 0.028, color: 0xffffff, effect: 'spin' },
    { type: 'roller', t0: 0.55, t1: 0.72, radius: 1.4, speed: 0.035, color: 0xf0f6ff, effect: 'spin' },
    { type: 'ball', t: 0.2, radius: 1.3, speed: 0.5, range: 4, height: 2, color: 0x90caf9, color2: 0x1565c0, effect: 'bump' },
    { type: 'slider', t: 0.79, width: 3.2, speed: 0.5, range: 3.4, color: 0x8d6e63 }
  ],

  decor(track) {
    const g = track.group;

    placeInstanced(g, snowTreeParts(), scatterAround(track, 90, 3, 30), true);
    placeInstanced(g, rockParts(0xb8c6d4), scatterAround(track, 30, 2, 22));

    // Rocky supports under the elevated mountain road.
    const supGeo = new THREE.CylinderGeometry(1.4, 2.2, 14, 7);
    supGeo.translate(0, -7, 0);
    const sups = [];
    for (let f = 0; f < 1; f += 0.02) {
      const s = track.samples[track.fracToIndex(f)];
      if (s.pos.y > 2.4) sups.push({ pos: s.pos.clone(), rotY: Math.random() * 3, scale: 0.8 + (s.pos.y / 10) });
    }
    placeInstanced(g, [{ geometry: supGeo, material: new THREE.MeshLambertMaterial({ color: 0xa4b4c4, flatShading: true }) }], sups);

    // Frozen lake sheet beside the ice section.
    const lake = new THREE.Mesh(
      new THREE.CircleGeometry(38, 22),
      new THREE.MeshLambertMaterial({ color: 0xbfe3f2, transparent: true, opacity: 0.9 })
    );
    lake.rotation.x = -Math.PI / 2;
    lake.position.set(120, 0.15, -30);
    g.add(lake);

    // Mountain peaks in the distance.
    const peakGeos = [];
    for (let i = 0; i < 9; i++) {
      const a = (i / 9) * Math.PI * 2;
      const r = 260 + (i % 3) * 70;
      const peak = new THREE.ConeGeometry(60 + (i % 4) * 22, 110 + (i % 3) * 50, 5);
      peak.translate(45 + Math.cos(a) * r, 40, 30 + Math.sin(a) * r);
      peakGeos.push(peak);
    }
    g.add(new THREE.Mesh(mergeGeos(peakGeos), new THREE.MeshLambertMaterial({ color: 0xdfeaf5, flatShading: true })));

    // Ice cave arches over the cave entrance segment.
    const archGeos = [];
    for (let f = 0.545; f < 0.615; f += 0.011) {
      const s = track.samples[track.fracToIndex(f)];
      const arch = new THREE.TorusGeometry(s.width / 2 + 1.2, 1.0, 6, 12, Math.PI);
      arch.rotateY(Math.atan2(s.dir.x, s.dir.z));
      arch.translate(s.pos.x, s.pos.y + 0.3, s.pos.z);
      archGeos.push(arch);
    }
    const cave = new THREE.Mesh(
      mergeGeos(archGeos),
      new THREE.MeshLambertMaterial({ color: 0x9fd4ec, transparent: true, opacity: 0.92 })
    );
    g.add(cave);

    // Icicles inside the cave shortcut.
    const sc = track.shortcuts[0];
    if (sc) {
      const tubeGeos = [];
      for (let i = 6; i < sc.samples.length - 6; i += 6) {
        const s = sc.samples[i];
        const arch = new THREE.TorusGeometry(s.width / 2 + 1, 0.8, 5, 10, Math.PI);
        arch.rotateY(Math.atan2(s.dir.x, s.dir.z));
        arch.translate(s.pos.x, s.pos.y + 0.2, s.pos.z);
        tubeGeos.push(arch);
      }
      g.add(new THREE.Mesh(mergeGeos(tubeGeos), new THREE.MeshLambertMaterial({ color: 0x6a7b8c })));
    }

    // Wooden bridge rails + planks near f=0.79.
    const plankGeo = new THREE.BoxGeometry(0.9, 0.1, 0.35);
    const planks = [];
    const rails = [];
    const railGeo = new THREE.BoxGeometry(0.18, 0.7, 2.2);
    for (let f = 0.775; f < 0.83; f += 0.004) {
      const s = track.samples[track.fracToIndex(f)];
      for (const side of [-1, 1]) {
        const pos = s.pos.clone().addScaledVector(s.right, side * (s.width / 2 + 0.4));
        pos.y += 0.35;
        rails.push({ pos, rotY: Math.atan2(s.dir.x, s.dir.z), scale: 1 });
      }
    }
    placeInstanced(g, [{ geometry: railGeo, material: new THREE.MeshLambertMaterial({ color: 0x8d6e63 }) }], rails);
    placeInstanced(g, [{ geometry: plankGeo, material: new THREE.MeshLambertMaterial({ color: 0xa1887f }) }], planks.length ? planks : [{ pos: new THREE.Vector3(0, -50, 0), rotY: 0, scale: 1 }]);

    // Waterfall by the bridge.
    const fallMat = new THREE.MeshLambertMaterial({ color: 0x7ec8e8, transparent: true, opacity: 0.75 });
    const fall = new THREE.Mesh(new THREE.PlaneGeometry(10, 16), fallMat);
    fall.position.set(22, 6, -96);
    g.add(fall);
    const pool = new THREE.Mesh(
      new THREE.CircleGeometry(9, 16),
      new THREE.MeshLambertMaterial({ color: 0x9fd8ee, transparent: true, opacity: 0.85 })
    );
    pool.rotation.x = -Math.PI / 2;
    pool.position.set(22, 0.1, -92);
    g.add(pool);
    const cliffRock = new THREE.Mesh(
      new THREE.BoxGeometry(16, 16, 6),
      new THREE.MeshLambertMaterial({ color: 0xa7b8c8, flatShading: true })
    );
    cliffRock.position.set(22, 7, -100);
    g.add(cliffRock);
    track._waterfall = fall;

    // Signs.
    const signSpots = [
      { t: 0.02, text: 'FROSTBITE FALLS', bg: '#42a5f5' },
      { t: 0.56, text: 'ICE!', bg: '#90caf9' },
      { t: 0.4, text: 'SNOWBALLS!', bg: '#ef5350' }
    ];
    for (const spot of signSpots) {
      const s = track.samples[track.fracToIndex(spot.t)];
      const pos = s.pos.clone().addScaledVector(s.right, -(s.width / 2 + 2.5));
      pos.y = Math.max(track.groundLevel, pos.y - 1);
      placeInstanced(g, signParts(spot.text, spot.bg), [{ pos, rotY: Math.atan2(s.dir.x, s.dir.z) + Math.PI, scale: 1 }]);
    }

    // Clouds.
    const cloudPlacements = [];
    for (let i = 0; i < 10; i++) {
      const a = Math.random() * Math.PI * 2;
      const r = 130 + Math.random() * 150;
      cloudPlacements.push({
        pos: new THREE.Vector3(45 + Math.cos(a) * r, 42 + Math.random() * 22, 30 + Math.sin(a) * r),
        rotY: Math.random() * Math.PI, scale: 1.3 + Math.random() * 1.5
      });
    }
    placeInstanced(g, cloudParts(), cloudPlacements);
  },

  update(dt, elapsed, track) {
    // Waterfall shimmer.
    if (track._waterfall) {
      track._waterfall.material.opacity = 0.65 + Math.sin(elapsed * 9) * 0.1;
      track._waterfall.position.y = 6 + Math.sin(elapsed * 4) * 0.1;
    }
  }
};
