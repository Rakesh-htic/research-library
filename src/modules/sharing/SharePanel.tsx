// Settings → Sharing: who has access, invite by email with a role, change or remove a role.
import { useCallback, useEffect, useState } from 'react';
import type { ViewProps } from '../types';
import { useApp } from '../../state/app';
import type { FolderAccess, Member, Role } from '../../storage/types';
import { Button } from '../../ui/ui';
import { Ico, UserPlus, X } from '../../ui/icons';
import { errText, isEmail, roleLabel } from './sharing';

export function SharePanel({ session, dbId }: ViewProps) {
  const library = useApp(s => s.library);
  const full = useApp(s => s.fullDrive);
  const ask = useApp(s => s.requestFullDrive);
  const entry = library?.entry(dbId);
  const [members, setMembers] = useState<Member[] | null>(null);
  const [access, setAccess] = useState<FolderAccess | null>(null);
  const [email, setEmail] = useState('');
  const [role, setRole] = useState<Role>('writer');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');
  const ref = session.ref;

  const load = useCallback(async () => {
    if (!library || !full) return;
    try {
      const [m, a] = await Promise.all([library.adapter.listMembers(ref), library.adapter.folderAccess(ref)]);
      setMembers(m);
      setAccess(a);
    } catch (e) {
      setMsg(errText(e));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [library, full, ref.folderId]);
  useEffect(() => void load(), [load]);

  const run = async (fn: () => Promise<unknown>, ok?: string) => {
    setBusy(true);
    setMsg('');
    try {
      await fn();
      if (ok) setMsg(ok);
      await load();
    } catch (e) {
      setMsg(errText(e));
    } finally {
      setBusy(false);
    }
  };

  if (!full)
    return (
      <section className="set-card" aria-label="Sharing">
        <h2>Sharing</h2>
        <p className="small">Work on this database with your group. Everyone sees the same papers, notes and PDFs; History shows who changed what.</p>
        <p className="muted small">Sharing needs full Google Drive access, so the app can see the files your colleagues add. Google asks once; your colleagues allow it too.</p>
        <Button
          variant="primary"
          disabled={busy}
          onClick={() =>
            void run(async () => {
              if (await ask()) await session.pull({ deep: true });
              else throw new Error('Full Drive access was not allowed.');
            })
          }
        >
          Allow and share…
        </Button>
        {msg && (
          <p className="form-error" role="alert">
            {msg}
          </p>
        )}
      </section>
    );

  const canShare = access?.canShare ?? false;
  return (
    <section className="set-card share" aria-label="Sharing">
      <h2>Sharing</h2>
      {entry?.shared?.drive && <p className="muted small">In a Shared Drive: its members have access too.</p>}
      {!members ? (
        <p className="muted small">Loading…</p>
      ) : (
        <ul className="share-list" aria-label="People with access">
          {members.map(m => (
            <li key={m.permId}>
              <span className="share-av" aria-hidden="true">
                {m.email.slice(0, 1).toUpperCase()}
              </span>
              <span className="share-who">
                <span>
                  <b>{m.name !== m.email ? m.name : m.email.split('@')[0]}</b>
                  {m.me && <span className="muted small"> (you)</span>}
                </span>
                <span className="muted small">{m.email}</span>
              </span>
              {m.role === 'owner' || m.me || !canShare || (m.role !== 'writer' && m.role !== 'reader' && m.role !== 'commenter') ? (
                <span className="share-role">{roleLabel(m.role)}</span>
              ) : (
                <>
                  <select className="select" aria-label={`Role of ${m.email}`} value={m.role === 'writer' ? 'writer' : 'reader'} disabled={busy} onChange={e => void run(() => library!.adapter.setMemberRole(ref, m.permId, e.target.value as Role))}>
                    <option value="writer">Editor</option>
                    <option value="reader">Viewer</option>
                  </select>
                  <button type="button" className="tool" aria-label={`Remove ${m.email}`} title="Remove access" disabled={busy} onClick={() => void run(() => library!.adapter.removeMember(ref, m.permId), `${m.email} no longer has access.`)}>
                    <Ico icon={X} />
                  </button>
                </>
              )}
            </li>
          ))}
        </ul>
      )}
      {canShare && (
        <form
          className="share-add"
          onSubmit={e => {
            e.preventDefault();
            const to = email.trim();
            if (!isEmail(to)) return setMsg('Type an email address.');
            void run(async () => {
              await library!.adapter.addMember(ref, to, role, note.trim() || undefined);
              setEmail('');
              setNote('');
            }, `Shared with ${to}. Google emails them; in the app they find it on Home → Shared with me.`);
          }}
        >
          <label className="field share-email">
            <span>Invite by email</span>
            <input className="input" type="email" placeholder="name@example.com" value={email} onChange={e => setEmail(e.target.value)} />
          </label>
          <label className="field">
            <span>Role</span>
            <select className="select" aria-label="Role" value={role} onChange={e => setRole(e.target.value as Role)}>
              <option value="writer">Editor</option>
              <option value="reader">Viewer</option>
            </select>
          </label>
          <label className="field share-note">
            <span>Message (optional)</span>
            <input className="input" value={note} onChange={e => setNote(e.target.value)} placeholder="Our lit review for the paper" />
          </label>
          <Button type="submit" variant="primary" disabled={busy || !email.trim()}>
            <Ico icon={UserPlus} /> Invite
          </Button>
        </form>
      )}
      <p className="muted small">Editors change everything; viewers only read. Each person needs the app's tester access (see the setup guide).</p>
      {msg && (
        <p className="small" role="status">
          {msg}
        </p>
      )}
    </section>
  );
}
