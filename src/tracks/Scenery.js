// Low-poly scenery builders. Repeated decorations use InstancedMesh —
// each "prop" is a list of parts (pre-transformed geometry + material)
// instanced across all placements, so a forest of 120 trees is 2 draw calls.

import * as THREE from 'three';

const M4 = new THREE.Matrix4();
const Q = new THREE.Quaternion();
const EULER = new THREE.Euler();
const SCALE = new THREE.Vector3();

export function placeInstanced(group, parts, placements, castShadow = false) {
  const meshes = [];
  for (const part of parts) {
    const im = new THREE.InstancedMesh(part.geometry, part.material, placements.length);
    im.castShadow = castShadow;
    im.receiveShadow = false;
    for (let i = 0; i < placements.length; i++) {
      const p = placements[i];
      EULER.set(0, p.rotY || 0, 0);
      Q.setFromEuler(EULER);
      SCALE.setScalar(p.scale || 1);
      M4.compose(p.pos, Q, SCALE);
      im.setMatrixAt(i, M4);
    }
    im.instanceMatrix.needsUpdate = true;
    group.add(im);
    meshes.push(im);
  }
  return meshes;
}

// Scatter positions around the track, keeping clear of the road & shortcuts.
export function scatterAround(track, count, minLat, maxLat, rng = Math.random) {
  const placements = [];
  const N = track.samples.length;
  let guard = 0;
  while (placements.length < count && guard++ < count * 30) {
    const s = track.samples[Math.floor(rng() * N)];
    const side = rng() < 0.5 ? -1 : 1;
    const lat = side * (s.width / 2 + minLat + rng() * (maxLat - minLat));
    const pos = s.pos.clone().addScaledVector(s.right, lat);
    pos.y = Math.max(track.groundLevel, Math.min(pos.y, s.pos.y));
    // Keep clear of every part of the main road.
    let clear = true;
    for (let i = 0; i < N; i += 6) {
      const o = track.samples[i];
      const dx = pos.x - o.pos.x, dz = pos.z - o.pos.z;
      if (dx * dx + dz * dz < (o.width / 2 + minLat - 1) ** 2) { clear = false; break; }
    }
    if (!clear) continue;
    for (const sc of track.shortcuts) {
      for (let i = 0; i < sc.samples.length; i += 4) {
        const o = sc.samples[i];
        const dx = pos.x - o.pos.x, dz = pos.z - o.pos.z;
        if (dx * dx + dz * dz < 36) { clear = false; break; }
      }
      if (!clear) break;
    }
    if (!clear) continue;
    placements.push({ pos, rotY: rng() * Math.PI * 2, scale: 0.75 + rng() * 0.6 });
  }
  return placements;
}

function lam(color, opts = {}) { return new THREE.MeshLambertMaterial({ color, ...opts }); }

// --------------------------------------------------------------- presets

export function palmTreeParts() {
  const trunk = new THREE.CylinderGeometry(0.22, 0.34, 5, 6);
  trunk.translate(0, 2.5, 0);
  trunk.rotateZ(0.12);
  const fronds = [];
  for (let i = 0; i < 5; i++) {
    const frond = new THREE.ConeGeometry(0.5, 3.2, 4);
    frond.rotateX(Math.PI / 2 + 0.6);
    frond.rotateY((i / 5) * Math.PI * 2);
    frond.translate(0.35, 5.1, 0);
    fronds.push(frond);
  }
  const frondGeo = mergeGeos(fronds);
  return [
    { geometry: trunk, material: lam(0x8d6e63) },
    { geometry: frondGeo, material: lam(0x43a047) }
  ];
}

export function roundTreeParts(leafColor = 0x66bb6a) {
  const trunk = new THREE.CylinderGeometry(0.25, 0.35, 1.8, 6);
  trunk.translate(0, 0.9, 0);
  const blob = new THREE.IcosahedronGeometry(1.5, 0);
  blob.translate(0, 2.8, 0);
  return [
    { geometry: trunk, material: lam(0x795548) },
    { geometry: blob, material: lam(leafColor, { flatShading: true }) }
  ];
}

