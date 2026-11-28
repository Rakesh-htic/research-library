import { describe, expect, it } from 'vitest';
import { Engine } from '../../src/core/engine';
import { colDefs } from '../../src/core/model';
import {
  SUGG,
  addLabelOps,
  colCount,
  createColOps,
  deleteColOps,
  deleteLabelOps,
  moveColOps,
  moveLabelOps,
  newChoiceOps,
  normValue,
  parseOpts,
  renameColOps,
  setHiddenOps,
  setTplValOps,
  setValOps,
  updateLabelOps,
} from '../../src/modules/columns/ops';

function eng() {
  const e = new Engine();
  e.apply([
    { op: 'set', col: 'papers', id: 'W1', doc: { title: 'One' } },
    { op: 'set', col: 'papers', id: 'W2', doc: { title: 'Two' } },
  ]);
  return e;
}
const make = (e: Engine, name: string, type: string, extra?: unknown[]) => {
  const r = createColOps(e.collections, name, type, extra);
  e.apply(r.ops, { label: 'create ' + name });
  return r.id;
};

describe('columns: create / rename / order / hide / delete', () => {
  it('creates every type; names are unique (case-insensitive)', () => {
    const e = eng();
    for (const t of ['text', 'number', 'yesno', 'choice', 'date', 'link', 'template']) make(e, 'Col ' + t, t);
    expect(colDefs(e.collections).map(d => d.order)).toEqual([1, 2, 3, 4, 5, 6, 7]);
    expect(() => createColOps(e.collections, 'col TEXT', 'text')).toThrow(/already exists/);
    expect(() => createColOps(e.collections, '  ', 'text')).toThrow(/name/);
  });
  it('all one-click suggestions create valid columns (the desktop SUGG list)', () => {
    const e = eng();
    for (const [n, t, x] of SUGG) make(e, n, t, x as unknown[] | undefined);
    const card = colDefs(e.collections).find(d => d.name === 'Paper card')!;
    expect(card.fields.map(f => [f.label, f.type])).toEqual([
      ['Hardware', 'text'],
      ['DOF', 'number'],
      ['Loop rate (Hz)', 'number'],
      ['Env. stiffness range', 'text'],
      ['Guarantee proven', 'yesno'],
      ['Limitation / open gap', 'text'],
    ]);
    expect(colDefs(e.collections).find(d => d.name === 'Robot')!.options).toContain('Franka FR3 / Panda');
  });
  it('rename, reorder, hide', () => {
    const e = eng();
    const a = make(e, 'A', 'text');
    const b = make(e, 'B', 'number');
    const c = make(e, 'C', 'link');
    e.apply(renameColOps(e.collections, a, 'Alpha'), { label: 'r' });
    expect(() => renameColOps(e.collections, b, 'alpha')).toThrow();
    e.apply(moveColOps(e.collections, c, 0), { label: 'm' });
    expect(colDefs(e.collections).map(d => d.name)).toEqual(['C', 'Alpha', 'B']);
    e.apply(setHiddenOps(e.collections, b, true), { label: 'h' });
    expect(colDefs(e.collections).find(d => d.id === b)!.hidden).toBe(true);
  });
  it('delete removes the column and its values from every paper (undoable)', () => {
    const e = eng();
    const a = make(e, 'A', 'number');
    const b = make(e, 'B', 'text');
    e.apply([...setValOps(e.collections, 'W1', a, '6')], { label: 'v' });
    // value ops are built against the current doc: one per paper per apply
    e.apply(setValOps(e.collections, 'W2', a, 7), { label: 'v2' });
    e.apply(setValOps(e.collections, 'W2', b, 'keep'), { label: 'v3' });
    expect(colCount(e.collections, a)).toBe(2);
    e.apply(deleteColOps(e.collections, a), { label: 'del' });
    expect(e.get('coldefs', a)).toBeNull();
    expect(e.get('colvals', 'W1')).toBeNull();
    expect(e.get('colvals', 'W2')).toEqual({ vals: { [b]: 'keep' } });
    e.undo();
    expect(e.get('colvals', 'W1')).toEqual({ vals: { [a]: 6 } });
  });
});

