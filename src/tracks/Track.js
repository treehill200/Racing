// Track: closed Catmull-Rom spline sampled densely. Provides ground/lateral
// queries for physics & AI, builds road/wall/terrain/sky geometry, boost
// pads, checkpoints, hazards and the minimap path.

import * as THREE from 'three';

const UP = new THREE.Vector3(0, 1, 0);
const SAMPLES = 640;
const SEARCH_WINDOW = 30;

// ---------------------------------------------------------------- hazards

export class Hazard {
  constructor(track, def) {
    this.track = track;
    this.def = def;
    this.type = def.type;
    this.radius = def.radius || 1.2;
    this.dangerous = true;
    this.effect = def.effect || (def.type === 'ball' ? 'bump' : 'spin');
    this.timer = Math.random() * 10;

    let mesh;
    if (def.type === 'ball') {
      mesh = new THREE.Mesh(
        new THREE.SphereGeometry(this.radius, 14, 10),
        new THREE.MeshLambertMaterial({ color: 0xffffff })
      );
      // Beach ball stripes via vertex colors.
      const geo = mesh.geometry;
      const colors = [];
      const c1 = new THREE.Color(def.color || 0xff5252);
      const c2 = new THREE.Color(0xffffff);
      const c3 = new THREE.Color(def.color2 || 0x40c4ff);
      const posAttr = geo.attributes.position;
      for (let i = 0; i < posAttr.count; i++) {
        const ang = Math.atan2(posAttr.getZ(i), posAttr.getX(i));
        const band = Math.floor(((ang + Math.PI) / (Math.PI * 2)) * 6) % 3;
        const c = band === 0 ? c1 : band === 1 ? c2 : c3;
        colors.push(c.r, c.g, c.b);
      }
      geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
      mesh.material.vertexColors = true;
    } else if (def.type === 'roller') {
      mesh = new THREE.Mesh(
        new THREE.SphereGeometry(this.radius, 12, 10),
        new THREE.MeshLambertMaterial({ color: def.color || 0xf5f5f5, flatShading: true })
      );
    } else { // slider (barrier)
      mesh = new THREE.Mesh(
        new THREE.BoxGeometry(def.width || 3, 1.1, 0.5),
        new THREE.MeshLambertMaterial({ color: def.color || 0xffb300 })
      );
      const stripe = new THREE.Mesh(
        new THREE.BoxGeometry((def.width || 3) + 0.02, 0.3, 0.52),
        new THREE.MeshBasicMaterial({ color: 0x212121 })
      );
      mesh.add(stripe);
      this.radius = (def.width || 3) / 2;
    }
    this.mesh = mesh;
    track.group.add(mesh);
    this.update(0);
  }

  update(dt) {
    this.timer += dt;
    const t = this.timer;
    const d = this.def;
    const track = this.track;
    if (d.type === 'ball') {
      const idx = track.fracToIndex(d.t);
      const s = track.samples[idx];
      const lat = Math.sin(t * (d.speed || 0.5)) * (d.range || s.width * 0.4);
      const bounce = Math.abs(Math.sin(t * (d.bounce || 2.2))) * (d.height || 2.2);
      this.mesh.position.copy(s.pos).addScaledVector(s.right, lat);
      this.mesh.position.y += this.radius + bounce;
      this.mesh.rotation.y = t * 0.7;
      this.mesh.rotation.x = t * 0.9;
    } else if (d.type === 'roller') {
      const span = (d.t1 - d.t0 + 1) % 1;
      const prog = (t * (d.speed || 0.02)) % span;
      const idx = track.fracToIndex((d.t0 + prog) % 1);
      const s = track.samples[idx];
      const lat = (d.lat || 0) + Math.sin(t * 0.8) * 1.5;
      this.mesh.position.copy(s.pos).addScaledVector(s.right, lat);
      this.mesh.position.y += this.radius;
      this.mesh.rotation.x += dt * 3;
    } else { // slider
      const idx = track.fracToIndex(d.t);
      const s = track.samples[idx];
      const lat = Math.sin(t * (d.speed || 0.6)) * (d.range || s.width * 0.35);
      this.mesh.position.copy(s.pos).addScaledVector(s.right, lat);
      this.mesh.position.y += 0.6;
      this.mesh.rotation.y = Math.atan2(s.dir.x, s.dir.z);
    }
  }
}

