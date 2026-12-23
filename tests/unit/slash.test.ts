import { describe, expect, it } from 'vitest';
import { EditorState } from '@codemirror/state';
import { SLASH_ITEMS, slashChange, slashMatches } from '../../src/rich/slash';
import { mdToHtml } from '../../src/rich/markdown';

const item = (id: string) => SLASH_ITEMS.find(i => i.id === id)!;
/** type "/q" at the end of `doc`, pick `id`; returns the text and the selected text */
function pick(doc: string, q: string, id: string) {
  const full = doc + '/' + q;
  const st = EditorState.create({ doc: full });
  const tr = st.update(slashChange(st, doc.length, full.length, item(id)));
  const r = tr.state.selection.main;
  return { text: tr.state.doc.toString(), sel: tr.state.sliceDoc(r.from, r.to), at: r.head };
}

describe('slash menu', () => {
  it('finds items by label, then by extra words', () => {
    expect(slashMatches('').length).toBe(SLASH_ITEMS.length);
    expect(slashMatches('h')[0]!.label).toBe('Heading 1');
    expect(slashMatches('eq').map(i => i.id)).toEqual(['eq']);
    expect(slashMatches('math').map(i => i.id)).toEqual(['im', 'eq']);
    expect(slashMatches('latex').map(i => i.id)).toContain('eq');
    expect(slashMatches('colour').map(i => i.id)).toEqual(['red', 'blue', 'green']);
    expect(slashMatches('zzz')).toEqual([]);
  });

  it('a line prefix turns the line into the block', () => {
    expect(pick('', 'h2', 'h2')).toMatchObject({ text: '## ', at: 3 });
    expect(pick('first\n', 'todo', 'todo').text).toBe('first\n- [ ] ');
    expect(pick('some text ', 'quote', 'quote').text).toBe('some text \n> ');
  });

  it('inline items select their placeholder', () => {
    expect(pick('Law ', 'im', 'im')).toMatchObject({ text: 'Law $x$', sel: 'x' });
    expect(pick('see ', 'link', 'link')).toMatchObject({ text: 'see [text](https://)', sel: 'https://' });
    expect(pick('', 'hl', 'hl')).toMatchObject({ text: '==text==', sel: 'text' });
    expect(pick('a ', 'red', 'red')).toMatchObject({ text: 'a {red|text}', sel: 'text' });
  });

  it('blocks get their own paragraph', () => {
    expect(pick('Para\n', 'hr', 'hr').text).toBe('Para\n\n---\n'); // not a setext heading
    expect(pick('', 'eq', 'eq')).toMatchObject({ text: '$$\n\n$$', at: 3 });
    expect(pick('mid ', 'eq', 'eq').text).toBe('mid \n\n$$\n\n$$');
    const t = pick('Intro\n', 'table', 'table');
    expect(t.sel).toBe('Column');
    expect(mdToHtml(t.text)).toContain('<table>');
  });

  it('everything it writes is the existing syntax', () => {
    expect(mdToHtml(pick('', 'eq', 'eq').text)).toContain('math-d');
    expect(mdToHtml(pick('', 'h1', 'h1').text + 'Title')).toContain('<h1');
    expect(mdToHtml(pick('', 'todo', 'todo').text + 'x')).toContain('checkbox');
    expect(mdToHtml(pick('', 'hl', 'hl').text)).toContain('<mark>');
    expect(mdToHtml(pick('', 'blue', 'blue').text)).toContain('c-blue');
    expect(pick('', 'date', 'date').text).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });
});
