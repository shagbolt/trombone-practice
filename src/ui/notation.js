// @ts-check
/**
 * Renders ABC with abcjs and highlights the current note.
 * The staff is drawn in `currentColor`, so it follows the light/dark theme.
 */
import abcjs from 'abcjs';
import { h } from './dom.js';

export function createNotation() {
  const el = h('div', { class: 'notation', 'aria-label': 'Notation' });
  /** Symbols (SVG elements) for each pattern event, by event index. */
  /** @type {Element[][]} */
  let byEvent = [];
  let current = -1;

  return {
    el,

    /**
     * @param {string} abc
     * @param {number[]} eventForNote from patternToAbc()
     */
    render(abc, eventForNote) {
      // The SVG always fills the box's width ('resize'). A 400-unit staff holding
      // two bars per line comes out at roughly 1.7× size: readable on a stand.
      abcjs.renderAbc(el, abc, {
        add_classes: true,
        responsive: 'resize',
        foregroundColor: 'currentColor',
        staffwidth: 400,
        paddingtop: 4,
        paddingbottom: 4,
        paddingleft: 0,
        paddingright: 0,
      });
      // abcjs draws notes and rests in order; map them back to our events.
      byEvent = [];
      el.querySelectorAll('.abcjs-note, .abcjs-rest').forEach((node, i) => {
        const ev = eventForNote[i];
        if (ev >= 0) (byEvent[ev] ??= []).push(node);
      });
      current = -1;
    },

    /** @param {number} eventIndex −1 clears the highlight */
    highlight(eventIndex) {
      if (eventIndex === current) return;
      for (const n of byEvent[current] ?? []) n.classList.remove('playing');
      for (const n of byEvent[eventIndex] ?? []) n.classList.add('playing');
      current = eventIndex;
    },
  };
}
