import { createHash } from 'node:crypto';
import type { ShownClaims } from '@shakti/contracts';
import { moneyFromPaise, toPaise } from '../money/paise';

/** A claim as a payment counts it: which one, and its sum. */
export interface CountedClaim {
  readonly id: string;
  readonly total: string;
}

const LETTERS = 'abcdefghijklmnop';

/**
 * Some claims in one short name: a plain digest of each claim's id with its sum, whatever order
 * they come in. Pay a month, the file downloaded from it and `finance.expense.reimburse` all take
 * it from here, so the same name says the same claims at the same sums. No secret, no right. It is
 * written in letters alone (a digest's hexadecimal digits as a to p), so no part of it is ever
 * taken for a person's identity number and masked.
 */
export function claimsFingerprint(claims: readonly CountedClaim[]): string {
  const lines = claims.map((c) => `${c.id} ${moneyFromPaise(toPaise(c.total))}`).sort();
  const digest = createHash('sha256').update(lines.join('\n')).digest('hex').slice(0, 12);
  return [...digest].map((digit) => LETTERS.charAt(parseInt(digit, 16))).join('');
}

/** Claims as a person is shown them: how many, what they come to, and their fingerprint. */
export function countedClaims(claims: readonly CountedClaim[]): ShownClaims {
  return {
    fingerprint: claimsFingerprint(claims),
    claimCount: claims.length,
    total: moneyFromPaise(claims.reduce((sum, c) => sum + toPaise(c.total), 0n)),
  };
}

/** Whether the claims are the ones shown, all three told apart: the name, the count and the sum. */
export function sameClaims(shown: ShownClaims, now: ShownClaims): boolean {
  return (
    shown.fingerprint === now.fingerprint &&
    shown.claimCount === now.claimCount &&
    toPaise(shown.total) === toPaise(now.total)
  );
}
