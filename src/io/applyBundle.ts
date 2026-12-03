// Apply a bundle to an open database as ONE undoable action: plan the merge, upload the PDFs first
// (with progress), then record everything. Used by the import wizard and by Copy / Move to database.
import type { Op } from '../core/engine';
import type { Collections } from '../core/schemas';
import type { DbSession } from '../core/sync';
import { toPaper, paperRef } from '../core/model';
import { sha256 } from '../modules/pdf/inspect';
import { baseName, uniquePath } from '../modules/pdf/naming';
import { planMerge, type MergePlan, type Policy } from './merge';
import type { InterchangeBundle } from './types';

export type ApplyOpts = {
  policy?: Policy;
  /** Ops that run first in the same action (e.g. remove papers being replaced). */
  pre?: Op[];
  /** The target as it will be after `pre` (so the plan sees it). Default: the session's collections. */
  base?: Collections;
  by?: 'import' | 'user';
  label: string;
  progress?: (msg: string) => void;
};

export async function applyBundleTo(s: DbSession, bundle: InterchangeBundle, blobs: Map<string, Blob>, o: ApplyOpts): Promise<{ plan: MergePlan; pdfs: number }> {
  const base = o.base ?? s.engine.collections;
  const plan = planMerge(base, bundle, o.policy ?? 'mine');
  const fileOps: Op[] = [];
  const taken = new Set(Object.values(base.files ?? {}).map(f => String(f.path)));
  const total = plan.pdfs.reduce((a, p) => a + (blobs.get(p.ref)?.size ?? 0), 0);
  let sent = 0;
  for (let i = 0; i < plan.pdfs.length; i++) {
    const p = plan.pdfs[i]!;
    const blob = blobs.get(p.ref);
    if (!blob) continue;
    const doc = (bundle.collections.papers?.[p.file.pid] ?? base.papers?.[p.pid])!;
    const paper = toPaper(p.pid, doc);
    const path = uniquePath(baseName({ date: paper.date, title: paper.title, venue: paper.venue, ref: paperRef(paper) }, String(base.settings?.db?.pdfPattern ?? bundle.database.settings?.pdfPattern ?? '{year}_{title}')), taken);
    taken.add(path);
    const ref = await s.uploadPdf(path.slice(5), blob, b => o.progress?.(`Uploading PDF ${i + 1} of ${plan.pdfs.length}: ${((sent + b) / 1048576).toFixed(1)} / ${(total / 1048576).toFixed(1)} MB`));
    sent += blob.size;
    const hash = p.file.sha256 || (await sha256(await blob.arrayBuffer()));
    fileOps.push({ op: 'file', kind: 'upload', to: path, driveId: ref.fileId });
    fileOps.push({ op: 'set', col: 'files', id: p.pid, doc: { driveId: ref.fileId, path, sha256: hash, size: blob.size, orig: p.file.name, added: new Date().toISOString(), title: paper.title } });
  }
  o.progress?.('Saving…');
  const ops = [...(o.pre ?? []), ...plan.ops, ...fileOps];
  if (ops.length) s.engine.apply(ops, { by: o.by ?? 'import', label: o.label });
  await s.flush();
  return { plan, pdfs: fileOps.length / 2 };
}
