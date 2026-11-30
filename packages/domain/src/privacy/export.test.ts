import { PRIVACY_EXPORT_SECTIONS, type PrivacyExportSection } from '@shakti/contracts';
import { inflateRawSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { verhoeffCheckDigit } from './verhoeff';
import {
  buildPrivacyExport,
  codeInWords,
  exportValue,
  lastFourStarred,
  PRIVACY_EXPORT_COLUMNS,
  type PrivacyExportCopy,
  type PrivacyExportRecords,
} from './export';

// The export of a person's records (DP1, point 2) is masked as the screens mask: no Aadhaar number,
// phones and identity numbers only by their last four, and no column the export does not list, so
// no cost, margin or rate, whatever the records answer.

/** A valid Aadhaar-shaped number (its first digit 2 to 9, its Verhoeff check digit right). */
const AADHAAR = `23456789012${verhoeffCheckDigit('23456789012')}`;
const AADHAAR_SPACED = `${AADHAAR.slice(0, 4)} ${AADHAAR.slice(4, 8)} ${AADHAAR.slice(8)}`;

const COPY: PrivacyExportCopy = {
  fileName: (section) => `${section}.csv`,
  header: (section, column) => `${section}:${column}`,
  yes: 'Yes',
  no: 'No',
  noteName: 'read-me.txt',
  note: (counts) => `parts ${String(Object.keys(counts).length)}`,
};

/** The files of a ZIP archive, read from its local headers (method 8, as `zipArchive` writes). */
function unzip(bytes: Uint8Array): Map<string, string> {
  const buf = Buffer.from(bytes);
  const files = new Map<string, string>();
  let at = 0;
  while (buf.readUInt32LE(at) === 0x04034b50) {
    const method = buf.readUInt16LE(at + 8);
    const packed = buf.readUInt32LE(at + 18);
    const nameLength = buf.readUInt16LE(at + 26);
    const extra = buf.readUInt16LE(at + 28);
    const name = buf.toString('utf8', at + 30, at + 30 + nameLength);
    const start = at + 30 + nameLength + extra;
    const data = buf.subarray(start, start + packed);
    expect(method).toBe(8);
    files.set(name, inflateRawSync(data).toString('utf8'));
    at = start + packed;
  }
  expect(buf.readUInt32LE(at)).toBe(0x02014b50);
  return files;
}

const RECORDS: PrivacyExportRecords = {
  people: [
    {
      name: `Meena ${AADHAAR}`,
      email: 'meena@example.in',
      language: 'hi',
      addedAt: '2026-11-01T10:15:00Z',
      // A column the export does not list is never written.
      costPrice: '9999.00',
    },
  ],
  phones: [{ person: 'Meena', phone: '+919812345678', primary: true, whatsapp: false, dnd: null }],
  customers: [
    { name: 'Meena Farm', type: 'farm', gstin: '08ABCDE1234F1Z5', addedAt: '2026-11-01T10:15:00Z' },
  ],
  timeline: [
    {
      type: 'note_added',
      note: `Aadhaar ${AADHAAR_SPACED}, call back on 98123 45678 or meena@example.in`,
      at: '2026-11-02T04:30:00Z',
      margin: '1200.00',
    },
  ],
  quotes: [
    {
      number: 'SS/Q/2026-27/0007',
      state: 'sent',
      total: '245000',
      createdAt: '2026-11-03T05:00:00Z',
      validUntil: null,
      movingAverageCost: '180000.00',
      supplierRate: '170000.00',
    },
  ],
  leave: [],
};

describe('the privacy export', () => {
  const archive = buildPrivacyExport(RECORDS, COPY);
  const files = unzip(archive.bytes);
  const everything = [...files.values()].join('\n');

  it('holds the note and one file per part with rows, and counts them', () => {
    expect([...files.keys()]).toEqual([
      'read-me.txt',
      'people.csv',
      'phones.csv',
      'customers.csv',
      'timeline.csv',
      'quotes.csv',
    ]);
    expect(archive.counts).toEqual({ people: 1, phones: 1, customers: 1, timeline: 1, quotes: 1 });
    expect(archive.rows).toBe(5);
    expect(files.get('read-me.txt')).toBe('parts 5');
  });

  it('never writes an Aadhaar number, a whole phone number or a whole GSTIN', () => {
    expect(everything).not.toContain(AADHAAR);
    expect(everything).not.toContain(AADHAAR_SPACED);
    expect(everything.replaceAll(/\D/g, '')).not.toContain(AADHAAR);
    expect(everything).not.toContain('9812345678');
    expect(everything).not.toContain('98123 45678');
    expect(everything).not.toContain('08ABCDE1234F1Z5');
    expect(files.get('phones.csv')).toContain('********5678');
    expect(files.get('customers.csv')).toContain(`${'*'.repeat(11)}F1Z5`);
  });

  it('masks free text as the logs do, and a name keeps only the last four of an identity number', () => {
    const timeline = files.get('timeline.csv') ?? '';
    expect(timeline).toContain('[number]');
    expect(timeline).toContain('[email]');
    expect(timeline).toContain('5678');
    expect(files.get('people.csv')).toContain(`Meena XXXXXXXX${AADHAAR.slice(-4)}`);
    // The person's own email address, as the customer's page shows it.
    expect(files.get('people.csv')).toContain('meena@example.in');
  });

  it('writes no column the export does not list: no cost, margin or rate', () => {
    for (const word of ['9999', '1200', '180000', '170000']) expect(everything).not.toContain(word);
    for (const [section, columns] of Object.entries(PRIVACY_EXPORT_COLUMNS)) {
      const csv = files.get(`${section}.csv`);
      if (csv === undefined) continue;
      const header = csv.replace(/^﻿/, '').split('\r\n')[0];
      expect(header).toBe(columns.map(([c]) => `${section}:${c}`).join(','));
    }
  });

  it('writes codes in words, times and dates in India, money with two decimals', () => {
    const quotes = files.get('quotes.csv') ?? '';
    expect(quotes).toContain('SS/Q/2026-27/0007,Sent,245000.00,03-11-2026 10:30,');
    expect(files.get('people.csv')).toContain('01-11-2026 15:45');
    expect(files.get('phones.csv')).toContain(',Yes,No,');
  });

  it('lists columns for every part', () => {
    for (const section of PRIVACY_EXPORT_SECTIONS) {
      expect(PRIVACY_EXPORT_COLUMNS[section as PrivacyExportSection].length).toBeGreaterThan(0);
    }
  });
});

describe('export values', () => {
  it('keeps only the last four characters of a phone or identity number', () => {
    expect(lastFourStarred('+919812345678')).toBe('********5678');
    expect(lastFourStarred('08ABCDE1234F1Z5')).toBe(`${'*'.repeat(11)}F1Z5`);
    expect(lastFourStarred('12')).toBe('**');
  });

  it('never lets a cell start a formula', () => {
    const archive = buildPrivacyExport({ people: [{ name: '=HYPERLINK("x")' }] }, COPY);
    expect(unzip(archive.bytes).get('people.csv')).toContain(`"'=HYPERLINK(""x"")"`);
  });

  it('writes nothing for an empty value, and codes in words', () => {
    expect(exportValue(null, 'text', COPY)).toBe('');
    expect(exportValue(undefined, 'time', COPY)).toBe('');
    expect(codeInWords('in_progress')).toBe('In progress');
    expect(codeInWords('consent_withdrawal')).toBe('Consent withdrawal');
  });
});
