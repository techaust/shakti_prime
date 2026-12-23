// The rows of an import that need correcting, as the CSV file a person corrects and uploads again
// (visual audit P27). Pure, so the screen and its tests share it.

import type { ImportRowDto } from '@shakti/contracts';
import { csvText } from './csv';

/** Rows asked for at a time: the most the rows query answers in one page. */
export const CORRECTIONS_PAGE = 200;

/**
 * The download: the file's own columns in the file's order, then what to correct in each row. Only
 * what the import kept is there: the columns of identity numbers it left out are not among
 * `columns`, and a column whose cells were not kept (a vendor list's unmatched ones, once its
 * vendors are added) is left out rather than shown empty. A file that is itself an earlier
 * download has its old reasons replaced by the new ones.
 */
export function correctionsCsv(
  columns: readonly string[],
  rows: readonly Pick<ImportRowDto, 'raw' | 'errors'>[],
  words: { heading: string; problem: (error: ImportRowDto['errors'][number]) => string },
): string {
  const kept = columns.filter(
    (column) => column !== words.heading && rows.some((row) => Object.hasOwn(row.raw, column)),
  );
  return csvText([
    [...kept, words.heading],
    ...rows.map((row) => [
      ...kept.map((column) => row.raw[column] ?? ''),
      row.errors.map(words.problem).join(' '),
    ]),
  ]);
}
