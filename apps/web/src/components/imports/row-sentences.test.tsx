import type { ImportMapping, ImportRowErrorDto } from '@shakti/contracts';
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
function said(rows: { raw: Record<string, string>; errors: ImportRowErrorDto[] }[]): string {
  let csv = '';
  function Probe() {
    const { problem } = useRowSentences('opening_stock', MAPPING);
    csv = correctionsCsv(['Code', 'Qty', 'Cost'], rows, { heading: 'What to correct', problem });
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
    expect(line).toContain('Write the number without commas.');
  });

  it('is still told once the cells are no longer kept', () => {
    expect(said([{ raw: {}, errors: [unclear('qty')] }])).toContain(
      en.imports.rowErrors.comma_unclear.replaceAll('"', '""'),
    );
  });
});
