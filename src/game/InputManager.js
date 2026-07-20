// Keyboard + gamepad input with smoothed steering and edge-triggered actions.

export class InputManager {
  constructor() {
    this.keys = new Set();
    this.steer = 0;          // -1 (left) .. 1 (right), smoothed
    this.throttle = 0;
    this.brake = 0;
    this.drift = false;
    this.lookBack = false;
    this._itemPressed = false;
    this._resetPressed = false;
    this._pausePressed = false;
    this._anyPressed = false;

    this._onKeyDown = (e) => {
      if (e.repeat) return;
      const k = e.code;
      if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(k)) e.preventDefault();
      this.keys.add(k);
      this._anyPressed = true;
      if (k === 'Space') this._itemPressed = true;
      if (k === 'KeyR') this._resetPressed = true;
      if (k === 'Escape') this._pausePressed = true;
    };
    this._onKeyUp = (e) => { this.keys.delete(e.code); };
    this._onBlur = () => { this.keys.clear(); };

    window.addEventListener('keydown', this._onKeyDown);
    window.addEventListener('keyup', this._onKeyUp);
    window.addEventListener('blur', this._onBlur);
  }

  has(...codes) { return codes.some(c => this.keys.has(c)); }

  update(dt) {
    let steerTarget = 0;
    if (this.has('KeyA', 'ArrowLeft')) steerTarget -= 1;
    if (this.has('KeyD', 'ArrowRight')) steerTarget += 1;
    this.throttle = this.has('KeyW', 'ArrowUp') ? 1 : 0;
    this.brake = this.has('KeyS', 'ArrowDown') ? 1 : 0;
    this.drift = this.has('ShiftLeft', 'ShiftRight');
    this.lookBack = this.has('KeyV');

    // Gamepad (optional): left stick steer, RT/A accelerate, LT/X brake, RB drift, B item.
    const pads = navigator.getGamepads ? navigator.getGamepads() : [];
    for (const pad of pads) {
      if (!pad || !pad.connected) continue;
      const ax = pad.axes[0] || 0;
      if (Math.abs(ax) > 0.15) steerTarget = ax;
      const rt = pad.buttons[7]?.value || 0;
      const lt = pad.buttons[6]?.value || 0;
      if (rt > 0.1 || pad.buttons[0]?.pressed) this.throttle = Math.max(this.throttle, rt || 1);
      if (lt > 0.1 || pad.buttons[2]?.pressed) this.brake = Math.max(this.brake, lt || 1);
      if (pad.buttons[5]?.pressed || pad.buttons[4]?.pressed) this.drift = true;
      if (pad.buttons[1]?.pressed) {
        if (!this._padItemHeld) { this._itemPressed = true; this._anyPressed = true; }
        this._padItemHeld = true;
      } else this._padItemHeld = false;
      if (pad.buttons[9]?.pressed) {
        if (!this._padPauseHeld) this._pausePressed = true;
        this._padPauseHeld = true;
      } else this._padPauseHeld = false;
      break;
    }

    // Smooth steering toward target for arcade feel.
    const rate = steerTarget === 0 ? 9 : 6.5;
    this.steer += (steerTarget - this.steer) * Math.min(1, rate * dt);
    if (Math.abs(this.steer) < 0.02 && steerTarget === 0) this.steer = 0;
  }

  consumeItem() { const v = this._itemPressed; this._itemPressed = false; return v; }
  consumeReset() { const v = this._resetPressed; this._resetPressed = false; return v; }
  consumePause() { const v = this._pausePressed; this._pausePressed = false; return v; }
  consumeAny() { const v = this._anyPressed; this._anyPressed = false; return v; }

  dispose() {
    window.removeEventListener('keydown', this._onKeyDown);
    window.removeEventListener('keyup', this._onKeyUp);
    window.removeEventListener('blur', this._onBlur);
    this.keys.clear();
  }
}
