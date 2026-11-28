// Importer registry. Add a format = add a folder + one line here (docs/IMPORT_EXPORT.md).
import type { ImportFile, Importer } from '../io/types';
import { importer as researchLibrary } from './research-library-1';
import { importer as iclBackup } from './icl-backup-1';
import { importer as interchange } from './rl-interchange-1';
import { importer as csv } from './csv-1';
import { importer as bibtex } from './bibtex-1';
import { importer as ris } from './ris-1';

export const IMPORTERS: Importer[] = [researchLibrary, iclBackup, interchange, csv, bibtex, ris];

/** Best importer for these files (highest confidence first). */
export async function detectFormat(files: ImportFile[]): Promise<{ importer: Importer; confidence: number }[]> {
  const scored = await Promise.all(IMPORTERS.map(async i => ({ importer: i, confidence: await i.detect(files).catch(() => 0) })));
  return scored.filter(s => s.confidence > 0).sort((a, b) => b.confidence - a.confidence);
}
