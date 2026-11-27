import { describe, expect, it } from 'vitest';
import { Library } from '../../src/state/library';
import { MemoryAdapter } from '../../src/storage/memory';
import { MemoryStore } from '../../src/storage/local';

const note = (text: string) => ({ text, updated: '2026-01-01' });

async function lib(drive = new MemoryAdapter()) {
  const l = new Library(drive, new MemoryStore());
  await l.load();
  return l;
}

describe('Library (registry + databases)', () => {
  it('starts empty and writes a registry', async () => {
    const drive = new MemoryAdapter();
    const l = await lib(drive);
    expect(l.registry.databases).toEqual([]);
    expect(await drive.readRegistry()).not.toBeNull();
  });

  it('creates, renames, archives and deletes', async () => {
    const drive = new MemoryAdapter();
    const l = await lib(drive);
    const e = await l.create('Admittance');
    expect(l.entry(e.id)?.name).toBe('Admittance');
    await expect(l.create('admittance')).rejects.toThrow(/already exists/);
    await l.rename(e.id, 'Admittance control');
    expect((await drive.listDatabases())[0]?.name).toBe('Admittance control');
    await l.setArchived(e.id, true);
    expect(l.entry(e.id)?.archived).toBe(true);
    await l.remove(e.id);
    expect(l.registry.databases).toHaveLength(0);
    expect(await drive.listDatabases()).toHaveLength(0); // folder in Drive trash
  });

  it('copies structure only, or everything', async () => {
    const l = await lib();
    const src = await l.create('Source');
    const s = await l.open(src.id);
    s.engine.apply([
      { op: 'set', col: 'tagdefs', id: 't1', doc: { name: 'pHRI', color: 3 } },
      { op: 'set', col: 'coldefs', id: 'c1', doc: { name: 'Robot', type: 'choice', options: ['UR5e'], fields: [], order: 0, hidden: false } },
      { op: 'set', col: 'papers', id: 'W1', doc: { title: 'A paper' } },
      { op: 'set', col: 'notes', id: 'W1', doc: note('n') },
    ]);
    await s.flush();
    expect(l.entry(src.id)?.stats).toEqual({ papers: 1, notes: 1 });

    const st = await l.create('Structure', { kind: 'structure', from: src.id });
    const c1 = await l.collectionsOf(st.id);
    expect(Object.keys(c1.tagdefs ?? {})).toEqual(['t1']);
    expect(Object.keys(c1.coldefs ?? {})).toEqual(['c1']);
    expect(c1.papers ?? {}).toEqual({});

    const dup = await l.duplicate(src.id);
    expect(dup.name).toBe('Source (copy)');
    const c2 = await l.collectionsOf(dup.id);
    expect(c2.papers?.W1).toMatchObject({ title: 'A paper' });
    expect(c2.notes?.W1).toMatchObject({ text: 'n' });
  });

  it('rebuilds a lost registry from the folders in Drive', async () => {
    const drive = new MemoryAdapter();
    const l1 = await lib(drive);
    await l1.create('One');
    await l1.create('Two');
    // registry.json lost: simulate with a fresh adapter state that keeps folders but no registry
    const raw = drive as unknown as { s: { files: Record<string, { kind: string }> } };
    for (const [id, f] of Object.entries(raw.s.files)) if (f.kind === 'registry') delete raw.s.files[id];
    const l2 = await lib(drive);
    expect(l2.registry.databases.map(d => d.name).sort()).toEqual(['One', 'Two']);
  });
});
