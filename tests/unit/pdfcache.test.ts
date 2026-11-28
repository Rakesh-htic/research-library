// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { PdfCache, type CacheBackend, type CacheIndex } from '../../src/modules/pdf/cache';

function mem() {
  const files = new Map<string, Blob>();
  const backend: CacheBackend = { get: async id => files.get(id) ?? null, put: async (id, b) => void files.set(id, b), del: async id => void files.delete(id) };
  let idx: CacheIndex = {};
  let t = 0;
  const cache = new PdfCache(backend, { load: () => ({ ...idx }), save: i => (idx = i) }, 10, () => ++t);
  return { cache, files };
}
const b = (n: number) => new Blob([new Uint8Array(n)]);

describe('offline PDF cache (LRU)', () => {
  it('downloads once, then serves from the cache', async () => {
    const { cache } = mem();
    let downloads = 0;
    const dl = async () => (downloads++, b(4));
    await cache.get('a', dl);
    await cache.get('a', dl);
    expect(downloads).toBe(1);
  });
  it('evicts least recently used over the limit; skips files bigger than the limit', async () => {
    const { cache, files } = mem();
    await cache.put('a', b(4));
    await cache.put('b', b(4));
    await cache.get('a', async () => b(4)); // a used more recently than b
    await cache.put('c', b(4)); // 12 > 10 → evict b
    expect([...files.keys()].sort()).toEqual(['a', 'c']);
    expect(cache.totalBytes()).toBe(8);
    await cache.put('huge', b(11));
    expect(cache.has('huge')).toBe(false);
  });
});
