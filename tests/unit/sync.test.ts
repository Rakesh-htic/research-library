import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DbSession, type DbInfo } from '../../src/core/sync';
import { MemoryAdapter } from '../../src/storage/memory';
import { MemoryStore } from '../../src/storage/local';
import { StorageError } from '../../src/storage/types';
import { SNAPSHOT_VERSION } from '../../src/core/schemas';

const note = (text: string) => ({ text, updated: '2026-01-01' });

async function setup() {
  const drive = new MemoryAdapter();
  await drive.init();
  const ref = await drive.createDatabase('d1', 'Test DB');
  const info: DbInfo = { dbId: 'd1', folderId: ref.folderId, name: 'Test DB', created: '2026-01-01T00:00:00Z' };
  const device = async (store = new MemoryStore()) => {
    const s = await DbSession.open(drive, store, { ...info });
    s.pushDelay = 10_000_000; // tests push explicitly
    return s;
  };
  const a = await device();
  await a.createRemote();
  return { drive, info, device, a };
}

let sessions: DbSession[] = [];
beforeEach(() => {
  sessions = [];
});
afterEach(async () => {
  for (const s of sessions) await s.stop().catch(() => undefined);
});

describe('sync: push / pull', () => {
  it('pushes to Drive and a fresh device sees the data', async () => {
    const { a, device } = await setup();
    a.engine.apply([{ op: 'set', col: 'notes', id: 'W1', doc: note('hello $x$') }]);
    expect(a.state.kind).toBe('saving');
    await a.flush();
    expect(a.state.kind).toBe('saved');
    const b = await device();
    await b.pull({ deep: true });
    expect(b.engine.get('notes', 'W1')).toMatchObject({ text: 'hello $x$' });
  });

  it('local copy survives a reload before push (outbox in IndexedDB)', async () => {
    const { a, device } = await setup();
    const store = (a as unknown as { store: MemoryStore }).store;
    a.engine.apply([{ op: 'set', col: 'notes', id: 'W1', doc: note('unsaved') }]);
    await a.persisted();
    const again = await device(store);
    expect(again.engine.get('notes', 'W1')).toMatchObject({ text: 'unsaved' });
    expect(again.pending).toBe(1);
    await again.flush();
    expect(again.pending).toBe(0);
  });

  it('merges edits to different documents from two devices', async () => {
    const { a, device } = await setup();
    const b = await device();
    await b.pull({ deep: true });
    a.engine.apply([{ op: 'set', col: 'notes', id: 'W1', doc: note('from A') }]);
    b.engine.apply([{ op: 'set', col: 'notes', id: 'W2', doc: note('from B') }]);
    await a.flush();
    await b.flush(); // pulls A first, then pushes
    await a.pull();
    for (const s of [a, b]) {
      expect(s.engine.get('notes', 'W1')).toMatchObject({ text: 'from A' });
      expect(s.engine.get('notes', 'W2')).toMatchObject({ text: 'from B' });
    }
  });

  it('same text field on both sides: keeps local, stores remote as a conflict', async () => {
    const { a, device } = await setup();
    a.engine.apply([{ op: 'set', col: 'notes', id: 'W1', doc: note('base') }]);
    await a.flush();
    const b = await device();
    await b.pull({ deep: true });
    a.engine.now = () => Date.now() + 5000;
    a.engine.apply([{ op: 'set', col: 'notes', id: 'W1', doc: note('A text') }]);
    b.engine.apply([{ op: 'set', col: 'notes', id: 'W1', doc: note('B text') }]);
    await a.flush();
    await b.flush();
    expect(b.engine.get('notes', 'W1')).toMatchObject({ text: 'B text' });
    const conflicts = Object.values(b.engine.list('conflicts'));
    expect(conflicts).toHaveLength(1);
    expect(conflicts[0]).toMatchObject({ col: 'notes', docId: 'W1', path: ['text'], local: 'B text', remote: 'A text' });
    await a.pull();
    expect(a.engine.get('notes', 'W1')).toMatchObject({ text: 'B text' });
  });

  it('non-text field on both sides: last writer wins by event time', async () => {
    const { a, device } = await setup();
    a.engine.apply([{ op: 'set', col: 'tagdefs', id: 't1', doc: { name: 'RL', color: 0 } }]);
    await a.flush();
    const b = await device();
    await b.pull({ deep: true });
    a.engine.now = () => Date.now() + 60_000; // A's change is later
    a.engine.apply([{ op: 'set', col: 'tagdefs', id: 't1', doc: { name: 'RL', color: 5 } }]);
    b.engine.apply([{ op: 'set', col: 'tagdefs', id: 't1', doc: { name: 'RL', color: 2 } }]);
    await a.flush();
    await b.flush();
    expect(b.engine.get('tagdefs', 't1')).toMatchObject({ color: 5 });
    expect(Object.keys(b.engine.list('conflicts'))).toHaveLength(0);
  });
});

