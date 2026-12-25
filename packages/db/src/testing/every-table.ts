import { asMigrator } from './index';

/**
 * A mark of each table that holds what it holds, by its name: taken before and after, it shows a
 * write anywhere, whichever table it went to. Read past row security, by a test that runs alone on
 * the database.
 */
export const everyTable = (): Promise<Record<string, string>> =>
  asMigrator(async (m) => {
    const tables = await m<{ name: string }[]>`
      select format('%I.%I', n.nspname, c.relname) as name
      from pg_class c join pg_namespace n on n.oid = c.relnamespace
      where c.relkind = 'r' and n.nspname !~ '^(pg_|information_schema)'
        and has_table_privilege(c.oid, 'select') and has_schema_privilege(n.oid, 'usage')`;
    const marks: Record<string, string> = {};
    for (const { name } of tables) {
      const [row] = await m.unsafe<{ mark: string | null }[]>(
        `select md5(string_agg(h, '' order by h)) as mark
         from (select md5(t::text) as h from ${name} t) rows`,
      );
      marks[name] = row?.mark ?? 'empty';
    }
    return marks;
  });
