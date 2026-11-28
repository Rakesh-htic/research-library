// Formatting for plain <textarea>s (template text labels): pure functions on value + selection.
export type TaState = { value: string; start: number; end: number };

export function taWrap(s: TaState, before: string, after: string, placeholder = 'text'): TaState {
  const sel = s.value.slice(s.start, s.end);
  if (sel && s.value.slice(s.start - before.length, s.start) === before && s.value.slice(s.end, s.end + after.length) === after)
    return { value: s.value.slice(0, s.start - before.length) + sel + s.value.slice(s.end + after.length), start: s.start - before.length, end: s.end - before.length };
  const t = sel || placeholder;
  return { value: s.value.slice(0, s.start) + before + t + after + s.value.slice(s.end), start: s.start + before.length, end: s.start + before.length + t.length };
}

export function taPrefix(s: TaState, prefix: string): TaState {
  const ls = s.value.lastIndexOf('\n', s.start - 1) + 1;
  const le = s.value.indexOf('\n', s.end);
  const end = le < 0 ? s.value.length : le;
  const lines = s.value.slice(ls, end).split('\n');
  const remove = lines.every(l => l.startsWith(prefix));
  const out = lines.map(l => (remove ? l.slice(prefix.length) : prefix + l)).join('\n');
  const d = out.length - (end - ls);
  return { value: s.value.slice(0, ls) + out + s.value.slice(end), start: Math.max(ls, s.start + (remove ? -prefix.length : prefix.length)), end: s.end + d };
}

export function taLink(s: TaState): TaState {
  const sel = s.value.slice(s.start, s.end);
  if (/^https?:\/\/\S+$/.test(sel)) {
    const v = `[text](${sel})`;
    return { value: s.value.slice(0, s.start) + v + s.value.slice(s.end), start: s.start + 1, end: s.start + 5 };
  }
  const t = sel || 'text';
  const v = `[${t}](https://)`;
  return { value: s.value.slice(0, s.start) + v + s.value.slice(s.end), start: s.start + t.length + 3, end: s.start + t.length + 11 };
}

/** Same shortcuts as the big editor. Returns null if the key is not a shortcut. */
export function taShortcut(e: { key: string; ctrlKey: boolean; metaKey: boolean; shiftKey: boolean }, s: TaState): TaState | null {
  if (!(e.ctrlKey || e.metaKey)) return null;
  const k = e.key.toLowerCase();
  if (k === 'b' && !e.shiftKey) return taWrap(s, '**', '**');
  if (k === 'i' && !e.shiftKey) return taWrap(s, '*', '*');
  if (k === 'u' && !e.shiftKey) return taWrap(s, '++', '++');
  if (k === 'k' && !e.shiftKey) return taLink(s);
  if (k === 'h' && e.shiftKey) return taWrap(s, '==', '==');
  if (k === 'm' && e.shiftKey) return taWrap(s, '$$\n', '\n$$', 'Eq');
  if (k === 'm') return taWrap(s, '$', '$', 'x');
  return null;
}
