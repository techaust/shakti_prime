import type postgres from 'postgres';

/**
 * The marks a person sets by hand on a database, which say what its rows are
 * (docs/runs/phase7/production-only.md). Production is the only environment and has one database,
 * so its name cannot tell the time before the group uses it from the time after; these can.
 *
 * The pre-launch mark is the comment on the database itself. The owner sets it in the SQL editor on
 * the first day, and only a database that carries it takes made-up data or may be emptied. No copy
 * holds it, since `pg_dump` of schemas leaves the database's comment out. Nothing in this
 * repository writes it; `clean-start-repository.test.ts` reads every file for that.
 */
export const PRE_LAUNCH_MARK = 'shakti pre-launch: made-up data only';

/**
 * The mark of go-live has a place of its own, so the pre-launch mark set by mistake on a live
 * database does not take it away. Any words there but PostgreSQL's own count, and a copy carries
 * them, so a live database that was put back stays live.
 */
export const GO_LIVE_PLACE = 'the comment on the schema public';
const POSTGRES_OWN_COMMENT = 'standard public schema';

export interface DatabaseMarks {
  /** The database's comment as it stands, whatever it says. */
  database: string | null;
  live: boolean;
}

/** Reads both marks. An error is the caller's refusal: a mark that cannot be read is not there. */
export async function readDatabaseMarks(sql: postgres.ISql): Promise<DatabaseMarks> {
  const [row] = await sql<{ database: string | null; schema: string | null }[]>`
    select shobj_description(d.oid, 'pg_database') as database,
           (select obj_description(n.oid, 'pg_namespace') from pg_namespace n
             where n.nspname = 'public') as schema
      from pg_database d where d.datname = current_database()`;
  if (row === undefined) throw new Error("the database's marks cannot be read");
  return {
    database: row.database,
    live: row.schema !== null && row.schema !== POSTGRES_OWN_COMMENT,
  };
}

/** Whether the database says itself that it holds made-up data only: the exact mark, and not live. */
export function madeUpDataOnly(marks: DatabaseMarks): boolean {
  return !marks.live && marks.database === PRE_LAUNCH_MARK;
}
