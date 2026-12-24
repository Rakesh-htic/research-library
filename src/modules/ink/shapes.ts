// Shape snapping (2.13): draw a rough shape, hold the pen still at the end → a clean one.
// Closed: circle / ellipse, rectangle (and squares), triangle, other polygons up to 6 corners.
// Open: a straight line, or a line with up to 3 bends. Anything else (handwriting) is left alone.
// Points are page units (x of the width, y of the height); `aspect` = height / width makes them square.

type P = { x: number; y: number };

const dist = (a: P, b: P) => Math.hypot(a.x - b.x, a.y - b.y);
function segDist(p: P, a: P, b: P): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const l = dx * dx + dy * dy;
  const t = l ? Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / l)) : 0;
  return Math.hypot(a.x + t * dx - p.x, a.y + t * dy - p.y);
}
/** Ramer–Douglas–Peucker: the corners of a path. */
export function simplify(ps: P[], eps: number): P[] {
  if (ps.length < 3) return ps.slice();
  let best = 0;
  let at = 0;
  for (let i = 1; i < ps.length - 1; i++) {
    const d = segDist(ps[i]!, ps[0]!, ps[ps.length - 1]!);
    if (d > best) [best, at] = [d, i];
  }
  if (best <= eps) return [ps[0]!, ps[ps.length - 1]!];
  return [...simplify(ps.slice(0, at + 1), eps).slice(0, -1), ...simplify(ps.slice(at), eps)];
}
/** Drop corners that are (nearly) straight on. */
function dropStraight(vs: P[], closed: boolean, maxDeg = 160): P[] {
  let out = vs.slice();
  for (let changed = true; changed && out.length > (closed ? 3 : 2); ) {
    changed = false;
    for (let i = closed ? 0 : 1; i < (closed ? out.length : out.length - 1); i++) {
      const a = out[(i - 1 + out.length) % out.length]!;
      const b = out[i]!;
      const c = out[(i + 1) % out.length]!;
      const ang = (Math.abs(Math.atan2(a.y - b.y, a.x - b.x) - Math.atan2(c.y - b.y, c.x - b.x)) * 180) / Math.PI;
      const inner = ang > 180 ? 360 - ang : ang;
      if (inner > maxDeg) {
        out = out.filter((_, k) => k !== i);
        changed = true;
        break;
      }
    }
  }
  return out;
}
/** Points along a path, about every `step`. */
function trace(vs: P[], closed: boolean, step: number): P[] {
  const out: P[] = [];
  const n = closed ? vs.length : vs.length - 1;
  for (let i = 0; i < n; i++) {
    const a = vs[i]!;
    const b = vs[(i + 1) % vs.length]!;
    const k = Math.max(1, Math.ceil(dist(a, b) / step));
    for (let j = 0; j < k; j++) out.push({ x: a.x + ((b.x - a.x) * j) / k, y: a.y + ((b.y - a.y) * j) / k });
  }
  out.push(closed ? vs[0]! : vs[vs.length - 1]!);
  return out;
}

/** Closed shapes must be at least this big (page widths ≈ 10 mm on A4). */
export const MIN_CLOSED = 0.05;

export type ShapeKind = 'line' | 'polyline' | 'circle' | 'ellipse' | 'rectangle' | 'triangle' | 'polygon';

/** The clean shape for a rough stroke, or null to leave it as drawn. */
export function recognize(pts: number[], aspect = 1): { kind: ShapeKind; pts: number[] } | null {
  const ps: P[] = [];
  let pr = 0;
  for (let i = 0; i + 1 < pts.length; i += 3) {
    ps.push({ x: pts[i]!, y: pts[i + 1]! * aspect });
    pr += pts[i + 2] ?? 0.5;
  }
  if (ps.length < 2) return null;
  const pressure = Math.round((pr / ps.length) * 10000) / 10000;
  const xs = ps.map(p => p.x);
  const ys = ps.map(p => p.y);
  const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  const diag = Math.hypot(x1 - x0, y1 - y0);
  if (diag < 0.02) return null;
  const step = 0.005;
  const out = (kind: ShapeKind, path: P[]) => ({ kind, pts: path.flatMap(p => [r4(p.x), r4(p.y / aspect), pressure]) });
  const closed = dist(ps[0]!, ps[ps.length - 1]!) < 0.2 * diag;
  // 2.13.1: small closed loops are letters (o, a, e …), not shapes: at least ~10 mm across
  if (closed && diag < MIN_CLOSED) return null;

  if (!closed) {
    const vs = dropStraight(simplify(ps, 0.06 * diag), false);
    if (vs.length === 2) return out('line', trace(vs, false, step));
    if (vs.length <= 4) return out('polyline', trace(vs, false, step));
    return null;
  }
  // circle / ellipse: every point about one "radius" from the centre
  const cx = (x0 + x1) / 2;
  const cy = (y0 + y1) / 2;
  const rx = (x1 - x0) / 2 || 1e-9;
  const ry = (y1 - y0) / 2 || 1e-9;
  const err = ps.reduce((s, p) => s + Math.abs(Math.hypot((p.x - cx) / rx, (p.y - cy) / ry) - 1), 0) / ps.length;
  if (err < 0.09) {
    const round = Math.abs(rx - ry) / Math.max(rx, ry) < 0.15;
    const [ax, ay] = round ? [(rx + ry) / 2, (rx + ry) / 2] : [rx, ry];
    const n = Math.max(48, Math.ceil((2 * Math.PI * Math.max(ax, ay)) / step));
    const path = Array.from({ length: n + 1 }, (_, i) => ({ x: cx + ax * Math.cos((2 * Math.PI * i) / n - Math.PI / 2), y: cy + ay * Math.sin((2 * Math.PI * i) / n - Math.PI / 2) }));
    return out(round ? 'circle' : 'ellipse', path);
  }
  // polygons: corners of the closed path
  let vs = simplify([...ps, ps[0]!], 0.07 * diag).slice(0, -1);
  vs = dropStraight(vs, true);
  // corners closer than 12 % of the size are one corner
  vs = vs.filter((v, i) => i === 0 || dist(v, vs[i - 1]!) > 0.12 * diag);
  if (vs.length > 3 && dist(vs[0]!, vs[vs.length - 1]!) < 0.12 * diag) vs.pop();
  if (vs.length === 3) return out('triangle', trace(vs, true, step));
  if (vs.length === 4) {
    // nearly level edges → an upright rectangle on the drawn box
    const level = vs.every((v, i) => {
      const w = vs[(i + 1) % 4]!;
      const a = (Math.abs(Math.atan2(w.y - v.y, w.x - v.x)) * 180) / Math.PI;
      return Math.min(a % 90, 90 - (a % 90)) < 15;
    });
    if (level) {
      const r: P[] = [
        { x: x0, y: y0 },
        { x: x1, y: y0 },
        { x: x1, y: y1 },
        { x: x0, y: y1 },
      ];
      return out('rectangle', trace(r, true, step));
    }
    return out('polygon', trace(vs, true, step));
  }
  if (vs.length <= 6 && vs.length >= 5) return out('polygon', trace(vs, true, step));
  return null;
}
const r4 = (n: number) => Math.round(n * 10000) / 10000;
