// Search: plain words (all must match, anywhere) plus an advanced syntax:
//   "exact phrase"   AND  OR  NOT  -term   ( … )
//   title:  venue:  author:  tag:  note:  abstract:  id:  kind:
//   year:2025  year:2023..2025  year:>2023
//   col:"Robot"=UR5e   col:"DOF">6   col:Robot~franka (contains)   col:"Code available" (is filled)
//   has:notes|pdf|tags|abstract|highlights|cols   is:added|excluded|tagged
// The parser is lenient: an unclosed ( or " is closed for you, so typing never errors.

export type Node =
  | { t: 'and'; a: Node; b: Node }
  | { t: 'or'; a: Node; b: Node }
  | { t: 'not'; x: Node }
  | { t: 'term'; v: string }
  | { t: 'field'; f: string; v: string }
  | { t: 'col'; name: string; op: '' | '=' | '~' | '>' | '<' | '>=' | '<='; v: string }
  | { t: 'all' };

export const FIELDS = ['title', 'venue', 'author', 'tag', 'note', 'abstract', 'id', 'kind', 'year', 'col', 'has', 'is'] as const;

type Tok = { k: 'lp' } | { k: 'rp' } | { k: 'op'; v: 'AND' | 'OR' | 'NOT' } | { k: 'w'; raw: string; neg: boolean };

function tokenize(q: string): Tok[] {
  const out: Tok[] = [];
  let i = 0;
  while (i < q.length) {
    const c = q[i]!;
    if (/\s/.test(c)) {
      i++;
      continue;
    }
    if (c === '(') {
      out.push({ k: 'lp' });
      i++;
      continue;
    }
    if (c === ')') {
      out.push({ k: 'rp' });
      i++;
      continue;
    }
    let raw = '';
    let inQ = false;
    while (i < q.length) {
      const ch = q[i]!;
      if (ch === '"') inQ = !inQ;
      else if (!inQ && (/\s/.test(ch) || ch === '(' || ch === ')')) break;
      raw += ch;
      i++;
    }
    if (raw === 'AND' || raw === 'OR' || raw === 'NOT') {
      out.push({ k: 'op', v: raw });
      continue;
    }
    const neg = raw.length > 1 && raw[0] === '-';
    out.push({ k: 'w', raw: neg ? raw.slice(1) : raw, neg });
  }
  return out;
}

const unq = (s: string) => s.replace(/^"/, '').replace(/"$/, '').trim();

function wordNode(raw: string): Node {
  const m = raw.match(/^([a-z]+):(.*)$/i);
  if (m && (FIELDS as readonly string[]).includes(m[1]!.toLowerCase())) {
    const f = m[1]!.toLowerCase();
    const rest = m[2]!;
    if (f === 'col') {
      // name: "quoted" or up to the first operator
      let name: string;
      let after: string;
      if (rest.startsWith('"')) {
        const end = rest.indexOf('"', 1);
        name = end < 0 ? rest.slice(1) : rest.slice(1, end);
        after = end < 0 ? '' : rest.slice(end + 1);
      } else {
        const k = rest.search(/[=~<>:]/);
        name = k < 0 ? rest : rest.slice(0, k);
        after = k < 0 ? '' : rest.slice(k);
      }
      const om = after.match(/^(>=|<=|=|~|>|<|:)(.*)$/);
      const op = om ? (om[1] === ':' ? '~' : (om[1] as '=' | '~' | '>' | '<' | '>=' | '<=')) : '';
      return { t: 'col', name: name.trim().toLowerCase(), op, v: unq(om ? om[2]! : '').toLowerCase() };
    }
    return { t: 'field', f, v: unq(rest).toLowerCase() };
  }
  return { t: 'term', v: unq(raw).toLowerCase() };
}

