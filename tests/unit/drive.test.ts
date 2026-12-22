import { afterEach, describe, expect, it, vi } from 'vitest';
import { DriveAdapter } from '../../src/storage/drive';
import { StorageError } from '../../src/storage/types';

const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

function adapter() {
  const auth = { token: vi.fn(async () => 'tok'), refresh: vi.fn(async () => 'tok2'), scopeMissing: vi.fn() };
  const d = new DriveAdapter(auth);
  d.maxRetries = 2;
  return { d, auth };
}
afterEach(() => vi.unstubAllGlobals());

describe('DriveAdapter error handling', () => {
  it('403 insufficient scopes → auth error + scopeMissing()', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => json(403, { error: { code: 403, message: 'Request had insufficient authentication scopes.', errors: [{ reason: 'insufficientPermissions' }] } })));
    const { d, auth } = adapter();
    const err = await d.init().catch(e => e);
    expect(err).toBeInstanceOf(StorageError);
    expect(err.code).toBe('auth');
    expect(err.message).toMatch(/Google Drive access was not allowed/);
    expect(auth.scopeMissing).toHaveBeenCalled();
  });

  it('401 → refresh token once, then retry', async () => {
    const f = vi.fn().mockImplementationOnce(async () => json(401, {})).mockImplementation(async () => json(200, { files: [{ id: 'root1', name: 'Research Library' }] }));
    vi.stubGlobal('fetch', f);
    const { d, auth } = adapter();
    await d.init();
    expect(auth.refresh).toHaveBeenCalledTimes(1);
  });

  it('429 → backs off and retries', async () => {
    vi.useFakeTimers();
    const f = vi.fn().mockImplementationOnce(async () => json(429, { error: 'rate' })).mockImplementation(async () => json(200, { files: [{ id: 'x', name: 'n' }] }));
    vi.stubGlobal('fetch', f);
    const { d } = adapter();
    const p = d.init();
    await vi.runAllTimersAsync();
    await p;
    expect(f.mock.calls.length).toBeGreaterThanOrEqual(3); // 429, then root + _app lookups
    vi.useRealTimers();
  });

  it('network failure → offline', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => Promise.reject(new TypeError('Failed to fetch'))));
    const { d } = adapter();
    const err = await d.init().catch(e => e);
    expect(err.code).toBe('offline');
  });

  it('finds files by appProperties, not by name', async () => {
    const f = vi.fn(async () => json(200, { files: [{ id: 'r', name: 'renamed by user' }] }));
    vi.stubGlobal('fetch', f);
    const { d } = adapter();
    await d.init();
    const url = decodeURIComponent(String((f.mock.calls[0] as unknown as [string])[0]));
    expect(url).toContain("appProperties has { key='rl_kind' and value='root' }");
    expect(url).not.toContain('name=');
  });
});

describe('DriveAdapter sharing (2.6)', () => {
  const calls = (f: ReturnType<typeof vi.fn>) => f.mock.calls.map(c => ({ url: decodeURIComponent(String((c as unknown as [string])[0])), init: (c as unknown as [string, RequestInit])[1] }));
  it('invites with a Drive permission on the database folder, and Google emails them', async () => {
    const f = vi.fn(async () => json(200, { id: 'p1' }));
    vi.stubGlobal('fetch', f);
    const { d } = adapter();
    await d.addMember({ dbId: 'd1', folderId: 'F1' }, 'priya@example.org', 'writer', 'Our review');
    const [c] = calls(f);
    expect(c!.url).toContain('/files/F1/permissions?sendNotificationEmail=true&emailMessage=Our review');
    expect(c!.url).toContain('supportsAllDrives=true');
    expect(c!.init.method).toBe('POST');
    expect(JSON.parse(String(c!.init.body))).toEqual({ type: 'user', role: 'writer', emailAddress: 'priya@example.org' });
  });
  it('Shared with me: other people’s database folders and Shared Drive ones, searched in all drives', async () => {
    const f = vi.fn(async () =>
      json(200, {
        files: [
          { id: 'A', name: 'Mine', ownedByMe: true, appProperties: { rl_db: 'd1' } },
          { id: 'B', name: 'Group', ownedByMe: false, owners: [{ emailAddress: 'o@example.org' }], capabilities: { canEdit: false }, appProperties: { rl_db: 'd2' } },
          { id: 'C', name: 'Lab', ownedByMe: false, driveId: 'DRV', capabilities: { canEdit: true }, appProperties: { rl_db: 'd3' } },
        ],
      }),
    );
    vi.stubGlobal('fetch', f);
    const { d } = adapter();
    const l = await d.listSharedWithMe();
    expect(calls(f)[0]!.url).toContain('includeItemsFromAllDrives=true&corpora=allDrives');
    expect(l).toEqual([
      { dbId: 'd2', folderId: 'B', name: 'Group', owner: 'o@example.org', canEdit: false },
      { dbId: 'd3', folderId: 'C', name: 'Lab', owner: '', canEdit: true, drive: 'DRV' },
    ]);
    // the normal list (registry rebuild) keeps only my own folders
    const own = await d.listDatabases();
    expect(own.map(x => x.folderId)).toEqual(['A']);
    expect(calls(f)[1]!.url).not.toContain('corpora=allDrives');
  });
});
