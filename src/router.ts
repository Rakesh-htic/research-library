// Hash routing, so GitHub Pages needs no server: #/  ·  #/settings (app settings)  ·  #/db/<id>/<view>  ·  #/db/<id>/pdf/<paperId>  ·  #/db/<id>/paper/<paperId>
// Every place a paper or PDF opens has an address, so Back works and Ctrl+click / middle-click opens a new tab.
import { useSyncExternalStore } from 'react';

export type Route = { name: 'home' } | { name: 'settings' } | { name: 'db'; id: string; view: string; arg?: string };

export const VIEWS = ['list', 'out', 'tags', 'columns', 'history', 'trash', 'layout', 'settings'] as const;
export type ViewId = (typeof VIEWS)[number];

export function parseHash(hash: string): Route {
  const parts = hash.replace(/^#\/?/, '').split('/').filter(Boolean).map(decodeURIComponent);
  if (parts[0] === 'settings') return { name: 'settings' };
  if (parts[0] === 'db' && parts[1]) return { name: 'db', id: parts[1], view: parts[2] || 'list', ...(parts[3] ? { arg: parts[3] } : {}) };
  return { name: 'home' };
}

export const dbHref = (id: string, view = 'list') => `#/db/${encodeURIComponent(id)}/${view}`;
/** The PDF reader of a paper, full window (its own browser tab with Ctrl+click). */
export const pdfHref = (id: string, pid: string) => `${dbHref(id, 'pdf')}/${encodeURIComponent(pid)}`;
/** The list with one paper open in the editor. */
export const paperHref = (id: string, pid: string) => `${dbHref(id, 'paper')}/${encodeURIComponent(pid)}`;
/** Database id of the current address ('' on Home). */
export const currentDbId = (): string => {
  const r = parseHash(location.hash);
  return r.name === 'db' ? r.id : '';
};
/** A plain left click (no Ctrl / Cmd / Shift / Alt, not middle): handle it in the app; anything else = browser default (new tab…). */
export const plainClick = (e: { button: number; ctrlKey: boolean; metaKey: boolean; shiftKey: boolean; altKey: boolean }) => e.button === 0 && !e.ctrlKey && !e.metaKey && !e.shiftKey && !e.altKey;

export function navigate(hash: string) {
  if (location.hash !== hash) location.hash = hash;
}

const subscribe = (fn: () => void) => {
  window.addEventListener('hashchange', fn);
  return () => window.removeEventListener('hashchange', fn);
};

export function useRoute(): Route {
  const hash = useSyncExternalStore(subscribe, () => location.hash);
  return parseHash(hash);
}

const LAST_VIEW = 'rl-last-view:';
export function rememberView(id: string, view: string) {
  if (view === 'pdf' || view === 'paper') return; // a reopened database starts on a real view
  try {
    localStorage.setItem(LAST_VIEW + id, view);
  } catch {
    /* ignore */
  }
}
export function lastView(id: string): string {
  try {
    return localStorage.getItem(LAST_VIEW + id) || 'list';
  } catch {
    return 'list';
  }
}
