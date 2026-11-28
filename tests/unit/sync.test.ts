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
    const text = await drive.readChunk(a.ref, 1);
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
