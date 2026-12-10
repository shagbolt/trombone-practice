import { describe, it, expect } from 'vitest';
import {
  analyzeBuffer,
  rmsDb,
  createSmoother,
  median,
  nearestTarget,
  shiftOctave,
  createHistory,
} from '../src/pitch/meter.js';
import { buildChord } from '../src/theory/chords.js';
import { midiToFreq } from '../src/theory/notes.js';

const SR = 48000;

/** A trombone-ish test signal: a harmonic-rich tone (decaying partials). */
function tone(freq, { size = 4096, amp = 0.3 } = {}) {
  const buf = new Float32Array(size);
  for (let i = 0; i < size; i++) {
    let v = 0;
    for (let k = 1; k <= 6; k++) v += Math.sin((2 * Math.PI * freq * k * i) / SR) / k;
    buf[i] = amp * 0.5 * v;
  }
  return buf;
}

describe('analyzeBuffer', () => {
  it('finds a mid-range note', () => {
    const { freq } = analyzeBuffer(tone(146.83), SR);
    expect(freq).toBeCloseTo(146.83, 0);
  });

  it('finds the Bb0 pedal (29 Hz) with a large enough buffer', () => {
    const { freq } = analyzeBuffer(tone(midiToFreq(22), { size: 8192 }), SR);
    expect(freq).toBeCloseTo(29.135, 0);
  });

  it('returns null for silence and for noise', () => {
    expect(analyzeBuffer(new Float32Array(4096), SR).freq).toBeNull();
    const noise = new Float32Array(4096).map(() => (Math.random() - 0.5) * 0.5);
    expect(analyzeBuffer(noise, SR).freq).toBeNull();
  });

  it('gates quiet input by the sensitivity threshold', () => {
    const quiet = tone(220, { amp: 0.002 });
    expect(analyzeBuffer(quiet, SR, { minDb: -40 }).freq).toBeNull();
    expect(analyzeBuffer(quiet, SR, { minDb: -70 }).freq).toBeCloseTo(220, 0);
  });

  it('measures loudness', () => {
    const sine = new Float32Array(4800).map((_, i) => Math.sin((2 * Math.PI * 100 * i) / SR));
    expect(rmsDb(sine)).toBeCloseTo(-3.01, 1);
  });
});

describe('smoother', () => {
  it('ignores a single glitch frame', () => {
    const s = createSmoother();
    for (let i = 0; i < 5; i++) s.push(220);
    const out = s.push(440); // one-frame octave jump
    expect(out).toBeCloseTo(220, 6);
  });

  it('follows a real note change at once', () => {
    const s = createSmoother({ medianSize: 3 });
    for (let i = 0; i < 5; i++) s.push(220);
    s.push(330);
    expect(s.push(330)).toBeCloseTo(330, 6);
  });

  it('eases small changes and resets after silence', () => {
    const s = createSmoother({ alpha: 0.5, medianSize: 1, resetAfter: 3 });
    s.push(220);
    const eased = s.push(220 * Math.pow(2, 10 / 1200)); // +10 cents
    expect(eased).toBeGreaterThan(220);
    expect(eased).toBeLessThan(220 * Math.pow(2, 10 / 1200));
    expect(s.push(null)).not.toBeNull(); // brief dropout holds the value
    s.push(null);
    expect(s.push(null)).toBeNull();
  });

  it('computes medians', () => {
    expect(median([3, 1, 2])).toBe(2);
    expect(median([4, 1, 2, 3])).toBe(2.5);
  });
});

describe('nearestTarget', () => {
  const justBb = buildChord({ root: 'Bb2', voicing: 'major', tuning: 'just' });

  it('measures against the just third, not the ET third', () => {
    const etD3 = midiToFreq(50); // D3 in equal temperament
    const t = nearestTarget(etD3, justBb);
    expect(t.id).toBe('M3');
    expect(t.name).toBe('D3');
    expect(t.cents).toBeCloseTo(13.686, 2); // ET third is ~14 cents sharp of just
  });

  it('finds targets in other octaves', () => {
    const t = nearestTarget(justBb[2].freq * 2, justBb); // F4
    expect(t.id).toBe('P5');
    expect(t.name).toBe('F4');
    expect(t.cents).toBeCloseTo(0, 6);
    expect(nearestTarget(justBb[0].freq / 4, justBb).name).toBe('Bb0');
  });

  it('reports flat and sharp', () => {
    const r = justBb[0].freq;
    expect(nearestTarget(r * Math.pow(2, -8 / 1200), justBb).cents).toBeCloseTo(-8, 6);
    expect(nearestTarget(r * Math.pow(2, 5 / 1200), justBb).cents).toBeCloseTo(5, 6);
  });

  it('sticks to the previous target near the midpoint', () => {
    const fifth = buildChord({ root: 'C3', voicing: 'fifth' }); // C3 and G3
    // 350¢ above C3 is exactly halfway between C3 (0¢) and G3 (700¢).
    const justPastMid = midiToFreq(48 + 3.55); // 355¢ from C, 345¢ from G
    expect(nearestTarget(justPastMid, fifth).id).toBe('P5');
    // …but if we were already on C, a 10¢ advantage isn't enough to switch.
    expect(nearestTarget(justPastMid, fifth, 'R').id).toBe('R');
    // A clear advantage (> 15¢) does switch.
    expect(nearestTarget(midiToFreq(48 + 3.7), fifth, 'R').id).toBe('P5');
  });

  it('handles empty input', () => {
    expect(nearestTarget(100, [])).toBeNull();
    expect(nearestTarget(0, justBb)).toBeNull();
  });

  it('shifts octaves keeping spelling', () => {
    expect(shiftOctave('F#3', -2)).toBe('F#1');
    expect(shiftOctave('Bb2', 1)).toBe('Bb3');
  });
});

describe('history', () => {
  it('keeps only the last N seconds', () => {
    const h = createHistory(2);
    for (let t = 0; t <= 5; t += 0.5) h.push(t, t);
    expect(h.points()[0].t).toBe(3);
    expect(h.points().at(-1).t).toBe(5);
  });
});