describe('sync: crash safety', () => {
  it('replays log events newer than the snapshot (chunk written, snapshot not)', async () => {
    const { a, drive, device } = await setup();
    const orig = drive.writeSnapshot.bind(drive);
    const spy = vi.spyOn(drive, 'writeSnapshot').mockImplementationOnce(async () => {
      throw new StorageError('boom', 'server', 500);
    });
    a.engine.apply([{ op: 'set', col: 'notes', id: 'W1', doc: note('crash-safe') }]);
    await a.flush();
    expect(a.state.kind).toBe('error');
    spy.mockImplementation(orig);
    // another device: snapshot does not have it, the log does
    const b = await device();
    await b.pull({ deep: true });
    expect(b.engine.get('notes', 'W1')).toMatchObject({ text: 'crash-safe' });
    // the first device retries: no duplicate lines in the log
    await a.flush();
    expect(a.state.kind).toBe('saved');
    const text = await drive.readChunk(a.ref, 1, a.writer);
    expect(text.trim().split('\n')).toHaveLength(1);
  });

  it('rolls to a new chunk after 2000 events', async () => {
    const { a, drive, device } = await setup();
    const ops = Array.from({ length: 2100 }, (_, i) => ({ op: 'set' as const, col: 'notes', id: 'W' + i, doc: note('n' + i) }));
    a.engine.apply(ops, { by: 'import', label: 'Import' });
    await a.flush();
    const chunks = await drive.listChunks(a.ref);
    expect(chunks.map(c => c.index)).toEqual([1, 2]);
    const b = await device();
    await b.pull({ deep: true });
    expect(Object.keys(b.engine.list('notes'))).toHaveLength(2100);
    b.engine.apply([{ op: 'set', col: 'notes', id: 'Wnew', doc: note('after roll') }]);
    await b.flush();
    await a.pull();
    expect(a.engine.get('notes', 'Wnew')).toMatchObject({ text: 'after roll' });
  });
});

describe('sync: failure states', () => {
  it('offline: keeps changes waiting, then syncs', async () => {
    const { a, drive } = await setup();
    drive.offline = true;
    a.engine.apply([{ op: 'set', col: 'notes', id: 'W1', doc: note('offline edit') }]);
    await a.flush();
    expect(a.state).toEqual({ kind: 'offline', pending: 1 });
    drive.offline = false;
    await a.flush();
    expect(a.state.kind).toBe('saved');
  });

  it('database deleted in Drive: missing, then recreate from the local copy', async () => {
    const { a, drive, device } = await setup();
    a.engine.apply([{ op: 'set', col: 'notes', id: 'W1', doc: note('keep me') }]);
    await a.flush();
    drive.dropSnapshot('d1');
    a.engine.apply([{ op: 'set', col: 'notes', id: 'W2', doc: note('new') }]);
    await a.flush();
    expect(a.state.kind).toBe('missing');
    await a.recreate();
    expect(a.state.kind).toBe('saved');
    const b = await device();
    (b.info as { folderId: string }).folderId = a.info.folderId;
    await b.pull({ deep: true });
    expect(b.engine.get('notes', 'W1')).toMatchObject({ text: 'keep me' });
    expect(b.engine.get('notes', 'W2')).toMatchObject({ text: 'new' });
  });

  it('snapshot from a newer app version: read-only', async () => {
    const { a, drive, device } = await setup();
    a.engine.apply([{ op: 'set', col: 'notes', id: 'W1', doc: note('x') }]);
    await a.flush();
    const snap = (await drive.readSnapshot(a.ref))!.doc as Record<string, unknown>;
    await drive.writeSnapshot(a.ref, { ...snap, version: SNAPSHOT_VERSION + 1 });
    const b = await device();
    await b.pull({ deep: true });
    expect(b.state.kind).toBe('readonly');
    expect(b.engine.get('notes', 'W1')).toMatchObject({ text: 'x' });
    expect(() => b.engine.apply([{ op: 'set', col: 'notes', id: 'W1', doc: note('y') }])).toThrow(/Read-only/);
  });

  it('no backup of an empty database', async () => {
    const { a, drive } = await setup();
    a.engine.apply([{ op: 'set', col: 'notes', id: 'W1', doc: note('x') }]);
    await a.flush();
    expect(drive.backupNames('d1')).toEqual([]);
  });

  it('daily backups keep the newest 30', async () => {
    const drive = new MemoryAdapter();
    await drive.init();
    const ref = await drive.createDatabase('d9', 'B');
    for (let d = 1; d <= 35; d++) await drive.writeBackup(ref, `2026-01-${String(d).padStart(2, '0')}`, { d }, 30);
    const names = drive.backupNames('d9');
    expect(names).toHaveLength(30);
    expect(names[0]).toBe('database-2026-01-06.json');
  });
});

