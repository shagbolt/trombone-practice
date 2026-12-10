// @ts-check
/**
 * Plays one routine, exercise by exercise, on Tone.Transport.
 *
 * Timing: every click, chord change and note is scheduled on the Transport
 * in ticks (fractions of a beat), never with setTimeout. Because positions
 * are in beats, changing the tempo mid-exercise just works.
 *
 * UI updates (highlighting, "Rep 3 of 12") are fired via Tone.Draw, which
 * runs them in step with the audio on the next animation frame.
 *
 * Events for the screen, via on((type, detail) => …):
 *   'load'   new exercise loaded (or failed validation: see getState().errors)
 *   'state'  playing / paused / ready / finished changed
 *   'step'   a new key is up (the chord has changed; notation should follow)
 *   'note'   { stepIndex, eventIndex } the note to highlight (−1 = none)
 *   'beat'   { beat, beatInBar, countIn, countInLeft }
 *   'tempo'  tempo changed
 *
 * Backing: either a sustained chord (a second drone) or a rhythm-section
 * groove (audio/band.js playing routine/grooves.js). Both follow the same
 * chord changes; the drone is muted while a groove plays. The groove is
 * worked out one beat at a time, so changing the style, instruments or chord
 * octave takes effect on the next beat.
 */
import * as Tone from 'tone';
import { unlockAudio } from './engine.js';
import { createDrone } from './drone.js';
import { createMetronome } from './metronome.js';
import { createBand } from './band.js';
import { grooveBeat } from '../routine/grooves.js';
import { buildChord } from '../theory/chords.js';
import { normalizeExercise, validateExercise } from '../routine/exercise.js';
import { buildTimeline } from '../routine/sequence.js';
import { patternBeats } from '../theory/pattern.js';
import { nameAtMidi } from '../theory/notes.js';
import { keySignatureFor } from '../notation/abc.js';

export const TEMPO_LIMITS = { min: 30, max: 240 };

