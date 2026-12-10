// @ts-check
/**
 * App entry point: creates the shared store and audio, builds the screens,
 * and handles navigation and the theme.
 *
 * Routes:  #/drone   #/routines   #/routines/<routine id>
 */
import './styles/app.css';
import { createStore } from './store/store.js';
import { installAudioUnlock } from './audio/engine.js';
import { createDrone } from './audio/drone.js';
import { createRoutinePlayer } from './audio/routinePlayer.js';
import { createDroneView } from './ui/droneView.js';
import { createRoutinesView } from './ui/routinesView.js';
import { h } from './ui/dom.js';

const store = createStore();

// ── Audio ─────────────────────────────────────────────────────
installAudioUnlock();
const droneConfig = (s) => ({ ...s.drone, a4: s.a4 });
const drone = createDrone(droneConfig(store.get()));
store.subscribe((s) => drone.update(droneConfig(s)));
const player = createRoutinePlayer(store);

// ── Screens ───────────────────────────────────────────────────
// Only one thing plays at a time: starting the drone pauses the routine,
// and starting the routine stops the drone.
const droneView = createDroneView(store, drone, { onStart: () => player.pause() });
const routinesView = createRoutinesView(store, player);
player.on((type) => {
  if (type === 'state' && player.getState().status === 'playing' && drone.isPlaying()) {
    drone.stop();
    droneView.refresh();
  }
});

/** @type {Record<string, { el: HTMLElement, show?: (param: string | null) => void, hide?: () => void }>} */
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

let currentName = '';
function route() {
  const [name = 'drone', param = null] = location.hash.replace(/^#\/?/, '').split('/').map(decodeURIComponent);
  const key = screens[name] ? name : 'drone';
  if (currentName && currentName !== key) screens[currentName].hide?.();
  currentName = key;
  const screen = screens[key];
  screen.show?.(param || null);
  if (main.firstChild !== screen.el) main.replaceChildren(screen.el);
  for (const a of navButtons) a.classList.toggle('on', a.dataset.screen === key);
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

// Space bar: play/stop on whichever screen is showing (ignored while typing).
document.addEventListener('keydown', (e) => {
  const tag = /** @type {HTMLElement} */ (e.target).tagName;
  if (e.code !== 'Space' || ['INPUT', 'TEXTAREA', 'SELECT', 'BUTTON'].includes(tag)) return;
  e.preventDefault();
  if (currentName === 'drone') droneView.togglePlay();
  else if (player.getState().routine && location.hash.split('/').length > 2) routinesView.togglePlay();
});

// Save immediately if the page is being hidden (iPad lock, tab switch).
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'hidden') store.flush();
});
