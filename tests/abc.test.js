import { describe, it, expect } from 'vitest';
import { patternToAbc, abcLength, keyAccidentals, keySignatureFor } from '../src/notation/abc.js';
import { parsePattern } from '../src/theory/pattern.js';
import { parseNote } from '../src/theory/notes.js';

const render = (pattern, start, keyName, opts = {}) =>
  patternToAbc({ events: parsePattern(pattern, opts.beat ?? 1).events, startMidi: parseNote(start), keyName, ...opts });
const body = (r) => r.abc.split('\n').filter((l) => !/^([A-Z]:|%%)/.test(l)).join('\n').trim();

describe('ABC helpers', () => {
  it('formats lengths for L:1/4', () => {
    expect(abcLength(1)).toBe('');
    expect(abcLength(4)).toBe('4');
    expect(abcLength(0.5)).toBe('/2');
    expect(abcLength(1.5)).toBe('3/2');
    expect(abcLength(0.25)).toBe('/4');
    expect(abcLength(1 / 3)).toBe('/3');
  });

  it('knows key signatures', () => {
    expect(keyAccidentals('Bb')).toMatchObject({ B: -1, E: -1, A: 0, F: 0 });
    expect(keyAccidentals('D')).toMatchObject({ F: 1, C: 1, G: 0 });
    expect(keySignatureFor('A#')).toBe('Bb');
    expect(keySignatureFor('F#')).toBe('F#');
  });
});

describe('patternToAbc', () => {
  it('writes a Bb major scale in bass clef with the key signature', () => {
    const r = render('0 2 4 5 7 9 11 12', 'Bb2', 'Bb');
    expect(r.abc).toContain('K:Bb clef=bass');
    expect(body(r)).toBe('B,, C, D, E, | F, G, A, B, |]');
    expect(r.eventForNote).toEqual([0, 1, 2, 3, 4, 5, 6, 7]);
  });

  it('writes octave marks for the low register', () => {
    expect(body(render('0:4', 'Bb0', 'Bb'))).toBe('B,,,,4 |]');
    expect(body(render('0:4', 'C5', 'C'))).toBe("c4 |]");
  });

  it('adds accidentals only when needed and resets them each bar', () => {
    // In Bb: E natural needs "=", then is remembered within the bar.
    expect(body(render('6 6 5 6 | 6', 'Bb2', 'Bb'))).toBe('=E, E, _E, =E, | =E, z3 |]');
  });

  it('spells chromatic notes as b2 b3 #4 b6 b7', () => {
    expect(body(render('1 3 6 8', 'C3', 'C'))).toBe('_D, _E, ^F, _A, |]');
  });

  it('writes explicit accidentals with the key signature off', () => {
    const r = render('0:4', 'Eb3', 'Eb', { keySignature: false });
    expect(r.abc).toContain('K:C clef=bass');
    expect(body(r)).toBe('_E,4 |]');
  });

  it('splits and ties notes across bar lines, and pads the last bar', () => {
    const r = render('0:3 2:2', 'C3', 'C');
    expect(body(r)).toBe('C,3 D,- | D, z3 |]');
    expect(r.eventForNote).toEqual([0, 1, 1, -1]);
  });

  it('beams short notes within a beat', () => {
    expect(body(render('0 2 4 5 7:2', 'C3', 'C', { beat: 0.5 }))).toBe('C,/2D,/2 E,/2F,/2 G,2 |]');
  });

  it('breaks lines every few bars', () => {
    const r = render('0:4 0:4 0:4 0:4 0:4', 'C3', 'C', { barsPerLine: 2 });
    expect(body(r)).toBe('C,4 | C,4 |\n C,4 | C,4 |\n C,4 |]');
  });

  it('uses 3/4', () => {
    const r = render('0 2 4 5', 'C3', 'C', { meter: '3/4' });
    expect(r.abc).toContain('M:3/4');
    expect(body(r)).toBe('C, D, E, | F, z2 |]');
  });
});
