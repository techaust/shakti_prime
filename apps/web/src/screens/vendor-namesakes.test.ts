import { newId } from '@shakti/contracts';
import { describe, expect, it } from 'vitest';
import { namesakeWords } from './vendor-namesakes';

describe('a vendor told apart from others of its name', () => {
  it('says its town and its GSTIN when they are recorded', () => {
    const gstin = (g: string) => `GSTIN ${g}`;
    const vendor = { id: newId(), name: 'Balaji Pipes', city: 'Ajmer', gstin: '08ABCDE1234F1Z5' };
    expect(namesakeWords(vendor, gstin)).toBe('Balaji Pipes, Ajmer, GSTIN 08ABCDE1234F1Z5');
    expect(namesakeWords({ ...vendor, city: null }, gstin)).toBe(
      'Balaji Pipes, GSTIN 08ABCDE1234F1Z5',
    );
    expect(namesakeWords({ ...vendor, city: null, gstin: null }, gstin)).toBe('Balaji Pipes');
  });
});
