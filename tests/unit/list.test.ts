import { describe, expect, it } from 'vitest';
import { Engine } from '../../src/core/engine';
import { buildIndex } from '../../src/modules/list/searchIndex';
import { emptyFilters, filterPapers, sortPapers, yearsOf } from '../../src/modules/list/filters';
import { addTagOps, deleteForGoodOps, deleteTagOps, ensureTagOps, removeTagOps, renameTagOps, tickOps, untickOps, tagUsage } from '../../src/modules/list/ops';
import { buildTsv } from '../../src/modules/list/tsv';
import { makeSamplePapers } from '../../src/modules/sample/sample';

function db(): Engine {
  const e = new Engine();
  e.apply(
    [
      { op: 'set', col: 'papers', id: 'W1', doc: { title: 'B paper', date: '2025-02-01', venue: 'V1', kind: 'Journal', doi: '10.1/x', autoTags: [0], origin: 'seed' } },
      { op: 'set', col: 'papers', id: 'W2', doc: { title: 'A paper', date: '2024', venue: 'V2', kind: 'Conference', origin: 'lookup' } },
      { op: 'set', col: 'papers', id: 'W3', doc: { title: 'C paper', date: '2026-01-05', venue: 'V1', kind: 'Preprint', origin: 'seed' } },
      { op: 'set', col: 'autotagdefs', id: '0', doc: { name: 'dual-arm' } },
      { op: 'set', col: 'coldefs', id: 'c1', doc: { name: 'DOF', type: 'number' } },
      { op: 'set', col: 'colvals', id: 'W1', doc: { vals: { c1: 7 } } },
      { op: 'set', col: 'colvals', id: 'W3', doc: { vals: { c1: 6 } } },
      { op: 'set', col: 'notes', id: 'W2', doc: { text: 'line one\nline\ttwo' } },
    ],
    { by: 'import', label: 'fixture' },
  );
  return e;
}
const ids = (e: Engine, view: 'list' | 'out' = 'list', q = '', f = emptyFilters()) => filterPapers(buildIndex(e.collections), e.collections, view, q, f).map(i => i.p.id).sort();

describe('tick / Not required', () => {
  it('tick moves to Not required, untick brings back, both undoable', () => {
    const e = db();
    e.apply(tickOps(e.collections, ['W1']));
    expect(ids(e)).toEqual(['W2', 'W3']);
    expect(ids(e, 'out')).toEqual(['W1']);
    expect(e.get('excluded', 'W1')).toEqual({ title: 'B paper', date: '2025-02-01', ref: '10.1/x' });
    e.undo();
    expect(ids(e, 'out')).toEqual([]);
    e.redo();
    e.apply(untickOps(e.collections, ['W1']), { label: 'Back' });
    expect(ids(e, 'out')).toEqual([]);
  });
  it('delete for good removes the paper and everything about it in one action', () => {
    const e = db();
    const t = ensureTagOps(e.collections, 'pHRI');
    e.apply([...t.ops, ...addTagOps(e.collections, ['W2'], t.id!)]);
    e.apply([
      ...tickOps(e.collections, ['W2']),
      { op: 'set', col: 'annotations', id: 'a1', doc: { pid: 'W2', page: 1, rects: [[0, 0, 1, 1]] } },
    ], { label: 'x' });
    e.apply(deleteForGoodOps(e.collections, 'W2'), { label: 'Delete for good' });
    for (const col of ['papers', 'excluded', 'papertags', 'notes']) expect(e.get(col, 'W2')).toBeNull();
    expect(e.get('annotations', 'a1')).toBeNull();
    e.undo();
    expect(e.get('papers', 'W2')).not.toBeNull();
    expect(e.get('notes', 'W2')).not.toBeNull();
  });
});

describe('tags', () => {
  it('creates once by name (case-insensitive), cycles 8 colours', () => {
    const e = db();
    const a = ensureTagOps(e.collections, '  pHRI  ');
    e.apply(a.ops);
    expect(ensureTagOps(e.collections, 'phri')).toEqual({ id: a.id, ops: [] });
    for (let i = 0; i < 8; i++) e.apply(ensureTagOps(e.collections, 'tag' + i).ops, { label: 't' });
    expect(e.get('tagdefs', a.id!)).toMatchObject({ color: 0 });
    const colors = Object.values(e.list('tagdefs')).map(d => d.color);
    expect(colors.slice(0, 9)).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 0]);
  });
  it('add / remove / rename / delete', () => {
    const e = db();
    const { id, ops } = ensureTagOps(e.collections, 'RL');
    e.apply([...ops, ...addTagOps(e.collections, ['W1', 'W2'], id!)]);
    expect(tagUsage(e.collections, id!)).toBe(2);
    e.apply(removeTagOps(e.collections, 'W1', id!), { label: 'rm' });
    expect(e.get('papertags', 'W1')).toBeNull();
    e.apply(renameTagOps(e.collections, id!, 'Reinforcement learning'), { label: 'rn' });
    expect(ids(e, 'list', 'tag:reinforcement')).toEqual(['W2']);
    expect(() => renameTagOps(e.collections, id!, 'reinforcement LEARNING')).not.toThrow(); // same tag
    e.apply(deleteTagOps(e.collections, id!), { label: 'del' });
    expect(e.get('tagdefs', id!)).toBeNull();
    expect(e.get('papertags', 'W2')).toBeNull();
  });
});

