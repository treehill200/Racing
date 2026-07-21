// In-race HUD: position, laps, timers, item slot with roulette, speedo,
// energy bolts, drift meter, minimap, notifications, countdown, speed lines.

import { POWERUPS } from '../characters/RacerData.js';
import { DRIFT_TIERS } from '../vehicles/KartPhysics.js';

export function formatMs(ms) {
  if (ms == null || !isFinite(ms)) return '--:--.---';
  const m = Math.floor(ms / 60000);
  const s = Math.floor((ms % 60000) / 1000);
  const t = Math.floor(ms % 1000);
  return `${m}:${String(s).padStart(2, '0')}.${String(t).padStart(3, '0')}`;
}

const SUFFIX = ['st', 'nd', 'rd', 'th', 'th', 'th', 'th', 'th'];
const ITEM_IDS = Object.keys(POWERUPS);

export class HUD {
  constructor(root) {
    this.el = document.createElement('div');
    this.el.id = 'hud';
    this.el.innerHTML = `
      <div class="hud-position"><span class="pnum">8</span><span class="suffix">th</span></div>
      <div class="hud-lap">LAP <span class="lnum">1</span>/<span class="ltotal">3</span></div>
      <div class="hud-timer">
        <span class="cur">0:00.000</span>
        <span class="best">BEST --:--.---</span>
        <span class="mode-timer" style="display:none"></span>
      </div>
      <div class="hud-item"><span class="icon"></span><span class="item-name"></span></div>
      <div class="hud-bolts">⚡ <span class="bnum">0</span>/10</div>
      <div class="hud-speedo">
        <div class="speed-num">0</div>
        <div class="speed-unit">KM/H</div>
        <div class="speedo-arc"><div class="fill"></div></div>
      </div>
      <div class="drift-meter"><div class="fill"></div></div>
      <canvas id="minimap" width="336" height="336"></canvas>
      <div class="hud-notifications"></div>
      <div class="rearview-frame"><span>REAR VIEW</span></div>
      <div id="countdown"><div class="num"></div>
        <div class="start-lights">
          <div class="light"></div><div class="light"></div><div class="light"></div>
        </div>
      </div>
      <canvas id="speedlines"></canvas>
    `;
    root.appendChild(this.el);

    this.$ = (sel) => this.el.querySelector(sel);
    this.posNum = this.$('.pnum');
    this.posSuffix = this.$('.suffix');
    this.lapNum = this.$('.lnum');
    this.lapTotal = this.$('.ltotal');
    this.timerCur = this.$('.cur');
    this.timerBest = this.$('.best');
    this.modeTimer = this.$('.mode-timer');
    this.itemBox = this.$('.hud-item');
    this.itemIcon = this.$('.hud-item .icon');
    this.itemName = this.$('.item-name');
    this.boltNum = this.$('.bnum');
    this.speedNum = this.$('.speed-num');
    this.speedFill = this.$('.speedo-arc .fill');
    this.driftMeter = this.$('.drift-meter');
    this.driftFill = this.$('.drift-meter .fill');
    this.notifications = this.$('.hud-notifications');
    this.countdownEl = this.$('#countdown');
    this.countdownNum = this.$('#countdown .num');
    this.lights = [...this.el.querySelectorAll('.start-lights .light')];
    this.minimap = this.$('#minimap');
    this.mmCtx = this.minimap.getContext('2d');
    this.rearFrame = this.$('.rearview-frame');
    this.speedlines = this.$('#speedlines');
    this.slCtx = this.speedlines.getContext('2d');

    this._mmPathCanvas = null;
    this._rollTick = 0;
    this._notes = 0;
  }

  show() { this.el.classList.add('visible'); this._resizeSpeedlines(); }
  hide() { this.el.classList.remove('visible'); this.hideMirrorFrame(); }

  setMirrorFrame(x, y, w, h) {
    const f = this.rearFrame;
    f.style.left = `${x}px`;
    f.style.top = `${y}px`;
    f.style.width = `${w}px`;
    f.style.height = `${h}px`;
    f.style.display = 'block';
  }

