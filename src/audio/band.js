// @ts-check
/**
 * The rhythm section's sounds: synthesized bass, electric piano and drums.
 *
 *     bass · piano · drums  →  band volume  →  master (engine.js)
 *
 * It only makes sounds when told to: the routine player calls play() once
 * per beat with that beat's hits from routine/grooves.js and their exact
 * audio time. Like the drone, every sound is synthesized here, so swapping
 * in samples later means changing only this file.
 */
import * as Tone from 'tone';
import { getMasterInput } from './engine.js';
import { PART_GROUP } from '../routine/grooves.js';

/** @typedef {{ bass: boolean, piano: boolean, drums: boolean }} BandMix */

export function createBand() {
  /** @type {ReturnType<typeof build> | null} */
  let kit = null;
  let volume = 0.5;

  /** Build the instruments on first use (they need the AudioContext). */
  function build() {
    const out = new Tone.Volume(toDb(volume)).connect(getMasterInput());
    // Bass: a round triangle with a plucky low-pass envelope.
    const bass = new Tone.MonoSynth({
      oscillator: { type: 'triangle' },
      filter: { type: 'lowpass', Q: 1, rolloff: -24 },
      envelope: { attack: 0.005, decay: 0.25, sustain: 0.55, release: 0.12 },
      filterEnvelope: { attack: 0.003, decay: 0.18, sustain: 0.35, release: 0.2, baseFrequency: 160, octaves: 2.6 },
      volume: -4,
    }).connect(out);
    // Piano: an FM "electric piano" (bell-like attack, decaying tone).
    const piano = new Tone.PolySynth(Tone.FMSynth, {
      harmonicity: 3,
      modulationIndex: 1.6,
      oscillator: { type: 'sine' },
      envelope: { attack: 0.004, decay: 1.4, sustain: 0.12, release: 0.6 },
      modulation: { type: 'sine' },
      modulationEnvelope: { attack: 0.002, decay: 0.35, sustain: 0, release: 0.2 },
      volume: -17,
    }).connect(out);
    piano.maxPolyphony = 24;

    const kick = new Tone.MembraneSynth({
      pitchDecay: 0.04,
      octaves: 6,
      envelope: { attack: 0.001, decay: 0.32, sustain: 0, release: 0.05 },
      volume: -4,
    }).connect(out);
    const snareFilter = new Tone.Filter(1800, 'bandpass').connect(out);
    const snare = new Tone.NoiseSynth({
      noise: { type: 'white' },
      envelope: { attack: 0.001, decay: 0.16, sustain: 0 },
      volume: -10,
    }).connect(snareFilter);
    const hatFilter = new Tone.Filter(7000, 'highpass').connect(out);
    const hat = new Tone.NoiseSynth({
      noise: { type: 'white' },
      envelope: { attack: 0.001, decay: 0.045, sustain: 0 },
      volume: -16,
    }).connect(hatFilter);
    const ride = new Tone.MetalSynth({
      envelope: { attack: 0.001, decay: 0.9, release: 0.3 },
      harmonicity: 5.1,
      modulationIndex: 20,
      resonance: 5000,
      octaves: 1,
      volume: -30,
    }).connect(out);
    const rim = new Tone.MembraneSynth({
      pitchDecay: 0.005,
      octaves: 2,
      envelope: { attack: 0.001, decay: 0.05, sustain: 0 },
      volume: -12,
    }).connect(out);
    return { out, bass, piano, kick, snare, hat, ride, rim };
  }

  const ensure = () => (kit ??= build());

  // Monophonic drum voices can't start twice at the same instant.
  /** @type {Record<string, number>} */
  const lastStart = {};
  const startTime = (part, t) => {
    const prev = lastStart[part] ?? 0;
    const time = t <= prev ? prev + 0.001 : t;
    lastStart[part] = time;
    return time;
  };

  return {
    /**
     * Play one beat's hits.
     * @param {import('../routine/grooves.js').Hit[]} hits
     * @param {number} time audio time of the beat
     * @param {number} secondsPerBeat
     * @param {BandMix} mix which instruments are switched on
     */
    play(hits, time, secondsPerBeat, mix) {
      const k = ensure();
      for (const x of hits) {
        if (!mix[PART_GROUP[x.part]]) continue;
        const t = startTime(x.part, time + x.at * secondsPerBeat);
        const dur = Math.max(0.05, x.dur * secondsPerBeat);
        switch (x.part) {
          case 'bass':
            k.bass.triggerAttackRelease(x.freqs[0], dur * 0.95, t, x.vel);
            break;
          case 'piano':
            k.piano.triggerAttackRelease(x.freqs, dur, t, x.vel);
            break;
          case 'kick':
            k.kick.triggerAttackRelease(50, 0.2, t, x.vel);
            break;
          case 'snare':
            k.snare.triggerAttackRelease(0.15, t, x.vel);
            break;
          case 'hat':
            k.hat.triggerAttackRelease(0.04, t, x.vel);
            break;
          case 'ride':
            k.ride.triggerAttackRelease(330, 0.5, t, x.vel);
            break;
          case 'rim':
            k.rim.triggerAttackRelease(420, 0.05, t, x.vel);
            break;
          default:
            break;
        }
      }
    },

    /** Cut ringing notes (pause, restart). @param {number} [time] */
    silence(time) {
      if (!kit) return;
      const t = time ?? Tone.now();
      kit.piano.releaseAll(t);
      kit.bass.triggerRelease(t);
    },

    /** @param {number} v 0…1 (the player's Chord slider) */
    setVolume(v) {
      volume = v;
      kit?.out.volume.rampTo(toDb(v), 0.05);
    },
  };
}

function toDb(v) {
  return v <= 0.001 ? -80 : Tone.gainToDb(v);
}
