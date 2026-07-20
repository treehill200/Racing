// Static game data: racers, kart parts, power-ups, difficulties, unlocks.
// All content is original to Turbo Trails.

export const RACERS = [
  {
    id: 'nova', name: 'Nova', tagline: 'Fearless space explorer',
    desc: 'Raised on a comet farm, Nova treats every straightaway like a launch pad.',
    color: 0x7c4dff, accent: 0xffd54f, skin: 0xffe0b2,
    stats: { speed: 4, accel: 3, handling: 3, weight: 3 },
    celebration: 'orbit'
  },
  {
    id: 'bolt', name: 'Bolt', tagline: 'Energetic robot',
    desc: 'A maintenance bot that rewired itself for maximum zoom. Warranty long void.',
    color: 0x00e5ff, accent: 0xff6d00, skin: 0xb0bec5,
    stats: { speed: 3, accel: 5, handling: 3, weight: 2 },
    celebration: 'spin'
  },
  {
    id: 'miko', name: 'Miko', tagline: 'Clever red panda mechanic',
    desc: 'Builds her own engines from spare parts and snack tins. Smells faintly of bamboo.',
    color: 0xff7043, accent: 0x6d4c41, skin: 0xffccbc,
    stats: { speed: 3, accel: 4, handling: 5, weight: 1 },
    celebration: 'flip'
  },
  {
    id: 'reef', name: 'Reef', tagline: 'Relaxed ocean adventurer',
    desc: 'Surfed every wave on the planet, so now he surfs asphalt. Never stressed, never last.',
    color: 0x26a69a, accent: 0xfff176, skin: 0x8d6e63,
    stats: { speed: 3, accel: 3, handling: 4, weight: 3 },
    celebration: 'wave'
  },
  {
    id: 'ember', name: 'Ember', tagline: 'Competitive fire spirit',
    desc: 'Literally fuming when she loses. Track marshals keep an extinguisher handy.',
    color: 0xff1744, accent: 0xffab00, skin: 0xffcdd2,
    stats: { speed: 5, accel: 3, handling: 2, weight: 3 },
    celebration: 'blaze'
  },
  {
    id: 'sprout', name: 'Sprout', tagline: 'Tiny forest guardian',
    desc: 'Small enough to nap in a flowerpot, brave enough to bully a thunderstorm.',
    color: 0x66bb6a, accent: 0xf48fb1, skin: 0xc5e1a5,
    stats: { speed: 2, accel: 5, handling: 5, weight: 1 },
    celebration: 'bounce'
  },
  {
    id: 'rexel', name: 'Rexel', tagline: 'Dramatic dinosaur racer',
    desc: 'Claims he invented racing 66 million years ago. Refuses to elaborate.',
    color: 0x9ccc65, accent: 0x4e342e, skin: 0xaed581,
    stats: { speed: 4, accel: 2, handling: 2, weight: 5 },
    celebration: 'roar'
  },
  {
    id: 'luna', name: 'Luna', tagline: 'Mysterious moon magician',
    desc: 'Nobody has seen her blink. Her kart hums a quiet song on full-moon nights.',
    color: 0x5c6bc0, accent: 0xe1bee7, skin: 0xf3e5f5,
    stats: { speed: 4, accel: 4, handling: 3, weight: 2 },
    celebration: 'float'
  }
];

export const KART_BODIES = [
  { id: 'classic', name: 'Classic', desc: 'Balanced all-rounder', mod: { speed: 0, accel: 0, handling: 0, weight: 0 }, stars: 0 },
  { id: 'speedster', name: 'Speedster', desc: 'Long, low and fast', mod: { speed: 0.6, accel: -0.3, handling: -0.3, weight: 0 }, stars: 0 },
  { id: 'tank', name: 'Bruiser', desc: 'Heavy bumper machine', mod: { speed: -0.2, accel: -0.4, handling: -0.2, weight: 1 }, stars: 0 },
  { id: 'pod', name: 'Zip Pod', desc: 'Nimble little bubble', mod: { speed: -0.4, accel: 0.6, handling: 0.6, weight: -1 }, stars: 0 }
];

export const KART_COLORS = [
  { id: 'crimson', name: 'Crimson', hex: 0xd32f2f, stars: 0 },
  { id: 'ocean', name: 'Ocean', hex: 0x1976d2, stars: 0 },
  { id: 'sunbeam', name: 'Sunbeam', hex: 0xfbc02d, stars: 0 },
  { id: 'lime', name: 'Lime', hex: 0x689f38, stars: 0 },
  { id: 'grape', name: 'Grape', hex: 0x7b1fa2, stars: 0 },
  { id: 'tangerine', name: 'Tangerine', hex: 0xef6c00, stars: 0 },
  { id: 'bubblegum', name: 'Bubblegum', hex: 0xf06292, stars: 5 },
  { id: 'midnight', name: 'Midnight', hex: 0x263238, stars: 10 },
  { id: 'pearl', name: 'Pearl', hex: 0xeceff1, stars: 15 }
];

