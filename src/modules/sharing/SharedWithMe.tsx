// Home → Shared with me: databases other people shared (or in my Shared Drives) that aren't in my list yet.
import { useEffect, useState } from 'react';
import { useApp } from '../../state/app';
import type { SharedDb } from '../../storage/types';
import { dbHref, navigate } from '../../router';
import { Button } from '../../ui/ui';
import { Ico, Users } from '../../ui/icons';
import { errText } from './sharing';

export function SharedWithMe() {
  const library = useApp(s => s.library);
  const registry = useApp(s => s.registry);
  const full = useApp(s => s.fullDrive);
  const ask = useApp(s => s.requestFullDrive);
  const [list, setList] = useState<SharedDb[] | null>(null);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const n = registry?.databases.length ?? 0;
  useEffect(() => {
    if (!full || !library) return;
    let alive = true;
    library
      .sharedWithMe()
      .then(l => alive && setList(l))
      .catch(e => alive && setErr(errText(e)));
    return () => {
      alive = false;
    };
  }, [full, library, n]);

  if (!full)
    return (
      <section className="home-shared" aria-label="Shared with me">
        <p className="muted small">
          Working with a group?{' '}
          <button
            type="button"
            className="linkish"
            disabled={busy}
            onClick={() => {
              setBusy(true);
              setErr('');
              ask()
                .then(ok => !ok && setErr('Full Drive access was not allowed.'))
                .catch(e => setErr(errText(e)))
                .finally(() => setBusy(false));
            }}
          >
            Find databases shared with me
          </button>
        </p>
        {err && <p className="form-error">{err}</p>}
      </section>
    );
  return (
    <section className="home-shared" aria-label="Shared with me">
      <h2>
        <Ico icon={Users} /> Shared with me
      </h2>
      {err && <p className="form-error">{err}</p>}
      {!list ? (
        <p className="muted small">Looking…</p>
      ) : !list.length ? (
        <p className="muted small">Nothing new. Databases people share with you show up here.</p>
      ) : (
        <ul className="shared-list">
          {list.map(s => (
            <li key={s.folderId}>
              <span className="shared-name">{s.name}</span>
              <span className="muted small">
                {s.drive ? 'Shared Drive' : `from ${s.owner}`} · {s.canEdit ? 'Editor' : 'Viewer'}
              </span>
              <Button
                size="sm"
                variant="primary"
                disabled={busy}
                onClick={() => {
                  setBusy(true);
                  library!
                    .addShared(s)
                    .then(e => navigate(dbHref(e.id)))
                    .catch(e => setErr(errText(e)))
                    .finally(() => setBusy(false));
                }}
              >
                Add to my databases
              </Button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
