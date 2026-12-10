// @ts-check
/**
 * Metronome click: a short, woody sine blip. Higher and louder on the downbeat.
 * It only makes sounds when told to; the routine player schedules each click
 * on Tone.Transport.
 */
import * as Tone from 'tone';
import { getMasterInput } from './engine.js';

export function createMetronome() {
  /** @type {Tone.Synth | null} */
  let synth = null;
  /** @type {Tone.Volume | null} */
  let level = null;
  let volume = 0.7;

  function ensure() {
    if (synth) return;
    level = new Tone.Volume(toDb(volume)).connect(getMasterInput());
    synth = new Tone.Synth({
      oscillator: { type: 'sine' },
      envelope: { attack: 0.001, decay: 0.05, sustain: 0, release: 0.02 },
    }).connect(level);
  }

  return {
    /**
     * @param {number} time audio time from the Transport callback
     * @param {boolean} accent downbeat?
     */
    click(time, accent) {
      ensure();
      synth.triggerAttackRelease(accent ? 1760 : 1175, 0.03, time, accent ? 1 : 0.6);
    },

    /** @param {number} v 0…1 */
    setVolume(v) {
      volume = v;
      level?.volume.rampTo(toDb(v), 0.05);
    },
  };
}

function toDb(v) {
  return v <= 0.001 ? -80 : Tone.gainToDb(v);
}
