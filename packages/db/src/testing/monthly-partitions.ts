// The index re-exports this module; it is read only when a test calls it.
import { asMigrator } from './index';

/**
 * Makes the coming months' partitions on a database made in an earlier month, as pg_cron does on
 * one that is left running; one switched off that day lacks the newest month, and the first run of
 * each month would fail on it. A database made this month has them all from its migrations, which
 * a test then proves, so nothing is made there.
 */
export async function partitionsOfEarlierMonths(): Promise<void> {
  await asMigrator(async (m) => {
    const [made] = await m<{ earlier: boolean }[]>`
      select min(created_at) < date_trunc('month', now(), 'UTC') as earlier from principals`;
    if (made?.earlier !== true) return;
    await m`select app.ensure_audit_partitions(3), app.ensure_activity_partitions(3)`;
  });
}
