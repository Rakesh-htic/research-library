// Images on pen-note pages (2.13): the file goes to the database's media/ folder (like paper media) but is
// marked `onPage`, so it shows on the page and not in the paper's Media list.
import type { DbSession } from '../../core/sync';
import { addFileMediaOps, mediaPath, rejectReason } from '../media/media';
import { changeOps } from './ink';

/** Pick an image file (the iPad offers Photos, the camera and Files). */
export function pickImage(onFile: (f: File) => void) {
  const inp = document.createElement('input');
  inp.type = 'file';
  inp.accept = 'image/*';
  inp.onchange = () => inp.files?.[0] && onFile(inp.files[0]);
  inp.click();
}

async function naturalSize(f: Blob): Promise<{ w: number; h: number }> {
  try {
    const b = await createImageBitmap(f);
    const r = { w: b.width, h: b.height };
    b.close();
    return r;
  } catch {
    return { w: 4, h: 3 };
  }
}

/** Upload and place an image on a page (centred, half the page wide). Returns an error message or ''. */
export async function addPageImage(session: DbSession, pid: string, page: number, ratio: number, f: File, say: (m: string) => void = () => undefined): Promise<string> {
  const why = rejectReason(f);
  if (why) return why;
  if (!f.type.startsWith('image/') && !/\.(png|jpe?g|gif|webp|svg|avif)$/i.test(f.name)) return `${f.name}: only images`;
  const size = await naturalSize(f);
  const path = mediaPath(session.engine.collections, f.name || 'image.png');
  try {
    say(`Uploading ${f.name}…`);
    const ref = await session.uploadMedia(path.slice('media/'.length), f);
    const add = addFileMediaOps(pid, 'image', f.name || 'image.png', path, ref.fileId, f.size, f.type || 'image/*');
    const ops = add.ops.map(o => (o.op === 'set' && o.col === 'media' ? { ...o, doc: { ...o.doc, onPage: true } } : o));
    const w = 0.5;
    const h = Math.min(0.8, (w * size.h) / size.w / ratio);
    const item = { pid, where: 'sketch' as const, page, kind: 'image' as const, x: (1 - w) / 2, y: 0.1, w, h, media: add.id };
    session.engine.apply([...ops, ...changeOps(session.engine.collections, { addItems: [item] })], { label: 'Add image' });
    say('');
    return '';
  } catch (e) {
    return `${f.name}: ${e instanceof Error ? e.message : String(e)}`;
  }
}
