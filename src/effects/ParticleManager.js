// Pooled particle system. Each pool is a single THREE.Points with
// pre-allocated buffers — emitting never allocates at runtime.

import * as THREE from 'three';

function makeCircleTexture(soft = true) {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(32, 32, 2, 32, 32, 30);
  if (soft) {
    g.addColorStop(0, 'rgba(255,255,255,1)');
    g.addColorStop(0.5, 'rgba(255,255,255,0.5)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
  } else {
    g.addColorStop(0, 'rgba(255,255,255,1)');
    g.addColorStop(0.8, 'rgba(255,255,255,1)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
  }
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 64, 64);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

class Pool {
  constructor(scene, max, { additive = false, soft = true, gravity = 0, drag = 0, baseSize = 1, sizeAttenuation = true }) {
    this.max = max;
    this.gravity = gravity;
    this.drag = drag;
    this.count = 0;
    this.pos = new Float32Array(max * 3);
    this.vel = new Float32Array(max * 3);
    this.col = new Float32Array(max * 3);
    this.size = new Float32Array(max);
    this.life = new Float32Array(max);
    this.maxLife = new Float32Array(max);
    this.grow = new Float32Array(max);

    this.geo = new THREE.BufferGeometry();
    this.geo.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    this.geo.setAttribute('color', new THREE.BufferAttribute(this.col, 3).setUsage(THREE.DynamicDrawUsage));
    this.geo.setAttribute('psize', new THREE.BufferAttribute(this.size, 1).setUsage(THREE.DynamicDrawUsage));

    this.mat = new THREE.PointsMaterial({
      size: baseSize,
      map: makeCircleTexture(soft),
      transparent: true,
      depthWrite: false,
      vertexColors: true,
      blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
      sizeAttenuation
    });
    // Per-particle size via onBeforeCompile.
    this.mat.onBeforeCompile = (shader) => {
      shader.vertexShader = shader.vertexShader
        .replace('uniform float size;', 'uniform float size; attribute float psize;')
        .replace('gl_PointSize = size;', 'gl_PointSize = size * psize;');
    };

    this.points = new THREE.Points(this.geo, this.mat);
    this.points.frustumCulled = false;
    this.points.renderOrder = additive ? 12 : 11;
    this.geo.setDrawRange(0, 0);
    scene.add(this.points);
    this._scene = scene;
  }

  emit(x, y, z, vx, vy, vz, r, g, b, size, life, grow = 0) {
    let i;
    if (this.count < this.max) {
      i = this.count++;
    } else {
      i = Math.floor(Math.random() * this.max); // recycle random slot
    }
    const i3 = i * 3;
    this.pos[i3] = x; this.pos[i3 + 1] = y; this.pos[i3 + 2] = z;
    this.vel[i3] = vx; this.vel[i3 + 1] = vy; this.vel[i3 + 2] = vz;
    this.col[i3] = r; this.col[i3 + 1] = g; this.col[i3 + 2] = b;
    this.size[i] = size;
    this.life[i] = life;
    this.maxLife[i] = life;
    this.grow[i] = grow;
  }

  update(dt) {
    const { pos, vel, size, life, grow } = this;
    let n = this.count;
    const dragMul = Math.max(0, 1 - this.drag * dt);
    for (let i = 0; i < n; i++) {
      life[i] -= dt;
      if (life[i] <= 0) {
        // Swap with last.
        n--;
        const a = i * 3, b = n * 3;
        pos[a] = pos[b]; pos[a + 1] = pos[b + 1]; pos[a + 2] = pos[b + 2];
        vel[a] = vel[b]; vel[a + 1] = vel[b + 1]; vel[a + 2] = vel[b + 2];
        this.col[a] = this.col[b]; this.col[a + 1] = this.col[b + 1]; this.col[a + 2] = this.col[b + 2];
        size[i] = size[n]; life[i] = life[n]; this.maxLife[i] = this.maxLife[n]; grow[i] = grow[n];
        i--;
        continue;
      }
      const i3 = i * 3;
      vel[i3 + 1] += this.gravity * dt;
      vel[i3] *= dragMul; vel[i3 + 1] *= dragMul; vel[i3 + 2] *= dragMul;
      pos[i3] += vel[i3] * dt;
      pos[i3 + 1] += vel[i3 + 1] * dt;
      pos[i3 + 2] += vel[i3 + 2] * dt;
      size[i] += grow[i] * dt;
      if (size[i] < 0.01) size[i] = 0.01;
    }
    this.count = n;
    this.geo.setDrawRange(0, n);
    this.geo.attributes.position.needsUpdate = true;
    this.geo.attributes.color.needsUpdate = true;
    this.geo.attributes.psize.needsUpdate = true;
  }

  dispose() {
    this._scene.remove(this.points);
    this.geo.dispose();
    this.mat.map.dispose();
    this.mat.dispose();
  }
}

const COLOR = new THREE.Color();

export class ParticleManager {
  constructor(scene, quality = 'medium') {
    const mul = quality === 'low' ? 0.4 : quality === 'high' ? 1.5 : 1;
    this.qualityMul = mul;
    this.pools = {
      smoke:    new Pool(scene, Math.floor(500 * mul), { soft: true, gravity: 0.6, drag: 1.2, baseSize: 1.1 }),
      spark:    new Pool(scene, Math.floor(400 * mul), { additive: true, soft: false, gravity: -14, drag: 0.4, baseSize: 0.4 }),
      flame:    new Pool(scene, Math.floor(400 * mul), { additive: true, soft: true, gravity: 1.5, drag: 2, baseSize: 0.8 }),
      confetti: new Pool(scene, Math.floor(600 * mul), { soft: false, gravity: -4.5, drag: 0.8, baseSize: 0.45 }),
      splash:   new Pool(scene, Math.floor(250 * mul), { soft: true, gravity: -18, drag: 0.3, baseSize: 0.6 }),
      snow:     new Pool(scene, Math.floor(700 * mul), { soft: true, gravity: 0, drag: 0, baseSize: 0.3 })
    };
  }

  // Generic emitter. type, position vector, options.
  emit(type, p, {
    count = 5, color = 0xffffff, colors = null, speed = 2, spread = 1,
    up = 1, size = 1, sizeJitter = 0.5, life = 0.8, lifeJitter = 0.4, grow = 0, dir = null
  } = {}) {
    const pool = this.pools[type];
    if (!pool) return;
    const n = Math.max(1, Math.round(count * this.qualityMul));
    for (let i = 0; i < n; i++) {
      const c = colors ? colors[Math.floor(Math.random() * colors.length)] : color;
      COLOR.set(c);
      let vx, vy, vz;
      if (dir) {
        vx = dir.x * speed + (Math.random() - 0.5) * spread;
        vy = dir.y * speed + Math.random() * up;
        vz = dir.z * speed + (Math.random() - 0.5) * spread;
      } else {
        vx = (Math.random() - 0.5) * spread * 2;
        vy = Math.random() * up;
        vz = (Math.random() - 0.5) * spread * 2;
        const s = speed / Math.max(0.001, Math.hypot(vx, vy, vz));
        if (speed > 0) { vx *= s; vy = Math.abs(vy * s); vz *= s; }
      }
      pool.emit(
        p.x + (Math.random() - 0.5) * 0.4,
        p.y + (Math.random() - 0.5) * 0.2,
        p.z + (Math.random() - 0.5) * 0.4,
        vx, vy, vz,
        COLOR.r, COLOR.g, COLOR.b,
        size * (1 + (Math.random() - 0.5) * sizeJitter),
        life * (1 + (Math.random() - 0.5) * lifeJitter),
        grow
      );
    }
  }

  update(dt) {
    for (const key in this.pools) this.pools[key].update(dt);
  }

  dispose() {
    for (const key in this.pools) this.pools[key].dispose();
    this.pools = {};
  }
}
