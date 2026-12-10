import { describe, it, expect } from 'vitest';
import { makeBackup, backupFilename, parseImport, BACKUP_APP } from '../src/store/backup.js';
import { DEFAULT_SETTINGS } from '../src/store/store.js';

describe('export', () => {
  it('wraps the whole state', () => {
    const b = makeBackup(DEFAULT_SETTINGS, new Date('2026-12-10T12:00:00Z'));
    expect(b.app).toBe(BACKUP_APP);
    expect(b.exportedAt).toBe('2026-12-10T12:00:00.000Z');
    expect(b.routines).toHaveLength(DEFAULT_SETTINGS.routines.length);
    expect(backupFilename(new Date(2026, 0, 5))).toBe('trombone-practice-2026-01-05.json');
  });
});

describe('import', () => {
  it('round-trips a backup', () => {
    const state = structuredClone(DEFAULT_SETTINGS);
    state.a4 = 442;
    const r = parseImport(JSON.stringify(makeBackup(state)));
    expect(r.kind).toBe('backup');
    expect(r.settings.a4).toBe(442);
    expect(r.settings.routines).toEqual(state.routines);
    expect(r.warnings).toEqual([]);
  });

  it('fills missing settings in an old backup', () => {
    const r = parseImport(JSON.stringify({ app: BACKUP_APP, a4: 441, routines: [] }));
    expect(r.settings.a4).toBe(441);
    expect(r.settings.drone.voicing).toBe('major');
  });

  it('accepts a single hand-written routine', () => {
    const r = parseImport('{ "name": "Mine", "exercises": [ { "start": "F2", "pattern": "0 7 12" } ] }');
    expect(r.kind).toBe('routines');
    expect(r.routines).toEqual([{ id: '', name: 'Mine', exercises: [{ start: 'F2', pattern: '0 7 12' }] }]);
  });

  it('accepts a list of routines, or a bare exercise', () => {
    expect(parseImport('[{"name":"A","exercises":[]},{"exercises":[]}]').routines.map((r) => r.name)).toEqual([
      'A',
      'Imported routine 2',
    ]);
    const bare = parseImport('{"name":"Slurs","pattern":"0 7"}');
    expect(bare.routines[0].name).toBe('Slurs');
    expect(bare.routines[0].exercises).toHaveLength(1);
  });

  it('imports exercises with problems but warns about them', () => {
    const r = parseImport('{"name":"Oops","exercises":[{"pattern":"0 x"}]}');
    expect(r.routines).toHaveLength(1);
    expect(r.warnings[0]).toMatch(/^Oops, exercise 1: Pattern, item 2/);
  });

  it('explains files it cannot use', () => {
    expect(() => parseImport('{nope')).toThrow(/isn't valid JSON/);
    expect(() => parseImport('{"hello":1}')).toThrow(/No routines found/);
    expect(() => parseImport('[{"name":"A"}]')).toThrow(/no "exercises" list/);
  });
});
