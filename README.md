# Trombone Practice Companion

A browser-based practice app for bass trombone. It plays drones and harmonic backgrounds under your warmups. It runs as a static site (no backend), on a Mac or on an iPad on a music stand.

**Status:** Phase 1 is done: project scaffold, audio engine, and the Drone screen (no mic yet).
Next: Phase 2 (just intonation + pitch meter), Phase 3 (routine player), Phase 4 (editor, export/import, iPad polish).

## Running it on the Mac

Requires Node 20+.

```bash
npm install
npm run dev        # http://localhost:5173
npm test           # unit tests (Vitest)
npm run build      # production build into dist/
```

Space bar starts and stops the drone when you're on a keyboard.

## Getting it onto the iPad

The microphone (Phase 2) only works over **HTTPS**. There are two ways to get it:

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

## Project layout

```
src/
  main.js                  startup, navigation (#/drone, #/routines), theme
  theory/                  PURE music math, no DOM or audio, all unit-tested
    notes.js               note names ↔ MIDI ↔ Hz, cents, chord-tone spelling
    chords.js              voicings, register, buildChord()
  audio/
    engine.js              the one shared Tone.js chain + iOS audio unlock
    instruments/padSynth.js  synthesized organ / warm-pad voices (swappable)
    drone.js               sustained chord with fades and live glides
  store/store.js           the one settings store (localStorage, schema-versioned)
  ui/dom.js                tiny DOM helpers + reusable controls
  ui/droneView.js          the Drone screen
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
