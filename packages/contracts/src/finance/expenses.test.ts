import { describe, expect, it } from 'vitest';
import { SubmitExpenseClaimInput, UpdateExpenseClaimInput } from './expenses';

const claim = { id: '01990000-0000-7000-8000-00000000c1a1', entityId: 1 };
/** A spend as the field app sends it in `seen`, every fact its first version with `seen` knows. */
const spend = {
  id: '01990000-0000-7000-8000-00000000c1a2',
  category: 'fuel',
  spentOn: '2026-12-20',
  amount: '640.50',
  description: 'Diesel',
  receiptFileId: null,
  projectId: null,
};

describe('the spends a person saw', () => {
  // A phone keeps its version for weeks. A fact asked for since would refuse every change it made
  // on the road, so a new one is optional in `seen`: do not add it here.
  it('are taken from a phone that knows no fact added since', () => {
    const seen = { lines: [spend] };
    expect(SubmitExpenseClaimInput.safeParse({ ...claim, seen }).success).toBe(true);
    expect(UpdateExpenseClaimInput.safeParse({ ...claim, lines: [], seen }).success).toBe(true);
  });

  it('are said whole or not at all', () => {
    const rest = { ...spend, amount: undefined };
    expect(SubmitExpenseClaimInput.safeParse(claim).success).toBe(true);
    expect(SubmitExpenseClaimInput.safeParse({ ...claim, seen: { lines: [rest] } }).success).toBe(
      false,
    );
  });
});
