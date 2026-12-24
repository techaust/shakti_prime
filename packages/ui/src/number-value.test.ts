import { describe, expect, it } from 'vitest';
import { boxText, commaProblem, typedNumber, typedValue, withoutCommas } from './number-value';

/** What is typed, the number it is (undefined where it is none), and how it is asked for again. */
const TYPED: readonly (readonly [string, number | undefined, { withPoint?: string } | undefined])[] =
  [
    // Commas that group thousands, as people here write them.
    ['1,200', 1200, undefined],
    ['12,500', 12500, undefined],
    ['1,25,000', 125000, undefined],
    ['12,34,56,789', 123456789, undefined],
    ['1,200.5', 1200.5, undefined],
    ['-1,200', -1200, undefined],
    [' 1,200 ', 1200, undefined],
    // One comma that can only have been meant for a point.
    ['1,2', undefined, { withPoint: '1.2' }],
    ['1,5', undefined, { withPoint: '1.5' }],
    ['12,5', undefined, { withPoint: '12.5' }],
    ['12,50', undefined, { withPoint: '12.50' }],
    [',5', undefined, { withPoint: '0.5' }],
    ['0,125', undefined, { withPoint: '0.125' }],
    ['-1,5', undefined, { withPoint: '-1.5' }],
    // Commas nobody can tell the meaning of.
    ['1,20,00', undefined, {}],
    ['1,2,3', undefined, {}],
    ['1.200,5', undefined, {}],
    ['1,2000', undefined, {}],
    ['1234,500', undefined, {}],
    ['123,456', undefined, {}],
    ['1,,200', undefined, {}],
    ['1,', undefined, {}],
    // No number, and not for a comma.
    ['five, or six', undefined, undefined],
    ['12.5', 12.5, undefined],
    ['1 200', undefined, undefined],
    [',', undefined, undefined],
  ];

describe('a comma in a typed number', () => {
  it.each(TYPED)('%s', (text, value, problem) => {
    expect(typedNumber(text)).toBe(value);
    expect(commaProblem(text)).toEqual(problem);
  });

  it('takes the commas out for a caller that keeps the digits as they were typed', () => {
    expect(withoutCommas(' 1,25,000.50 ')).toBe('125000.50');
    expect(withoutCommas('0012')).toBe('0012');
    expect(withoutCommas('1,2')).toBeUndefined();
    // Whether the rest is a number is the caller's to say.
    expect(withoutCommas('ten')).toBe('ten');
  });

  it('knows an amount pasted with its rupee sign, which only a money box takes', () => {
    expect(typedNumber('₹ 1,25,000')).toBeUndefined();
    expect(commaProblem('₹ 1,25,000')).toBeUndefined();
    expect(commaProblem('₹ 1,5')).toEqual({ withPoint: '1.5' });
  });

  it('leaves what a person is still typing in the box, and hands over no number meanwhile', () => {
    // On the way to 1,25,000.
    const steps: [string, number | null][] = [
      ['1', 1],
      ['1,', null],
      ['1,2', null],
      ['1,25', null],
      ['1,25,', null],
      ['1,25,0', null],
      ['1,25,00', null],
      ['1,25,000', 125000],
    ];
    for (const [text, value] of steps) {
      expect(typedValue(text), text).toBe(value);
      expect(boxText(text, value), text).toBe(text);
    }
  });
});
