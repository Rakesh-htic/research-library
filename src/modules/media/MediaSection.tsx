// Media in the paper's Details panel: thumbnails, + Add (images / videos, a YouTube or Vimeo link, or paste an
// image), and a viewer that plays them here. Files go to the database's media/ folder in Drive.
import { useEffect, useRef, useState } from 'react';
import type { DbSession } from '../../core/sync';
import { useApp } from '../../state/app';
import { Button, Dialog, Popover } from '../../ui/ui';
import { ChevronLeft, ChevronRight, Ico, Play, Trash2 } from '../../ui/icons';
import { pdfCache } from '../pdf/cache';
import { addFileMediaOps, addLinkOps, captionOps, deleteMediaOps, kindOf, mediaOf, mediaPath, rejectReason, videoEmbed, type Media } from './media';
import './media.css';

/** Object URL of a media file (offline cache → Drive). */
export function useBlobUrl(session: DbSession, driveId?: string) {
  const cacheMB = useApp(s => Number(s.registry?.settings?.pdfCacheMB ?? 500));
  const [url, setUrl] = useState('');
  const [err, setErr] = useState('');
  useEffect(() => {
    if (!driveId) return;
    let alive = true;
    let u = '';
    pdfCache(cacheMB)
      .get(driveId, () => session.downloadFile(driveId))
      .then(b => {
        if (!alive) return;
        u = URL.createObjectURL(b);
        setUrl(u);
      })
      .catch(e => alive && setErr(e instanceof Error ? e.message : String(e)));
    return () => {
      alive = false;
      if (u) URL.revokeObjectURL(u);
    };
  }, [session, driveId, cacheMB]);
  return { url, err };
}

export async function addMediaFiles(session: DbSession, pid: string, files: File[], say: (m: string) => void) {
  const bad: string[] = [];
  let added = 0;
  for (const f of files) {
    const why = rejectReason(f);
    if (why) {
      bad.push(why);
      continue;
    }
    const kind = kindOf(f)!;
    const path = mediaPath(session.engine.collections, f.name);
    say(`Uploading ${f.name}…`);
    try {
      const ref = await session.uploadMedia(path.slice('media/'.length), f, (s, t) => say(`Uploading ${f.name}: ${Math.round((100 * s) / Math.max(t, 1))} %`));
      session.engine.apply(addFileMediaOps(pid, kind, f.name, path, ref.fileId, f.size, f.type || (kind === 'image' ? 'image/*' : 'video/*')).ops, { label: `Add ${kind}` });
      added++;
    } catch (e) {
      bad.push(`${f.name}: ${e instanceof Error ? e.message : String(e)}`);
    }
  }
  say([added ? `Added ${added}.` : '', ...bad].filter(Boolean).join(' '));
}

function Thumb({ session, m, onOpen }: { session: DbSession; m: Media; onOpen: () => void }) {
  const { url } = useBlobUrl(session, m.kind === 'link' ? undefined : m.driveId);
  const v = m.kind === 'link' ? videoEmbed(m.url ?? '') : null;
  return (
    <button type="button" className="mx-thumb" onClick={onOpen} aria-label={`Open ${m.kind}: ${m.caption || m.name}`} title={m.caption || m.name}>
      {m.kind === 'image' && url && <img src={url} alt="" />}
      {m.kind === 'video' && url && <video src={url} muted preload="metadata" />}
      {m.kind === 'link' && v?.thumb && <img src={v.thumb} alt="" />}
      {m.kind === 'link' && !v?.thumb && <span className="mx-prov">{v?.provider ?? 'Video'}</span>}
      {m.kind !== 'image' && (
        <span className="mx-play" aria-hidden="true">
          <Ico icon={Play} size={18} />
        </span>
      )}
    </button>
  );
}

