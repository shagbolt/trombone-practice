// @ts-check
/**
 * Microphone → pitch readings, about 30 times a second.
 *
 * Uses the same AudioContext as the drone (required on iOS, where a second
 * context would fight the first). The mic goes into an AnalyserNode only;
 * it's never connected to the speakers, so there's no feedback loop.
 *
 * Test mode: add ?testtone=146.8 to the URL to feed a synthetic tone instead
 * of the mic (add &wobble=8 to make it drift ±8 cents). Handy for checking
 * the meter at a desk without a trombone, or where the mic isn't available.
 */
import { analyzeBuffer } from './meter.js';
import { getRawContext, unlockAudio, setAudioSessionType } from '../audio/engine.js';
import { keepAwake } from '../platform/wakeLock.js';

let detectorCount = 0;

/**
 * Analysis window. 8192 samples ≈ 170 ms at 48 kHz: long enough to hold
 * several cycles of a Bb0 pedal (29 Hz). Readings still update every frame
 * because successive windows overlap.
 */
const WINDOW = 8192;
/** Analyse at most this often (ms). */
const INTERVAL_MS = 33;

/**
 * @typedef {Object} Frame
 * @property {number | null} freq  detected pitch, or null
 * @property {number} db           input level in dBFS
 * @property {number} clarity      0…1 confidence
 * @property {number} time         seconds (performance clock)
 */

/**
 * @param {{ onFrame: (f: Frame) => void, getMinDb: () => number }} opts
 */
export function createDetector({ onFrame, getMinDb }) {
  const wakeReason = `mic-${++detectorCount}`;
  /** @type {MediaStream | null} */
  let stream = null;
  /** @type {AudioNode | null} */
  let source = null;
  /** @type {AnalyserNode | null} */
  let analyser = null;
  /** @type {(() => void) | null} */
  let stopTestTone = null;
  let raf = 0;
  let last = 0;
  const buffer = new Float32Array(WINDOW);

  function loop(nowMs) {
    raf = requestAnimationFrame(loop);
    if (!analyser || nowMs - last < INTERVAL_MS) return;
    last = nowMs;
    analyser.getFloatTimeDomainData(buffer);
    const result = analyzeBuffer(buffer, analyser.context.sampleRate, { minDb: getMinDb() });
    onFrame({ ...result, time: nowMs / 1000 });
  }

  return {
    isRunning: () => analyser != null,

    /**
     * Open the mic (or the test tone) and start reading. Call from a tap.
     * Throws an Error with a friendly message if the mic isn't available.
     * @param {{ echoCancellation?: boolean }} [opts]
     */
    async start({ echoCancellation = false } = {}) {
      if (analyser) return;
      await unlockAudio();
      const ctx = getRawContext();
      analyser = ctx.createAnalyser();
      analyser.fftSize = WINDOW;
      analyser.smoothingTimeConstant = 0;

      const params = new URLSearchParams(location.search);
      const testHz = Number(params.get('testtone'));
      try {
        if (testHz > 0) {
          const t = startTestTone(ctx, testHz, Number(params.get('wobble')) || 0);
          source = t.node;
          stopTestTone = t.stop;
        } else {
          // iOS must know we're recording before the mic opens.
          setAudioSessionType('play-and-record');
          stream = await openMic(echoCancellation);
          source = ctx.createMediaStreamSource(stream);
        }
      } catch (err) {
        analyser = null;
        setAudioSessionType('playback');
        throw err;
      }
      source.connect(analyser);
      raf = requestAnimationFrame(loop);
      keepAwake(wakeReason, true);
    },

    stop() {
      cancelAnimationFrame(raf);
      source?.disconnect();
      stream?.getTracks().forEach((t) => t.stop());
      stopTestTone?.();
      stream = source = analyser = stopTestTone = null;
      setAudioSessionType('playback');
      keepAwake(wakeReason, false);
    },
  };
}

/** @param {boolean} echoCancellation */
async function openMic(echoCancellation) {
  if (!navigator.mediaDevices?.getUserMedia) {
    throw new Error(
      window.isSecureContext
        ? 'This browser has no microphone access.'
        : 'The microphone needs HTTPS. Open the app via https:// (see README → "Getting it onto the iPad").',
    );
  }
  try {
    return await navigator.mediaDevices.getUserMedia({
      audio: {
        // Raw sound: voice processing would fight a sustained brass tone.
        echoCancellation,
        noiseSuppression: false,
        autoGainControl: false,
      },
    });
  } catch (err) {
    if (err?.name === 'NotAllowedError') {
      throw new Error('Microphone permission was refused. Allow it in the browser’s site settings and try again.');
    }
    if (err?.name === 'NotFoundError') throw new Error('No microphone was found.');
    throw new Error(`Couldn’t open the microphone (${err?.message ?? err}).`);
  }
}

/**
 * A harmonic-rich synthetic "player" for test mode. Not connected to the speakers.
 * @param {AudioContext} ctx
 * @param {number} hz
 * @param {number} wobbleCents slow ± drift, to exercise the history graph
 */
function startTestTone(ctx, hz, wobbleCents) {
  const osc = ctx.createOscillator();
  osc.type = 'sawtooth';
  osc.frequency.value = hz;
  const level = ctx.createGain();
  level.gain.value = 0.2;
  osc.connect(level);
  /** @type {OscillatorNode | null} */
  let lfo = null;
  if (wobbleCents) {
    lfo = ctx.createOscillator();
    lfo.frequency.value = 0.2; // one drift cycle every 5 s
    const depth = ctx.createGain();
    depth.gain.value = wobbleCents;
    lfo.connect(depth).connect(osc.detune);
    lfo.start();
  }
  osc.start();
  return {
    node: level,
    stop() {
      osc.stop();
      lfo?.stop();
    },
  };
}
