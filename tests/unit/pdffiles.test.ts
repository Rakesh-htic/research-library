// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { DbSession } from '../../src/core/sync';
import { MemoryAdapter } from '../../src/storage/memory';
import { MemoryStore } from '../../src/storage/local';
import { PdfRuleError, attachPdf, renameAllOps } from '../../src/modules/pdf/files';
import { deleteForGoodOps } from '../../src/modules/list/ops';
import { setSettingOps } from '../../src/modules/list/ops';
import { trashOf, restoreOps } from '../../src/modules/history/history';
import type { RLEvent } from '../../src/core/schemas';

async function setup() {
  const drive = new MemoryAdapter();
  await drive.init();
  const ref = await drive.createDatabase('d', 'D');
  const s = await DbSession.open(drive, new MemoryStore(), { dbId: 'd', folderId: ref.folderId, name: 'D', created: '' });
  s.pushDelay = 1e9;
  const log: RLEvent[] = [];
  s.engine.subscribe(e => log.push(...e));
  s.engine.apply(
    [
      { op: 'set', col: 'papers', id: 'W1', doc: { title: 'ErgoSurf: Ergodic Control', date: '2026-08-06', origin: 'lookup' } },
      { op: 'set', col: 'papers', id: 'W2', doc: { title: 'ErgoSurf: Ergodic Control', date: '2026-01-01' } },
    ],
    { by: 'import', label: 'x' },
  );
  const folderOf = (fileId: string) => {
    const st = (drive as unknown as { s: { files: Record<string, { parent: string; name: string; kind: string }> } }).s.files;
    const f = st[fileId]!;
    return st[f.parent]!.kind + '/' + f.name;
  };
  return { drive, s, log, folderOf };
}
const pdf = (txt: string) => Object.assign(new Blob([txt], { type: 'application/pdf' }), { name: 'orig.pdf' });

describe('attach, undo, redo (files move in Drive)', () => {
  it('uploads to pdfs/{year}_{title}.pdf; undo → trash/, redo → back', async () => {
    const { s, folderOf } = await setup();
    const { path } = await attachPdf(s, 'W1', pdf('one'), 'h1');
    expect(path).toBe('pdfs/2026_ErgoSurf_Ergodic_Control.pdf');
    const f = s.engine.get('files', 'W1')!;
    expect(f).toMatchObject({ path, sha256: 'h1', size: 3, orig: 'orig.pdf' });
    expect(folderOf(String(f.driveId))).toBe('pdfs/2026_ErgoSurf_Ergodic_Control.pdf');
    s.engine.undo();
    await s.filesSettled();
    expect(s.engine.get('files', 'W1')).toBeNull();
    expect(folderOf(String(f.driveId))).toBe('trash/2026_ErgoSurf_Ergodic_Control.pdf');
    s.engine.redo();
    await s.filesSettled();
    expect(s.engine.get('files', 'W1')).not.toBeNull();
    expect(folderOf(String(f.driveId))).toBe('pdfs/2026_ErgoSurf_Ergodic_Control.pdf');
  });
  it('"Already exists": same file anywhere, or the paper already has a PDF', async () => {
    const { s } = await setup();
    await attachPdf(s, 'W1', pdf('one'), 'h1');
    await expect(attachPdf(s, 'W2', pdf('one'), 'h1')).rejects.toMatchObject({ code: 'exists', pid: 'W1' });
    await expect(attachPdf(s, 'W1', pdf('two'), 'h2')).rejects.toMatchObject({ code: 'has_pdf' });
    await expect(attachPdf(s, 'W404', pdf('x'), 'h3')).rejects.toBeInstanceOf(PdfRuleError);
  });
  it('same name for two papers → _2', async () => {
    const { s } = await setup();
    await attachPdf(s, 'W1', pdf('one'), 'h1');
    s.engine.apply(setSettingOps(s.engine.collections, { pdfPattern: '{title}' }), { label: 'p' });
    const { path } = await attachPdf(s, 'W2', pdf('two'), 'h2');
    expect(path).toBe('pdfs/ErgoSurf_Ergodic_Control.pdf');
    expect((await attachPdf(s, 'W2', pdf('x'), 'h9').catch(e => e)).code).toBe('has_pdf');
  });
});

describe('rename all, delete for good, trash', () => {
  it('rename all PDFs to the pattern = one undoable action', async () => {
    const { s, folderOf } = await setup();
    await attachPdf(s, 'W1', pdf('one'), 'h1');
    s.engine.apply(setSettingOps(s.engine.collections, { pdfPattern: '{year}-{id}' }), { label: 'p' });
    const ops = renameAllOps(s.engine.collections);
    s.engine.apply(ops, { label: 'Rename PDFs' });
    await s.filesSettled();
    const f = s.engine.get('files', 'W1')!;
    expect(f.path).toBe('pdfs/2026-W1.pdf');
    expect(folderOf(String(f.driveId))).toBe('pdfs/2026-W1.pdf');
    s.engine.undo();
    await s.filesSettled();
    expect(folderOf(String(f.driveId))).toBe('pdfs/2026_ErgoSurf_Ergodic_Control.pdf');
    expect(renameAllOps(s.engine.collections, '{year}_{title}')).toEqual([]);
  });
  it('delete for good moves the PDF to trash/; it shows in Trash and restores', async () => {
    const { s, log, folderOf } = await setup();
    await attachPdf(s, 'W1', pdf('one'), 'h1');
    const id = String(s.engine.get('files', 'W1')!.driveId);
    s.engine.apply(deleteForGoodOps(s.engine.collections, 'W1'), { label: 'Delete for good' });
    await s.filesSettled();
    expect(folderOf(id)).toBe('trash/2026_ErgoSurf_Ergodic_Control.pdf');
    const tr = trashOf(log, s.engine.collections);
    expect(tr[0]!.events.some(e => e.op === 'file')).toBe(true);
    s.engine.apply(restoreOps(tr[0]!, s.engine.collections), { by: 'restore', label: 'Restore' });
    await s.filesSettled();
    expect(folderOf(id)).toBe('pdfs/2026_ErgoSurf_Ergodic_Control.pdf');
    expect(s.engine.get('papers', 'W1')).not.toBeNull();
    expect(s.engine.get('files', 'W1')).not.toBeNull();
  });
});
