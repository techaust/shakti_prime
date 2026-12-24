import type postgres from 'postgres';
import { APP_SCHEMAS } from './app-schemas';

/**
 * The marks a person sets by hand on a database, which say what its rows are
 * (docs/runs/phase7/production-only.md). Production is the only environment and has one database,
 * so its name cannot tell the time before the group uses it from the time after; these can.
 *
 * The pre-launch mark is the comment on the database itself. The owner sets it in the SQL editor on
 * the first day, and only a database that carries it takes made-up data or may be emptied. No copy
 * puts it back: the archive carries it, but only `pg_restore --create` writes it, which no step here uses. Nothing in this
 * repository writes it, which a test in `tests/security` reads every file for.
 */
export const PRE_LAUNCH_MARK = 'shakti pre-launch: made-up data only';

/**
 * The mark of go-live has a place of its own, so the pre-launch mark set by mistake on a live
 * database does not take it away. Any words there but PostgreSQL's own count, and a copy carries
 * them, so a live database that was put back stays live. So that a slip of the owner's does not
 * undo it, words on any other of the app's schemas count too, and so do `shakti live` on anything.
 */
export const GO_LIVE_PLACE = 'the comment on the schema public';
/**
 * The words the owner writes there at go-live, for the go-live list. The reader does not ask for
 * them letter for letter: a mark meant to stop this tool must not fail over a slip of the pen.
 */
export const GO_LIVE_MARK = 'shakti live: the group works here';
/** What the clean start leaves in the same place: from then on nothing may empty this database. */
export const STARTED_FRESH = 'shakti: started fresh on ';
/** What PostgreSQL itself writes in the two places when it makes them. */
const POSTGRES_OWN = {
  database: 'default administrative connection database',
  schema: 'standard public schema',
};

export interface DatabaseMarks {
  /** The database's comment, whatever a person wrote there; null when nobody did. */
  database: string | null;
  live: boolean;
}

/** Reads both marks. An error is the caller's refusal: a mark that cannot be read is not there. */
export async function readDatabaseMarks(sql: postgres.ISql): Promise<DatabaseMarks> {
  const [row] = await sql<{ database: string | null; live: boolean }[]>`
    select shobj_description(d.oid, 'pg_database') as database,
           exists (select 1 from pg_namespace n
                    where n.nspname = any (${[...APP_SCHEMAS]})
                      and coalesce(obj_description(n.oid, 'pg_namespace'), ${POSTGRES_OWN.schema})
                          <> ${POSTGRES_OWN.schema})
             or exists (select 1 from pg_description t where t.description ilike '%shakti live%') as live
      from pg_database d where d.datname = current_database()`;
  if (row === undefined) throw new Error("the database's marks cannot be read");
  return {
    database: row.database === POSTGRES_OWN.database ? null : row.database,
    live: row.live,
  };
}

/** Whether the database says itself that it holds made-up data only: the exact mark, and not live. */
export function madeUpDataOnly(marks: DatabaseMarks): boolean {
  return !marks.live && marks.database === PRE_LAUNCH_MARK;
}
