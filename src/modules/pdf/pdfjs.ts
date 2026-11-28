// pdf.js, lazy-loaded (it is large) with a self-hosted worker (CSP: worker-src 'self').
import type * as Pdfjs from 'pdfjs-dist';

export type PdfjsLib = typeof Pdfjs;
let lib: Promise<PdfjsLib> | null = null;

export function getPdfjs(): Promise<PdfjsLib> {
  if (!lib)
    lib = (async () => {
      const [m, w] = await Promise.all([import('pdfjs-dist'), import('pdfjs-dist/build/pdf.worker.min.mjs?url')]);
      m.GlobalWorkerOptions.workerSrc = w.default;
      return m;
    })();
  return lib;
}

/** Open a PDF from bytes (never eval; no system fonts needed). */
export async function openPdf(data: ArrayBuffer | Uint8Array, pdfjs?: PdfjsLib) {
  const L = pdfjs ?? (await getPdfjs());
  return L.getDocument({ data: data instanceof Uint8Array ? data : new Uint8Array(data), isEvalSupported: false, verbosity: 0 }).promise;
}
