import { describe, expect, it } from 'vitest';
import { blankMark, countBlanks } from './template-blanks';

describe('the blanks of a WhatsApp template’s message', () => {
  it('counts each numbered blank once, in any order', () => {
    expect(countBlanks('Welcome to Shakti.')).toBe(0);
    expect(countBlanks('Order {{1}} is confirmed. Total {{2}}.')).toBe(2);
    expect(countBlanks('{{2}} is due on {{ 3 }} for order {{1}}, so {{2}}.')).toBe(3);
    expect(countBlanks(Array.from({ length: 20 }, (_, i) => blankMark(i + 1)).join(' '))).toBe(20);
  });

  it('refuses blanks that are not numbered from 1 with none left out', () => {
    for (const message of [
      'Order {{2}}',
      'Order {{1}} and {{3}}',
      'Order {{0}}',
      'Hello {{name}}',
      'Order {{1}',
      'Order {{}}',
      Array.from({ length: 21 }, (_, i) => blankMark(i + 1)).join(' '),
    ]) {
      expect([message, countBlanks(message)]).toEqual([message, undefined]);
    }
  });
});
