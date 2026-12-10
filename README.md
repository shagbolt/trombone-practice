# Trombone Practice Companion

A browser-based practice app for bass trombone. It plays drones and harmonic backgrounds under your warmups. It runs as a static site (no backend), on a Mac or on an iPad on a music stand.

**Status:** Phases 1–3 are done: the Drone screen with equal or just tuning, a microphone pitch meter, and the warmup routine player with three starter routines.
Next: Phase 4 (routine editor, export/import, iPad polish).

## Running it on the Mac

Requires Node 20+.

```bash
npm install
npm run dev        # http://localhost:5173
npm test           # unit tests (Vitest)
npm run build      # production build into dist/
```

Space bar starts and stops the drone when you're on a keyboard.

## Just intonation and the pitch meter

**Tuning.** With **Just intonation** on, the chord root stays at its equal-tempered pitch (from your A4), and the other tones are pure ratios above it:

| Interval | Ratio | vs. ET |
|---|---|---|
| Perfect 5th | 3/2 | +2.0¢ |
| Major 3rd | 5/4 | −13.7¢ |
| Minor 3rd | 6/5 | +15.6¢ |
| Minor 7th | 7/4 *(default)* or 9/5 | −31.2¢ / +17.6¢ |

Each chord tile shows its deviation from ET. The 7/4 vs 9/5 choice only appears for a just Dom 7 chord.

**Pitch meter.** Tap **Listen**, then play.
- The meter finds the nearest chord tone in any octave and shows how far you are from it: **+** is sharp, **−** is flat.
- It measures you against the chord as it's tuned, so in just mode you're aiming at the pure third, not the piano's.
- The needle and number are green within ±5¢ and amber within ±15¢.
- The graph below shows the last 15 seconds, which is useful for long tones.

**Mic settings:**
- **Mic gate.** The input-level bar shows the gate as a white mark. Raise the gate until the meter stops reacting to the drone and the room, but still catches your soft playing.
- **Reduce drone pickup.** This asks the browser to cancel the drone from the mic. Try it if the meter locks onto the drone. It's off by default because voice processing can colour a brass tone.
- **Pedal tones.** Down to B♭0 work. The meter uses a long analysis window so it can hear them, which makes it about 0.1 s behind you.

**Testing without a trombone:** add `?testtone=<Hz>` to the address to feed the meter a synthetic tone instead of the mic. Add `&wobble=<cents>` to make it drift slowly. For example, `http://localhost:5173/?testtone=146.83&wobble=6` is an equal-tempered D3. Against a just B♭ major chord it reads about +14¢.

## Routine player

Open **Routines**, pick one, and tap **Play**.

- **What you see and hear.** The current pattern appears in bass clef, transposed to the current key, and the note you should be on is highlighted. The backing chord is sustained underneath and a status line reads something like "Rep 3 of 12 — key of A".
- **Count-in and rest bars.** The count-in always clicks. In the rest bars between keys, the next key's chord and notation appear early, so you hear and see it before you play.
- **Controls.**
  - **Play/Pause.**
  - **⟲ Restart** goes back to the first key.
  - **Next key** skips ahead. After the last key it moves to the next exercise.
  - **‹ ›** move between exercises.
- **Tempo, metronome and volume.** Tempo − / + works while playing and resets to the written tempo for each exercise. The metronome switch can be turned on and off as it plays, and there are separate volumes for the chord and the click.
- **Within a routine.** Exercises play one after another, each with its own count-in.
- **The pitch meter here** follows the current backing chord.
- **One thing at a time.** Starting the routine stops the drone, and starting the drone pauses the routine. Leaving the screen pauses playback and closes the mic.
- **Space bar** plays and pauses on a keyboard.

Timing runs on `Tone.Transport` in beats, so tempo changes take effect immediately and nothing uses `setTimeout`.

## Adding a routine by hand

A routine is a name and a list of exercises:

```js
{
  id: 'my-flexibility',            // any unique text
  name: 'My flexibility routine',
  exercises: [
    {
      name: 'Slurs on the F attachment',
      start: 'F1',                 // first note; also the key's tonic for spelling
      pattern: '0 7 12 7 | 0:4',   // semitones above start (see below)
      tempo: 66,
      reps: 6,
      transpose: { rule: 'down' }, // 'down', 'up' or 'list'
      range: { floor: 'C1', ceiling: 'F4', onLimit: 'stop' },
      backing: { voicing: 'major', tuning: 'just', octaveDouble: true, register: 1 },
    },
  ],
}
```

Every field except `pattern` has a default, so leave out anything you don't need:

