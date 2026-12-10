// @ts-check
/**
 * Synthesized sustaining instrument used for drones and backing chords.
 *
 * Every instrument in this app implements the small `Instrument` interface
 * below, and the drone only talks to that interface. To use real samples
 * later, write instruments/sampler.js that implements the same methods
 * (Tone.Sampler can't glide, so its retune() can just restart the note)
 * and swap it in inside audio/drone.js.
 *
 * Voices are addressed by an id string ("R", "M3", "P5" …) rather than by
 * pitch. That lets the drone glide a voice to a new pitch when you change key
 * or tuning, instead of cutting it off and restarting it.
 */
import * as Tone from 'tone';

/**
 * @typedef {Object} Instrument
 * @property {Tone.ToneAudioNode} output  connect this to the rest of the chain
 * @property {(id: string, freq: number, opts?: { time?: number, attack?: number }) => void} noteOn
 * @property {(id: string, opts?: { time?: number, release?: number }) => void} noteOff
 * @property {(id: string, freq: number, opts?: { time?: number, glide?: number }) => void} retune
 * @property {(id: string) => boolean} has
 * @property {() => string[]} ids
 * @property {(name: string) => void} setTimbre
 * @property {() => void} dispose
 */

/**
 * Timbres. "Organ" uses whole-number partials with no detuning, so it beats
 * only when the *interval* is out of tune — best for hearing just intonation.
 * "Warm pad" is a gently detuned sawtooth through a low-pass filter: lusher,
 * but its built-in chorus blurs small tuning differences.
 */
export const TIMBRES = {
  organ: {
    label: 'Organ',
    oscillator: { type: 'custom', partials: [1, 0.5, 0.32, 0.18, 0.1, 0.05, 0.03] },
    filterHz: 5000,
    trimDb: -5, // the organ is brighter, so trim it to match the pad's loudness
  },
  pad: {
    label: 'Warm pad',
    oscillator: { type: 'fatsawtooth', count: 3, spread: 7 },
    filterHz: 1100,
    trimDb: 0,
  },
};

/** Level of each voice; several voices sum, and the master limiter catches peaks. */
const VOICE_DB = -6;

/**
 * @param {{ timbre?: keyof typeof TIMBRES }} [opts]
 * @returns {Instrument}
 */
export function createPadSynth({ timbre = 'organ' } = {}) {
  let current = TIMBRES[timbre] ?? TIMBRES.organ;
  const filter = new Tone.Filter({ frequency: current.filterHz, type: 'lowpass', rolloff: -12 });
  const output = new Tone.Gain(Tone.dbToGain(current.trimDb));
  filter.connect(output);

  /** @type {Map<string, Tone.Synth>} */
  const voices = new Map();

  function makeVoice() {
    return new Tone.Synth({
      // @ts-ignore Tone's option types don't model every oscillator variant
      oscillator: { ...current.oscillator },
      envelope: { attack: 0.3, decay: 0, sustain: 1, release: 0.5 },
      volume: VOICE_DB,
    }).connect(filter);
  }

  return {
    output,

    noteOn(id, freq, { time = Tone.now(), attack = 0.3 } = {}) {
      if (voices.has(id)) {
        this.retune(id, freq, { time });
        return;
      }
      const v = makeVoice();
      v.envelope.attack = Math.max(0.005, attack);
      v.triggerAttack(freq, time);
      voices.set(id, v);
    },

    noteOff(id, { time = Tone.now(), release = 0.5 } = {}) {
      const v = voices.get(id);
      if (!v) return;
      voices.delete(id);
      v.envelope.release = Math.max(0.005, release);
      v.triggerRelease(time);
      // Free the voice once it's silent. This is clean-up, not musical timing,
      // so a plain setTimeout is fine here.
      const ms = (time - Tone.now() + release + 0.2) * 1000;
      setTimeout(() => v.dispose(), Math.max(0, ms));
    },

    retune(id, freq, { time = Tone.now(), glide = 0.08 } = {}) {
      const v = voices.get(id);
      if (!v) return;
      if (glide > 0) v.frequency.rampTo(freq, glide, time);
      else v.frequency.setValueAtTime(freq, time);
    },

    has: (id) => voices.has(id),
    ids: () => [...voices.keys()],

    setTimbre(name) {
      const next = TIMBRES[name];
      if (!next || next === current) return;
      current = next;
      filter.frequency.rampTo(current.filterHz, 0.1);
      output.gain.rampTo(Tone.dbToGain(current.trimDb), 0.1);
      // @ts-ignore see above
      for (const v of voices.values()) v.oscillator.set({ ...current.oscillator });
    },

    dispose() {
      for (const v of voices.values()) v.dispose();
      voices.clear();
      filter.dispose();
      output.dispose();
    },
  };
}
