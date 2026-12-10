// @ts-check
/**
 * Note names, MIDI numbers and frequencies.
 *
 * Pure functions only (no DOM, no audio), so everything here is unit-tested
 * in tests/notes.test.js.
 *
 * Conventions:
 *  - MIDI note numbers: middle C (C4) = 60, A4 = 69, Bb2 = 46, Bb0 = 22.
 *  - Octave numbers follow scientific pitch notation: the number changes at C,
 *    so B3 is followed by C4, and Cb4 is the same pitch as B3.
 *  - The A4 reference is always passed in, so you can tune to 440, 442, 415, etc.
 */

/** Pitch-class names used for buttons and default spelling (flats suit band keys). */
export const FLAT_NAMES = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'Gb', 'G', 'Ab', 'A', 'Bb', 'B'];
export const SHARP_NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];

/** The seven letter names in order, and the pitch class of each natural note. */
export const LETTERS = ['C', 'D', 'E', 'F', 'G', 'A', 'B'];
/** @type {Record<string, number>} */
const LETTER_PC = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };

/** Accidental text → semitone adjustment. Accepts ASCII and Unicode symbols. */
/** @type {Record<string, number>} */
const ACCIDENTAL_VALUE = { '': 0, '#': 1, '♯': 1, '##': 2, x: 2, b: -1, '♭': -1, bb: -2 };
/** Semitone adjustment → accidental text (ASCII, as stored in settings). */
/** @type {Record<string, string>} */
const ACCIDENTAL_TEXT = { '-2': 'bb', '-1': 'b', '0': '', '1': '#', '2': '##' };

