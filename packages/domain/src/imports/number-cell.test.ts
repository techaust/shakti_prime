import type { ItemImportMapping, VendorImportMapping } from '@shakti/contracts';
import ExcelJS from 'exceljs';
import { describe, expect, it } from 'vitest';
import { readItemRow } from './items';
import { numberCell } from './number-cell';
import { parseImportFile } from './parse';
import { checkVendorRow } from './vendors';

const UNCLEAR = { code: 'comma_unclear' };

describe('a number in a cell', () => {
  it.each([
    ['7,5', UNCLEAR],
    ['1,2', UNCLEAR],
    ['1,200', '1200'],
    ['12,34', UNCLEAR],
    ['1,25,000', '125000'],
    ['1,250,000', UNCLEAR],
    ['0,75', UNCLEAR],
    ['1,', UNCLEAR],
    ['1.200,50', UNCLEAR],
    ['1,00,000.50', '100000.50'],
    ['7.5', '7.5'],
    ['', ''],
    // Whether the rest is a number is said by the field, as before.
    ['ten', 'ten'],
    ['₹ 1,200', { code: 'invalid' }],
    ['five, six', { code: 'invalid' }],
  ])('%s', (cell, read) => {
    expect(numberCell(cell)).toEqual(read);
  });
});

describe('the numbers of an items file', () => {
  const mapping = {
    columns: {
      sku: 'Code',
      purchaseUnitFactor: 'Factor',
      warrantyMonths: 'Warranty',
      supplierWarrantyMonths: 'Supplier warranty',
    },
  } as ItemImportMapping;

  it('are taken with the commas of thousands, and asked for again with any other', () => {
    expect(readItemRow({ Code: 'A1', Factor: '1,25,000' }, mapping)).toMatchObject({
      state: 'valid',
      input: { given: { purchaseUnitFactor: '125000' } },
    });
    expect(
      readItemRow(
        { Code: 'A1', Factor: '7,5', Warranty: '1,2', 'Supplier warranty': '1,200' },
        mapping,
      ),
    ).toEqual({
      state: 'invalid',
      input: null,
      errors: [
        { field: 'warrantyMonths', code: 'comma_unclear' },
        // Twelve hundred months, which is no comma's fault.
        { field: 'supplierWarrantyMonths', code: 'invalid' },
        { field: 'purchaseUnitFactor', code: 'comma_unclear' },
      ],
    });
  });
});

describe('the days of a vendors file', () => {
  const mapping = {
    columns: { vendorName: 'Vendor', paymentTermsDays: 'Terms', leadTimeDays: 'Lead' },
  } as VendorImportMapping;

  it('are asked for again when their comma is not clear', () => {
    expect(checkVendorRow({ Vendor: 'Balaji Pipes', Terms: '4,5', Lead: '7' }, mapping)).toEqual({
      state: 'invalid',
      input: null,
      gstin: null,
      errors: [{ field: 'paymentTermsDays', code: 'comma_unclear' }],
    });
    expect(
      checkVendorRow({ Vendor: 'Balaji Pipes', Terms: '45', Lead: 'soon' }, mapping).errors,
    ).toEqual([{ field: 'leadTimeDays', code: 'invalid' }]);
  });
});

describe('a cell of a workbook', () => {
  it('that holds a number is never text, whatever the sheet shows; one typed as text is as typed', async () => {
    const book = new ExcelJS.Workbook();
    const sheet = book.addWorksheet('Stock');
    sheet.addRow(['Item', 'Number', 'Text']);
    // Shown as 7,5 and as 1.200,50 by a sheet set to another country, and stored as numbers.
    sheet.addRow(['Cable', 7.5, '7,5']).getCell(2).numFmt = '#,##0.0';
    sheet.addRow(['Pipe', 1200.5, '1,200.50']).getCell(2).numFmt = '#.##0,00';
    sheet.addRow(['Wire', 125000, '1.200,50']).getCell(2).numFmt = '#,##,##0';
    const parsed = await parseImportFile(new Uint8Array(await book.xlsx.writeBuffer()));
    expect(parsed.rows).toEqual([
      ['Cable', '7.5', '7,5'],
      ['Pipe', '1200.5', '1,200.50'],
      ['Wire', '125000', '1.200,50'],
    ]);
    expect(parsed.rows.map(([, number = '']) => numberCell(number))).toEqual([
      '7.5',
      '1200.5',
      '125000',
    ]);
    expect(parsed.rows.map(([, , text = '']) => numberCell(text))).toEqual([
      UNCLEAR,
      '1200.50',
      UNCLEAR,
    ]);
  });
});
