import { describe, expect, it } from 'vitest';
import { dbHref, parseHash } from '../../src/router';

describe('router', () => {
  it('parses hashes', () => {
    expect(parseHash('')).toEqual({ name: 'home' });
    expect(parseHash('#/')).toEqual({ name: 'home' });
    expect(parseHash('#/db/dabc/list')).toEqual({ name: 'db', id: 'dabc', view: 'list' });
    expect(parseHash('#/db/dabc')).toEqual({ name: 'db', id: 'dabc', view: 'list' });
  });
  it('round-trips ids', () => {
    expect(parseHash(dbHref('d x', 'settings'))).toEqual({ name: 'db', id: 'd x', view: 'settings' });
  });
});
