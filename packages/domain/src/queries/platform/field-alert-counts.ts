import type { RequestContext } from '@shakti/db';
import { sql } from 'drizzle-orm';
import { z } from 'zod';
import { WORKSHOP_DEFAULTS } from '../../workshop-defaults';

const Count = z.number().int().nonnegative();

/** What `app.field_alert_counts()` answers: ids, codes, counts and ages only. */
const Answer = z
  .object({
    phones: z.array(
      z
        .object({
          id: z.uuid(),
          failures: Count,
          failingSeconds: Count.nullable(),
          syncedSecondsAgo: Count.nullable(),
          photosWaiting: Count.nullable(),
          oldestPhotoMinutes: Count.nullable(),
          commandsWaiting: Count.nullable(),
        })
        .strict(),
    ),
    uploads: z.array(
      z
        .object({
          entityId: z.number().int().positive(),
          code: z.string(),
          stuck: Count,
          abandoned: Count,
          oldestHours: Count,
        })
        .strict(),
    ),
    reminders: z.array(
      z
        .object({
          entityId: z.number().int().positive(),
          code: z.string(),
          visits: Count,
          cmc: Count,
        })
        .strict(),
    ),
  })
  .strict();

/** The database's part of the Phase 4 alerts (docs/runs/phase4/g4-phase4-exit.md point 3). */
export type FieldAlertCounts = z.output<typeof Answer>;

/**
 * The counts the hourly jobs check raises the Phase 4 alerts on, through
 * `app.field_alert_counts()`, which only the workers principal may call (`platform.jobs.check:all`,
 * ADR 0020): each signed-in phone that failed a sync call since its last answered one or reported
 * photos waiting, by its row id; per company, the field photos stuck in their checks or abandoned;
 * and, given when the daily reminders run last finished, per company the visits it left with no
 * reminder (an opted-out customer aside) and the CMC years it did not remind. Nothing in it names
 * a person, a customer, a place or a file.
 */
export function readFieldAlertCounts(remindersRunAt: Date | null) {
  return async function fieldAlertCounts(
    context: Pick<RequestContext, 'tx'>,
  ): Promise<FieldAlertCounts> {
    const rows = (await context.tx.execute(sql`
      select app.field_alert_counts(
               ${remindersRunAt === null ? null : remindersRunAt.toISOString()}::timestamptz,
               ${WORKSHOP_DEFAULTS.projects.handover.cmc.reminderDaysBefore}::int) as counts`)) as unknown as {
      counts: unknown;
    }[];
    return Answer.parse(rows[0]?.counts);
  };
}