export function parseQuery(q: string): Node {
  const toks = tokenize(q);
  let pos = 0;
  const peek = () => toks[pos];
  function parseOr(): Node | null {
    let a = parseAnd();
    while (peek()?.k === 'op' && (peek() as { v: string }).v === 'OR') {
      pos++;
      const b = parseAnd();
      if (a && b) a = { t: 'or', a, b };
      else a = a ?? b;
    }
    return a;
  }
  function parseAnd(): Node | null {
    let a = parseUnary();
    for (;;) {
      const t = peek();
      if (!t || t.k === 'rp' || (t.k === 'op' && t.v === 'OR')) break;
      if (t.k === 'op' && t.v === 'AND') {
        pos++;
        continue;
      }
      const b = parseUnary();
      if (a && b) a = { t: 'and', a, b };
      else a = a ?? b;
    }
    return a;
  }
  function parseUnary(): Node | null {
    const t = peek();
    if (!t) return null;
    if (t.k === 'op' && t.v === 'NOT') {
      pos++;
      const x = parseUnary();
      return x ? { t: 'not', x } : null;
    }
    if (t.k === 'lp') {
      pos++;
      const x = parseOr();
      if (peek()?.k === 'rp') pos++;
      return x;
    }
    if (t.k === 'rp') {
      pos++; // stray ')': ignore
      return null;
    }
    if (t.k === 'op') {
      pos++; // dangling AND/OR
      return null;
    }
    pos++;
    const n = wordNode(t.raw);
    if (n.t === 'term' && !n.v) return null;
    return t.neg ? { t: 'not', x: n } : n;
  }
  const n = parseOr();
  return n ?? { t: 'all' };
}

/** What a searchable paper looks like to the evaluator (built once per data change). */
export type SearchRec = {
  title: string;
  venue: string;
  authors: string;
  ref: string;
  abstract: string;
  note: string;
  tags: string[]; // my tag names + auto tag names, lower case
  kind: string;
  year: number | null;
  cols: Map<string, { type: string; text: string; raw: unknown }>; // by column name (lower); template labels also as "template › label"
  all: string;
  has: Set<string>;
  is: Set<string>;
};

function cmp(op: string, x: string, v: string): boolean {
  const xn = parseFloat(x);
  const vn = parseFloat(v);
  const num = !Number.isNaN(xn) && !Number.isNaN(vn) && /^-?[\d.]+$/.test(v);
  const a: number | string = num ? xn : x;
  const b: number | string = num ? vn : v;
  switch (op) {
    case '>':
      return a > b;
    case '<':
      return a < b;
    case '>=':
      return a >= b;
    case '<=':
      return a <= b;
    case '=':
      return num ? a === b : x === v;
    default:
      return x.includes(v);
  }
}

function yearMatch(y: number | null, v: string): boolean {
  if (y == null) return false;
  let m = v.match(/^(\d{4})\.\.(\d{4})$/);
  if (m) return y >= +m[1]! && y <= +m[2]!;
  m = v.match(/^(>=|<=|>|<)(\d{4})$/);
  if (m) return cmp(m[1]!, String(y), m[2]!);
  return String(y) === v;
}

export function evaluate(n: Node, r: SearchRec): boolean {
  switch (n.t) {
    case 'all':
      return true;
    case 'and':
      return evaluate(n.a, r) && evaluate(n.b, r);
    case 'or':
      return evaluate(n.a, r) || evaluate(n.b, r);
    case 'not':
      return !evaluate(n.x, r);
    case 'term':
      return r.all.includes(n.v);
    case 'field':
      switch (n.f) {
        case 'title':
          return r.title.includes(n.v);
        case 'venue':
          return r.venue.includes(n.v);
        case 'author':
          return r.authors.includes(n.v);
        case 'note':
          return r.note.includes(n.v);
        case 'abstract':
          return r.abstract.includes(n.v);
        case 'id':
          return r.ref.includes(n.v);
        case 'kind':
          return r.kind.startsWith(n.v);
        case 'tag':
          return r.tags.some(t => t.includes(n.v));
        case 'year':
          return yearMatch(r.year, n.v);
        case 'has':
          return r.has.has(n.v);
        case 'is':
          return r.is.has(n.v);
      }
      return false;
    case 'col': {
      const c = r.cols.get(n.name);
      if (!n.op) return !!c && c.text !== '';
      if (!c || c.text === '') return false;
      if (n.op === '=' && c.type === 'template') return c.text.split('; ').some(part => part.split(': ').slice(1).join(': ') === n.v) || c.text === n.v;
      return cmp(n.op, c.text, n.v);
    }
  }
}

/** True when the query uses any advanced syntax (for the "syntax" hint). */
export const isAdvanced = (q: string) => /"|\b(AND|OR|NOT)\b|(^|\s)-\S|\(|\b[a-z]+:/i.test(q);
