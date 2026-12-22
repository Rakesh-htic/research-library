import { describe, expect, it } from 'vitest';
import { evaluate, isAdvanced, parseQuery } from '../../src/modules/list/query';
import { buildIndex } from '../../src/modules/list/searchIndex';
import type { Collections } from '../../src/core/schemas';

const C: Collections = {
  papers: {
    W1: { title: 'Energy tank passivity for admittance control', date: '2025-03-01', venue: 'IEEE RA-L', kind: 'Journal', doi: '10.1/abc', authors: ['Ada Lovelace'], abstract: 'We guarantee passivity.', autoTags: [0], origin: 'seed' },
    W2: { title: 'Impedance learning with RL', date: '2023-01-01', venue: 'ICRA', kind: 'Conference', authors: ['Alan Turing'], origin: 'lookup' },
    W3: { title: 'Hybrid force/position control review', date: '2024', venue: 'Robotica', kind: 'Journal', origin: 'manual' },
  },
  excluded: { W3: { title: 'x' } },
  tagdefs: { t1: { name: 'pHRI', color: 0 }, t2: { name: 'To read', color: 1 } },
  papertags: { W1: { tags: ['t1'] }, W2: { tags: ['t2'] } },
  notes: { W2: { text: 'Uses **Franka** and $K_d$' } },
  autotagdefs: { 0: { name: 'dual-arm' } },
  coldefs: {
    c1: { name: 'Robot', type: 'choice', options: ['UR5e', 'Franka FR3 / Panda'] },
    c2: { name: 'DOF', type: 'number' },
    c3: { name: 'Paper card', type: 'template', fields: [{ id: 'f1', label: 'Hardware', type: 'text' }, { id: 'f2', label: 'Loop rate (Hz)', type: 'number' }] },
  },
  colvals: {
    W1: { vals: { c1: 'UR5e', c2: 6, c3: { f1: 'ATI Mini45', f2: 1000 } } },
    W2: { vals: { c1: 'Franka FR3 / Panda', c2: 7 } },
  },
  files: { W1: { path: 'pdfs/a.pdf', sha256: 'x', size: 1 } },
};
const idx = buildIndex(C);
const run = (q: string) => idx.filter(i => evaluate(parseQuery(q), i.r)).map(i => i.p.id).sort();

describe('search: plain', () => {
  it('empty matches all', () => expect(run('')).toEqual(['W1', 'W2', 'W3']));
  it('all words must match, anywhere', () => {
    expect(run('passivity admittance')).toEqual(['W1']);
    expect(run('franka')).toEqual(['W2']); // note + column value
    expect(run('ati mini45')).toEqual(['W1']); // template value
    expect(run('phri')).toEqual(['W1']); // my tag name
    expect(run('lovelace')).toEqual(['W1']); // author
    expect(run('guarantee')).toEqual(['W1']); // abstract
    expect(run('10.1/abc')).toEqual(['W1']); // DOI
  });
});

describe('search: advanced', () => {
  it('"exact phrase"', () => {
    expect(run('"energy tank"')).toEqual(['W1']);
    expect(run('"tank energy"')).toEqual([]);
  });
  it('AND / OR / NOT / -term / parentheses', () => {
    expect(run('energy OR impedance')).toEqual(['W1', 'W2']);
    expect(run('control AND NOT review')).toEqual(['W1']);
    expect(run('control -review')).toEqual(['W1']);
    expect(run('(energy OR hybrid) -passivity')).toEqual(['W3']);
  });
  it('field filters', () => {
    expect(run('title:learning')).toEqual(['W2']);
    expect(run('venue:icra')).toEqual(['W2']);
    expect(run('author:turing')).toEqual(['W2']);
    expect(run('tag:phri')).toEqual(['W1']);
    expect(run('tag:dual-arm')).toEqual(['W1']); // auto tag
    expect(run('note:franka')).toEqual(['W2']);
    expect(run('kind:conf')).toEqual(['W2']);
    expect(run('title:"hybrid force"')).toEqual(['W3']);
  });
  it('year', () => {
    expect(run('year:2025')).toEqual(['W1']);
    expect(run('year:2023..2024')).toEqual(['W2', 'W3']);
    expect(run('year:>2023')).toEqual(['W1', 'W3']);
  });
  it('columns, incl. template labels', () => {
    expect(run('col:"Robot"=UR5e')).toEqual(['W1']);
    expect(run('col:Robot~franka')).toEqual(['W2']);
    expect(run('col:DOF>6')).toEqual(['W2']);
    expect(run('col:"Paper card"')).toEqual(['W1']);
    expect(run('col:"Paper card › Loop rate (Hz)">=1000')).toEqual(['W1']);
    expect(run('col:"Paper card"="ATI Mini45"')).toEqual(['W1']);
  });
  it('has: / is:', () => {
    expect(run('has:notes')).toEqual(['W2']);
    expect(run('has:pdf')).toEqual(['W1']);
    expect(run('is:added')).toEqual(['W2', 'W3']);
    expect(run('is:excluded')).toEqual(['W3']);
    expect(run('-has:tags')).toEqual(['W3']);
  });
  it('is lenient while typing', () => {
    expect(() => parseQuery('(energy OR')).not.toThrow();
    expect(run('(energy OR')).toEqual(['W1']);
    expect(run('"energy tan')).toEqual(['W1']);
    expect(run(') AND')).toEqual(['W1', 'W2', 'W3']);
  });
  it('detects advanced syntax', () => {
    expect(isAdvanced('passivity tank')).toBe(false);
    expect(isAdvanced('year:2025')).toBe(true);
    expect(isAdvanced('a OR b')).toBe(true);
  });
});

describe('search: performance', () => {
  it('5000 papers: index + query under budget', () => {
    const papers: Collections['papers'] = {};
    const notes: Collections['notes'] = {};
    for (let i = 0; i < 5000; i++) {
      papers['W' + i] = { title: `Adaptive admittance control study number ${i}`, date: `20${10 + (i % 16)}-01-01`, venue: 'Venue ' + (i % 40), kind: 'Journal', authors: ['A. Author', 'B. Writer'], abstract: 'An abstract about impedance '.repeat(10) };
      if (i % 3 === 0) notes['W' + i] = { text: 'note text with $x$ and passivity ' + i };
    }
    const big = buildIndex({ papers, notes });
    const t0 = performance.now();
    const hits = big.filter(x => evaluate(parseQuery('passivity year:2020..2024 -"number 42"'), x.r));
    const dt = performance.now() - t0;
    expect(hits.length).toBeGreaterThan(0);
    expect(dt).toBeLessThan(process.env.RL_COVERAGE ? 300 : 100); // coverage instrumentation slows code ~2–3×
  });
});
