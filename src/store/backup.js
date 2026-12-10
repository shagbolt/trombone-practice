// @ts-check
/**
 * JSON export and import. Pure functions; tested in tests/backup.test.js.
 *
 * Export writes everything (settings + routines) as one file.
 * Import accepts any of:
 *   - a backup file made by Export        → you choose: add its routines, or replace everything
 *   - an array of routines                → added
 *   - one routine  { name, exercises }    → added
 *   - one exercise { pattern, … }         → added as a one-exercise routine
 * so a routine you write by hand in a text editor can be imported directly.
 */
import { DEFAULT_SETTINGS, mergeDefaults, migrate, SCHEMA_VERSION } from './store.js';
import { normalizeExercise, validateExercise } from '../routine/exercise.js';

export const BACKUP_APP = 'trombone-practice-companion';

/**
 * @param {import('./store.js').Settings} state
 * @param {Date} [now]
 */
export function makeBackup(state, now = new Date()) {
  return { app: BACKUP_APP, exportedAt: now.toISOString(), ...state, schema: SCHEMA_VERSION };
}

/** e.g. "trombone-practice-2026-12-10.json" @param {Date} [now] */
export function backupFilename(now = new Date()) {
  const pad = (n) => String(n).padStart(2, '0');
  return `trombone-practice-${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}.json`;
}

/**
 * @typedef {Object} ImportResult
 * @property {'backup' | 'routines'} kind
 * @property {import('../routine/library.js').Routine[]} routines
 * @property {import('./store.js').Settings | null} settings  full settings, for a backup
 * @property {string[]} warnings  exercises that won't play as written (still imported)
 * @property {string | null} exportedAt
 */

/**
 * Read an import file. Throws an Error with a plain-English message if the
 * file can't be used at all.
 * @param {string} text
 * @returns {ImportResult}
 */
export function parseImport(text) {
  let data;
  try {
    data = JSON.parse(text);
  } catch (err) {
    throw new Error(`That file isn't valid JSON (${err.message}).`);
  }

  /** @type {ImportResult['kind']} */
  let kind = 'routines';
  let settings = null;
  let rawRoutines;

  const isObject = data && typeof data === 'object' && !Array.isArray(data);
  if (isObject && (data.app === BACKUP_APP || (Array.isArray(data.routines) && data.drone))) {
    kind = 'backup';
    settings = mergeDefaults(DEFAULT_SETTINGS, migrate(data));
    rawRoutines = Array.isArray(data.routines) ? data.routines : [];
  } else if (Array.isArray(data)) {
    rawRoutines = data;
  } else if (isObject && Array.isArray(data.routines)) {
    rawRoutines = data.routines;
  } else if (isObject && Array.isArray(data.exercises)) {
    rawRoutines = [data];
  } else if (isObject && typeof data.pattern === 'string') {
    rawRoutines = [{ name: data.name || 'Imported exercise', exercises: [data] }];
  } else {
    throw new Error('No routines found. Expected a backup, a routine { name, exercises: [...] }, or a list of routines.');
  }

  const warnings = [];
  const routines = rawRoutines.map((r, i) => {
    if (!r || typeof r !== 'object' || !Array.isArray(r.exercises)) {
      throw new Error(`Routine ${i + 1} has no "exercises" list.`);
    }
    const name = typeof r.name === 'string' && r.name.trim() ? r.name.trim() : `Imported routine ${i + 1}`;
    const exercises = r.exercises.map((ex, j) => {
      if (!ex || typeof ex !== 'object') throw new Error(`${name}, exercise ${j + 1} isn't an object.`);
      for (const problem of validateExercise(normalizeExercise(ex))) {
        warnings.push(`${name}, exercise ${j + 1}: ${problem}`);
      }
      return ex;
    });
    return { id: typeof r.id === 'string' ? r.id : '', name, exercises };
  });

  if (settings) settings.routines = routines;
  return { kind, routines, settings, warnings, exportedAt: isObject && data.exportedAt ? String(data.exportedAt) : null };
}
