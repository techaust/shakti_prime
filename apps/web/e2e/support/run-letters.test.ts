import { isAadhaarNumber } from '@shakti/contracts/masking';
import { describe, expect, it } from 'vitest';
import { runLetters } from './run-letters';

const digitsOf = (text: string) => text.replace(/\D/g, '');

describe('runLetters', () => {
  it('writes each digit as a letter, so runs stay apart and add no digit', () => {
    expect(runLetters('666453')).toBe('GGGEFD');
    expect(runLetters('0123456789')).toBe('ABCDEFGHIJ');
    expect(runLetters('890024')).not.toBe(runLetters('890025'));
  });

  it('keeps a Tally company name with its year under the twelve digits of an Aadhaar number', () => {
    // The runs of the failed journeys (CI on 29-11, the repeat runs on 30-11): the run's digits
    // beside the year's made a valid Aadhaar number, which the command stored masked.
    for (const run of ['890024', '666453', '704111']) {
      expect(isAadhaarNumber(digitsOf(`RCREF ${run} 2026-27`)), run).toBe(true);
      expect(digitsOf(`RCREF ${runLetters(run)} 2026-27`), run).toBe('202627');
    }
  });
});
