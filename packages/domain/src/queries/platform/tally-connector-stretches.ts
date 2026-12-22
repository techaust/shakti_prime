import type { RequestContext } from '@shakti/db';
import { sql } from 'drizzle-orm';
import { z } from 'zod';

/** One live connector as `app.tally_connector_alerts()` answers G5's columns: counts and codes only. */
const Row = z
  .object({
    connector_id: z.string(),
    queue_depth: z.number().int().nonnegative().nullable(),
    companies: z.array(z.object({ code: z.string(), wentBack: z.boolean() }).strict()),
  })
  .strict();

export interface TallyConnectorStretch {
  connectorId: string;
  /** The outbox depth its last heartbeat reported; null before its first. */
  queueDepth: number | null;
  /** Its mapped companies' codes, each with whether Tally's counter went back (`tally_behind_bos`). */
  companies: { code: string; wentBack: boolean }[];
}

/**
 * G5: what the Phase 5 alerts read of each live connector (`tally.connector.backlog` and
 * `tally.connector.went_back`, docs/runs/phase5/g5-phase5-exit.md point 8 and question a), as
 * `system:workers` through `app.tally_connector_alerts()` (`platform.jobs.check`): the outbox depth
 * and the codes of its companies, never a Tally company's name. TC2's `readTallyConnectorAlerts()`
 * reads the same function's heartbeat and held-row columns for its own alerts.
 */
export async function readTallyConnectorStretches(
  context: Pick<RequestContext, 'tx'>,
): Promise<TallyConnectorStretch[]> {
  const rows = (await context.tx.execute(
    sql`select connector_id, queue_depth, companies from app.tally_connector_alerts()`,
  )) as unknown as unknown[];
  return rows.map((raw) => {
    const r = Row.parse(raw);
    return { connectorId: r.connector_id, queueDepth: r.queue_depth, companies: r.companies };
  });
}
