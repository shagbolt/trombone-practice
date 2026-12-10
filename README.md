# Trombone Practice Companion

A browser-based practice app for bass trombone. It plays drones and harmonic backgrounds under your warmups. It runs as a static site (no backend), on a Mac or on an iPad on a music stand.

**Status:** all four phases are done:
- the Drone screen with equal or just tuning
- a microphone pitch meter
- the warmup routine player with three starter routines
- a routine editor, JSON backup and import, and iPad polish (screen wake lock, Home Screen install, GitHub Pages deploy).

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

- **What you see and hear.** The current pattern appears in bass clef, transposed to the current key, and the note you should be on is highlighted. The backing plays underneath (see below) and a status line reads something like "Rep 3 of 12 — key of A".
- **Count-in and rest bars.** The count-in always clicks. In the rest bars between keys, the next key's chord and notation appear early, so you hear and see it before you play.
- **Controls.**
  - **Play/Pause.**
  - **⟲ Restart** goes back to the first key.
  - **Next key** skips ahead. After the last key it moves to the next exercise.
  - **‹ ›** move between exercises.
- **Tempo, metronome and volume.** Tempo − / + works while playing and resets to the written tempo for each exercise. The metronome switch can be turned on and off as it plays, and there are separate volumes for the backing and the click.
- **Backing.** Choose what plays under you:
  - **Drone:** the sustained chord.
  - **Rock, Swing, Bossa nova or Ballad:** a synthesized rhythm section of bass, electric piano and drums. Each instrument has an on/off button and its own level slider. 60% is the built-in balance; 100% is about 9 dB louder. The **Backing** slider sets the whole band's volume.

  An exercise can choose its own style in the editor (**Backing chord → Style**). The player switches to that style when the exercise starts, and you can still change it while practising. Exercises left on **Player's choice** keep whatever is selected.

  The band follows each key change, stays silent during the count-in and keeps playing through the rest bars. Its bass and piano notes come from the backing chord itself, so a just-tuned chord stays just in the band too. The only exception is the swing bass's half-step lead-in to the next key. The grooves work in any meter, and you can change style or instruments while it plays.
- **Chord octave** moves the drone or band chord up or down by up to two octaves from each exercise's own setting. It's handy when a low routine puts the drone too low to hear. It applies to every routine, and you can change it while playing.
- **Within a routine.** Exercises play one after another, each with its own count-in.
- **The pitch meter here** follows the current backing chord.
- **One thing at a time.** Starting the routine stops the drone, and starting the drone pauses the routine. Leaving the screen pauses playback and closes the mic.
- **Space bar** plays and pauses on a keyboard.

Timing runs on `Tone.Transport` in beats, so tempo changes take effect immediately and nothing uses `setTimeout`.

## Editing routines

On the **Routines** list:
- **+ New routine** creates a routine.
- **✎** edits a routine.
- **↑ ↓** reorder the list.

