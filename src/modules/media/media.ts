// Images and videos for a paper (2.2): files in the database's media/ folder in Drive, or YouTube / Vimeo links.
// `media/{id}` = {pid, kind, name, path?, driveId?, size?, mime?, url?, caption, added}. Deleting moves the file
// to trash/ (Undo / Restore bring it back), like PDFs.
import type { Op } from '../../core/engine';
import type { Collections } from '../../core/schemas';
import { shortId } from '../../core/ids';

export type MediaKind = 'image' | 'video' | 'link';
export type Media = { id: string; pid: string; kind: MediaKind; name: string; path?: string; driveId?: string; size?: number; mime?: string; url?: string; caption: string; added: string };

export const MAX_VIDEO_MB = 200;
export const MAX_IMAGE_MB = 25;

export function mediaOf(c: Collections, pid: string): Media[] {
  return Object.entries(c.media ?? {})
    .filter(([, d]) => d.pid === pid && !d.onPage) // images placed on pen-note pages (2.13) live there
    .map(([id, d]) => ({ ...(d as Omit<Media, 'id'>), id, caption: String(d.caption ?? '') }))
    .sort((a, b) => (a.added < b.added ? -1 : 1));
}

export function kindOf(f: { type: string; name: string }): 'image' | 'video' | null {
  if (f.type.startsWith('image/') || /\.(png|jpe?g|gif|webp|svg|avif)$/i.test(f.name)) return 'image';
  if (f.type.startsWith('video/') || /\.(mp4|webm|mov|m4v|ogv)$/i.test(f.name)) return 'video';
  return null;
}
/** Why a file can't be added ('' = fine). */
export function rejectReason(f: { type: string; name: string; size: number }): string {
  const k = kindOf(f);
  if (!k) return `${f.name}: only images and videos`;
  const max = (k === 'video' ? MAX_VIDEO_MB : MAX_IMAGE_MB) * 1048576;
  return f.size > max ? `${f.name}: larger than ${k === 'video' ? MAX_VIDEO_MB : MAX_IMAGE_MB} MB (use a YouTube / Vimeo link for long videos)` : '';
}

/** YouTube / Vimeo link → privacy-friendly embed URL; null if not a known video link. */
export function videoEmbed(url: string): { provider: 'YouTube' | 'Vimeo'; id: string; embed: string; thumb?: string } | null {
  let u: URL;
  try {
    u = new URL(url.trim());
  } catch {
    return null;
  }
  const host = u.hostname.replace(/^www\.|^m\./, '');
  let yt = '';
  if (host === 'youtu.be') yt = u.pathname.slice(1);
  else if (host === 'youtube.com' || host === 'youtube-nocookie.com') yt = u.searchParams.get('v') ?? (u.pathname.match(/^\/(?:embed|shorts|live)\/([\w-]+)/)?.[1] ?? '');
  if (/^[\w-]{6,}$/.test(yt)) {
    const t = Number(u.searchParams.get('t')?.replace(/s$/, '') ?? u.searchParams.get('start') ?? 0) || 0;
    return { provider: 'YouTube', id: yt, embed: `https://www.youtube-nocookie.com/embed/${yt}${t ? `?start=${t}` : ''}`, thumb: `https://i.ytimg.com/vi/${yt}/hqdefault.jpg` };
  }
  const vm = host === 'vimeo.com' || host === 'player.vimeo.com' ? u.pathname.match(/(\d{5,})/)?.[1] : undefined;
  if (vm) return { provider: 'Vimeo', id: vm, embed: `https://player.vimeo.com/video/${vm}` };
  return null;
}

const safe = (s: string) => s.replace(/[^\w.-]+/g, '_').replace(/_+/g, '_').slice(-80) || 'file';
/** Drive path for a new media file (unique among this database's media). */
export function mediaPath(c: Collections, name: string): string {
  const taken = new Set(Object.values(c.media ?? {}).map(d => String(d.path ?? '')));
  const base = safe(name);
  let p = `media/${base}`;
  for (let i = 2; taken.has(p); i++) p = `media/${base.replace(/(\.[^.]*)?$/, `_${i}$1`)}`;
  return p;
}

export function addFileMediaOps(pid: string, kind: 'image' | 'video', name: string, path: string, driveId: string, size: number, mime: string): { id: string; ops: Op[] } {
  const id = shortId('x');
  return {
    id,
    ops: [
      { op: 'file', kind: 'upload', to: path, driveId },
      { op: 'set', col: 'media', id, doc: { pid, kind, name, path, driveId, size, mime, caption: '', added: new Date().toISOString() } },
    ],
  };
}
export function addLinkOps(pid: string, url: string, caption = ''): { id: string; ops: Op[] } | null {
  const v = videoEmbed(url);
  if (!v) return null;
  const id = shortId('x');
  return { id, ops: [{ op: 'set', col: 'media', id, doc: { pid, kind: 'link', name: `${v.provider} video`, url: url.trim(), caption, added: new Date().toISOString() } }] };
}
export function captionOps(c: Collections, id: string, caption: string): Op[] {
  const d = c.media?.[id];
  return d && d.caption !== caption ? [{ op: 'set', col: 'media', id, doc: { ...d, caption } }] : [];
}
/** Delete: the file goes to trash/ (until Empty trash), the record is removed. */
export function deleteMediaOps(c: Collections, id: string): Op[] {
  const d = c.media?.[id];
  if (!d) return [];
  const ops: Op[] = [];
  if (d.driveId && d.path) ops.push({ op: 'file', kind: 'trash', from: String(d.path), to: 'trash/' + String(d.path).split('/').pop(), driveId: String(d.driveId) });
  ops.push({ op: 'del', col: 'media', id });
  return ops;
}
