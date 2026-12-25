// The index re-exports this module; it is read only when a test calls it.
import { asMigrator } from './index';

/**
 * The database's own time, which stamps most rows a test makes. A test that reads rows back by
 * their day or month in India takes both from here once, beside making them: the machine's clock
 * asked at a second moment stands on the other side of a midnight now and then.
 */
export async function databaseNow(): Promise<Date> {
  const [row] = await asMigrator((m) => m<{ at: Date }[]>`select now() as at`);
  if (row === undefined) throw new Error('the database gave no time');
  return row.at;
}
