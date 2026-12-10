// @ts-check
/**
 * Tiny DOM helpers and reusable controls — no framework.
 *
 * Each control returns `{ el, set(value) }`: `el` goes into the page once,
 * and `set()` updates it when settings change elsewhere. Building the DOM once
 * (instead of re-rendering) keeps sliders from losing your finger mid-drag.
 */

/**
 * Create an element. h('button', { class: 'big', onclick: fn }, 'Play')
 * @param {string} tag
 * @param {Record<string, any> | null} [props]
 * @param {...(Node | string | number | null | undefined | false)} children
 * @returns {HTMLElement}
 */
export function h(tag, props, ...children) {
  const el = document.createElement(tag);
  for (const [key, value] of Object.entries(props ?? {})) {
    if (value == null || value === false) continue;
    if (key.startsWith('on')) el.addEventListener(key.slice(2), value);
    else if (key === 'class') el.className = value;
    else if (key === 'dataset') Object.assign(el.dataset, value);
    else if (key in el && key !== 'list') /** @type {any} */ (el)[key] = value;
    else el.setAttribute(key, value === true ? '' : String(value));
  }
  for (const child of children) {
    if (child == null || child === false) continue;
    el.append(child instanceof Node ? child : String(child));
  }
  return el;
}

/** A labelled group of controls. */
export function section(title, ...children) {
  return h('section', { class: 'panel' }, h('h2', null, title), ...children);
}

/**
 * A row of big toggle buttons; one is selected.
 * @template T
 * @param {{ options: { value: T, label: string }[], value: T, onChange: (v: T) => void, label: string, columns?: number }} o
 */
export function segmented({ options, value, onChange, label, columns }) {
  const buttons = options.map((opt) =>
    h('button', { type: 'button', class: 'seg', onclick: () => onChange(opt.value) }, opt.label),
  );
  const el = h('div', { class: 'segmented', role: 'group', 'aria-label': label }, ...buttons);
  if (columns) el.style.setProperty('--cols', String(columns));
  /** @param {T} v */
  const set = (v) => {
    options.forEach((opt, i) => {
      const on = opt.value === v;
      buttons[i].classList.toggle('on', on);
      buttons[i].setAttribute('aria-pressed', String(on));
    });
  };
  set(value);
  return { el, set };
}

/**
 * − value + stepper with large buttons.
 * @param {{ value: number, min: number, max: number, step?: number, format?: (v: number) => string,
 *           onChange: (v: number) => void, label: string }} o
 */
export function stepper({ value, min, max, step = 1, format = String, onChange, label }) {
  let current = value;
  const display = h('output', { class: 'stepper-value', 'aria-live': 'polite' });
  const change = (dir) => {
    const next = Math.round((current + dir * step) * 1000) / 1000;
    if (next >= min && next <= max) onChange(next);
  };
  const minus = h('button', { type: 'button', class: 'step', 'aria-label': `${label} down`, onclick: () => change(-1) }, '−');
  const plus = h('button', { type: 'button', class: 'step', 'aria-label': `${label} up`, onclick: () => change(1) }, '+');
  const el = h('div', { class: 'stepper', role: 'group', 'aria-label': label }, minus, display, plus);
  const set = (v) => {
    current = v;
    display.textContent = format(v);
    /** @type {HTMLButtonElement} */ (minus).disabled = v - step < min - 1e-9;
    /** @type {HTMLButtonElement} */ (plus).disabled = v + step > max + 1e-9;
  };
  set(value);
  return { el, set };
}

/**
 * Labelled range slider showing its value.
 * @param {{ value: number, min: number, max: number, step: number, label: string,
 *           format?: (v: number) => string, onChange: (v: number) => void }} o
 */
export function slider({ value, min, max, step, label, format = String, onChange }) {
  const out = h('output', { class: 'slider-value' });
  const input = /** @type {HTMLInputElement} */ (
    h('input', {
      type: 'range',
      min,
      max,
      step,
      'aria-label': label,
      oninput: () => {
        out.textContent = format(Number(input.value));
        onChange(Number(input.value));
      },
    })
  );
  const el = h('label', { class: 'slider' }, h('span', { class: 'slider-label' }, label), input, out);
  const set = (v) => {
    if (document.activeElement !== input) input.value = String(v);
    out.textContent = format(v);
  };
  set(value);
  return { el, set };
}

/**
 * Big on/off switch button.
 * @param {{ value: boolean, label: string, onChange: (v: boolean) => void }} o
 */
export function toggle({ value, label, onChange }) {
  let current = value;
  const el = h('button', { type: 'button', class: 'toggle', onclick: () => onChange(!current) }, label);
  const set = (v) => {
    current = v;
    el.classList.toggle('on', v);
    el.setAttribute('aria-pressed', String(v));
  };
  set(value);
  return { el, set };
}

/**
 * Labelled text input (or textarea). Calls onInput on every keystroke.
 * @param {{ label: string, value: string, onInput: (v: string) => void, placeholder?: string,
 *           multiline?: boolean, mono?: boolean, short?: boolean, hint?: string }} o
 */
export function textField({ label, value, onInput, placeholder = '', multiline = false, mono = false, short = false, hint }) {
  const input = /** @type {HTMLInputElement} */ (
    h(multiline ? 'textarea' : 'input', {
      class: `text-input${mono ? ' mono' : ''}${short ? ' short' : ''}`,
      placeholder,
      rows: multiline ? 3 : null,
      // Notes and patterns aren't prose: no autocorrect or capitalisation.
      autocapitalize: 'off',
      autocorrect: 'off',
      autocomplete: 'off',
      spellcheck: false,
      oninput: () => onInput(input.value),
    })
  );
  const el = h(
    'label',
    { class: 'field' },
    h('span', { class: 'field-label' }, label),
    input,
    hint ? h('span', { class: 'field-hint' }, hint) : null,
  );
  const set = (v) => {
    if (document.activeElement !== input) input.value = v ?? '';
  };
  set(value);
  return { el, set, input };
}

/**
 * A labelled row holding any control.
 * @param {string} label
 * @param {Node} control
 */
export function labelled(label, control) {
  return h('div', { class: 'field' }, h('span', { class: 'field-label' }, label), control);
}
