// @ts-check
/**
 * Keys and timing for one exercise. Pure functions; tested in
 * tests/sequence.test.js.
 *
 *   buildSteps()    → which keys, in order, respecting the range floor/ceiling
 *   buildTimeline() → every click, chord change and note, in beats
 */
import { parseNote, parsePitchClass, pitchClassOf, FLAT_NAMES, parseNoteParts } from '../theory/notes.js';
import { parsePattern, patternSpan, patternBeats, parseMeter } from '../theory/pattern.js';

/**
 * @typedef {Object} Step   one repetition, in one key
 * @property {number} offset    semitones from the exercise's start pitch
 * @property {number} startMidi the first pitch of the pattern in this key
 * @property {string} keyName   pitch-class name for display / key signature, e.g. "A"
 */

/**
 * Work out the keys for an exercise.
 *
 * down / up: move a half step each repetition. When the next key would put
 *   any note of the pattern below the floor or above the ceiling:
 *     onLimit 'stop'    → the exercise ends early;
 *     onLimit 'reverse' → it turns around and heads back the other way
 *                         (bouncing again at the other limit if needed).
 * list: play the listed keys in order (cycling if reps is larger). A key
 *   without an octave ("Eb") goes in the octave nearest the start pitch; if
 *   that's out of range it tries an octave up or down. A key that won't fit
 *   ends the exercise ('stop') or is skipped ('reverse').
 *
 * @param {import('./exercise.js').Exercise} ex normalized exercise
 * @returns {{ steps: Step[], stoppedEarly: boolean }}
 */
export function buildSteps(ex) {
  const start = parseNote(ex.start);
  const floor = parseNote(ex.range.floor);
  const ceiling = parseNote(ex.range.ceiling);
  const span = patternSpan(parsePattern(ex.pattern, ex.beat).events) ?? { low: 0, high: 0 };
  const fits = (offset) => start + offset + span.low >= floor && start + offset + span.high <= ceiling;

  /** @type {Step[]} */
  const steps = [];
  const make = (offset, keyName) => ({
    offset,
    startMidi: start + offset,
    keyName: keyName ?? FLAT_NAMES[pitchClassOf(start + offset)],
  });

  if (ex.transpose.rule === 'list') {
    const keys = ex.transpose.keys;
    let misses = 0;
    for (let i = 0; steps.length < ex.reps && keys.length && misses < keys.length; i++) {
      const { offset, keyName } = placeKey(keys[i % keys.length], start);
      const fitted = [offset, offset + 12, offset - 12].find(fits);
      if (fitted === undefined) {
        if (ex.range.onLimit === 'stop') return { steps, stoppedEarly: true };
        misses++;
        continue;
      }
      misses = 0;
      steps.push(make(fitted, keyName));
    }
    return { steps, stoppedEarly: false };
  }

  let dir = ex.transpose.rule === 'up' ? 1 : -1;
  let offset = 0;
  while (steps.length < ex.reps) {
    if (fits(offset)) {
      steps.push(make(offset));
      offset += dir;
    } else if (ex.range.onLimit === 'reverse' && steps.length) {
      dir = -dir;
      offset = steps[steps.length - 1].offset + dir;
      if (!fits(offset)) return { steps, stoppedEarly: true }; // range too narrow to turn
    } else {
      return { steps, stoppedEarly: true };
    }
  }
  return { steps, stoppedEarly: false };
}

/**
 * Offset of a listed key from the start pitch.
 * "Eb3" is exact; "Eb" lands in the nearest octave (ties go down).
 * @param {string} key
 * @param {number} start MIDI
 */
function placeKey(key, start) {
  const k = key.trim().replace('♭', 'b').replace('♯', '#');
  if (/\d/.test(k)) {
    const { letter, accidental } = parseNoteParts(k);
    return { offset: parseNote(k) - start, keyName: letter + accidental };
  }
  let diff = (((parsePitchClass(k) - start) % 12) + 12) % 12;
  if (diff >= 6) diff -= 12;
  const { letter, accidental } = parseNoteParts(`${k}4`);
  return { offset: diff, keyName: letter + accidental };
}

