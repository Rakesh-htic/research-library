import { describe, expect, it } from 'vitest';
import { headerStats } from '../../src/core/stats';

describe('headerStats', () => {
  it('counts like the desktop app (excluded papers do not count as tagged / noted)', () => {
    const s = headerStats({
      papers: { W1: { title: 'a' }, W2: { title: 'b' }, W3: { title: 'c' } },
      excluded: { W3: { title: 'c' } },
      papertags: { W1: { tags: ['t1'] }, W3: { tags: ['t1'] }, W2: { tags: [] } },
      tagdefs: { t1: { name: 'RL', color: 0 }, t2: { name: 'pHRI', color: 1 } },
      notes: { W1: { text: 'x' }, W2: { text: '  ' }, W3: { text: 'y' } },
      coldefs: { c1: { name: 'Robot' } },
    });
    expect(s).toEqual({ inList: 2, notRequired: 1, tags: 2, tagged: 1, withNotes: 1, columns: 1 });
  });
});