  hideMirrorFrame() { if (this.rearFrame) this.rearFrame.style.display = 'none'; }

  _resizeSpeedlines() {
    this.speedlines.width = window.innerWidth;
    this.speedlines.height = window.innerHeight;
  }

  prepareTrack(track, laps) {
    this.lapTotal.textContent = laps;
    this.lapNum.textContent = 1;
    // Pre-render the minimap path.
    const c = document.createElement('canvas');
    c.width = c.height = 336;
    const ctx = c.getContext('2d');
    ctx.lineJoin = 'round';
    const drawPath = (path, color, width) => {
      ctx.strokeStyle = color;
      ctx.lineWidth = width;
      ctx.beginPath();
      path.forEach(([x, y], i) => {
        const px = x * 336, py = y * 336;
        if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
      });
      if (path === track.minimapPath) ctx.closePath();
      ctx.stroke();
    };
    for (const sc of track.minimapShortcuts) drawPath(sc, 'rgba(255,220,120,0.5)', 5);
    drawPath(track.minimapPath, 'rgba(0,0,0,0.55)', 13);
    drawPath(track.minimapPath, 'rgba(255,255,255,0.85)', 8);
    // Start line dot.
    const [sx, sy] = track.minimapPath[0];
    ctx.fillStyle = '#ffd740';
    ctx.beginPath();
    ctx.arc(sx * 336, sy * 336, 6, 0, Math.PI * 2);
    ctx.fill();
    this._mmPathCanvas = c;
  }

  setCountdown(value) {
    this.countdownEl.classList.add('visible');
    if (value > 0) {
      this.countdownNum.textContent = value;
      this.countdownNum.classList.remove('go');
      // restart pop animation
      this.countdownNum.style.animation = 'none';
      void this.countdownNum.offsetWidth;
      this.countdownNum.style.animation = '';
      this.lights.forEach((l, i) => l.classList.toggle('red', i >= value - 1 ? false : true));
      this.lights.forEach((l, i) => { l.classList.toggle('red', i < 3 - value + 1); l.classList.remove('green'); });
    } else {
      this.countdownNum.textContent = 'GO!';
      this.countdownNum.classList.add('go');
      this.countdownNum.style.animation = 'none';
      void this.countdownNum.offsetWidth;
      this.countdownNum.style.animation = '';
      this.lights.forEach(l => { l.classList.remove('red'); l.classList.add('green'); });
      setTimeout(() => this.countdownEl.classList.remove('visible'), 900);
    }
  }

  notify(msg, kind = 'info') {
    if (!msg) return;
    if (this._notes > 3) this.notifications.firstChild?.remove();
    const div = document.createElement('div');
    div.className = `hud-note ${kind}`;
    div.textContent = msg;
    this.notifications.appendChild(div);
    this._notes++;
    setTimeout(() => { div.remove(); this._notes--; }, 2400);
  }

  itemPop() {
    this.itemBox.classList.add('pop');
    setTimeout(() => this.itemBox.classList.remove('pop'), 180);
  }

