// What the journey of a Sales Team Lead with a team in each of two companies
// (`e2e/team-lead-across.spec.ts`) and its seed (`e2e/setup/team-lead-across.ts`) agree on. No
// database code here, so the journey runs inside the Linux snapshot container too.
//
// The people and customers are this journey's own: no other journey signs in as them or changes a
// customer of theirs, and this one changes nothing, so its three projects share them. Every name is
// made up.

export const ACROSS_COMPANIES = {
  one: { entityId: 1, name: 'Shakti Supreme' },
  two: { entityId: 2, name: 'Shakti Motor Pumps' },
} as const;

/** Leads `callers.one`'s team in the first company and `callers.two`'s in the second. */
export const ACROSS_LEAD = { key: 'acrossLead', name: 'Sunita Shekhawat' } as const;

export const ACROSS_CALLERS = {
  one: { key: 'acrossCallerOne', name: 'Lokesh Jangid' },
  two: { key: 'acrossCallerTwo', name: 'Manju Kanwar' },
} as const;

/** The customers: more than one page of the list, whose names sort after other journeys'. */
export const ACROSS_CUSTOMERS = 60;

export function acrossCustomer(n: number): string {
  return `Yuvraj farm ${String(n).padStart(2, '0')}`;
}

/**
 * Every eighth customer is the first company's caller's, so both companies are on each page of the
 * list; the others are the second's, more than one page of her queue.
 */
export function acrossCompanyOf(n: number): keyof typeof ACROSS_CALLERS {
  return n % 8 === 1 ? 'one' : 'two';
}

/** The first company's customer who is with the second as well, looked after there by its caller. */
export const ACROSS_SHARED = 25;

/** The first company's two pairs of possible duplicates: one the lead may merge, one a manager's. */
export const ACROSS_PAIRS = { theirs: [1, 9], managers: [17, ACROSS_SHARED] } as const;
