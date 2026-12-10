import { describe, it, expect } from 'vitest';
import { buildSteps, buildTimeline } from '../src/routine/sequence.js';
import { normalizeExercise, validateExercise } from '../src/routine/exercise.js';
import { midiToName } from '../src/theory/notes.js';

const ex = (o) => normalizeExercise(o);
const names = (steps) => steps.map((s) => midiToName(s.startMidi));

describe('buildSteps: half-step rules', () => {
  it('goes down by half steps (the default)', () => {
    const { steps, stoppedEarly } = buildSteps(ex({ start: 'F3', reps: 4 }));
    expect(names(steps)).toEqual(['F3', 'E3', 'Eb3', 'D3']);
    expect(steps.map((s) => s.keyName)).toEqual(['F', 'E', 'Eb', 'D']);
    expect(stoppedEarly).toBe(false);
  });

  it('goes up by half steps', () => {
    const { steps } = buildSteps(ex({ start: 'Bb2', reps: 3, transpose: { rule: 'up' } }));
    expect(names(steps)).toEqual(['Bb2', 'B2', 'C3']);
  });

  it('stops at the floor, counting the lowest note of the pattern', () => {
    // Pattern reaches 5 semitones below the start, floor Bb0 (MIDI 22).
    const e = ex({ start: 'F1', pattern: '0 -5', reps: 12, range: { floor: 'Bb0', ceiling: 'F4' } });
    const { steps, stoppedEarly } = buildSteps(e);
    expect(names(steps)).toEqual(['F1', 'E1', 'Eb1']); // Eb1 - 5 = Bb0, D1 - 5 would be A0
    expect(stoppedEarly).toBe(true);
  });

  it('stops at the ceiling, counting the highest note', () => {
    const e = ex({ start: 'C4', pattern: '0 4', reps: 5, transpose: { rule: 'up' } });
    expect(names(buildSteps(e).steps)).toEqual(['C4', 'Db4']); // D4 + 4 = F#4, above the F4 ceiling
  });

  it('turns around at the floor when asked', () => {
    const e = ex({
      start: 'D1',
      pattern: '0',
      reps: 6,
      range: { floor: 'Bb0', ceiling: 'F4', onLimit: 'reverse' },
    });
    expect(names(buildSteps(e).steps)).toEqual(['D1', 'Db1', 'C1', 'B0', 'Bb0', 'B0']);
  });

  it('bounces between both limits', () => {
    const e = ex({
      start: 'C3',
      pattern: '0',
      reps: 7,
      transpose: { rule: 'up' },
      range: { floor: 'B2', ceiling: 'D3', onLimit: 'reverse' },
    });
    expect(names(buildSteps(e).steps)).toEqual(['C3', 'Db3', 'D3', 'Db3', 'C3', 'B2', 'C3']);
  });

  it('gives up if the range is too narrow to turn around', () => {
    const e = ex({ start: 'C3', pattern: '0 12', reps: 5, range: { floor: 'C3', ceiling: 'C4', onLimit: 'reverse' } });
    const { steps, stoppedEarly } = buildSteps(e);
    expect(names(steps)).toEqual(['C3']);
    expect(stoppedEarly).toBe(true);
  });
});

