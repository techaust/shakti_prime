// The two dealers of RCREF that `e2e/dealer-credit.spec.ts` pictures, which the seed writes
// (`e2e/setup/dealer-credit.ts`): a company whose dealers and orders no other journey reads. Kept
// apart from the seed, which reaches the database, so the journey imports none of it. Every value
// here is a test value for this journey alone.
export const DEALER_CREDIT_JOURNEY = {
  company: { entityId: 4, name: 'RCREF' },
  /** Owes more than the limit, and an order waits for it. */
  held: {
    accountId: '01990000-0000-7000-8000-0000e2d10101',
    name: 'Journey pump traders',
    creditLimit: '100000.00',
    creditDays: 30,
    outstanding: '112500.00',
    order: {
      id: '01990000-0000-7000-8000-0000e2d10102',
      soNo: 'JRN/SO/2098-99/D001',
      total: '24000.00',
      heldAt: '2026-10-01T06:30:00.000Z',
    },
  },
  /** Owes, and nobody has set a limit. */
  noLimit: {
    accountId: '01990000-0000-7000-8000-0000e2d10201',
    name: 'Journey solar stores',
    outstanding: '18000.00',
  },
  asOf: '2026-09-30',
} as const;
