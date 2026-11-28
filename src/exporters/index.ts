// Exporter registry. Add a format = add a folder + one line here.
import type { Exporter } from '../io/types';
import { exporter as interchange } from './rl-interchange';
import { exporter as bibtex } from './bibtex';
import { exporter as ris } from './ris';
import { exporter as csv } from './csv';
import { exporter as markdown } from './markdown';

export const EXPORTERS: Exporter[] = [interchange, bibtex, ris, csv, markdown];
