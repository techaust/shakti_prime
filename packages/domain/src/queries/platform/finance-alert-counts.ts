import type { RequestContext } from '@shakti/db';
import { sql } from 'drizzle-orm';
import { z } from 'zod';

const Count = z.number().int().nonnegative();

/** What `app.finance_alert_counts()` answers: per company, counts, a code and seconds only. */
const Answer = z
  .object({
    companies: z.array(
      z
        .object({
          entityId: z.number().int().positive(),
          code: z.string(),
          waiting: Count,
          oldestWaitingSeconds: Count.nullable(),
        })
        .strict(),
    ),
  })
  .strict();

export type FinanceAlertCounts = z.infer<typeof Answer>;

/**
 * G5: the review queue's counts per company for the Phase 5 alerts (`finance.recon.queue_old`),
 * read as `system:workers` through `app.finance_alert_counts()` (`platform.jobs.check`), which
 * answers counts and company codes only (docs/runs/phase5/g5-phase5-exit.md point 8).
 */
export async function readFinanceAlertCounts(
  context: Pick<RequestContext, 'tx'>,
): Promise<FinanceAlertCounts> {
  const rows = (await context.tx.execute(
    sql`select app.finance_alert_counts() as counts`,
  )) as unknown as { counts: unknown }[];
  return Answer.parse(rows[0]?.counts);
}
