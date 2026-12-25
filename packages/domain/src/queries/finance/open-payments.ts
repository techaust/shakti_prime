import { sql, type SQL } from 'drizzle-orm';

/**
 * A payment still waiting for money, over the milestones' alias `m`: due or part paid with
 * something left to pay (docs/03-roadmap-appendix/phase5.md §7.2). The ageing view, the list of
 * payments due and a customer's own page ask this one rule, so their sums are the same.
 */
export const OPEN_PAYMENT: SQL = sql`m.state in ('due', 'part_paid')
         and m.amount - m.paid_amount > 0
         and m.due_on is not null`;
