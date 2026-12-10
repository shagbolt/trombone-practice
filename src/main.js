// @ts-check
/**
 * App entry point: creates the shared store and audio, builds the screens,
 * and handles navigation (#/drone, #/routines) and the theme.
 */
import './styles/app.css';
import { createStore } from './store/store.js';
import { installAudioUnlock } from './audio/engine.js';
import { createDrone } from './audio/drone.js';
import { createDroneView } from './ui/droneView.js';
import { h } from './ui/dom.js';

const store = createStore();

// ── Audio ─────────────────────────────────────────────────────
installAudioUnlock();
const droneConfig = (s) => ({ ...s.drone, a4: s.a4 });
const drone = createDrone(droneConfig(store.get()));
store.subscribe((s) => drone.update(droneConfig(s)));

// ── Screens ───────────────────────────────────────────────────
const droneView = createDroneView(store, drone);
const routinesView = {
  el: h(
    'div',
    { class: 'screen' },
    h('section', { class: 'panel placeholder' }, h('h2', null, 'Routines'), h('p', null, 'The warmup routine player arrives in Phase 3.')),
  ),
};
const screens = { drone: droneView, routines: routinesView };

// ── Header: navigation + theme ────────────────────────────────
const navButtons = Object.keys(screens).map((name) =>
  h('a', { class: 'nav-tab', href: `#/${name}`, dataset: { screen: name } }, name === 'drone' ? 'Drone' : 'Routines'),
);
const themeBtn = h('button', {
  type: 'button',
  class: 'theme-toggle',
  'aria-label': 'Toggle light/dark mode',
  onclick: () => store.update((s) => (s.theme = s.theme === 'dark' ? 'light' : 'dark')),
});
const main = h('main', { id: 'screen' });
document.getElementById('app').append(
  h('header', { class: 'app-header' }, h('h1', null, 'Trombone Practice'), h('nav', null, ...navButtons), themeBtn),
  main,
);

function route() {
  const name = location.hash.replace(/^#\//, '') || 'drone';
  const screen = screens[name] ?? screens.drone;
  main.replaceChildren(screen.el);
  for (const a of navButtons) a.classList.toggle('on', a.dataset.screen === name);
}
window.addEventListener('hashchange', route);
route();

function applyTheme() {
  const theme = store.get().theme;
  document.documentElement.dataset.theme = theme;
  themeBtn.textContent = theme === 'dark' ? '☀︎ Light' : '☾ Dark';
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', theme === 'dark' ? '#111418' : '#f4f1ea');
}
store.subscribe(applyTheme);
applyTheme();

// Space bar toggles the drone on a Mac keyboard (ignored while typing).
document.addEventListener('keydown', (e) => {
  const tag = /** @type {HTMLElement} */ (e.target).tagName;
  if (e.code === 'Space' && !['INPUT', 'TEXTAREA', 'BUTTON'].includes(tag) && !location.hash.includes('routines')) {
    e.preventDefault();
    droneView.togglePlay();
  }
});

// Save immediately if the page is being hidden (iPad lock, tab switch).
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'hidden') store.flush();
});
