// 50 MADE-UP papers for trying the app (no real data). DOIs use the Crossref test prefix 10.5555.
// Deterministic (seeded), so tests and screenshots are stable.
import type { Op } from '../../core/engine';

/** Generic auto-tag labels (same list the desktop importer uses). */
export const AUTO_TAG_NAMES = ['dual-arm', 'teleoperation', 'medical task', 'pHRI', 'industrial contact task', 'platform not named', 'title only', 'manually restored', 'flexible joint/link', 'hydraulic/heavy', 'review'];

function rng(seed: number) {
  return () => {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const A = ['Adaptive', 'Passive', 'Learning-based', 'Robust', 'Variable', 'Energy-tank', 'Model-free', 'Data-driven', 'Safe', 'Fractional-order'];
const B = ['admittance', 'impedance', 'compliance', 'hybrid force/position', 'interaction', 'stiffness', 'damping'];
const C = ['control', 'shaping', 'estimation', 'tuning', 'regulation'];
const D = ['for physical human–robot interaction', 'in unknown environments', 'with stability guarantees', 'for contact-rich manipulation', 'on collaborative robots', 'for robotic ultrasound', 'under time delay', 'via reinforcement learning'];
const VENUES = ['Journal of Sample Robotics', 'Sample Transactions on Control', 'International Conference on Example Robots', 'Example Letters in Automation', 'arXiv (sample)', 'Proceedings of the Demo Symposium'];
const KINDS = ['Journal', 'Journal', 'Conference', 'Preprint', 'Journal', 'Conference'];
const FIRST = ['Alex', 'Sam', 'Jordan', 'Riya', 'Wei', 'Lena', 'Omar', 'Mina', 'Kai', 'Priya'];
const LAST = ['Example', 'Sample', 'Testwood', 'Demo', 'Placeholder', 'Mockford', 'Fakeson', 'Specimen'];

export function makeSamplePapers(n = 50): Op[] {
  const r = rng(42);
  const pick = <T>(a: T[]) => a[Math.floor(r() * a.length)]!;
  const ops: Op[] = AUTO_TAG_NAMES.map((name, i) => ({ op: 'set', col: 'autotagdefs', id: String(i), doc: { name } }));
  for (let i = 1; i <= n; i++) {
    const year = 2019 + Math.floor(r() * 8);
    const month = String(1 + Math.floor(r() * 12)).padStart(2, '0');
    const vi = Math.floor(r() * VENUES.length);
    const doi = `10.5555/sample.${String(i).padStart(3, '0')}`;
    const title = `${pick(A)} ${pick(B)} ${pick(C)} ${pick(D)}`;
    const autos = AUTO_TAG_NAMES.map((_, k) => k).filter(() => r() < 0.12);
    const added = i % 4 === 0;
    ops.push({
      op: 'set',
      col: 'papers',
      id: 'DOI:' + doi.replace(/\//g, '~'),
      doc: {
        title,
        date: r() < 0.15 ? String(year) : `${year}-${month}-01`,
        year,
        venue: VENUES[vi],
        kind: KINDS[vi],
        doi,
        link: '',
        authors: Array.from({ length: 1 + Math.floor(r() * 4) }, () => `${pick(FIRST)} ${pick(LAST)}`),
        abstract: r() < 0.6 ? `A made-up abstract: we study ${title.toLowerCase()} and report results on a sample robot.` : undefined,
        autoTags: autos,
        origin: added ? 'lookup' : 'seed',
        source: added ? 'Sample' : '',
        addedAt: added ? `${year}-${month}-02T10:00:00.000Z` : '',
      },
    });
  }
  return ops;
}