/**
 * @typedef {Object} Timeline
 * @property {Step[]} steps
 * @property {boolean} stoppedEarly
 * @property {import('../theory/pattern.js').PatternEvent[]} events  the pattern
 * @property {number} beatsPerBar
 * @property {number} countInBeats
 * @property {number} pickup          beats of the pattern before the downbeat
 * @property {number} patternBars     bars from each key's downbeat to the end of
 *                                    its pattern (the pickup isn't counted)
 * @property {number[]} stepStarts    beat where each key's first note is (the
 *                                    pickup, if there is one)
 * @property {number[]} downbeats     beat 1 of each key's first full bar
 * @property {{ beat: number, stepIndex: number }[]} chordChanges
 *           the backing chord changes at the start of the rest bars before a
 *           key (or, with no rest bars, as its pickup starts), so you hear
 *           the new key before you play it
 * @property {{ beat: number, stepIndex: number, eventIndex: number }[]} notes
 * @property {{ beat: number, accent: boolean, countIn: boolean }[]} clicks
 * @property {number} totalBeats
 */

/**
 * Lay out the whole exercise in beats (from 0 = start of the count-in).
 * Everything is in whole bars: count-in, each pattern (padded to the bar)
 * and the rests, so the metronome accent always falls on the downbeat.
 *
 * A pickup is played in the last beats before a key's downbeat: inside the
 * count-in for the first key, inside the rest bars for the others. With no
 * rest bars it goes in the end of the previous pattern's last bar, which gets
 * an extra bar if the pattern doesn't leave room. A pickup always gets at
 * least one bar of count-in, even if the count-in is set to 0.
 * @param {import('./exercise.js').Exercise} ex normalized, valid exercise
 * @returns {Timeline}
 */
export function buildTimeline(ex) {
  const { events } = parsePattern(ex.pattern, ex.beat);
  const beatsPerBar = parseMeter(ex.meter)?.beats ?? 4;
  const { steps, stoppedEarly } = buildSteps(ex);
  const pickup = Math.max(0, Math.min(ex.pickup ?? 0, beatsPerBar - 0.001));
  const restLen = ex.restBars * beatsPerBar;
  // Room needed after the downbeat: the rest of the pattern, plus space at the
  // end of the last bar for the next key's pickup when there are no rest bars.
  const afterDownbeat = patternBeats(events) - pickup + (restLen ? 0 : pickup);
  const patternBars = Math.max(1, Math.ceil(afterDownbeat / beatsPerBar - 1e-9));
  const patternLen = patternBars * beatsPerBar;
  const countInBeats = Math.max(ex.countInBars, pickup > 0 ? 1 : 0) * beatsPerBar;

  const downbeats = steps.map((_, i) => countInBeats + i * (patternLen + restLen));
  const stepStarts = downbeats.map((d) => d - pickup);
  const chordChanges = steps.map((_, i) => ({
    beat: i === 0 ? 0 : restLen ? downbeats[i] - restLen : stepStarts[i],
    stepIndex: i,
  }));

  const notes = [];
  steps.forEach((_, stepIndex) => {
    let beat = stepStarts[stepIndex];
    events.forEach((e, eventIndex) => {
      notes.push({ beat, stepIndex, eventIndex });
      beat += e.beats;
    });
  });

  const totalBeats = steps.length ? downbeats[steps.length - 1] + patternLen : 0;
  const clicks = [];
  for (let b = 0; b < totalBeats; b++) {
    clicks.push({ beat: b, accent: b % beatsPerBar === 0, countIn: b < countInBeats });
  }

  return {
    steps,
    stoppedEarly,
    events,
    beatsPerBar,
    countInBeats,
    pickup,
    patternBars,
    stepStarts,
    downbeats,
    chordChanges,
    notes,
    clicks,
    totalBeats,
  };
}
