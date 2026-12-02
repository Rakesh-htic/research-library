// PDFs of a database: files/{pid} = {driveId, path:'pdfs/<name>.pdf', sha256, size, orig, added, title}.
// Rules (desktop): the same file (hash) already in the database, or the paper already has a PDF → "Already exists".
import type { Op } from '../../core/engine';
import { paperRef, toPaper } from '../../core/model';
import type { Collections } from '../../core/schemas';
import type { DbSession } from '../../core/sync';
import { byHash } from './match';
import { DEFAULT_PATTERN, baseName, uniquePath } from './naming';

export class PdfRuleError extends Error {
  constructor(
    message: string,
    readonly code: 'exists' | 'has_pdf' | 'no_paper',
    readonly pid?: string,
  ) {
    super(message);
  }
}

export const pdfPattern = (c: Collections) => String((c.settings?.db as Record<string, unknown> | undefined)?.pdfPattern || DEFAULT_PATTERN);
const takenPaths = (c: Collections, except?: string) => new Set(Object.entries(c.files ?? {}).filter(([pid]) => pid !== except).map(([, d]) => String(d.path)));

export function targetPath(c: Collections, pid: string, pattern = pdfPattern(c)): string {
  const p = toPaper(pid, c.papers![pid]!);
  return uniquePath(baseName({ date: p.date, title: p.title, venue: p.venue, ref: paperRef(p) }, pattern), takenPaths(c, pid));
}

/** Check the rules before uploading. */
export function checkAttach(c: Collections, pid: string, hash: string, replace = false): void {
  if (!c.papers?.[pid]) throw new PdfRuleError('Paper not found', 'no_paper');
  const dup = byHash(c, hash);
  if (dup) throw new PdfRuleError('This PDF is already in your database', 'exists', dup);
  if (c.files?.[pid] && !replace) throw new PdfRuleError('This paper already has a PDF', 'has_pdf', pid);
}

/** Upload, then record (upload event + files doc) as one undoable action. */
export async function attachPdf(session: DbSession, pid: string, file: Blob & { name?: string }, hash: string, onProgress?: (sent: number, total: number) => void, replace = false): Promise<{ path: string }> {
  checkAttach(session.engine.collections, pid, hash, replace);
  const path = targetPath(session.engine.collections, pid);
  const ref = await session.uploadPdf(path.slice('pdfs/'.length), file, onProgress);
  const c = session.engine.collections;
  // rules again: something may have changed during the upload
  try {
    checkAttach(c, pid, hash, replace);
  } catch (e) {
    await session.deleteFile(ref.fileId).catch(() => undefined);
    throw e;
  }
  const title = String(c.papers?.[pid]?.title ?? '');
  const ops: Op[] = [
    ...(replace ? removePdfOps(c, pid) : []), // the old PDF (and its highlights) go to Trash
    { op: 'file', kind: 'upload', to: path, driveId: ref.fileId },
    { op: 'set', col: 'files', id: pid, doc: { driveId: ref.fileId, path, sha256: hash, size: file.size, orig: file.name ?? '', added: new Date().toISOString(), title } },
  ];
  session.engine.apply(ops, { label: replace ? 'Replace PDF' : 'Attach PDF' });
  return { path };
}

/** Settings → "Rename all PDFs to pattern": one undoable action (the executor renames in Drive). */
export function renameAllOps(c: Collections, pattern = pdfPattern(c)): Op[] {
  const ops: Op[] = [];
  const taken = new Set<string>();
  const files = Object.entries(c.files ?? {}).sort(([a], [b]) => a.localeCompare(b));
  for (const [pid, d] of files) {
    const p = c.papers?.[pid];
    if (!p || !d.path) continue;
    const paper = toPaper(pid, p);
    const want = uniquePath(baseName({ date: paper.date, title: paper.title, venue: paper.venue, ref: paperRef(paper) }, pattern), taken);
    taken.add(want);
    if (want === d.path) continue;
    ops.push({ op: 'file', kind: 'rename', from: String(d.path), to: want, ...(d.driveId ? { driveId: String(d.driveId) } : {}) });
    ops.push({ op: 'set', col: 'files', id: pid, doc: { ...d, path: want } });
  }
  return ops;
}

/** Remove a paper's PDF (to trash/) — used by Delete for good. */
export function trashPdfOps(c: Collections, pid: string): Op[] {
  const d = c.files?.[pid];
  if (!d) return [];
  const from = String(d.path);
  return [
    { op: 'file', kind: 'trash', from, to: 'trash/' + from.split('/').pop(), ...(d.driveId ? { driveId: String(d.driveId) } : {}) },
    { op: 'del', col: 'files', id: pid },
  ];
}

/** Remove a paper's PDF and its highlights (to Trash; Undo / Restore brings them back). */
export function removePdfOps(c: Collections, pid: string): Op[] {
  const ops = trashPdfOps(c, pid);
  for (const [aid, a] of Object.entries(c.annotations ?? {})) if (a.pid === pid) ops.push({ op: 'del', col: 'annotations', id: aid });
  return ops;
}
