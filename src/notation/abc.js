// @ts-check
/**
 * Turn a pattern in a given key into ABC notation (bass clef) for abcjs.
 * Pure; tested in tests/abc.test.js.
 *
 * - Spelling: the exercise's start pitch is the key's tonic; notes are
 *   spelled as in that major key (chromatic notes as ♭2 ♭3 ♯4 ♭6 ♭7).
 * - Accidentals follow engraving rules: one is written only when a note
 *   differs from the key signature or from an earlier accidental in the
 *   same bar, and they reset at each bar line.
 * - Bar lines come from the meter; a note that crosses one is split and tied.
 * - Short notes within one beat are beamed together.
 */
import { FLAT_NAMES, parseNoteParts, parsePitchClass, nameAtMidi, spellInKey, spellAbove } from '../theory/notes.js';
import { parseMeter } from '../theory/pattern.js';

/** Key names that have a standard major key signature. */
export const MAJOR_KEYS = ['C', 'G', 'D', 'A', 'E', 'B', 'F#', 'C#', 'F', 'Bb', 'Eb', 'Ab', 'Db', 'Gb', 'Cb'];
const MAJOR_SCALE = [0, 2, 4, 5, 7, 9, 11];
/** @type {Record<string, number>} */
const ACC_VALUE = { '': 0, '#': 1, '##': 2, b: -1, bb: -2 };
/** @type {Record<string, string>} */
const ACC_ABC = { '-2': '__', '-1': '_', '0': '=', '1': '^', '2': '^^' };
const EPS = 1e-6;

/**
 * A real major-key name for a key: "A#" (no such signature) becomes "Bb".
 * @param {string} keyName
 */
export function keySignatureFor(keyName) {
  return MAJOR_KEYS.includes(keyName) ? keyName : FLAT_NAMES[parsePitchClass(keyName)];
}

/**
 * Which letters are sharp or flat in a major key: { B: -1, E: -1, … }.
 * @param {string} key a name from MAJOR_KEYS
 */
export function keyAccidentals(key) {
  /** @type {Record<string, number>} */
  const out = {};
  MAJOR_SCALE.forEach((semis, degree) => {
    const { letter, accidental } = parseNoteParts(spellAbove(`${key}4`, semis, degree));
    out[letter] = ACC_VALUE[accidental];
  });
  return out;
}

/**
 * Note length in beats → ABC length with L:1/4 (1 beat = "", 2 = "2", ½ = "/2", 1½ = "3/2").
 * @param {number} beats
 */
export function abcLength(beats) {
  for (const d of [1, 2, 4, 8, 16, 3, 6, 12]) {
    const n = Math.round(beats * d);
    if (Math.abs(n / d - beats) < EPS) {
      if (d === 1) return n === 1 ? '' : String(n);
      return n === 1 ? `/${d}` : `${n}/${d}`;
    }
  }
  return String(beats); // unusual lengths: let abcjs do its best
}

/**
 * Pitch letter and octave marks: C4 → "C", C5 → "c", Bb1 → "B,,,", D3 → "D,".
 * @param {string} letter
 * @param {number} octave
 */
function abcPitch(letter, octave) {
  return octave >= 5 ? letter.toLowerCase() + "'".repeat(octave - 5) : letter + ','.repeat(4 - octave);
}

/**
 * @param {{
 *   events: import('../theory/pattern.js').PatternEvent[],
 *   startMidi: number,
 *   keyName: string,
 *   meter?: string,
 *   keySignature?: boolean,
 *   barsPerLine?: number,
 *   pickup?: number,
 * }} opts
 *   pickup: beats before the first bar line, drawn as a short first bar
 *   (not counted in barsPerLine).
 * @returns {{ abc: string, eventForNote: number[], bars: number }}
 *   eventForNote[i] is the pattern event drawn by the i-th note/rest symbol
 *   (−1 for padding rests), so the player can highlight the right symbols.
 */
export function patternToAbc({ events, startMidi, keyName, meter = '4/4', keySignature = true, barsPerLine = 4, pickup = 0 }) {
  const key = keySignatureFor(keyName);
  const tonic = nameAtMidi(key, startMidi);
  const sig = keySignature ? keyAccidentals(key) : {};
  const beatsPerBar = parseMeter(meter)?.beats ?? 4;

  /** @type {string[]} */
  const out = [];
  /** @type {number[]} */
  const eventForNote = [];
  /** accidentals in force in the current bar, by "letter+octave" */
  let barState = new Map();
  // beats into the current bar; a pickup bar starts part-way through one
  let pos = pickup > EPS && pickup < beatsPerBar ? beatsPerBar - pickup : 0;
  let inPickup = pos > 0;
  let bars = 0;
  let prevLen = 1;

  /** @param {string} name */
  function noteText(name) {
    const { letter, accidental, octave } = parseNoteParts(name);
    const want = ACC_VALUE[accidental];
    const id = `${letter}${octave}`;
    const current = barState.has(id) ? barState.get(id) : sig[letter] ?? 0;
    barState.set(id, want);
    return (want === current ? '' : ACC_ABC[String(want)]) + abcPitch(letter, octave);
  }

  function emit(text, len, eventIndex) {
    const onBeat = Math.abs(pos - Math.round(pos)) < EPS;
    const beam = len < 1 - EPS && prevLen < 1 - EPS && !onBeat;
    out.push(beam ? text : ` ${text}`);
    eventForNote.push(eventIndex);
    prevLen = len;
    pos += len;
    if (pos > beatsPerBar - EPS) {
      if (!inPickup) bars++;
      inPickup = false;
      pos = 0;
      barState = new Map();
      out.push(bars > 0 && bars % barsPerLine === 0 ? ' |\n' : ' |');
    }
  }

  events.forEach((e, i) => {
    const name = e.semitones === null ? null : spellInKey(tonic, e.semitones);
    let remaining = e.beats;
    while (remaining > EPS) {
      const len = Math.min(remaining, beatsPerBar - pos);
      remaining -= len;
      const tie = name && remaining > EPS ? '-' : '';
      emit((name ? noteText(name) : 'z') + abcLength(len) + tie, len, i);
    }
  });

  // Fill the last bar with a rest, matching how the player pads patterns.
  if (pos > EPS) emit(`z${abcLength(beatsPerBar - pos)}`, beatsPerBar - pos, -1);

  const body = out.join('').replace(/ \|\n?$/, ' |]').trim();
  // A one-line pattern is stretched to the full staff width.
  const stretch = bars <= barsPerLine ? ['%%stretchlast 1'] : [];
  const header = ['X:1', ...stretch, `M:${meter}`, 'L:1/4', `K:${keySignature ? key : 'C'} clef=bass`].join('\n');
  return { abc: `${header}\n${body}\n`, eventForNote, bars };
}
