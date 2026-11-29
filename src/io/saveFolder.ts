// "Save to folder": writes loose files into a folder the user picks (File System Access API, Chrome / Edge).
// Other browsers have no folder picker; the UI offers the .zip there instead.

type DirHandle = {
  getDirectoryHandle(name: string, o: { create: true }): Promise<DirHandle>;
  getFileHandle(name: string, o: { create: true }): Promise<{ createWritable(): Promise<{ write(d: Uint8Array): Promise<void>; close(): Promise<void> }> }>;
};
type WithPicker = { showDirectoryPicker(o?: { mode: 'readwrite'; id?: string }): Promise<DirHandle> };

export const canSaveFolder = (): boolean => typeof window !== 'undefined' && 'showDirectoryPicker' in window;

/** Ask for a parent folder; files go into a new subfolder `name/`. Returns false if the user cancelled. */
export async function pickFolder(): Promise<DirHandle | null> {
  try {
    return await (window as unknown as WithPicker).showDirectoryPicker({ mode: 'readwrite', id: 'rl-export' });
  } catch (e) {
    if (e instanceof DOMException && e.name === 'AbortError') return null;
    throw e;
  }
}

export async function writeFolder(parent: DirHandle, name: string, files: Record<string, Uint8Array>, progress?: (done: number, total: number) => void): Promise<void> {
  const root = await parent.getDirectoryHandle(name, { create: true });
  const paths = Object.keys(files);
  let done = 0;
  for (const path of paths) {
    const parts = path.split('/');
    let dir = root;
    for (const p of parts.slice(0, -1)) dir = await dir.getDirectoryHandle(p, { create: true });
    const w = await (await dir.getFileHandle(parts.at(-1)!, { create: true })).createWritable();
    await w.write(files[path]!);
    await w.close();
    progress?.(++done, paths.length);
  }
}
