import postgres from 'postgres';
import { connectionOptions } from './connection';
import { madeUpDataOnly, readDatabaseMarks, type DatabaseMarks } from './database-marks';

/** A database that does not say it takes made-up data, or could not be asked. */
export class NotForMadeUpData extends Error {
  override name = 'NotForMadeUpData';
}

type Environment = Readonly<Record<string, string | undefined>>;

/** The marks of the database at this address; one that cannot be asked is a refusal. */
async function marksAt(url: string, env: Environment): Promise<DatabaseMarks> {
  let sql: postgres.Sql | undefined;
  try {
    sql = postgres(url, {
      ...connectionOptions(url, 'shakti-marks', env),
      max: 1,
      prepare: false,
      connect_timeout: 15,
      onnotice: () => undefined,
    });
    return await readDatabaseMarks(sql);
  } catch (error) {
    // The error's own words can quote the address.
    throw new NotForMadeUpData(
      'The database could not be asked whether it takes made-up data: check the address and the certificate.',
      { cause: error },
    );
  } finally {
    await sql?.end({ timeout: 5 }).catch(() => undefined);
  }
}

/**
 * Refuses unless the database at this address says itself that it holds made-up data only: the
 * pre-launch mark letter for letter, and no mark of go-live. For the demo data, the stock audit's
 * rehearsal and the load test, before they write to a hosted database; no mark, another one, a
 * wrong address and a lost connection all refuse. Any login may read the marks.
 */
export async function assertMadeUpDataOnly(
  url: string,
  env: Environment = process.env,
): Promise<void> {
  if (!madeUpDataOnly(await marksAt(url, env))) {
    throw new NotForMadeUpData(
      'The database does not say that it holds made-up data only, or the group works in it already: made-up data never goes there.',
    );
  }
}

/**
 * Refuses when the database at this address carries the mark of go-live, or the clean start's note,
 * or cannot be asked. For a database at an address of this machine, which needs no pre-launch mark:
 * the address may be the end of a tunnel to production, or a copy of production on this computer.
 */
export async function assertGroupNotStarted(
  url: string,
  env: Environment = process.env,
): Promise<void> {
  if ((await marksAt(url, env)).live) {
    throw new NotForMadeUpData(
      'The database at this address of this computer says that the group works in it, so it is production or a copy of it: made-up data never goes there.',
    );
  }
}