export function MediaSection({ session, pid }: { session: DbSession; pid: string }) {
  const c = session.engine.collections;
  const ro = session.engine.readOnly;
  const items = mediaOf(c, pid);
  const [open, setOpen] = useState<number | null>(null);
  const [msg, setMsg] = useState('');
  const [link, setLink] = useState('');
  const [linkOpen, setLinkOpen] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  if (ro && !items.length) return null;
  const files = (fs: FileList | File[] | null) => fs && fs.length && void addMediaFiles(session, pid, [...fs], setMsg);

  return (
    <section
      className="details-sec mx"
      aria-label="Images and videos"
      data-testid="media"
      onPaste={e => {
        const imgs = [...e.clipboardData.files].filter(f => kindOf(f));
        if (imgs.length && !ro) {
          e.preventDefault();
          files(imgs);
        }
      }}
    >
      <h3>Images &amp; videos{items.length ? ` · ${items.length}` : ''}</h3>
      {items.length > 0 && (
        <div className="mx-grid">
          {items.map((m, i) => (
            <Thumb key={m.id} session={session} m={m} onOpen={() => setOpen(i)} />
          ))}
        </div>
      )}
      {!ro && (
        <div className="mx-add">
          <Button size="sm" onClick={() => input.current?.click()}>
            + Image / video
          </Button>
          <Popover
            label="Add a video link"
            open={linkOpen}
            onOpenChange={setLinkOpen}
            trigger={<Button size="sm">+ Link</Button>}
          >
            <form
              className="mx-linkform"
              onSubmit={e => {
                e.preventDefault();
                const r = addLinkOps(pid, link);
                if (!r) return setMsg('Paste a YouTube or Vimeo link.');
                session.engine.apply(r.ops, { label: 'Add video link' });
                setLink('');
                setLinkOpen(false);
                setMsg('');
              }}
            >
              <label className="field" style={{ margin: 0 }}>
                <span>YouTube or Vimeo link</span>
                <input className="input" autoFocus value={link} onChange={e => setLink(e.target.value)} placeholder="https://youtu.be/…" />
              </label>
              <Button type="submit" variant="primary" disabled={!videoEmbed(link)}>
                Add
              </Button>
            </form>
          </Popover>
          <input ref={input} type="file" hidden multiple accept="image/*,video/*" aria-label="Choose images or videos" onChange={e => (files(e.target.files), (e.target.value = ''))} />
        </div>
      )}
      {!ro && !items.length && <p className="mx-hint">Drop or paste a picture here, or add a video (up to 200 MB) or a YouTube / Vimeo link.</p>}
      {msg && (
        <p className="mx-msg" role="status">
          {msg}
        </p>
      )}
      {open !== null && items[open] && <Viewer session={session} items={items} at={open} setAt={setOpen} />}
    </section>
  );
}

function Viewer({ session, items, at, setAt }: { session: DbSession; items: Media[]; at: number; setAt: (i: number | null) => void }) {
  const m = items[at]!;
  const ro = session.engine.readOnly;
  const { url, err } = useBlobUrl(session, m.kind === 'link' ? undefined : m.driveId);
  const v = m.kind === 'link' ? videoEmbed(m.url ?? '') : null;
  const go = (d: number) => setAt((at + d + items.length) % items.length);
  return (
    <Dialog
      wide
      open
      onOpenChange={o => !o && setAt(null)}
      title={m.caption || m.name}
      footer={
        <>
          {!ro && (
            <Button
              variant="ghost"
              onClick={() => {
                session.engine.apply(deleteMediaOps(session.engine.collections, m.id), { label: `Delete ${m.kind}` });
                setAt(null);
              }}
            >
              <Ico icon={Trash2} /> Delete
            </Button>
          )}
          <span style={{ flex: 1 }} />
          {items.length > 1 && (
            <>
              <Button variant="ghost" aria-label="Previous" onClick={() => go(-1)}>
                <Ico icon={ChevronLeft} />
              </Button>
              <span className="muted small">
                {at + 1} / {items.length}
              </span>
              <Button variant="ghost" aria-label="Next" onClick={() => go(1)}>
                <Ico icon={ChevronRight} />
              </Button>
            </>
          )}
        </>
      }
    >
      <div className="mx-stage" data-testid="media-viewer">
        {err && <p className="form-error">{err}</p>}
        {m.kind === 'image' && url && <img src={url} alt={m.caption || m.name} />}
        {m.kind === 'video' && url && <video src={url} controls autoPlay playsInline />}
        {m.kind === 'link' && v && <iframe src={v.embed} title={m.caption || m.name} allow="autoplay; encrypted-media; picture-in-picture; fullscreen" allowFullScreen referrerPolicy="strict-origin-when-cross-origin" />}
        {!url && !err && m.kind !== 'link' && <p className="muted">Loading…</p>}
      </div>
      {!ro && (
        <input
          className="input mx-cap"
          aria-label="Caption"
          placeholder="Caption (what this shows)"
          defaultValue={m.caption}
          key={m.id}
          onBlur={e => {
            const ops = captionOps(session.engine.collections, m.id, e.target.value.trim());
            if (ops.length) session.engine.apply(ops, { label: 'Caption' });
          }}
        />
      )}
    </Dialog>
  );
}