export function snowTreeParts() {
  const trunk = new THREE.CylinderGeometry(0.2, 0.3, 1.2, 6);
  trunk.translate(0, 0.6, 0);
  const cones = [];
  for (let i = 0; i < 3; i++) {
    const cone = new THREE.ConeGeometry(1.5 - i * 0.4, 1.6, 7);
    cone.translate(0, 1.6 + i * 1.05, 0);
    cones.push(cone);
  }
  const snowCap = new THREE.ConeGeometry(0.55, 0.8, 7);
  snowCap.translate(0, 4.4, 0);
  return [
    { geometry: trunk, material: lam(0x6d4c41) },
    { geometry: mergeGeos(cones), material: lam(0x2e7d5b, { flatShading: true }) },
    { geometry: snowCap, material: lam(0xf5fbff) }
  ];
}

export function rockParts(color = 0x9e9e9e) {
  const rock = new THREE.IcosahedronGeometry(1.1, 0);
  rock.scale(1, 0.75, 1);
  rock.translate(0, 0.5, 0);
  return [{ geometry: rock, material: lam(color, { flatShading: true }) }];
}

export function cloudParts() {
  const blobs = [];
  const defs = [[0, 0, 0, 2.2], [1.8, 0.4, 0.3, 1.6], [-1.9, 0.3, -0.2, 1.5], [0.4, 0.9, -0.5, 1.4]];
  for (const [x, y, z, r] of defs) {
    const s = new THREE.SphereGeometry(r, 8, 6);
    s.translate(x, y, z);
    blobs.push(s);
  }
  return [{ geometry: mergeGeos(blobs), material: new THREE.MeshLambertMaterial({ color: 0xffffff, fog: false }) }];
}

export function signParts(text, bg = '#ff7043', fg = '#ffffff') {
  const post = new THREE.CylinderGeometry(0.12, 0.12, 3.2, 6);
  post.translate(0, 1.6, 0);
  const c = document.createElement('canvas');
  c.width = 256; c.height = 96;
  const ctx = c.getContext('2d');
  ctx.fillStyle = bg;
  ctx.beginPath();
  ctx.roundRect(0, 0, 256, 96, 18);
  ctx.fill();
  ctx.fillStyle = fg;
  ctx.font = 'bold 44px "Trebuchet MS", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, 128, 50);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  const board = new THREE.PlaneGeometry(3.4, 1.3);
  board.translate(0, 3.4, 0.08);
  return [
    { geometry: post, material: lam(0x8d6e63) },
    { geometry: board, material: new THREE.MeshBasicMaterial({ map: tex, side: THREE.DoubleSide }) }
  ];
}

export function buildingParts(color, height, emissiveWindows = false, windowColor = '#7cf6ff') {
  const geo = new THREE.BoxGeometry(6, height, 6);
  geo.translate(0, height / 2, 0);
  let material;
  if (emissiveWindows) {
    const c = document.createElement('canvas');
    c.width = 64; c.height = 256;
    const ctx = c.getContext('2d');
    const base = new THREE.Color(color);
    ctx.fillStyle = `rgb(${base.r * 255 | 0},${base.g * 255 | 0},${base.b * 255 | 0})`;
    ctx.fillRect(0, 0, 64, 256);
    for (let y = 8; y < 248; y += 16) {
      for (let x = 6; x < 58; x += 13) {
        if (Math.random() < 0.55) {
          ctx.fillStyle = Math.random() < 0.8 ? windowColor : '#ffd166';
          ctx.fillRect(x, y, 8, 10);
        }
      }
    }
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    material = new THREE.MeshLambertMaterial({ map: tex });
  } else {
    material = lam(color);
  }
  return [{ geometry: geo, material }];
}

// Simple concat-merge for geometries that share a material (non-indexed).
export function mergeGeos(geos) {
  const nonIndexed = geos.map(g => (g.index ? g.toNonIndexed() : g));
  let total = 0;
  for (const g of nonIndexed) total += g.attributes.position.count;
  const pos = new Float32Array(total * 3);
  const norm = new Float32Array(total * 3);
  const uv = new Float32Array(total * 2);
  let off = 0;
  for (const g of nonIndexed) {
    pos.set(g.attributes.position.array, off * 3);
    if (g.attributes.normal) norm.set(g.attributes.normal.array, off * 3);
    if (g.attributes.uv) uv.set(g.attributes.uv.array, off * 2);
    off += g.attributes.position.count;
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  out.setAttribute('normal', new THREE.BufferAttribute(norm, 3));
  out.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  return out;
}
