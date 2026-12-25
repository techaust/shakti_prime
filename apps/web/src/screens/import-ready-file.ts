// The ready-made file of a kind of import (vs-buying): the headings only, for a person to fill in.
// Pure, so the action and its test share it.

import type { ImplementedImportKind, ImportField } from '@shakti/contracts';
import { csvText } from './csv';
import { IMPORT_FIELDS_BY_KIND } from './import-wizard';

/** The byte order mark, by which Excel knows a CSV file is UTF-8 (the headings hold a ’). */
const UTF8_MARK = '\uFEFF';

/**
 * One line of headings: every field the kind takes, in the order the matching offers them, each by
 * its name in the catalogue. `guessColumns()` knows those names, so the filled file is matched as it
 * stands. There is no example row, which someone would forget to take out. `csvText()` writes the
 * line, so no heading can open as a spreadsheet formula.
 */
export function readyFileCsv(
  kind: ImplementedImportKind,
  heading: (field: ImportField) => string,
): string {
  return `${UTF8_MARK}${csvText([IMPORT_FIELDS_BY_KIND[kind].map(heading)])}`;
}