describe('sync: history, purge, backups', () => {
  it('loadHistory = whole log in Drive + unsent; purge lines are pushed; backups listed and readable', async () => {
    const { a, device } = await setup();
    a.engine.apply([{ op: 'set', col: 'notes', id: 'W1', doc: { text: 'one', updated: '' } }]);
    await a.flush();
    // next day: the first save backs up the data as it was before (note 'one' present)
    (a as unknown as { local: { lastBackupDay: string } }).local.lastBackupDay = '2000-01-01';
    a.engine.apply([{ op: 'del', col: 'notes', id: 'W1' }], { label: 'del' });
    const before = await a.loadHistory();
    expect(before.map(e => e.op)).toEqual(['set', 'del']); // 1 pushed + 1 unsent
    await a.flush();
    a.engine.purge([before[1]!.act]);
    await a.flush();
    const b = await device();
    await b.pull({ deep: true });
    const all = await b.loadHistory();
    expect(all.map(e => e.op)).toEqual(['set', 'del', 'purge']);
    const bks = await b.listBackups();
    expect(bks).toHaveLength(1);
    const data = await b.readBackup(bks[0]!.fileId);
    expect(data.notes?.W1).toMatchObject({ text: 'one' });
  });
});

describe('sync: many writers (2.5)', () => {
  it('two devices saving at the same moment: nothing is lost', async () => {
    const { a, device } = await setup();
    const b = await device();
    await b.pull();
    a.engine.apply([{ op: 'set', col: 'notes', id: 'A', doc: note('from a') }]);
    b.engine.apply([{ op: 'set', col: 'notes', id: 'B', doc: note('from b') }]);
    // both push without seeing each other (the race a single shared log loses)
    await Promise.all([a.flush(), b.flush()]);
    await a.pull({ deep: true });
    await b.pull({ deep: true });
    for (const s of [a, b]) {
      expect(s.engine.get('notes', 'A')).toMatchObject({ text: 'from a' });
      expect(s.engine.get('notes', 'B')).toMatchObject({ text: 'from b' });
    }
    // a fresh device too
    const c = await device();
    await c.pull({ deep: true });
    expect(Object.keys(c.engine.list('notes')).sort()).toEqual(['A', 'B']);
    expect(a.writer).not.toBe(b.writer);
  });

  it('same document from two writers: every device ends with the newest edit, whatever order it reads', async () => {
    const { a, device } = await setup();
    const b = await device();
    await b.pull();
    a.engine.now = () => Date.parse('2026-03-01T10:00:00Z');
    b.engine.now = () => Date.parse('2026-03-01T10:00:05Z');
    a.engine.apply([{ op: 'set', col: 'marks', id: 'P1', doc: { stars: 2 } }]);
    b.engine.apply([{ op: 'set', col: 'marks', id: 'P1', doc: { stars: 4 } }]);
    await b.flush(); // the newer edit reaches Drive first
    await a.flush();
    await b.pull({ deep: true });
    const c = await device();
    await c.pull({ deep: true });
    for (const s of [a, b, c]) expect(s.engine.get('marks', 'P1')).toMatchObject({ stars: 4 });
  });

  it('a database from before 2.5 (one log, snapshot v1) keeps working and its old log stays readable', async () => {
    const drive = new MemoryAdapter();
    await drive.init();
    const ref = await drive.createDatabase('old', 'Old');
    const ev = (id: string, docId: string, text: string) => ({ id, t: '2026-01-01T00:00:00Z', act: 'a' + id, by: 'user', op: 'set', col: 'notes', docId, before: null, after: note(text) });
    const line1 = JSON.stringify(ev('01HZZZZZZZ0000000000000001-x', 'W1', 'in snapshot'));
    const line2 = JSON.stringify(ev('01HZZZZZZZ0000000000000002-x', 'W2', 'only in log'));
    await drive.writeChunk(ref, 1, line1 + '\n' + line2 + '\n'); // legacy writer ''
    await drive.writeSnapshot(ref, { schema: (await import('../../src/core/schemas')).SNAPSHOT_SCHEMA, version: 1, dbId: 'old', name: 'Old', created: '2026-01-01', saved: '2026-01-01', lastEventId: null, eventCount: 1, log: { chunks: [{ index: 1, count: 1 }] }, collections: { notes: { W1: note('in snapshot') } } });
    const info: DbInfo = { dbId: 'old', folderId: ref.folderId, name: 'Old', created: '2026-01-01' };
    const s = await DbSession.open(drive, new MemoryStore(), info);
    sessions.push(s);
    await s.pull({ deep: true });
    expect(s.state.kind).toBe('saved');
    expect(s.engine.get('notes', 'W2')).toMatchObject({ text: 'only in log' });
    s.engine.apply([{ op: 'set', col: 'notes', id: 'W3', doc: note('new') }]);
    await s.flush();
    // the old log is untouched; the new event went to this device's own log
    expect((await drive.readChunk(ref, 1)).trim().split('\n')).toHaveLength(2);
    expect(await drive.readChunk(ref, 1, s.writer)).toContain('W3');
    const snap = (await drive.readSnapshot(ref))!.doc as { version: number; log: { writers: Record<string, unknown> } };
    expect(snap.version).toBe(SNAPSHOT_VERSION);
    expect(Object.keys(snap.log.writers).sort()).toEqual(['', s.writer].sort());
    const hist = await s.loadHistory();
    expect(hist.map(e => (e.op === 'set' ? e.docId : ''))).toEqual(['W1', 'W2', 'W3']);
  });
});
