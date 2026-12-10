# Trombone Practice Companion

A browser-based practice app for bass trombone. It plays drones and harmonic backgrounds under your warmups. It runs as a static site (no backend), on a Mac or on an iPad on a music stand.

**Status:** Phases 1–2 are done: the Drone screen with equal or just tuning, and a microphone pitch meter.
Next: Phase 3 (routine player), then Phase 4 (editor, export/import, iPad polish).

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
  audio/
    engine.js              the one shared Tone.js chain + iOS audio unlock
    instruments/padSynth.js  synthesized organ / warm-pad voices (swappable)
    drone.js               sustained chord with fades and live glides
  pitch/
    meter.js               PURE: pitchy analysis, smoothing, nearest just target, history
    detector.js            mic (or ?testtone) → analyser → readings ~30×/s
  store/store.js           the one settings store (localStorage, schema-versioned)
  ui/dom.js                tiny DOM helpers + reusable controls
  ui/droneView.js          the Drone screen
  ui/pitchMeter.js         needle gauge, cents readout, history graph, mic settings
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
