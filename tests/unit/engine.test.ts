import { describe, expect, it } from 'vitest';
import { Engine, GROUP_MS } from '../../src/core/engine';
import { ulid, ulidTime, eventId } from '../../src/core/ids';

const note = (text: string) => ({ text, updated: '2026-01-01' });

function engineAt(t0 = 1_000_000) {
  const e = new Engine();
  let now = t0;
  e.now = () => now;
  return { e, tick: (ms: number) => (now += ms) };
}

describe('ids', () => {
  it('ulid is sortable and encodes time', () => {
    const a = ulid(1000), b = ulid(1000), c = ulid(2000);
    expect(a < b && b < c).toBe(true);
    expect(ulidTime(c)).toBe(2000);
    expect(eventId()).toMatch(/^[0-9A-Z]{26}-[a-z0-9]{6}$/);
  });
});

describe('Engine.apply', () => {
  it('records before/after and skips no-ops', () => {
    const { e } = engineAt();
    const r1 = e.apply([{ op: 'set', col: 'notes', id: 'W1', doc: note('a') }]);
    expect(r1.events).toHaveLength(1);
    expect(r1.events[0]).toMatchObject({ op: 'set', col: 'notes', docId: 'W1', before: null, after: { text: 'a' } });
    const r2 = e.apply([{ op: 'set', col: 'notes', id: 'W1', doc: note('a') }]);
    expect(r2.act).toBeNull();
  });

  it('groups user writes within 600 ms into one action', () => {
    const { e, tick } = engineAt();
    const a = e.apply([{ op: 'set', col: 'notes', id: 'W1', doc: note('a') }]).act;
    tick(GROUP_MS - 10);
    const b = e.apply([{ op: 'set', col: 'notes', id: 'W1', doc: note('ab') }]).act;
    expect(b).toBe(a);
    tick(GROUP_MS + 1);
    const c = e.apply([{ op: 'set', col: 'notes', id: 'W1', doc: note('abc') }]).act;
    expect(c).not.toBe(a);
    expect(e.undoStack).toEqual([a, c]);
  });

  it('labelled writes are never grouped', () => {
    const { e, tick } = engineAt();
    const a = e.apply([{ op: 'set', col: 'notes', id: 'W1', doc: note('a') }]).act;
    tick(10);
    const b = e.apply([{ op: 'set', col: 'notes', id: 'W2', doc: note('b') }], { label: 'Bulk' }).act;
    expect(b).not.toBe(a);
  });

  it('is all-or-nothing', () => {
    const { e } = engineAt();
    e.apply([{ op: 'set', col: 'notes', id: 'W1', doc: note('keep') }]);
    expect(() =>
      e.apply([
        { op: 'set', col: 'notes', id: 'W1', doc: note('changed') },
        { op: 'set', col: 'tagdefs', id: 't1', doc: { name: 'x', color: 99 } },
      ]),
    ).toThrow(/tagdefs/);
    expect(e.get('notes', 'W1')).toMatchObject({ text: 'keep' });
  });

  it('undo / redo / revert', () => {
    const { e, tick } = engineAt();
    e.apply([{ op: 'set', col: 'notes', id: 'W1', doc: note('a') }]);
    tick(1000);
    const b = e.apply([{ op: 'set', col: 'notes', id: 'W1', doc: note('b') }]).act!;
    tick(1000);
    e.undo();
    expect(e.get('notes', 'W1')).toMatchObject({ text: 'a' });
    e.redo();
    expect(e.get('notes', 'W1')).toMatchObject({ text: 'b' });
    tick(1000);
    e.apply([{ op: 'del', col: 'notes', id: 'W1' }]);
    expect(e.get('notes', 'W1')).toBeNull();
    tick(1000);
    e.undo();
    expect(e.get('notes', 'W1')).toMatchObject({ text: 'b' });
    tick(1000);
    e.revert(b);
    expect(e.get('notes', 'W1')).toMatchObject({ text: 'a' });
    expect(e.canUndo().redo).toBe(0);
  });

  it('a new user write clears redo', () => {
    const { e, tick } = engineAt();
    e.apply([{ op: 'set', col: 'notes', id: 'W1', doc: note('a') }]);
    tick(1000);
    e.undo();
    expect(e.canUndo().redo).toBe(1);
    tick(1000);
    e.apply([{ op: 'set', col: 'notes', id: 'W2', doc: note('x') }]);
    expect(e.canUndo().redo).toBe(0);
  });

  it('file ops invert (upload → trash, trash → move back)', () => {
    const { e } = engineAt();
    const r = e.apply([{ op: 'file', kind: 'upload', to: 'pdfs/a.pdf', driveId: 'f1' }], { label: 'Attach PDF' });
    expect(e.inverse(r.events)).toEqual([{ op: 'file', kind: 'trash', from: 'pdfs/a.pdf', to: 'trash/a.pdf', driveId: 'f1' }]);
  });

  it('refuses writes when read-only', () => {
    const { e } = engineAt();
    e.readOnly = true;
    expect(() => e.apply([{ op: 'set', col: 'notes', id: 'W1', doc: note('a') }])).toThrow(/Read-only/);
  });
});

describe('engine (2.5): who and a clock that never goes back', () => {
  it('stores who on each event, and stamps after everything seen', async () => {
    const { Engine } = await import('../../src/core/engine');
    const { ulidTime } = await import('../../src/core/ids');
    const e = new Engine();
    e.who = 'priya@example.org';
    e.now = () => 1000;
    e.clockFloor = 5000; // an event from a device whose clock is ahead
    const r = e.apply([{ op: 'set', col: 'notes', id: 'W1', doc: { text: 'x', updated: '' } }]);
    expect(r.events[0]).toMatchObject({ who: 'priya@example.org' });
    expect(ulidTime(r.events[0]!.id)).toBe(5001);
  });
});