describe('buildSteps: key list', () => {
  it('places pitch-class keys in the nearest octave', () => {
    const e = ex({ start: 'Bb2', reps: 6, transpose: { rule: 'list', keys: ['Bb', 'Eb', 'Ab', 'Db', 'Gb', 'E'] } });
    const { steps } = buildSteps(e);
    expect(names(steps)).toEqual(['Bb2', 'Eb3', 'Ab2', 'Db3', 'Gb2', 'E2']); // E: tie goes down
    expect(steps.map((s) => s.keyName)).toEqual(['Bb', 'Eb', 'Ab', 'Db', 'Gb', 'E']);
  });

  it('keeps the spelling you typed, and honours explicit octaves', () => {
    const e = ex({ start: 'Bb2', reps: 2, transpose: { rule: 'list', keys: ['F#', 'C4'] } });
    const { steps } = buildSteps(e);
    expect(steps.map((s) => s.keyName)).toEqual(['F#', 'C']);
    expect(names(steps)).toEqual(['Gb2', 'C4']);
  });

  it('cycles the list when reps is larger', () => {
    const e = ex({ start: 'C3', reps: 5, transpose: { rule: 'list', keys: ['C', 'F'] } });
    expect(buildSteps(e).steps.map((s) => s.keyName)).toEqual(['C', 'F', 'C', 'F', 'C']);
  });

  it('moves a key an octave to fit the range', () => {
    // A one-octave scale on B would reach B4 > F4, so B goes down to B1/B2.
    const e = ex({ start: 'Bb2', pattern: '0 12', reps: 1, transpose: { rule: 'list', keys: ['B3'] } });
    expect(names(buildSteps(e).steps)).toEqual(['B2']);
  });

  it('stops or skips keys that cannot fit', () => {
    const base = { start: 'C3', pattern: '0 24', reps: 3, transpose: { rule: 'list', keys: ['C', 'G', 'D'] } };
    const range = { floor: 'C3', ceiling: 'C5' };
    expect(buildSteps(ex({ ...base, range: { ...range, onLimit: 'stop' } })).steps).toHaveLength(1);
    expect(buildSteps(ex({ ...base, range: { ...range, onLimit: 'reverse' } })).steps.map((s) => s.keyName)).toEqual([
      'C',
      'C',
      'C',
    ]);
  });
});

describe('buildTimeline', () => {
  const e = ex({
    start: 'Bb2',
    pattern: '0 2 4:3', // 5 beats → padded to 2 bars of 4/4
    reps: 3,
    countInBars: 1,
    restBars: 1,
  });
  const t = buildTimeline(e);

  it('pads patterns to whole bars and spaces the keys', () => {
    expect(t.patternBars).toBe(2);
    expect(t.countInBeats).toBe(4);
    expect(t.stepStarts).toEqual([4, 16, 28]); // 4 + (8 + 4) * i
    expect(t.totalBeats).toBe(36);
  });

  it('changes chord at the start of the rest before each key', () => {
    expect(t.chordChanges).toEqual([
      { beat: 0, stepIndex: 0 },
      { beat: 12, stepIndex: 1 },
      { beat: 24, stepIndex: 2 },
    ]);
  });

  it('places every note', () => {
    expect(t.notes.slice(0, 4)).toEqual([
      { beat: 4, stepIndex: 0, eventIndex: 0 },
      { beat: 5, stepIndex: 0, eventIndex: 1 },
      { beat: 6, stepIndex: 0, eventIndex: 2 },
      { beat: 16, stepIndex: 1, eventIndex: 0 },
    ]);
  });

  it('clicks every beat with accents on downbeats', () => {
    expect(t.clicks).toHaveLength(36);
    expect(t.clicks.filter((c) => c.countIn)).toHaveLength(4);
    expect(t.clicks.filter((c) => c.accent).map((c) => c.beat)).toEqual([0, 4, 8, 12, 16, 20, 24, 28, 32]);
  });

  it('handles no count-in, no rests and 3/4', () => {
    const t2 = buildTimeline(ex({ pattern: '0 2 4', meter: '3/4', reps: 2, countInBars: 0, restBars: 0 }));
    expect(t2.stepStarts).toEqual([0, 3]);
    expect(t2.chordChanges.map((c) => c.beat)).toEqual([0, 3]);
    expect(t2.totalBeats).toBe(6);
  });
});

describe('validateExercise', () => {
  it('accepts the defaults', () => {
    expect(validateExercise(ex({}))).toEqual([]);
  });

  it('explains problems in plain words', () => {
    const errors = validateExercise(
      ex({ start: 'H2', pattern: '0 x', meter: '6/8', tempo: 5, transpose: { rule: 'list', keys: [] } }),
    );
    expect(errors.join('\n')).toMatch(/Start "H2"/);
    expect(errors.join('\n')).toMatch(/Pattern, item 2/);
    expect(errors.join('\n')).toMatch(/Meter/);
    expect(errors.join('\n')).toMatch(/Tempo/);
    expect(errors.join('\n')).toMatch(/key list is empty/);
  });

  it('flags a first key that is already out of range', () => {
    expect(validateExercise(ex({ start: 'F4', pattern: '0 4' }))[0]).toMatch(/outside the range/);
  });
});

