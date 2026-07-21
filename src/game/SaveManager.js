// Persists settings, selections, progression and records in localStorage.

const KEY = 'turbo-trails-save-v1';

const DEFAULTS = {
  settings: {
    quality: 'medium',        // low | medium | high
    resolutionScale: 1.0,     // 0.5 .. 1.0
    shadows: 'medium',        // off | low | medium | high
    cameraShake: true,
    speedLines: true,
    rearView: true,
    masterVolume: 0.8,
    musicVolume: 0.6,
    sfxVolume: 0.8
  },
  selection: {
    racer: 'nova',
    kart: { body: 'classic', color: 'crimson', wheel: 'standard', spoiler: 'wing', trail: 'sparkle' },
    difficulty: 'normal',
    mode: 'race',
    track: 'sunny'
  },
  progress: {
    stars: 0,
    racesFinished: 0,
    wins: 0
  },
  records: {
    bestLaps: {},   // trackId -> ms
    bestTotals: {}  // trackId -> ms
  }
};

function deepMerge(base, over) {
  const out = Array.isArray(base) ? [...base] : { ...base };
  if (!over || typeof over !== 'object') return out;
  for (const k of Object.keys(over)) {
    if (base && typeof base[k] === 'object' && base[k] !== null && !Array.isArray(base[k])) {
      out[k] = deepMerge(base[k], over[k]);
    } else {
      out[k] = over[k];
    }
  }
  return out;
}

class SaveManagerClass {
  constructor() {
    this.data = deepMerge(DEFAULTS, null);
    this.load();
  }

  load() {
    try {
      const raw = localStorage.getItem(KEY);
      if (raw) this.data = deepMerge(DEFAULTS, JSON.parse(raw));
    } catch (e) {
      console.warn('TurboTrails: could not load save data', e);
      this.data = deepMerge(DEFAULTS, null);
    }
  }

  save() {
    try {
      localStorage.setItem(KEY, JSON.stringify(this.data));
    } catch (e) {
      console.warn('TurboTrails: could not write save data', e);
    }
  }

  get settings() { return this.data.settings; }
  get selection() { return this.data.selection; }
  get progress() { return this.data.progress; }
  get records() { return this.data.records; }

  addStars(n) {
    this.data.progress.stars += n;
    this.save();
  }

  isUnlocked(item) {
    return (item.stars || 0) <= this.data.progress.stars;
  }

  recordLap(trackId, ms) {
    const best = this.data.records.bestLaps[trackId];
    if (!best || ms < best) {
      this.data.records.bestLaps[trackId] = ms;
      this.save();
      return true;
    }
    return false;
  }

  recordTotal(trackId, ms) {
    const best = this.data.records.bestTotals[trackId];
    if (!best || ms < best) {
      this.data.records.bestTotals[trackId] = ms;
      this.save();
      return true;
    }
    return false;
  }

  resetAll() {
    this.data = deepMerge(DEFAULTS, null);
    this.save();
  }
}

export const SaveManager = new SaveManagerClass();
