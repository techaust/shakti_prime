import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

// The 6-hourly backup copies only the schemas named in its CodeBuild project's `SCHEMAS`
// (infra/aws/backups.yaml) and reads only what `app_backup` is granted (docs/05-database.md §3,
// §10). A schema a migration makes and either of them leaves out is missing from every copy: the
// partitions of `whatsapp_messages` were, and a copy then held the messages' keys without the
// messages and could not be restored. So every schema the migrations make is checked against both.

const here = dirname(fileURLToPath(import.meta.url));
const migrations = join(here, '../migrations');
const template = JSON.parse(
  readFileSync(join(here, '../../../infra/aws/backups.yaml'), 'utf8'),
) as {
  Resources: {
    BackupProject: {
      Properties: { Environment: { EnvironmentVariables: { Name: string; Value: unknown }[] } };
    };
  };
};

/** Schemas of the BOS that no migration makes: `public`, and the migrator's own record. */
const ALWAYS_COPIED = ['public', 'drizzle'];

/**
 * Schemas a migration makes that the copy leaves out on purpose, each with its reason. Supabase's
 * own schemas (`auth`, `storage`, `cron`, `extensions`) are never made by a migration.
 */
const LEFT_OUT: ReadonlyMap<string, string> = new Map([
  [
    'bos_realtime',
    "two functions beside Supabase's Realtime, on a hosted project alone: no record",
  ],
]);

/** The five grants that let `pg_dump`, signed in as app_backup, copy a schema whole. */
const GRANTS = {
  usage: /^grant usage on schema (.+) to (.+)$/,
  tables: /^grant select on all tables in schema (.+) to (.+)$/,
  sequences: /^grant select on all sequences in schema (.+) to (.+)$/,
  laterTables: /^alter default privileges in schema (.+) grant select on tables to (.+)$/,
  laterSequences: /^alter default privileges in schema (.+) grant select on sequences to (.+)$/,
} as const;
type Grant = keyof typeof GRANTS;

/** A migration's statements, lower case, without comments, each on one line. */
function statements(sql: string): string[] {
  return sql
    .split('--> statement-breakpoint')
    .map((part) => part.replace(/--[^\n]*/g, ''))
    .flatMap((part) => part.split(';'))
    .map((s) => s.replace(/\s+/g, ' ').trim().toLowerCase())
    .filter((s) => s !== '');
}

const names = (list: string) => list.split(',').map((n) => n.trim().replaceAll('"', ''));

/** Every schema the SQL makes, inside an `execute` too. */
function createdSchemas(sql: string): string[] {
  return statements(sql).flatMap((s) => {
    const made = /(?:^|')create schema (?:if not exists )?"?([a-z_][a-z0-9_]*)"?/.exec(s);
    return made?.[1] === undefined ? [] : [made[1]];
  });
}

/** Each grant's schemas, as the SQL gives them to app_backup. */
function backupGrants(sql: string): Record<Grant, string[]> {
  const found: Record<Grant, string[]> = {
    usage: [],
    tables: [],
    sequences: [],
    laterTables: [],
    laterSequences: [],
  };
  for (const s of statements(sql)) {
    for (const grant of Object.keys(GRANTS) as Grant[]) {
      const match = GRANTS[grant].exec(s);
      if (match?.[1] !== undefined && names(match[2] ?? '').includes('app_backup')) {
        found[grant].push(...names(match[1]));
      }
    }
  }
  return found;
}

/** What is wrong with the copy of each schema, given the migrations' SQL and `SCHEMAS`. */
function backupProblems(sql: string[], copied: string[], leftOut: ReadonlyMap<string, string>) {
  const made = new Set([...ALWAYS_COPIED, ...sql.flatMap(createdSchemas)]);
  const granted = sql.map(backupGrants);
  const problems: string[] = [];
  for (const schema of [...made].filter((s) => !leftOut.has(s)).sort()) {
    if (!copied.includes(schema)) problems.push(`${schema}: not in the backup's SCHEMAS`);
    for (const grant of Object.keys(GRANTS) as Grant[]) {
      if (!granted.some((g) => g[grant].includes(schema))) {
        problems.push(`${schema}: no migration grants app_backup its ${grant}`);
      }
    }
  }
  for (const schema of copied) {
    if (!made.has(schema)) problems.push(`${schema}: in SCHEMAS, but no migration makes it`);
  }
  return problems;
}

describe("the backup's schemas (docs/05-database.md §10)", () => {
  it('copy every schema the migrations make, each granted whole to app_backup', () => {
    const variable =
      template.Resources.BackupProject.Properties.Environment.EnvironmentVariables.find(
        (v) => v.Name === 'SCHEMAS',
      );
    const copied = String(variable?.Value).split(' ');
    const sql = readdirSync(migrations)
      .filter((f) => f.endsWith('.sql'))
      .sort()
      .map((f) => readFileSync(join(migrations, f), 'utf8'));
    expect(sql.flatMap(createdSchemas).length).toBeGreaterThan(3);
    expect(backupProblems(sql, copied, LEFT_OUT)).toEqual([]);
  });

  it('finds a schema left out of SCHEMAS or the grants, in either way a migration writes them', () => {
    const made = `create schema if not exists app;
--> statement-breakpoint
-- grant usage on schema later to app_backup;
CREATE SCHEMA "later";`;
    const granted = `grant usage on schema public, app, drizzle
  to app_backup;
--> statement-breakpoint
grant select on all tables in schema public, app, drizzle to app_backup, app_reader;
--> statement-breakpoint
grant select on all sequences in schema public, app, drizzle to app_backup;
--> statement-breakpoint
alter default privileges in schema public, app, drizzle
  grant select on tables to app_backup;
--> statement-breakpoint
alter default privileges in schema public, app, drizzle grant select on sequences to app_backup;
--> statement-breakpoint
grant select on all tables in schema later to app_reader;`;
    expect(createdSchemas(made)).toEqual(['app', 'later']);
    expect(
      backupProblems([made, granted], ['public', 'app', 'drizzle', 'gone'], new Map()),
    ).toEqual([
      "later: not in the backup's SCHEMAS",
      'later: no migration grants app_backup its usage',
      'later: no migration grants app_backup its tables',
      'later: no migration grants app_backup its sequences',
      'later: no migration grants app_backup its laterTables',
      'later: no migration grants app_backup its laterSequences',
      'gone: in SCHEMAS, but no migration makes it',
    ]);
    expect(
      backupProblems([made, granted], ['public', 'app', 'drizzle'], new Map([['later', 'why']])),
    ).toEqual([]);
  });
});
