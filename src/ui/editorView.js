// @ts-check
/**
 * Routine editor (#/routines/<id>/edit).
 *
 * Every change is saved as you make it, straight into the store. The preview
 * re-checks the exercise on every change: it lists any problems in plain words,
 * the keys it will play, how long it takes, and shows the first key in notation.
 *
 * The form is built once per selected exercise and never rebuilt while you
 * type, so the keyboard and cursor stay put.
 */
import { h, section, segmented, stepper, toggle, textField, labelled } from './dom.js';
import { createNotation } from './notation.js';
import { normalizeExercise, validateExercise } from '../routine/exercise.js';
import { buildTimeline } from '../routine/sequence.js';
import { blankExercise, duplicateRoutine, moveItem, copyName } from '../routine/library.js';
import { patternToAbc, keySignatureFor } from '../notation/abc.js';
import { VOICINGS, REGISTERS } from '../theory/chords.js';
import { GROOVES } from '../routine/grooves.js';
import { SEVENTH_OPTIONS } from '../theory/tuning.js';
import { nameAtMidi, prettyNote } from '../theory/notes.js';
import { scoresToExercises, filesToBytes, importMessages } from '../import/importFile.js';

const NOTE_LENGTHS = [
  { value: 0.25, label: '♬ ¼ beat' },
  { value: 0.5, label: '♪ ½ beat' },
  { value: 1, label: '♩ 1 beat' },
  { value: 2, label: '𝅗𝅥 2 beats' },
];
const METERS = ['2/4', '3/4', '4/4', '5/4', '6/4'].map((m) => ({ value: m, label: m }));

/** 0 → "None", 1 → "1 beat", 1.5 → "1½ beats", 0.5 → "½ beat". @param {number} v */
function formatPickup(v) {
  if (!v) return 'None';
  const whole = Math.floor(v);
  const frac = { 0: '', 0.25: '¼', 0.5: '½', 0.75: '¾' }[Math.round((v - whole) * 4) / 4] ?? '';
  return `${whole || ''}${frac} beat${v > 1 ? 's' : ''}`;
}
const KEY_PRESETS = {
  'Circle of 4ths': 'Bb Eb Ab Db Gb B E A D G C F',
  'Circle of 5ths': 'C G D A E B Gb Db Ab Eb Bb F',
  'Flat keys': 'F Bb Eb Ab Db',
};

/**
 * @param {import('../store/store.js').Store} store
 * @param {{ getState: () => { routine: any }, unload: () => void }} player
 */