export const KART_WHEELS = [
  { id: 'standard', name: 'Standard', desc: 'Trusty road wheels', color: 0x333333, rim: 0xbdbdbd, size: 1.0, stars: 0 },
  { id: 'chunky', name: 'Chunky', desc: 'Big grippy off-roaders', color: 0x2b2b2b, rim: 0x795548, size: 1.25, stars: 0 },
  { id: 'slick', name: 'Slicks', desc: 'Low profile speed rings', color: 0x1a1a1a, rim: 0xffd600, size: 0.85, stars: 0 },
  { id: 'retro', name: 'Retro', desc: 'Whitewall classics', color: 0x3a3a3a, rim: 0xfafafa, size: 1.0, stars: 0 },
  { id: 'neon', name: 'Neon Glow', desc: 'They hum quietly', color: 0x141420, rim: 0x00e5ff, size: 1.0, glow: true, stars: 10 }
];

export const KART_SPOILERS = [
  { id: 'none', name: 'None', desc: 'Clean and simple', stars: 0 },
  { id: 'wing', name: 'Wing', desc: 'A tasteful wing', stars: 0 },
  { id: 'bigwing', name: 'Mega Wing', desc: 'Absolutely enormous', stars: 0 },
  { id: 'fin', name: 'Shark Fin', desc: 'Cuts through air (allegedly)', stars: 0 },
  { id: 'rocket', name: 'Rocket Pods', desc: 'Non-functional. Probably.', stars: 15 }
];

export const KART_TRAILS = [
  { id: 'sparkle', name: 'Sparkle', colors: [0xffffff, 0xffe082], stars: 0 },
  { id: 'flame', name: 'Flame', colors: [0xff7043, 0xffca28], stars: 0 },
  { id: 'bubbles', name: 'Bubbles', colors: [0x81d4fa, 0xb3e5fc], stars: 0 },
  { id: 'rainbow', name: 'Rainbow', colors: [0xff5252, 0xffd740, 0x69f0ae, 0x40c4ff, 0xe040fb], stars: 8 },
  { id: 'stars', name: 'Stardust', colors: [0xfff59d, 0xce93d8], stars: 12 }
];

export const POWERUPS = {
  turbo:   { id: 'turbo',   name: 'Turbo Core',    icon: '🔥', color: '#ff7043', desc: 'Powerful temporary speed boost' },
  orb:     { id: 'orb',     name: 'Pulse Orb',     icon: '🔮', color: '#ab47bc', desc: 'Fires forward, spins out the first racer hit' },
  slime:   { id: 'slime',   name: 'Slime Patch',   icon: '🟢', color: '#8bc34a', desc: 'Drops a slippery puddle behind you' },
  shield:  { id: 'shield',  name: 'Shield Bubble', icon: '🛡️', color: '#29b6f6', desc: 'Blocks one attack' },
  storm:   { id: 'storm',   name: 'Storm Cloud',   icon: '⛈️', color: '#5c6bc0', desc: 'Slows all racers ahead of you' },
  magnet:  { id: 'magnet',  name: 'Magnet Beam',   icon: '🧲', color: '#ef5350', desc: 'Pulls in energy bolts and reels you toward the racer ahead' },
  rocket:  { id: 'rocket',  name: 'Rocket Beetle', icon: '🪲', color: '#ffa726', desc: 'Homes in on the racer directly ahead' },
  phantom: { id: 'phantom', name: 'Phantom Shift', icon: '👻', color: '#b39ddb', desc: 'Ghost through hazards with bonus speed' }
};

// Weighted item tables by race position tier.
export const ITEM_TABLES = {
  front: [ ['shield', 4], ['slime', 4], ['orb', 3], ['turbo', 1], ['storm', 0], ['magnet', 1], ['rocket', 0], ['phantom', 1] ],
  mid:   [ ['shield', 2], ['slime', 2], ['orb', 3], ['turbo', 3], ['storm', 1], ['magnet', 2], ['rocket', 2], ['phantom', 1] ],
  back:  [ ['shield', 1], ['slime', 1], ['orb', 1], ['turbo', 4], ['storm', 3], ['magnet', 2], ['rocket', 3], ['phantom', 3] ]
};

export const DIFFICULTIES = [
  { id: 'easy',   name: 'Easy',   aiSpeed: 0.86, aiMistake: 1.8, rubber: 0.5, stars: 0 },
  { id: 'normal', name: 'Normal', aiSpeed: 0.94, aiMistake: 1.0, rubber: 0.8, stars: 0 },
  { id: 'hard',   name: 'Hard',   aiSpeed: 1.0,  aiMistake: 0.5, rubber: 1.0, stars: 6 },
  { id: 'turbo',  name: 'Turbo',  aiSpeed: 1.06, aiMistake: 0.25, rubber: 1.2, stars: 20 }
];

export const MODES = [
  { id: 'race', name: 'Standard Race', desc: 'Three laps against seven rivals' },
  { id: 'timetrial', name: 'Time Trial', desc: 'Solo run — beat your best lap' },
  { id: 'elimination', name: 'Elimination', desc: 'Last place is knocked out every 20 seconds' },
  { id: 'energyrush', name: 'Energy Rush', desc: 'Grab the most energy bolts in 90 seconds' }
];

export const STARS_BY_POSITION = [5, 4, 3, 2, 2, 1, 1, 1];

export function getRacer(id) { return RACERS.find(r => r.id === id) || RACERS[0]; }
export function pickWeighted(table, rng = Math.random) {
  let total = 0;
  for (const [, w] of table) total += w;
  let roll = rng() * total;
  for (const [id, w] of table) { roll -= w; if (roll <= 0 && w > 0) return id; }
  return table[table.length - 1][0];
}
