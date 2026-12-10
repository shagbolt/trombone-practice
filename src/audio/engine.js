// @ts-check
/**
 * The single shared audio engine.
 *
 * Signal path for everything the app plays:
 *
 *     drone / backing chord / metronome  →  master volume  →  limiter  →  speakers
 *
 * iOS rules this module handles:
 *  1. An AudioContext starts "suspended" and may only be resumed inside a user
 *     gesture (tap). unlockAudio() must be called from a click/pointer handler.
 *  2. By default Web Audio on iPhone/iPad is silenced by the ring/silent switch.
 *     Setting navigator.audioSession.type = 'playback' (Safari 17+) makes it
 *     behave like a music app instead.
 *  3. iOS "interrupts" the context when you switch apps or take a call. We try
 *     to resume on return, and on the next tap if that's not allowed.
 */
import * as Tone from 'tone';

/** @type {{ volume: Tone.Volume, limiter: Tone.Limiter } | null} */
let chain = null;

/** Build the master chain on first use (creating nodes touches the AudioContext). */
function getChain() {
  if (!chain) {
    const limiter = new Tone.Limiter(-1).toDestination();
    const volume = new Tone.Volume(0).connect(limiter);
    chain = { volume, limiter };
  }
  return chain;
}

/** The node every sound source should connect to. */
export function getMasterInput() {
  return getChain().volume;
}

/** @param {number} db master level in decibels (0 = unity) */
export function setMasterVolume(db) {
  getChain().volume.volume.rampTo(db, 0.05);
}

/** True once the AudioContext is running. */
export function isAudioRunning() {
  return Tone.getContext().state === 'running';
}

/**
 * Start (or restart) audio. Call this directly from a tap/click handler.
 * Safe to call repeatedly.
 */
export async function unlockAudio() {
  // Ask iOS to treat us as media playback so the silent switch doesn't mute us
  // (unless the mic is on, which needs 'play-and-record').
  if (sessionType !== 'play-and-record') setAudioSessionType('playback');
  if (!isAudioRunning()) {
    await Tone.start();
  }
  getChain();
}

/** @type {'playback' | 'play-and-record'} */
let sessionType = 'playback';

/**
 * Tell Safari (17+) what kind of audio app this is. 'playback' ignores the
 * silent switch; 'play-and-record' is required while the microphone is open.
 * Other browsers don't have navigator.audioSession, and this does nothing.
 * @param {'playback' | 'play-and-record'} type
 */
export function setAudioSessionType(type) {
  sessionType = type;
  const nav = /** @type {any} */ (navigator);
  if (nav.audioSession && nav.audioSession.type !== type) {
    try {
      nav.audioSession.type = type;
    } catch {
      /* older Safari: ignore */
    }
  }
}

/** The raw Web Audio context, for nodes Tone.js doesn't wrap (mic input, analyser). */
export function getRawContext() {
  return /** @type {AudioContext} */ (/** @type {unknown} */ (Tone.getContext().rawContext));
}

/**
 * Install the global listeners that keep audio alive on iOS.
 * Called once from main.js.
 * @param {() => void} [onStateChange] notified when the context starts/stops
 */
export function installAudioUnlock(onStateChange) {
  // Any tap anywhere resumes a suspended/interrupted context.
  const resume = () => {
    if (!isAudioRunning()) unlockAudio().catch(() => {});
  };
  document.addEventListener('pointerdown', resume, { capture: true });
  document.addEventListener('keydown', resume, { capture: true });

  // Coming back to the tab: try to resume straight away.
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') {
      Tone.getContext().resume().catch(() => {});
    }
  });

  if (onStateChange) {
    const raw = /** @type {AudioContext} */ (/** @type {unknown} */ (Tone.getContext().rawContext));
    raw.addEventListener('statechange', onStateChange);
  }
}

/** Current audio time in seconds, for scheduling. */
export const now = () => Tone.now();