In the editor:
- **Routine actions.** Rename the routine, **Duplicate** it or **Delete** it. **▶ Practice** jumps straight to the player.
- **Exercise actions.** Tap an exercise to edit it. Use **↑ ↓** to reorder, **⧉** to duplicate, **🗑** to delete, and **+ Add exercise** to add one.
- **Saving.** Every change saves as you type. There is no Save button.
- **Preview.** This panel re-checks the exercise as you edit. It shows:
  - any problems, in plain words (e.g. *Pattern, item 3: "x" isn't a note number*)
  - the keys it will play
  - how long it takes
  - the first key in notation
- **Imperfect exercises.** An exercise with problems is marked ⚠︎ in the list. It stays saved, but the player won't start it until it's fixed.

## Settings, backup and import

Your routines and settings live only in this browser's storage, so back them up now and then. Backups are also how you move routines between the Mac and the iPad.

- **Export backup** downloads `trombone-practice-YYYY-MM-DD.json`. On the iPad it goes to Downloads in the Files app.
- **Import…** reads a backup, a hand-written routine (see below), or MusicXML scores (see the next section). It first shows what's in the file and any exercises that need fixing. For a backup you then choose **Add its routines** or **Replace everything**.
- **Restore starter routines** puts back any starter routine you deleted, leaving your own edits alone.
- **Keep screen awake while practising** holds the screen on while a drone, backing chord or the pitch meter is running.
- **Theme** switches between dark and light.
- **Reset everything** returns the app to its first-run state.

## Importing from a notation app (MusicXML)

Write the exercise in Dorico, Finale, Sibelius, MuseScore or any notation app, then export it as **MusicXML**: either `.musicxml` or compressed `.mxl` works. There are two ways in:

- **Settings → Import…** makes a new routine. Choose several score files at once to get one routine with one exercise per file, in file-name order. Number the files (`1 …`, `2 …`) to set the order.
- **♪ From score…** in the routine editor adds exercises to the routine you're editing.

The score becomes an ordinary exercise that you can edit like any other:

| From the score | Becomes |
|---|---|
| Key signature | The start note: the key's tonic, in the octave nearest the first note. A pickup on the 5th below is written `-5`, and the player names the keys the way you think of them. With no key signature, the first note is the start note. |
| Notes, rests, ties | The pattern, in semitones from the start note. Tied notes are joined. |
| Time signature | The meter. 6/8 becomes 3/4, which has the same bar length, and the metronome then clicks quarter notes. Bars that aren't a whole number of quarter notes (5/8, 7/8) can't be imported. |
| Tempo marking | The tempo. Without one, the tempo is 72. |
| Pickup bar | The exercise's **Pickup** setting. Any rests at the start of the pickup bar are dropped. |
| Title | The exercise name, and the routine name if you import one file. |

**Set afterwards in the editor:** how it moves through the keys, the range, the reps and the backing chord. A score doesn't contain these, so the usual defaults apply: down a half step, 12 keys, major chord.

**What's left out.** The import panel lists everything it left out or changed for that file:
- other parts and staves (it imports the first part that has notes);
- a second voice;
- all but the first written note of a chord;
- grace notes;
- repeats (each bar plays once);
- dynamics and articulations.

**Minor keys.** The app only draws major key signatures. A score in a minor key therefore gets a minor backing chord, with accidentals written on each note instead of a key signature.

## Adding a routine by hand

You can type a routine in any text editor, save it as a `.json` file, and import it with **Settings → Import…**. A routine is a name and a list of exercises:

```json
{
  "name": "My flexibility routine",
  "exercises": [
    {
      "name": "Slurs on the F attachment",
      "start": "F1",
      "pattern": "0 7 12 7 | 0:4",
      "tempo": 66,
      "reps": 6,
      "transpose": { "rule": "down" },
      "range": { "floor": "C1", "ceiling": "F4", "onLimit": "stop" },
      "backing": { "voicing": "major", "tuning": "just", "octaveDouble": true, "register": 1 }
    }
  ]
}
```

You can also import a list of routines (`[ {…}, {…} ]`) or a single exercise (`{ "pattern": "…" }`).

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
| `pickup` | `0` | Beats of the pattern played before beat 1 (see below). Must be shorter than a bar. |
| `restBars` | `1` | Bars between keys, while you hear the next chord. |
| `keySignature` | `true` | Set to `false` for chromatic material (accidentals written on the notes). |
| `backing.voicing` | `'major'` | `'root'`, `'fifth'`, `'major'`, `'minor'`, `'dom7'`. |
| `backing.tuning` | `'just'` | `'just'` or `'equal'`. |
| `backing.seventh` | `'7/4'` | `'7/4'` or `'9/5'` for a just Dom 7. |
| `backing.octaveDouble` | `false` | Add the root an octave up. |
| `backing.register` | `0` | Octaves to move the chord from the pattern's start pitch (−2 … +1). |
| `backing.style` | `'any'` | `'any'` keeps the player's current backing. `'drone'`, `'rock'`, `'swing'`, `'bossa'` or `'ballad'` switches to it when the exercise starts. |

**Pattern format.** Write space-separated numbers of semitones from `start`:
- `0` is the start pitch, `12` is an octave up, `-5` is a fourth down.
- `r` is a rest.
- Add `:beats` for a length other than the default: `0:4`, `r:2`, `7:1/2`, `4:1.5`.
- `|` is optional and only for readability. Real bar lines come from the meter, and long notes are tied across them automatically.
- Each pattern is padded with rest to a whole bar.

**Pickups.** Set `pickup` (in the editor: **Timing → Pickup**) to the number of beats before the downbeat. Those first beats of the pattern then play:
- at the end of the count-in, for the first key;
- at the end of the rest bars, for every later key.

For example, `"pattern": "-5 | 0 4 7 12 | 0:4", "pickup": 1` with start note `Bb2` plays an F on beat 4, then a B♭ arpeggio from the downbeat.

The notation draws the pickup as a short first bar. Bar lines, metronome accents and key changes all stay on the downbeat.

A pickup always gets at least one bar of count-in. With no rest bars between keys, the next key's pickup goes at the end of the previous pattern's last bar. If that bar has no room, an extra bar is added.

Interval cheat sheet: m2 1, M2 2, m3 3, M3 4, P4 5, tritone 6, P5 7, m6 8, M6 9, m7 10, M7 11, octave 12. On the harmonic series above a pedal, partials 2–8 are 0, 7, 12, 16, 19, 22, 24.

**Changing the built-in starter routines** means editing `src/routine/starterRoutines.js`. `npm test` checks each one. The app copies the starters into your saved routines on first run, so an edited starter appears after you delete the old copy and use **Settings → Restore starter routines**.

## Getting it onto the iPad

The microphone only works over **HTTPS**. On the Mac, `http://localhost` counts as secure, so plain `npm run dev` is fine. For the iPad there are two ways:

**1. Quick test over your home Wi-Fi.**

```bash
npm run dev:ipad
```

Vite prints a `Network:` address such as `https://192.168.1.20:5173`. Open it in Safari on the iPad. Safari warns that the certificate is self-signed; tap **Show Details → visit this website**. You only need to do this once per certificate. The Mac must be awake and on the same network.
*(Want no warning? Install [mkcert](https://github.com/FiloSottile/mkcert), create a cert for your Mac's IP, and install its root certificate profile on the iPad. That's more setup and usually not worth it.)*

**2. Day-to-day: GitHub Pages (recommended).** It's free, always HTTPS, and doesn't need the Mac running. The included workflow (`.github/workflows/deploy.yml`) runs the tests, builds the app and publishes it whenever you push to `main`.

One-time setup:
1. Create an empty repository on GitHub, e.g. `trombone-practice`.
2. Push this project to it:
   ```bash
   git remote add origin https://github.com/<you>/trombone-practice.git
   git push -u origin main
   ```
3. On GitHub, open the repository's **Settings → Pages** and set **Source** to **GitHub Actions**.
4. Wait for the **Actions** tab to finish (about a minute). The app is then at `https://<you>.github.io/trombone-practice/`.

**Install it on the iPad.** Open that address in Safari, then tap **Share → Add to Home Screen**. It gets its own icon and opens full-screen without Safari's toolbars.

**Storage is per address.** Routines saved at the GitHub Pages address are separate from the ones at your Mac's dev address. Use Export/Import to move them.

### iPad audio notes

- iOS only lets web pages start audio after a tap, so the first tap on **Play** turns sound on.
- The app asks Safari to treat it as media playback, so the ring/silent switch doesn't mute it (Safari 17+). On an older iPad, flip the silent switch off.
- If you switch apps and come back, sound resumes automatically or on your next tap.
- While the meter is listening, the app switches Safari to record-and-play mode. Safari asks for mic permission each session.
- **Screen wake lock:** needs Safari 16.4 or later. On iPadOS before 18.4 it doesn't work from a Home Screen web app, so use the app in a Safari tab there, or raise **Settings → Display & Brightness → Auto-Lock**.

## Project layout

```
src/
  main.js                  startup, navigation (#/drone, #/routines/…, #/settings), theme
  theory/                  PURE music math, no DOM or audio, all unit-tested
    notes.js               note names ↔ MIDI ↔ Hz, cents, chord-tone spelling
    tuning.js              just ratios, deviation from ET, cents formatting
    chords.js              voicings, register, buildChord() in either tuning
    pattern.js             the pattern text format: parsing, span, length, meter
  routine/                 PURE routine logic, unit-tested
    exercise.js            exercise defaults and validation (plain-English errors)
    sequence.js            keys for each rep (floor/ceiling stop or reverse) + beat timeline
    starterRoutines.js     the three built-in routines
    library.js             PURE: create / duplicate / reorder / restore routines
    grooves.js             PURE: what bass, piano and drums play on each beat, per style
  notation/abc.js          PURE: pattern in a key → bass-clef ABC with key signature,
                           accidentals per bar, ties across bar lines, beaming
  audio/
    engine.js              the one shared Tone.js chain + iOS audio unlock
    instruments/padSynth.js  synthesized organ / warm-pad voices (swappable)
    drone.js               sustained chord with fades and live glides (also the backing chord)
    band.js                synthesized bass, electric piano and drums for the grooves
    metronome.js           click, accented downbeat
    routinePlayer.js       schedules an exercise on Tone.Transport; play/pause/skip/tempo
  pitch/
    meter.js               PURE: pitchy analysis, smoothing, nearest just target, history
    detector.js            mic (or ?testtone) → analyser → readings ~30×/s
  store/store.js           the one settings store (localStorage, schema-versioned)
  store/backup.js          PURE: export file, import parsing (backup, routine, list, exercise)
  import/musicxml.js       PURE: MusicXML score → exercise (key, pickup, ties, meter, tempo)
  import/mxl.js            reads compressed .mxl (zip) with the browser's DecompressionStream
  import/importFile.js     one entry point: sniffs JSON vs MusicXML vs .mxl
  platform/wakeLock.js     keeps the screen on while anything plays or listens
  ui/dom.js                tiny DOM helpers + reusable controls
  ui/droneView.js          the Drone screen
  ui/pitchMeter.js         needle gauge, cents readout, history graph, mic settings
  ui/notation.js           abcjs rendering + current-note highlight
  ui/routinesView.js       routine list and player screen
  ui/editorView.js         routine editor with live validation and preview
  ui/settingsView.js       backup/import, starter routines, screen & theme, reset
  styles/app.css           dark/light themes, large touch targets
public/                    app icon + web app manifest (Home Screen install)
tests/                     Vitest unit tests
.github/workflows/         GitHub Pages build + deploy
```

### How the pieces talk

- **Store → audio.** All settings live in `store/store.js`. Screens only write to the store; `main.js` forwards every store change to the drone. That's why the screen, the sound and the saved settings never disagree.
- **Swapping in samples later.** `drone.js` only uses the small `Instrument` interface documented at the top of `audio/instruments/padSynth.js`. Write a `sampler.js` with the same methods and change the one `createPadSynth()` call in `drone.js`.
- **Sounds.** *Organ* has no detuning, so the only beating you hear comes from the intervals themselves; use it for tuning work. *Warm pad* is lusher, but its built-in chorus blurs small tuning differences.

## Code style

Plain JavaScript with JSDoc type comments and `// @ts-check`. VS Code checks types (via `jsconfig.json`) with no compile step.

