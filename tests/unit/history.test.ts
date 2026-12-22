import { describe, expect, it } from 'vitest';
import { Engine } from '../../src/core/engine';
import type { RLEvent } from '../../src/core/schemas';
import { actSummary, actsOf, evText, restoreBackupOps, restoreOps, trashOf } from '../../src/modules/history/history';

function eng() {
  const e = new Engine();
  let now = 1_000_000;
  e.now = () => (now += 1000);
  const log: RLEvent[] = [];
  e.subscribe(evs => log.push(...evs));
  e.apply([{ op: 'set', col: 'papers', id: 'W1', doc: { title: 'Energy tank control' } }], { by: 'import', label: 'Import' });
  return { e, log };
}

describe('history', () => {
  it('describes events like the desktop app', () => {
    const { e, log } = eng();
    e.apply([{ op: 'set', col: 'notes', id: 'W1', doc: { text: 'a' } }]);
    e.apply([{ op: 'set', col: 'notes', id: 'W1', doc: { text: 'ab' } }]);
    e.apply([{ op: 'set', col: 'excluded', id: 'W1', doc: { title: 'Energy tank control' } }]);
    e.apply([{ op: 'set', col: 'tagdefs', id: 't1', doc: { name: 'pHRI', color: 1 } }]);
    const c = e.collections;
    const texts = log.map(x => evText(x as never, c));
    expect(texts).toEqual([
      'Added paper “Energy tank control”',
      'New note on “Energy tank control”',
      'Edited note on “Energy tank control”',
      'Not required: “Energy tank control”',
      'Created tag “pHRI”',
    ]);
  });
  it('groups actions newest first with a summary line', () => {
    const { e, log } = eng();
    e.apply(
      [
        { op: 'set', col: 'papertags', id: 'W1', doc: { tags: ['t1'] } },
        { op: 'set', col: 'tagdefs', id: 't1', doc: { name: 'RL', color: 0 } },
      ],
      { label: 'Tag “RL”' },
    );
    const acts = actsOf(log);
    expect(acts).toHaveLength(2);
    expect(acts[0]!.events.map(x => (x.op === 'file' ? 'file' : x.col))).toEqual(['tagdefs', 'papertags']); // ranked
    expect(actSummary(acts[0]!, e.collections)).toBe('Tag “RL”: Created tag “RL”');
  });
  it('revert any old action (history loaded)', () => {
    const { e, log } = eng();
    const a = e.apply([{ op: 'set', col: 'notes', id: 'W1', doc: { text: 'old' } }]).act!;
    e.apply([{ op: 'set', col: 'tagdefs', id: 't1', doc: { name: 'x', color: 0 } }]);
    const fresh = new Engine(e.collections); // a new session knows nothing…
    fresh.rememberEvents(log); // …until History loads the log
    fresh.revert(a);
    expect(fresh.get('notes', 'W1')).toBeNull();
    expect(fresh.get('tagdefs', 't1')).not.toBeNull();
  });
});

describe('trash', () => {
  it('lists deletions still gone, restores them, and hides purged ones', () => {
    const { e, log } = eng();
    e.apply([{ op: 'set', col: 'tagdefs', id: 't1', doc: { name: 'a', color: 0 } }]);
    e.apply([{ op: 'set', col: 'notes', id: 'W1', doc: { text: 'n' } }]);
    e.apply([{ op: 'del', col: 'tagdefs', id: 't1' }], { label: 'Delete tag' });
    e.apply([{ op: 'del', col: 'notes', id: 'W1' }], { label: 'Delete note' });
    let tr = trashOf(log, e.collections);
    expect(tr.map(a => a.label)).toEqual(['Delete note', 'Delete tag']);
    e.apply(restoreOps(tr[1]!, e.collections), { by: 'restore', label: 'Restore from trash', ref: tr[1]!.act });
    expect(e.get('tagdefs', 't1')).toEqual({ name: 'a', color: 0 });
    tr = trashOf(log, e.collections);
    expect(tr.map(a => a.label)).toEqual(['Delete note']);
    e.purge(tr.map(a => a.act));
    expect(trashOf(log, e.collections)).toEqual([]);
    expect(log.some(x => x.op === 'purge')).toBe(true); // the log keeps everything
  });
  it('a doc deleted twice shows once (latest deletion)', () => {
    const { e, log } = eng();
    for (let i = 0; i < 2; i++) {
      e.apply([{ op: 'set', col: 'notes', id: 'W1', doc: { text: 'v' + i } }], { label: 'set' + i });
      e.apply([{ op: 'del', col: 'notes', id: 'W1' }], { label: 'del' + i });
    }
    const tr = trashOf(log, e.collections);
    expect(tr).toHaveLength(1);
    expect(tr[0]!.label).toBe('del1');
  });
});

describe('backups', () => {
  it('restore backup = one action that makes data equal to the backup', () => {
    const { e } = eng();
    const backup = JSON.parse(JSON.stringify(e.collections));
    e.apply([{ op: 'set', col: 'notes', id: 'W1', doc: { text: 'later' } }]);
    e.apply([{ op: 'set', col: 'papers', id: 'W1', doc: { title: 'Renamed' } }], { label: 'x' });
    const r = e.apply(restoreBackupOps(e.collections, backup), { by: 'restore', label: 'Restore backup' });
    expect(r.events).toHaveLength(2);
    expect(e.get('notes', 'W1')).toBeNull();
    expect(e.get('papers', 'W1')).toMatchObject({ title: 'Energy tank control' });
    e.undo();
    expect(e.get('notes', 'W1')).toMatchObject({ text: 'later' });
  });
});

import { whoLabel } from '../../src/modules/history/history';
describe('who made a change (2.5)', () => {
  it('you, another person, or the kind of change', () => {
    expect(whoLabel({ by: 'user' }, 'me@example.org')).toBe('you');
    expect(whoLabel({ by: 'user', who: 'Me@example.org' }, 'me@example.org')).toBe('you');
    expect(whoLabel({ by: 'user', who: 'priya.k@example.org' }, 'me@example.org')).toBe('priya k');
    expect(whoLabel({ by: 'undo', who: 'priya.k@example.org' }, 'me@example.org')).toBe('priya k · undo');
    expect(whoLabel({ by: 'import' }, null)).toBe('import');
  });
});
