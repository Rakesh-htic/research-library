// Copy / Move bundles, Recent merge. SYNTHETIC data only.
import { describe, expect, it } from 'vitest';
import type { Collections } from '../../src/core/schemas';
import { findDups, selectionBundle, withoutPapers } from '../../src/modules/transfer/transfer';
import { mergeRecent, touched } from '../../src/modules/recent/recent';

const paper = (title: string, doi: string) => ({ title, doi, date: '2025', year: 2025, venue: 'V', kind: 'Journal', authors: [], origin: 'seed' });
const src: Collections = {
  papers: { A: paper('Energy tank admittance control', '10.5555/a'), B: paper('Impedance learning for contact', '10.5555/b'), C: paper('Unrelated', '10.5555/c') },
  tagdefs: { t1: { name: 'pHRI', color: 1 }, t2: { name: 'unused', color: 2 } },
  papertags: { A: { tags: ['t1'] } },
  coldefs: { c1: { name: 'Robot', type: 'text', order: 1 }, c2: { name: 'Empty', type: 'text', order: 2 } },
  colvals: { B: { vals: { c1: 'UR5e' } } },
  notes: { A: { text: 'n', updated: '' } },
  stickies: { s1: { text: 'db note', color: 0, order: 1 } },
  settings: { db: { rowsPerPage: 25 } },
};

describe('selection bundle', () => {
  it('only the chosen papers, with only the tags / columns they use; no settings or sticky notes', () => {
    const b = selectionBundle(src, 'Src', ['A', 'B']);
    expect(Object.keys(b.collections.papers!)).toEqual(['A', 'B']);
    expect(Object.keys(b.collections.tagdefs!)).toEqual(['t1']);
    expect(Object.keys(b.collections.coldefs!)).toEqual(['c1']);
    expect(b.collections.settings).toBeUndefined();
    expect(b.collections.stickies).toBeUndefined();
    const w = withoutPapers(b, new Set(['A']));
    expect(Object.keys(w.collections.papers!)).toEqual(['B']);
    expect(w.collections.notes).toEqual({});
  });
  it('finds papers the target already has (by DOI, under another id)', () => {
    const target: Collections = { papers: { X9: paper('Energy tank admittance control (preprint)', '10.5555/a') } };
    expect(findDups(target, selectionBundle(src, 'Src', ['A', 'B']))).toEqual([{ pid: 'A', targetPid: 'X9', title: 'Energy tank admittance control (preprint)' }]);
  });
});

describe('recent', () => {
  it('touch records the kind and time; merge keeps the newest of each kind per paper', () => {
    let a = touched({}, 'P', 'read', '2026-12-01T10:00:00Z');
    a = touched(a, 'P', 'opened', '2026-12-01T11:00:00Z');
    expect(a.P).toEqual({ t: '2026-12-01T11:00:00Z', what: 'opened', read: '2026-12-01T10:00:00Z', opened: '2026-12-01T11:00:00Z' });
    const b = touched({}, 'P', 'edited', '2026-12-02T09:00:00Z');
    const m = mergeRecent(a, { ...b, Q: { t: '2026-11-01T00:00:00Z', what: 'read', read: '2026-11-01T00:00:00Z' } });
    expect(m.P).toEqual({ t: '2026-12-02T09:00:00Z', what: 'edited', read: '2026-12-01T10:00:00Z', opened: '2026-12-01T11:00:00Z', edited: '2026-12-02T09:00:00Z' });
    expect(Object.keys(m).sort()).toEqual(['P', 'Q']);
  });
});
