import postgres from 'postgres';
import { connectionOptions } from './connection';
import { madeUpDataOnly, readDatabaseMarks } from './database-marks';

/** A database that does not say it takes made-up data, or could not be asked. */
export class NotForMadeUpData extends Error {
  override name = 'NotForMadeUpData';
}

/**
 * Refuses unless the database at this address says itself that it holds made-up data only: the
 * pre-launch mark letter for letter, and no mark of go-live. For the demo data, the stock audit's
 * rehearsal and the load test, before they write to a hosted database; no mark, another one, a
 * wrong address and a lost connection all refuse. Any login may read the marks.
 */
export async function assertMadeUpDataOnly(
  url: string,
  env: Readonly<Record<string, string | undefined>> = process.env,
): Promise<void> {
  let sql: postgres.Sql | undefined;
  let marked: boolean;
  try {
    sql = postgres(url, {
      ...connectionOptions(url, 'shakti-marks', env),
      max: 1,
      prepare: false,
      connect_timeout: 15,
      onnotice: () => undefined,
    });
    marked = madeUpDataOnly(await readDatabaseMarks(sql));
  } catch (error) {
    // The error's own words can quote the address.
    throw new NotForMadeUpData(
      'The database could not be asked whether it takes made-up data: check the address and the certificate.',
      { cause: error },
    );
  } finally {
    await sql?.end({ timeout: 5 }).catch(() => undefined);
  }
  if (!marked) {
    throw new NotForMadeUpData(
      'The database does not say that it holds made-up data only, or the group works in it already: made-up data never goes there.',
    );
  }
}
