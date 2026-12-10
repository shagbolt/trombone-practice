// @ts-check
/**
 * The exercise and routine data format, its defaults and validation.
 *
 * A routine is { id, name, exercises: Exercise[] }. Any field you leave out
 * of an exercise gets the default below, so hand-written routines can be short.
 * See README → "Adding a routine by hand".
 */
import { mergeDefaults } from '../store/store.js';
import { parseNote, parseNoteParts } from '../theory/notes.js';
import { parsePattern, parseMeter, patternSpan, patternBeats } from '../theory/pattern.js';
import { VOICINGS } from '../theory/chords.js';
import { GROOVES } from './grooves.js';

/**
 * @typedef {Object} Exercise
 * @property {string} name
 * @property {string} start        starting pitch, e.g. "Bb2" (also the key's tonic)
 * @property {string} pattern      see theory/pattern.js
 * @property {number} beat         default note length in beats
 * @property {string} meter        "4/4", "3/4", "2/4" …
 * @property {number} pickup       beats of the pattern played before the first
 *                                 downbeat (an anacrusis); 0 = starts on beat 1
 * @property {number} tempo        quarter notes per minute
 * @property {number} reps         how many keys to play
 * @property {{ rule: 'down' | 'up' | 'list', keys: string[] }} transpose
 * @property {{ floor: string, ceiling: string, onLimit: 'stop' | 'reverse' }} range
 * @property {number} countInBars  clicks before the first key
 * @property {number} restBars     silent bars between keys (you hear the next chord)
 * @property {boolean} keySignature show the key signature (off for chromatic material)
 * @property {{ voicing: string, tuning: 'just' | 'equal', seventh: '7/4' | '9/5',
 *              octaveDouble: boolean, register: number, style: string }} backing
 *           style: 'any' keeps whatever the player is set to; otherwise a style
 *           from routine/grooves.js ('drone', 'swing' …) that the player
 *           switches to when this exercise starts
 */

/** @type {Exercise} */
export const EXERCISE_DEFAULTS = {
  name: 'Exercise',
  start: 'Bb2',
  pattern: '0:4',
  beat: 1,
  meter: '4/4',
  pickup: 0,
  tempo: 72,
  reps: 12,
  transpose: { rule: 'down', keys: [] },
  range: { floor: 'Bb0', ceiling: 'F4', onLimit: 'stop' },
  countInBars: 1,
  restBars: 1,
  keySignature: true,
  backing: { voicing: 'major', tuning: 'just', seventh: '7/4', octaveDouble: false, register: 0, style: 'any' },
};

/**
 * Fill in defaults for any missing fields.
 * @param {Partial<Exercise> & Record<string, any>} ex
 * @returns {Exercise}
 */
export function normalizeExercise(ex) {
  const out = mergeDefaults(EXERCISE_DEFAULTS, ex ?? {});
  out.transpose.keys = Array.isArray(ex?.transpose?.keys) ? ex.transpose.keys.map(String) : [];
  return out;
}

/**
 * Check an exercise and describe every problem in plain words.
 * @param {Exercise} ex a normalized exercise
 * @returns {string[]} empty when the exercise is playable
 */
export function validateExercise(ex) {
  const errors = [];
  const note = (label, value) => {
    try {
      return parseNote(value);
    } catch {
      errors.push(`${label} "${value}" isn't a note name (try Bb2 or F#3)`);
      return null;
    }
  };
  const start = note('Start', ex.start);
  const floor = note('Range floor', ex.range.floor);
  const ceiling = note('Range ceiling', ex.range.ceiling);

  const { events, errors: patternErrors } = parsePattern(ex.pattern, ex.beat);
  for (const e of patternErrors) errors.push(e.index ? `Pattern, item ${e.index}: ${e.message}` : `Pattern: ${e.message}`);

  const meter = parseMeter(ex.meter);
  if (!meter) errors.push(`Meter "${ex.meter}" isn't supported (use 2/4, 3/4, 4/4 …)`);
  if (!(ex.pickup >= 0)) errors.push('The pickup can’t be negative');
  else if (meter && ex.pickup >= meter.beats - 1e-9) errors.push(`The pickup must be shorter than a bar (${meter.beats} beats)`);
  else if (ex.pickup > 0 && !patternErrors.length && ex.pickup >= patternBeats(events) - 1e-9) {
    errors.push('The pickup is as long as the whole pattern: there’s nothing left for the downbeat');
  }
  if (!(ex.beat > 0)) errors.push('Default note length must be more than 0 beats');
  if (!(ex.tempo >= 20 && ex.tempo <= 300)) errors.push('Tempo must be between 20 and 300');
  if (!(Number.isInteger(ex.reps) && ex.reps >= 1)) errors.push('Repetitions must be a whole number, 1 or more');
  if (!(ex.countInBars >= 0 && ex.restBars >= 0)) errors.push('Count-in and rest bars can’t be negative');
  if (!VOICINGS[ex.backing.voicing]) errors.push(`Unknown backing chord "${ex.backing.voicing}"`);
  if (ex.backing.style !== 'any' && !GROOVES.some((g) => g.value === ex.backing.style)) {
    errors.push(`Unknown backing style "${ex.backing.style}" (use ${GROOVES.map((g) => g.value).join(', ')} or any)`);
  }
  if (!['down', 'up', 'list'].includes(ex.transpose.rule)) errors.push(`Unknown transposition "${ex.transpose.rule}"`);

  if (ex.transpose.rule === 'list') {
    if (!ex.transpose.keys.length) errors.push('The key list is empty');
    for (const k of ex.transpose.keys) {
      try {
        if (!/\d/.test(k)) parseNoteParts(`${k}4`);
        else parseNoteParts(k);
      } catch {
        errors.push(`Key "${k}" isn't a note name`);
      }
    }
  }

  if (floor != null && ceiling != null && floor >= ceiling) errors.push('The range floor must be below the ceiling');
  const span = patternSpan(events);
  if (span && start != null && floor != null && ceiling != null && !patternErrors.length) {
    if (start + span.low < floor || start + span.high > ceiling) {
      errors.push('The first key already goes outside the range floor/ceiling');
    }
  }
  return errors;
}

/** Make a short random id for new routines and exercises. */
export function newId(prefix = 'r') {
  return `${prefix}-${Math.random().toString(36).slice(2, 9)}`;
}
