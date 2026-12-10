// @ts-check
/**
 * Settings (#/settings): backup and import, starter routines, screen and
 * appearance options, and a full reset.
 */
import { h, section, segmented, toggle, labelled } from './dom.js';
import { makeBackup, backupFilename } from '../store/backup.js';
import { readImportFiles, filesToBytes, importMessages, IMPORT_ACCEPT } from '../import/importFile.js';
import { DEFAULT_SETTINGS } from '../store/store.js';
import { withUniqueIds, restoreStarters } from '../routine/library.js';
import { isWakeLockSupported } from '../platform/wakeLock.js';

/**
 * @param {import('../store/store.js').Store} store
 * @param {{ unload: () => void }} player
 */
export function createSettingsView(store, player) {
  // ── Backup ──────────────────────────────────────────────────
  const message = h('p', { class: 'settings-message', role: 'status', hidden: true });
  const say = (text, isError = false) => {
    message.textContent = text;
    message.classList.toggle('error', isError);
    message.hidden = false;
  };

  function exportBackup() {
    store.flush();
    const json = JSON.stringify(makeBackup(store.get()), null, 2);
    const url = URL.createObjectURL(new Blob([json], { type: 'application/json' }));
    const a = h('a', { href: url, download: backupFilename() });
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 10_000);
    say(`Saved ${backupFilename()}. On iPad it goes to Downloads in the Files app.`);
  }

  const fileInput = /** @type {HTMLInputElement} */ (
    h('input', { type: 'file', accept: IMPORT_ACCEPT, multiple: true, hidden: true, onchange: () => readFile() })
  );
  const importPanel = h('div', { class: 'import-panel', hidden: true });

  async function readFile() {
    const files = fileInput.files ? [...fileInput.files] : [];
    fileInput.value = ''; // let the same file be chosen again
    if (!files.length) return;
    message.hidden = true;
    let result;
    try {
      result = await readImportFiles(await filesToBytes(files));
    } catch (err) {
      say(err.message, true);
      return;
    }
    showImportChoices(files.length === 1 ? files[0].name : `${files.length} scores`, result);
  }

  /**
   * @param {string} fileName
   * @param {import('../import/importFile.js').FileImport} result
   */
  function showImportChoices(fileName, result) {
    const n = result.routines.length;
    const routinesText = `${n} routine${n === 1 ? '' : 's'}`;
    const close = () => {
      importPanel.hidden = true;
      importPanel.replaceChildren();
    };
    const addRoutines = () => {
      store.update((s) => (s.routines = [...s.routines, ...withUniqueIds(result.routines, s.routines)]));
      close();
      say(`Added ${routinesText}.`);
    };
    const replaceAll = () => {
      if (!confirm('Replace all your settings and routines with this backup?')) return;
      player.unload();
      store.update((s) => Object.assign(s, structuredClone(result.settings)));
      close();
      say('Backup restored.');
    };

    const when = result.exportedAt ? ` from ${new Date(result.exportedAt).toLocaleString()}` : '';
    // replaceChildren() would write null as text, so build through h().
    importPanel.replaceChildren(
      ...h(
        'div',
        null,
      h('strong', null, result.kind === 'backup' ? `Backup${when}: ${routinesText} and settings` : `${fileName}: ${routinesText}`),
      h('ul', null, ...result.routines.map((r) => h('li', null, `${r.name} (${r.exercises.length} exercise${r.exercises.length === 1 ? '' : 's'})`))),
      ...importMessages(result).map(([heading, items]) =>
        h(
          'div',
          { class: items === result.notes ? 'import-notes' : 'player-errors' },
          h('div', null, heading),
          h('ul', null, ...items.map((w) => h('li', null, w))),
        ),
      ),
      result.kind === 'score'
        ? h('div', { class: 'hint' }, 'After adding, open it in the editor to set the keys, range and backing chord.')
        : null,
      h(
        'div',
        { class: 'button-row' },
        n ? h('button', { type: 'button', class: 'control', onclick: addRoutines }, `+ Add ${routinesText}`) : null,
        result.kind === 'backup' ? h('button', { type: 'button', class: 'control danger', onclick: replaceAll }, 'Replace everything') : null,
        h('button', { type: 'button', class: 'control', onclick: close }, 'Cancel'),
      ),
    
      ).childNodes,
    );
    importPanel.hidden = false;
  }

  function restore() {
    let added = 0;
    store.update((s) => {
      const out = restoreStarters(s.routines);
      s.routines = out.routines;
      added = out.added;
    });
    say(added ? `Added ${added} starter routine${added === 1 ? '' : 's'}.` : 'All the starter routines are already in your list.');
  }

  function resetAll() {
    if (!confirm('Reset all settings and routines to how the app first started?\n\nThis can’t be undone. Export a backup first if unsure.')) return;
    player.unload();
    store.update((s) => Object.assign(s, structuredClone(DEFAULT_SETTINGS)));
    say('Everything has been reset.');
  }

  // ── Screen & appearance ─────────────────────────────────────
  const awake = toggle({
    label: 'Keep screen awake while practising',
    value: store.get().keepAwake,
    onChange: (v) => store.update((s) => (s.keepAwake = v)),
  });
  const theme = segmented({
    label: 'Theme',
    columns: 2,
    options: [
      { value: 'dark', label: '☾ Dark' },
      { value: 'light', label: '☀︎ Light' },
    ],
    value: store.get().theme,
    onChange: (v) => store.update((s) => (s.theme = v)),
  });
  store.subscribe((s) => {
    awake.set(s.keepAwake);
    theme.set(s.theme);
  });

  const el = h(
    'div',
    { class: 'screen settings-screen' },
    section(
      'Backup',
      h('p', { class: 'hint' }, 'Settings and routines live in this browser only. Export a backup now and then, and to move them to another device.'),
      h(
        'div',
        { class: 'button-row' },
        h('button', { type: 'button', class: 'control', onclick: exportBackup }, '⇩ Export backup'),
        h('button', { type: 'button', class: 'control', onclick: () => fileInput.click() }, '⇧ Import…'),
      ),
      h('p', { class: 'hint' }, 'Import takes a backup, a routine you wrote by hand as JSON (see the README), or MusicXML scores exported from a notation app (.musicxml or .mxl). Choose several scores at once to make them one routine.'),
      fileInput,
      message,
      importPanel,
    ),
    section(
      'Routines',
      h('div', { class: 'button-row' }, h('button', { type: 'button', class: 'control', onclick: restore }, 'Restore starter routines')),
      h('p', { class: 'hint' }, 'Puts back any starter routine you deleted. Your edited routines are left alone.'),
    ),
    section(
      'Screen',
      h('div', { class: 'row' }, awake.el),
      h(
        'p',
        { class: 'hint' },
        isWakeLockSupported()
          ? 'The screen stays on while a drone, backing chord or the pitch meter is running.'
          : 'This browser can’t keep the screen awake. Use Safari 16.4 or later, or turn up Auto-Lock in iPad Settings.',
      ),
      labelled('Theme', theme.el),
    ),
    section(
      'Reset',
      h('div', { class: 'button-row' }, h('button', { type: 'button', class: 'control danger', onclick: resetAll }, 'Reset everything…')),
    ),
  );

  return { el };
}
