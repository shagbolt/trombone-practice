import { describe, it, expect } from 'vitest';
import { ratioToCents, justRatio, justDeviationCents, formatCents } from '../src/theory/tuning.js';
import { buildChord } from '../src/theory/chords.js';
import { centsBetween } from '../src/theory/notes.js';

describe('just ratios', () => {
  it('converts ratios to cents', () => {
    expect(ratioToCents(2)).toBeCloseTo(1200, 10);
    expect(ratioToCents(3 / 2)).toBeCloseTo(701.955, 3);
  });

  it('knows the classic deviations from ET', () => {
    expect(justDeviationCents('P5', 7)).toBeCloseTo(1.955, 3);
    expect(justDeviationCents('M3', 4)).toBeCloseTo(-13.686, 3);
    expect(justDeviationCents('m3', 3)).toBeCloseTo(15.641, 3);
    expect(justDeviationCents('m7', 10)).toBeCloseTo(-31.174, 3);
    expect(justDeviationCents('m7', 10, '9/5')).toBeCloseTo(17.596, 3);
    expect(justDeviationCents('R8', 12)).toBeCloseTo(0, 10);
  });

  it('switches the seventh ratio', () => {
    expect(justRatio('m7')).toBe(7 / 4);
    expect(justRatio('m7', '9/5')).toBe(9 / 5);
  });
});

describe('formatCents', () => {
  it('uses a true minus sign and an explicit plus', () => {
    expect(formatCents(-13.686)).toBe('−13.7¢');
    expect(formatCents(1.955)).toBe('+2.0¢');
    expect(formatCents(-0.02)).toBe('0.0¢');
    expect(formatCents(4.4, 0)).toBe('+4¢');
  });
});

describe('buildChord tuning', () => {
  it('leaves ET chords at 0 cents', () => {
    const chord = buildChord({ root: 'Bb2', voicing: 'dom7' });
    expect(chord.every((t) => t.cents === 0 && t.freq === t.etFreq)).toBe(true);
  });

  it('tunes just chords as pure ratios from an ET root', () => {
    const [r, m3, p5, m7] = buildChord({ root: 'Bb2', voicing: 'dom7', tuning: 'just' });
    expect(r.freq).toBeCloseTo(116.541, 3); // root unchanged
    expect(m3.freq / r.freq).toBeCloseTo(5 / 4, 12);
    expect(p5.freq / r.freq).toBeCloseTo(3 / 2, 12);
    expect(m7.freq / r.freq).toBeCloseTo(7 / 4, 12);
    expect(centsBetween(m3.etFreq, m3.freq)).toBeCloseTo(m3.cents, 10);
    expect(m3.cents).toBeCloseTo(-13.686, 3);
  });

  it('tunes minor thirds and the 9/5 seventh', () => {
    const minor = buildChord({ root: 'C3', voicing: 'minor', tuning: 'just' });
    expect(minor[1].freq / minor[0].freq).toBeCloseTo(6 / 5, 12);
    const dom = buildChord({ root: 'C3', voicing: 'dom7', tuning: 'just', seventh: '9/5' });
    expect(dom[3].freq / dom[0].freq).toBeCloseTo(9 / 5, 12);
  });

  it('respects A4 and register in just mode', () => {
    const [r, , p5] = buildChord({ root: 'A2', voicing: 'major', tuning: 'just', register: -1, a4: 442 });
    expect(r.freq).toBeCloseTo(55.25, 10);
    expect(p5.freq).toBeCloseTo(82.875, 10);
  });
});
