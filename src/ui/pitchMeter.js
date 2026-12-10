// @ts-check
/**
 * Pitch meter panel: a needle gauge, a big cents number, the target note,
 * and a scrolling history line for long tones.
 *
 * Targets come from `source.getChord()` (the drone on the Drone screen, the
 * current backing chord in the routine player), read fresh every frame, in
 * any octave, even while nothing is playing.
 */
import { h, slider, toggle } from './dom.js';
import { createDetector } from '../pitch/detector.js';
import { createSmoother, nearestTarget, createHistory } from '../pitch/meter.js';
import { prettyNote } from '../theory/notes.js';
import { formatCents } from '../theory/tuning.js';

/** Gauge and graph ranges, in cents. */
const GAUGE_RANGE = 50;
const GRAPH_RANGE = 30;
/** Colour bands: within ±IN_TUNE is green, within ±CLOSE is amber. */
const IN_TUNE = 5;
const CLOSE = 15;

const SVG_NS = 'http://www.w3.org/2000/svg';

/**
 * @param {import('../store/store.js').Store} store
 * @param {{ getChord: () => import('../theory/chords.js').ChordTone[] }} source
 */
export function createPitchMeter(store, source) {

  const smoother = createSmoother();
  const history = createHistory(15);
  /** @type {string | null} */
  let targetId = null;

  // ── Elements ────────────────────────────────────────────────
  const micBtn = h('button', { type: 'button', class: 'mic-button', onclick: toggleMic });
  const error = h('p', { class: 'meter-error', role: 'alert', hidden: true });
  const gauge = buildGauge();
  const centsEl = h('div', { class: 'meter-cents' }, '—');
  const targetEl = h('div', { class: 'meter-target' }, ' ');
  const youEl = h('div', { class: 'meter-you' }, ' ');
  const canvas = /** @type {HTMLCanvasElement} */ (h('canvas', { class: 'meter-history', 'aria-hidden': 'true' }));
  const levelFill = h('div', { class: 'level-fill' });
  const levelMark = h('div', { class: 'level-mark' });

  const sensitivity = slider({
    label: 'Mic gate',
    min: -80,
    max: -20,
    step: 1,
    value: store.get().meter.sensitivity,
    format: (v) => `${v} dB`,
    onChange: (v) => store.update((s) => (s.meter.sensitivity = v)),
  });
  const echo = toggle({
    label: 'Reduce drone pickup',
    value: store.get().meter.echoCancellation,
    onChange: async (v) => {
      store.update((s) => (s.meter.echoCancellation = v));
      // The setting applies when the mic opens, so reopen it if it's on.
      if (detector.isRunning()) {
        detector.stop();
        await toggleMic();
      }
    },
  });

  const el = h(
    'section',
    { class: 'panel meter' },
    h('div', { class: 'meter-head' }, h('h2', null, 'Pitch meter'), micBtn),
    error,
    h('div', { class: 'meter-body' }, gauge.el, centsEl, targetEl, youEl),
    canvas,
    h(
      'details',
      { class: 'meter-settings' },
      h('summary', null, 'Mic settings'),
      h('div', { class: 'level', title: 'Input level; the mark is the gate' }, levelFill, levelMark),
      sensitivity.el,
      h('div', { class: 'row' }, echo.el),
      h('p', { class: 'hint' }, 'Raise the gate until the meter ignores the drone and room noise but still catches your soft playing.'),
    ),
  );

  // ── Detector ────────────────────────────────────────────────
  const detector = createDetector({
    getMinDb: () => store.get().meter.sensitivity,
    onFrame(frame) {
      const freq = smoother.push(frame.freq);
      const target = freq ? nearestTarget(freq, source.getChord(), targetId) : null;
      targetId = target?.id ?? null;
      history.push(frame.time, target ? target.cents : null);
      show(target, freq);
      showLevel(frame.db);
      drawHistory(frame.time);
    },
  });

  async function toggleMic() {
    error.hidden = true;
    if (detector.isRunning()) {
      detector.stop();
      reset();
    } else {
      try {
        await detector.start({ echoCancellation: store.get().meter.echoCancellation });
      } catch (err) {
        error.textContent = err.message;
        error.hidden = false;
      }
    }
    refreshButton();
  }

  function refreshButton() {
    const on = detector.isRunning();
    micBtn.textContent = on ? '■  Stop listening' : '🎤  Listen';
    micBtn.classList.toggle('on', on);
    micBtn.setAttribute('aria-pressed', String(on));
  }

  function reset() {
    smoother.reset();
    history.clear();
    targetId = null;
    show(null, null);
    showLevel(-Infinity);
    drawHistory(0);
  }

  // ── Display ─────────────────────────────────────────────────
  /**
   * @param {import('../pitch/meter.js').Target | null} target
   * @param {number | null} freq
   */
  function show(target, freq) {
    if (!target || freq == null) {
      centsEl.textContent = '—';
      el.dataset.zone = 'none';
      targetEl.textContent = detector.isRunning() ? 'Play a note' : ' ';
      youEl.textContent = ' ';
      gauge.set(0, false);
      return;
    }
    const c = target.cents;
    centsEl.textContent = formatCents(c, 0);
    el.dataset.zone = Math.abs(c) <= IN_TUNE ? 'good' : Math.abs(c) <= CLOSE ? 'close' : 'off';
    targetEl.textContent = `${prettyNote(target.name)} · ${target.label}`;
    youEl.textContent = `${freq.toFixed(1)} Hz → target ${target.targetFreq.toFixed(1)} Hz`;
    gauge.set(c, true);
  }

  function showLevel(db) {
    const pct = (v) => `${Math.max(0, Math.min(100, ((v + 80) / 80) * 100))}%`;
    levelFill.style.width = pct(db);
    levelMark.style.left = pct(store.get().meter.sensitivity);
  }

  /** Draw the last 15 s of readings, newest at the right. */
  function drawHistory(now) {
    const dpr = window.devicePixelRatio || 1;
    const w = canvas.clientWidth;
    const hgt = canvas.clientHeight;
    if (!w || !hgt) return;
    if (canvas.width !== Math.round(w * dpr)) canvas.width = Math.round(w * dpr);
    if (canvas.height !== Math.round(hgt * dpr)) canvas.height = Math.round(hgt * dpr);
    const g = canvas.getContext('2d');
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.clearRect(0, 0, w, hgt);

    const css = getComputedStyle(el);
    const y = (c) => hgt / 2 - (Math.max(-GRAPH_RANGE, Math.min(GRAPH_RANGE, c)) / GRAPH_RANGE) * (hgt / 2 - 4);
    const x = (t) => w - ((now - t) / history.seconds) * w;

    // In-tune band and centre line.
    g.fillStyle = css.getPropertyValue('--good-faint');
    g.fillRect(0, y(IN_TUNE), w, y(-IN_TUNE) - y(IN_TUNE));
    g.strokeStyle = css.getPropertyValue('--line');
    g.lineWidth = 1;
    for (const c of [-20, -10, 0, 10, 20]) {
      g.beginPath();
      g.moveTo(0, y(c));
      g.lineTo(w, y(c));
      g.stroke();
    }

    // The reading; breaks the line at silences.
    g.strokeStyle = css.getPropertyValue('--accent');
    g.lineWidth = 2.5;
    g.lineJoin = 'round';
    g.beginPath();
    let drawing = false;
    for (const p of history.points()) {
      if (p.cents == null) {
        drawing = false;
        continue;
      }
      if (drawing) g.lineTo(x(p.t), y(p.cents));
      else g.moveTo(x(p.t), y(p.cents));
      drawing = true;
    }
    g.stroke();
  }

  new ResizeObserver(() => drawHistory(history.points().at(-1)?.t ?? 0)).observe(canvas);
  refreshButton();
  reset();
  store.subscribe(() => {
    sensitivity.set(store.get().meter.sensitivity);
    echo.set(store.get().meter.echoCancellation);
  });

  /** Close the mic (e.g. when leaving the screen). */
  function stop() {
    if (detector.isRunning()) {
      detector.stop();
      reset();
      refreshButton();
    }
  }

  return { el, stop };
}

