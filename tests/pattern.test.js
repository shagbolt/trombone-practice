import { describe, it, expect } from 'vitest';
import { parsePattern, parseBeats, patternSpan, patternBeats, parseMeter } from '../src/theory/pattern.js';

describe('parsePattern', () => {
  it('parses notes, rests, lengths and ignores bar lines', () => {
    const { events, errors } = parsePattern('0 2 4 | 5:2 r:1/2 -5:1.5 +12');
    expect(errors).toEqual([]);
    expect(events).toEqual([
      { semitones: 0, beats: 1 },
      { semitones: 2, beats: 1 },
      { semitones: 4, beats: 1 },
      { semitones: 5, beats: 2 },
      { semitones: null, beats: 0.5 },
      { semitones: -5, beats: 1.5 },
      { semitones: 12, beats: 1 },
    ]);
  });

  it('uses the default note length', () => {
    const { events } = parsePattern('0 7 R', 0.5);
    expect(events.map((e) => e.beats)).toEqual([0.5, 0.5, 0.5]);
    expect(events[2].semitones).toBeNull();
  });

  it('accepts commas and newlines as separators', () => {
    expect(parsePattern('0,2,\n4').events).toHaveLength(3);
  });

  it('reports every bad token with its position', () => {
    const { errors } = parsePattern('0 x 4:0 7:abc 99');
    expect(errors.map((e) => e.index)).toEqual([2, 3, 4, 5]);
    expect(errors[0].message).toMatch(/isn't a note number/);
  });

  it('rejects empty and rest-only patterns', () => {
    expect(parsePattern('  | ').errors[0].message).toMatch(/empty/);
    expect(parsePattern('r r:2').errors[0].message).toMatch(/only rests/);
  });
});

describe('pattern helpers', () => {
  it('parses beat lengths', () => {
    expect(parseBeats('3')).toBe(3);
    expect(parseBeats('1/2')).toBe(0.5);
    expect(parseBeats('1.5')).toBe(1.5);
    expect(parseBeats('-1')).toBeNaN();
  });

  it('measures span and length', () => {
    const { events } = parsePattern('0 7 r:2 -3 12:2');
    expect(patternSpan(events)).toEqual({ low: -3, high: 12 });
    expect(patternBeats(events)).toBe(7);
    expect(patternSpan([{ semitones: null, beats: 1 }])).toBeNull();
  });

  it('parses quarter-note meters only', () => {
    expect(parseMeter('4/4')).toEqual({ beats: 4, unit: 4 });
    expect(parseMeter('3/4').beats).toBe(3);
    expect(parseMeter('6/8')).toBeNull();
    expect(parseMeter('0/4')).toBeNull();
  });
});
