import { describe, expect, it } from 'vitest';
import { compareSemver, versionLabel } from '../../src/core/version';

describe('version', () => {
  it('formats version and build date', () => {
    expect(versionLabel('0.1.0', '2026-11-27T10:00:00Z')).toBe('0.1.0 · 27 Nov 2026');
  });
  it('handles a bad date', () => {
    expect(versionLabel('0.1.0', 'nope')).toBe('0.1.0 · unknown date');
  });
  it('compares semver', () => {
    expect(compareSemver('0.1.0', '0.1.0')).toBe(0);
    expect(compareSemver('0.2.0', '0.10.0')).toBeLessThan(0);
    expect(compareSemver('1.0.0', '0.9.9')).toBeGreaterThan(0);
  });
});
