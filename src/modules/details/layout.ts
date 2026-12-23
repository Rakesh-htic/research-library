// Paper panel layout (2.10): which sections show, in what order. Saved per database in settings/db.details:
// { templates: [{id, name, order: sectionId[], hidden: sectionId[]}], default: templateId, byPaper?: {pid: templateId} }.
// Sections a template doesn't list yet (added by a later version) appear at their usual place, shown.
import type { Op } from '../../core/engine';
import type { Collections } from '../../core/schemas';
import { shortId } from '../../core/ids';
import { setSettingOps } from '../list/ops';

export type SectionInfo = { id: string; label: string; order: number };
export type DetailsTemplate = { id: string; name: string; order: string[]; hidden: string[] };
export type DetailsLayout = { templates: DetailsTemplate[]; default: string; byPaper: Record<string, string> };

/** The panel's own sections (module sections are added by the caller). */
export const CORE_SECTIONS: SectionInfo[] = [
  { id: 'tags', label: 'Tags', order: 40 },
  { id: 'columns', label: 'My columns', order: 50 },
  { id: 'notes', label: 'My notes', order: 60 },
  { id: 'highlights', label: 'Highlights', order: 70 },
  { id: 'abstract', label: 'Abstract', order: 80 },
  { id: 'info', label: 'Added / opened', order: 90 },
];
export const STANDARD: DetailsTemplate = { id: 'standard', name: 'Standard', order: [], hidden: [] };

const isTpl = (t: unknown): t is DetailsTemplate => {
  const x = t as DetailsTemplate | undefined;
  return !!x && typeof x.id === 'string' && typeof x.name === 'string' && Array.isArray(x.order) && Array.isArray(x.hidden);
};

export function detailsLayout(c: Collections): DetailsLayout {
  const d = (c.settings?.db)?.details as Partial<DetailsLayout> | undefined;
  const templates = Array.isArray(d?.templates) ? d.templates.filter(isTpl) : [];
  const list = templates.length ? templates : [STANDARD];
  const def = list.some(t => t.id === d?.default) ? d!.default! : list[0]!.id;
  const byPaper = d?.byPaper && typeof d.byPaper === 'object' ? d.byPaper : {};
  return { templates: list, default: def, byPaper };
}

/** The template a paper uses: its own choice, else the default. */
export function templateFor(l: DetailsLayout, pid: string): DetailsTemplate {
  const id = l.byPaper[pid];
  return l.templates.find(t => t.id === id) ?? l.templates.find(t => t.id === l.default) ?? l.templates[0] ?? STANDARD;
}

/** All sections in the template's order (unknown ones at their usual place), with `shown`. */
export function arrange(all: SectionInfo[], t: DetailsTemplate): (SectionInfo & { shown: boolean })[] {
  const byId = new Map(all.map(s => [s.id, s]));
  const listed = t.order.filter(id => byId.has(id));
  const rest = all.filter(s => !listed.includes(s.id)).sort((a, b) => a.order - b.order);
  const out: SectionInfo[] = listed.map(id => byId.get(id)!);
  // put each unlisted section before the first listed one that normally comes after it
  for (const s of rest) {
    const i = out.findIndex(o => o.order > s.order && listed.includes(o.id));
    if (i < 0) out.push(s);
    else out.splice(i, 0, s);
  }
  return out.map(s => ({ ...s, shown: !t.hidden.includes(s.id) }));
}

const save = (c: Collections, l: DetailsLayout): Op[] => setSettingOps(c, { details: l });
const withTpl = (l: DetailsLayout, t: DetailsTemplate): DetailsLayout => ({
  ...l,
  templates: l.templates.some(x => x.id === t.id) ? l.templates.map(x => (x.id === t.id ? t : x)) : [...l.templates, t],
});

/** Show / hide a section in a template. */
export function toggleSectionOps(c: Collections, all: SectionInfo[], tid: string, sid: string): Op[] {
  const l = detailsLayout(c);
  const t = l.templates.find(x => x.id === tid) ?? STANDARD;
  const hidden = t.hidden.includes(sid) ? t.hidden.filter(h => h !== sid) : [...t.hidden, sid];
  return save(c, withTpl(l, { ...t, order: arrange(all, t).map(s => s.id), hidden }));
}
/** Move a section up (−1) or down (+1) in a template. */
export function moveSectionOps(c: Collections, all: SectionInfo[], tid: string, sid: string, by: -1 | 1): Op[] {
  const l = detailsLayout(c);
  const t = l.templates.find(x => x.id === tid) ?? STANDARD;
  const order = arrange(all, t).map(s => s.id);
  const i = order.indexOf(sid);
  const j = i + by;
  if (i < 0 || j < 0 || j >= order.length) return [];
  [order[i], order[j]] = [order[j]!, order[i]!];
  return save(c, withTpl(l, { ...t, order }));
}
/** A new template, copied from another one. Returns its id with the ops. */
export function copyTemplateOps(c: Collections, all: SectionInfo[], fromId: string, name: string): { id: string; ops: Op[] } {
  const l = detailsLayout(c);
  const from = l.templates.find(x => x.id === fromId) ?? STANDARD;
  const id = shortId('dt');
  return { id, ops: save(c, withTpl(l, { id, name: name.trim().slice(0, 40) || 'Template', order: arrange(all, from).map(s => s.id), hidden: [...from.hidden] })) };
}
export function renameTemplateOps(c: Collections, tid: string, name: string): Op[] {
  const l = detailsLayout(c);
  const t = l.templates.find(x => x.id === tid);
  if (!t || !name.trim()) return [];
  return save(c, withTpl(l, { ...t, name: name.trim().slice(0, 40) }));
}
/** Delete a template (never the last one); papers using it go back to the default. */
export function deleteTemplateOps(c: Collections, tid: string): Op[] {
  const l = detailsLayout(c);
  if (l.templates.length <= 1) return [];
  const templates = l.templates.filter(t => t.id !== tid);
  const byPaper = Object.fromEntries(Object.entries(l.byPaper).filter(([, t]) => t !== tid));
  return save(c, { templates, default: l.default === tid ? templates[0]!.id : l.default, byPaper });
}
/** Use a template for all papers (clears per-paper choices). */
export function setDefaultTemplateOps(c: Collections, tid: string): Op[] {
  const l = detailsLayout(c);
  return save(c, { ...l, default: tid, byPaper: {} });
}
/** Use a template for one paper (the default = no own choice). */
export function setPaperTemplateOps(c: Collections, pid: string, tid: string): Op[] {
  const l = detailsLayout(c);
  const byPaper = { ...l.byPaper };
  if (tid === l.default) delete byPaper[pid];
  else byPaper[pid] = tid;
  return save(c, { ...l, byPaper });
}
