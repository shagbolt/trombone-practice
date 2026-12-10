// @ts-check
/**
 * MusicXML → one routine exercise.
 *
 * Write the warmup in your notation app (Finale, Sibelius, MuseScore,
 * Dorico …), export it as MusicXML, and import it in Settings. This file
 * turns the score into the app's own pattern format:
 *
 *   - the key signature's tonic, in the octave nearest the first note, becomes
 *     the exercise's start note, so a pickup on the 5th is written -5 and the
 *     player names the keys the way you think of them (no key signature: the
 *     first note is the start note),
 *   - every note becomes semitones from it, with its length in beats,
 *   - the time signature becomes the meter, and the tempo marking the tempo,
 *   - title → exercise and routine name.
 *
 * Transposition, range and backing chord aren't in a score; they get the
 * usual defaults and you set them in the editor afterwards.
 *
 * What's read: the first part that has notes, staff 1, the first voice.
 * Chords keep their first written note; grace and cue notes are skipped; tied
 * notes are joined; a pickup bar becomes the exercise's pickup setting. Repeats aren't expanded. Everything skipped is reported as a
 * warning so nothing disappears silently.
 *
 * Needs a DOMParser (every browser has one; the tests use happy-dom).
 */
import { parseNote } from '../theory/notes.js';

/**
 * @typedef {Object} ScoreImport
 * @property {string} title           routine/exercise name
 * @property {string} partName
 * @property {Record<string, any>} exercise   in the routine format (see exercise.js)
 * @property {string[]} warnings
 */

/** Children of `el` with a given tag name (MusicXML has no namespaces). */
const kids = (el, name) => [...el.children].filter((c) => c.nodeName === name);
const kid = (el, name) => kids(el, name)[0] ?? null;
const textOf = (el, name) => kid(el, name)?.textContent?.trim() ?? '';

/** MusicXML <alter> → accidental text used in note names. */
const ALTER_TEXT = { '-2': 'bb', '-1': 'b', '0': '', '1': '#', '2': '##' };
/** Metronome beat units → length in quarter notes. */
const BEAT_UNIT = { whole: 4, half: 2, quarter: 1, eighth: 0.5, '16th': 0.25 };
/** Key-signature tonics indexed by fifths + 7 (−7 … +7). */
const MAJOR_TONICS = ['Cb', 'Gb', 'Db', 'Ab', 'Eb', 'Bb', 'F', 'C', 'G', 'D', 'A', 'E', 'B', 'F#', 'C#'];
const MINOR_TONICS = ['Ab', 'Eb', 'Bb', 'F', 'C', 'G', 'D', 'A', 'E', 'B', 'F#', 'C#', 'G#', 'D#', 'A#'];

/**
 * @param {string} xmlText contents of a .musicxml / .xml file
 * @param {{ fileName?: string }} [opts]
 * @returns {ScoreImport}
 */
