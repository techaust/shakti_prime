import { describe, expect, it } from 'vitest';
import {
  afterStart,
  containsPattern,
  dispatchNumber,
  matchesBySimilarity,
  numberText,
  phoneDigits,
  phoneStarts,
  reversedDigits,
  startsWithPattern,
} from './search-text';

describe('startsWithPattern', () => {
  it('finds the text at the start, with typed wildcards literal', () => {
    expect(startsWithPattern('Ram')).toBe('Ram%');
    expect(startsWithPattern('50%')).toBe('50\\%%');
    expect(startsWithPattern('a_b')).toBe('a\\_b%');
  });
});

describe('matchesBySimilarity', () => {
  it('matches names of three characters or more by spelling similarity', () => {
    expect(matchesBySimilarity('Rmesh')).toBe(true);
    expect(matchesBySimilarity('Ram')).toBe(true);
  });

  it('keeps shorter text and phone digits to the exact match', () => {
    expect(matchesBySimilarity('Ra')).toBe(false);
    expect(matchesBySimilarity(' Ra ')).toBe(false);
    expect(matchesBySimilarity('98765')).toBe(false);
    expect(matchesBySimilarity('+91 98765 43210')).toBe(false);
  });
});

describe('containsPattern', () => {
  it('finds the text anywhere', () => {
    expect(containsPattern('Nashik')).toBe('%Nashik%');
  });

  it('keeps typed wildcards and the escape character literal', () => {
    expect(containsPattern('50%')).toBe('%50\\%%');
    expect(containsPattern('a_b')).toBe('%a\\_b%');
    expect(containsPattern('a\\b')).toBe('%a\\\\b%');
  });
});

describe('phoneDigits', () => {
  it('reads the digits of a number however it is written', () => {
    expect(phoneDigits('43210')).toBe('43210');
    expect(phoneDigits('+91 98765 43210')).toBe('919876543210');
    expect(phoneDigits('98765-43210')).toBe('9876543210');
    expect(phoneDigits('(0253) 2345')).toBe('02532345');
  });

  it('leaves out the noughts a whole number is dialled with (P1)', () => {
    for (const dialled of [
      '09876540053',
      '0 98765 40053',
      '098765-40053',
      '98765.40053',
      '9876540053',
    ]) {
      expect(phoneDigits(dialled), dialled).toBe('9876540053');
    }
    for (const coded of ['0091 9876540053', '00919876540053', '091 98765 40053', '91 9876540053']) {
      expect(phoneDigits(coded), coded).toBe('919876540053');
    }
    // A piece of a number keeps its noughts: they may be the number's own.
    expect(phoneDigits('0053')).toBe('0053');
    expect(phoneDigits('040053')).toBe('040053');
  });

  it('treats any other text as a name', () => {
    expect(phoneDigits('Ramesh')).toBeUndefined();
    expect(phoneDigits('Ward 12')).toBeUndefined();
    expect(phoneDigits('7')).toBeUndefined();
    expect(phoneDigits('1234567890123456')).toBeUndefined();
  });
});

describe('phoneStarts (P1)', () => {
  it('reads the first digits of a number, five or more, however they are written', () => {
    for (const first of ['98765', '98 765', '098765', '+91 98765', '0091 98765']) {
      expect(phoneStarts(first), first).toEqual(['+9198765']);
    }
    expect(phoneStarts('987654005')).toEqual(['+91987654005']);
    // The country's code, or a number that begins with 91.
    expect(phoneStarts('9198765')).toEqual(['+9198765', '+919198765']);
  });

  it('is none for fewer digits, a whole number, another country or a name', () => {
    for (const text of [
      '9876',
      '0987',
      '+91 9876',
      '9876540053',
      '09876540053',
      '+1 55512',
      'hem',
    ]) {
      expect(phoneStarts(text), text).toEqual([]);
    }
  });

  it('ends its range at the first number that begins otherwise', () => {
    expect(afterStart('+9198765')).toBe('+9198766');
    expect(afterStart('+9199999')).toBe('+9200000');
  });
});

