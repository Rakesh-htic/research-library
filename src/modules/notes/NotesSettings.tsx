// Settings → Note sections: the template (one section per line) used by the reader's notes tabs.
import { useState } from 'react';
import type { ViewProps } from '../types';
import { Button } from '../../ui/ui';
import { DEFAULT_TEMPLATE, noteTemplate, setTemplateOps } from './sections';

export function NotesSettings({ session }: ViewProps) {
  const c = session.engine.collections;
  const cur = noteTemplate(c).join('\n');
  const [v, setV] = useState(cur);
  const ro = session.engine.readOnly;
  const dirty = v.trim() !== cur;
  return (
    <section className="set-card">
      <h2>Note sections</h2>
      <p className="muted small">The tabs beside the PDF, one per line, in order. Each is a “## Heading” in the paper’s note, so old notes and search keep working.</p>
      <textarea className="input" rows={7} aria-label="Note sections (one section per line)" value={v} disabled={ro} onChange={e => setV(e.target.value)} style={{ maxWidth: 320, fontFamily: 'var(--font-ui)' }} />
      {!ro && (
        <div className="set-row" style={{ marginTop: 'var(--space-2)' }}>
          <Button size="sm" variant="primary" disabled={!dirty || !v.trim()} onClick={() => session.engine.apply(setTemplateOps(c, v.split('\n')), { label: 'Note sections' })}>
            Save sections
          </Button>
          <Button size="sm" variant="ghost" onClick={() => setV(DEFAULT_TEMPLATE.join('\n'))}>
            Default
          </Button>
        </div>
      )}
    </section>
  );
}
