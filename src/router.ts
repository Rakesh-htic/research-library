// Hash routing, so GitHub Pages needs no server: #/  ·  #/db/<id>/<view>
import { useSyncExternalStore } from 'react';

export type Route = { name: 'home' } | { name: 'db'; id: string; view: string };

export const VIEWS = ['list', 'out', 'tags', 'columns', 'history', 'trash', 'settings'] as const;
export type ViewId = (typeof VIEWS)[number];

export function parseHash(hash: string): Route {
  const parts = hash.replace(/^#\/?/, '').split('/').filter(Boolean).map(decodeURIComponent);
  if (parts[0] === 'db' && parts[1]) return { name: 'db', id: parts[1], view: parts[2] || 'list' };
  return { name: 'home' };
}

export const dbHref = (id: string, view = 'list') => `#/db/${encodeURIComponent(id)}/${view}`;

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
