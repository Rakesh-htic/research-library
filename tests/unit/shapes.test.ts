// Shape snapping (2.13). SYNTHETIC strokes: rough shapes with a little wobble.
import { describe, expect, it } from 'vitest';
import { recognize, simplify } from '../../src/modules/ink/shapes';

// deterministic wobble
let seed = 1;
const noise = (a: number) => ((seed = (seed * 16807) % 2147483647) / 2147483647 - 0.5) * 2 * a;
function stroke(path: [number, number][], per = 20, wob = 0.003): number[] {
  const out: number[] = [];
  for (let i = 0; i < path.length - 1; i++) {
    const [a, b] = [path[i]!, path[i + 1]!];
    for (let k = 0; k < per; k++) out.push(a[0] + ((b[0] - a[0]) * k) / per + noise(wob), a[1] + ((b[1] - a[1]) * k) / per + noise(wob), 0.5);
  }
  const l = path[path.length - 1]!;
  out.push(l[0], l[1], 0.5);
  return out;
}
const ring = (cx: number, cy: number, rx: number, ry: number, n = 60, wob = 0.004): number[] =>
  Array.from({ length: n + 1 }, (_, i) => [cx + rx * Math.cos((2 * Math.PI * i) / n) + noise(wob), cy + ry * Math.sin((2 * Math.PI * i) / n) + noise(wob), 0.5]).flat();
const ys = (p: number[]) => p.filter((_, i) => i % 3 === 1);
const xs = (p: number[]) => p.filter((_, i) => i % 3 === 0);

describe('shape snapping', () => {
  it('a wobbly line → a straight line', () => {
    const r = recognize(stroke([[0.1, 0.5], [0.5, 0.51], [0.8, 0.5]], 20, 0.004))!;
    expect(r.kind).toBe('line');
    expect(xs(r.pts)[0]).toBeCloseTo(0.1, 1);
  });
  it('an L → two straight legs', () => {
    expect(recognize(stroke([[0.2, 0.2], [0.2, 0.6], [0.6, 0.6]]))!.kind).toBe('polyline');
  });
  it('round rings → circle; flat ones → ellipse', () => {
    const c = recognize(ring(0.5, 0.5, 0.2, 0.2))!;
    expect(c.kind).toBe('circle');
    const r = Math.max(...xs(c.pts)) - 0.5;
    expect(r).toBeGreaterThan(0.18);
    expect(recognize(ring(0.5, 0.5, 0.3, 0.12))!.kind).toBe('ellipse');
  });
  it('a box → an exact upright rectangle; a tilted one keeps its corners', () => {
    const r = recognize(stroke([[0.2, 0.2], [0.7, 0.21], [0.69, 0.5], [0.21, 0.49], [0.2, 0.2]]))!;
    expect(r.kind).toBe('rectangle');
    expect(new Set(ys(r.pts).map(y => y.toFixed(2))).size).toBeGreaterThan(2);
    const top = ys(r.pts).filter((_, i) => xs(r.pts)[i]! > 0.3 && xs(r.pts)[i]! < 0.6 && ys(r.pts)[i]! < 0.3);
    expect(new Set(top).size).toBe(1); // a perfectly level top edge
    const d = recognize(stroke([[0.5, 0.1], [0.8, 0.4], [0.5, 0.7], [0.2, 0.4], [0.5, 0.1]]))!;
    expect(d.kind).toBe('polygon'); // a diamond
  });
  it('a triangle → three straight sides', () => {
    expect(recognize(stroke([[0.5, 0.2], [0.8, 0.7], [0.2, 0.7], [0.5, 0.2]]))!.kind).toBe('triangle');
  });
  it('a small loop (a letter o) is not a circle', () => {
    expect(recognize(ring(0.5, 0.5, 0.012, 0.015, 30, 0.0005))).toBeNull();
  });
  it('handwriting and tiny marks are left alone', () => {
    const scribble = stroke([[0.1, 0.5], [0.12, 0.45], [0.14, 0.52], [0.17, 0.44], [0.2, 0.53], [0.22, 0.45], [0.25, 0.52], [0.3, 0.46]], 6, 0.001);
    expect(recognize(scribble)).toBeNull();
    expect(recognize([0.5, 0.5, 0.5, 0.505, 0.5, 0.5])).toBeNull();
  });
  it('aspect: a circle on a tall page is round on screen', () => {
    // drawn round on an A4 page: y spans less in page units
    const c = recognize(ring(0.5, 0.5, 0.2, 0.2 / 1.414), 1.414)!;
    expect(c.kind).toBe('circle');
  });
  it('simplify keeps corners only', () => {
    expect(simplify([{ x: 0, y: 0 }, { x: 0.5, y: 0.001 }, { x: 1, y: 0 }], 0.01)).toHaveLength(2);
  });
});
