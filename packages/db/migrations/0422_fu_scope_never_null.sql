-- A right that cannot be decided is refused (docs/runs/phase7/fu-scope-null.md, SECURITY §4). With
-- the permission held for a team and no team in the request (All companies), or for one's own rows
-- and no person, the comparison with a null gave null. A policy denies a null, but a definer that
-- refuses with `if not app.scope_ok(...)` let the caller through. `is true` answers false there and
-- changes nothing else: the function stays one plain `stable` expression, so it is still inlined
-- into the policies, with the same conditions for the planner to weigh.
create or replace function app.scope_ok(perm text, row_owner uuid, row_team uuid) returns boolean
language sql stable as $$
  select (app.has_perm(perm || ':entity')
      or (app.has_perm(perm || ':team') and row_team is not null and row_team = app.team_id())
      or (app.has_perm(perm || ':own') and row_owner is not null and row_owner = app.user_id())) is true
$$;
