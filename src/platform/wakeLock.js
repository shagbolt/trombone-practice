// @ts-check
/**
 * Keeps the screen on while you practise (Screen Wake Lock API).
 *
 * Parts of the app say *why* they need the screen on — keepAwake('drone-1', true),
 * keepAwake('mic-2', true) — and the lock is held while at least one reason
 * is active (and the setting is on). When nothing is playing or listening,
 * the screen can sleep normally.
 *
 * The browser drops the lock whenever the page is hidden, so it's
 * re-requested when you come back.
 *
 * Support: Safari 16.4+ (iPad and Mac), Chrome, Edge. On iPadOS before 18.4
 * it doesn't work in a web app added to the Home Screen; use it in Safari.
 */

/** @type {Set<string>} */
const reasons = new Set();
let enabled = true;
/** @type {any} */
let sentinel = null;
let busy = false;

export const isWakeLockSupported = () => typeof navigator !== 'undefined' && 'wakeLock' in navigator;

/** Request or release the lock to match what's wanted right now. */
async function sync() {
  if (busy || !isWakeLockSupported()) return;
  busy = true;
  try {
    const want = enabled && reasons.size > 0 && document.visibilityState === 'visible';
    if (want && !sentinel) {
      sentinel = await /** @type {any} */ (navigator).wakeLock.request('screen');
      sentinel.addEventListener('release', () => {
        sentinel = null;
      });
    } else if (!want && sentinel) {
      await sentinel.release();
      sentinel = null;
    }
  } catch {
    // Refused (low battery mode, not visible, …): try again on the next change.
    sentinel = null;
  } finally {
    busy = false;
  }
  // Something may have changed while we were waiting.
  const wantNow = enabled && reasons.size > 0 && document.visibilityState === 'visible';
  if (wantNow !== Boolean(sentinel) && isWakeLockSupported()) queueMicrotask(sync);
}

/**
 * @param {string} reason any stable id, e.g. "drone-1"
 * @param {boolean} on
 */
export function keepAwake(reason, on) {
  if (on) reasons.add(reason);
  else reasons.delete(reason);
  sync();
}

/** The user's "Keep screen awake" setting. @param {boolean} on */
export function setWakeLockEnabled(on) {
  enabled = on;
  sync();
}

/** True while the screen is being kept on. */
export const isScreenKeptAwake = () => Boolean(sentinel);

if (typeof document !== 'undefined') {
  document.addEventListener('visibilitychange', sync);
}
