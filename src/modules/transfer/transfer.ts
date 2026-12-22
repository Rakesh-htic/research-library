// Copy / Move selected papers to another database (new or existing), with everything attached:
// notes, tags, column values, highlights and PDFs. Papers already in the target: Replace or Keep the old one.
import { Engine } from '../../core/engine';
import { PER_PAPER_COLLECTIONS, PID_REF_COLLECTIONS, type Collections } from '../../core/schemas';
import type { DbSession } from '../../core/sync';
import { makeBundle } from '../../exporters/rl-interchange';
import { planMerge } from '../../io/merge';
import { applyBundleTo } from '../../io/applyBundle';
import type { InterchangeBundle } from '../../io/types';
import { deletePapersOps } from '../list/ops';

export type Dup = { pid: string; targetPid: string; title: string };
export type Decision = 'replace' | 'keep';

/** The selected papers as a bundle, with only the tags / columns they use. */
export function selectionBundle(c: Collections, name: string, pids: string[]): InterchangeBundle {
  const b = makeBundle(c, name, pids);
  const cols = b.collections;
  const usedTags = new Set(Object.values(cols.papertags ?? {}).flatMap(d => (d.tags as string[] | undefined) ?? []));
  cols.tagdefs = Object.fromEntries(Object.entries(cols.tagdefs ?? {}).filter(([id]) => usedTags.has(id)));
  const usedCols = new Set(Object.values(cols.colvals ?? {}).flatMap(d => Object.keys((d.vals as Record<string, unknown> | undefined) ?? {})));
  cols.coldefs = Object.fromEntries(Object.entries(cols.coldefs ?? {}).filter(([id]) => usedCols.has(id)));
  delete cols.settings; // the target keeps its own settings
  delete cols.stickies; // database notes, not paper data
  delete cols.imported;
  return b;
}

/** Selected papers that the target already has (same id, DOI, arXiv, OpenAlex id or title). */
export function findDups(target: Collections, b: InterchangeBundle): Dup[] {
  const { idMap } = planMerge(target, b, 'mine');
  return Object.keys(b.collections.papers ?? {})
    .filter(pid => idMap[pid] && target.papers?.[idMap[pid]!])
    .map(pid => ({ pid, targetPid: idMap[pid]!, title: String(target.papers![idMap[pid]!]!.title ?? '') }));
}

/** Drop papers (and their per-paper data) from a bundle. */
export function withoutPapers(b: InterchangeBundle, drop: Set<string>): InterchangeBundle {
  if (!drop.size) return b;
  const cols: Collections = {};
  for (const [col, docs] of Object.entries(b.collections)) {
    cols[col] = {};
    for (const [id, d] of Object.entries(docs)) {
      if ((col === 'papers' || PER_PAPER_COLLECTIONS.includes(col)) && drop.has(id)) continue;
      if (PID_REF_COLLECTIONS.includes(col) && drop.has(String(d.pid))) continue;
      cols[col]![id] = d;
    }
  }
  return { ...b, collections: cols, files: b.files.filter(f => !drop.has(f.pid)) };
}

export type TransferResult = { sent: number; replaced: number; kept: number; pdfs: number; moved: number };

/** Run a copy / move into an open target session (one undoable action in each database). */
export async function transfer(o: {
  src: DbSession;
  srcName: string;
  target: DbSession;
  targetName: string;
  pids: string[];
  decisions: Record<string, Decision>;
  mode: 'copy' | 'move';
  progress?: (msg: string) => void;
}): Promise<TransferResult> {
  const c = o.src.engine.collections;
  const all = selectionBundle(c, o.srcName, o.pids);
  const dups = findDups(o.target.engine.collections, all);
  const keep = new Set(dups.filter(d => o.decisions[d.pid] !== 'replace').map(d => d.pid));
  const replace = dups.filter(d => o.decisions[d.pid] === 'replace');
  const b = withoutPapers(all, keep);
  // PDFs come from this database's Drive folder
  const blobs = new Map<string, Blob>();
  for (const [i, f] of b.files.entries()) {
    const id = String(c.files?.[f.pid]?.driveId ?? '');
    if (!id) continue;
    o.progress?.(`Reading PDF ${i + 1} of ${b.files.length}…`);
    blobs.set(f.ref, await o.src.downloadFile(id));
  }
  // replaced papers leave the target first (to its Trash), in the same action
  const pre = deletePapersOps(o.target.engine.collections, replace.map(d => d.targetPid));
  const scratch = new Engine(o.target.engine.collections);
  if (pre.length) scratch.apply(pre);
  const verb = o.mode === 'move' ? 'Moved' : 'Copied';
  const { pdfs } = await applyBundleTo(o.target, b, blobs, { pre, base: scratch.collections, by: 'user', label: `${verb} ${o.pids.length - keep.size} from “${o.srcName}”`, progress: o.progress });
  let moved = 0;
  if (o.mode === 'move') {
    const ops = deletePapersOps(o.src.engine.collections, o.pids);
    if (ops.length) o.src.engine.apply(ops, { label: `Moved ${o.pids.length} to “${o.targetName}”` });
    moved = o.pids.length;
    await o.src.flush();
  }
  return { sent: o.pids.length - keep.size, replaced: replace.length, kept: keep.size, pdfs, moved };
}