// ------------------------------------------------------------------ track

export class Track {
  constructor(def, scene, quality = 'medium') {
    this.def = def;
    this.id = def.id;
    this.name = def.name;
    this.laps = def.laps || 3;
    this.scene = scene;
    this.quality = quality;
    this.killY = def.killY ?? -10;
    this.groundLevel = def.groundLevel ?? 0;

    this.group = new THREE.Group();
    scene.add(this.group);

    this._buildSpline(def);
    this._buildShortcuts(def);
    this._markPads(def);
    this._buildEnvironment(def);
    this._buildRoad(def);
    this._buildWalls(def);
    this._buildPadMeshes();
    this._buildStartGate();
    this._buildCrowd();

    // Checkpoints: 8 evenly spaced fractions starting at the finish line.
    this.checkpointCount = 8;
    this.checkpoints = [];
    for (let i = 0; i < this.checkpointCount; i++) this.checkpoints.push(i / this.checkpointCount);

    // Hazards.
    this.hazards = (def.hazards || []).map(h => new Hazard(this, h));

    // Decor (per-track scenery).
    if (def.decor) def.decor(this);

    // Minimap path (normalized to 0..1 box).
    this._buildMinimapPath();
  }

  // -------------------------------------------------------------- spline

  _buildSpline(def) {
    const pts = def.points.map(p => new THREE.Vector3(p[0], p[2] || 0, p[1]));
    this.curve = new THREE.CatmullRomCurve3(pts, true, 'centripetal', 0.5);
    const M = def.points.length;
    this.samples = [];
    const temp = new THREE.Vector3();
    for (let i = 0; i < SAMPLES; i++) {
      const u = i / SAMPLES;
      const pos = this.curve.getPointAt(u);
      const tangent = this.curve.getTangentAt(u).normalize();
      const right = temp.copy(UP).cross(tangent).setY(0).normalize().clone();
      // Control point attributes (width + flags), interpolated by curve t.
      const t = this.curve.getUtoTmapping(u, 0) * M;
      const k = Math.floor(t) % M;
      const k2 = (k + 1) % M;
      const ft = t - Math.floor(t);
      const w = THREE.MathUtils.lerp(def.points[k][3] || 12, def.points[k2][3] || 12, ft);
      const flags = (def.points[k][4] || '') + ' ' + (def.points[k2][4] || '');
      const flagsNear = def.points[ft < 0.5 ? k : k2][4] || '';
      this.samples.push({
        pos, dir: tangent, right, width: w,
        wall: flagsNear.includes('wall'),
        cliff: flagsNear.includes('cliff') || flags.includes('cliff'),
        ice: flagsNear.includes('ice'),
        pad: -1
      });
    }
    // Total length + spacing.
    this.totalLength = this.curve.getLength();
    this.spacing = this.totalLength / SAMPLES;

    // Bounds for minimap.
    this.bounds = new THREE.Box3();
    for (const s of this.samples) this.bounds.expandByPoint(s.pos);
  }

  _buildShortcuts(def) {
    this.shortcuts = [];
    for (const sc of def.shortcuts || []) {
      const pts = sc.points.map(p => new THREE.Vector3(p[0], p[2] || 0, p[1]));
      const curve = new THREE.CatmullRomCurve3(pts, false, 'centripetal', 0.5);
      const n = Math.max(24, Math.floor(curve.getLength() / 1.5));
      const samples = [];
      for (let i = 0; i <= n; i++) {
        const u = i / n;
        const pos = curve.getPointAt(u);
        const dir = curve.getTangentAt(u).normalize();
        const right = new THREE.Vector3().copy(UP).cross(dir).setY(0).normalize();
        samples.push({ pos, dir, right, width: sc.width || 7 });
      }
      const box = new THREE.Box3();
      for (const s of samples) box.expandByPoint(s.pos);
      box.expandByScalar(10);
      const entryFrac = this.nearestFrac(samples[0].pos);
      const exitFrac = this.nearestFrac(samples[samples.length - 1].pos);
      this.shortcuts.push({ samples, box, curve, entryFrac, exitFrac, water: !!sc.water, def: sc });
    }
  }

