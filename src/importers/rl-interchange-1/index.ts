// Our own export: rl-interchange JSON, or a .zip with bundle.json + pdfs/.
import { unzipSync, strFromU8 } from 'fflate';
import { ext, textOf, INTERCHANGE_SCHEMA, INTERCHANGE_VERSION, type ImportFile, type Importer, type InterchangeBundle } from '../../io/types';

async function readBundle(files: ImportFile[]): Promise<{ bundle: InterchangeBundle; blobs: Map<string, Blob> } | null> {
  const blobs = new Map<string, Blob>();
  const zip = files.find(f => ext(f) === '.zip');
  if (zip) {
    const entries = unzipSync(new Uint8Array(await zip.blob.arrayBuffer()));
    const main = entries['bundle.json'];
    if (!main) return null;
    for (const [name, data] of Object.entries(entries)) if (name !== 'bundle.json') blobs.set(name, new Blob([data], { type: 'application/pdf' }));
    return { bundle: JSON.parse(strFromU8(main)) as InterchangeBundle, blobs };
  }
  const json = files.find(f => ext(f) === '.json');
  if (!json) return null;
  const bundle = JSON.parse(await textOf(json)) as InterchangeBundle;
  // PDFs picked next to the JSON (folder import)
  const dir = json.path.includes('/') ? json.path.slice(0, json.path.lastIndexOf('/') + 1) : '';
  for (const f of files) if (ext(f) === '.pdf') blobs.set(f.path.startsWith(dir) ? f.path.slice(dir.length) : f.path, f.blob);
  return { bundle, blobs };
}

export const importer: Importer = {
  id: 'rl-interchange-1',
  label: 'Research Library export (rl-interchange JSON / zip)',
  version: 1,
  accepts: { extensions: ['.json', '.zip'] },
  async detect(files) {
    const zip = files.find(f => ext(f) === '.zip');
    if (zip) {
      try {
        return unzipSync(new Uint8Array(await zip.blob.arrayBuffer()), { filter: f => f.name === 'bundle.json' })['bundle.json'] ? 1 : 0;
      } catch {
        return 0;
      }
    }
    const f = files.find(x => ext(x) === '.json');
    return f && (await f.blob.slice(0, 300).text()).replace(/\s+/g, '').includes(`"schema":"${INTERCHANGE_SCHEMA}"`) ? 1 : 0;
  },
  async parse(files, ctx) {
    const r = await readBundle(files);
    if (!r || r.bundle.schema !== INTERCHANGE_SCHEMA) throw new Error('Not an rl-interchange file');
    if (r.bundle.version > INTERCHANGE_VERSION) throw new Error(`Made by a newer app (rl-interchange v${r.bundle.version}). Update the app.`);
    for (const f of r.bundle.files) if (!r.blobs.has(f.ref)) ctx.warn(`PDF not included: ${f.name}`);
    return r;
  },
};
