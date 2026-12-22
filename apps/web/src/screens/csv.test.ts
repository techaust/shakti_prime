import { describe, expect, it } from 'vitest';
import { csvField, csvText } from './csv';

describe('csvField', () => {
  it('lets a plain negative amount through as a number', () => {
    expect(csvField('-4000.00')).toBe('-4000.00');
    expect(csvField('-600')).toBe('-600');
    expect(csvField('4000.00')).toBe('4000.00');
  });

  it('still guards text that a spreadsheet would read as a formula', () => {
    for (const value of ['-1+1', '-cmd', '-4000.00+1', '-', '=SUM(A1)', '+1', '@x', '\tx']) {
      expect(csvField(value), value).toBe(`'${value}`);
    }
    expect(csvField('-2,3')).toBe(`"'-2,3"`);
  });

  it('quotes a comma, a quote or a line break', () => {
    expect(csvField('a,b')).toBe('"a,b"');
    expect(csvField('say "hi"')).toBe('"say ""hi"""');
    expect(csvField('a\nb')).toBe('"a\nb"');
  });
});

describe('csvText', () => {
  it('ends each line with CR LF', () => {
    expect(
      csvText([
        ['Margin', 'Total'],
        ['-4000.00', '-1+1'],
      ]),
    ).toBe("Margin,Total\r\n-4000.00,'-1+1\r\n");
  });
});
