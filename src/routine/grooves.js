// @ts-check
/**
 * Rhythm-section backings: what the bass, piano and drums play on each beat.
 * Pure functions, no audio; tested in tests/grooves.test.js. The sounds are
 * in audio/band.js.
 *
 * The routine player asks for one beat at a time, just before it sounds, so a
 * change of style, octave or chord takes effect on the next beat. Pitches
 * come from the backing chord's own frequencies (moved by whole octaves into
 * each instrument's range), so a just-tuned chord stays just in the bass and
 * piano too. The only notes outside the chord are the walking bass's
 * half-step approach notes.
 *
 * Every pattern works in any meter from 1/4 to 12/4: they're built from
 * two-beat cells, with beat 1 of the bar always getting the root.
 */

/** @typedef {'drone' | 'rock' | 'swing' | 'bossa' | 'ballad'} GrooveStyle */
/** @typedef {'bass' | 'piano' | 'kick' | 'snare' | 'hat' | 'ride' | 'rim'} Part */

/**
 * @typedef {Object} Hit
 * @property {Part} part
 * @property {number} at      offset from the beat, in beats (0 … <1)
 * @property {number} dur     length in beats (pitched parts)
 * @property {number} vel     0 … 1
 * @property {number[]} [freqs] pitched parts only
 */

/**
 * @typedef {Object} BeatContext
 * @property {number} beatInBar   0-based
 * @property {number} beatsPerBar
 * @property {number} beatIndex   beats since the groove started (for 2-bar patterns)
 * @property {number[]} chord     backing chord frequencies, root first
 * @property {number | null} nextRoot  root of the chord on the next beat, if it changes
 */

export const GROOVES = /** @type {const} */ ([
  { value: 'drone', label: 'Drone' },
  { value: 'rock', label: 'Rock' },
  { value: 'swing', label: 'Swing' },
  { value: 'bossa', label: 'Bossa nova' },
  { value: 'ballad', label: 'Ballad' },
]);

/** Which instrument each part belongs to (for the Bass / Piano / Drums switches). */
export const PART_GROUP = /** @type {const} */ ({
  bass: 'bass',
  piano: 'piano',
  kick: 'drums',
  snare: 'drums',
  hat: 'drums',
  ride: 'drums',
  rim: 'drums',
});

const BASS_LOW = 41.2; // E1, a bass guitar's open low string
const PIANO_LOW = 196; // G3: piano voicings sit between G3 and G4
const SWING = 2 / 3; // the swung offbeat, two-thirds through the beat
const SEMITONE = 2 ** (1 / 12);

/**
 * Move a frequency by octaves into [low, 2·low).
 * @param {number} freq
 * @param {number} low
 */
export function intoOctave(freq, low) {
  let f = freq;
  while (f < low) f *= 2;
  while (f >= low * 2) f /= 2;
  return f;
}

/**
 * The chord's distinct tones in one octave from `low`, lowest first.
 * @param {number[]} chord
 * @param {number} low
 */
function tonesFrom(chord, low) {
  const out = [];
  for (const f of chord.map((x) => intoOctave(x, low))) {
    if (!out.some((g) => Math.abs(Math.log2(g / f)) < 0.01)) out.push(f);
  }
  return out.sort((a, b) => a - b);
}

/**
 * Bass notes: the root in the lowest octave, then the other chord tones above it.
 * @param {number[]} chord
 */
export function bassTones(chord) {
  const root = intoOctave(chord[0], BASS_LOW);
  const others = tonesFrom(chord.slice(1), root).filter((f) => Math.abs(Math.log2(f / root)) > 0.01);
  return { root, fifth: others.find((f) => Math.abs(Math.log2(f / root) - 7 / 12) < 0.05) ?? root * 2, others };
}

/**
 * A piano voicing between G3 and G4. A bare root or root + 5th gets the
 * octave added so it still sounds like a chord.
 * @param {number[]} chord
 */
export function pianoVoicing(chord) {
  const tones = tonesFrom(chord, PIANO_LOW);
  if (tones.length < 3) tones.push(tones[0] * 2);
  return tones;
}

/**
 * The note a walking bass plays on the last beat before `target`: a half
 * step below, or above if below would leave the bass's range.
 * @param {number} target
 */