| Field | Default | Meaning |
|---|---|---|
| `start` | `'Bb2'` | First pitch of the pattern in the first key. Also the key's tonic, used for spelling and the key signature. |
| `pattern` | `'0:4'` | See below. |
| `beat` | `1` | Default note length in beats. |
| `meter` | `'4/4'` | Any `n/4`. Bar lines and metronome accents follow it. |
| `tempo` | `72` | Quarter notes per minute. |
| `reps` | `12` | How many keys. |
| `transpose.rule` | `'down'` | `'down'` / `'up'` move a half step per rep. `'list'` uses `transpose.keys`. |
| `transpose.keys` | `[]` | e.g. `['Bb','Eb','Ab']`. A key without an octave goes in the octave nearest `start`; `'Eb3'` is exact. The list repeats if `reps` is longer. |
| `range.floor` / `.ceiling` | `'Bb0'` / `'F4'` | No note of the pattern may go outside these. |
| `range.onLimit` | `'stop'` | `'stop'` ends the exercise; `'reverse'` turns around (for a key list, `'reverse'` skips keys that don't fit). |
| `countInBars` | `1` | Clicks before the first key. |
| `restBars` | `1` | Bars between keys, while you hear the next chord. |
| `keySignature` | `true` | Set to `false` for chromatic material (accidentals written on the notes). |
| `backing.voicing` | `'major'` | `'root'`, `'fifth'`, `'major'`, `'minor'`, `'dom7'`. |
| `backing.tuning` | `'just'` | `'just'` or `'equal'`. |
| `backing.seventh` | `'7/4'` | `'7/4'` or `'9/5'` for a just Dom 7. |
| `backing.octaveDouble` | `false` | Add the root an octave up. |
| `backing.register` | `0` | Octaves to move the chord from the pattern's start pitch (−2 … +1). |

**Pattern format.** Write space-separated numbers of semitones from `start`:
- `0` is the start pitch, `12` is an octave up, `-5` is a fourth down.
- `r` is a rest.
- Add `:beats` for a length other than the default: `0:4`, `r:2`, `7:1/2`, `4:1.5`.
- `|` is optional and only for readability. Real bar lines come from the meter, and long notes are tied across them automatically.
- Each pattern is padded with rest to a whole bar.

Interval cheat sheet: m2 1, M2 2, m3 3, M3 4, P4 5, tritone 6, P5 7, m6 8, M6 9, m7 10, M7 11, octave 12. On the harmonic series above a pedal, partials 2–8 are 0, 7, 12, 16, 19, 22, 24.

**Where to put it.** Phase 4 adds a routine editor and JSON import. Until then you can add a routine to `src/routine/starterRoutines.js`. The app copies the starter routines into saved settings on first run, so to see your change, clear the site's data or run this in the browser console:

```js
localStorage.removeItem('trombone-practice-companion'); location.reload();
```

This also resets your other settings. `npm test` checks every starter routine for mistakes.

## Getting it onto the iPad

The microphone only works over **HTTPS**. On the Mac, `http://localhost` counts as secure, so plain `npm run dev` is fine. For the iPad there are two ways:

**1. Quick test over your home Wi-Fi.**

```bash
npm run dev:ipad
```

Vite prints a `Network:` address such as `https://192.168.1.20:5173`. Open it in Safari on the iPad. Safari warns that the certificate is self-signed; tap **Show Details → visit this website**. You only need to do this once per certificate. The Mac must be awake and on the same network.
*(Want no warning? Install [mkcert](https://github.com/FiloSottile/mkcert), create a cert for your Mac's IP, and install its root certificate profile on the iPad. That's more setup and usually not worth it.)*

**2. Day-to-day: GitHub Pages (recommended).** It's free, always HTTPS, and doesn't need the Mac running. Phase 4 adds a GitHub Action that builds and deploys whenever you push. Then in Safari, use **Share → Add to Home Screen** so the app opens full-screen like a native app.

### iPad audio notes

- iOS only lets web pages start audio after a tap, so the first tap on **Play** turns sound on.
- The app asks Safari to treat it as media playback, so the ring/silent switch doesn't mute it (Safari 17+). On an older iPad, flip the silent switch off.
- If you switch apps and come back, sound resumes automatically or on your next tap.
- While the meter is listening, the app switches Safari to record-and-play mode. Safari asks for mic permission each session.

## Project layout

```
src/
  main.js                  startup, navigation (#/drone, #/routines), theme
  theory/                  PURE music math, no DOM or audio, all unit-tested
    notes.js               note names ↔ MIDI ↔ Hz, cents, chord-tone spelling
    tuning.js              just ratios, deviation from ET, cents formatting
    chords.js              voicings, register, buildChord() in either tuning
    pattern.js             the pattern text format: parsing, span, length, meter
  routine/                 PURE routine logic, unit-tested
    exercise.js            exercise defaults and validation (plain-English errors)
    sequence.js            keys for each rep (floor/ceiling stop or reverse) + beat timeline
    starterRoutines.js     the three built-in routines
  notation/abc.js          PURE: pattern in a key → bass-clef ABC with key signature,
                           accidentals per bar, ties across bar lines, beaming
  audio/
    engine.js              the one shared Tone.js chain + iOS audio unlock
    instruments/padSynth.js  synthesized organ / warm-pad voices (swappable)
    drone.js               sustained chord with fades and live glides (also the backing chord)
    metronome.js           click, accented downbeat
    routinePlayer.js       schedules an exercise on Tone.Transport; play/pause/skip/tempo
  pitch/
    meter.js               PURE: pitchy analysis, smoothing, nearest just target, history
    detector.js            mic (or ?testtone) → analyser → readings ~30×/s
  store/store.js           the one settings store (localStorage, schema-versioned)
  ui/dom.js                tiny DOM helpers + reusable controls
  ui/droneView.js          the Drone screen
  ui/pitchMeter.js         needle gauge, cents readout, history graph, mic settings
  ui/notation.js           abcjs rendering + current-note highlight
  ui/routinesView.js       routine list and player screen
  styles/app.css           dark/light themes, large touch targets
tests/                     Vitest unit tests
```

### How the pieces talk

- **Store → audio.** All settings live in `store/store.js`. Screens only write to the store; `main.js` forwards every store change to the drone. That's why the screen, the sound and the saved settings never disagree.
- **Swapping in samples later.** `drone.js` only uses the small `Instrument` interface documented at the top of `audio/instruments/padSynth.js`. Write a `sampler.js` with the same methods and change the one `createPadSynth()` call in `drone.js`.
- **Sounds.** *Organ* has no detuning, so the only beating you hear comes from the intervals themselves; use it for tuning work. *Warm pad* is lusher, but its built-in chorus blurs small tuning differences.

## Code style

Plain JavaScript with JSDoc type comments and `// @ts-check`. VS Code checks types (via `jsconfig.json`) with no compile step.

## Adding a routine by hand

*(Arrives with Phase 3, along with the routine format reference.)*
