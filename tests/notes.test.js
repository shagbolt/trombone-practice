import { describe, it, expect } from 'vitest';
import {
  parseNote,
  parsePitchClass,
  midiToName,
  midiToFreq,
  freqToMidi,
  centsBetween,
  spellAbove,
  prettyNote,
  octaveOf,
  spellInKey,
  nameAtMidi,
  shiftOctave,
} from '../src/theory/notes.js';

describe('parseNote', () => {
  it('handles the reference points', () => {
    expect(parseNote('A4')).toBe(69);
    expect(parseNote('C4')).toBe(60);
    expect(parseNote('Bb2')).toBe(46);
    expect(parseNote('Bb0')).toBe(22);
    expect(parseNote('F4')).toBe(65);
  });

  it('accepts sharps, flats, doubles, unicode and lowercase', () => {
    expect(parseNote('F#3')).toBe(54);
    expect(parseNote('Gb3')).toBe(54);
    expect(parseNote('B♭2')).toBe(46);
    expect(parseNote('bb2')).toBe(46);
    expect(parseNote('Ebb3')).toBe(parseNote('D3'));
    expect(parseNote('Fx3')).toBe(parseNote('G3'));
  });

  it('keeps written octave across the B/C boundary', () => {
    expect(parseNote('Cb4')).toBe(parseNote('B3'));
    expect(parseNote('B#3')).toBe(parseNote('C4'));
  });

  it('rejects garbage', () => {
    expect(() => parseNote('H2')).toThrow();
    expect(() => parseNote('Bb')).toThrow();
  });
});

describe('pitch classes and names', () => {
  it('parses pitch class names', () => {
    expect(parsePitchClass('Bb')).toBe(10);
    expect(parsePitchClass('C#')).toBe(1);
  });

  it('names MIDI numbers with flats or sharps', () => {
    expect(midiToName(46)).toBe('Bb2');
    expect(midiToName(54, { flats: false })).toBe('F#3');
    expect(midiToName(22)).toBe('Bb0');
    expect(octaveOf(59)).toBe(3);
  });

  it('pretty-prints accidentals', () => {
    expect(prettyNote('Bb2')).toBe('B♭2');
    expect(prettyNote('F#3')).toBe('F♯3');
    expect(prettyNote('B2')).toBe('B2');
  });
});

describe('frequency math', () => {
  it('converts MIDI to Hz', () => {
    expect(midiToFreq(69)).toBeCloseTo(440, 10);
    expect(midiToFreq(57)).toBeCloseTo(220, 10);
    expect(midiToFreq(46)).toBeCloseTo(116.541, 3); // Bb2
    expect(midiToFreq(22)).toBeCloseTo(29.135, 3); // Bb0, the bass trombone pedal
  });

  it('honours the A4 reference', () => {
    expect(midiToFreq(69, 442)).toBeCloseTo(442, 10);
    expect(midiToFreq(57, 442)).toBeCloseTo(221, 10);
  });

  it('round-trips through freqToMidi', () => {
    for (const m of [22, 46, 58.5, 69, 77]) {
      expect(freqToMidi(midiToFreq(m, 441), 441)).toBeCloseTo(m, 10);
    }
  });

  it('measures cents', () => {
    expect(centsBetween(440, 880)).toBeCloseTo(1200, 10);
    expect(centsBetween(440, midiToFreq(70))).toBeCloseTo(100, 10);
    expect(centsBetween(100, 125)).toBeCloseTo(386.31, 2); // pure major third
  });
});

describe('spellAbove', () => {
  it('spells chord tones by letter distance', () => {
    expect(spellAbove('D3', 4, 2)).toBe('F#3');
    expect(spellAbove('Bb2', 4, 2)).toBe('D3');
    expect(spellAbove('Bb2', 7, 4)).toBe('F3');
    expect(spellAbove('Bb2', 10, 6)).toBe('Ab3');
    expect(spellAbove('E2', 4, 2)).toBe('G#2');
    expect(spellAbove('Gb2', 3, 2)).toBe('Bbb2');
  });

  it('crosses octave boundaries correctly', () => {
    expect(spellAbove('A2', 4, 2)).toBe('C#3');
    expect(spellAbove('Bb2', 12, 7)).toBe('Bb3');
    expect(spellAbove('Cb3', 4, 2)).toBe('Eb3');
  });
});

describe('spellInKey', () => {
  it('spells scale and chromatic degrees', () => {
    expect(spellInKey('Bb2', 0)).toBe('Bb2');
    expect(spellInKey('Bb2', 4)).toBe('D3');
    expect(spellInKey('Bb2', 10)).toBe('Ab3');
    expect(spellInKey('Bb2', 6)).toBe('E3'); // #4
    expect(spellInKey('D3', 11)).toBe('C#4');
    expect(spellInKey('D3', 1)).toBe('Eb3'); // b2
  });

  it('handles negative and multi-octave offsets', () => {
    expect(spellInKey('D3', -1)).toBe('C#3');
    expect(spellInKey('Bb2', -12)).toBe('Bb1');
    expect(spellInKey('Bb1', 16)).toBe('D3');
    expect(spellInKey('Gb2', 11)).toBe('F3');
  });
});

describe('nameAtMidi / shiftOctave', () => {
  it('finds the right octave number', () => {
    expect(nameAtMidi('Bb', 46)).toBe('Bb2');
    expect(nameAtMidi('Cb', 59)).toBe('Cb4');
    expect(nameAtMidi('B#', 60)).toBe('B#3');
    expect(() => nameAtMidi('C', 61)).toThrow();
  });

  it('shifts octaves', () => {
    expect(shiftOctave('F#3', -2)).toBe('F#1');
  });
});
