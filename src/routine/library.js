// @ts-check
/**
 * Operations on the list of routines: create, duplicate, reorder, restore.
 * Pure functions: they return new arrays/objects and never modify their
 * inputs, so the editor can apply them inside store.update(). Tested in
 * tests/library.test.js.
 */
import { EXERCISE_DEFAULTS } from './exercise.js';
import { STARTER_ROUTINES } from './starterRoutines.js';

/**
 * @typedef {{ id: string, name: string, exercises: Record<string, any>[] }} Routine
 */

/**
 * A new exercise with every field written out, so the editor shows them all.
 * @param {number} [n=1] used in the default name
 */
export function blankExercise(n = 1) {
  return { ...structuredClone(EXERCISE_DEFAULTS), name: `Exercise ${n}` };
}

/**
 * An id not already used: "my-routine", "my-routine-2", …
 * @param {string} name
 * @param {Iterable<string>} taken
 */
export function uniqueId(name, taken) {
  const used = new Set(taken);
  const base =
    String(name)
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '')
      .slice(0, 40) || 'routine';
  if (!used.has(base)) return base;
  for (let i = 2; ; i++) if (!used.has(`${base}-${i}`)) return `${base}-${i}`;
}

/**
 * "Scales" → "Scales (copy)", then "Scales (copy 2)" …
 * @param {string} name
 * @param {Iterable<string>} names existing names
 */
export function copyName(name, names) {
  const used = new Set(names);
  const base = String(name).replace(/ \(copy(?: \d+)?\)$/, '');
  if (!used.has(`${base} (copy)`)) return `${base} (copy)`;
  for (let i = 2; ; i++) if (!used.has(`${base} (copy ${i})`)) return `${base} (copy ${i})`;
}

/**
 * Append a new routine with one blank exercise.
 * @param {Routine[]} routines
 * @param {string} [name]
 * @returns {{ routines: Routine[], id: string }}
 */
export function createRoutine(routines, name = 'New routine') {
  const id = uniqueId(name, routines.map((r) => r.id));
  return { routines: [...routines, { id, name, exercises: [blankExercise(1)] }], id };
}

/**
 * Copy a routine and insert the copy right after it.
 * @param {Routine[]} routines
 * @param {string} id
 * @returns {{ routines: Routine[], id: string }}
 */
export function duplicateRoutine(routines, id) {
  const i = routines.findIndex((r) => r.id === id);
  if (i < 0) return { routines, id };
  const name = copyName(routines[i].name, routines.map((r) => r.name));
  const copy = { ...structuredClone(routines[i]), id: uniqueId(name, routines.map((r) => r.id)), name };
  return { routines: [...routines.slice(0, i + 1), copy, ...routines.slice(i + 1)], id: copy.id };
}

/**
 * Move one item up (−1) or down (+1). Out-of-range moves change nothing.
 * @template T
 * @param {T[]} items
 * @param {number} index
 * @param {number} delta
 * @returns {T[]}
 */
export function moveItem(items, index, delta) {
  const to = index + delta;
  if (index < 0 || index >= items.length || to < 0 || to >= items.length) return items;
  const out = [...items];
  const [item] = out.splice(index, 1);
  out.splice(to, 0, item);
  return out;
}

/**
 * Give incoming routines ids that don't clash with existing ones.
 * @param {Routine[]} incoming
 * @param {Routine[]} existing
 * @returns {Routine[]}
 */
export function withUniqueIds(incoming, existing) {
  const taken = new Set(existing.map((r) => r.id));
  return incoming.map((r) => {
    const id = taken.has(r.id) || !r.id ? uniqueId(r.id || r.name, taken) : r.id;
    taken.add(id);
    return { ...r, id };
  });
}

/**
 * Put back any starter routine that isn't in the list (matched by id).
 * Your edited copies are left alone.
 * @param {Routine[]} routines
 * @returns {{ routines: Routine[], added: number }}
 */
export function restoreStarters(routines) {
  const have = new Set(routines.map((r) => r.id));
  const missing = STARTER_ROUTINES.filter((r) => !have.has(r.id)).map((r) => structuredClone(r));
  return { routines: [...routines, ...missing], added: missing.length };
}
