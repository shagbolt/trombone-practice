import { describe, it, expect } from 'vitest';
import { STARTER_ROUTINES } from '../src/routine/starterRoutines.js';
import { normalizeExercise, validateExercise } from '../src/routine/exercise.js';
import { buildSteps } from '../src/routine/sequence.js';
import { midiToName } from '../src/theory/notes.js';

describe('starter routines', () => {
  const all = STARTER_ROUTINES.flatMap((r) => r.exercises.map((e) => [`${r.name} / ${e.name}`, normalizeExercise(e)]));

  it.each(all)('%s is valid', (_, ex) => {
    expect(validateExercise(ex)).toEqual([]);
    expect(buildSteps(ex).steps.length).toBeGreaterThan(0);
  });

  it('long tones reach the Bb0 floor', () => {
    const steps = buildSteps(all[1][1]).steps;
    expect(midiToName(steps.at(-1).startMidi)).toBe('Bb0');
  });

  it('lip slurs cover seven positions', () => {
    const steps = buildSteps(all[2][1]).steps;
    expect(steps.map((s) => midiToName(s.startMidi))).toEqual(['Bb1', 'A1', 'Ab1', 'G1', 'Gb1', 'F1', 'E1']);
  });

  it('scales visit all twelve keys within range', () => {
    const { steps, stoppedEarly } = buildSteps(all[4][1]);
    expect(stoppedEarly).toBe(false);
    expect(new Set(steps.map((s) => s.keyName)).size).toBe(12);
  });
});
