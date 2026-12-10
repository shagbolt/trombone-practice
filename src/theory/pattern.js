// @ts-check
/**
 * The exercise pattern format: semitone numbers relative to the starting pitch.
 *
 *   "0 2 4 5 | 7 5 4 2 | 0:4"
 *
 *  - Each token is a note: a whole number of semitones above (or, negative,
 *    below) the exercise's starting pitch. 0 is the starting pitch, 12 is an
 *    octave up, -5 is a fourth down.
 *  - `r` is a rest.
 *  - `:n` after a token sets its length in beats: `0:4` (four beats), `r:2`,
 *    `7:1/2` or `7:0.5` (half a beat), `4:1.5` (dotted). Without it, a token
 *    uses the exercise's default note length (`beat`, usually 1).
 *  - `|` is optional and only for your eyes: bar lines in the notation are
 *    drawn from the meter, so a typo in your bars can't break anything.
 *
 * Pure functions only; tested in tests/pattern.test.js.
 */

/**
 * @typedef {Object} PatternEvent
 * @property {number | null} semitones  null for a rest
 * @property {number} beats             length in beats
 */

/**
 * @typedef {Object} PatternError
 * @property {number} index    which token (1-based, as you'd count them)
 * @property {string} token
 * @property {string} message
 */

const TOKEN_RE = /^(r|[+-]?\d+)(?::(.+))?$/i;
const MAX_BEATS = 32;

/**
 * Parse a pattern string. Never throws: problems are returned in `errors`
 * so an editor can show all of them at once.
 * @param {string} text
 * @param {number} [defaultBeats=1]
 * @returns {{ events: PatternEvent[], errors: PatternError[] }}
 */
export function parsePattern(text, defaultBeats = 1) {
  /** @type {PatternEvent[]} */
  const events = [];
  /** @type {PatternError[]} */
  const errors = [];
  const tokens = String(text ?? '')
    .replace(/\|/g, ' ')
    .split(/[\s,]+/)
    .filter(Boolean);

  tokens.forEach((token, i) => {
    const fail = (message) => errors.push({ index: i + 1, token, message });
    const m = TOKEN_RE.exec(token);
    if (!m) return fail(`"${token}" isn't a note number or r (rest)`);

    let beats = defaultBeats;
    if (m[2] !== undefined) {
      beats = parseBeats(m[2]);
      if (!(beats > 0)) return fail(`"${m[2]}" isn't a length in beats (try 2, 1/2 or 1.5)`);
      if (beats > MAX_BEATS) return fail(`${beats} beats is longer than ${MAX_BEATS}`);
    }
    const semitones = m[1].toLowerCase() === 'r' ? null : Number(m[1]);
    if (semitones !== null && Math.abs(semitones) > 48) return fail(`${semitones} is more than four octaves away`);
    events.push({ semitones, beats });
  });

  if (!tokens.length) errors.push({ index: 0, token: '', message: 'The pattern is empty' });
  else if (!errors.length && events.every((e) => e.semitones === null)) {
    errors.push({ index: 0, token: '', message: 'The pattern has only rests' });
  }
  return { events, errors };
}

/**
 * "2" → 2, "1/2" → 0.5, "1.5" → 1.5; anything else → NaN.
 * @param {string} text
 */
export function parseBeats(text) {
  const frac = /^(\d+)\/(\d+)$/.exec(text);
  if (frac) return Number(frac[1]) / Number(frac[2]);
  return /^\d+(\.\d+)?$/.test(text) ? Number(text) : NaN;
}

/**
 * Lowest and highest note of a pattern, in semitones from the start.
 * @param {PatternEvent[]} events
 * @returns {{ low: number, high: number } | null} null if there are no notes
 */
export function patternSpan(events) {
  const notes = events.filter((e) => e.semitones !== null).map((e) => /** @type {number} */ (e.semitones));
  return notes.length ? { low: Math.min(...notes), high: Math.max(...notes) } : null;
}

/** Total length in beats. @param {PatternEvent[]} events */
export function patternBeats(events) {
  return events.reduce((sum, e) => sum + e.beats, 0);
}

/**
 * Parse a meter like "4/4" or "3/4". Only quarter-note beats are supported.
 * @param {string} meter
 * @returns {{ beats: number, unit: number } | null}
 */
export function parseMeter(meter) {
  const m = /^(\d+)\/4$/.exec(String(meter).trim());
  const beats = m ? Number(m[1]) : 0;
  return beats >= 1 && beats <= 12 ? { beats, unit: 4 } : null;
}
