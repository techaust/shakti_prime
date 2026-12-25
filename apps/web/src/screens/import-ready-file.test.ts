import {
  IMPLEMENTED_IMPORT_KINDS,
  IMPORT_FIELDS,
  type ImplementedImportKind,
  type ImportField,
} from '@shakti/contracts';
import { parseImportFile } from '@shakti/domain';
import { describe, expect, it } from 'vitest';
import en from '../../messages/en.json';
import { readyFileCsv } from './import-ready-file';
import { guessColumns, IMPORT_FIELDS_BY_KIND, mappingProblems } from './import-wizard';

const heading = (field: ImportField): string => en.imports.fields[field];
const file = (kind: ImplementedImportKind) => readyFileCsv(kind, heading);

/** The file as the import reads it back, with one row filled in under the headings. */
async function readBack(kind: ImplementedImportKind) {
  const cells = IMPORT_FIELDS_BY_KIND[kind].map((_, i) => `cell ${String(i + 1)}`);
  return parseImportFile(new TextEncoder().encode(`${file(kind)}${cells.join(',')}\r\n`));
}

describe('the ready-made file of each kind', () => {
  it.each(IMPLEMENTED_IMPORT_KINDS)(
    'holds one line of headings for %s and nothing else',
    (kind) => {
      const text = file(kind);
      expect(text.startsWith('\uFEFF')).toBe(true);
      expect(text.endsWith('\r\n')).toBe(true);
      expect(text.slice(1).trimEnd().split('\r\n')).toHaveLength(1);
      // Every field of the kind, once: a field added to the contract is in the file too.
      expect([...IMPORT_FIELDS_BY_KIND[kind]].sort()).toEqual([...IMPORT_FIELDS[kind]].sort());
    },
  );

  it.each(IMPLEMENTED_IMPORT_KINDS)(
    'is read back whole for %s, no column left out',
    async (kind) => {
      const parsed = await readBack(kind);
      expect(parsed.columns).toEqual(IMPORT_FIELDS_BY_KIND[kind].map(heading));
      expect(parsed.leftOutColumns).toEqual([]);
      expect(parsed.rows).toHaveLength(1);
    },
  );

  it.each(IMPLEMENTED_IMPORT_KINDS)(
    'is matched by itself for %s, each column to its field',
    async (kind) => {
      const { columns } = await readBack(kind);
      const guessed = guessColumns(columns, kind);
      expect(guessed).toEqual(
        Object.fromEntries(IMPORT_FIELDS_BY_KIND[kind].map((field) => [field, heading(field)])),
      );
      expect(mappingProblems({ columns: guessed, defaults: {} }, kind)).toEqual({});
    },
  );

  it('writes no heading a spreadsheet reads as a formula', () => {
    for (const kind of IMPLEMENTED_IMPORT_KINDS) {
      for (const cell of file(kind).slice(1).trimEnd().split(',')) {
        expect(cell).toMatch(/^"?[A-Za-z]/);
      }
    }
    // The guard itself, should a heading ever start so.
    expect(readyFileCsv('vendors', () => '=1+1')).toContain("'=1+1");
  });

  it('has a file name for every kind', () => {
    expect(Object.keys(en.imports.readyFile.names).sort()).toEqual(
      [...IMPLEMENTED_IMPORT_KINDS].sort(),
    );
  });
});
