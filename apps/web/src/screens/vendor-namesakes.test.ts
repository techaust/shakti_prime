import { newId } from '@shakti/contracts';
import { describe, expect, it } from 'vitest';
import { lookUpFirst, namesakeWords } from './vendor-namesakes';

describe('a vendor told apart from others of its name', () => {
  it('says its town and its GSTIN when they are recorded', () => {
    const gstin = (g: string) => `GSTIN ${g}`;
    const vendor = {
      id: newId(),
      name: 'Balaji Pipes',
      city: 'Ajmer',
      gstin: '08ABCDE1234F1Z5',
      archived: false,
    };
    expect(namesakeWords(vendor, gstin)).toBe('Balaji Pipes, Ajmer, GSTIN 08ABCDE1234F1Z5');
    expect(namesakeWords({ ...vendor, city: null }, gstin)).toBe(
      'Balaji Pipes, GSTIN 08ABCDE1234F1Z5',
    );
    expect(namesakeWords({ ...vendor, city: null, gstin: null }, gstin)).toBe('Balaji Pipes');
  });
});

describe('a new vendor looked up by name before it is added', () => {
  it('is looked up without a GSTIN, and again when the name is not the one that was shown', () => {
    expect(lookUpFirst('Balaji Pipes', undefined, undefined)).toBe(true);
    expect(lookUpFirst('Balaji Pipes', undefined, 'Balaji Pipe')).toBe(true);
    expect(lookUpFirst('Balaji Pipes', undefined, 'Balaji Pipes')).toBe(false);
    expect(lookUpFirst('Balaji Pipes', '08ABCDE1234F1Z5', undefined)).toBe(false);
    expect(lookUpFirst('B', undefined, undefined)).toBe(false);
  });
});
