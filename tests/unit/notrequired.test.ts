// "Not required" ticks → tag; trash auto-clear after 30 days. SYNTHETIC data only.
import { describe, expect, it } from 'vitest';
import { Engine } from '../../src/core/engine';
import type { RLEvent } from '../../src/core/schemas';
import { excludedToTag, excludedToTagOps } from '../../src/core/notRequired';
import { expiredTrash, trashOf, type Act } from '../../src/modules/history/history';
import { deletePapersOps, orderedPaperTags, removeTagCleanOps, reorderTagsOps, unusedTags } from '../../src/modules/list/ops';
import { tagDefs } from '../../src/core/model';

const paper = (title: string) => ({ title, date: '2025', year: 2025, venue: 'V', kind: 'Journal', authors: [], origin: 'seed' });

describe('Not required → tag', () => {
  it('live database: ticks become the tag in one action; existing tags kept; undo restores the ticks', () => {
    const e = new Engine();
    e.apply([
      { op: 'set', col: 'papers', id: 'A', doc: paper('A') },
      { op: 'set', col: 'papers', id: 'B', doc: paper('B') },
      { op: 'set', col: 'tagdefs', id: 't1', doc: { name: 'pHRI', color: 1 } },
      { op: 'set', col: 'papertags', id: 'A', doc: { tags: ['t1'] } },
      { op: 'set', col: 'excluded', id: 'A', doc: { title: 'A', date: '', ref: '' } },
      { op: 'set', col: 'excluded', id: 'gone', doc: { title: 'deleted paper', date: '', ref: '' } },
    ]);
    const ops = excludedToTagOps(e.collections, () => 'tNR');
    e.apply(ops, { by: 'import', label: 'Not required → tag' });
    expect(e.get('tagdefs', 'tNR')).toEqual({ name: 'Not required', color: 7 });
    expect(e.get('papertags', 'A')).toEqual({ tags: ['t1', 'tNR'] });
    expect(e.get('papertags', 'B')).toBeNull();
    expect(Object.keys(e.collections.excluded ?? {})).toEqual([]);
    expect(excludedToTagOps(e.collections, () => 'x')).toEqual([]); // nothing left to do
    e.undo();
    expect(Object.keys(e.collections.excluded ?? {}).sort()).toEqual(['A', 'gone']);
  });
  it('reuses an existing "Not required" tag (any case)', () => {
    const e = new Engine();
    e.apply([
      { op: 'set', col: 'papers', id: 'A', doc: paper('A') },
      { op: 'set', col: 'tagdefs', id: 'tx', doc: { name: 'not required', color: 2 } },
      { op: 'set', col: 'excluded', id: 'A', doc: { title: 'A', date: '', ref: '' } },
    ]);
    e.apply(excludedToTagOps(e.collections, () => 'new'));
    expect(Object.keys(e.collections.tagdefs!)).toEqual(['tx']);
    expect(e.get('papertags', 'A')).toEqual({ tags: ['tx'] });
  });
  it('bundle: copy without excluded, tag added', () => {
    const c = { papers: { A: paper('A') }, excluded: { A: { title: 'A' } } };
    const out = excludedToTag(c);
    expect(out.excluded).toBeUndefined();
    expect(out.tagdefs).toEqual({ __notrequired: { name: 'Not required', color: 7 } });
    expect(out.papertags).toEqual({ A: { tags: ['__notrequired'] } });
    expect(c.excluded).toBeDefined(); // input untouched
  });
});

describe('delete + trash', () => {
  it('deleting papers lands in Trash; entries older than 30 days expire', () => {
    const e = new Engine();
    const log: RLEvent[] = [];
    e.subscribe(evs => log.push(...evs));
    e.apply([
      { op: 'set', col: 'papers', id: 'A', doc: paper('A') },
      { op: 'set', col: 'papers', id: 'B', doc: paper('B') },
      { op: 'set', col: 'notes', id: 'A', doc: { text: 'n', updated: '' } },
    ]);
    e.apply(deletePapersOps(e.collections, ['A', 'B']), { label: 'Delete 2 papers' });
    expect(Object.keys(e.collections.papers ?? {})).toEqual([]);
    const acts = trashOf(log, e.collections);
    expect(acts).toHaveLength(1);
    expect(acts[0]!.events.map(x => (x.op === 'del' ? `${x.col}/${x.docId}` : '')).sort()).toEqual(['notes/A', 'papers/A', 'papers/B']);
    const day = 86_400_000;
    const now = Date.parse(acts[0]!.t);
    expect(expiredTrash(acts, now + 29 * day)).toEqual([]);
    expect(expiredTrash(acts, now + 31 * day).map((a: Act) => a.act)).toEqual([acts[0]!.act]);
  });
});

describe('tags: clean-up and order', () => {
  it('removing a tag from its last paper deletes the tag; still used → kept', () => {
    const c = { tagdefs: { t1: { name: 'tagg', color: 0 }, t2: { name: 'keep', color: 1 } }, papertags: { A: { tags: ['t1', 't2'] }, B: { tags: ['t2'] } } };
    expect(removeTagCleanOps(c, 'A', 't1')).toEqual([{ op: 'set', col: 'papertags', id: 'A', doc: { tags: ['t2'] } }, { op: 'del', col: 'tagdefs', id: 't1' }]);
    expect(removeTagCleanOps(c, 'A', 't2')).toEqual([{ op: 'set', col: 'papertags', id: 'A', doc: { tags: ['t1'] } }]);
    expect(unusedTags({ ...c, tagdefs: { ...c.tagdefs, t3: { name: 'lonely', color: 2 } } })).toEqual(['t3']);
  });
  it('arranged order is used for the tag list and on each paper; unarranged tags go A→Z after', () => {
    const c = { tagdefs: { a: { name: 'zeta', color: 0 }, b: { name: 'alpha', color: 0 }, d: { name: 'mid', color: 0 } }, papertags: { P: { tags: ['b', 'a', 'd'] } } };
    expect(tagDefs(c).map(t => t.name)).toEqual(['alpha', 'mid', 'zeta']);
    const ops = reorderTagsOps(c, ['a', 'b']);
    const c2 = { ...c, tagdefs: { ...c.tagdefs, a: { ...c.tagdefs.a, order: 1 }, b: { ...c.tagdefs.b, order: 2 } } };
    expect(ops).toHaveLength(2);
    expect(tagDefs(c2).map(t => t.name)).toEqual(['zeta', 'alpha', 'mid']);
    expect(orderedPaperTags(c2, 'P')).toEqual(['a', 'b', 'd']);
  });
});
