// @ts-check
/**
 * One entry point for every file the Import button accepts: it looks at the
 * bytes (not the file name) and picks the reader.
 *
 *   zip (.mxl)              → compressed MusicXML → one exercise
 *   text starting with "<"  → MusicXML            → one exercise
 *   anything else           → the app's JSON (backup / routine / list / exercise)
 *
 * Several score files chosen together become one routine, one exercise per
 * file, in file-name order.
 */
import { parseImport } from '../store/backup.js';
import { normalizeExercise, validateExercise } from '../routine/exercise.js';
import { scoreToExercise } from './musicxml.js';
import { isZip, readMxl, decodeText } from './mxl.js';

/**
 * @typedef {import('../store/backup.js').ImportResult & { kind: 'backup' | 'routines' | 'score', notes: string[] }} FileImport
 * `notes` describe what the score conversion left out; `warnings` are
 * exercises that need fixing before they play.
 */

/**
 * A file as MusicXML text, or null if it isn't a score.
 * @param {Uint8Array} bytes
 */
export async function scoreText(bytes) {
  if (isZip(bytes)) return readMxl(bytes);
  const text = decodeText(bytes).replace(/^﻿/, '').trimStart();
  return text.startsWith('<') ? text : null;
}

/**
 * Turn one or more score files into exercises.
 * @param {{ name: string, bytes: Uint8Array }[]} files
 */
export async function scoresToExercises(files) {
  const sorted = [...files].sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
  const exercises = [];
  const notes = [];
  const warnings = [];
  for (const { name, bytes } of sorted) {
    const xml = await scoreText(bytes);
    if (xml === null) throw new Error(`${name} isn’t a MusicXML score.`);
    let result;
    try {
      result = scoreToExercise(xml, { fileName: name });
    } catch (err) {
      throw new Error(files.length > 1 ? `${name}: ${err.message}` : err.message);
    }
    const prefix = files.length > 1 ? `${result.title}: ` : '';
    notes.push(...result.warnings.map((w) => prefix + w));
    for (const problem of validateExercise(normalizeExercise(result.exercise))) {
      warnings.push(`${result.title}: ${problem}`);
    }
    exercises.push({ ...result.exercise, _title: result.title });
  }
  return { exercises, notes, warnings };
}

/**
 * @param {{ name: string, bytes: Uint8Array }[]} files
 * @returns {Promise<FileImport>}
 */
export async function readImportFiles(files) {
  if (!files.length) throw new Error('No file chosen.');
  const first = files[0];
  const isScore = (await scoreText(first.bytes)) !== null;
  if (!isScore) {
    if (files.length > 1) throw new Error('Choose one backup file at a time (several files only work for MusicXML scores).');
    return { ...parseImport(decodeText(first.bytes)), notes: [] };
  }
  const { exercises, notes, warnings } = await scoresToExercises(files);
  const name = exercises.length === 1 ? exercises[0]._title : 'Imported scores';
  const routine = { id: '', name, exercises: exercises.map(({ _title, ...ex }) => ex) };
  return { kind: 'score', routines: [routine], settings: null, warnings, notes, exportedAt: null };
}

/**
 * The notes and warnings of a score import as DOM-free data for the views:
 * [heading, items] pairs, empty ones left out.
 * @param {{ notes?: string[], warnings: string[] }} result
 */
export function importMessages(result) {
  return /** @type {[string, string[]][]} */ ([
    ['Left out or changed from the score:', result.notes ?? []],
    ['These will import, but need fixing in the editor before they play:', result.warnings],
  ]).filter(([, items]) => items.length);
}

/** Accept list for <input type=file>. iPad Safari needs extensions and MIME types. */
export const IMPORT_ACCEPT = [
  '.json',
  'application/json',
  '.musicxml',
  '.xml',
  '.mxl',
  'application/vnd.recordare.musicxml+xml',
  'application/vnd.recordare.musicxml',
  'application/xml',
  'text/xml',
].join(',');

/** @param {FileList | File[]} list */
export async function filesToBytes(list) {
  return Promise.all([...list].map(async (f) => ({ name: f.name, bytes: new Uint8Array(await f.arrayBuffer()) })));
}
