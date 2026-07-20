// Player-controlled kart: reads InputManager, exposes the same interface
// AI karts use so the RaceManager can treat all karts uniformly.

import { Kart } from './Kart.js';

export class PlayerKart extends Kart {
  constructor(scene, racer, kartConfig) {
    super(scene, racer, kartConfig, { isPlayer: true });
  }

  computeInput(input, canDrive) {
    if (!canDrive) return { throttle: 0, brake: 0, steer: 0, drift: false };
    this.setSteerVisual(input.steer);
    return {
      throttle: input.throttle,
      brake: input.brake,
      steer: input.steer,
      drift: input.drift
    };
  }
}
