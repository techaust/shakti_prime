import { describe, expect, it } from 'vitest';
import { assertSameCommit, ownCommit } from './commit';

const [sha, other] = ['a'.repeat(40), 'b'.repeat(40)];
const compared = (own: { sha: string; changed: boolean }, served: string | null) => () => {
  assertSameCommit(own, served, 'hosted');
};

describe('assertSameCommit', () => {
  it('takes the commit the hosted site runs, unchanged, and nothing else', () => {
    expect(compared({ sha, changed: false }, sha)).not.toThrow();
    for (const [own, served] of [
      [{ sha, changed: false }, other],
      [{ sha, changed: false }, null],
      [{ sha, changed: true }, sha],
    ] as const) {
      expect(compared(own, served)).toThrow('does not run from the commit');
    }
  });

  it('compares a site of this computer only when it names a commit', () => {
    assertSameCommit({ sha, changed: true }, null, 'local');
    expect(() => {
      assertSameCommit({ sha, changed: false }, other, 'local');
    }).toThrow('does not run from the commit');
  });
});

describe('ownCommit', () => {
  it('reads this folder’s own', async () => {
    expect((await ownCommit()).sha).toMatch(/^[0-9a-f]{40}$/);
  });
});
