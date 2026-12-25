import { commaWords, numberTyped } from './typed-number';

describe('a number typed on the phone', () => {
  it.each([
    ['7,5', undefined, 'Write 7.5, with a point.'],
    ['1,2', undefined, 'Write 1.2, with a point.'],
    ['1,200', 1200, undefined],
    ['12,34', undefined, 'Write 12.34, with a point.'],
    ['1,25,000', 125000, undefined],
    ['1,250,000', undefined, 'Write the number without commas.'],
    ['0,75', undefined, 'Write 0.75, with a point.'],
    ['0,750', undefined, 'Write 0.750, with a point.'],
    ['1.200,50', undefined, 'Write the number without commas.'],
    ['1,00,000.50', 100000.5, undefined],
    ['1,', undefined, 'Write the number without commas.'],
    ['-1,200', -1200, undefined],
    [' 12.5 ', 12.5, undefined],
    ['.5', 0.5, undefined],
    ['', undefined, undefined],
    ['ten', undefined, undefined],
  ])('%s', (typed, value, words) => {
    expect(numberTyped(typed)).toBe(value);
    expect(commaWords(typed)).toBe(words);
  });
});
