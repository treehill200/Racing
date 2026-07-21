# 🏁 Turbo Trails

**Turbo Trails** is a fast, colorful, chaotic 3D arcade kart racing game that runs
entirely in your browser. Drift for boosts, sling original power-ups, hunt down
shortcuts and out-race seven rival AI drivers across three imaginative tracks.

Everything — characters, tracks, art, sound effects and music — is an original
creation. The visuals are procedural low-poly Three.js, and every sound is
synthesized live with the Web Audio API (no asset downloads, no accounts, no
backend).

![Made with Three.js](https://img.shields.io/badge/three.js-r170-049EF4) ![Vite](https://img.shields.io/badge/vite-6-646CFF)

---

## Getting started

Requirements: Node.js 18+ and npm.

```bash
npm install
npm run dev
```

Open the printed URL (usually `http://localhost:5173`) in a modern browser
(Chrome, Edge or Firefox recommended). For a production build:

```bash
npm run build
npm run preview
```

## Controls

| Input | Action |
| --- | --- |
| `W` / `↑` | Accelerate |
| `S` / `↓` | Brake / reverse |
| `A` `D` / `←` `→` | Steer |
| `Shift` (hold) | Drift |
| `Space` | Use power-up |
| `V` (hold) | Look behind (temporarily hides the rear-view mirror) |
| `R` | Respawn at the last checkpoint |
| `Esc` | Pause |

Basic **gamepad** support: left stick steers, right trigger / `A` accelerates,
left trigger / `X` brakes, bumpers drift, `B` fires the item, `Start` pauses.

## How it plays

- **Drifting** is the heart of the game. Hold `Shift` while turning to slide;
  keep it going to charge **blue → orange → purple** sparks, then release for a
  mini / super / ultra boost.
- **Energy bolts (⚡)** scattered on the track raise your top speed — up to ten
  at once. Get hit and you'll drop some.
- **Item capsules** grant one of eight original power-ups, with smarter odds
  the further back you are:
  - 🔥 **Turbo Core** — big temporary speed boost
  - 🔮 **Pulse Orb** — fires forward, spins out the first racer hit
  - 🟢 **Slime Patch** — slippery puddle dropped behind you
  - 🛡️ **Shield Bubble** — blocks one attack
  - ⛈️ **Storm Cloud** — slows every racer ahead of you
  - 🧲 **Magnet Beam** — attracts bolts and reels you toward the racer ahead
  - 🪲 **Rocket Beetle** — homes in on the racer directly ahead
  - 👻 **Phantom Shift** — ghost through hazards with bonus speed
- **Drafting** behind rivals grants slipstream speed; **boost pads** and
  **shortcuts** reward risky lines. Fall off and you're rescued at the last
  checkpoint.

## Tracks

1. **Sunny Sprint** — breezy coastal loop: boardwalk, tunnel, bouncing beach
   balls and a shallow-water bay shortcut.
2. **Neon Heights** — elevated night-city circuit: sharp turns, sliding
   barriers, a big jump, glowing tunnel and a narrow rooftop shortcut. Watch
   the unrailed edges!
3. **Frostbite Falls** — snowy mountain descent: slippery ice, rolling
   snowballs, an ice cave, a waterfall bridge and a hidden cave shortcut.

## Modes

- **Standard Race** — three laps vs. seven AI racers
- **Time Trial** — solo, chase your best lap
- **Elimination** — last place is knocked out every 20 seconds
- **Energy Rush** — collect the most ⚡ before the 90-second timer ends

Four difficulty levels (Easy → Turbo; the top ones unlock with stars). AI
racers follow the racing line with individual skill, drift corners, take
shortcuts, use items, make believable mistakes and rubber-band gently to keep
races close.

## Racers

Eight original drivers, each with their own stats (speed / acceleration /
handling / weight), look and victory celebration: **Nova**, **Bolt**, **Miko**,
**Reef**, **Ember**, **Sprout**, **Rexel** and **Luna**.

## Customization & progression

Mix and match **4 kart bodies, 9 colors, 5 wheel styles, 5 spoilers and
5 boost trails** on a live rotating 3D preview. Racing earns **stars** that
unlock extra colors, wheels, spoilers, trails and the Hard/Turbo difficulties.
Selections, settings, records and progression are saved in `localStorage` —
no account needed.

## Settings

Graphics quality, resolution scale, shadow quality, fullscreen, camera shake,
speed lines, rear-view mirror, and separate master/music/SFX volume sliders.
Saved locally.

## Tech notes

- **Stack:** Vite + JavaScript + Three.js + Web Audio API. No paid
  dependencies, no backend.
- **Performance:** instanced scenery meshes, merged geometries, pooled
  GPU particles, a single shadow-casting light that follows the player,
  localized spline queries for physics/AI, and full disposal of Three.js
  resources between races.
- **Audio:** engine pitch tracks speed; drift skids, impacts, power-ups,
  crowd cheers, per-track ambience and original chiptune-style music are all
  synthesized at runtime.

### Project layout

```
src/
  main.js               entry point
  game/                 Game loop, RaceManager, Input, Audio, Save
  vehicles/             Kart visuals, arcade physics, player & AI control
  tracks/               Track engine, scenery kit, 3 track definitions
  items/                Item boxes, bolts, power-ups, projectiles
  characters/           Racer & part data, item tables, difficulties
  ui/                   Main menu, HUD, results, kart preview
  effects/              Pooled particle systems
  styles/               UI stylesheet
```

Have fun out there — and remember: release the drift *after* the purple
sparks. 🟣💨
