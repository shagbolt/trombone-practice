// @ts-check
/**
 * Pitch-meter logic: turn raw pitch readings into "you are N cents from the
 * nearest chord tone". Pure functions only; tested in tests/meter.test.js.
 *
 * Pipeline, once per analysis frame:
 *
 *   analyzeBuffer()  →  smoother.push()  →  nearestTarget()  →  history.push()
 *   (Hz or null)        (steady Hz)          (target + cents)    (for the graph)
 */
import { PitchDetector } from 'pitchy';
import { parseNoteParts, centsBetween } from '../theory/notes.js';

// ── 1. Analysis of one buffer of mic samples ──────────────────

/** Lowest/highest pitch we accept: a bit below Bb0 (29 Hz) to well above F5. */
export const MIN_HZ = 25;
export const MAX_HZ = 1100;

/** pitchy detectors are reusable per buffer size; cache one per size. */
const detectors = new Map();

/**
 * Find the pitch in one buffer of samples.
 * @param {Float32Array} samples time-domain audio, −1…1
 * @param {number} sampleRate
 * @param {{ minDb?: number, minClarity?: number }} [opts]
 * @returns {{ freq: number | null, clarity: number, db: number }}
 *   freq is null when the input is too quiet, too noisy or out of range.
 */
export function analyzeBuffer(samples, sampleRate, { minDb = -50, minClarity = 0.9 } = {}) {
  const db = rmsDb(samples);
  if (db < minDb) return { freq: null, clarity: 0, db };

  let detector = detectors.get(samples.length);
  if (!detector) {
    detector = PitchDetector.forFloat32Array(samples.length);
    detectors.set(samples.length, detector);
  }
  const [freq, clarity] = detector.findPitch(samples, sampleRate);
  const ok = clarity >= minClarity && freq >= MIN_HZ && freq <= MAX_HZ;
  return { freq: ok ? freq : null, clarity, db };
}

/**
 * Loudness of a buffer in dBFS (0 = full scale, silence ≈ −∞).
 * @param {Float32Array} samples
 */
export function rmsDb(samples) {
  let sum = 0;
  for (let i = 0; i < samples.length; i++) sum += samples[i] * samples[i];
  const rms = Math.sqrt(sum / samples.length);
  return rms > 0 ? 20 * Math.log10(rms) : -Infinity;
}

// ── 2. Smoothing ──────────────────────────────────────────────

/**
 * Steadies the reading so the needle doesn't jitter:
 *  - a short median filter throws away one-off glitches (e.g. a frame that
 *    jumps an octave as a note starts),
 *  - then an exponential moving average smooths what's left.
 * Works in cents (log frequency) so smoothing is even across the range.
 * A run of silent frames resets it, so a new note starts fresh.
 *
 * @param {{ medianSize?: number, alpha?: number, resetAfter?: number }} [opts]
 *   alpha: 0…1, higher = faster/jumpier. resetAfter: silent frames before reset.
 */
export function createSmoother({ medianSize = 5, alpha = 0.3, resetAfter = 6 } = {}) {
  /** @type {number[]} */
  let recent = [];
  /** @type {number | null} */
  let ema = null;
  let silent = 0;

  return {
    /**
     * @param {number | null} freq
     * @returns {number | null} smoothed frequency, or null while silent
     */
    push(freq) {
      if (freq == null) {
        if (++silent >= resetAfter) {
          recent = [];
          ema = null;
        }
        return silent >= resetAfter ? null : ema == null ? null : centsToHz(ema);
      }
      silent = 0;
      const c = hzToCents(freq);
      recent.push(c);
      if (recent.length > medianSize) recent.shift();
      const med = median(recent);
      // A jump of more than a semitone means a new note: follow it at once.
      ema = ema == null || Math.abs(med - ema) > 100 ? med : ema + alpha * (med - ema);
      return centsToHz(ema);
    },
    reset() {
      recent = [];
      ema = null;
      silent = 0;
    },
  };
}

/** Absolute cents above 1 Hz — just a convenient log scale. */
const hzToCents = (hz) => 1200 * Math.log2(hz);
const centsToHz = (c) => Math.pow(2, c / 1200);

/** @param {number[]} values */
export function median(values) {
  const s = [...values].sort((a, b) => a - b);
  const mid = s.length >> 1;
  return s.length % 2 ? s[mid] : (s[mid - 1] + s[mid]) / 2;
}

// ── 3. Nearest chord-tone target ──────────────────────────────

/**
 * @typedef {Object} Target
 * @property {string} id          chord-tone id ("R", "M3", …)
 * @property {string} label       e.g. "M3"
 * @property {string} name        target note with its octave, e.g. "D3"
 * @property {number} targetFreq  the (just or ET) target in Hz
 * @property {number} cents       how far you are from it: + sharp, − flat
 */

/**
 * Find the chord tone you're closest to, in any octave, and your offset from
 * it. Targets are the chord's actual frequencies, so in just mode you're
 * measured against the pure third, not the equal-tempered one.
 *
 * Hysteresis: if you were on `prevId`, stay on it unless another tone is
 * clearly closer (by `stickiness` cents). That stops the label flickering
 * when you're halfway between two chord tones.
 *
 * @param {number} freq   your pitch in Hz
 * @param {{ id: string, label: string, name: string, freq: number }[]} tones the chord
 * @param {string | null} [prevId]
 * @param {number} [stickiness=15]
 * @returns {Target | null}
 */
export function nearestTarget(freq, tones, prevId = null, stickiness = 15) {
  if (!tones.length || !(freq > 0)) return null;

  const candidates = tones.map((t) => {
    const octaves = Math.round(Math.log2(freq / t.freq));
    const targetFreq = t.freq * Math.pow(2, octaves);
    return {
      id: t.id,
      label: t.label,
      name: shiftOctave(t.name, octaves),
      targetFreq,
      cents: centsBetween(targetFreq, freq),
    };
  });

  let best = candidates[0];
  for (const c of candidates) if (Math.abs(c.cents) < Math.abs(best.cents)) best = c;

  const prev = prevId ? candidates.find((c) => c.id === prevId) : null;
  if (prev && prev !== best && Math.abs(prev.cents) - Math.abs(best.cents) < stickiness) return prev;
  return best;
}

/**
 * Move a spelled note name by whole octaves: shiftOctave('D3', -1) → 'D2'.
 * @param {string} name
 * @param {number} octaves
 */
export function shiftOctave(name, octaves) {
  const { letter, accidental, octave } = parseNoteParts(name);
  return `${letter}${accidental}${octave + octaves}`;
}

// ── 4. History for the long-tone graph ────────────────────────

/**
 * Fixed-length record of recent readings for the history line.
 * Each point is { t: seconds, cents: number | null } (null = silence/gap).
 * @param {number} [seconds=15] how much history to keep
 */
export function createHistory(seconds = 15) {
  /** @type {{ t: number, cents: number | null }[]} */
  let points = [];
  return {
    /** @param {number} t @param {number | null} cents */
    push(t, cents) {
      points.push({ t, cents });
      const cutoff = t - seconds;
      let drop = 0;
      while (drop < points.length && points[drop].t < cutoff) drop++;
      if (drop) points = points.slice(drop);
    },
    points: () => points,
    clear() {
      points = [];
    },
    seconds,
  };
}