/** @param {import('../store/store.js').Store} store */
export function createRoutinePlayer(store) {
  const transport = Tone.getTransport();
  const metronome = createMetronome();
  const band = createBand();
  // The backing chord is a second drone with its own fades and volume.
  const backing = createDrone({
    root: 'Bb2',
    voicing: 'major',
    octaveDouble: false,
    register: 0,
    a4: 440,
    volume: 0.5,
    fadeIn: 0.4,
    fadeOut: 0.8,
    timbre: 'organ',
  });

  /** @type {{ id: string, name: string, exercises: any[] } | null} */
  let routine = null;
  let exIndex = 0;
  /** @type {import('../routine/exercise.js').Exercise | null} */
  let exercise = null;
  /** @type {import('../routine/sequence.js').Timeline | null} */
  let timeline = null;
  /** @type {string[]} */
  let errors = [];
  /** @type {'idle' | 'ready' | 'playing' | 'paused' | 'finished'} */
  let status = 'idle';
  let stepIndex = 0;
  let tempo = 72;

  /** @type {Set<(type: string, detail?: any) => void>} */
  const listeners = new Set();
  const emit = (type, detail) => listeners.forEach((fn) => fn(type, detail));
  /** Run a UI callback in sync with the audio at `time`. */
  const draw = (time, fn) => Tone.getDraw().schedule(fn, time);
  const ticks = (beats) => Math.round(beats * transport.PPQ);
  const at = (beats) => `${ticks(beats)}i`;

  /** Backing-chord settings for one key of the current exercise. */
  function chordConfig(i) {
    const s = store.get();
    const step = timeline.steps[i];
    const b = exercise.backing;
    return {
      root: nameAtMidi(keySignatureFor(step.keyName), step.startMidi),
      voicing: b.voicing,
      octaveDouble: b.octaveDouble,
      register: b.register + (s.player.chordOctave ?? 0),
      tuning: b.tuning,
      seventh: b.seventh,
      a4: s.a4,
      // The drone is silent while a groove plays (it still tracks the chord).
      volume: s.player.backingStyle === 'drone' ? s.player.backingVolume : 0,
      timbre: s.drone.timbre,
    };
  }

  /** Which key's chord is sounding at a beat. @param {number} beat */
  function stepAt(beat) {
    let idx = 0;
    for (const ch of timeline.chordChanges) if (ch.beat <= beat + 1e-9) idx = ch.stepIndex;
    return idx;
  }

  /**
   * Play the groove for one beat (not during the count-in).
   * @param {number} beat
   * @param {number} time
   */
  function playGroove(beat, time) {
    const s = store.get();
    const style = s.player.backingStyle;
    if (!style || style === 'drone') return;
    const t = timeline;
    const idx = stepAt(beat);
    const next = stepAt(beat + 1);
    const chord = buildChord(chordConfig(idx)).map((x) => x.freq);
    const hits = grooveBeat(style, {
      beatInBar: beat % t.beatsPerBar,
      beatsPerBar: t.beatsPerBar,
      beatIndex: beat - t.countInBeats,
      chord,
      nextRoot: next !== idx ? buildChord(chordConfig(next))[0].freq : null,
    });
    band.play(hits, time, 60 / transport.bpm.value, s.player.band);
  }

  /** Put the whole exercise on the Transport. */
  function schedule() {
    transport.cancel(0);
    const t = timeline;
    const patternLen = patternBeats(t.events);

    for (const c of t.clicks) {
      transport.schedule((time) => {
        // Count-in clicks always sound; the rest follow the metronome switch.
        if (c.countIn || store.get().player.metronome) metronome.click(time, c.accent);
        if (!c.countIn) playGroove(c.beat, time);
        draw(time, () =>
          emit('beat', {
            beat: c.beat,
            beatInBar: c.beat % t.beatsPerBar,
            countIn: c.countIn,
            countInLeft: c.countIn ? t.countInBeats - c.beat : 0,
          }),
        );
      }, at(c.beat));
    }

    for (const ch of t.chordChanges) {
      transport.schedule((time) => {
        stepIndex = ch.stepIndex;
        backing.update(chordConfig(ch.stepIndex), time);
        draw(time, () => emit('step', { stepIndex: ch.stepIndex }));
      }, at(ch.beat));
    }

    for (const n of t.notes) {
      transport.schedule((time) => draw(time, () => emit('note', n)), at(n.beat));
    }
    // Clear the highlight when each pattern ends.
    t.stepStarts.forEach((start, i) => {
      transport.schedule((time) => draw(time, () => emit('note', { stepIndex: i, eventIndex: -1 })), at(start + patternLen));
    });

    transport.schedule((time) => {
      backing.stop(time);
      band.silence(time);
      draw(time, finishExercise);
    }, at(t.totalBeats));
  }

  function resetTransport() {
    transport.stop();
    transport.ticks = 0;
    stepIndex = 0;
  }

  function finishExercise() {
    if (routine && exIndex + 1 < routine.exercises.length) {
      load(routine, exIndex + 1);
      play(); // carry straight on; the next count-in gives you a moment
    } else {
      resetTransport();
      setStatus('finished');
    }
  }

  function setStatus(s) {
    status = s;
    emit('state');
  }

  /**
   * Load one exercise of a routine (stops anything playing).
   * @param {{ id: string, name: string, exercises: any[] }} r
   * @param {number} [index=0]
   */
  function load(r, index = 0) {
    if (status === 'playing') backing.stop();
    band.silence();
    transport.cancel(0);
    resetTransport();
    routine = r;
    exIndex = Math.max(0, Math.min(index, r.exercises.length - 1));
    exercise = normalizeExercise(r.exercises[exIndex] ?? {});
    errors = r.exercises.length ? validateExercise(exercise) : ['This routine has no exercises yet.'];
    timeline = errors.length ? null : buildTimeline(exercise);
    if (timeline && !timeline.steps.length) {
      errors = ['No key fits inside the range floor and ceiling.'];
      timeline = null;
    }
    tempo = exercise.tempo;
    transport.bpm.value = tempo;
    // An exercise with its own backing style switches the player to it.
    const style = exercise.backing.style;
    if (style && style !== 'any' && store.get().player.backingStyle !== style) {
      store.update((s) => (s.player.backingStyle = style));
    }
    if (timeline) {
      transport.timeSignature = timeline.beatsPerBar;
      schedule();
      backing.update(chordConfig(0));
    }
    status = timeline ? 'ready' : 'idle';
    emit('load');
    emit('step', { stepIndex: 0 });
  }

  /** Start or resume. Call from a tap. */
  async function play() {
    if (!timeline || status === 'playing') return;
    await unlockAudio();
    if (status === 'finished') resetTransport();
    backing.update(chordConfig(stepIndex));
    backing.start();
    transport.start('+0.05');
    setStatus('playing');
  }

  function pause() {
    if (status !== 'playing') return;
    transport.pause();
    backing.stop();
    band.silence();
    setStatus('paused');
  }

  /** Jump to the first key of the exercise (keeps playing if it was). */
  function restart() {
    if (!timeline) return;
    const wasPlaying = status === 'playing';
    if (wasPlaying) backing.stop();
    band.silence();
    resetTransport();
    status = 'ready';
    backing.update(chordConfig(0));
    emit('step', { stepIndex: 0 });
    emit('note', { stepIndex: 0, eventIndex: -1 });
    if (wasPlaying) play();
    else emit('state');
  }

  /**
   * Skip to the key after the one shown (during the rest bars, the one shown
   * is already the upcoming key). After the last key, go to the next exercise.
   */
  function nextKey() {
    if (!timeline) return;
    const target = stepIndex + 1;
    if (target >= timeline.steps.length) {
      nextExercise();
      return;
    }
    stepIndex = target;
    // Land one tick early so the first note's event still fires.
    transport.ticks = Math.max(0, ticks(timeline.stepStarts[target]) - 1);
    backing.update(chordConfig(target));
    emit('step', { stepIndex: target });
    emit('note', { stepIndex: target, eventIndex: -1 });
    if (status === 'finished') setStatus('paused');
  }

  function nextExercise() {
    if (!routine || exIndex + 1 >= routine.exercises.length) return;
    const wasPlaying = status === 'playing';
    load(routine, exIndex + 1);
    if (wasPlaying) play();
  }

  function prevExercise() {
    if (!routine || exIndex === 0) return;
    const wasPlaying = status === 'playing';
    load(routine, exIndex - 1);
    if (wasPlaying) play();
  }

  /** @param {number} bpm */
  function setTempo(bpm) {
    tempo = Math.max(TEMPO_LIMITS.min, Math.min(TEMPO_LIMITS.max, Math.round(bpm)));
    transport.bpm.value = tempo;
    emit('tempo');
  }

  /** Stop completely and forget the routine (e.g. when it's deleted). */
  function unload() {
    if (status === 'playing') backing.stop();
    band.silence();
    transport.cancel(0);
    resetTransport();
    routine = exercise = timeline = null;
    status = 'idle';
  }

  // Follow settings changes (A4, sound, volumes) while loaded.
  store.subscribe((s) => {
    metronome.setVolume(s.player.clickVolume);
    band.setVolume(s.player.backingVolume);
    band.setMix(s.player.mix);
    if (timeline) backing.update(chordConfig(stepIndex));
  });
  metronome.setVolume(store.get().player.clickVolume);
  band.setVolume(store.get().player.backingVolume);
  band.setMix(store.get().player.mix);

  return {
    load,
    play,
    pause,
    restart,
    nextKey,
    nextExercise,
    prevExercise,
    setTempo,
    unload,
    /** The backing chord for the current key (the pitch meter's targets). */
    getChord: () => backing.getChord(),
    getState: () => ({ status, routine, exIndex, exercise, errors, timeline, stepIndex, tempo }),
    /** @param {(type: string, detail?: any) => void} fn */
    on(fn) {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
  };
}
