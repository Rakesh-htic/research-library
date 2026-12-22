// Note sections by "## " headings. SYNTHETIC text only.
import { describe, expect, it } from 'vitest';
import { DEFAULT_TEMPLATE, filledSections, getSection, noteTemplate, quoteIntoNote, setSection } from '../../src/modules/notes/sections';

describe('note sections', () => {
  const note = 'General words $x$\n\n## Summary\nAdapts **damping**.\n\n## Custom\nkept\n\n## Results\n38 % less force variance';
  it('reads sections and the general text; headings match case-insensitively', () => {
    expect(getSection(note, null)).toBe('General words $x$');
    expect(getSection(note, 'summary')).toBe('Adapts **damping**.');
    expect(getSection(note, 'Results')).toBe('38 % less force variance');
    expect(getSection(note, 'Method')).toBe('');
    expect([...filledSections(note)].sort()).toEqual(['custom', 'results', 'summary']);
  });
  it('replaces a section without touching the rest', () => {
    const t = setSection(note, 'Summary', 'New summary');
    expect(getSection(t, 'Summary')).toBe('New summary');
    expect(t).toContain('## Custom\nkept');
    expect(getSection(t, null)).toBe('General words $x$');
  });
  it('adds a missing section in template order; emptying removes it', () => {
    const t = setSection(note, 'Method', 'Sigmoid on dF/dt');
    expect(t.indexOf('## Method')).toBeGreaterThan(t.indexOf('## Summary'));
    expect(t.indexOf('## Method')).toBeLessThan(t.indexOf('## Results'));
    expect(setSection(t, 'Method', '  ')).not.toContain('## Method');
    expect(setSection('', 'Summary', 'x')).toBe('## Summary\nx');
    expect(setSection('', null, 'just text')).toBe('just text');
  });
  it('a "## " inside fenced code is not a heading; old notes without headings are all "general"', () => {
    const code = '```\n## not a heading\n```';
    expect(getSection(code, null)).toBe(code);
    expect(getSection('plain old note', null)).toBe('plain old note');
  });
  it('template: default or per database', () => {
    expect(noteTemplate({})).toEqual(DEFAULT_TEMPLATE);
    expect(noteTemplate({ settings: { db: { noteTemplate: ['A', 'B'] } } })).toEqual(['A', 'B']);
  });
});

describe('highlight → notes', () => {
  it('adds "> quote (p. N)" to Quotes once', () => {
    const t = quoteIntoNote('## Summary\ns', 'The damping  is\nreduced', 3, ['Summary', 'Quotes']);
    expect(t).toBe('## Summary\ns\n\n## Quotes\n> The damping is reduced (p. 3)');
    expect(quoteIntoNote(t, 'The damping is reduced', 3, ['Summary', 'Quotes'])).toBe(t);
    expect(quoteIntoNote('', 'x', 1, ['Summary'])).toBe('> x (p. 1)');
  });
});