export function scoreToExercise(xmlText, { fileName = '' } = {}) {
  const doc = new DOMParser().parseFromString(xmlText, 'application/xml');
  const root = doc.documentElement;
  if (!root || doc.getElementsByTagName('parsererror').length) {
    throw new Error('That file isn’t readable MusicXML (the XML is damaged).');
  }
  if (root.nodeName === 'score-timewise') {
    throw new Error('This is “timewise” MusicXML, which is rare. Export it again as standard (partwise) MusicXML.');
  }
  if (root.nodeName !== 'score-partwise') throw new Error('That file isn’t a MusicXML score.');

  /** @type {Set<string>} */
  const warnings = new Set();

  // ── Title and part ─────────────────────────────────────────
  const work = kid(root, 'work');
  const title =
    (work && textOf(work, 'work-title')) ||
    textOf(root, 'movement-title') ||
    fileName.replace(/\.(musicxml|xml|mxl)$/i, '') ||
    'Imported exercise';

  const partNames = new Map();
  const partList = kid(root, 'part-list');
  for (const sp of partList ? kids(partList, 'score-part') : []) {
    partNames.set(sp.getAttribute('id'), textOf(sp, 'part-name'));
  }
  const parts = kids(root, 'part');
  const hasPitch = (p) => [...p.getElementsByTagName('pitch')].length > 0;
  const part = parts.find(hasPitch);
  if (!part) throw new Error('No notes found in this score.');
  const partName = partNames.get(part.getAttribute('id')) || 'Part 1';
  if (parts.length > 1) warnings.add(`The score has ${parts.length} parts; imported “${partName}” only.`);

  // ── Walk the measures ──────────────────────────────────────
  let divisions = 1;
  /** @type {{ beats: number, beatType: number } | null} */
  let time = null;
  /** @type {number | null} */
  let tempo = null;
  /** @type {string | null} */
  let voice = null;
  /** @type {{ fifths: number, minor: boolean } | null} */
  let key = null;
  /** @type {{ midi: number | null, name: string | null, beats: number, tieStart: boolean, tieStop: boolean }[]} */
  const events = [];
  let firstMeasureBeats = 0;
  let pickupMarked = false;

  const readTempo = (el) => {
    if (tempo != null) return;
    for (const sound of el.getElementsByTagName('sound')) {
      const t = Number(sound.getAttribute('tempo'));
      if (t > 0) {
        tempo = t; // <sound tempo> is always in quarter notes per minute
        return;
      }
    }
    for (const met of el.getElementsByTagName('metronome')) {
      const perMinute = Number(textOf(met, 'per-minute'));
      const unit = BEAT_UNIT[textOf(met, 'beat-unit')] ?? 1;
      const dotted = kids(met, 'beat-unit-dot').length ? 1.5 : 1;
      if (perMinute > 0) {
        tempo = perMinute * unit * dotted;
        return;
      }
    }
  };

  const measures = kids(part, 'measure');
  measures.forEach((measure, mi) => {
    if (mi === 0) pickupMarked = measure.getAttribute('implicit') === 'yes';
    for (const el of measure.children) {
      switch (el.nodeName) {
        case 'attributes': {
          const d = Number(textOf(el, 'divisions'));
          if (d > 0) divisions = d;
          const k = kid(el, 'key');
          if (k && !key && kids(k, 'fifths').length) {
            const fifths = Number(textOf(k, 'fifths'));
            if (Number.isInteger(fifths) && Math.abs(fifths) <= 7) key = { fifths, minor: textOf(k, 'mode') === 'minor' };
          }
          const t = kid(el, 'time');
          if (t) {
            const next = { beats: Number(textOf(t, 'beats')), beatType: Number(textOf(t, 'beat-type')) };
            if (!time) time = next;
            else if (next.beats !== time.beats || next.beatType !== time.beatType) {
              warnings.add('The time signature changes; the first one is used for the whole exercise.');
            }
          }
          if (kids(el, 'staves').length && Number(textOf(el, 'staves')) > 1) {
            warnings.add('Only the first staff was imported.');
          }
          break;
        }
        case 'direction':
        case 'sound':
          readTempo(el);
          break;
        case 'barline':
          if (el.getElementsByTagName('repeat').length) warnings.add('Repeat signs were ignored: each bar is played once.');
          break;
        case 'note': {
          if (kid(el, 'grace')) {
            warnings.add('Grace notes were skipped.');
            break;
          }
          if (kid(el, 'cue')) break;
          if ((textOf(el, 'staff') || '1') !== '1') break;
          const v = textOf(el, 'voice') || '1';
          if (voice === null) voice = v;
          if (v !== voice) {
            warnings.add('Only the first voice was imported.');
            break;
          }
          if (kid(el, 'chord')) {
            warnings.add('Chords were reduced to their first written note.');
            break;
          }
          const beats = Number(textOf(el, 'duration')) / divisions;
          if (!(beats > 0)) break;
          if (mi === 0) firstMeasureBeats += beats;

          const ties = kids(el, 'tie').map((t) => t.getAttribute('type'));
          const pitch = kid(el, 'pitch');
          let name = null;
          let midi = null;
          if (pitch) {
            const alter = String(Math.round(Number(textOf(pitch, 'alter') || 0)));
            name = `${textOf(pitch, 'step')}${ALTER_TEXT[alter] ?? ''}${textOf(pitch, 'octave')}`;
            midi = parseNote(name);
            if (textOf(pitch, 'alter').includes('.')) warnings.add('Microtonal accidentals were rounded to the nearest semitone.');
          }
          events.push({ midi, name, beats, tieStart: ties.includes('start'), tieStop: ties.includes('stop') });
          break;
        }
        default:
          break;
      }
    }
  });

  // ── Time signature → meter in quarter notes ────────────────
  if (!time) {
    time = { beats: 4, beatType: 4 };
    warnings.add('No time signature found; used 4/4.');
  }
  const barBeats = (time.beats * 4) / time.beatType;
  if (!Number.isInteger(barBeats) || barBeats < 1 || barBeats > 12) {
    throw new Error(
      `The time signature ${time.beats}/${time.beatType} isn’t supported: a bar must be a whole number of quarter notes (e.g. 2/4, 3/4, 4/4, 6/8, 2/2).`,
    );
  }
  const meter = `${barBeats}/4`;
  if (time.beatType !== 4) {
    warnings.add(`${time.beats}/${time.beatType} was imported as ${meter}: same bar length, but the metronome clicks quarter notes.`);
  }

  // ── Join tied notes ────────────────────────────────────────
  /** @type {typeof events} */
  const joined = [];
  for (const e of events) {
    const prev = joined[joined.length - 1];
    if (prev && prev.tieStart && e.tieStop && prev.midi === e.midi && e.midi !== null) {
      prev.beats += e.beats;
      prev.tieStart = e.tieStart;
    } else {
      joined.push({ ...e });
    }
  }

  // ── Pickup bar ─────────────────────────────────────────────
  // Notation apps mark a pickup with implicit="yes"; a short first bar
  // followed by more bars is treated as one too. A short single bar isn't.
  const short = barBeats - firstMeasureBeats > 1e-6 && firstMeasureBeats > 0;
  const pickup = short && (pickupMarked || measures.length > 1) ? firstMeasureBeats : 0;
  // Rests at the start of the pickup bar just shorten the pickup.
  let pickupLeft = pickup;
  while (pickupLeft > 1e-6 && joined.length && joined[0].midi === null && joined[0].beats <= pickupLeft + 1e-6) {
    pickupLeft -= /** @type {{ beats: number }} */ (joined.shift()).beats;
  }

  // Trailing rests add nothing (the player pads to the bar anyway).
  while (joined.length && joined[joined.length - 1].midi === null) joined.pop();

  const first = joined.find((e) => e.midi !== null);
  if (!first) throw new Error('No notes found in this score.');

  // ── Start note: the key's tonic nearest the first note ─────
  let startName = /** @type {string} */ (first.name);
  let startMidi = /** @type {number} */ (first.midi);
  if (key) {
    const tonic = (key.minor ? MINOR_TONICS : MAJOR_TONICS)[key.fifths + 7];
    // Candidates a tritone either side; ties go down.
    let best = null;
    for (let oct = 0; oct <= 8; oct++) {
      const midi = parseNote(`${tonic}${oct}`);
      const d = Math.abs(midi - startMidi);
      if (best === null || d < best.d) best = { d, midi, name: `${tonic}${oct}` };
    }
    if (best) {
      startName = best.name;
      startMidi = best.midi;
    }
  }

  // ── Build the pattern text ─────────────────────────────────
  const beat = mostCommonLength(joined);
  const tokens = [];
  let pos = pickupLeft > 1e-6 ? barBeats - pickupLeft : 0; // beats into the bar
  let started = false;
  for (const e of joined) {
    if (started && Math.abs(pos / barBeats - Math.round(pos / barBeats)) < 1e-6) tokens.push('|');
    started = true;
    const base = e.midi === null ? 'r' : String(e.midi - startMidi);
    tokens.push(Math.abs(e.beats - beat) < 1e-6 ? base : `${base}:${formatBeats(e.beats)}`);
    pos += e.beats;
  }

  /** @type {Record<string, any>} */
  const exercise = {
    name: title,
    start: startName,
    pattern: tokens.join(' '),
    beat,
    meter,
    tempo: Math.round(Math.min(300, Math.max(20, tempo ?? 72))),
  };
  if (pickupLeft > 1e-6) exercise.pickup = pickupLeft;
  if (key?.minor) {
    // The app's key signatures are major only: write the accidentals on the
    // notes instead, and back the minor tonic with a minor chord.
    exercise.keySignature = false;
    exercise.backing = { voicing: 'minor' };
    warnings.add(`Minor key: the backing chord is ${startName.replace(/\d+$/, '')} minor, and accidentals are written on the notes (no key signature).`);
  }
  return { title, partName, exercise, warnings: [...warnings] };
}

/**
 * A length in beats as pattern text: 2 → "2", 1.5 → "1.5", ⅓ → "1/3".
 * @param {number} beats
 */
export function formatBeats(beats) {
  if (Math.abs(beats * 4 - Math.round(beats * 4)) < 1e-6) return String(Math.round(beats * 4) / 4);
  for (const d of [3, 6, 12, 24, 5, 7, 8, 16, 32, 48]) {
    const n = Math.round(beats * d);
    if (Math.abs(n / d - beats) < 1e-6) return `${n}/${d}`;
  }
  return String(Number(beats.toFixed(4)));
}

/** Default lengths the editor offers. */
const DEFAULT_LENGTHS = [0.25, 0.5, 1, 2];

/**
 * The editor-friendly note length used most often, so most tokens need no ":n".
 * @param {{ beats: number }[]} events
 */
function mostCommonLength(events) {
  const counts = new Map();
  for (const e of events) {
    const key = Math.round(e.beats * 1e6) / 1e6;
    if (DEFAULT_LENGTHS.includes(key)) counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  let best = 1;
  let bestCount = 0;
  for (const [len, count] of counts) {
    if (count > bestCount || (count === bestCount && len === 1)) {
      best = len;
      bestCount = count;
    }
  }
  return best;
}
