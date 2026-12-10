// @ts-check
/**
 * The drone: a sustained chord with fade in/out, volume and live changes.
 *
 *     instrument  →  fade gain (0…1, ramps for fade in/out)  →  drone volume  →  master
 *
 * While the drone is playing, any setting change (root, voicing, register,
 * A4, tuning) is applied by diffing chord tones by id: tones that stay glide
 * to their new pitch, new tones fade in, removed tones fade out.
 */
import * as Tone from 'tone';
import { getMasterInput } from './engine.js';
import { createPadSynth } from './instruments/padSynth.js';
import { buildChord } from '../theory/chords.js';
import { keepAwake } from '../platform/wakeLock.js';

let droneCount = 0;

/** How quickly tones react to live edits (seconds). */
const CHANGE_ATTACK = 0.35;
const CHANGE_RELEASE = 0.35;
const GLIDE = 0.08;

/**
 * @typedef {Object} DroneConfig
 * @property {string} root          e.g. "Bb2"
 * @property {string} voicing       key of VOICINGS
 * @property {boolean} octaveDouble
 * @property {number} register      octave shift
 * @property {number} a4            Hz
 * @property {number} volume        0…1 (linear; converted to dB)
 * @property {number} fadeIn        seconds
 * @property {number} fadeOut       seconds
 * @property {string} timbre        key of TIMBRES
 */

/** @param {DroneConfig} initial */
export function createDrone(initial) {
  /** @type {DroneConfig} */
  let config = { ...initial };
  let playing = false;
  const wakeReason = `drone-${++droneCount}`; // keeps the screen on while sounding

  // Audio nodes are created lazily, after the first tap has unlocked audio.
  /** @type {import('./instruments/padSynth.js').Instrument | null} */
  let instrument = null;
  /** @type {Tone.Gain | null} */
  let fade = null;
  /** @type {Tone.Volume | null} */
  let level = null;

  function ensureNodes() {
    if (instrument) return;
    instrument = createPadSynth({ timbre: /** @type {any} */ (config.timbre) });
    fade = new Tone.Gain(0);
    level = new Tone.Volume(toDb(config.volume));
    instrument.output.chain(fade, level, getMasterInput());
  }

  /** Bring the sounding voices in line with the current config, at `time`. */
  function applyChord(time, { attack = CHANGE_ATTACK } = {}) {
    if (!instrument) return;
    const tones = buildChord(config);
    const wanted = new Set(tones.map((t) => t.id));
    for (const id of instrument.ids()) {
      if (!wanted.has(id)) instrument.noteOff(id, { time, release: CHANGE_RELEASE });
    }
    for (const t of tones) {
      if (instrument.has(t.id)) instrument.retune(t.id, t.freq, { time, glide: GLIDE });
      else instrument.noteOn(t.id, t.freq, { time, attack });
    }
  }

  return {
    /** The chord the drone plays (or would play) with the current settings. */
    getChord: () => buildChord(config),

    isPlaying: () => playing,

    /**
     * Start with a fade-in. Call after unlockAudio().
     * Every method takes an optional audio `time`, so the routine player can
     * schedule changes sample-accurately from Tone.Transport callbacks.
     * @param {number} [time]
     */
    start(time = Tone.now()) {
      ensureNodes();
      playing = true;
      keepAwake(wakeReason, true);
      applyChord(time, { attack: 0.05 });
      // Fade from wherever the gain is now (it may be mid fade-out).
      fade.gain.cancelScheduledValues(time);
      fade.gain.rampTo(1, Math.max(0.05, config.fadeIn), time);
    },

    /** Fade out, then release the voices at the end of the fade. @param {number} [time] */
    stop(time = Tone.now()) {
      if (!playing || !instrument) return;
      playing = false;
      keepAwake(wakeReason, false);
      const fadeTime = Math.max(0.05, config.fadeOut);
      fade.gain.cancelScheduledValues(time);
      fade.gain.rampTo(0, fadeTime, time);
      for (const id of instrument.ids()) instrument.noteOff(id, { time: time + fadeTime, release: 0.05 });
    },

    /** @param {Partial<DroneConfig>} patch @param {number} [time] */
    update(patch, time = Tone.now()) {
      const prev = config;
      config = { ...config, ...patch };
      if (!instrument) return;
      if (config.volume !== prev.volume) level.volume.rampTo(toDb(config.volume), 0.08);
      if (config.timbre !== prev.timbre) instrument.setTimbre(config.timbre);
      if (playing) applyChord(time);
    },
  };
}

/** Linear 0…1 slider value → decibels (0 → effectively silent; -Infinity can't be ramped). */
function toDb(v) {
  return v <= 0.001 ? -80 : Tone.gainToDb(v);
}
