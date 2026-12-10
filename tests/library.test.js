import { describe, it, expect } from 'vitest';
import {
  blankExercise,
  uniqueId,
  copyName,
  createRoutine,
  duplicateRoutine,
  moveItem,
  withUniqueIds,
  restoreStarters,
} from '../src/routine/library.js';
import { STARTER_ROUTINES } from '../src/routine/starterRoutines.js';
import { normalizeExercise, validateExercise } from '../src/routine/exercise.js';

const sample = () => [
  { id: 'a', name: 'Alpha', exercises: [{ pattern: '0' }] },
  { id: 'b', name: 'Beta', exercises: [] },
];

describe('ids and names', () => {
  it('makes ids from names and avoids clashes', () => {
    expect(uniqueId('My Scales!', [])).toBe('my-scales');
    expect(uniqueId('My Scales', ['my-scales', 'my-scales-2'])).toBe('my-scales-3');
    expect(uniqueId('!!!', [])).toBe('routine');
  });

  it('numbers copies', () => {
    expect(copyName('Scales', ['Scales'])).toBe('Scales (copy)');
    expect(copyName('Scales', ['Scales (copy)'])).toBe('Scales (copy 2)');
    expect(copyName('Scales (copy)', ['Scales (copy)'])).toBe('Scales (copy 2)');
  });
});

describe('routine operations', () => {
  it('creates a playable blank routine', () => {
    const { routines, id } = createRoutine(sample(), 'Alpha');
    expect(id).toBe('alpha');
    const created = routines.at(-1);
    expect(created.exercises).toHaveLength(1);
    expect(validateExercise(normalizeExercise(created.exercises[0]))).toEqual([]);
    expect(blankExercise(3).name).toBe('Exercise 3');
  });

  it('duplicates deeply, right after the original', () => {
    const before = sample();
    const { routines, id } = duplicateRoutine(before, 'a');
    expect(routines.map((r) => r.name)).toEqual(['Alpha', 'Alpha (copy)', 'Beta']);
    expect(id).toBe('alpha-copy');
    routines[1].exercises[0].pattern = '7';
    expect(before[0].exercises[0].pattern).toBe('0'); // original untouched
  });

  it('moves items without mutating', () => {
    const items = [1, 2, 3];
    expect(moveItem(items, 0, 1)).toEqual([2, 1, 3]);
    expect(moveItem(items, 2, -2)).toEqual([3, 1, 2]);
    expect(moveItem(items, 0, -1)).toBe(items);
    expect(items).toEqual([1, 2, 3]);
  });

  it('renames clashing ids on import', () => {
    const out = withUniqueIds([{ id: 'a', name: 'A' }, { id: '', name: 'New One' }, { id: 'c', name: 'C' }], sample());
    expect(out.map((r) => r.id)).toEqual(['a-2', 'new-one', 'c']);
  });

  it('restores only missing starter routines', () => {
    const kept = [structuredClone(STARTER_ROUTINES[0])];
    kept[0].name = 'My edited long tones';
    const { routines, added } = restoreStarters(kept);
    expect(added).toBe(STARTER_ROUTINES.length - 1);
    expect(routines[0].name).toBe('My edited long tones');
    expect(restoreStarters(routines).added).toBe(0);
  });
});
