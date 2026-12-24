import type postgres from 'postgres';

// Everything that stands in a database, as sorted lines a test can compare: its structure, rights,
// policies, functions, comments, sequences, extensions, default privileges, publications, jobs, the
// logins and the rows. By name, never by number, so two databases made apart compare. Supabase's own
// schemas are in it too as far as somebody may read them, since the app adds policies there.

/** `exact` for the same database twice; `dateless` leaves out times, which no two databases share. */
export type RowsAs = 'exact' | 'dateless';

const ACL = (column: string, kind: string, owner: string) =>
  `(select string_agg(a::text, ' ' order by a::text)
      from unnest(coalesce(${column}, acldefault('${kind}', ${owner}))) a)`;

/** Each part of the snapshot: one text column, `line`. An extension's own objects are left out. */
const PARTS: Record<string, string> = {
  schema: `select concat_ws(' | ', n.nspname, n.nspowner::regrole, ${ACL('n.nspacl', 'n', 'n.nspowner')},
      obj_description(n.oid, 'pg_namespace')) as line
    from pg_namespace n where n.nspname !~ '^pg_(toast|temp)'`,
  relation: `select concat_ws(' | ', r.name, c.relkind, c.relowner::regrole, c.relpersistence,
      c.relrowsecurity, c.relforcerowsecurity, c.reloptions, pg_get_expr(c.relpartbound, c.oid),
      (select string_agg(a::text, ' ' order by a::text) from unnest(coalesce(c.relacl,
        acldefault(case when c.relkind = 'S' then 's'::"char" else 'r'::"char" end, c.relowner))) a),
      obj_description(c.oid, 'pg_class'),
      case when c.relkind in ('v', 'm') then pg_get_viewdef(c.oid) end) as line
    from pg_class c join standing r on r.oid = c.oid`,
  column: `select concat_ws(' | ', r.name, a.attname, format_type(a.atttypid, a.atttypmod), a.attnotnull,
      a.attidentity, a.attgenerated, coalesce(pg_get_expr(d.adbin, d.adrelid), 'no default'),
      a.attcollation::regcollation, a.attacl, col_description(a.attrelid, a.attnum),
      row_number() over (partition by a.attrelid order by a.attnum)) as line
    from pg_attribute a join standing r on r.oid = a.attrelid
    left join pg_attrdef d on d.adrelid = a.attrelid and d.adnum = a.attnum
    where a.attnum > 0 and not a.attisdropped`,
  constraint: `select concat_ws(' | ', r.name, c.conname, c.convalidated, pg_get_constraintdef(c.oid)) as line
    from pg_constraint c join standing r on r.oid = c.conrelid
    -- A foreign key's own part for one partition goes with it, under a name PostgreSQL makes up.
    where c.conparentid = 0`,
  index: `select concat_ws(' | ', r.name, i.indisvalid, pg_get_indexdef(i.indexrelid)) as line
    from pg_index i join standing r on r.oid = i.indrelid`,
  trigger: `select concat_ws(' | ', r.name, t.tgenabled, pg_get_triggerdef(t.oid)) as line
    from pg_trigger t join standing r on r.oid = t.tgrelid where not t.tgisinternal`,
  policy: `select concat_ws(' | ', schemaname, tablename, policyname, permissive, roles, cmd, qual, with_check) as line
    from pg_policies`,
  function: `select concat_ws(' | ', p.oid::regprocedure, p.proowner::regrole, ${ACL('p.proacl', 'f', 'p.proowner')},
      obj_description(p.oid, 'pg_proc'),
      case when p.prokind in ('f', 'p') then pg_get_functiondef(p.oid) end) as line
    from pg_proc p where p.pronamespace in (select oid from app)
      and not exists (select 1 from pg_depend d where d.classid = 'pg_proc'::regclass
                         and d.objid = p.oid and d.deptype = 'e')`,
  type: `select concat_ws(' | ', t.oid::regtype, t.typtype, t.typowner::regrole, ${ACL('t.typacl', 'T', 't.typowner')},
      (select string_agg(e.enumlabel, ',' order by e.enumsortorder) from pg_enum e where e.enumtypid = t.oid)) as line
    from pg_type t where t.typnamespace in (select oid from app) and t.typelem = 0 and (t.typrelid = 0
        or exists (select 1 from pg_class c where c.oid = t.typrelid and c.relkind = 'c'))
      and not exists (select 1 from pg_depend d where d.classid = 'pg_type'::regclass
                         and d.objid = t.oid and d.deptype = 'e')`,
  sequence: `select concat_ws(' | ', schemaname, sequencename, data_type, start_value, min_value,
      max_value, increment_by, cycle, cache_size, last_value) as line
    from pg_sequences where schemaname in (select nspname from app)`,
  'default privilege': `select concat_ws(' | ', d.defaclrole::regrole, n.nspname, d.defaclobjtype,
      (select string_agg(a::text, ' ' order by a::text) from unnest(d.defaclacl) a)) as line
    from pg_default_acl d left join pg_namespace n on n.oid = d.defaclnamespace`,
  publication: `select concat_ws(' | ', p.pubname, p.pubowner::regrole, p.puballtables, p.pubinsert, p.pubupdate,
      p.pubdelete, t.schemaname, t.tablename) as line
    from pg_publication p left join pg_publication_tables t on t.pubname = p.pubname`,
  extension: `select concat_ws(' | ', extname, extversion, extnamespace::regnamespace) as line from pg_extension`,
  'event trigger': `select concat_ws(' | ', evtname, evtevent, evtenabled, evtfoid::regproc) as line from pg_event_trigger`,
  login: `select concat_ws(' | ', r.rolname, r.rolcanlogin, r.rolsuper, r.rolbypassrls, r.rolcreaterole,
      r.rolcreatedb, r.rolconnlimit, r.rolconfig,
      (select string_agg(m.roleid::regrole::text || ' ' || m.admin_option || m.inherit_option || m.set_option,
              ',' order by m.roleid::regrole::text) from pg_auth_members m where m.member = r.oid)) as line
    from pg_roles r where r.rolname !~ '^pg_'`,
  database: `select concat_ws(' | ', d.datdba::regrole, d.datallowconn, d.datconnlimit,
      ${ACL('d.datacl', 'd', 'd.datdba')}, shobj_description(d.oid, 'pg_database'),
      (select string_agg(s.setrole::regrole || ' ' || s.setconfig::text, ',' order by s.setrole::regrole::text)
         from pg_db_role_setting s where s.setdatabase = d.oid)) as line
    from pg_database d where d.datname = current_database()`,
};