describe('numberText (P4)', () => {
  it('reads a number without its signs, or with others, as it was given', () => {
    const order = 'ASH/SO/2026-27/0001';
    for (const typed of [
      order,
      'ASH SO 2026-27 0001',
      'ASH-SO-2026-27-0001',
      'ash so 2026 27 0001',
      'ASHSO2026270001',
      'order ASH-SO-2026-27-0001',
    ]) {
      expect(numberText(typed, 'sales_order'), typed).toBe(order);
    }
    expect(numberText('RCREFQ2026270012', 'quote')).toBe('RCREF/Q/2026-27/0012');
    expect(numberText('jrn po 2026-27 0101', 'purchase_order')).toBe('JRN/PO/2026-27/0101');
    expect(numberText('ASHPRJ2026270011', 'project')).toBe('ASH/PRJ/2026-27/0011');
    expect(numberText('ASH-DC-2026-27-0009', 'challan')).toBe('ASH/DC/2026-27/0009');
  });

  it('reads a piece of a number the same way', () => {
    expect(numberText('2026 27', 'sales_order')).toBe('2026-27');
    expect(numberText('ash so 2026', 'sales_order')).toBe('ASH/SO/2026');
    expect(numberText('27-0001', 'sales_order')).toBe('27/0001');
    expect(numberText('26-27-0001', 'sales_order')).toBe('26-27/0001');
    expect(numberText('0001', 'sales_order')).toBe('0001');
    expect(numberText('/SO/', 'sales_order')).toBe('/SO/');
    expect(numberText('ASH/SO/1', 'sales_order')).toBe('ASH/SO/1');
  });

  it('takes the word people put before it, and then a serial with no noughts', () => {
    for (const typed of ['order 1', 'Order no 1', 'order #1', 'bill 0001', 'so 1', 'SO0001']) {
      expect(numberText(typed, 'sales_order'), typed).toBe('0001');
    }
    expect(numberText('quote 0001', 'quote')).toBe('0001');
    expect(numberText('PO 0101', 'purchase_order')).toBe('0101');
    expect(numberText('purchase order 101', 'purchase_order')).toBe('0101');
    expect(numberText('project 0011', 'project')).toBe('0011');
    expect(numberText('ash so 1', 'sales_order')).toBe('0001');
  });

  it('leaves the number of another kind of record, a name and a phone as they were typed', () => {
    for (const typed of [
      'ASH SO 2026-27 0001',
      'quote 0001',
      'Ward 12',
      'Kisan Pumps',
      '9876540053',
    ]) {
      expect(numberText(typed, 'purchase_order'), typed).toBe(typed);
    }
    expect(numberText('Project Kisan 12', 'project')).toBe('Project Kisan 12');
  });
});

describe('reversedDigits', () => {
  it('turns the last digits of a phone into the start of the stored reversed number', () => {
    expect(reversedDigits('43210')).toBe('01234');
    expect(reversedDigits('')).toBe('');
  });
});

describe('dispatchNumber', () => {
  it('reads the number bare or as the screens name a dispatch', () => {
    expect(dispatchNumber('12')).toBe(12);
    expect(dispatchNumber('Dispatch 12')).toBe(12);
    expect(dispatchNumber('dispatch no 12')).toBe(12);
    expect(dispatchNumber('delivery 12')).toBe(12);
    expect(dispatchNumber(' dispatch12 ')).toBe(12);
    expect(dispatchNumber('999999999')).toBe(999_999_999);
  });

  it('is no number for any other text, or for one longer than a dispatch can have', () => {
    expect(dispatchNumber('Ward 12')).toBeUndefined();
    expect(dispatchNumber('Dispatch')).toBeUndefined();
    expect(dispatchNumber('12/3')).toBeUndefined();
    expect(dispatchNumber('9876543210')).toBeUndefined();
  });
});