export function createEditorView(store, player) {
  /** @type {string | null} */
  let routineId = null;
  let selected = 0;

  const routine = () => store.get().routines.find((r) => r.id === routineId);
  /** @param {(r: any, s: any) => void} fn */
  const updateRoutine = (fn) =>
    store.update((s) => {
      const r = s.routines.find((x) => x.id === routineId);
      if (r) fn(r, s);
    });
  /** @param {(ex: any) => void} fn */
  const updateExercise = (fn) =>
    updateRoutine((r) => {
      if (r.exercises[selected]) fn(r.exercises[selected]);
    });

  // ── Routine header ──────────────────────────────────────────
  const nameField = textField({
    label: 'Routine name',
    value: '',
    onInput: (v) => updateRoutine((r) => (r.name = v)),
  });
  const practiceLink = h('a', { class: 'control link-button' }, '▶ Practice');
  const header = h(
    'section',
    { class: 'panel' },
    h('div', { class: 'player-head' }, h('a', { class: 'back-link', href: '#/routines' }, '‹ Routines'), h('h2', null, 'Edit routine')),
    nameField.el,
    h(
      'div',
      { class: 'button-row' },
      practiceLink,
      h('button', { type: 'button', class: 'control', onclick: duplicateThisRoutine }, '⧉ Duplicate'),
      h('button', { type: 'button', class: 'control danger', onclick: deleteThisRoutine }, '🗑 Delete'),
    ),
  );

  function duplicateThisRoutine() {
    let newId = '';
    store.update((s) => {
      const out = duplicateRoutine(s.routines, routineId);
      s.routines = out.routines;
      newId = out.id;
    });
    location.hash = `#/routines/${encodeURIComponent(newId)}/edit`;
  }

  function deleteThisRoutine() {
    const r = routine();
    if (!r || !confirm(`Delete “${r.name}”?\n\nThis can’t be undone. (Settings → Export backup keeps a copy.)`)) return;
    if (player.getState().routine?.id === routineId) player.unload();
    store.update((s) => {
      s.routines = s.routines.filter((x) => x.id !== routineId);
    });
    location.hash = '#/routines';
  }

  // ── Exercise list ───────────────────────────────────────────
  const exerciseList = h('div', { class: 'exercise-list' });
  const addExerciseBtn = h(
    'button',
    {
      type: 'button',
      class: 'control',
      onclick: () => {
        updateRoutine((r) => r.exercises.push(blankExercise(r.exercises.length + 1)));
        select(routine().exercises.length - 1);
      },
    },
    '+ Add exercise',
  );

  // Add exercises from MusicXML scores (one per file).
  const scoreInput = /** @type {HTMLInputElement} */ (
    h('input', {
      type: 'file',
      multiple: true,
      accept: '.musicxml,.xml,.mxl,application/vnd.recordare.musicxml+xml,application/vnd.recordare.musicxml,application/xml,text/xml',
      hidden: true,
      onchange: () => addFromScores(),
    })
  );
  const scoreButton = h('button', { type: 'button', class: 'control', onclick: () => scoreInput.click() }, '♪ From score…');
  const scoreMessage = h('div', { class: 'import-panel', hidden: true });

  /** @param {{ notes?: string[], warnings: string[] }} result */
  const scoreNotes = (result) =>
    importMessages(result).map(([heading, items]) =>
      h('div', { class: items === result.notes ? 'import-notes' : 'player-errors' }, h('div', null, heading), h('ul', null, ...items.map((t) => h('li', null, t)))),
    );

  async function addFromScores() {
    const files = scoreInput.files ? [...scoreInput.files] : [];
    scoreInput.value = '';
    if (!files.length) return;
    let result;
    try {
      result = await scoresToExercises(await filesToBytes(files));
    } catch (err) {
      scoreMessage.replaceChildren(h('div', { class: 'player-errors' }, err.message));
      scoreMessage.hidden = false;
      return;
    }
    const firstNew = routine().exercises.length;
    updateRoutine((r) => r.exercises.push(...result.exercises.map(({ _title, ...ex }) => ex)));
    const n = result.exercises.length;
    scoreMessage.replaceChildren(
      h('strong', null, `Added ${n} exercise${n === 1 ? '' : 's'} from ${files.length === 1 ? files[0].name : `${files.length} files`}.`),
      h('div', { class: 'hint' }, 'Now set how it moves through the keys, its range and the backing chord below.'),
      ...scoreNotes(result),
      h('div', { class: 'button-row' }, h('button', { type: 'button', class: 'control', onclick: () => (scoreMessage.hidden = true) }, 'OK')),
    );
    scoreMessage.hidden = false;
    select(firstNew);
  }

  const listPanel = section(
    'Exercises',
    exerciseList,
    h('div', { class: 'button-row' }, addExerciseBtn, scoreButton),
    scoreInput,
    scoreMessage,
  );

  function renderList() {
    const r = routine();
    if (!r) return;
    const n = r.exercises.length;
    exerciseList.replaceChildren(
      ...r.exercises.map((raw, i) => {
        const ex = normalizeExercise(raw);
        const ok = !validateExercise(ex).length;
        const iconBtn = (label, text, onclick, disabled = false) =>
          h('button', { type: 'button', class: 'icon-button', 'aria-label': label, title: label, onclick, disabled }, text);
        return h(
          'div',
          { class: `exercise-row${i === selected ? ' on' : ''}` },
          h(
            'button',
            { type: 'button', class: 'exercise-pick', onclick: () => select(i) },
            h('span', { class: 'routine-name' }, `${ok ? '' : '⚠︎ '}${ex.name || 'Untitled'}`),
            h('span', { class: 'routine-meta' }, `${prettyNote(ex.start)} · ${ex.pattern} · ${ex.reps}×`),
          ),
          iconBtn('Move up', '↑', () => moveExercise(i, -1), i === 0),
          iconBtn('Move down', '↓', () => moveExercise(i, 1), i === n - 1),
          iconBtn('Duplicate exercise', '⧉', () => duplicateExercise(i)),
          iconBtn('Delete exercise', '🗑', () => deleteExercise(i)),
        );
      }),
    );
    if (!n) exerciseList.append(h('p', { class: 'hint' }, 'No exercises yet.'));
  }

  function moveExercise(i, delta) {
    updateRoutine((r) => (r.exercises = moveItem(r.exercises, i, delta)));
    if (selected === i) select(i + delta);
    else if (selected === i + delta) select(i);
    else renderList();
  }

  function duplicateExercise(i) {
    updateRoutine((r) => {
      const copy = structuredClone(r.exercises[i]);
      copy.name = copyName(copy.name ?? 'Exercise', r.exercises.map((e) => e.name));
      r.exercises.splice(i + 1, 0, copy);
    });
    select(i + 1);
  }

  function deleteExercise(i) {
    const ex = routine()?.exercises[i];
    if (!ex || !confirm(`Delete the exercise “${ex.name ?? 'Untitled'}”?`)) return;
    updateRoutine((r) => r.exercises.splice(i, 1));
    select(Math.min(selected, (routine()?.exercises.length ?? 1) - 1));
  }

  // ── Preview ─────────────────────────────────────────────────
  const previewNotation = createNotation();
  const previewErrors = h('ul', { class: 'player-errors', role: 'alert' });
  const previewSummary = h('div', { class: 'preview-summary' });
  const previewPanel = section('Preview', previewErrors, previewSummary, previewNotation.el);

  function renderPreview() {
    const raw = routine()?.exercises[selected];
    previewPanel.hidden = !raw;
    if (!raw) return;
    const ex = normalizeExercise(raw);
    const errors = validateExercise(ex);
    previewErrors.hidden = !errors.length;
    previewErrors.replaceChildren(...errors.map((e) => h('li', null, e)));
    const t = errors.length ? null : buildTimeline(ex);
    previewNotation.el.hidden = !t?.steps.length;
    if (!t || !t.steps.length) {
      previewSummary.textContent = t ? 'No key fits inside the range.' : '';
      return;
    }
    const keyNames = t.steps.map((s) => prettyNote(nameAtMidi(keySignatureFor(s.keyName), s.startMidi)));
    const shown = keyNames.length > 14 ? [...keyNames.slice(0, 12), '…', keyNames.at(-1)] : keyNames;
    const seconds = Math.round((t.totalBeats * 60) / ex.tempo);
    previewSummary.replaceChildren(
      h('div', null, h('strong', null, `${t.steps.length} key${t.steps.length === 1 ? '' : 's'}: `), shown.join(' → ')),
      h(
        'div',
        { class: 'hint' },
        `About ${Math.floor(seconds / 60)} min ${seconds % 60} s at ♩ = ${ex.tempo}`,
        t.stoppedEarly ? ` · stops early at the range limit (asked for ${ex.reps})` : '',
      ),
    );
    const first = t.steps[0];
    const { abc, eventForNote } = patternToAbc({
      events: t.events,
      startMidi: first.startMidi,
      keyName: first.keyName,
      meter: ex.meter,
      keySignature: ex.keySignature,
      pickup: ex.pickup,
      barsPerLine: 2,
    });
    previewNotation.render(abc, eventForNote);
  }

  // ── Exercise form ───────────────────────────────────────────
  const formHolder = h('div', { class: 'editor-form' });

  /** Build the form for the selected exercise. */
  function renderForm() {
    const raw = routine()?.exercises[selected];
    if (!raw) {
      formHolder.replaceChildren();
      return;
    }
    const ex = normalizeExercise(raw);
    // Write one field; nested groups are created if a hand-written exercise lacks them.
    const set = (path, value) =>
      updateExercise((e) => {
        const [group, key] = path.split('.');
        if (key) e[group] = { ...(e[group] ?? {}), [key]: value };
        else e[group] = value;
      });
    const conditional = []; // rows that show/hide with other settings

    /** A segmented control that also writes to the store and re-syncs itself. */
    const choice = (label, path, options, value, columns, after) => {
      const c = segmented({
        label,
        columns,
        options,
        value,
        onChange: (v) => {
          set(path, v);
          c.set(v);
          after?.(v);
        },
      });
      return labelled(label, c.el);
    };
    const number = (label, path, value, min, max, step = 1, format = String) => {
      const c = stepper({
        label,
        value,
        min,
        max,
        step,
        format,
        onChange: (v) => {
          set(path, v);
          c.set(v);
        },
      });
      return labelled(label, c.el);
    };
    /** @param {HTMLElement} field @param {string} hint */
    const withHint = (field, hint) => {
      field.append(h('span', { class: 'hint' }, hint));
      return field;
    };
    const flag = (label, path, value) => {
      const c = toggle({
        label,
        value,
        onChange: (v) => {
          set(path, v);
          c.set(v);
        },
      });
      return c.el;
    };

    const keysField = textField({
      label: 'Keys, in order',
      value: ex.transpose.keys.join(' '),
      mono: true,
      placeholder: 'Bb Eb Ab Db …',
      hint: 'Pitch names (Bb, F#) go in the octave nearest the start note; add an octave (Eb3) to fix it.',
      onInput: (v) => set('transpose.keys', v.split(/[\s,]+/).filter(Boolean)),
    });
    const keysRow = h(
      'div',
      { class: 'subrow' },
      keysField.el,
      h(
        'div',
        { class: 'button-row' },
        ...Object.entries(KEY_PRESETS).map(([label, keys]) =>
          h(
            'button',
            {
              type: 'button',
              class: 'chip',
              onclick: () => {
                keysField.input.value = keys;
                set('transpose.keys', keys.split(' '));
              },
            },
            label,
          ),
        ),
      ),
    );
    const seventhRow = h(
      'div',
      { class: 'subrow' },
      choice(
        'Just seventh',
        'backing.seventh',
        Object.entries(SEVENTH_OPTIONS).map(([value, o]) => ({ value, label: o.label })),
        ex.backing.seventh,
        2,
      ),
    );

    const current = { rule: ex.transpose.rule, voicing: ex.backing.voicing, tuning: ex.backing.tuning };
    const syncConditional = () => {
      keysRow.hidden = current.rule !== 'list';
      seventhRow.hidden = !(current.voicing === 'dom7' && current.tuning === 'just');
    };

    formHolder.replaceChildren(
      section(
        'Exercise',
        textField({ label: 'Name', value: ex.name, onInput: (v) => set('name', v) }).el,
        h(
          'div',
          { class: 'field-grid' },
          textField({
            label: 'Start note',
            value: ex.start,
            short: true,
            mono: true,
            placeholder: 'Bb2',
            hint: 'First note, and the key’s tonic.',
            onInput: (v) => set('start', v.trim()),
          }).el,
        ),
        textField({
          label: 'Pattern',
          value: ex.pattern,
          multiline: true,
          mono: true,
          placeholder: '0 2 4 5 | 7 5 4 2 | 0:4',
          hint: 'Semitones above the start note. r = rest. :n = length in beats (0:4, r:2, 7:1/2). | is optional.',
          onInput: (v) => set('pattern', v),
        }).el,
        choice('Default note length', 'beat', NOTE_LENGTHS, ex.beat, 4),
        choice('Meter', 'meter', METERS, ex.meter, 5),
      ),
      section(
        'Timing',
        h(
          'div',
          { class: 'field-grid' },
          number('Tempo', 'tempo', ex.tempo, 30, 240, 2, (v) => `♩ = ${v}`),
          number('Count-in bars', 'countInBars', ex.countInBars, 0, 4),
          withHint(
            number('Pickup', 'pickup', ex.pickup, 0, 11.75, ex.beat < 0.5 ? 0.25 : 0.5, formatPickup),
            'Beats of the pattern played before beat 1, at the end of the count-in or rest bars.',
          ),
          number('Rest bars between keys', 'restBars', ex.restBars, 0, 4),
        ),
      ),
      section(
        'Keys',
        choice(
          'Transpose',
          'transpose.rule',
          [
            { value: 'down', label: 'Down ½ step' },
            { value: 'up', label: 'Up ½ step' },
            { value: 'list', label: 'Key list' },
          ],
          ex.transpose.rule,
          3,
          (v) => {
            current.rule = v;
            syncConditional();
          },
        ),
        keysRow,
        number('Repetitions (keys)', 'reps', ex.reps, 1, 48),
        h(
          'div',
          { class: 'field-grid' },
          textField({ label: 'Range floor', value: ex.range.floor, short: true, mono: true, placeholder: 'Bb0', onInput: (v) => set('range.floor', v.trim()) }).el,
          textField({ label: 'Range ceiling', value: ex.range.ceiling, short: true, mono: true, placeholder: 'F4', onInput: (v) => set('range.ceiling', v.trim()) }).el,
        ),
        choice(
          'At the range limit',
          'range.onLimit',
          [
            { value: 'stop', label: 'Stop' },
            { value: 'reverse', label: 'Turn around' },
          ],
          ex.range.onLimit,
          2,
        ),
        h('div', { class: 'row' }, flag('Key signature', 'keySignature', ex.keySignature)),
      ),
      section(
        'Backing chord',
        withHint(
          choice(
            'Style',
            'backing.style',
            [{ value: 'any', label: 'Player’s choice' }, ...GROOVES.map((g) => ({ value: g.value, label: g.label }))],
            ex.backing.style,
            3,
          ),
          'The player switches to this style when the exercise starts. You can still change it while practising.',
        ),
        choice(
          'Chord',
          'backing.voicing',
          Object.entries(VOICINGS).map(([value, v]) => ({ value, label: v.label })),
          ex.backing.voicing,
          5,
          (v) => {
            current.voicing = v;
            syncConditional();
          },
        ),
        choice(
          'Tuning',
          'backing.tuning',
          [
            { value: 'just', label: 'Just' },
            { value: 'equal', label: 'Equal' },
          ],
          ex.backing.tuning,
          2,
          (v) => {
            current.tuning = v;
            syncConditional();
          },
        ),
        seventhRow,
        choice('Chord register (from the start note)', 'backing.register', REGISTERS, ex.backing.register, 4),
        h('div', { class: 'row' }, flag('+ Octave', 'backing.octaveDouble', ex.backing.octaveDouble)),
      ),
    );
    syncConditional();
  }

  function select(i) {
    selected = Math.max(0, i);
    renderList();
    renderForm();
    renderPreview();
  }

  const el = h(
    'div',
    { class: 'screen editor-screen' },
    h('div', { class: 'editor-main' }, header, listPanel, previewPanel),
    h('div', { class: 'editor-side' }, formHolder),
  );

  // While shown, keep the list labels and preview in step with every edit.
  store.subscribe(() => {
    if (!routineId || !el.isConnected) return;
    if (!routine()) return;
    renderList();
    renderPreview();
  });

  return {
    el,
    /** @param {string} id */
    show(id) {
      const r = store.get().routines.find((x) => x.id === id);
      if (!r) {
        location.hash = '#/routines';
        return false;
      }
      if (routineId !== id) selected = 0;
      routineId = id;
      nameField.set(r.name);
      practiceLink.setAttribute('href', `#/routines/${encodeURIComponent(id)}`);
      select(Math.min(selected, Math.max(0, r.exercises.length - 1)));
      return true;
    },
  };
}