  _markPads(def) {
    this.pads = [];
    for (const pd of def.pads || []) {
      const pad = { t: pd.t, lat: pd.lat || 0, halfW: (pd.w || 6) / 2, len: pd.len || 7, id: this.pads.length };
      this.pads.push(pad);
      const i0 = this.fracToIndex(pd.t);
      const count = Math.ceil(pad.len / this.spacing);
      for (let i = 0; i < count; i++) {
        this.samples[(i0 + i) % SAMPLES].pad = pad.id;
      }
    }
  }

  fracToIndex(frac) {
    return ((Math.round(frac * SAMPLES) % SAMPLES) + SAMPLES) % SAMPLES;
  }

  indexAhead(index, meters) {
    return (index + Math.max(1, Math.round(meters / this.spacing))) % SAMPLES;
  }

  curvatureAhead(index, meters) {
    const steps = Math.max(2, Math.round(meters / this.spacing));
    let sum = 0;
    let prev = this.samples[index].dir;
    const stride = Math.max(1, Math.floor(steps / 6));
    for (let i = stride; i <= steps; i += stride) {
      const d = this.samples[(index + i) % SAMPLES].dir;
      const dot = THREE.MathUtils.clamp(prev.x * d.x + prev.z * d.z, -1, 1);
      sum += Math.acos(dot);
      prev = d;
    }
    return THREE.MathUtils.clamp(sum / 1.4, 0, 1);
  }

  nearestFrac(pos) {
    let best = 0, bestD = Infinity;
    for (let i = 0; i < SAMPLES; i += 2) {
      const d = this.samples[i].pos.distanceToSquared(pos);
      if (d < bestD) { bestD = d; best = i; }
    }
    return best / SAMPLES;
  }

  // Main physics/AI query.
  getInfo(pos, hint = 0) {
    // Localized nearest-sample search (y-weighted to keep overlapping
    // sections separate).
    let best = hint, bestD = Infinity;
    for (let o = -SEARCH_WINDOW; o <= SEARCH_WINDOW; o++) {
      const i = ((hint + o) % SAMPLES + SAMPLES) % SAMPLES;
      const s = this.samples[i];
      const dx = pos.x - s.pos.x, dy = (pos.y - s.pos.y) * 3, dz = pos.z - s.pos.z;
      const d = dx * dx + dy * dy + dz * dz;
      if (d < bestD) { bestD = d; best = i; }
    }
    const s = this.samples[best];
    const next = this.samples[(best + 1) % SAMPLES];
    const dxp = pos.x - s.pos.x, dzp = pos.z - s.pos.z;
    const along = THREE.MathUtils.clamp((dxp * s.dir.x + dzp * s.dir.z) / this.spacing, 0, 1);
    const lateral = dxp * s.right.x + dzp * s.right.z;
    const roadY = THREE.MathUtils.lerp(s.pos.y, next.pos.y, along);
    const slopeY = (next.pos.y - s.pos.y) / this.spacing;
    const halfW = s.width / 2;
    const onRoad = Math.abs(lateral) <= halfW + 0.3;

    // Ground height candidates.
    let groundY;
    let isVoid = false;
    if (onRoad) {
      groundY = roadY;
    } else if (s.cliff) {
      // A small recoverable shoulder (gentle down-slope) before the void, so
      // a slight overshoot on a sharp cliff turn can be driven back rather
      // than being an instant fall.
      if (Math.abs(lateral) > halfW + 4.5) {
        groundY = this.groundLevel - 60; // open air
        isVoid = true;
      } else {
        groundY = roadY - (Math.abs(lateral) - halfW) * 0.7;
      }
    } else {
      // Gentle blend from road height down to terrain.
      const dropoff = (Math.abs(lateral) - halfW) * 0.35;
      groundY = Math.max(this.groundLevel, roadY - dropoff);
    }

    // Shortcuts can override ground when the kart is at their level.
    let onShortcut = false;
    let shortcutWater = false;
    for (const sc of this.shortcuts) {
      if (!sc.box.containsPoint(pos)) continue;
      let scBest = 0, scD = Infinity;
      for (let i = 0; i < sc.samples.length; i++) {
        const ss = sc.samples[i];
        const ddx = pos.x - ss.pos.x, ddy = (pos.y - ss.pos.y) * 2, ddz = pos.z - ss.pos.z;
        const d = ddx * ddx + ddy * ddy + ddz * ddz;
        if (d < scD) { scD = d; scBest = i; }
      }
      const ss = sc.samples[scBest];
      const lat = (pos.x - ss.pos.x) * ss.right.x + (pos.z - ss.pos.z) * ss.right.z;
      if (Math.abs(lat) <= ss.width / 2 && pos.y > ss.pos.y - 1.5) {
        if (ss.pos.y <= pos.y + 0.8 || !onRoad) {
          onShortcut = true;
          shortcutWater = sc.water;
          if (ss.pos.y > groundY || isVoid) { groundY = ss.pos.y; isVoid = false; }
        }
      }
    }

    // Boost pad?
    let pad = -1;
    if (s.pad >= 0 && onRoad) {
      const pd = this.pads[s.pad];
      if (Math.abs(lateral - pd.lat) <= pd.halfW) pad = s.pad;
    }

    return {
      index: best,
      frac: (best + along) / SAMPLES,
      lateral, groundY, slopeY,
      dir: s.dir, right: s.right, width: s.width,
      onRoad, onShortcut, shortcutWater,
      wall: s.wall, cliff: s.cliff, ice: s.ice && onRoad,
      void: isVoid, pad
    };
  }

