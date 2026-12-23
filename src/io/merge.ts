// Apply a bundle to a database (new = empty target, or merge). Builds ops only.
// Dedupe papers by pid, DOI, arXiv, OpenAlex id or normalised title. Tags / columns / template labels
// are matched by name. Conflicts: keep mine | take theirs | keep both (notes and text appended).
import { excludedToTag } from '../core/notRequired';
import type { Op } from '../core/engine';
import type { Collections, Doc } from '../core/schemas';
import { shortId } from '../core/ids';
import type { BundleFile, InterchangeBundle } from './types';

export type Policy = 'mine' | 'theirs' | 'both';
export type MergePlan = {
  ops: Op[];
  /** PDFs to upload: incoming ref → target pid. */
  pdfs: { ref: string; pid: string; file: BundleFile }[];
  stats: { papersNew: number; papersMatched: number; tags: number; notes: number; columns: number; colvals: number; excluded: number; annotations: number; pdfs: number; pdfsSkipped: number; history: number };
  idMap: Record<string, string>;
};

const words = (s: unknown) =>
  String(s ?? '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
    .split(' ')
    .filter(w => w.length > 2 || /^\d+$/.test(w)) // numbers count: "Part 1" ≠ "Part 2"
    .join(' ');
const lc = (s: unknown) => String(s ?? '').trim().toLowerCase();
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
const empty = (v: unknown) => v === '' || v == null || (typeof v === 'object' && !Array.isArray(v) && !Object.keys(v).length);
const SEP = '\n\n---\n\n';

export function planMerge(target: Collections, b: InterchangeBundle, policy: Policy = 'mine'): MergePlan {
  const ops: Op[] = [];
  const st: MergePlan['stats'] = { papersNew: 0, papersMatched: 0, tags: 0, notes: 0, columns: 0, colvals: 0, excluded: 0, annotations: 0, pdfs: 0, pdfsSkipped: 0, history: 0 };
  const inc = excludedToTag(b.collections); // old "Not required" ticks arrive as that tag
  const T = (col: string) => target[col] ?? {};

  // ---------- auto tag names → target indices ----------
  const autoName = new Map(Object.entries(T('autotagdefs')).map(([i, d]) => [lc(d.name), Number(i)]));
  let nextAuto = Math.max(-1, ...[...autoName.values()]) + 1;
  const autoMap = new Map<number, number>();
  for (const [i, d] of Object.entries(inc.autotagdefs ?? {})) {
    const n = lc(d.name);
    let ti = autoName.get(n);
    if (ti === undefined) {
      ti = nextAuto++;
      autoName.set(n, ti);
      ops.push({ op: 'set', col: 'autotagdefs', id: String(ti), doc: { name: d.name } });
    }
    autoMap.set(Number(i), ti);
  }

  // ---------- papers ----------
  // title matching only against papers already in the database; inside one import only ids count
  const idx = Object.entries(T('papers')).map(([pid, d]) => ({ pid, doi: lc(d.doi), arxiv: lc(d.arxiv), oa: lc(d.openalexId), title: words(d.title), existing: true }));
  const idMap: Record<string, string> = {};
  for (const [pid, d0] of Object.entries(inc.papers ?? {})) {
    const d: Doc = { ...d0, autoTags: (Array.isArray(d0.autoTags) ? (d0.autoTags as number[]) : []).map(i => autoMap.get(i) ?? i) };
    const doi = lc(d.doi);
    const arx = lc(d.arxiv);
    const oa = lc(d.openalexId);
    const t = words(d.title);
    const hit = idx.find(r => r.pid === pid || (doi && r.doi === doi) || (arx && r.arxiv === arx) || (oa && r.oa === oa) || (r.existing && t.length > 12 && r.title === t));
    if (!hit) {
      idMap[pid] = pid;
      idx.push({ pid, doi, arxiv: arx, oa, title: t, existing: false });
      ops.push({ op: 'set', col: 'papers', id: pid, doc: d });
      st.papersNew++;
      continue;
    }
    idMap[pid] = hit.pid;
    st.papersMatched++;
    const mine = T('papers')[hit.pid];
    if (!mine) continue; // matched an earlier paper of this same bundle
    if (policy === 'theirs' && !same(mine, d)) ops.push({ op: 'set', col: 'papers', id: hit.pid, doc: { ...mine, ...d } });
    if (policy === 'both') {
      const fill: Doc = { ...mine };
      for (const [k, v] of Object.entries(d)) if (empty(fill[k]) && !empty(v)) fill[k] = v;
      if (!same(fill, mine)) ops.push({ op: 'set', col: 'papers', id: hit.pid, doc: fill });
    }
  }
  const P = (pid: string) => idMap[pid] ?? pid;
  const known = (pid: string) => pid in idMap || pid in T('papers');

  // ---------- tags (by name) ----------
  const tagName = new Map(Object.entries(T('tagdefs')).map(([id, d]) => [lc(d.name), id]));
  const tagMap: Record<string, string> = {};
  for (const [id, d] of Object.entries(inc.tagdefs ?? {})) {
    const ex = tagName.get(lc(d.name));
    if (ex) tagMap[id] = ex;
    else {
      const nid = T('tagdefs')[id] ? shortId('t') : id;
      tagMap[id] = nid;
      tagName.set(lc(d.name), nid);
      ops.push({ op: 'set', col: 'tagdefs', id: nid, doc: { name: d.name, color: typeof d.color === 'number' ? d.color : 0 } });
      st.tags++;
    }
  }
  const tagsOut: Record<string, string[]> = {};
  for (const [pid, d] of Object.entries(inc.papertags ?? {})) {
    const tp = P(pid);
    const cur = (tagsOut[tp] ?? (T('papertags')[tp]?.tags as string[] | undefined) ?? []).slice();
    for (const t of (d.tags as string[]) ?? []) {
      const m = tagMap[t] ?? t;
      if (!cur.includes(m)) cur.push(m);
    }
    tagsOut[tp] = cur;
  }
  for (const [pid, tags] of Object.entries(tagsOut)) if (!same(tags, T('papertags')[pid]?.tags)) ops.push({ op: 'set', col: 'papertags', id: pid, doc: { ...(T('papertags')[pid] ?? {}), tags } });

  // ---------- notes ----------
  for (const [pid, d] of Object.entries(inc.notes ?? {})) {
    const tp = P(pid);
    const text = String(d.text ?? '');
    if (!text.trim()) continue;
    const mine = T('notes')[tp];
    const mt = String(mine?.text ?? '');
    let next: string | null = null;
    if (!mt.trim()) next = text;
    else if (mt !== text) next = policy === 'theirs' ? text : policy === 'both' ? mt + SEP + text : null;
    if (next !== null) {
      ops.push({ op: 'set', col: 'notes', id: tp, doc: { ...(mine ?? {}), ...d, text: next } });
      st.notes++;
    }
  }

  // ---------- columns (by name), template labels (by label) ----------
  const colName = new Map(Object.entries(T('coldefs')).map(([id, d]) => [lc(d.name), id]));
  const colMap: Record<string, string> = {};
  const fieldMap: Record<string, Record<string, string>> = {};
  const colDocs: Record<string, Doc> = {};
  let order = Math.max(0, ...Object.values(T('coldefs')).map(d => Number(d.order) || 0));
  const incCols = Object.entries(inc.coldefs ?? {}).sort((a, b) => (Number(a[1].order) || 0) - (Number(b[1].order) || 0));
  for (const [id, d] of incCols) {
    const ex = colName.get(lc(d.name));
    const fields = (d.fields as { id: string; label: string; type: string; options?: string[] }[]) ?? [];
    if (!ex) {
      const nid = T('coldefs')[id] ? shortId('c') : id;
      colMap[id] = nid;
      colName.set(lc(d.name), nid);
      fieldMap[id] = Object.fromEntries(fields.map(f => [f.id, f.id]));
      colDocs[nid] = { ...d, order: ++order };
      st.columns++;
      continue;
    }
    colMap[id] = ex;
    const mine = (colDocs[ex] ?? T('coldefs')[ex])!;
    const mf = ((mine.fields as typeof fields) ?? []).map(f => ({ ...f }));
    const fm: Record<string, string> = {};
    for (const f of fields) {
      const m = mf.find(x => lc(x.label) === lc(f.label));
      if (m) {
        fm[f.id] = m.id;
        if (m.type === 'choice') m.options = [...new Set([...(m.options ?? []), ...(f.options ?? [])])];
      } else {
        const fid = mf.some(x => x.id === f.id) ? shortId('f') : f.id;
        mf.push({ ...f, id: fid });
        fm[f.id] = fid;
      }
    }
    fieldMap[id] = fm;
    const opts = [...new Set([...((mine.options as string[]) ?? []), ...((d.options as string[]) ?? [])])];
    const next = { ...mine, fields: mf, options: opts };
    if (!same(next, mine)) colDocs[ex] = next;
  }
  for (const [id, doc] of Object.entries(colDocs)) ops.push({ op: 'set', col: 'coldefs', id, doc });

  const colTypes = (cid: string) => String((colDocs[cid] ?? T('coldefs')[cid])?.type ?? '');
  for (const [pid, d] of Object.entries(inc.colvals ?? {})) {
    const tp = P(pid);
    const vals = { ...((T('colvals')[tp]?.vals as Record<string, unknown>) ?? {}) };
    let changed = false;
    for (const [cid, v] of Object.entries((d.vals as Record<string, unknown>) ?? {})) {
      const tc = colMap[cid] ?? cid;
      if (empty(v)) continue;
      let incoming = v;
      if (v && typeof v === 'object' && !Array.isArray(v)) incoming = Object.fromEntries(Object.entries(v as Record<string, unknown>).map(([f, x]) => [fieldMap[cid]?.[f] ?? f, x]));
      const cur = vals[tc];
      let next: unknown = cur;
      if (empty(cur)) next = incoming;
      else if (incoming && typeof incoming === 'object' && cur && typeof cur === 'object') {
        const o = { ...(cur as Record<string, unknown>) };
        for (const [f, x] of Object.entries(incoming as Record<string, unknown>)) {
          if (empty(x)) continue;
          if (empty(o[f]) || policy === 'theirs') o[f] = x;
          else if (policy === 'both' && typeof o[f] === 'string' && typeof x === 'string' && o[f] !== x) o[f] = o[f] + SEP + x;
        }
        next = o;
      } else if (!same(cur, incoming)) {
        if (policy === 'theirs') next = incoming;
        else if (policy === 'both' && typeof cur === 'string' && typeof incoming === 'string' && colTypes(tc) === 'text') next = cur + SEP + incoming;
      }
      if (!same(next, cur)) {
        vals[tc] = next;
        changed = true;
      }
    }
    if (changed) {
      ops.push({ op: 'set', col: 'colvals', id: tp, doc: { ...(T('colvals')[tp] ?? {}), vals } });
      st.colvals++;
    }
  }

  // ---------- highlights ----------
  for (const [aid, a] of Object.entries(inc.annotations ?? {})) {
    if (!known(String(a.pid))) continue;
    const id = T('annotations')[aid] ? shortId('a') : aid;
    ops.push({ op: 'set', col: 'annotations', id, doc: { ...a, pid: P(String(a.pid)) } });
    st.annotations++;
  }

  // ---------- handwriting (strokes) and sketch pages: follow their paper ----------
  for (const [id0, k] of Object.entries(inc.inks ?? {})) {
    if (!known(String(k.pid)) || T('inks')[id0]) continue; // the same stroke is already here
    ops.push({ op: 'set', col: 'inks', id: id0, doc: { ...k, pid: P(String(k.pid)) } });
  }
  for (const [id0, k] of Object.entries(inc.inkitems ?? {})) {
    if (!known(String(k.pid)) || T('inkitems')[id0]) continue; // text boxes / images on pen-note pages (2.13)
    ops.push({ op: 'set', col: 'inkitems', id: id0, doc: { ...k, pid: P(String(k.pid)) } });
  }
  for (const [id0, m] of Object.entries(inc.media ?? {})) {
    if (!known(String(m.pid)) || T('media')[id0]) continue;
    ops.push({ op: 'set', col: 'media', id: id0, doc: { ...m, pid: P(String(m.pid)) } });
  }
  for (const [pid, d] of Object.entries(inc.sketches ?? {})) {
    if (!known(pid)) continue;
    const tp = P(pid);
    const mine = Number(T('sketches')[tp]?.pages ?? 0);
    if (Number(d.pages ?? 0) > mine) ops.push({ op: 'set', col: 'sketches', id: tp, doc: { ...d, ...(T('sketches')[tp] ?? {}), pages: Number(d.pages) } });
  }

  // ---------- marks (status / stars / flags): follow their paper ----------
  for (const [pid, d] of Object.entries(inc.marks ?? {})) {
    if (!known(pid)) continue;
    const tp = P(pid);
    const mine = T('marks')[tp];
    if (!mine) ops.push({ op: 'set', col: 'marks', id: tp, doc: d });
    else if (policy === 'theirs') ops.push({ op: 'set', col: 'marks', id: tp, doc: { ...mine, ...d } });
    else if (policy === 'both') {
      const fill: Doc = { ...mine };
      for (const [k, v] of Object.entries(d)) if (fill[k] === undefined) fill[k] = v;
      if (!same(fill, mine)) ops.push({ op: 'set', col: 'marks', id: tp, doc: fill });
    }
  }

  // ---------- other module collections: add what's missing ----------
  const handled = new Set(['papers', 'autotagdefs', 'tagdefs', 'papertags', 'excluded', 'notes', 'coldefs', 'colvals', 'annotations', 'files', 'conflicts', 'settings', 'imported', 'marks', 'inks', 'inkitems', 'sketches', 'media']);
  for (const [col, docs] of Object.entries(inc)) {
    if (handled.has(col)) continue;
    for (const [id, doc] of Object.entries(docs)) if (!T(col)[id]) ops.push({ op: 'set', col, id, doc });
  }
  if (inc.settings?.db && !target.settings?.db) ops.push({ op: 'set', col: 'settings', id: 'db', doc: inc.settings.db });

  // ---------- PDFs: only for papers without one, and files not already here ----------
  const hashes = new Set(Object.values(T('files')).map(f => String(f.sha256)));
  const has = new Set(Object.keys(T('files')));
  const pdfs: MergePlan['pdfs'] = [];
  for (const f of b.files) {
    const tp = P(f.pid);
    if (has.has(tp) || (f.sha256 && hashes.has(f.sha256)) || !known(f.pid)) {
      st.pdfsSkipped++;
      continue;
    }
    has.add(tp);
    if (f.sha256) hashes.add(f.sha256);
    pdfs.push({ ref: f.ref, pid: tp, file: f });
    st.pdfs++;
  }

  // ---------- imported history (read-only) ----------
  if (b.history?.length) {
    st.history = b.history.length;
    const prev = (T('imported')['history']?.sources as unknown[]) ?? [];
    ops.push({ op: 'set', col: 'imported', id: 'history', doc: { sources: [...prev, { app: b.app, importedAt: new Date().toISOString(), events: b.history.map(e => ({ ...e, docId: e.docId ? P(e.docId) : e.docId })) }] } });
  }
  return { ops, pdfs, stats: st, idMap };
}

/** What the wizard previews before applying. */
export function bundleCounts(b: InterchangeBundle) {
  const n = (col: string) => Object.keys(b.collections[col] ?? {}).length;
  return { papers: n('papers'), excluded: n('excluded'), tags: n('tagdefs'), tagged: n('papertags'), notes: n('notes'), columns: n('coldefs'), colvals: n('colvals'), annotations: n('annotations'), pdfs: b.files.length, history: b.history?.length ?? 0 };
}
