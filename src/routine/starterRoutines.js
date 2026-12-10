// @ts-check
/**
 * The routines the app ships with. All original, generic material.
 * Fields left out get EXERCISE_DEFAULTS (see exercise.js), so these also
 * serve as short examples of the format.
 *
 * Pattern numbers are semitones above the start pitch. For the lip slurs,
 * the harmonic series above a fundamental is:
 *   partial 2 = 0, 3 = 7, 4 = 12, 5 = 16, 6 = 19, 8 = 24 (semitones above partial 2)
 * and moving down a half step per repetition walks through positions 1→7.
 */

const CIRCLE_OF_FOURTHS = ['Bb', 'Eb', 'Ab', 'Db', 'Gb', 'B', 'E', 'A', 'D', 'G', 'C', 'F'];

export const STARTER_ROUTINES = [
  {
    id: 'starter-long-tones',
    name: 'Long tones: chromatic descent',
    exercises: [
      {
        name: 'Long tones from F3',
        start: 'F3',
        pattern: '0:8',
        tempo: 60,
        reps: 24,
        keySignature: false,
        backing: { voicing: 'major', tuning: 'just', octaveDouble: true, register: -1 },
      },
      {
        name: 'Into the low register',
        start: 'E2',
        pattern: '0:8',
        tempo: 60,
        reps: 19, // down to the Bb0 floor
        keySignature: false,
        backing: { voicing: 'fifth', tuning: 'just', octaveDouble: true, register: 1 },
      },
    ],
  },
  {
    id: 'starter-lip-slurs',
    name: 'Lip slurs through the positions',
    exercises: [
      {
        name: 'Partials 2–5',
        start: 'Bb1',
        pattern: '0 7 12 16 | 12 7 0:2',
        tempo: 72,
        reps: 7,
        backing: { voicing: 'major', tuning: 'just', octaveDouble: true, register: 1 },
      },
      {
        name: 'Partials 4, 5, 6 and 8',
        start: 'Bb2',
        pattern: '0 4 7 12 | 7 4 0:2',
        tempo: 72,
        reps: 7,
        backing: { voicing: 'major', tuning: 'just', octaveDouble: true, register: 0 },
      },
    ],
  },
  {
    id: 'starter-major-scales',
    name: 'Major scales through the keys',
    exercises: [
      {
        name: 'One octave, circle of fourths',
        start: 'Bb2',
        pattern: '0 2 4 5 7 9 11 12 | 11 9 7 5 4 2 0:2',
        tempo: 80,
        reps: 12,
        transpose: { rule: 'list', keys: CIRCLE_OF_FOURTHS },
        backing: { voicing: 'major', tuning: 'just', register: -1 },
      },
    ],
  },
];
