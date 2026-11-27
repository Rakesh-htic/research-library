// Small helpers for showing the app version. Semantic versioning: MAJOR.MINOR.PATCH.

/** "0.1.0 · 27 Nov 2026" */
export function versionLabel(version: string, buildIso: string): string {
  const d = new Date(buildIso);
  const date = Number.isNaN(d.getTime())
    ? 'unknown date'
    : d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
  return `${version} · ${date}`;
}

/** Compare two semver strings: negative if a < b, 0 if equal, positive if a > b. */
export function compareSemver(a: string, b: string): number {
  const pa = a.split('.').map(n => parseInt(n, 10) || 0);
  const pb = b.split('.').map(n => parseInt(n, 10) || 0);
  for (let i = 0; i < 3; i++) {
    const d = (pa[i] ?? 0) - (pb[i] ?? 0);
    if (d) return d;
  }
  return 0;
}
