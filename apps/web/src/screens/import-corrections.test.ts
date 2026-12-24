import { ListImportRowsInput, newId, type ImportRowDto } from '@shakti/contracts';
import { describe, expect, it } from 'vitest';
import { CORRECTIONS_PAGE, correctionsCsv } from './import-corrections';

/** The mark that tells Excel the file is UTF-8, at the head of every download. */
const MARK = '\uFEFF';

const words = {
  heading: 'What to correct',
  problem: (e: ImportRowDto['errors'][number]) => `${e.field}: ${e.code}.`,
};

describe('the download of the rows to correct', () => {
  it('holds the file’s own columns in their order, then what to correct', () => {
    expect(
      correctionsCsv(
        ['Name', 'Mobile', 'Notes'],
        [
          {
            raw: { Mobile: '12345', Name: 'Prakash, Kekri', Notes: '' },
            errors: [
              { field: 'phone', code: 'phone_invalid' },
              { field: 'village', code: 'too_long' },
            ],
          },
        ],
        words,
      ).split('\r\n'),
    ).toEqual([
      `${MARK}Name,Mobile,Notes,What to correct`,
      '"Prakash, Kekri",12345,,phone: phone_invalid. village: too_long.',
      '',
    ]);
  });

  it('lets no cell or heading open as a formula', () => {
    const csv = correctionsCsv(
      ['=cmd', 'Name'],
      [
        {
          raw: { '=cmd': '@SUM(A1)', Name: '=HYPERLINK("x")' },
          errors: [{ field: 'row', code: 'invalid' }],
        },
      ],
      words,
    );
    expect(csv.split('\r\n').slice(0, 2)).toEqual([
      `${MARK}'=cmd,Name,What to correct`,
      `'@SUM(A1),"'=HYPERLINK(""x"")",row: invalid.`,
    ]);
  });

  it('leaves out a column whose cells were not kept, and replaces an earlier download’s reasons', () => {
    expect(
      correctionsCsv(
        ['Vendor', 'Rate', 'What to correct'],
        [
          {
            raw: { Vendor: 'Balaji', 'What to correct': 'old' },
            errors: [{ field: 'gstin', code: 'invalid' }],
          },
        ],
        words,
      ).split('\r\n'),
    ).toEqual([`${MARK}Vendor,What to correct`, 'Balaji,gstin: invalid.', '']);
  });

  it('asks for as many rows at a time as the query answers', () => {
    const ask = (limit: number) =>
      ListImportRowsInput.safeParse({ entityId: 1, jobId: newId(), state: 'invalid', limit });
    expect(ask(CORRECTIONS_PAGE).success).toBe(true);
    expect(ask(CORRECTIONS_PAGE + 1).success).toBe(false);
  });
});