const WITH = (schemas: readonly string[]) => `
  with app as (select oid, nspname from pg_namespace
                where nspname in (${schemas.map((s) => `'${s}'`).join(', ')})),
  standing as (
    select c.oid, app.nspname || '.' || c.relname as name from pg_class c
      join app on app.oid = c.relnamespace
     where c.relkind in ('r', 'p', 'v', 'm', 'S', 'f', 'c')
       and not exists (select 1 from pg_depend d where d.classid = 'pg_class'::regclass
                          and d.objid = c.oid and d.deptype = 'e'))`;

/** The whole of a database as lines, each beginning with its part. */
export async function databaseSnapshot(
  sql: postgres.ISql,
  schemas: readonly string[],
  rows: RowsAs,
): Promise<string[]> {
  const lines: string[] = [];
  for (const [part, query] of Object.entries(PARTS)) {
    const found = await sql.unsafe<{ line: string }[]>(`${WITH(schemas)} ${query}`);
    lines.push(...found.map(({ line }) => `${part}: ${line}`));
  }
  const [cron] = await sql<
    { there: boolean }[]
  >`select to_regclass('cron.job') is not null as there`;
  if (cron?.there === true) {
    const jobs = await sql<{ line: string }[]>`
      select concat_ws(' | ', jobname, schedule, command, database, username, active) as line
        from cron.job where database = current_database()`;
    lines.push(...jobs.map(({ line }) => `job: ${line}`));
  }

  const tables = await sql.unsafe<{ name: string; columns: string[] }[]>(`${WITH(schemas)}
    select format('%I.%I', n.nspname, c.relname) as name,
           array(select quote_ident(a.attname) from pg_attribute a
                  where a.attrelid = c.oid and a.attnum > 0 and not a.attisdropped
                    ${rows === 'dateless' ? "and a.atttypid not in ('timestamptz'::regtype, 'timestamp'::regtype)" : ''}
                  order by a.attnum) as columns
      from pg_class c join pg_namespace n on n.oid = c.relnamespace
      join standing s on s.oid = c.oid where c.relkind = 'r'`);
  for (const { name, columns } of tables) {
    const [held] = await sql.unsafe<{ n: string; sum: string | null }[]>(
      `select count(*)::text as n, md5(string_agg(t::text, e'\\n' order by t::text)) as sum
         from (select row(${columns.join(', ')}) from ${name}) t`,
    );
    lines.push(`rows: ${name} | ${held?.n ?? ''} | ${held?.sum ?? ''}`);
  }
  return lines.sort();
}
