// PDF ingest (port of the desktop pdf module pipeline):
//   read → same file already here? → for a given paper: attach
//   → local match (DOI, arXiv, title) → attach (unless the paper already has a PDF)
//   → online lookup; a candidate that fits the PDF: add the paper + attach
//   → otherwise a review card in Add paper.
import { create } from 'zustand';
import type { DbSession } from '../../core/sync';
import { addCandidatesOps, blankCandidate, dupOf, paperIndex, type Candidate } from '../add_paper/lookup';
import { useAddPaper } from '../add_paper/store';
import { PdfRuleError, attachPdf } from './files';
import { inspectPdf } from './inspect';
import { byHash, fits, localMatch, lookupQueries, type PdfInfo } from './match';

export type LogState = 'busy' | 'added' | 'attached' | 'exists' | 'review' | 'error';
export type LogLine = { id: number; name: string; st: LogState; text: string; pid?: string };

type PdfLog = { lines: LogLine[]; open: boolean; add(name: string): number; set(id: number, p: Partial<LogLine>): void; close(): void };
let seq = 0;
export const usePdfLog = create<PdfLog>(set => ({
  lines: [],
  open: false,
  add: name => {
    const id = ++seq;
    set(s => ({ open: true, lines: [...(s.open ? s.lines : []), { id, name, st: 'busy', text: 'Reading…' }] }));
    return id;
  },
  set: (id, p) => set(s => ({ lines: s.lines.map(l => (l.id === id ? { ...l, ...p } : l)) })),
  close: () => set({ open: false, lines: [] }),
}));

const short = (s: string) => (s.length > 60 ? s.slice(0, 58) + '…' : s);
const titleOf = (s: DbSession, pid: string) => String(s.engine.collections.papers?.[pid]?.title ?? pid);
export type Lookup = (q: string) => Promise<Candidate[]>;

async function attach(s: DbSession, file: File, info: PdfInfo, pid: string, st: 'added' | 'attached', id: number) {
  const L = usePdfLog.getState();
  try {
    const r = await attachPdf(s, pid, file, info.hash, (sent, total) => L.set(id, { text: `Uploading ${Math.round((100 * sent) / Math.max(total, 1))} %…` }));
    L.set(id, { st, pid, text: (st === 'added' ? 'Added to your list as “' : 'Attached to “') + short(titleOf(s, pid)) + '” → ' + r.path });
  } catch (e) {
    if (e instanceof PdfRuleError && e.code === 'exists') return L.set(id, { st: 'exists', pid: e.pid, text: `Already exists: this file is in your database (${short(titleOf(s, e.pid ?? ''))})` });
    if (e instanceof PdfRuleError && e.code === 'has_pdf') return L.set(id, { st: 'exists', pid, text: `Already exists: “${short(titleOf(s, pid))}” already has a PDF. The new file was not added.` });
    L.set(id, { st: 'error', text: e instanceof Error ? e.message : String(e) });
  }
}

export async function ingestOne(s: DbSession, file: File, lookup: Lookup, forPid?: string): Promise<void> {
  const L = usePdfLog.getState();
  const id = L.add(file.name);
  if (!/\.pdf$/i.test(file.name) && file.type !== 'application/pdf') return L.set(id, { st: 'error', text: 'Not a PDF' });
  if (s.engine.readOnly) return L.set(id, { st: 'error', text: 'Read-only database' });
  const info = await inspectPdf(file);
  const c = s.engine.collections;
  const dup = byHash(c, info.hash);
  if (dup) return L.set(id, { st: 'exists', pid: dup, text: `Already exists: this file is in your database (${short(titleOf(s, dup))})` });
  if (forPid) return attach(s, file, info, forPid, 'attached', id);
  let pid = localMatch(info, c);
  let cand: Candidate | null = null;
  let netErr = false;
  if (!pid) {
    L.set(id, { text: 'Looking it up…' });
    for (const q of lookupQueries(info)) {
      let cs: Candidate[] = [];
      try {
        cs = await lookup(q);
      } catch {
        netErr = true;
        break;
      }
      const f = cs.find(x => fits(x, info));
      if (f) {
        cand = f;
        break;
      }
    }
    if (cand) pid = dupOf(cand, paperIndex(s.engine.collections));
  }
  if (pid) {
    if (s.engine.collections.files?.[pid]) return L.set(id, { st: 'exists', pid, text: `Already exists: “${short(titleOf(s, pid))}” already has a PDF. The new file was not added.` });
    return attach(s, file, info, pid, 'attached', id);
  }
  if (cand) {
    const { ops, pids } = addCandidatesOps(s.engine.collections, [cand]);
    for (const o of ops) if (o.op === 'set') o.doc = { ...o.doc, origin: 'pdf' };
    if (pids[0]) {
      s.engine.apply(ops, { label: 'Add paper from PDF' });
      return attach(s, file, info, pids[0], 'added', id);
    }
  }
  // not sure: a card in Add paper; adding it attaches the PDF
  const card: Candidate = { ...blankCandidate(), title: info.title, id: info.dois[0] || (info.arxiv ? '10.48550/arxiv.' + info.arxiv : ''), src: 'From PDF' };
  useAddPaper.getState().review({ q: info.title || file.name, c: [card], sel: 0, on: true, state: 'ok', file: { name: file.name }, after: newPid => void attach(s, file, info, newPid, 'added', id) });
  L.set(id, { st: 'review', text: (netErr ? 'Offline, so it could not be looked up. ' : 'Not sure which paper this is. ') + 'Check the card in Add paper, then Add selected.' });
}

let busy: Promise<void> = Promise.resolve();
/** One file at a time, in order. */
export function ingest(s: DbSession, files: File[], lookup: Lookup, forPid?: string): Promise<void> {
  const pdfs = files.filter(f => /\.pdf$/i.test(f.name) || f.type === 'application/pdf');
  if (!pdfs.length) {
    const id = usePdfLog.getState().add(files[0]?.name ?? 'file');
    usePdfLog.getState().set(id, { st: 'error', text: 'Only PDF files can be added' });
    return busy;
  }
  busy = busy.then(async () => {
    for (const f of pdfs) await ingestOne(s, f, lookup, forPid).catch(() => undefined);
  });
  return busy;
}

export function summary(lines: LogLine[]): string {
  const n = (k: LogState) => lines.filter(l => l.st === k).length;
  return (
    [
      [n('added'), 'added'],
      [n('attached'), 'attached'],
      [n('exists'), 'already existed'],
      [n('review'), 'to check'],
      [n('error'), 'failed'],
    ] as [number, string][]
  )
    .filter(x => x[0])
    .map(x => `${x[0]} ${x[1]}`)
    .join(' · ');
}
