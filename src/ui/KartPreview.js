// Rotating 3D kart preview used on the customization screen.

import * as THREE from 'three';
import { buildKartVisual } from '../vehicles/Kart.js';
import { getRacer, KART_COLORS } from '../characters/RacerData.js';

export class KartPreview {
  constructor(canvas) {
    this.canvas = canvas;
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.setSize(320, 300, false);
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(38, 320 / 300, 0.1, 60);
    this.camera.position.set(0, 2.2, 6);
    this.camera.lookAt(0, 0.7, 0);

    this.scene.add(new THREE.HemisphereLight(0xcfe8ff, 0x334, 1.2));
    const key = new THREE.DirectionalLight(0xfff2cc, 2.2);
    key.position.set(4, 6, 5);
    this.scene.add(key);
    const rim = new THREE.DirectionalLight(0x8ec9ff, 1.0);
    rim.position.set(-5, 3, -4);
    this.scene.add(rim);

    const disc = new THREE.Mesh(
      new THREE.CylinderGeometry(2.6, 2.8, 0.18, 32),
      new THREE.MeshLambertMaterial({ color: 0x2a3560 })
    );
    disc.position.y = -0.12;
    this.scene.add(disc);

    this.kartGroup = null;
    this.running = false;
    this._raf = null;
    this._angle = 0;
    this._last = 0;
  }

  setKart(racerId, config) {
    if (this.kartGroup) {
      this.scene.remove(this.kartGroup);
      this.kartGroup.traverse(o => {
        if (o.geometry) o.geometry.dispose();
        if (o.material) (Array.isArray(o.material) ? o.material : [o.material]).forEach(m => m.dispose());
      });
    }
    const racer = getRacer(racerId);
    const colorDef = KART_COLORS.find(c => c.id === config.color) || KART_COLORS[0];
    const visual = buildKartVisual(racer, { ...config, colorHex: colorDef.hex });
    this.kartGroup = visual.group;
    this.scene.add(this.kartGroup);
  }

  start() {
    if (this.running) return;
    this.running = true;
    this._last = performance.now();
    const loop = (now) => {
      if (!this.running) return;
      const dt = Math.min(0.05, (now - this._last) / 1000);
      this._last = now;
      this._angle += dt * 0.8;
      if (this.kartGroup) this.kartGroup.rotation.y = this._angle;
      this.renderer.render(this.scene, this.camera);
      this._raf = requestAnimationFrame(loop);
    };
    this._raf = requestAnimationFrame(loop);
  }

  stop() {
    this.running = false;
    if (this._raf) cancelAnimationFrame(this._raf);
    this._raf = null;
  }

  dispose() {
    this.stop();
    this.setKart = () => {};
    this.renderer.dispose();
  }
}
