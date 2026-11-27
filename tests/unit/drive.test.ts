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
