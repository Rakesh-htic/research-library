import { describe, expect, it } from 'vitest';
import { Engine } from '../../src/core/engine';
import { conflictsOf, fieldLabel, resolveOps, setAt } from '../../src/modules/conflicts/conflicts';

function eng() {
  const e = new Engine();
  e.apply([
    { op: 'set', col: 'papers', id: 'W1', doc: { title: 'P' } },
    { op: 'set', col: 'notes', id: 'W1', doc: { text: 'mine' } },
    { op: 'set', col: 'coldefs', id: 'c2', doc: { name: 'Card', type: 'template', fields: [{ id: 'f1', label: 'Hardware', type: 'text', options: [] }] } },
    { op: 'set', col: 'colvals', id: 'W1', doc: { vals: { c2: { f1: 'UR5e' } } } },
    { op: 'set', col: 'conflicts', id: 'x1', doc: { col: 'notes', docId: 'W1', path: ['text'], local: 'mine', remote: 'theirs', t: '2026-01-02' } },
    { op: 'set', col: 'conflicts', id: 'x2', doc: { col: 'colvals', docId: 'W1', path: ['vals', 'c2', 'f1'], local: 'UR5e', remote: 'Franka', t: '2026-01-01' } },
  ]);
  return e;
}

describe('conflict review', () => {
  it('lists newest first with readable field names', () => {
    const e = eng();
    const l = conflictsOf(e.collections);
    expect(l.map(x => x.id)).toEqual(['x1', 'x2']);
    expect(fieldLabel(e.collections, l[0]!)).toBe('My notes');
    expect(fieldLabel(e.collections, l[1]!)).toBe('Card › Hardware');
  });
  it('keep / use other / keep both — one undoable action each', () => {
    const e = eng();
    const [n, t] = conflictsOf(e.collections);
    e.apply(resolveOps(e.collections, t!, 'other'), { label: 'r1' });
    expect(e.get('colvals', 'W1')).toEqual({ vals: { c2: { f1: 'Franka' } } });
    e.apply(resolveOps(e.collections, n!, 'both'), { label: 'r2' });
    expect(e.get('notes', 'W1')!.text).toBe('mine\n\n---\n\ntheirs');
    expect(conflictsOf(e.collections)).toEqual([]);
    e.undo();
    expect(e.get('notes', 'W1')!.text).toBe('mine');
    expect(conflictsOf(e.collections)).toHaveLength(1);
    e.apply(resolveOps(e.collections, conflictsOf(e.collections)[0]!, 'keep'), { label: 'r3' });
    expect(e.get('notes', 'W1')!.text).toBe('mine');
  });
  it('setAt creates the path', () => expect(setAt({}, ['vals', 'c', 'f'], 1)).toEqual({ vals: { c: { f: 1 } } }));
});
