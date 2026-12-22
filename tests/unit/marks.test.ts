// Paper marks: ops, config, travel with papers (delete / export / merge). SYNTHETIC data only.
import { describe, expect, it } from 'vitest';
import { Engine } from '../../src/core/engine';
import type { RLEvent } from '../../src/core/schemas';
import { DEFAULT_MARKS, markOf, marksConfig, nextStatus, othersMarks, setMarkOps, setMarksConfigOps, toggleFlag } from '../../src/modules/marks/marks';
import { deletePapersOps } from '../../src/modules/list/ops';
import { trashOf, restoreOps } from '../../src/modules/history/history';
import { makeBundle } from '../../src/exporters/rl-interchange';
import { planMerge } from '../../src/io/merge';

const paper = (title: string, doi: string) => ({ title, doi, date: '2025', year: 2025, venue: 'V', kind: 'Journal', authors: [], origin: 'seed' });

describe('marks', () => {
  it('set, merge patches, clear removes the doc', () => {
    const e = new Engine();
    e.apply([{ op: 'set', col: 'papers', id: 'A', doc: paper('A', '10.5555/a') }]);
    e.apply(setMarkOps(e.collections, 'A', { status: 'reading', stars: 4 }));
    e.apply(setMarkOps(e.collections, 'A', { flags: toggleFlag(markOf(e.collections, 'A'), 'important') }));
    expect(markOf(e.collections, 'A')).toEqual({ status: 'reading', stars: 4, flags: ['important'] });
    expect(setMarkOps(e.collections, 'A', { stars: 4 })).toEqual([]); // no change → no op
    e.apply(setMarkOps(e.collections, 'A', { status: '', stars: 0, flags: [] }));
    expect(e.get('marks', 'A')).toBeNull();
    expect(setMarkOps(e.collections, 'nope', { stars: 3 })).toEqual([]);
  });
  it('config: defaults, next status wraps to none', () => {
    expect(marksConfig({})).toEqual(DEFAULT_MARKS);
    const cfg = marksConfig({ settings: { db: { marks: { statuses: [{ id: 'x', name: 'X', color: 0 }] } } } });
    expect(cfg.statuses.map(s => s.id)).toEqual(['x']);
    expect(cfg.flags).toEqual(DEFAULT_MARKS.flags);
    expect(nextStatus(DEFAULT_MARKS, undefined)).toBe('toread');
    expect(nextStatus(DEFAULT_MARKS, 'reading')).toBe('read');
    expect(nextStatus(DEFAULT_MARKS, 'cited')).toBe('');
  });
  it('go to Trash with their paper and come back on Restore', () => {
    const e = new Engine();
    const log: RLEvent[] = [];
    e.subscribe(evs => log.push(...evs));
    e.apply([{ op: 'set', col: 'papers', id: 'A', doc: paper('A', '10.5555/a') }]);
    e.apply(setMarkOps(e.collections, 'A', { stars: 5 }));
    e.apply(deletePapersOps(e.collections, ['A']), { label: 'Delete' });
    expect(e.get('marks', 'A')).toBeNull();
    e.apply(restoreOps(trashOf(log, e.collections)[0]!, e.collections));
    expect(markOf(e.collections, 'A')).toEqual({ stars: 5 });
  });
  it('travel in exports and follow their paper on merge (matched by DOI under another id)', () => {
    const src = { papers: { A: paper('A', '10.5555/a'), B: paper('B', '10.5555/b') }, marks: { A: { stars: 4 }, B: { status: 'read' } } };
    const b = makeBundle(src, 'x', ['A']);
    expect(b.collections.marks).toEqual({ A: { stars: 4 } });
    const plan = planMerge({ papers: { Z9: paper('A again', '10.5555/a') } }, b);
    expect(plan.ops).toContainEqual({ op: 'set', col: 'marks', id: 'Z9', doc: { stars: 4 } });
    const keep = planMerge({ papers: { Z9: paper('A', '10.5555/a') }, marks: { Z9: { stars: 1 } } }, b, 'mine');
    expect(keep.ops.filter(o => o.op === 'set' && o.col === 'marks')).toEqual([]);
  });

  it('personal marks (2.7): each person their own, shared mark as the start, cleared stays cleared', () => {
    const e = new Engine();
    e.apply([{ op: 'set', col: 'papers', id: 'A', doc: paper('A', '10.5555/a') }]);
    e.apply(setMarkOps(e.collections, 'A', { status: 'read', stars: 2 })); // shared, before personal mode
    // off: `me` is ignored, the shared mark changes (old behaviour)
    e.apply(setMarkOps(e.collections, 'A', { stars: 3 }, 'ann@example.org'));
    expect(e.get('marks', 'A')).toEqual({ status: 'read', stars: 3 });
    e.apply(setMarksConfigOps(e.collections, { ...marksConfig(e.collections), personal: true }));
    expect(markOf(e.collections, 'A', 'ann@example.org')).toEqual({ status: 'read', stars: 3 }); // starts from shared
    e.apply(setMarkOps(e.collections, 'A', { stars: 5 }, 'ann@example.org'));
    e.apply(setMarkOps(e.collections, 'A', { status: '' }, 'bob@example.org'));
    expect(markOf(e.collections, 'A', 'ann@example.org')).toEqual({ status: 'read', stars: 5 });
    expect(markOf(e.collections, 'A', 'bob@example.org')).toEqual({ stars: 3 }); // cleared status stays cleared
    expect(markOf(e.collections, 'A', 'cat@example.org')).toEqual({ status: 'read', stars: 3 });
    expect(e.get('marks', 'A')).toEqual({ status: 'read', stars: 3 }); // shared untouched
    expect(othersMarks(e.collections, 'A', 'ann@example.org').map(o => o.who)).toEqual(['bob@example.org']);
    expect(setMarkOps(e.collections, 'A', { stars: 5 }, 'ann@example.org')).toEqual([]);
    // deleting the paper takes everyone's marks along
    e.apply(deletePapersOps(e.collections, ['A']));
    expect(Object.keys(e.collections.pmarks ?? {})).toEqual([]);
  });
});
