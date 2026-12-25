import { isPastHeadings, type ImportMapping, type ImportRowErrorDto } from '@shakti/contracts';
import { parseImportFile } from '@shakti/domain';
import { NextIntlClientProvider } from 'next-intl';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import en from '../../../messages/en.json';
import { correctionsCsv } from '../../screens/import-corrections';
import { useRowSentences } from './row-sentences';

const MAPPING = {
  columns: { sku: 'Code', qty: 'Qty', unitCost: 'Cost', warrantyMonths: 'Warranty' },
} as ImportMapping;
const unclear = (field: ImportRowErrorDto['field']): ImportRowErrorDto => ({
  field,
  code: 'comma_unclear',
});

/** What the rows to correct say, as the check step and the download both say it. */
function said(
  rows: { raw: Record<string, string>; errors: ImportRowErrorDto[] }[],
  columns = ['Code', 'Qty', 'Cost'],
): string {
  let csv = '';
  function Probe() {
    const { problem } = useRowSentences('opening_stock', MAPPING);
    csv = correctionsCsv(columns, rows, { heading: 'What to correct', problem });
    return null;
  }
  renderToStaticMarkup(
    <NextIntlClientProvider locale="en" messages={en} timeZone="Asia/Kolkata">
      <Probe />
    </NextIntlClientProvider>,
  );
  return csv;
}

describe('a number of a file whose comma is not clear', () => {
  it('is named with what to write, and goes back in the download as it came', () => {
    const lines = said([
      { raw: { Code: 'CB-4C', Qty: '7,5', Cost: '80' }, errors: [unclear('qty')] },
      {
        raw: { Code: 'CB-4C', Qty: '1,2,3', Cost: '0,75' },
        errors: [unclear('qty'), unclear('unitCost')],
      },
    ]).split('\r\n');
    const { qty, unitCost } = en.imports.fields;
    expect(lines[1]).toBe(`CB-4C,"7,5",80,"${qty}: Write 7.5, with a point."`);
    expect(lines[2]).toBe(
      `CB-4C,"1,2,3","0,75","${qty}: Write the number without commas. ${unitCost}: Write 0.75, with a point."`,
    );
  });

  it('asks for no point where whole months are counted', () => {
    const [, line = ''] = said([
      { raw: { Code: 'CB-4C', Warranty: '1,2' }, errors: [unclear('warrantyMonths')] },
    ]).split('\r\n');
    expect(line).toContain('Write a whole number, such as 7 or 8.');
  });

  it('is still told once the cells are no longer kept', () => {
    expect(said([{ raw: {}, errors: [unclear('qty')] }])).toContain(
      en.imports.rowErrors.comma_unclear.replaceAll('"', '""'),
    );
  });
});

describe('a row with more parts than the headings', () => {
  const read = (csv: string) => parseImportFile(new TextEncoder().encode(csv));

  it('comes out of the download whole, and is refused again until it is corrected', async () => {
    const parsed = await read('Code,Qty,Cost\nCB-4C,7,5,100\n');
    const raw = Object.fromEntries(parsed.columns.map((c, k) => [c, parsed.rows[0]?.[k] ?? '']));
    const csv = said(
      [{ raw, errors: [{ field: 'row', code: 'more_than_headings' }] }],
      [...parsed.columns],
    );
    const lines = csv.slice(1).split('\r\n');
    expect(lines[0]).toBe('Code,Qty,Cost,No heading 1,What to correct');
    expect(lines[1]).toBe(
      `CB-4C,7,5,100,"${en.imports.fields.row}: ${en.imports.rowErrors.more_than_headings}"`,
    );

    const cut = (file: Awaited<ReturnType<typeof read>>) =>
      file.rows.map((row) =>
        row.some((cell, k) => cell !== '' && isPastHeadings(file.columns[k] ?? '')),
      );
    expect(cut(await read(csv))).toEqual([true]);
    const corrected = await read(csv.replace('CB-4C,7,5,100,', 'CB-4C,7.5,100,,'));
    expect(cut(corrected)).toEqual([false]);
    expect(corrected.rows[0]?.slice(0, 3)).toEqual(['CB-4C', '7.5', '100']);
  });
});
