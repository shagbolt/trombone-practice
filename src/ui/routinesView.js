// @ts-check
/**
 * The Routines screen: the list of routines (#/routines), the player for one
 * routine (#/routines/<id>) and its editor (#/routines/<id>/edit).
 */
import { h, section, stepper, slider, toggle } from './dom.js';
import { createNotation } from './notation.js';
import { createPitchMeter } from './pitchMeter.js';
import { patternToAbc } from '../notation/abc.js';
import { TEMPO_LIMITS } from '../audio/routinePlayer.js';
import { prettyNote } from '../theory/notes.js';
import { createEditorView } from './editorView.js';
import { createRoutine, moveItem } from '../routine/library.js';

/**
 * @param {import('../store/store.js').Store} store
 * @param {ReturnType<typeof import('../audio/routinePlayer.js').createRoutinePlayer>} player
 */
export function createRoutinesView(store, player) {
  // ── List ────────────────────────────────────────────────────
  const list = h('div', { class: 'routine-list' });
  function renderList() {
    const routines = store.get().routines;
    const move = (i, delta) => store.update((s) => (s.routines = moveItem(s.routines, i, delta)));
    list.replaceChildren(
      ...routines.map((r, i) => {
        const href = `#/routines/${encodeURIComponent(r.id)}`;
        return h(
          'div',
          { class: 'routine-row' },
          h(
            'a',
            { class: 'routine-card', href },
            h('span', { class: 'routine-name' }, r.name || 'Untitled'),
            h('span', { class: 'routine-meta' }, r.exercises.map((e) => e.name).join(' · ') || 'No exercises'),
          ),
          h('a', { class: 'icon-button', href: `${href}/edit`, 'aria-label': `Edit ${r.name}`, title: 'Edit' }, '✎'),
          h('button', { type: 'button', class: 'icon-button', 'aria-label': 'Move up', title: 'Move up', disabled: i === 0, onclick: () => move(i, -1) }, '↑'),
          h('button', { type: 'button', class: 'icon-button', 'aria-label': 'Move down', title: 'Move down', disabled: i === routines.length - 1, onclick: () => move(i, 1) }, '↓'),
        );
      }),
    );
    if (!routines.length) list.append(h('p', { class: 'hint' }, 'No routines yet. Create one, or restore the starters in Settings.'));
  }
  function newRoutine() {
    let id = '';
    store.update((s) => {
      const out = createRoutine(s.routines);
      s.routines = out.routines;
      id = out.id;
    });
    location.hash = `#/routines/${encodeURIComponent(id)}/edit`;
  }
  const listScreen = h(
    'div',
    { class: 'screen' },
    h(
      'section',
      { class: 'panel' },
      h('div', { class: 'meter-head' }, h('h2', null, 'Routines'), h('button', { type: 'button', class: 'mic-button', onclick: newRoutine }, '+ New routine')),
      list,
      h('p', { class: 'hint' }, 'Tap a routine to practise it, ✎ to edit it. Back up or import routines in Settings.'),
    ),
  );
  const editor = createEditorView(store, player);

  // ── Player ──────────────────────────────────────────────────
  const title = h('h2', { class: 'player-title' });
  const exLabel = h('div', { class: 'exercise-label' });
  const prevEx = h('button', { type: 'button', class: 'step', 'aria-label': 'Previous exercise', onclick: () => player.prevExercise() }, '‹');
  const nextEx = h('button', { type: 'button', class: 'step', 'aria-label': 'Next exercise', onclick: () => player.nextExercise() }, '›');
  const status = h('div', { class: 'player-status', 'aria-live': 'polite' });
  const substatus = h('div', { class: 'player-substatus' });
  const beatDots = h('div', { class: 'beat-dots', 'aria-hidden': 'true' });
  const errorBox = h('ul', { class: 'player-errors', role: 'alert', hidden: true });
  const notation = createNotation();

  const playBtn = h('button', { type: 'button', class: 'play-button', onclick: () => togglePlay() });
  const restartBtn = h('button', { type: 'button', class: 'control', onclick: () => player.restart() }, '⟲ Restart');
  const nextKeyBtn = h('button', { type: 'button', class: 'control', onclick: () => player.nextKey() }, 'Next key ⏭');

  const tempoControl = stepper({
    label: 'Tempo',
    ...TEMPO_LIMITS,
    step: 2,
    value: 72,
    format: (v) => `♩ = ${v}`,
    onChange: (v) => player.setTempo(v),
  });
  const metronomeToggle = toggle({
    label: 'Metronome',
    value: store.get().player.metronome,
    onChange: (v) => store.update((s) => (s.player.metronome = v)),
  });
  const backingVolume = slider({
    label: 'Chord',
    min: 0,
    max: 1,
    step: 0.01,
    value: store.get().player.backingVolume,
    format: (v) => `${Math.round(v * 100)}%`,
    onChange: (v) => store.update((s) => (s.player.backingVolume = v)),
  });
  const clickVolume = slider({
    label: 'Click',
    min: 0,
    max: 1,
    step: 0.01,
    value: store.get().player.clickVolume,
    format: (v) => `${Math.round(v * 100)}%`,
    onChange: (v) => store.update((s) => (s.player.clickVolume = v)),
  });
  const meter = createPitchMeter(store, player);

  const playerScreen = h(
    'div',
    { class: 'screen player-screen' },
    h(
      'div',
      { class: 'player-main' },
      h(
        'section',
        { class: 'panel' },
        h('div', { class: 'player-head' }, h('a', { class: 'back-link', href: '#/routines' }, '‹ Routines'), title),
        h('div', { class: 'exercise-nav' }, prevEx, exLabel, nextEx),
        h('div', { class: 'status-row' }, h('div', null, status, substatus), beatDots),
        errorBox,
        notation.el,
      ),
      h('div', { class: 'transport' }, restartBtn, playBtn, nextKeyBtn),
    ),
    h(
      'div',
      { class: 'player-side' },
      section('Playback', h('div', { class: 'row' }, tempoControl.el, metronomeToggle.el), backingVolume.el, clickVolume.el),
      meter.el,
    ),
  );

  function togglePlay() {
    if (player.getState().status === 'playing') player.pause();
    else player.play();
  }

  // ── Player event handling ───────────────────────────────────
  function renderKey() {
    const { timeline, exercise, stepIndex } = player.getState();
    if (!timeline) return;
    const step = timeline.steps[stepIndex];
    const { abc, eventForNote } = patternToAbc({
      events: timeline.events,
      startMidi: step.startMidi,
      keyName: step.keyName,
      meter: exercise.meter,
      keySignature: exercise.keySignature,
      pickup: exercise.pickup,
      barsPerLine: 2, // big notes for the music stand
    });
    notation.render(abc, eventForNote);
    status.textContent = `Rep ${stepIndex + 1} of ${timeline.steps.length} — key of ${prettyNote(step.keyName)}`;
  }

  function renderState() {
    const st = player.getState();
    const { routine, exIndex, exercise, errors, timeline } = st;
    if (!routine) return;
    title.textContent = routine.name;
    exLabel.textContent = `${exIndex + 1} / ${routine.exercises.length} · ${exercise?.name ?? ''}`;
    /** @type {HTMLButtonElement} */ (prevEx).disabled = exIndex === 0;
    /** @type {HTMLButtonElement} */ (nextEx).disabled = exIndex + 1 >= routine.exercises.length;

    errorBox.hidden = !errors.length;
    errorBox.replaceChildren(...errors.map((e) => h('li', null, e)));
    notation.el.hidden = !timeline;

    const playing = st.status === 'playing';
    playBtn.textContent = playing ? '❚❚  Pause' : st.status === 'finished' ? '▶  Play again' : '▶  Play';
    playBtn.classList.toggle('on', playing);
    for (const b of [playBtn, restartBtn, nextKeyBtn]) /** @type {HTMLButtonElement} */ (b).disabled = !timeline;

    if (st.status === 'finished') {
      status.textContent = 'Routine complete';
      substatus.textContent = 'Nice work.';
    } else if (timeline) {
      substatus.textContent = st.status === 'paused' ? 'Paused' : timeline.stoppedEarly ? `Stops at the range limit after ${timeline.steps.length} keys` : '';
    } else {
      status.textContent = 'This exercise can’t play yet';
      substatus.textContent = '';
    }
    tempoControl.set(st.tempo);
    renderDots(-1);
  }

  function renderDots(active) {
    const n = player.getState().timeline?.beatsPerBar ?? 0;
    if (beatDots.childElementCount !== n) {
      beatDots.replaceChildren(...Array.from({ length: n }, () => h('span', { class: 'dot' })));
    }
    [...beatDots.children].forEach((d, i) => d.classList.toggle('on', i === active));
  }

  player.on((type, detail) => {
    switch (type) {
      case 'load':
        renderKey();
        renderState();
        break;
      case 'state':
      case 'tempo':
        renderState();
        break;
      case 'step':
        renderKey();
        break;
      case 'note':
        notation.highlight(detail.eventIndex);
        break;
      case 'beat':
        renderDots(detail.beatInBar);
        if (detail.countIn) substatus.textContent = `Count-in … ${detail.countInLeft}`;
        else if (substatus.textContent.startsWith('Count-in')) substatus.textContent = '';
        break;
    }
  });

  // ── Wiring ──────────────────────────────────────────────────
  const el = h('div', { class: 'routines-root' });
  /** @type {string | null} */
  let shownId = null;

  /**
   * Show the list (no id), a routine's player, or its editor (sub = 'edit').
   * @param {string | null} id
   * @param {string | null} [sub]
   */
  function show(id, sub = null) {
    if (!id) {
      renderList();
      el.replaceChildren(listScreen);
      return;
    }
    if (sub === 'edit') {
      player.pause();
      if (editor.show(id)) el.replaceChildren(editor.el);
      return;
    }
    const routine = store.get().routines.find((r) => r.id === id);
    if (!routine) {
      location.hash = '#/routines';
      return;
    }
    // Reload only if it's a different routine or it was edited since loading,
    // so popping over to the Drone screen doesn't lose your place.
    const loaded = player.getState().routine;
    if (shownId !== id || !loaded || JSON.stringify(loaded) !== JSON.stringify(routine)) player.load(routine, 0);
    shownId = id;
    el.replaceChildren(playerScreen);
  }

  store.subscribe((s) => {
    renderList();
    metronomeToggle.set(s.player.metronome);
    backingVolume.set(s.player.backingVolume);
    clickVolume.set(s.player.clickVolume);
  });

  return {
    el,
    show,
    /** Leaving the screen: pause playback and close the mic. */
    hide() {
      player.pause();
      meter.stop();
    },
    togglePlay,
  };
}
