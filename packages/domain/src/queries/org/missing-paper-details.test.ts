import { describe, expect, it } from 'vitest';
import { missingPaperDetails, type PaperDetailsOf } from './missing-paper-details';

const complete: PaperDetailsOf = {
  addressLine1: 'Plot 12',
  addressLine2: null,
  city: 'Jaipur',
  pin: '302001',
  gstin: 'any number on record',
  bankDetailsSet: true,
};
const noAddress = { addressLine1: null, addressLine2: null, city: null, pin: null };

describe('missingPaperDetails', () => {
  it('finds nothing missing on a complete record', () => {
    expect(missingPaperDetails(complete)).toEqual([]);
  });

  it('names each missing detail alone', () => {
    expect(missingPaperDetails({ ...complete, ...noAddress })).toEqual(['address']);
    expect(missingPaperDetails({ ...complete, gstin: null })).toEqual(['gstin']);
    expect(missingPaperDetails({ ...complete, bankDetailsSet: false })).toEqual(['bank']);
  });

  it('names them all, always in the same order', () => {
    expect(missingPaperDetails({ ...noAddress, gstin: null, bankDetailsSet: false })).toEqual([
      'address',
      'gstin',
      'bank',
    ]);
  });

  it('takes any one part of an address as an address', () => {
    for (const part of ['addressLine1', 'addressLine2', 'city', 'pin'] as const) {
      expect(missingPaperDetails({ ...complete, ...noAddress, [part]: 'given' })).toEqual([]);
    }
  });
});
