import { describe, it, expect, vi } from 'vitest';
import { createStore, mergeDefaults, DEFAULT_SETTINGS, STORAGE_KEY } from '../src/store/store.js';

function memoryStorage(initial = {}) {
  const data = { ...initial };
  return {
    getItem: (k) => (k in data ? data[k] : null),
    setItem: (k, v) => {
      data[k] = v;
    },
    data,
  };
}

describe('mergeDefaults', () => {
  it('fills in missing keys and ignores wrong types', () => {
    const merged = mergeDefaults(DEFAULT_SETTINGS, {
      a4: 442,
      theme: 7,
      drone: { root: 'C3', extra: true },
    });
    expect(merged.a4).toBe(442);
    expect(merged.theme).toBe('dark');
    expect(merged.drone.root).toBe('C3');
    expect(merged.drone.voicing).toBe('major');
    expect(merged.drone).not.toHaveProperty('extra');
  });
});

describe('createStore', () => {
  it('starts from defaults with empty storage', () => {
    const store = createStore(memoryStorage());
    expect(store.get()).toEqual(DEFAULT_SETTINGS);
  });

  it('survives a corrupt save', () => {
    const store = createStore(memoryStorage({ [STORAGE_KEY]: '{not json' }));
    expect(store.get().drone.root).toBe('Bb2');
  });

  it('updates immutably, notifies and saves', () => {
    vi.useFakeTimers();
    const storage = memoryStorage();
    const store = createStore(storage);
    const before = store.get();
    const seen = [];
    store.subscribe((s) => seen.push(s.a4));

    store.update((s) => {
      s.a4 = 441;
    });

    expect(before.a4).toBe(440);
    expect(store.get().a4).toBe(441);
    expect(seen).toEqual([441]);
    vi.runAllTimers();
    expect(JSON.parse(storage.data[STORAGE_KEY]).a4).toBe(441);

    // And a new store reads it back.
    expect(createStore(storage).get().a4).toBe(441);
    vi.useRealTimers();
  });
});
