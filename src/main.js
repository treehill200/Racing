// Turbo Trails — entry point.

import { Game } from './game/Game.js';

let game = null;

function boot() {
  const canvas = document.getElementById('game-canvas');
  const uiRoot = document.getElementById('ui-root');
  if (game) game.dispose();
  game = new Game(canvas, uiRoot);
  // Debug/testing handle.
  window.__TT_GAME = game;
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', boot, { once: true });
} else {
  boot();
}

// Ensure a clean shutdown (audio, listeners) when the page unloads.
window.addEventListener('beforeunload', () => {
  if (game) game.dispose();
  game = null;
});