export function approachNote(target) {
  const t = intoOctave(target, BASS_LOW);
  return t / SEMITONE >= BASS_LOW ? t / SEMITONE : t * SEMITONE;
}

/**
 * Everything the rhythm section plays on one beat.
 * @param {GrooveStyle} style
 * @param {BeatContext} ctx
 * @returns {Hit[]}
 */
export function grooveBeat(style, ctx) {
  const { beatInBar: b, beatsPerBar: n, beatIndex, chord, nextRoot } = ctx;
  if (style === 'drone' || !chord.length) return [];
  const bass = bassTones(chord);
  const piano = pianoVoicing(chord);
  const last = b === n - 1;
  const odd = b % 2 === 1;
  /** @type {Hit[]} */
  const hits = [];
  const note = (part, at, dur, vel, freqs) => hits.push({ part, at, dur, vel, freqs });
  const drum = (part, at, vel) => hits.push({ part, at, dur: 0, vel });

  switch (style) {
    case 'rock': {
      // Straight eighths: kick on the odd beats, snare on the even ones.
      drum('hat', 0, 0.55);
      drum('hat', 0.5, 0.35);
      if (odd) drum('snare', 0, 0.8);
      else drum('kick', 0, b === 0 ? 1 : 0.85);
      if (last && n >= 4) drum('kick', 0.5, 0.6);
      note('bass', 0, 0.45, b === 0 ? 0.9 : 0.75, [bass.root]);
      note('bass', 0.5, 0.45, 0.65, [last && n > 1 ? bass.fifth : bass.root]);
      note('piano', 0, 0.45, odd ? 0.6 : 0.5, piano);
      break;
    }
    case 'swing': {
      // Ride "ding, ding-a-ding", hi-hat on 2 and 4, a feathered kick, walking bass.
      drum('ride', 0, odd ? 0.55 : 0.45);
      if (odd) drum('ride', SWING, 0.35);
      if (odd) drum('hat', 0, 0.5);
      drum('kick', 0, 0.2);
      let walk;
      if (b === 0 || n === 1) walk = bass.root;
      else if (last) walk = approachNote(nextRoot ?? bass.root);
      else {
        const line = [...bass.others, bass.root * 2];
        walk = line[(b - 1) % line.length];
      }
      note('bass', 0, 0.9, b === 0 ? 0.85 : 0.7, [walk]);
      // Charleston-style comping: on the beat, then the swung "and" of the next.
      if (odd) note('piano', SWING, 0.3, 0.5, piano);
      else note('piano', 0, 0.5, 0.45, piano);
      break;
    }
    case 'bossa': {
      // Bass: root (dotted quarter), 5th on the "and" of 2. Cross-stick clave over two bars.
      if (odd) note('bass', 0.5, 0.45, 0.65, [bass.fifth]);
      else note('bass', 0, last ? 0.9 : 1.4, b === 0 ? 0.85 : 0.75, [bass.root]);
      drum('hat', 0, 0.3);
      drum('hat', 0.5, 0.2);
      if (odd) drum('kick', 0.5, 0.45);
      else drum('kick', 0, 0.6);
      const clave = { 0: [0], 1: [0.5], 3: [0], 5: [0], 6: [0.5] }[beatIndex % 8] ?? [];
      for (const at of clave) drum('rim', at, 0.6);
      if (odd) note('piano', 0.5, 0.9, 0.45, piano);
      else note('piano', 0, 0.4, 0.4, piano);
      break;
    }
    case 'ballad': {
      // Half-note bass, rolling piano eighths, brushes.
      if (!odd) note('bass', 0, last ? 0.95 : 1.9, b === 0 ? 0.8 : 0.65, [b === 0 ? bass.root : bass.fifth]);
      const arp = [...piano, piano[0] * 2];
      for (const k of [0, 1]) note('piano', k * 0.5, 0.9, k ? 0.3 : 0.38, [arp[(b * 2 + k) % arp.length]]);
      drum('hat', 0, 0.2);
      if (odd) drum('rim', 0, 0.35);
      if (b === 0) drum('kick', 0, 0.4);
      break;
    }
    default:
      break;
  }
  return hits;
}
