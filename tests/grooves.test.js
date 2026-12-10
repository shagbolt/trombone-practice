import { describe, it, expect } from 'vitest';
import { grooveBeat, bassTones, pianoVoicing, approachNote, intoOctave, GROOVES, PART_GROUP } from '../src/routine/grooves.js';
import { buildChord } from '../src/theory/chords.js';

const freqs = (o) => buildChord({ a4: 440, tuning: 'just', ...o }).map((t) => t.freq);
const bbMajor = freqs({ root: 'Bb1', voicing: 'major' });
const ctx = (o = {}) => ({ beatInBar: 0, beatsPerBar: 4, beatIndex: 0, chord: bbMajor, nextRoot: null, ...o });
const bar = (style, n = 4, chord = bbMajor, nextRoot = null) =>
  Array.from({ length: n }, (_, b) => grooveBeat(style, ctx({ beatInBar: b, beatsPerBar: n, beatIndex: b, chord, nextRoot })));
const ratio = (a, b) => Math.log2(a / b) * 12; // semitones

describe('voicings', () => {
  it('puts the bass root between E1 and E2, keeping just ratios', () => {
    const { root, fifth, others } = bassTones(bbMajor);
    expect(root).toBeGreaterThanOrEqual(41.2);
    expect(root).toBeLessThan(82.4);
    expect(fifth / root).toBeCloseTo(1.5, 6); // a pure 3/2
    expect(others.map((f) => Math.round(ratio(f, root)))).toEqual([4, 7]);
    expect(others[0] / root).toBeCloseTo(5 / 4, 6); // just major third
  });

  it('voices the piano between G3 and G4, adding the octave to thin chords', () => {
    const p = pianoVoicing(bbMajor);
    expect(p).toHaveLength(3);
    for (const f of p) expect(f >= 196 && f < 392).toBe(true);
    expect(pianoVoicing(freqs({ root: 'Bb1', voicing: 'root' }))).toHaveLength(2);
    expect(pianoVoicing(freqs({ root: 'Bb1', voicing: 'dom7', seventh: '7/4' }))).toHaveLength(4);
  });

  it('approaches from a half step below, or above at the bottom of the range', () => {
    expect(ratio(approachNote(55), 55)).toBeCloseTo(-1, 6); // A1 ← G#1
    const low = approachNote(41.2); // E1 can't go lower
    expect(ratio(low, 41.2)).toBeCloseTo(1, 6);
    expect(intoOctave(440, 41.2)).toBeCloseTo(55, 6);
  });
});

describe('grooveBeat', () => {
  it('plays nothing for the drone', () => {
    expect(grooveBeat('drone', ctx())).toEqual([]);
  });

  it('every style covers every part group and keeps offsets inside the beat', () => {
    for (const { value } of GROOVES.filter((g) => g.value !== 'drone')) {
      for (const n of [2, 3, 4, 5, 6]) {
        const hits = bar(value, n).flat();
        const groups = new Set(hits.map((x) => PART_GROUP[x.part]));
        expect([...groups].sort(), `${value} ${n}/4`).toEqual(['bass', 'drums', 'piano']);
        for (const x of hits) {
          expect(x.at).toBeGreaterThanOrEqual(0);
          expect(x.at).toBeLessThan(1);
          expect(x.vel).toBeGreaterThan(0);
          expect(x.vel).toBeLessThanOrEqual(1);
          if (PART_GROUP[x.part] !== 'drums') expect(x.freqs.every((f) => f > 30 && f < 1000)).toBe(true);
        }
      }
    }
  });

  it('starts every bar with the root in the bass', () => {
    const { root } = bassTones(bbMajor);
    for (const style of ['rock', 'swing', 'bossa', 'ballad']) {
      const first = grooveBeat(style, ctx()).find((x) => x.part === 'bass' && x.at === 0);
      expect(first.freqs[0], style).toBeCloseTo(root, 6);
    }
  });

  it('rock: kick on 1 and 3, snare on 2 and 4, hi-hat eighths', () => {
    const b = bar('rock');
    const on = (part) => b.map((hits) => hits.some((x) => x.part === part && x.at === 0));
    expect(on('kick')).toEqual([true, false, true, false]);
    expect(on('snare')).toEqual([false, true, false, true]);
    expect(b.every((hits) => hits.filter((x) => x.part === 'hat').length === 2)).toBe(true);
  });

  it('swing: walking bass leads into the next chord by a half step, offbeats swung', () => {
    const eb = freqs({ root: 'Eb2', voicing: 'major' })[0];
    const walk = bar('swing', 4, bbMajor, eb).map((hits) => hits.find((x) => x.part === 'bass').freqs[0]);
    const { root } = bassTones(bbMajor);
    expect(walk[0]).toBeCloseTo(root, 6);
    expect(Math.round(ratio(walk[1], root))).toBe(4); // the 3rd
    expect(Math.round(ratio(walk[2], root))).toBe(7); // the 5th
    expect(ratio(intoOctave(eb, 41.2), walk[3])).toBeCloseTo(1, 6); // a half step under Eb
    const rideOffbeats = bar('swing').flat().filter((x) => x.part === 'ride' && x.at > 0);
    expect(rideOffbeats.every((x) => Math.abs(x.at - 2 / 3) < 1e-9)).toBe(true);
  });

  it('bossa: the cross-stick pattern spans two bars of 4/4', () => {
    const rims = Array.from({ length: 8 }, (_, i) =>
      grooveBeat('bossa', ctx({ beatInBar: i % 4, beatIndex: i }))
        .filter((x) => x.part === 'rim')
        .map((x) => i + x.at),
    ).flat();
    expect(rims).toEqual([0, 1.5, 3, 5, 6.5]);
  });

  it('ballad: two arpeggio eighths per beat', () => {
    const piano = bar('ballad').flat().filter((x) => x.part === 'piano');
    expect(piano).toHaveLength(8);
    expect(piano.every((x) => x.freqs.length === 1)).toBe(true);
  });
});

describe('band levels', async () => {
  // band.js imports Tone, which needs no AudioContext just to load.
  const { levelToDb } = await import('../src/audio/band.js');
  it('uses an audio taper with 0.6 as the built-in balance', () => {
    expect(levelToDb(0.6)).toBeCloseTo(0, 6);
    expect(levelToDb(1)).toBeCloseTo(8.87, 1);
    expect(levelToDb(0.3)).toBeCloseTo(-12.04, 1);
    expect(levelToDb(0)).toBe(-80);
  });
});