  update(dt, race, settings) {
    const player = race.playerKart;
    if (!player) return;
    const p = player.physics;

    // Position.
    this.posNum.textContent = player.position;
    this.posSuffix.textContent = SUFFIX[player.position - 1] || 'th';
    this.lapNum.textContent = Math.min(player.lap, race.track.laps);

    // Timers.
    if (race.phase === 'racing' || race.phase === 'finished') {
      const curLap = player.physics.finished
        ? (player.lapTimes[player.lapTimes.length - 1] ?? 0)
        : (race.time - player.lapStartTime) * 1000;
      this.timerCur.textContent = formatMs(player.physics.finished ? player.finishTimeMs : curLap);
      this.timerBest.textContent = 'BEST ' + formatMs(player.bestLapMs);
    }
    if (race.mode === 'elimination' && race.phase === 'racing') {
      this.modeTimer.style.display = 'block';
      this.modeTimer.textContent = `☠ ${Math.ceil(race.eliminationTimer)}s`;
    } else if (race.mode === 'energyrush') {
      this.modeTimer.style.display = 'block';
      this.modeTimer.textContent = `⏱ ${Math.ceil(race.energyTimer)}s · ⚡${player.boltsCollected || 0}`;
    } else {
      this.modeTimer.style.display = 'none';
    }

    // Item slot with roulette.
    if (player.rouletteTimer > 0) {
      this.itemBox.classList.add('rolling');
      this.itemBox.classList.remove('has-item');
      this._rollTick += dt;
      if (this._rollTick > 0.07) {
        this._rollTick = 0;
        const id = ITEM_IDS[Math.floor(Math.random() * ITEM_IDS.length)];
        this.itemIcon.textContent = POWERUPS[id].icon;
        this.itemName.textContent = '';
      }
    } else if (player.item) {
      this.itemBox.classList.remove('rolling');
      this.itemBox.classList.add('has-item');
      this.itemIcon.textContent = POWERUPS[player.item].icon;
      this.itemName.textContent = POWERUPS[player.item].name;
    } else {
      this.itemBox.classList.remove('rolling', 'has-item');
      this.itemIcon.textContent = '';
      this.itemName.textContent = '';
    }

    // Bolts & speed.
    this.boltNum.textContent = p.energy;
    const kmh = Math.round(p.speed * 3.6);
    this.speedNum.textContent = kmh;
    const ratio = Math.min(1, p.speed / (p.stats.maxSpeed + 18));
    this.speedFill.style.width = `${ratio * 100}%`;

    // Drift meter.
    if (p.driftActive) {
      this.driftMeter.classList.add('visible');
      const charge = Math.min(1, p.driftCharge / DRIFT_TIERS[3].time);
      this.driftFill.style.width = `${charge * 100}%`;
      this.driftFill.style.background = p.driftTier >= 3 ? '#e040fb' : p.driftTier === 2 ? '#ffab40' : '#40c4ff';
    } else {
      this.driftMeter.classList.remove('visible');
    }

    // Minimap.
    this._drawMinimap(race);

    // Speed lines.
    this._drawSpeedLines(p, settings);
  }

  _drawMinimap(race) {
    const ctx = this.mmCtx;
    ctx.clearRect(0, 0, 336, 336);
    if (this._mmPathCanvas) ctx.drawImage(this._mmPathCanvas, 0, 0);
    for (const kart of race.karts) {
      const [x, y] = race.track.minimapProject(kart.physics.pos);
      ctx.beginPath();
      if (kart.isPlayer) {
        ctx.fillStyle = '#ffd740';
        ctx.strokeStyle = '#000';
        ctx.lineWidth = 2;
        ctx.arc(x * 336, y * 336, 9, 0, Math.PI * 2);
        ctx.fill(); ctx.stroke();
      } else {
        ctx.fillStyle = kart.eliminatedStop ? 'rgba(120,120,120,0.7)' : '#' + kart.racer.color.toString(16).padStart(6, '0');
        ctx.arc(x * 336, y * 336, 6, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }

  _drawSpeedLines(p, settings) {
    const ctx = this.slCtx;
    const w = this.speedlines.width, h = this.speedlines.height;
    ctx.clearRect(0, 0, w, h);
    if (!settings.speedLines) return;
    const intensity = Math.max(0, (p.speed - 24) / 22) + (p.boostTimer > 0 ? 0.5 : 0);
    if (intensity <= 0.02) return;
    const cx = w / 2, cy = h / 2;
    const count = Math.floor(14 * Math.min(intensity, 1.4));
    ctx.strokeStyle = `rgba(255,255,255,${0.1 + Math.min(intensity, 1) * 0.16})`;
    ctx.lineWidth = 2;
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2;
      const r0 = Math.min(w, h) * (0.34 + Math.random() * 0.16);
      const r1 = r0 + 60 + Math.random() * 160 * intensity;
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(a) * r0, cy + Math.sin(a) * r0);
      ctx.lineTo(cx + Math.cos(a) * r1, cy + Math.sin(a) * r1);
      ctx.stroke();
    }
  }

  onResize() { this._resizeSpeedlines(); }

  dispose() {
    this.el.remove();
  }
}