  checkpointPose(cpIndex, slot = 0) {
    const frac = this.checkpoints[cpIndex % this.checkpointCount];
    const index = this.fracToIndex(frac);
    const s = this.samples[index];
    const lateral = ((slot % 2) * 2 - 1) * 1.8;
    const pos = s.pos.clone().addScaledVector(s.right, lateral);
    pos.y += 0.2;
    return { pos, heading: Math.atan2(s.dir.x, s.dir.z), index };
  }

  startGrid(n) {
    const poses = [];
    for (let i = 0; i < n; i++) {
      const row = Math.floor(i / 2);
      const backDist = 6 + row * 4.2;
      const index = ((this.fracToIndex(0) - Math.round(backDist / this.spacing)) % SAMPLES + SAMPLES) % SAMPLES;
      const s = this.samples[index];
      const lat = (i % 2 === 0 ? -1 : 1) * 2.6;
      const pos = s.pos.clone().addScaledVector(s.right, lat);
      poses.push({ pos, heading: Math.atan2(s.dir.x, s.dir.z), index });
    }
    return poses;
  }

  // ---------------------------------------------------------- environment

  _buildEnvironment(def) {
    const env = def.env;
    this.scene.background = new THREE.Color(env.skyBottom);
    if (env.fog) this.scene.fog = new THREE.Fog(env.fog.color, env.fog.near, env.fog.far);

    // Gradient sky dome.
    const skyGeo = new THREE.SphereGeometry(900, 20, 12);
    const colors = new Float32Array(skyGeo.attributes.position.count * 3);
    const top = new THREE.Color(env.skyTop), bottom = new THREE.Color(env.skyBottom);
    const c = new THREE.Color();
    for (let i = 0; i < skyGeo.attributes.position.count; i++) {
      const y = skyGeo.attributes.position.getY(i) / 900;
      c.lerpColors(bottom, top, THREE.MathUtils.clamp(y * 1.6 + 0.15, 0, 1));
      colors[i * 3] = c.r; colors[i * 3 + 1] = c.g; colors[i * 3 + 2] = c.b;
    }
    skyGeo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    const sky = new THREE.Mesh(skyGeo, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide, fog: false, depthWrite: false }));
    sky.renderOrder = -10;
    this.group.add(sky);
    this.skyMesh = sky;

    // Lights.
    const hemi = new THREE.HemisphereLight(env.hemi?.sky ?? 0xbfdfff, env.hemi?.ground ?? 0x8a7f64, env.hemi?.intensity ?? 0.9);
    this.group.add(hemi);
    const sun = new THREE.DirectionalLight(env.sun?.color ?? 0xfff3d6, env.sun?.intensity ?? 1.6);
    sun.position.set(env.sun?.x ?? 60, env.sun?.y ?? 110, env.sun?.z ?? 40);
    sun.castShadow = true;
    sun.shadow.camera.near = 10;
    sun.shadow.camera.far = 400;
    const sz = 55;
    sun.shadow.camera.left = -sz; sun.shadow.camera.right = sz;
    sun.shadow.camera.top = sz; sun.shadow.camera.bottom = -sz;
    sun.shadow.bias = -0.001;
    this.group.add(sun);
    this.group.add(sun.target);
    this.sun = sun;
    const amb = new THREE.AmbientLight(env.ambient ?? 0xffffff, env.ambientIntensity ?? 0.25);
    this.group.add(amb);

    // Terrain disc.
    const terrSize = def.terrainRadius ?? 1200;
    const terr = new THREE.Mesh(
      new THREE.CircleGeometry(terrSize, 48),
      new THREE.MeshLambertMaterial({ color: def.groundColor ?? 0x7ebf6a })
    );
    terr.rotation.x = -Math.PI / 2;
    terr.position.y = this.groundLevel - 0.15;
    terr.receiveShadow = true;
    this.group.add(terr);
  }

  // ----------------------------------------------------------------- road

  _roadTexture(road) {
    const c = document.createElement('canvas');
    c.width = 256; c.height = 128;
    const ctx = c.getContext('2d');
    const base = new THREE.Color(road.color ?? 0x4a4a52);
    ctx.fillStyle = `rgb(${base.r * 255 | 0},${base.g * 255 | 0},${base.b * 255 | 0})`;
    ctx.fillRect(0, 0, 256, 128);
    // Noise speckle.
    for (let i = 0; i < 400; i++) {
      const v = (Math.random() - 0.5) * 22;
      ctx.fillStyle = `rgba(${(base.r * 255 + v) | 0},${(base.g * 255 + v) | 0},${(base.b * 255 + v) | 0},0.6)`;
      ctx.fillRect(Math.random() * 256, Math.random() * 128, 3, 3);
    }
    // Edge stripes.
    const edge = new THREE.Color(road.edgeColor ?? 0xf5f5f5);
    const stripe = new THREE.Color(road.stripeColor ?? 0xef5350);
    const eCss = `rgb(${edge.r * 255 | 0},${edge.g * 255 | 0},${edge.b * 255 | 0})`;
    const sCss = `rgb(${stripe.r * 255 | 0},${stripe.g * 255 | 0},${stripe.b * 255 | 0})`;
    for (const x of [0, 244]) {
      ctx.fillStyle = eCss;
      ctx.fillRect(x, 0, 12, 128);
      ctx.fillStyle = sCss;
      ctx.fillRect(x, 0, 12, 32);
      ctx.fillRect(x, 64, 12, 32);
    }
    // Center dashes.
    ctx.fillStyle = 'rgba(255,255,255,0.5)';
    ctx.fillRect(125, 8, 6, 40);
    ctx.fillRect(125, 72, 6, 40);
    const tex = new THREE.CanvasTexture(c);
    tex.wrapS = THREE.ClampToEdgeWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 4;
    return tex;
  }

  _buildRibbon(samples, width, material, closed, yOffset = 0.02) {
    const n = samples.length;
    const segs = closed ? n : n - 1;
    const positions = new Float32Array((segs + 1) * 2 * 3);
    const uvs = new Float32Array((segs + 1) * 2 * 2);
    const indices = [];
    let dist = 0;
    for (let i = 0; i <= segs; i++) {
      const s = samples[i % n];
      const w = (width || s.width) / 2;
      const li = i * 6;
      positions[li] = s.pos.x - s.right.x * w;
      positions[li + 1] = s.pos.y + yOffset;
      positions[li + 2] = s.pos.z - s.right.z * w;
      positions[li + 3] = s.pos.x + s.right.x * w;
      positions[li + 4] = s.pos.y + yOffset;
      positions[li + 5] = s.pos.z + s.right.z * w;
      if (i > 0) dist += samples[i % n].pos.distanceTo(samples[(i - 1) % n].pos);
      uvs[i * 4] = 0; uvs[i * 4 + 1] = dist / 6;
      uvs[i * 4 + 2] = 1; uvs[i * 4 + 3] = dist / 6;
      if (i < segs) {
        const a = i * 2, b = i * 2 + 1, cIdx = i * 2 + 2, d = i * 2 + 3;
        indices.push(a, b, cIdx, b, d, cIdx);
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
    geo.setIndex(indices);
    geo.computeVertexNormals();
    const mesh = new THREE.Mesh(geo, material);
    mesh.receiveShadow = true;
    return mesh;
  }

  _buildRoad(def) {
    const tex = this._roadTexture(def.road || {});
    const mat = new THREE.MeshLambertMaterial({ map: tex, side: THREE.DoubleSide });
    const road = this._buildRibbon(this.samples, null, mat, true);
    this.group.add(road);

    // Shortcut ribbons.
    for (const sc of this.shortcuts) {
      const scMat = new THREE.MeshLambertMaterial({
        color: sc.def.color ?? (sc.water ? 0x64c8dc : 0xb89a6a),
        transparent: sc.water, opacity: sc.water ? 0.8 : 1
      });
      const mesh = this._buildRibbon(sc.samples, null, scMat, false, sc.water ? -0.05 : 0.03);
      this.group.add(mesh);
    }
  }

  _buildWalls(def) {
    const wallColor = def.wallColor ?? 0xe0e0e0;
    const postMat = new THREE.MeshLambertMaterial({ color: wallColor });
    const positions = [];
    const addQuad = (a, b, h) => {
      const y0a = a.pos.y, y0b = b.pos.y;
      for (const side of [-1, 1]) {
        const ax = a.pos.x + a.right.x * side * (a.width / 2 + 0.15);
        const az = a.pos.z + a.right.z * side * (a.width / 2 + 0.15);
        const bx = b.pos.x + b.right.x * side * (b.width / 2 + 0.15);
        const bz = b.pos.z + b.right.z * side * (b.width / 2 + 0.15);
        positions.push(
          ax, y0a, az, bx, y0b, bz, ax, y0a + h, az,
          bx, y0b, bz, bx, y0b + h, bz, ax, y0a + h, az
        );
      }
    };
    for (let i = 0; i < SAMPLES; i++) {
      const s = this.samples[i];
      const next = this.samples[(i + 1) % SAMPLES];
      if (s.wall) addQuad(s, next, 1.0);
    }
    if (positions.length) {
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
      geo.computeVertexNormals();
      const mesh = new THREE.Mesh(geo, new THREE.MeshLambertMaterial({ color: wallColor, side: THREE.DoubleSide }));
      this.group.add(mesh);
    }
    this._postMat = postMat;
  }

  _buildPadMeshes() {
    this.padMeshes = [];
    const geoCache = new Map();
    for (const pad of this.pads) {
      const i0 = this.fracToIndex(pad.t);
      const s = this.samples[i0];
      const len = pad.len;
      const key = `${pad.halfW * 2}x${len}`;
      if (!geoCache.has(key)) geoCache.set(key, new THREE.PlaneGeometry(pad.halfW * 2, len));
      const c = document.createElement('canvas');
      c.width = 64; c.height = 64;
      const ctx = c.getContext('2d');
      ctx.fillStyle = '#0a2a3a';
      ctx.fillRect(0, 0, 64, 64);
      ctx.fillStyle = '#37e0ff';
      for (const oy of [4, 26, 48]) {
        ctx.beginPath();
        ctx.moveTo(8, oy + 14); ctx.lineTo(32, oy); ctx.lineTo(56, oy + 14);
        ctx.lineTo(56, oy + 6); ctx.lineTo(32, oy - 8); ctx.lineTo(8, oy + 6);
        ctx.closePath(); ctx.fill();
      }
      const tex = new THREE.CanvasTexture(c);
      tex.colorSpace = THREE.SRGBColorSpace;
      const mat = new THREE.MeshBasicMaterial({ map: tex, transparent: true, opacity: 0.95 });
      const mesh = new THREE.Mesh(geoCache.get(key), mat);
      const mid = this.samples[this.fracToIndex(pad.t + (len / 2) / this.totalLength)];
      mesh.position.copy(mid.pos).addScaledVector(mid.right, pad.lat);
      mesh.position.y += 0.06;
      mesh.rotation.x = -Math.PI / 2;
      mesh.rotation.z = -Math.atan2(s.dir.x, s.dir.z);
      this.group.add(mesh);
      this.padMeshes.push(mesh);
    }
  }

  _buildStartGate() {
    const s = this.samples[0];
    const w = s.width;
    const pillarGeo = new THREE.CylinderGeometry(0.45, 0.55, 7, 10);
    const pillarMat = new THREE.MeshLambertMaterial({ color: 0xeceff1 });
    for (const side of [-1, 1]) {
      const p = new THREE.Mesh(pillarGeo, pillarMat);
      p.position.copy(s.pos).addScaledVector(s.right, side * (w / 2 + 1));
      p.position.y += 3.5;
      this.group.add(p);
    }
    // Checkered banner.
    const c = document.createElement('canvas');
    c.width = 128; c.height = 32;
    const ctx = c.getContext('2d');
    for (let x = 0; x < 16; x++) for (let y = 0; y < 4; y++) {
      ctx.fillStyle = (x + y) % 2 ? '#111' : '#fff';
      ctx.fillRect(x * 8, y * 8, 8, 8);
    }
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    const banner = new THREE.Mesh(
      new THREE.BoxGeometry(w + 2, 1.4, 0.3),
      new THREE.MeshBasicMaterial({ map: tex })
    );
    banner.position.copy(s.pos);
    banner.position.y += 6.4;
    banner.rotation.y = Math.atan2(s.dir.x, s.dir.z);
    this.group.add(banner);

    // Finish line on the road.
    const c2 = document.createElement('canvas');
    c2.width = 128; c2.height = 32;
    const ctx2 = c2.getContext('2d');
    for (let x = 0; x < 16; x++) for (let y = 0; y < 4; y++) {
      ctx2.fillStyle = (x + y) % 2 ? '#151515' : '#f5f5f5';
      ctx2.fillRect(x * 8, y * 8, 8, 8);
    }
    const tex2 = new THREE.CanvasTexture(c2);
    tex2.colorSpace = THREE.SRGBColorSpace;
    const line = new THREE.Mesh(
      new THREE.PlaneGeometry(w, 2.4),
      new THREE.MeshBasicMaterial({ map: tex2 })
    );
    line.position.copy(s.pos);
    line.position.y += 0.05;
    line.rotation.x = -Math.PI / 2;
    line.rotation.z = -Math.atan2(s.dir.x, s.dir.z);
    this.group.add(line);
  }

  // Instanced low-poly spectators lining the start/finish straight. Two
  // draw calls total; they bob and cheer harder when a race finishes.
  _buildCrowd() {
    const bodyGeo = new THREE.CylinderGeometry(0.28, 0.4, 1.0, 6);
    bodyGeo.translate(0, 0.5, 0);
    const headGeo = new THREE.SphereGeometry(0.26, 8, 6);
    headGeo.translate(0, 1.28, 0);
    const standGeo = new THREE.BoxGeometry(2.4, 0.6, 2.4);

    const bases = [];
    const rows = 2, perRow = 9;
    for (const side of [-1, 1]) {
      for (let row = 0; row < rows; row++) {
        for (let i = 0; i < perRow; i++) {
          // Behind the start line along the finishing straight.
          const back = 3 + i * 2.1;
          const idx = ((this.fracToIndex(0) - Math.round(back / this.spacing)) % SAMPLES + SAMPLES) % SAMPLES;
          const s = this.samples[idx];
          const lat = side * (s.width / 2 + 2.4 + row * 1.5);
          const pos = s.pos.clone().addScaledVector(s.right, lat);
          pos.y = Math.max(this.groundLevel, s.pos.y) + row * 0.5;
          bases.push({
            pos, phase: Math.random() * Math.PI * 2,
            rot: Math.atan2(s.dir.x, s.dir.z) + (side < 0 ? 0 : Math.PI),
            hue: Math.random()
          });
        }
      }
    }
    if (!bases.length) return;

    // Small stands under each row cluster.
    const standCount = bases.length;
    const stands = new THREE.InstancedMesh(standGeo, new THREE.MeshLambertMaterial({ color: 0x8d6e63 }), standCount);
    const bodies = new THREE.InstancedMesh(bodyGeo, new THREE.MeshLambertMaterial({ color: 0xffffff }), bases.length);
    const heads = new THREE.InstancedMesh(headGeo, new THREE.MeshLambertMaterial({ color: 0xffe0b2 }), bases.length);
    const skinTones = [0xffe0b2, 0xffccbc, 0xd7a86e, 0x8d6e63, 0xf3d6c0];
    const col = new THREE.Color();
    for (let i = 0; i < bases.length; i++) {
      col.setHSL(bases[i].hue, 0.6, 0.55);
      bodies.setColorAt(i, col);
      heads.setColorAt(i, col.set(skinTones[i % skinTones.length]));
    }
    this.group.add(stands);
    this.group.add(bodies);
    this.group.add(heads);
    this.crowd = { stands, bodies, heads, bases, standGeo };
    this._crowdMat = new THREE.Matrix4();
    this._crowdQ = new THREE.Quaternion();
    this._crowdE = new THREE.Euler();
    this._crowdS = new THREE.Vector3(1, 1, 1);
    this._crowdExcite = 0;
    this._updateCrowd(0, 0);
  }

  cheerCrowd() { this._crowdExcite = 1; }

  _updateCrowd(dt, elapsed) {
    const c = this.crowd;
    if (!c) return;
    this._crowdExcite = Math.max(0, this._crowdExcite - dt * 0.4);
    const amp = 0.12 + this._crowdExcite * 0.55;
    const speed = 5 + this._crowdExcite * 6;
    const m = this._crowdMat, q = this._crowdQ, e = this._crowdE, sc = this._crowdS;
    const stand = new THREE.Vector3();
    for (let i = 0; i < c.bases.length; i++) {
      const b = c.bases[i];
      const bounce = Math.abs(Math.sin(elapsed * speed + b.phase)) * amp;
      e.set(0, b.rot, 0);
      q.setFromEuler(e);
      m.compose(stand.set(b.pos.x, b.pos.y + bounce, b.pos.z), q, sc);
      c.bodies.setMatrixAt(i, m);
      c.heads.setMatrixAt(i, m);
      // Stand sits static beneath the spectator.
      m.compose(stand.set(b.pos.x, b.pos.y - 0.3, b.pos.z), q, sc);
      c.stands.setMatrixAt(i, m);
    }
    c.bodies.instanceMatrix.needsUpdate = true;
    c.heads.instanceMatrix.needsUpdate = true;
    c.stands.instanceMatrix.needsUpdate = true;
  }

  _buildMinimapPath() {
    const size = this.bounds.getSize(new THREE.Vector3());
    const maxDim = Math.max(size.x, size.z);
    const cx = (this.bounds.min.x + this.bounds.max.x) / 2;
    const cz = (this.bounds.min.z + this.bounds.max.z) / 2;
    this.minimapPath = [];
    for (let i = 0; i < SAMPLES; i += 4) {
      const s = this.samples[i];
      this.minimapPath.push([
        0.5 + (s.pos.x - cx) / maxDim * 0.9,
        0.5 + (s.pos.z - cz) / maxDim * 0.9
      ]);
    }
    this.minimapProject = (pos) => [
      0.5 + (pos.x - cx) / maxDim * 0.9,
      0.5 + (pos.z - cz) / maxDim * 0.9
    ];
    this.minimapShortcuts = this.shortcuts.map(sc =>
      sc.samples.filter((_, i) => i % 4 === 0).map(s => this.minimapProject(s.pos))
    );
  }

  update(dt, elapsed, playerPos) {
    for (const hz of this.hazards) hz.update(dt);
    this._updateCrowd(dt, elapsed);
    // Pulse boost pads.
    const pulse = 0.7 + Math.sin(elapsed * 6) * 0.3;
    for (const m of this.padMeshes) m.material.opacity = pulse;
    // Keep the shadow camera + sky centered on the player.
    if (playerPos) {
      this.sun.target.position.copy(playerPos);
      this.sun.position.set(
        playerPos.x + (this.def.env.sun?.x ?? 60),
        playerPos.y + (this.def.env.sun?.y ?? 110),
        playerPos.z + (this.def.env.sun?.z ?? 40)
      );
      this.skyMesh.position.copy(playerPos);
    }
    if (this.def.update) this.def.update(dt, elapsed, this);
  }

  dispose() {
    this.scene.remove(this.group);
    const disposed = new Set();
    this.group.traverse(o => {
      if (o.geometry && !disposed.has(o.geometry)) { o.geometry.dispose(); disposed.add(o.geometry); }
      const mats = Array.isArray(o.material) ? o.material : o.material ? [o.material] : [];
      for (const m of mats) {
        if (disposed.has(m)) continue;
        disposed.add(m);
        if (m.map) m.map.dispose();
        m.dispose();
      }
    });
    this.scene.fog = null;
  }
}
