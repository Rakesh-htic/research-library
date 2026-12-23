// Notes beside the PDF (reader): one tab per template section (Summary, Method, …) plus "Other".
// A section reads like a page; click it to write (Markdown + LaTeX), it saves as you type.
import { useCallback, useEffect, useRef, useState } from 'react';
import type { DbSession } from '../../core/sync';
import { fieldText, setFieldOps } from '../editor/fields';
import { MdEditor } from '../../rich/MdEditor';
import { RichText } from '../../rich/RichText';
import { Button } from '../../ui/ui';
import { filledSections, getSection, noteTemplate, setSection } from './sections';
import './notes.css';
import { moduleNoteTabs } from '../registry';

const SAVE_MS = 700;
const OTHER = '__other';
const ALL = '__all'; // the whole note, as one text

export function NotesPane({ session, pid }: { session: DbSession; pid: string }) {
  const c = session.engine.collections;
  const ro = session.engine.readOnly;
  const template = noteTemplate(c);
  const text = fieldText(c, pid, 'n');
  const filled = filledSections(text);
  const general = getSection(text, null);
  const [tab, setTab] = useState<string>(() => template.find(t => filled.has(t.toLowerCase())) ?? template[0] ?? OTHER);
  const [editing, setEditing] = useState(false);
  const pending = useRef<{ name: string | null | typeof ALL; body: string } | null>(null);
  const timer = useRef<number | undefined>(undefined);

  const flush = useCallback(() => {
    window.clearTimeout(timer.current);
    const p = pending.current;
    pending.current = null;
    if (!p) return;
    const cc = session.engine.collections;
    const next = p.name === ALL ? p.body : setSection(fieldText(cc, pid, 'n'), p.name, p.body, noteTemplate(cc));
    const ops = setFieldOps(cc, pid, 'n', next);
    if (ops.length) session.engine.apply(ops);
  }, [session, pid]);
  // save what is pending when the tab / paper changes or the pane closes
  useEffect(() => flush, [tab, pid, flush]);
  useEffect(() => {
    const onHide = () => flush();
    window.addEventListener('pagehide', onHide);
    return () => window.removeEventListener('pagehide', onHide);
  }, [flush]);

  const name: string | null | typeof ALL = tab === OTHER ? null : tab;
  const body = tab === ALL ? text : getSection(text, name);
  const label = tab === OTHER ? 'Other notes' : tab === ALL ? 'Whole note' : tab;
  const modTabs = moduleNoteTabs();
  const modTab = modTabs.find(m => 'mod:' + m.id === tab);
  const tabs = [...template, ...modTabs.map(m => 'mod:' + m.id), OTHER, ALL];
  const tabLabel = (t: string) => (t === OTHER ? 'Other' : t === ALL ? 'All' : (modTabs.find(m => 'mod:' + m.id === t)?.label ?? t));

  return (
    <div className="np" data-testid="notes-pane">
      <nav className="np-tabs" role="tablist" aria-label="Note sections">
        {tabs.map(t => {
          const has = t === ALL || t.startsWith('mod:') ? false : t === OTHER ? !!general.trim() : filled.has(t.toLowerCase());
          return (
            <button
              key={t}
              type="button"
              role="tab"
              aria-selected={tab === t}
              className={has ? 'has' : ''}
              onClick={() => {
                flush();
                setTab(t);
                setEditing(false);
              }}
            >
              {tabLabel(t)}
            </button>
          );
        })}
      </nav>
      <div className="np-body">
        <h2 className="np-h">{modTab ? modTab.label : label}</h2>
        {modTab ? (
          modTab.render({ session, pid })
        ) : editing && !ro ? (
          <div className="np-edit">
            <MdEditor
              docKey={`${pid}::sec::${tab}`}
              value={body}
              label={`${label} (Markdown)`}
              placeholder={`Write the ${label.toLowerCase()}… type / for headings, lists, equations`}
              autoFocus
              onChange={v => {
                pending.current = { name, body: v };
                window.clearTimeout(timer.current);
                timer.current = window.setTimeout(flush, SAVE_MS);
              }}
            />
            <div className="np-edit-foot">
              <span className="muted small">Saves as you type · type / for blocks · select text to format</span>
              <Button size="sm" variant="primary" onClick={() => (flush(), setEditing(false))}>
                Done
              </Button>
            </div>
          </div>
        ) : body.trim() ? (
          <div className="np-read" role={ro ? undefined : 'button'} tabIndex={ro ? -1 : 0} title={ro ? undefined : 'Click to edit'} onClick={e => !ro && !(e.target as HTMLElement).closest('a') && setEditing(true)} onKeyDown={e => !ro && e.key === 'Enter' && setEditing(true)}>
            <RichText text={body} cacheKey={`${pid}::sec::${tab}`} />
          </div>
        ) : (
          !ro && (
            <button type="button" className="np-empty" onClick={() => setEditing(true)}>
              + Write the {label.toLowerCase()}
            </button>
          )
        )}
      </div>
      <div className="np-foot">
        <span className="muted small">“All” shows the whole note.</span>
      </div>
    </div>
  );
}
