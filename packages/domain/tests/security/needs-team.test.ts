import { PERMISSION_KEYS, PERMISSION_SCOPES } from '@shakti/contracts';
import { asMigrator, closeDb } from '@shakti/db/testing';
import { afterAll, expect, it } from 'vitest';
import { TEAM_SCOPE_WITHOUT_TEAM } from '../../src/auth/needs-team';

afterAll(closeDb);

/**
 * `needsTeam()` says who needs a team from a list of the permissions whose team scope never looks at
 * the team. The rule is the database's, so the list is held to it here: a policy, or a definer,
 * that compares a row's team for one of the listed permissions fails this, and so does a permission
 * that nothing reads through the team and that is not listed.
 */
it('the permissions that need no team are those no rule reads through it', async () => {
  const teamScoped = PERMISSION_KEYS.filter((k) => PERMISSION_SCOPES[k].includes('team'));
  const rows = await asMigrator(
    (m) => m<{ key: string; through: boolean }[]>`
      with rules as (
        select coalesce(pg_get_expr(polqual, polrelid), '') || coalesce(pg_get_expr(polwithcheck, polrelid), '') as body
          from pg_policy
        union all
        select p.prosrc from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'app'
      )
      select k.key, exists (
        select 1 from rules r
         where position('scope_ok(''' || k.key || '''' in r.body) > 0
            or (position(k.key || ':team' in r.body) > 0 and position('app.team_id()' in r.body) > 0)
      ) as through
        from unnest(${teamScoped}::text[]) as k(key)`,
  );
  expect(
    rows
      .filter((r) => !r.through)
      .map((r) => r.key)
      .sort(),
  ).toEqual([...TEAM_SCOPE_WITHOUT_TEAM].sort());
});
