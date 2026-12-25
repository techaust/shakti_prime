import { ClaimsFingerprintSchema } from '@shakti/contracts';
import { describe, expect, it } from 'vitest';
import { claimsFingerprint, countedClaims, sameClaims } from './claims-fingerprint';

// The mark a month's claims are known by between the page, the file and the payment
// (docs/runs/phase7/vs-money.md, the review's finding 1). Ids and sums are made up.

const A = { id: '019a0000-0000-7000-8000-000000000001', total: '5000.50' };
const B = { id: '019a0000-0000-7000-8000-000000000002', total: '1234.25' };

describe('claimsFingerprint', () => {
  it('is the same for the same claims, however they are ordered', () => {
    expect(claimsFingerprint([A, B])).toBe(claimsFingerprint([B, A]));
    expect(ClaimsFingerprintSchema.safeParse(claimsFingerprint([A, B])).success).toBe(true);
    expect(ClaimsFingerprintSchema.safeParse(claimsFingerprint([])).success).toBe(true);
  });

  it('is another for a claim more, a claim less, another sum, and sums that changed places', () => {
    const all = [
      [A, B],
      [A],
      [B],
      [],
      [{ ...A, total: '5000.51' }, B],
      [
        { ...A, total: B.total },
        { ...B, total: A.total },
      ],
    ].map(claimsFingerprint);
    expect(new Set(all).size).toBe(all.length);
  });
});

describe('sameClaims', () => {
  it('wants the fingerprint, the count and the sum', () => {
    const found = countedClaims([A, B]);
    expect(found).toMatchObject({ claimCount: 2, total: '6234.75' });
    expect(sameClaims(found, countedClaims([B, A]))).toBe(true);
    expect(sameClaims({ ...found, claimCount: 1 }, found)).toBe(false);
    expect(sameClaims({ ...found, total: '6234.74' }, found)).toBe(false);
    expect(sameClaims({ ...found, fingerprint: claimsFingerprint([A]) }, found)).toBe(false);
  });
});
