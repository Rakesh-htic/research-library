import { describe, expect, it } from 'vitest';
import { merge3 } from '../../src/core/merge';
import { migrate, migrateSnapshot } from '../../src/core/migrations';

describe('merge3', () => {
  it('takes the side that changed', () => {
    expect(merge3({ a: 1 }, { a: 1 }, { a: 2 }, 1, 2).value).toEqual({ a: 2 });
    expect(merge3({ a: 1 }, { a: 3 }, { a: 1 }, 1, 2).value).toEqual({ a: 3 });
  });
  it('merges different keys of nested objects (colvals.vals)', () => {
    const b = { vals: { c1: 'x', c2: 1 } };
    const l = { vals: { c1: 'x', c2: 5 } };
    const r = { vals: { c1: 'x', c2: 1, c3: true } };
    expect(merge3(b, l, r, 1, 2).value).toEqual({ vals: { c1: 'x', c2: 5, c3: true } });
  });
  it('text changed on both sides: keep local, report remote', () => {
    const m = merge3({ text: 'a' }, { text: 'local' }, { text: 'remote' }, 1, 2);
    expect(m.value).toEqual({ text: 'local' });
    expect(m.conflicts).toEqual([{ path: ['text'], local: 'local', remote: 'remote' }]);
  });
  it('non-text changed on both sides: last writer wins', () => {
    expect(merge3({ color: 1 }, { color: 2 }, { color: 3 }, 10, 20).value).toEqual({ color: 3 });
    expect(merge3({ color: 1 }, { color: 2 }, { color: 3 }, 30, 20).value).toEqual({ color: 2 });
  });
  it('delete vs edit: last writer wins', () => {
    expect(merge3({ t: 1 }, null, { t: 2 }, 5, 9).value).toEqual({ t: 2 });
    expect(merge3({ t: 1 }, null, { t: 2 }, 9, 5).value).toBeNull();
  });
});

describe('migrations', () => {
  const table = { 2: (d: Record<string, unknown>) => ({ ...d, added: true }), 3: (d: Record<string, unknown>) => ({ ...d, n: 3 }) };
  it('runs n-1 → n in order', () => {
    const r = migrate({ schema: 's', version: 1 }, 's', 3, table);
    expect(r).toMatchObject({ migrated: true, readOnly: false, from: 1, doc: { version: 3, added: true, n: 3 } });
  });
  it('newer data is read-only and untouched', () => {
    const r = migrate({ schema: 's', version: 9 }, 's', 3, table);
    expect(r.readOnly).toBe(true);
    expect(r.doc.version).toBe(9);
  });
  it('fails loudly on a gap or a wrong schema', () => {
    expect(() => migrate({ schema: 's', version: 1 }, 's', 4, table)).toThrow(/Missing migration/);
    expect(() => migrateSnapshot({ schema: 'other', version: 1 })).toThrow(/Not a/);
  });
});