describe('filters + sort', () => {
  it('my tags, no tags, notes, kind, years, auto tags, added', () => {
    const e = db();
    const { id, ops } = ensureTagOps(e.collections, 'x');
    e.apply([...ops, ...addTagOps(e.collections, ['W3'], id!)]);
    const f = emptyFilters();
    expect(ids(e, 'list', '', { ...f, my: [id!] })).toEqual(['W3']);
    expect(ids(e, 'list', '', { ...f, my: ['__none'] })).toEqual(['W1', 'W2']);
    expect(ids(e, 'list', '', { ...f, notes: 'has' })).toEqual(['W2']);
    expect(ids(e, 'list', '', { ...f, notes: 'none' })).toEqual(['W1', 'W3']);
    expect(ids(e, 'list', '', { ...f, kindOff: ['Journal'] })).toEqual(['W2', 'W3']);
    expect(ids(e, 'list', '', { ...f, yearOff: ['2026', '2024'] })).toEqual(['W1']);
    expect(ids(e, 'list', '', { ...f, autoOff: [0] })).toEqual(['W2', 'W3']);
    expect(ids(e, 'list', '', { ...f, addedOnly: true })).toEqual(['W2']);
    expect(yearsOf(buildIndex(e.collections))).toEqual(['2026', '2025', '2024']);
  });
  it('column filter: filled / empty / > / <', () => {
    const e = db();
    const f = emptyFilters();
    expect(ids(e, 'list', '', { ...f, col: { id: 'c1', op: 'filled', val: '' } })).toEqual(['W1', 'W3']);
    expect(ids(e, 'list', '', { ...f, col: { id: 'c1', op: 'empty', val: '' } })).toEqual(['W2']);
    expect(ids(e, 'list', '', { ...f, col: { id: 'c1', op: 'gt', val: '6' } })).toEqual(['W1']);
    expect(ids(e, 'list', '', { ...f, col: { id: 'c1', op: 'eq', val: '6' } })).toEqual(['W3']);
  });
  it('sorts by date (YYYY as YYYY-00-00), title, and columns with empty last', () => {
    const e = db();
    const idx = buildIndex(e.collections);
    const order = (key: string, dir: 1 | -1) => sortPapers(idx, e.collections, { key, dir }).map(i => i.p.id);
    expect(order('date', -1)).toEqual(['W3', 'W1', 'W2']);
    expect(order('title', 1)).toEqual(['W2', 'W1', 'W3']);
    expect(order('c:c1', 1)).toEqual(['W3', 'W1', 'W2']);
    expect(order('c:c1', -1)).toEqual(['W1', 'W3', 'W2']);
  });
});

describe('TSV', () => {
  it('matches the desktop columns and flattens whitespace', () => {
    const e = db();
    const idx = sortPapers(buildIndex(e.collections), e.collections, { key: 'title', dir: 1 });
    const lines = buildTsv(e.collections, idx.map(i => i.p)).split('\n');
    expect(lines[0]).toBe('Date\tTitle\tVenue\tKind\tID\tLink\tMy tags\tAuto tags\tDOF\tMy notes');
    expect(lines[1]).toBe('2024\tA paper\tV2\tConference\tW2\thttps://openalex.org/W2\t\t\t\tline one line two');
    expect(lines[2]!.split('\t')[5]).toBe('https://doi.org/10.1/x');
    expect(lines[2]!.split('\t')[7]).toBe('dual-arm');
  });
});

describe('sample papers', () => {
  it('are synthetic, valid and deterministic', () => {
    const a = makeSamplePapers();
    const b = makeSamplePapers();
    expect(a).toEqual(b);
    const e = new Engine();
    e.apply(a, { by: 'import', label: 'Sample papers' });
    expect(Object.keys(e.list('papers')).length).toBe(50);
    expect(Object.values(e.list('papers')).every(p => String(p.doi).startsWith('10.5555/'))).toBe(true);
  });
});
