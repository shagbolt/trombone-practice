// @ts-check
/**
 * The one settings store for the whole app, saved to localStorage.
 *
 *   const store = createStore();
 *   store.get().drone.root                       // read
 *   store.update((s) => { s.drone.root = 'C3' }) // change (saves automatically)
 *   store.subscribe((state) => …)                // react to changes
 *
 * Saved data carries a `schema` number. When the shape changes in a later
 * phase, migrate() upgrades old saves instead of throwing them away.
 * Routines live in this same store (`routines`), seeded with the starter set.
 */
import { STARTER_ROUTINES } from '../routine/starterRoutines.js';

export const STORAGE_KEY = 'trombone-practice-companion';
export const SCHEMA_VERSION = 1;

export const DEFAULT_SETTINGS = {
  schema: SCHEMA_VERSION,
  theme: /** @type {'dark' | 'light'} */ ('dark'),
  /** Keep the screen on while something is playing or listening. */
  keepAwake: true,
  a4: 440,
  drone: {
    root: 'Bb2',
    voicing: 'major',
    octaveDouble: false,
    register: 0,
    volume: 0.6,
    fadeIn: 1.5,
    fadeOut: 2,
    timbre: 'organ',
    tuning: /** @type {'equal' | 'just'} */ ('just'),
    seventh: /** @type {'7/4' | '9/5'} */ ('7/4'),
  },
  meter: {
    // Quietest input (dBFS) treated as a note. Raise it if the meter reacts
    // to the drone or room noise; lower it if it misses soft playing.
    sensitivity: -50,
    // Ask the browser to cancel the drone from the mic. Helps in a live room,
    // but may colour the sound; off by default.
    echoCancellation: false,
  },
  player: {
    metronome: true,
    backingVolume: 0.5,
    clickVolume: 0.7,
    /** octaves added to every exercise's backing chord (−2 … +2) */
    chordOctave: 0,
    /** 'drone' or a groove from routine/grooves.js */
    backingStyle: 'drone',
    /** which instruments a groove uses */
    band: { bass: true, piano: true, drums: true },
    /** each instrument's level, 0 … 1 (0.6 = as balanced; see audio/band.js) */
    mix: { bass: 0.6, piano: 0.6, drums: 0.6 },
  },
  /** @type {any[]} see routine/exercise.js for the format */
  routines: structuredClone(STARTER_ROUTINES),
};

/** @typedef {typeof DEFAULT_SETTINGS} Settings */

/**
 * Deep-merge saved values over the defaults. Keys missing from the save get
 * defaults (so new settings appear automatically); saved values whose type
 * doesn't match the default are ignored (so a corrupt save can't break the app).
 * @template T
 * @param {T} defaults
 * @param {any} saved
 * @returns {T}
 */
export function mergeDefaults(defaults, saved) {
  if (!isPlainObject(defaults)) {
    return typeof saved === typeof defaults && saved !== null ? saved : defaults;
  }
  const out = /** @type {any} */ ({});
  const src = isPlainObject(saved) ? saved : {};
  for (const key of Object.keys(defaults)) {
    out[key] = mergeDefaults(/** @type {any} */ (defaults)[key], src[key]);
  }
  return out;
}

/**
 * Upgrade older saved data to the current schema. Add a step here whenever
 * SCHEMA_VERSION goes up.
 * @param {any} data
 */
export function migrate(data) {
  if (!isPlainObject(data)) return {};
  // (No migrations yet — schema 1 is the first version.)
  return { ...data, schema: SCHEMA_VERSION };
}

/**
 * @param {Pick<Storage, 'getItem' | 'setItem'> | null} [storage] defaults to localStorage
 */
export function createStore(storage = safeLocalStorage()) {
  /** @type {Settings} */
  let state = mergeDefaults(DEFAULT_SETTINGS, migrate(read(storage)));
  /** @type {Set<(s: Settings) => void>} */
  const listeners = new Set();
  /** @type {ReturnType<typeof setTimeout> | undefined} */
  let saveTimer;

  function save() {
    if (!storage) return;
    try {
      storage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch (err) {
      console.warn('Could not save settings', err);
    }
  }

  return {
    get: () => state,

    /** @param {(draft: Settings) => void} mutate */
    update(mutate) {
      const draft = structuredClone(state);
      mutate(draft);
      state = draft;
      for (const fn of listeners) fn(state);
      // Debounce so dragging a slider doesn't write on every pixel.
      clearTimeout(saveTimer);
      saveTimer = setTimeout(save, 250);
    },

    /** @param {(s: Settings) => void} fn @returns {() => void} unsubscribe */
    subscribe(fn) {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },

    /** Write immediately (e.g. before the page is hidden). */
    flush() {
      clearTimeout(saveTimer);
      save();
    },
  };
}

/** @typedef {ReturnType<typeof createStore>} Store */

/** @param {Pick<Storage, 'getItem'> | null} storage */
function read(storage) {
  if (!storage) return null;
  try {
    const raw = storage.getItem(STORAGE_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null; // unreadable save: start from defaults
  }
}

function safeLocalStorage() {
  try {
    return globalThis.localStorage ?? null;
  } catch {
    return null; // e.g. storage disabled
  }
}

/** @param {unknown} v */
function isPlainObject(v) {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}