describe('values', () => {
  it('normalises by type', () => {
    expect(normValue('number', ' 12.5 ')).toBe(12.5);
    expect(normValue('number', 'abc')).toBe('');
    expect(normValue('text', '   ')).toBe('');
    expect(normValue('yesno', 'yes')).toBe('yes');
  });
  it('set / clear, and "+ New choice" adds the option and sets it in one action', () => {
    const e = eng();
    const r = make(e, 'Robot', 'choice', ['UR5e']);
    e.apply(setValOps(e.collections, 'W1', r, 'UR5e'), { label: 'v' });
    expect(e.get('colvals', 'W1')).toEqual({ vals: { [r]: 'UR5e' } });
    const res = e.apply(newChoiceOps(e.collections, 'W2', r, ' Franka '), { label: 'new choice' });
    expect(res.events).toHaveLength(2);
    expect(colDefs(e.collections)[0]!.options).toEqual(['UR5e', 'Franka']);
    expect(e.get('colvals', 'W2')).toEqual({ vals: { [r]: 'Franka' } });
    e.apply(setValOps(e.collections, 'W1', r, ''), { label: 'clear' });
    expect(e.get('colvals', 'W1')).toBeNull();
  });
});

describe('templates', () => {
  it('a label added anywhere applies to every paper; values per paper', () => {
    const e = eng();
    const t = make(e, 'Hardware used', 'template', ['Robot used', 'F/T sensor used']);
    const { id: fid, ops } = addLabelOps(e.collections, t, 'Control loop (in Hz)', 'number');
    e.apply(ops, { label: 'label' });
    expect(() => addLabelOps(e.collections, t, 'robot USED')).toThrow(/exists/);
    const [robot] = colDefs(e.collections)[0]!.fields;
    e.apply([...setTplValOps(e.collections, 'W1', t, robot!.id, 'UR5e')], { label: 'a' });
    e.apply([...setTplValOps(e.collections, 'W1', t, fid, '1000')], { label: 'b' });
    expect(e.get('colvals', 'W1')).toEqual({ vals: { [t]: { [robot!.id]: 'UR5e', [fid]: 1000 } } });
    expect(e.get('colvals', 'W2')).toBeNull();
  });
  it('rename / retype / reorder / delete labels (delete strips values)', () => {
    const e = eng();
    const t = make(e, 'Card', 'template', [['A', 'text'], ['B', 'number']]);
    const [a, b] = colDefs(e.collections)[0]!.fields;
    e.apply(setTplValOps(e.collections, 'W1', t, a!.id, 'x'), { label: 'v' });
    e.apply(setTplValOps(e.collections, 'W1', t, b!.id, 3), { label: 'v2' });
    e.apply(updateLabelOps(e.collections, t, a!.id, { label: 'Alpha', type: 'choice', options: ['x', 'y'] }), { label: 'u' });
    expect(colDefs(e.collections)[0]!.fields[0]).toMatchObject({ label: 'Alpha', type: 'choice', options: ['x', 'y'] });
    expect(() => updateLabelOps(e.collections, t, b!.id, { label: 'alpha' })).toThrow();
    e.apply(moveLabelOps(e.collections, t, b!.id, -1), { label: 'mv' });
    expect(colDefs(e.collections)[0]!.fields.map(f => f.label)).toEqual(['B', 'Alpha']);
    e.apply(deleteLabelOps(e.collections, t, b!.id), { label: 'del' });
    expect(e.get('colvals', 'W1')).toEqual({ vals: { [t]: { [a!.id]: 'x' } } });
    e.apply(deleteLabelOps(e.collections, t, a!.id), { label: 'del2' });
    expect(e.get('colvals', 'W1')).toBeNull();
  });
  it('new choice inside a template label', () => {
    const e = eng();
    const t = make(e, 'Card', 'template', [['Robot', 'choice', ['UR5e']]]);
    const f = colDefs(e.collections)[0]!.fields[0]!;
    e.apply(newChoiceOps(e.collections, 'W1', t, 'Kinova Gen3', f.id), { label: 'n' });
    expect(colDefs(e.collections)[0]!.fields[0]!.options).toEqual(['UR5e', 'Kinova Gen3']);
    expect(e.get('colvals', 'W1')).toEqual({ vals: { [t]: { [f.id]: 'Kinova Gen3' } } });
  });
  it('parseOpts', () => expect(parseOpts(' a, b ,a,, c')).toEqual(['a', 'b', 'c']));
});
