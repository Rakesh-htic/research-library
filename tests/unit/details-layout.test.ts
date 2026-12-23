// Paper panel templates (2.10). SYNTHETIC data only.
import { describe, expect, it } from 'vitest';
import { Engine } from '../../src/core/engine';
import {
  arrange,
  copyTemplateOps,
  deleteTemplateOps,
  detailsLayout,
  moveSectionOps,
  renameTemplateOps,
  setDefaultTemplateOps,
  setPaperTemplateOps,
  templateFor,
  toggleSectionOps,
  type SectionInfo,
} from '../../src/modules/details/layout';

const ALL: SectionInfo[] = [
  { id: 'marks', label: 'Marks', order: 10 },
  { id: 'tags', label: 'Tags', order: 40 },
  { id: 'notes', label: 'My notes', order: 60 },
  { id: 'info', label: 'Info', order: 90 },
];
const ids = (e: Engine, tid: string) => arrange(ALL, detailsLayout(e.collections).templates.find(t => t.id === tid)!).map(s => (s.shown ? s.id : `-${s.id}`));

describe('paper panel layout', () => {
  it('defaults: one Standard template, everything shown in the usual order', () => {
    const l = detailsLayout({});
    expect(l.templates.map(t => t.name)).toEqual(['Standard']);
    expect(arrange(ALL, templateFor(l, 'P')).map(s => s.id)).toEqual(['marks', 'tags', 'notes', 'info']);
  });
  it('hide, reorder, copy, rename, per paper, use for all, delete', () => {
    const e = new Engine();
    e.apply(toggleSectionOps(e.collections, ALL, 'standard', 'tags'));
    e.apply(moveSectionOps(e.collections, ALL, 'standard', 'notes', -1));
    expect(ids(e, 'standard')).toEqual(['marks', 'notes', '-tags', 'info']);
    expect(moveSectionOps(e.collections, ALL, 'standard', 'marks', -1)).toEqual([]); // already first

    const { id, ops } = copyTemplateOps(e.collections, ALL, 'standard', '  Reading  ');
    e.apply(ops);
    e.apply(renameTemplateOps(e.collections, id, 'Review'));
    e.apply(toggleSectionOps(e.collections, ALL, id, 'tags'));
    expect(ids(e, id)).toEqual(['marks', 'notes', 'tags', 'info']);
    expect(ids(e, 'standard')).toEqual(['marks', 'notes', '-tags', 'info']); // the copy is separate

    e.apply(setPaperTemplateOps(e.collections, 'P1', id));
    let l = detailsLayout(e.collections);
    expect(templateFor(l, 'P1').name).toBe('Review');
    expect(templateFor(l, 'P2').name).toBe('Standard');
    e.apply(setDefaultTemplateOps(e.collections, id));
    l = detailsLayout(e.collections);
    expect(l.byPaper).toEqual({});
    expect(templateFor(l, 'P2').name).toBe('Review');

    e.apply(deleteTemplateOps(e.collections, id));
    l = detailsLayout(e.collections);
    expect(l.templates.map(t => t.id)).toEqual(['standard']);
    expect(l.default).toBe('standard');
    expect(deleteTemplateOps(e.collections, 'standard')).toEqual([]); // never the last one
  });
  it('a section added later shows at its usual place in old templates', () => {
    const e = new Engine();
    e.apply(moveSectionOps(e.collections, ALL, 'standard', 'info', -1)); // saved order without "media"
    const withMedia = [...ALL, { id: 'media', label: 'Media', order: 30 }];
    const t = detailsLayout(e.collections).templates[0]!;
    expect(arrange(withMedia, t).map(s => s.id)).toEqual(['marks', 'media', 'tags', 'info', 'notes']);
  });
  it('ignores broken saved data', () => {
    const l = detailsLayout({ settings: { db: { details: { templates: [{ id: 1 }, 'x'], default: 'nope', byPaper: 5 } } } });
    expect(l.templates.map(t => t.id)).toEqual(['standard']);
    expect(l.byPaper).toEqual({});
  });
});