/** The semicircular needle gauge (SVG). */
function buildGauge() {
  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('viewBox', '0 0 200 112');
  svg.setAttribute('class', 'gauge');
  svg.setAttribute('aria-hidden', 'true');
  const cx = 100;
  const cy = 104;
  const r = 92;
  const SWEEP = 70; // degrees either side of straight up
  const angle = (c) => (c / GAUGE_RANGE) * SWEEP;
  const point = (deg, radius) => {
    const rad = ((deg - 90) * Math.PI) / 180;
    return [cx + radius * Math.cos(rad), cy + radius * Math.sin(rad)];
  };
  const arc = (from, to, cls) => {
    const [x1, y1] = point(angle(from), r);
    const [x2, y2] = point(angle(to), r);
    const p = document.createElementNS(SVG_NS, 'path');
    p.setAttribute('d', `M ${x1} ${y1} A ${r} ${r} 0 0 1 ${x2} ${y2}`);
    p.setAttribute('class', cls);
    svg.append(p);
  };
  arc(-GAUGE_RANGE, GAUGE_RANGE, 'gauge-track');
  arc(-CLOSE, CLOSE, 'gauge-close');
  arc(-IN_TUNE, IN_TUNE, 'gauge-good');

  for (const c of [-50, -25, -10, 0, 10, 25, 50]) {
    const [x1, y1] = point(angle(c), r - 10);
    const [x2, y2] = point(angle(c), r + 2);
    const tick = document.createElementNS(SVG_NS, 'line');
    Object.entries({ x1, y1, x2, y2, class: 'gauge-tick' }).forEach(([k, v]) => tick.setAttribute(k, String(v)));
    svg.append(tick);
  }

  const needle = document.createElementNS(SVG_NS, 'line');
  Object.entries({ x1: cx, y1: cy, x2: cx, y2: cy - r + 4, class: 'gauge-needle' }).forEach(([k, v]) =>
    needle.setAttribute(k, String(v)),
  );
  needle.style.transformOrigin = `${cx}px ${cy}px`;
  const hub = document.createElementNS(SVG_NS, 'circle');
  Object.entries({ cx, cy, r: 6, class: 'gauge-hub' }).forEach(([k, v]) => hub.setAttribute(k, String(v)));
  svg.append(needle, hub);

  return {
    el: svg,
    /** @param {number} cents @param {boolean} active */
    set(cents, active) {
      const c = Math.max(-GAUGE_RANGE, Math.min(GAUGE_RANGE, cents));
      needle.style.transform = `rotate(${angle(c)}deg)`;
      needle.classList.toggle('idle', !active);
    },
  };
}
