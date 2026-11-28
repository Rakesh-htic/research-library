// Offline PDF cache: Cache Storage (bytes) + a small LRU index in localStorage.
// Default limit 500 MB (app setting pdfCacheMB); least recently used files are evicted first.
export type CacheBackend = { get(id: string): Promise<Blob | null>; put(id: string, b: Blob): Promise<void>; del(id: string): Promise<void> };
export type CacheIndex = Record<string, { size: number; used: number }>;
type IndexStore = { load(): CacheIndex; save(i: CacheIndex): void };

const URL_BASE = 'https://rl-pdf-cache.invalid/';

export const cacheStorageBackend = (): CacheBackend => ({
  async get(id) {
    if (typeof caches === 'undefined') return null;
    const r = await (await caches.open('rl-pdfs')).match(URL_BASE + id);
    return r ? r.blob() : null;
  },
  async put(id, b) {
    if (typeof caches === 'undefined') return;
    await (await caches.open('rl-pdfs')).put(URL_BASE + id, new Response(b, { headers: { 'Content-Type': 'application/pdf' } }));
  },
  async del(id) {
    if (typeof caches === 'undefined') return;
    await (await caches.open('rl-pdfs')).delete(URL_BASE + id);
  },
});

const LS_KEY = 'rl-pdf-cache-index';
export const localIndex = (): IndexStore => ({
  load() {
    try {
      return JSON.parse(localStorage.getItem(LS_KEY) || '{}') as CacheIndex;
    } catch {
      return {};
    }
  },
  save(i) {
    try {
      localStorage.setItem(LS_KEY, JSON.stringify(i));
    } catch {
      /* ignore */
    }
  },
});

export class PdfCache {
  constructor(
    private backend: CacheBackend = cacheStorageBackend(),
    private index: IndexStore = localIndex(),
    public limitBytes = 500 * 1024 * 1024,
    private now: () => number = () => Date.now(),
  ) {}

  totalBytes(): number {
    return Object.values(this.index.load()).reduce((a, x) => a + x.size, 0);
  }
  has(id: string) {
    return id in this.index.load();
  }

  /** Cached bytes, or download + cache them. */
  async get(id: string, download: () => Promise<Blob>): Promise<Blob> {
    const idx = this.index.load();
    if (idx[id]) {
      const b = await this.backend.get(id).catch(() => null);
      if (b) {
        idx[id] = { ...idx[id]!, used: this.now() };
        this.index.save(idx);
        return b;
      }
      delete idx[id];
      this.index.save(idx);
    }
    const blob = await download();
    await this.put(id, blob);
    return blob;
  }

  async put(id: string, blob: Blob) {
    if (blob.size > this.limitBytes) return; // larger than the whole cache: don't keep
    try {
      await this.backend.put(id, blob);
    } catch {
      return; // quota: just don't cache
    }
    const idx = this.index.load();
    idx[id] = { size: blob.size, used: this.now() };
    this.index.save(idx);
    await this.evict();
  }

  /** Drop least-recently-used files until under the limit. */
  async evict() {
    const idx = this.index.load();
    let total = Object.values(idx).reduce((a, x) => a + x.size, 0);
    const lru = Object.entries(idx).sort((a, b) => a[1].used - b[1].used);
    for (const [id, x] of lru) {
      if (total <= this.limitBytes) break;
      await this.backend.del(id).catch(() => undefined);
      delete idx[id];
      total -= x.size;
    }
    this.index.save(idx);
  }

  async clear() {
    for (const id of Object.keys(this.index.load())) await this.backend.del(id).catch(() => undefined);
    this.index.save({});
  }
}

let shared: PdfCache | null = null;
export function pdfCache(limitMB?: number): PdfCache {
  shared ??= new PdfCache();
  if (limitMB && limitMB > 0) shared.limitBytes = limitMB * 1024 * 1024;
  return shared;
}
