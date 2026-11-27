import { describe, expect, it } from 'vitest';
import { Engine } from '../../src/core/engine';
import { fieldText, setFieldOps, writingFields } from '../../src/modules/editor/fields';
import { bold, colour, displayMath, inlineMath, linePrefix, link, wrap } from '../../src/rich/format';
import { EditorState, EditorSelection } from '@codemirror/state';
import { EditorView } from '@codemirror/view';

// jsdom has no layout: give CodeMirror the measuring APIs it expects
const emptyRects = () => Object.assign([], { item: () => null }) as unknown as DOMRectList;
const zeroRect = () => ({ x: 0, y: 0, width: 0, height: 0, top: 0, left: 0, right: 0, bottom: 0, toJSON: () => ({}) }) as DOMRect;
Range.prototype.getClientRects = emptyRects;
Range.prototype.getBoundingClientRect = zeroRect;

function eng() {
  const e = new Engine();
  e.apply([
    { op: 'set', col: 'papers', id: 'W1', doc: { title: 'P' } },
    { op: 'set', col: 'coldefs', id: 'c1', doc: { name: 'Control law', type: 'text', order: 1 } },
    { op: 'set', col: 'coldefs', id: 'c2', doc: { name: 'Paper card', type: 'template', order: 2, fields: [{ id: 'f1', label: 'Hardware', type: 'text' }, { id: 'f2', label: 'DOF', type: 'number' }] } },
    { op: 'set', col: 'coldefs', id: 'c3', doc: { name: 'DOF', type: 'number', order: 3 } },
  ]);
  return e;
}

describe('writing fields', () => {
  it('My notes, text columns and template text labels', () => {
    expect(writingFields(eng().collections)).toEqual([
      { key: 'n', label: 'My notes' },
      { key: 'c1', label: 'Control law' },
      { key: 't|c2|f1', label: 'Paper card › Hardware' },
    ]);
  });
  it('read / write / clear each kind of field', () => {
    const e = eng();
    for (const key of ['n', 'c1', 't|c2|f1']) {
      e.apply(setFieldOps(e.collections, 'W1', key, `text for ${key} $x$`), { label: key });
      expect(fieldText(e.collections, 'W1', key)).toBe(`text for ${key} $x$`);
    }
    expect(e.get('notes', 'W1')).toMatchObject({ text: 'text for n $x$' });
    expect(e.get('colvals', 'W1')).toEqual({ vals: { c1: 'text for c1 $x$', c2: { f1: 'text for t|c2|f1 $x$' } } });
    e.apply(setFieldOps(e.collections, 'W1', 't|c2|f1', ''), { label: 'x' });
    e.apply(setFieldOps(e.collections, 'W1', 'c1', ''), { label: 'y' });
    expect(e.get('colvals', 'W1')).toBeNull();
    e.apply(setFieldOps(e.collections, 'W1', 'n', '   '), { label: 'z' });
    expect(e.get('notes', 'W1')).toBeNull();
    expect(setFieldOps(e.collections, 'W1', 'n', '')).toEqual([]);
  });
  it('keeps other template labels when editing one', () => {
    const e = eng();
    e.apply([{ op: 'set', col: 'colvals', id: 'W1', doc: { vals: { c2: { f2: 6 } } } }]);
    e.apply(setFieldOps(e.collections, 'W1', 't|c2|f1', 'UR5e'), { label: 'x' });
    expect(e.get('colvals', 'W1')).toEqual({ vals: { c2: { f2: 6, f1: 'UR5e' } } });
  });
});

describe('format commands', () => {
  const view = (doc: string, from: number, to = from) => {
    const v = new EditorView({ state: EditorState.create({ doc, selection: EditorSelection.single(from, to) }) });
    return v;
  };
  it('wraps a selection and toggles back', () => {
    const v = view('make bold', 5, 9);
    bold(v);
    expect(v.state.doc.toString()).toBe('make **bold**');
    bold(v);
    expect(v.state.doc.toString()).toBe('make bold');
  });
  it('empty selection inserts a placeholder', () => {
    const v = view('', 0);
    inlineMath(v);
    expect(v.state.doc.toString()).toBe('$x$');
    const w = view('', 0);
    displayMath(w);
    expect(w.state.doc.toString()).toBe('$$\nEq\n$$');
  });
  it('colour wraps the whole $…$ when it is selected', () => {
    const v = view('see $K_d$ here', 4, 9);
    colour(v, 'red');
    expect(v.state.doc.toString()).toBe('see {red|$K_d$} here');
  });
  it('line prefixes toggle; numbers count up', () => {
    const v = view('a\nb', 0, 3);
    linePrefix(v, '- ');
    expect(v.state.doc.toString()).toBe('- a\n- b');
    linePrefix(v, '- ');
    expect(v.state.doc.toString()).toBe('a\nb');
    linePrefix(v, '1. ');
    expect(v.state.doc.toString()).toBe('1. a\n2. b');
    const h = view('## x', 0);
    linePrefix(h, '### ');
    expect(h.state.doc.toString()).toBe('### x');
  });
  it('link', () => {
    const v = view('https://example.org', 0, 19);
    link(v);
    expect(v.state.doc.toString()).toBe('[text](https://example.org)');
    const w = view('ref', 0, 3);
    wrap(w, '`', '`');
    expect(w.state.doc.toString()).toBe('`ref`');
  });
});