const NOTE_RE = /^\s*([A-Ga-g])(##|#|x|bb|b|♯|♭)?(-?\d+)\s*$/;

/**
 * Split a note name such as "Bb2" into its parts.
 * @param {string} name
 * @returns {{ letter: string, accidental: string, octave: number }}
 */
export function parseNoteParts(name) {
  const m = NOTE_RE.exec(name);
  if (!m) throw new Error(`Not a note name: "${name}" (expected something like Bb2 or F#3)`);
  const accidental = m[2] === '♯' ? '#' : m[2] === '♭' ? 'b' : m[2] === 'x' ? '##' : m[2] ?? '';
  return { letter: m[1].toUpperCase(), accidental, octave: Number(m[3]) };
}

/**
 * Note name → MIDI number. "Bb2" → 46, "A4" → 69.
 * @param {string} name
 */
export function parseNote(name) {
  const { letter, accidental, octave } = parseNoteParts(name);
  return (octave + 1) * 12 + LETTER_PC[letter] + ACCIDENTAL_VALUE[accidental];
}

/**
 * Pitch-class name (no octave) → 0–11. "Bb" → 10, "C#" → 1.
 * @param {string} name
 */
export function parsePitchClass(name) {
  return pitchClassOf(parseNote(`${name}4`));
}

/**
 * Wrap any MIDI number to its pitch class 0–11 (works for negatives too).
 * @param {number} midi
 */
export function pitchClassOf(midi) {
  return ((Math.round(midi) % 12) + 12) % 12;
}

/**
 * MIDI number → octave number in scientific pitch notation.
 * @param {number} midi
 */
export function octaveOf(midi) {
  return Math.floor(Math.round(midi) / 12) - 1;
}

/**
 * MIDI number → note name with octave. Spelling is generic (flats by default);
 * use spellAbove() when you need a musically correct spelling inside a chord.
 * @param {number} midi
 * @param {{ flats?: boolean }} [opts]
 */
export function midiToName(midi, { flats = true } = {}) {
  const names = flats ? FLAT_NAMES : SHARP_NAMES;
  return `${names[pitchClassOf(midi)]}${octaveOf(midi)}`;
}

/**
 * Equal-tempered frequency of a (possibly fractional) MIDI number.
 * @param {number} midi
 * @param {number} [a4=440] frequency of A4 in Hz
 */
export function midiToFreq(midi, a4 = 440) {
  return a4 * Math.pow(2, (midi - 69) / 12);
}

/**
 * Frequency → fractional MIDI number (69.0 = exactly A4; 69.5 = a quarter-tone sharp).
 * @param {number} freq
 * @param {number} [a4=440]
 */
export function freqToMidi(freq, a4 = 440) {
  return 69 + 12 * Math.log2(freq / a4);
}

/**
 * Size of the interval from f1 up to f2, in cents (100 cents = 1 ET semitone).
 * Positive when f2 is higher.
 * @param {number} f1
 * @param {number} f2
 */
export function centsBetween(f1, f2) {
  return 1200 * Math.log2(f2 / f1);
}

/**
 * Spell the note that lies `semitones` above `rootName`, using the letter name
 * that is `letterSteps` letters higher. That's how chord tones get the right
 * spelling: in a D major triad the third is F# (two letters up from D), not Gb.
 *
 *   spellAbove('D3', 4, 2)  → 'F#3'
 *   spellAbove('Bb2', 7, 4) → 'F3'
 *
 * @param {string} rootName  e.g. "Bb2"
 * @param {number} semitones size of the interval
 * @param {number} letterSteps how many letter names up (third = 2, fifth = 4, seventh = 6, octave = 7)
 */
export function spellAbove(rootName, semitones, letterSteps) {
  const { letter, octave } = parseNoteParts(rootName);
  const targetMidi = parseNote(rootName) + semitones;
  const index = LETTERS.indexOf(letter) + letterSteps;
  const newLetter = LETTERS[index % 7];
  const newOctave = octave + Math.floor(index / 7);
  const naturalMidi = (newOctave + 1) * 12 + LETTER_PC[newLetter];
  const accidental = ACCIDENTAL_TEXT[String(targetMidi - naturalMidi)];
  if (accidental === undefined) {
    // More than a double sharp/flat away: fall back to the generic spelling.
    return midiToName(targetMidi);
  }
  return `${newLetter}${accidental}${newOctave}`;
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

/**
 * Letter steps used to spell each chromatic degree above a major-key tonic:
 * the scale degrees, plus ♭2, ♭3, ♯4, ♭6 and ♭7 for the notes in between.
 */
const DEGREE_STEPS = [0, 1, 1, 2, 2, 3, 3, 4, 5, 5, 6, 6];

/**
 * Spell the note `semitones` above (or below, if negative) a tonic, as it
 * would be written in that major key. Chromatic notes get the usual
 * ♭2 ♭3 ♯4 ♭6 ♭7 spellings.
 *   spellInKey('Bb2', 4)   → 'D3'
 *   spellInKey('D3', -1)   → 'C#3'
 *   spellInKey('Bb2', 10)  → 'Ab3'
 * @param {string} tonic e.g. "Bb2"
 * @param {number} semitones
 */
export function spellInKey(tonic, semitones) {
  const octaves = Math.floor(semitones / 12);
  const within = semitones - octaves * 12;
  return shiftOctave(spellAbove(tonic, within, DEGREE_STEPS[within]), octaves);
}

/**
 * Attach the right octave number to a pitch-class name so it sounds at `midi`.
 * Handles the B/C boundary: nameAtMidi('Cb', 59) → 'Cb4' (= B3).
 * @param {string} pcName e.g. "Bb", "F#", "Cb"
 * @param {number} midi
 */
export function nameAtMidi(pcName, midi) {
  const base = octaveOf(midi);
  for (const oct of [base, base + 1, base - 1]) {
    if (parseNote(`${pcName}${oct}`) === midi) return `${pcName}${oct}`;
  }
  throw new Error(`${pcName} is not the pitch class of MIDI ${midi}`);
}

/**
 * Pretty form for display: "Bb2" → "B♭2", "F#3" → "F♯3".
 * @param {string} name
 */
export function prettyNote(name) {
  return name.replace(/bb(?=-?\d|$)/, '𝄫').replace(/##/, '𝄪').replace(/(?<=[A-G])b/, '♭').replace(/#/, '♯');
}