describe('pickup', () => {
  // Bb arpeggio with an F pickup: 1 beat before the downbeat, then 4 + 4 beats.
  const e = ex({ start: 'Bb2', pattern: '-5 | 0 4 7 12 | 0:4', pickup: 1, reps: 3, countInBars: 1, restBars: 1 });
  const t = buildTimeline(e);

  it('plays the pickup in the last beat of the count-in and rest bars', () => {
    expect(validateExercise(e)).toEqual([]);
    expect(t.countInBeats).toBe(4);
    expect(t.patternBars).toBe(2);
    expect(t.downbeats).toEqual([4, 16, 28]); // same as with no pickup
    expect(t.stepStarts).toEqual([3, 15, 27]); // one beat earlier
    expect(t.notes.filter((n) => n.stepIndex === 0).map((n) => n.beat)).toEqual([3, 4, 5, 6, 7, 8]);
  });

  it('changes the chord at the start of the rest bar, before the pickup', () => {
    expect(t.chordChanges.map((c) => c.beat)).toEqual([0, 12, 24]);
    expect(t.totalBeats).toBe(28 + 8);
  });

  it('keeps metronome accents on the downbeat', () => {
    const accents = t.clicks.filter((c) => c.accent).map((c) => c.beat);
    expect(accents).toEqual(expect.arrayContaining([4, 8, 12, 16]));
    expect(accents).not.toContain(3);
  });

  it('with no rest bars, leaves room in the last bar for the next pickup', () => {
    // 1 + 4 beats: the downbeat bar is full, so the next pickup needs an extra bar.
    const full = buildTimeline(ex({ pattern: '-5 | 0 4 7 12', pickup: 1, reps: 2, restBars: 0 }));
    expect(full.patternBars).toBe(2);
    expect(full.stepStarts).toEqual([3, 11]);
    expect(full.chordChanges.map((c) => c.beat)).toEqual([0, 11]); // as the pickup starts
    // 1 + 3 beats: the last beat of the bar is free, so no extra bar.
    const room = buildTimeline(ex({ pattern: '-5 | 0 4 7', pickup: 1, reps: 2, restBars: 0 }));
    expect(room.patternBars).toBe(1);
    expect(room.stepStarts).toEqual([3, 7]);
    const lastOfFirst = room.notes.filter((n) => n.stepIndex === 0).at(-1);
    expect(lastOfFirst.beat + 1).toBeLessThanOrEqual(room.stepStarts[1]);
  });

  it('always gets at least one bar of count-in', () => {
    const t0 = buildTimeline(ex({ pattern: '-5:0.5 0:4', pickup: 0.5, countInBars: 0, meter: '3/4' }));
    expect(t0.countInBeats).toBe(3);
    expect(t0.stepStarts[0]).toBe(2.5);
  });

  it('validates the pickup length', () => {
    expect(validateExercise(ex({ pattern: '0 0 0 0 0', pickup: 4 }))).toEqual([expect.stringMatching(/shorter than a bar/)]);
    expect(validateExercise(ex({ pattern: '0', pickup: 1 }))).toEqual([expect.stringMatching(/nothing left/)]);
    expect(validateExercise(ex({ pattern: '0 0', pickup: -1 }))).toEqual([expect.stringMatching(/negative/)]);
  });
});

describe('backing style', () => {
  it('defaults to the player’s choice and checks the name', () => {
    expect(ex({}).backing.style).toBe('any');
    expect(validateExercise(ex({ backing: { style: 'swing' } }))).toEqual([]);
    expect(validateExercise(ex({ backing: { style: 'polka' } }))).toEqual([expect.stringMatching(/Unknown backing style "polka"/)]);
  });
});
