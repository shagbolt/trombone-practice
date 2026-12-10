// @ts-check
/**
 * The Drone screen: root, voicing, register, sound settings and a readout of
 * the chord tones. All state lives in the store; this view only renders it and
 * writes changes back. main.js forwards store changes to the drone itself.
 */
import { h, section, segmented, stepper, slider, toggle } from './dom.js';
import { FLAT_NAMES, parseNoteParts, prettyNote } from '../theory/notes.js';
import { VOICINGS, REGISTERS } from '../theory/chords.js';
import { TIMBRES } from '../audio/instruments/padSynth.js';
import { TUNINGS, SEVENTH_OPTIONS, formatCents } from '../theory/tuning.js';
import { unlockAudio } from '../audio/engine.js';
import { createPitchMeter } from './pitchMeter.js';

const ROOT_OCTAVES = { min: 0, max: 4 };

/**
 * @param {import('../store/store.js').Store} store
 * @param {ReturnType<typeof import('../audio/drone.js').createDrone>} drone
 * @param {{ onStart?: () => void }} [hooks] onStart runs just before the drone starts
 */
export function createDroneView(store, drone, { onStart } = {}) {
  const s0 = store.get();
  /** @param {(d: typeof s0.drone) => void} fn */
  const setDrone = (fn) => store.update((s) => fn(s.drone));

  const rootParts = () => parseNoteParts(store.get().drone.root);
  const pcName = () => rootParts().letter + rootParts().accidental;

  // ── Play / stop ─────────────────────────────────────────────
  const playBtn = h('button', { type: 'button', class: 'play-button', onclick: togglePlay });
  async function togglePlay() {
    if (drone.isPlaying()) {
      drone.stop();
    } else {
      await unlockAudio(); // must happen inside the tap (iOS)
      onStart?.();
      drone.start();
    }
    refreshPlay();
  }
  function refreshPlay() {
    const on = drone.isPlaying();
    playBtn.textContent = on ? '■  Stop drone' : '▶  Play drone';
    playBtn.classList.toggle('on', on);
    playBtn.setAttribute('aria-pressed', String(on));
  }

  // ── Root ────────────────────────────────────────────────────
  const pcControl = segmented({
    label: 'Root note',
    columns: 6,
    options: FLAT_NAMES.map((n) => ({ value: n, label: prettyNote(n) })),
    value: pcName(),
    onChange: (name) => setDrone((d) => (d.root = `${name}${rootParts().octave}`)),
  });
  const octControl = stepper({
    label: 'Root octave',
    ...ROOT_OCTAVES,
    value: rootParts().octave,
    format: (o) => prettyNote(`${pcName()}${o}`),
    onChange: (o) => setDrone((d) => (d.root = `${pcName()}${o}`)),
  });

  // ── Voicing ─────────────────────────────────────────────────
  const voicingControl = segmented({
    label: 'Voicing',
    columns: 5,
    options: Object.entries(VOICINGS).map(([value, v]) => ({ value, label: v.label })),
    value: s0.drone.voicing,
    onChange: (v) => setDrone((d) => (d.voicing = v)),
  });
  const doubleControl = toggle({
    label: '+ Octave',
    value: s0.drone.octaveDouble,
    onChange: (v) => setDrone((d) => (d.octaveDouble = v)),
  });

  // ── Register ────────────────────────────────────────────────
  const registerControl = segmented({
    label: 'Register',
    columns: 4,
    options: REGISTERS,
    value: s0.drone.register,
    onChange: (v) => setDrone((d) => (d.register = v)),
  });

  // ── Sound ───────────────────────────────────────────────────
  const volumeControl = slider({
    label: 'Volume',
    min: 0,
    max: 1,
    step: 0.01,
    value: s0.drone.volume,
    format: (v) => `${Math.round(v * 100)}%`,
    onChange: (v) => setDrone((d) => (d.volume = v)),
  });
  const secs = (v) => `${v.toFixed(1)} s`;
  const fadeInControl = slider({
    label: 'Fade in',
    min: 0,
    max: 10,
    step: 0.5,
    value: s0.drone.fadeIn,
    format: secs,
    onChange: (v) => setDrone((d) => (d.fadeIn = v)),
  });
  const fadeOutControl = slider({
    label: 'Fade out',
    min: 0,
    max: 10,
    step: 0.5,
    value: s0.drone.fadeOut,
    format: secs,
    onChange: (v) => setDrone((d) => (d.fadeOut = v)),
  });
  const timbreControl = segmented({
    label: 'Sound',
    columns: 2,
    options: Object.entries(TIMBRES).map(([value, t]) => ({ value, label: t.label })),
    value: s0.drone.timbre,
    onChange: (v) => setDrone((d) => (d.timbre = v)),
  });
  const tuningControl = segmented({
    label: 'Tuning',
    columns: 2,
    options: Object.entries(TUNINGS).map(([value, t]) => ({ value, label: t.label })),
    value: s0.drone.tuning,
    onChange: (v) => setDrone((d) => (d.tuning = v)),
  });
  const seventhControl = segmented({
    label: 'Just seventh',
    columns: 2,
    options: Object.entries(SEVENTH_OPTIONS).map(([value, o]) => ({ value, label: `m7 = ${o.label}` })),
    value: s0.drone.seventh,
    onChange: (v) => setDrone((d) => (d.seventh = v)),
  });
  // The seventh choice only matters for a just Dom 7 chord.
  const seventhRow = h('div', { class: 'subrow' }, seventhControl.el);
  const a4Control = stepper({
    label: 'A4 reference',
    min: 415,
    max: 466,
    value: s0.a4,
    format: (v) => `A4 = ${v} Hz`,
    onChange: (v) => store.update((s) => (s.a4 = v)),
  });

  const meter = createPitchMeter(store, drone);

  // ── Chord readout ───────────────────────────────────────────
  const readout = h('div', { class: 'chord-readout', 'aria-live': 'polite' });
  function refreshReadout() {
    const just = store.get().drone.tuning === 'just';
    readout.replaceChildren(
      ...drone.getChord().map((t) =>
        h(
          'div',
          { class: 'tone' },
          h('div', { class: 'tone-label' }, t.label),
          h('div', { class: 'tone-name' }, prettyNote(t.name)),
          // In just mode, show how far each tone sits from equal temperament.
          h('div', { class: 'tone-cents', title: 'Deviation from equal temperament' }, just ? formatCents(t.cents) : 'ET'),
          h('div', { class: 'tone-freq' }, `${t.freq.toFixed(2)} Hz`),
        ),
      ),
    );
  }

  const el = h(
    'div',
    { class: 'screen drone-screen' },
    h(
      'div',
      { class: 'drone-main' },
      playBtn,
      h('div', { class: 'panel' }, h('h2', null, 'Chord'), readout),
      meter.el,
    ),
    h(
      'div',
      { class: 'drone-controls' },
      section('Root', pcControl.el, h('div', { class: 'row' }, h('span', { class: 'row-label' }, 'Octave'), octControl.el)),
      section('Voicing', voicingControl.el, h('div', { class: 'row' }, doubleControl.el)),
      section('Register', registerControl.el),
      section('Sound', timbreControl.el, volumeControl.el, fadeInControl.el, fadeOutControl.el),
      section('Tuning', tuningControl.el, seventhRow, h('div', { class: 'row' }, a4Control.el)),
    ),
  );

  /** Sync every control with the store. */
  function render() {
    const s = store.get();
    pcControl.set(pcName());
    octControl.set(rootParts().octave);
    voicingControl.set(s.drone.voicing);
    doubleControl.set(s.drone.octaveDouble);
    registerControl.set(s.drone.register);
    timbreControl.set(s.drone.timbre);
    volumeControl.set(s.drone.volume);
    fadeInControl.set(s.drone.fadeIn);
    fadeOutControl.set(s.drone.fadeOut);
    a4Control.set(s.a4);
    tuningControl.set(s.drone.tuning);
    seventhControl.set(s.drone.seventh);
    seventhRow.hidden = !(s.drone.tuning === 'just' && s.drone.voicing === 'dom7');
    refreshReadout();
    refreshPlay();
  }
  render();
  store.subscribe(render);

  return {
    el,
    togglePlay,
    /** Re-read the drone's play state (e.g. after the routine player stopped it). */
    refresh: refreshPlay,
    /** Leaving the screen: close the mic. The drone keeps playing. */
    hide: () => meter.stop(),
  };
}
