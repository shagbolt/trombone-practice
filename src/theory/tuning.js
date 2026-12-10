// @ts-check
/**
 * Equal temperament vs. just intonation.
 *
 * In just mode, the chord root stays at its equal-tempered pitch (relative to
 * your A4), and every other chord tone is a pure whole-number ratio above it:
 *
 *   P5 = 3/2  (+2.0¢ vs ET)     M3 = 5/4 (−13.7¢)     m3 = 6/5 (+15.6¢)
 *   m7 = 7/4  (−31.2¢, the "harmonic seventh", what a dominant chord locks into)
 *      or 9/5 (+17.6¢, a pure minor third above the fifth: brighter, closer to ET)
 *
 * Pure functions only; tested in tests/tuning.test.js.
 */

/** Frequency ratios above the root, as [numerator, denominator]. */
/** @type {Record<string, [number, number]>} */
export const JUST_RATIOS = {
  R: [1, 1],
  m3: [6, 5],
  M3: [5, 4],
  P5: [3, 2],
  m7: [7, 4], // replaced by SEVENTH_OPTIONS when the 9/5 option is chosen
  R8: [2, 1],
};

/** Choices for the just minor seventh. */
export const SEVENTH_OPTIONS = {
  '7/4': { label: '7/4 (harmonic)', ratio: /** @type {[number, number]} */ ([7, 4]) },
  '9/5': { label: '9/5 (bright)', ratio: /** @type {[number, number]} */ ([9, 5]) },
};

export const TUNINGS = {
  equal: { label: 'Equal temperament' },
  just: { label: 'Just intonation' },
};

/**
 * Size of an interval in cents from its ratio. ratioToCents(3/2) ≈ 701.955
 * @param {number} ratio
 */
export function ratioToCents(ratio) {
  return 1200 * Math.log2(ratio);
}

/**
 * The just ratio for one chord interval id.
 * @param {string} intervalId e.g. "M3"
 * @param {keyof typeof SEVENTH_OPTIONS} [seventh='7/4']
 * @returns {number}
 */
export function justRatio(intervalId, seventh = '7/4') {
  const [n, d] = intervalId === 'm7' ? SEVENTH_OPTIONS[seventh].ratio : JUST_RATIOS[intervalId];
  if (!n) throw new Error(`No just ratio for interval "${intervalId}"`);
  return n / d;
}

/**
 * How far the just version of an interval is from its equal-tempered version.
 * Negative = the just note is lower (flatter) than ET.
 *   justDeviationCents('M3', 4) → −13.686…
 * @param {string} intervalId
 * @param {number} semitones ET size of the same interval
 * @param {keyof typeof SEVENTH_OPTIONS} [seventh]
 */
export function justDeviationCents(intervalId, semitones, seventh = '7/4') {
  return ratioToCents(justRatio(intervalId, seventh)) - semitones * 100;
}

/**
 * Format a cents value for display: "−13.7¢", "+2.0¢", "0.0¢".
 * Uses a true minus sign so the numbers line up in tabular figures.
 * @param {number} cents
 * @param {number} [digits=1]
 */
export function formatCents(cents, digits = 1) {
  const rounded = Number(cents.toFixed(digits));
  if (rounded === 0) return `${(0).toFixed(digits)}¢`;
  return `${rounded > 0 ? '+' : '−'}${Math.abs(rounded).toFixed(digits)}¢`;
}
