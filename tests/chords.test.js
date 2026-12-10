import { describe, it, expect } from 'vitest';
import { buildChord, VOICINGS } from '../src/theory/chords.js';

const names = (chord) => chord.map((t) => t.name);

describe('buildChord', () => {
  it('builds every voicing on Bb2', () => {
    expect(names(buildChord({ root: 'Bb2', voicing: 'root' }))).toEqual(['Bb2']);
    expect(names(buildChord({ root: 'Bb2', voicing: 'fifth' }))).toEqual(['Bb2', 'F3']);
    expect(names(buildChord({ root: 'Bb2', voicing: 'major' }))).toEqual(['Bb2', 'D3', 'F3']);
    expect(names(buildChord({ root: 'Bb2', voicing: 'minor' }))).toEqual(['Bb2', 'Db3', 'F3']);
    expect(names(buildChord({ root: 'Bb2', voicing: 'dom7' }))).toEqual(['Bb2', 'D3', 'F3', 'Ab3']);
  });

  it('adds the octave doubling', () => {
    const chord = buildChord({ root: 'Bb2', voicing: 'fifth', octaveDouble: true });
    expect(names(chord)).toEqual(['Bb2', 'F3', 'Bb3']);
    expect(chord.map((t) => t.id)).toEqual(['R', 'P5', 'R8']);
  });

  it('applies the register shift', () => {
    const chord = buildChord({ root: 'Bb2', voicing: 'major', register: -1 });
    expect(names(chord)).toEqual(['Bb1', 'D2', 'F2']);
    expect(chord[0].midi).toBe(34);
  });

  it('computes equal-tempered frequencies from A4', () => {
    const [root] = buildChord({ root: 'A2', voicing: 'root', a4: 442 });
    expect(root.freq).toBeCloseTo(110.5, 10);
  });

  it('spells sharp-key chords with sharps', () => {
    expect(names(buildChord({ root: 'E2', voicing: 'dom7' }))).toEqual(['E2', 'G#2', 'B2', 'D3']);
  });

  it('rejects unknown voicings', () => {
    expect(() => buildChord({ root: 'Bb2', voicing: 'sus4' })).toThrow();
    expect(Object.keys(VOICINGS)).toHaveLength(5);
  });
});
