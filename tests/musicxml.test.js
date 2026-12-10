// @vitest-environment happy-dom
import { describe, it, expect } from 'vitest';
import { deflateRawSync } from 'node:zlib';
import { scoreToExercise, formatBeats } from '../src/import/musicxml.js';
import { readMxl, isZip } from '../src/import/mxl.js';
import { readImportFiles } from '../src/import/importFile.js';
import { parsePattern } from '../src/theory/pattern.js';
import { normalizeExercise, validateExercise } from '../src/routine/exercise.js';

// ── Tiny score builder ───────────────────────────────────────
// note('Bb2', 2) = Bb2 for 2 divisions; 'r' = rest. Options: tie, chord, grace, voice.
const DIV = 2; // divisions per quarter
function note(pitch, dur, opts = {}) {
  const ties = [opts.tieStop && 'stop', opts.tieStart && 'start'].filter(Boolean);
  if (pitch === 'r') return `<note><rest/><duration>${dur}</duration><voice>${opts.voice ?? 1}</voice></note>`;
  const m = /^([A-G])(bb|b|##|#)?(\d)$/.exec(pitch);
  const alter = { bb: -2, b: -1, '#': 1, '##': 2 }[m[2]] ?? 0;
  return `<note>${opts.grace ? '<grace/>' : ''}${opts.chord ? '<chord/>' : ''}<pitch><step>${m[1]}</step>${
    alter ? `<alter>${alter}</alter>` : ''
  }<octave>${m[3]}</octave></pitch>${opts.grace ? '' : `<duration>${dur}</duration>`}${ties
    .map((t) => `<tie type="${t}"/>`)
    .join('')}<voice>${opts.voice ?? 1}</voice></note>`;
}
function score({ title = 'Test', time = [4, 4], tempo = null, metronome = null, measures, parts = 1, extraFirst = '', key = null }) {
  const keyXml = key ? `<key><fifths>${key[0]}</fifths>${key[1] ? `<mode>${key[1]}</mode>` : ''}</key>` : '';
  const attrs = `<attributes><divisions>${DIV}</divisions>${keyXml}${
    time ? `<time><beats>${time[0]}</beats><beat-type>${time[1]}</beat-type></time>` : ''
  }<clef><sign>F</sign><line>4</line></clef></attributes>`;
  const dir =
    (tempo ? `<direction><sound tempo="${tempo}"/></direction>` : '') +
    (metronome
      ? `<direction><direction-type><metronome><beat-unit>${metronome[0]}</beat-unit>${metronome[2] ? '<beat-unit-dot/>' : ''}<per-minute>${metronome[1]}</per-minute></metronome></direction-type></direction>`
      : '');
  const body = measures.map((m, i) => `<measure number="${i + 1}">${i === 0 ? attrs + dir + extraFirst : ''}${m.join('')}</measure>`).join('');
  const partXml = Array.from({ length: parts }, (_, i) => `<part id="P${i + 1}">${body}</part>`).join('');
  const list = Array.from({ length: parts }, (_, i) => `<score-part id="P${i + 1}"><part-name>${i ? 'Piano' : 'Bass Trombone'}</part-name></score-part>`).join('');
  return `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE score-partwise PUBLIC "-//Recordare//DTD MusicXML 4.0 Partwise//EN" "http://www.musicxml.org/dtds/partwise.dtd">
<score-partwise version="4.0"><work><work-title>${title}</work-title></work><part-list>${list}</part-list>${partXml}</score-partwise>`;
}
const q = DIV; // quarter
const playable = (ex) => validateExercise(normalizeExercise(ex));

describe('scoreToExercise', () => {
  it('turns a simple slur into a pattern relative to the first note', () => {
    const xml = score({
      title: 'Bb slur',
      tempo: 80,
      measures: [
        [note('Bb2', q), note('F3', q), note('Bb3', q), note('D4', q)],
        [note('Bb3', q), note('F3', q), note('Bb2', 2 * q), ],
      ],
    });
    const { exercise, warnings, title } = scoreToExercise(xml);
    expect(title).toBe('Bb slur');
    expect(exercise).toMatchObject({ name: 'Bb slur', start: 'Bb2', meter: '4/4', tempo: 80, beat: 1 });
    expect(exercise.pattern).toBe('0 7 12 16 | 12 7 0:2');
    expect(warnings).toEqual([]);
    expect(parsePattern(exercise.pattern).errors).toEqual([]);
    expect(playable(exercise)).toEqual([]);
  });

  it('reads rests, dotted rhythms and a dotted-quarter metronome mark', () => {
    const xml = score({
      time: [6, 8],
      metronome: ['quarter', 60, true],
      measures: [[note('F2', 3), note('G2', 1), note('A2', 2), 'r' && note('r', 2), note('Bb2', 4)]],
    });
    const { exercise, warnings } = scoreToExercise(xml);
    expect(exercise.meter).toBe('3/4');
    expect(exercise.tempo).toBe(90); // dotted quarter = 60 → 90 quarters
    expect(exercise.pattern).toBe('0:1.5 2:0.5 4 | r 5:2');
    expect(warnings.some((w) => w.includes('6/8 was imported as 3/4'))).toBe(true);
  });

  it('joins ties across bar lines and keeps the spelling of the first note', () => {
    const xml = score({
      measures: [
        [note('Eb3', 2 * q), note('G3', q), note('Bb3', q, { tieStart: true })],
        [note('Bb3', q, { tieStop: true }), note('Eb3', 3 * q)],
      ],
    });
    const { exercise } = scoreToExercise(xml);
    expect(exercise.start).toBe('Eb3');
    // Lengths: 2 1 2 (tied across the bar line) 3. Half notes are most common.
    expect(exercise.beat).toBe(2);
    expect(exercise.pattern).toBe('0 4:1 7 0:3');
  });

  it('turns a pickup bar into the pickup setting', () => {
    const xml = score({
      time: [3, 4],
      measures: [[note('F2', q)], [note('Bb2', q), note('D3', q), note('F3', q)], [note('Bb3', 3 * q)]],
    });
    const { exercise, warnings } = scoreToExercise(xml);
    expect(exercise.start).toBe('F2');
    expect(exercise.pattern).toBe('0 | 5 9 12 | 17:3');
    expect(exercise.pickup).toBe(1);
    expect(warnings).toEqual([]);
  });

  it('keeps the first note of chords, drops grace notes, second voice and other parts — with warnings', () => {
    const xml = score({
      parts: 2,
      measures: [
        [
          note('C3', 0, { grace: true }),
          note('Bb2', 4 * q),
          note('D3', 4 * q, { chord: true }),
          '<backup><duration>8</duration></backup>',
          note('F2', 4 * q, { voice: 2 }),
        ],
      ],
    });
    const { exercise, warnings } = scoreToExercise(xml);
    expect(exercise.pattern).toBe('0:4');
    expect(warnings.join(' ')).toMatch(/2 parts.*Bass Trombone/);
    expect(warnings.join(' ')).toMatch(/Grace notes/);
    expect(warnings.join(' ')).toMatch(/first written note/);
    expect(warnings.join(' ')).toMatch(/first voice/);
  });

  it('drops trailing rests, defaults tempo and meter, uses eighths as the default length', () => {
    const xml = score({
      time: null,
      measures: [[note('C3', 1), note('D3', 1), note('E3', 1), note('F3', 1), note('G3', 4), note('r', 8)]],
    });
    const { exercise, warnings } = scoreToExercise(xml);
    expect(exercise.beat).toBe(0.5);
    expect(exercise.pattern).toBe('0 2 4 5 7:2');
    expect(exercise.tempo).toBe(72);
    expect(exercise.meter).toBe('4/4');
    expect(warnings.join(' ')).toMatch(/No time signature/);
  });

  it('writes triplets as fractions the pattern parser understands', () => {
    // divisions 3 per quarter: an eighth-note triplet is 1 division each.
    const xml = score({ measures: [[note('C3', 1), note('D3', 1), note('E3', 1), note('F3', 9)]] }).replaceAll(
      `<divisions>${DIV}</divisions>`,
      '<divisions>3</divisions>',
    );
    const { exercise } = scoreToExercise(xml);
    expect(exercise.pattern).toBe('0:1/3 2:1/3 4:1/3 5:3');
    const parsed = parsePattern(exercise.pattern);
    expect(parsed.errors).toEqual([]);
    expect(parsed.events.reduce((t, e) => t + e.beats, 0)).toBeCloseTo(4);
  });

  it('treats a bar marked implicit as a pickup even when it is the only bar, but not an ordinary short bar', () => {
    const short = score({ measures: [[note('F2', q), note('Bb2', q)]] });
    expect(scoreToExercise(short).exercise.pickup).toBeUndefined();
    const marked = short.replace('<measure number="1">', '<measure number="0" implicit="yes">');
    expect(scoreToExercise(marked).exercise).toMatchObject({ pattern: '0 5', pickup: 2 });
  });

  it('leaves rests at the start of a pickup bar out of the pickup', () => {
    const xml = score({ measures: [[note('r', 2 * q), note('F2', q)], [note('Bb2', 4 * q)]] });
    expect(scoreToExercise(xml).exercise).toMatchObject({ pattern: '0 | 5:4', pickup: 1 });
  });

  it('uses the key signature’s tonic as the start note, so a pickup on the 5th is -5', () => {
    const xml = score({
      key: [-2, 'major'],
      measures: [[note('F2', q)], [note('Bb2', q), note('D3', q), note('F3', q), note('Bb3', q)], [note('Bb2', 4 * q)]],
    }).replace('<measure number="1">', '<measure number="0" implicit="yes">');
    const { exercise } = scoreToExercise(xml);
    expect(exercise.start).toBe('Bb2');
    expect(exercise.pattern).toBe('-5 | 0 4 7 12 | 0:4');
    expect(exercise.pickup).toBe(1);
    expect(exercise.keySignature).toBeUndefined();
    expect(playable(exercise)).toEqual([]);
  });

  it('picks the tonic octave nearest the first note', () => {
    // Eb major, first note G3: Eb3 (4 below) is nearer than Eb4 (8 above).
    const xml = score({ key: [-3], measures: [[note('G3', q), note('Bb3', q), note('Eb4', 2 * q)]] });
    const { exercise } = scoreToExercise(xml);
    expect(exercise.start).toBe('Eb3');
    expect(exercise.pattern).toBe('4 7 12:2');
  });

  it('handles minor keys with a minor backing chord and written accidentals', () => {
    const xml = score({ key: [-3, 'minor'], measures: [[note('C3', q), note('Eb3', q), note('G3', q), note('C3', q)]] });
    const { exercise, warnings } = scoreToExercise(xml);
    expect(exercise.start).toBe('C3');
    expect(exercise.pattern).toBe('0 3 7 0');
    expect(exercise.keySignature).toBe(false);
    expect(exercise.backing).toEqual({ voicing: 'minor' });
    expect(warnings.join(' ')).toMatch(/C minor/);
    expect(playable(exercise)).toEqual([]);
  });

  it('explains files it cannot use', () => {
    expect(() => scoreToExercise('<html><body/></html>')).toThrow(/isn’t a MusicXML score/);
    expect(() => scoreToExercise('<score-timewise/>')).toThrow(/timewise/);
    expect(() => scoreToExercise('<score-partwise><part id="P1"><measure/></part></score-partwise>')).toThrow(/No notes/);
    expect(() => scoreToExercise(score({ time: [5, 8], measures: [[note('C3', 5)]] }))).toThrow(/5\/8 isn’t supported/);
  });

  it('formats lengths', () => {
    expect(formatBeats(2)).toBe('2');
    expect(formatBeats(1.5)).toBe('1.5');
    expect(formatBeats(0.75)).toBe('0.75');
    expect(formatBeats(2 / 3)).toBe('2/3');
  });
});

// ── .mxl (zip) ───────────────────────────────────────────────
function zip(files) {
  const enc = new TextEncoder();
  const locals = [];
  const centrals = [];
  let offset = 0;
  for (const [name, text, compress] of files) {
    const nameBytes = enc.encode(name);
    const raw = enc.encode(text);
    const data = compress ? deflateRawSync(raw) : raw;
    const local = new Uint8Array(30 + nameBytes.length + data.length);
    const lv = new DataView(local.buffer);
    lv.setUint32(0, 0x04034b50, true);
    lv.setUint16(8, compress ? 8 : 0, true);
    lv.setUint32(18, data.length, true);
    lv.setUint32(22, raw.length, true);
    lv.setUint16(26, nameBytes.length, true);
    local.set(nameBytes, 30);
    local.set(data, 30 + nameBytes.length);
    const central = new Uint8Array(46 + nameBytes.length);
    const cv = new DataView(central.buffer);
    cv.setUint32(0, 0x02014b50, true);
    cv.setUint16(10, compress ? 8 : 0, true);
    cv.setUint32(20, data.length, true);
    cv.setUint32(24, raw.length, true);
    cv.setUint16(28, nameBytes.length, true);
    cv.setUint32(42, offset, true);
    central.set(nameBytes, 46);
    locals.push(local);
    centrals.push(central);
    offset += local.length;
  }
  const cdSize = centrals.reduce((t, c) => t + c.length, 0);
  const end = new Uint8Array(22);
  const ev = new DataView(end.buffer);
  ev.setUint32(0, 0x06054b50, true);
  ev.setUint16(8, files.length, true);
  ev.setUint16(10, files.length, true);
  ev.setUint32(12, cdSize, true);
  ev.setUint32(16, offset, true);
  const out = new Uint8Array(offset + cdSize + 22);
  let p = 0;
  for (const part of [...locals, ...centrals, end]) {
    out.set(part, p);
    p += part.length;
  }
  return out;
}

const slur = score({ title: 'Zipped slur', measures: [[note('Bb2', q), note('F3', q), note('Bb3', 2 * q)]] });
const container = `<?xml version="1.0"?><container><rootfiles><rootfile full-path="score/slur.musicxml"/></rootfiles></container>`;

describe('.mxl', () => {
  it('finds the score through META-INF/container.xml and inflates it', async () => {
    const bytes = zip([
      ['mimetype', 'application/vnd.recordare.musicxml', false],
      ['META-INF/container.xml', container, true],
      ['score/slur.musicxml', slur, true],
    ]);
    expect(isZip(bytes)).toBe(true);
    expect(scoreToExercise(await readMxl(bytes)).exercise.pattern).toBe('0 7 12:2');
  });

  it('falls back to the first score file without a container', async () => {
    const bytes = zip([['slur.xml', slur, false]]);
    expect(await readMxl(bytes)).toContain('Zipped slur');
  });

  it('rejects a damaged archive', async () => {
    await expect(readMxl(new Uint8Array([0x50, 0x4b, 3, 4, 0, 0]))).rejects.toThrow(/damaged/);
  });
});

// ── File import entry point ──────────────────────────────────
const enc = (s) => new TextEncoder().encode(s);

describe('readImportFiles', () => {
  it('makes a one-exercise routine named after the score', async () => {
    const r = await readImportFiles([{ name: 'slur.musicxml', bytes: enc(slur) }]);
    expect(r.kind).toBe('score');
    expect(r.routines).toHaveLength(1);
    expect(r.routines[0].name).toBe('Zipped slur');
    expect(r.routines[0].exercises[0].pattern).toBe('0 7 12:2');
    expect(r.warnings).toEqual([]);
  });

  it('combines several scores into one routine in file-name order', async () => {
    const a = score({ title: 'Second', measures: [[note('F3', 4 * q)]] });
    const b = score({ title: 'First', measures: [[note('Bb2', 4 * q)]] });
    const r = await readImportFiles([
      { name: '2 long tone.musicxml', bytes: enc(a) },
      { name: '1 long tone.mxl', bytes: zip([['x.musicxml', b, true]]) },
    ]);
    expect(r.routines[0].name).toBe('Imported scores');
    expect(r.routines[0].exercises.map((e) => e.name)).toEqual(['First', 'Second']);
  });

  it('flags exercises that fall outside the default range', async () => {
    const high = score({ title: 'High', measures: [[note('Bb4', 4 * q)]] });
    const r = await readImportFiles([{ name: 'high.musicxml', bytes: enc(high) }]);
    expect(r.warnings.length).toBeGreaterThan(0);
  });

  it('still reads JSON backups and routines', async () => {
    const r = await readImportFiles([{ name: 'r.json', bytes: enc(JSON.stringify({ name: 'J', exercises: [{ pattern: '0 7' }] })) }]);
    expect(r.kind).toBe('routines');
    expect(r.routines[0].name).toBe('J');
  });
});
