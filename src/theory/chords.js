// @ts-check
/**
 * Chord voicings for the drone and for routine backing chords.
 *
 * A chord is built from a root note plus a list of interval ids. Each interval
 * knows its size in semitones and how many letter names it spans (for spelling).
 * buildChord() returns the frequencies for either tuning (see tuning.js), so
 * the drone, the pitch meter and the routine player all agree on the targets.
 */
import { parseNote, parseNoteParts, spellAbove, midiToFreq } from './notes.js';
import { justRatio, justDeviationCents } from './tuning.js';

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
 * @property {'equal' | 'just'} [tuning]
 * @property {'7/4' | '9/5'} [seventh] which just ratio the m7 uses
 */

/**
 * @typedef {Object} ChordTone
 * @property {string} id        interval id, stable while the chord changes (used to glide voices)
 * @property {string} label     e.g. "M3"
 * @property {string} name      spelled note, e.g. "D3"
 * @property {number} midi
 * @property {number} freq      Hz, in the requested tuning
 * @property {number} etFreq    Hz in equal temperament (for comparison)
 * @property {number} cents     deviation of `freq` from ET (0 in equal temperament)
 */

/**
 * Build the list of sounding chord tones.
 * @param {ChordOptions} opts
 * @returns {ChordTone[]}
 */
export function buildChord({
  root,
  voicing,
  octaveDouble = false,
  register = 0,
  a4 = 440,
  tuning = 'equal',
  seventh = '7/4',
}) {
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
    const etFreq = midiToFreq(midi, a4);
    // Just: a pure ratio above the (equal-tempered) root.
    const just = tuning === 'just';
    return {
      id,
      label: iv.label,
      name: spellAbove(soundingRoot, iv.semitones, iv.steps),
      midi,
      freq: just ? midiToFreq(rootMidi, a4) * justRatio(id, seventh) : etFreq,
      etFreq,
      cents: just ? justDeviationCents(id, iv.semitones, seventh) : 0,
    };
  });
}
