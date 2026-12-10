// @ts-check
/**
 * Chord voicings for the drone and for routine backing chords.
 *
 * A chord is built from a root note plus a list of interval ids. Each interval
 * knows its size in semitones and how many letter names it spans (for spelling).
 * Phase 2 will add a just-intonation ratio to each interval; the rest of the
 * app asks buildChord() for frequencies, so nothing else needs to change.
 */
import { parseNote, parseNoteParts, spellAbove, midiToFreq } from './notes.js';

/**
 * @typedef {Object} IntervalDef
 * @property {string} label       short name shown in the UI
 * @property {number} semitones   equal-tempered size
 * @property {number} steps       letter-name distance (third = 2, fifth = 4 …)
 */

/** @type {Record<string, IntervalDef>} */
export const INTERVALS = {
  R: { label: 'Root', semitones: 0, steps: 0 },
  m3: { label: 'm3', semitones: 3, steps: 2 },
  M3: { label: 'M3', semitones: 4, steps: 2 },
  P5: { label: 'P5', semitones: 7, steps: 4 },
  m7: { label: 'm7', semitones: 10, steps: 6 },
  R8: { label: '8ve', semitones: 12, steps: 7 },
};

/** The voicings offered in the UI, in display order. */
/** @type {Record<string, { label: string, intervals: string[] }>} */
export const VOICINGS = {
  root: { label: 'Root', intervals: ['R'] },
  fifth: { label: 'Root + 5th', intervals: ['R', 'P5'] },
  major: { label: 'Major', intervals: ['R', 'M3', 'P5'] },
  minor: { label: 'Minor', intervals: ['R', 'm3', 'P5'] },
  dom7: { label: 'Dom 7', intervals: ['R', 'M3', 'P5', 'm7'] },
};

/**
 * Register: where the drone sounds relative to the chosen root, in octaves.
 * Lets the root stay "Bb2" (your target pitch) while the drone sits below it.
 */
export const REGISTERS = [
  { value: -2, label: '2 oct below' },
  { value: -1, label: '1 oct below' },
  { value: 0, label: 'At pitch' },
  { value: 1, label: '1 oct above' },
];

/**
 * @typedef {Object} ChordOptions
 * @property {string} root            root note with octave, e.g. "Bb2"
 * @property {string} voicing         key of VOICINGS
 * @property {boolean} [octaveDouble] add the root an octave above
 * @property {number} [register]      octave shift applied to the whole chord
 * @property {number} [a4]            A4 reference in Hz
 */

/**
 * @typedef {Object} ChordTone
 * @property {string} id        interval id, stable while the chord changes (used to glide voices)
 * @property {string} label     e.g. "M3"
 * @property {string} name      spelled note, e.g. "D3"
 * @property {number} midi
 * @property {number} freq      Hz
 */

/**
 * Build the list of sounding chord tones.
 * @param {ChordOptions} opts
 * @returns {ChordTone[]}
 */
export function buildChord({ root, voicing, octaveDouble = false, register = 0, a4 = 440 }) {
  const def = VOICINGS[voicing];
  if (!def) throw new Error(`Unknown voicing "${voicing}"`);

  // Apply the register shift to the root's octave number, keeping its spelling.
  const { letter, accidental, octave } = parseNoteParts(root);
  const soundingRoot = `${letter}${accidental}${octave + register}`;
  const rootMidi = parseNote(soundingRoot);

  const ids = octaveDouble ? [...def.intervals, 'R8'] : def.intervals;
  return ids.map((id) => {
    const iv = INTERVALS[id];
    const midi = rootMidi + iv.semitones;
    return {
      id,
      label: iv.label,
      name: spellAbove(soundingRoot, iv.semitones, iv.steps),
      midi,
      freq: midiToFreq(midi, a4),
    };
  });
}
