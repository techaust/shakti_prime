-- A team's figures count the work done while a person was in it (docs/05-database.md §6.1, PRD
-- TEL-06): the record of who was in which team and since when, the one trigger that writes it, and
-- the definer that adds a team's work up from it. Work counts for the team its person was in at the
-- moment of the work, and for no team when they were in none.

-- 1. Append-only for every role; read by whoever changes the teams, and written by the trigger
--    below alone. A team lead reads no row of it, and so learns of no other team from it.
create trigger team_membership_changes_append_only before update or delete on team_membership_changes
  for each row execute function app.raise_append_only();
--> statement-breakpoint
alter table team_membership_changes enable row level security;
--> statement-breakpoint
alter table team_membership_changes force row level security;
--> statement-breakpoint
create policy team_membership_changes_read on team_membership_changes for select
  to app_user, app_reader using (
    entity_id = any ((select app.entity_ids())::int[])
    and (select app.has_perm('admin.users.write:all')));
--> statement-breakpoint
revoke all on team_membership_changes
  from public, app_user, app_reader, readonly_reporter, auth_service, outbox_publisher, webhook_receiver;
--> statement-breakpoint
grant select on team_membership_changes to app_user, app_reader;
--> statement-breakpoint

-- 2. The record begins: one row for each role that stands, with its team or none. A person's first
--    row covers everything before it, so what they did until now counts for the team they are in as
--    the record begins, and stays there when they move. `-infinity` is no joining date. The lock
--    waits for the saves of roles still open and holds later ones back until the trigger below
--    stands, so none falls between the copy and the trigger; it is the lock that making the
--    trigger takes.
lock table user_entity_roles in share row exclusive mode;
--> statement-breakpoint
insert into team_membership_changes (id, entity_id, user_id, team_id, from_at)
  select app.new_uuid7(), r.entity_id, r.user_id, r.team_id, '-infinity' from user_entity_roles r;
--> statement-breakpoint

-- 3. The one writer. It runs as the transaction of the role change commits, so a save that deletes
--    a person's roles and writes them again is one change, or none; and it is a trigger, since the
--    first Executive and the seeds write the roles without a command. For the person and company of
--    the row it compares the team they are in now (none when they have no role there) with their
--    latest row, and adds a row when the two differ or there is none yet. Two saves on one person
--    wait for each other on the lock app.move_work_to_team() takes, and the moment is read under
--    it, later than the latest row: `now()` is when a transaction began, which could date the second
--    of them first. A definer, since no request role writes the record; it writes the team that the
--    role row names, never one it is given.
create function app.record_team_change() returns trigger
  language plpgsql volatile security definer set search_path = '' as $$
declare
  w record;
  v_team uuid;
  v_last_team uuid;
  v_last_at timestamptz;
begin
  for w in
    select x.entity_id, x.user_id
      from (values (old.entity_id, old.user_id), (new.entity_id, new.user_id)) as x(entity_id, user_id)
     where x.user_id is not null
     group by x.entity_id, x.user_id
     order by x.entity_id, x.user_id
  loop
    perform pg_catalog.pg_advisory_xact_lock(
      pg_catalog.hashtextextended('team-of:' || w.entity_id::text || ':' || w.user_id::text, 0));
    continue when not exists (select 1 from public.users u where u.id = w.user_id);
    select r.team_id into v_team
      from public.user_entity_roles r where r.user_id = w.user_id and r.entity_id = w.entity_id;
    select c.team_id, c.from_at into v_last_team, v_last_at
      from public.team_membership_changes c
     where c.entity_id = w.entity_id and c.user_id = w.user_id
     order by c.from_at desc limit 1;
    continue when found and v_last_team is not distinct from v_team;
    insert into public.team_membership_changes (id, entity_id, user_id, team_id, from_at, changed_by)
      values (app.new_uuid7(), w.entity_id, w.user_id, v_team,
              greatest(pg_catalog.clock_timestamp(), v_last_at + interval '1 microsecond'),
              (select p.id from public.principals p where p.id = app.user_id()));
  end loop;
  return null;
end
$$;
--> statement-breakpoint
revoke execute on function app.record_team_change() from public, readonly_reporter, app_user;
--> statement-breakpoint
create constraint trigger record_team_change
  after insert or delete or update of team_id, entity_id, user_id on user_entity_roles
  deferrable initially deferred
  for each row execute function app.record_team_change();
--> statement-breakpoint

-- 4. The stays of a company's people that touch a period: from a row to the person's next one. The
--    first counts from the beginning of time; `started_at` keeps the moment its row records, for
--    "Joined on". `until` is `infinity` for the stay a person is in. No definer, and no request
--    role may run it: only app.team_actuals_figures() does.
create function app.team_stays(p_entity smallint, p_from timestamptz, p_to timestamptz)
  returns table (user_id uuid, team_id uuid, from_at timestamptz, until timestamptz,
                 started_at timestamptz)
  language sql stable set search_path = '' as $$
  select x.user_id, x.team_id, x.from_at, x.until, x.started_at
    from (select c.user_id, c.team_id, c.from_at as started_at,
                 case when pg_catalog.lag(c.from_at) over person is null
                      then '-infinity'::timestamptz else c.from_at end as from_at,
                 coalesce(pg_catalog.lead(c.from_at) over person, 'infinity'::timestamptz) as until
            from public.team_membership_changes c
           where c.entity_id = p_entity
          window person as (partition by c.user_id order by c.from_at)) x
   where x.from_at < p_to and x.until > p_from
$$;
--> statement-breakpoint

-- 5. What was done in a team in a period (no team when `p_team` is empty), for each person who was
--    in it then: the four figures of app.target_actuals_figures(), with the same conditions, of the
--    work whose moment falls in a stay of theirs in the team. The orders and their kW are those of
--    app.target_counted_orders(). A lead one person moved to Qualified more than once in the period
--    counts once, for the team of the first time; its kW counts on their first counted order of it,
--    as there: so a person's parts add up to their own figures. The kW is not rounded here, so a
--    team's sum is rounded once.
--    `joined_at` and `left_at` are empty when outside the period. Somebody there at its end has
--    joined after `left_at` when they left and came back in it; for somebody gone, `joined_at` is
--    given only when they were there once, since the two are then one stay.
create function app.team_actuals_figures(p_entity smallint, p_team uuid, p_from timestamptz,
                                         p_to timestamptz)
  returns table (subject_id uuid, calls_n integer, qualified_n integer, orders_n integer,
                 kw_n numeric, joined_at timestamptz, left_at timestamptz)
  language plpgsql stable set search_path = '' as $$
#variable_conflict use_column
declare
  v_people uuid[];
begin
  select coalesce(pg_catalog.array_agg(distinct s.user_id), '{}') into v_people
    from app.team_stays(p_entity, p_from, p_to) s
   where s.team_id is not distinct from p_team;
  return query
    with stays as materialized (
      select s.user_id, s.from_at, s.until, s.started_at
        from app.team_stays(p_entity, p_from, p_to) s
       where s.team_id is not distinct from p_team),
    people as (
      select s.user_id, count(*) as stays_n, max(s.started_at) as last_start,
             max(s.until) filter (where s.until < p_to) as last_end,
             bool_or(s.until >= p_to) as there
        from stays s group by s.user_id),
    called as (
      select s.user_id, count(*)::integer as n
        from stays s
        join public.calls ca on ca.caller_id = s.user_id and ca.entity_id = p_entity
         and ca.started_at >= greatest(s.from_at, p_from) and ca.started_at < least(s.until, p_to)
       group by s.user_id),
    first_moves as (
      select a.actor_principal_id as user_id, a.opportunity_id, min(a.created_at) as moved_at
        from public.activities a
       where a.actor_principal_id = any (v_people) and a.entity_id = p_entity
         and a.type = 'stage_moved'
         and a.payload_json ->> 'toStageKey' = 'qualified'
         and a.created_at >= p_from and a.created_at < p_to
         and a.opportunity_id is not null
       group by a.actor_principal_id, a.opportunity_id),
    qualified as (
      select s.user_id, count(*)::integer as n
        from first_moves f
        join stays s on s.user_id = f.user_id and f.moved_at >= s.from_at and f.moved_at < s.until
       group by s.user_id),
    ordered as (
      select s.user_id, count(*)::integer as n, sum(co.kw) as kw
        from app.target_counted_orders(p_entity, p_from, p_to, v_people) co
        join stays s on s.user_id = co.subject_id
         and co.confirmed_at >= s.from_at and co.confirmed_at < s.until
       group by s.user_id)
    select p.user_id, coalesce(c.n, 0), coalesce(q.n, 0), coalesce(o.n, 0),
           coalesce(o.kw, 0::numeric),
           case when p.last_start >= p_from and (p.there or p.stays_n = 1) then p.last_start end,
           p.last_end
      from people p
      left join called c on c.user_id = p.user_id
      left join qualified q on q.user_id = p.user_id
      left join ordered o on o.user_id = p.user_id;
end
$$;
--> statement-breakpoint
revoke execute on function app.team_stays(smallint, timestamptz, timestamptz),
  app.team_actuals_figures(smallint, uuid, timestamptz, timestamptz)
  from public, app_user, app_reader, readonly_reporter;
--> statement-breakpoint

-- 6. A team's figures as the application asks for them. A holder of sales.targets.write at team
--    scope is answered for the team they lead alone, a holder at company scope or wider for any
--    team of the company, an archived one included; no agent, no job, no company outside the
--    request, and one answer for a team of another company and one that does not exist. A person who
--    was in the team is answered for with the work they did in it, never what they did elsewhere.
create function app.team_actuals(p_entity smallint, p_team uuid, p_from timestamptz,
                                 p_to timestamptz)
  returns table (subject_id uuid, calls_n integer, qualified_n integer, orders_n integer,
                 kw_n numeric, joined_at timestamptz, left_at timestamptz)
  language plpgsql stable security definer set search_path = '' as $$
begin
  if app.user_id() is null
     or coalesce(current_setting('app.role', true), '') like 'agent:%'
     or coalesce(current_setting('app.role', true), '') like 'system:%'
     or p_entity is null
     or not (p_entity = any (coalesce(app.entity_ids(), '{}'::int[]))) then
    raise exception 'the company is outside the request' using errcode = '42501';
  end if;
  if not (app.has_perm('sales.targets.write:entity') or app.has_perm('sales.targets.write:all')
          or (app.has_perm('sales.targets.write:team')
              and coalesce(p_team = app.team_id(), false)))
     or not exists (select 1 from public.teams t
                     where t.id = p_team and (t.entity_id is null or t.entity_id = p_entity)) then
    raise exception 'a team''s figures are answered to its team lead, or for a team of the company'
      using errcode = '42501';
  end if;
  return query
    select f.subject_id, f.calls_n, f.qualified_n, f.orders_n, f.kw_n, f.joined_at, f.left_at
      from app.team_actuals_figures(p_entity, p_team, p_from, p_to) f;
end
$$;
--> statement-breakpoint
revoke execute on function app.team_actuals(smallint, uuid, timestamptz, timestamptz)
  from public, readonly_reporter;
--> statement-breakpoint
grant execute on function app.team_actuals(smallint, uuid, timestamptz, timestamptz)
  to app_user, app_reader;
--> statement-breakpoint

-- 7. app.target_actuals() answers a person for themselves, and a holder at company scope or wider
--    for the company. A team lead asks app.team_actuals() instead: this one counts a person's whole
--    period, which for somebody who has just joined is work of a team they do not lead.
create or replace function app.target_actuals(p_entity smallint, p_from timestamptz,
                                              p_to timestamptz, p_users uuid[])
  returns table (subject_id uuid, calls_n integer, qualified_n integer, orders_n integer,
                 kw_n numeric)
  language plpgsql stable security definer set search_path = '' as $$
begin
  if app.user_id() is null
     or coalesce(current_setting('app.role', true), '') like 'agent:%'
     or coalesce(current_setting('app.role', true), '') like 'system:%'
     or not (p_entity = any (coalesce(app.entity_ids(), '{}'::int[]))) then
    raise exception 'the company is outside the request' using errcode = '42501';
  end if;
  if not (app.has_perm('sales.targets.write:entity') or app.has_perm('sales.targets.write:all'))
     and exists (select 1 from unnest(p_users) as u(id) where u.id is distinct from app.user_id()) then
    raise exception 'progress is answered for yourself, or for the company to its managers'
      using errcode = '42501';
  end if;
  return query
    select f.subject_id, f.calls_n, f.qualified_n, f.orders_n, f.kw_n
      from app.target_actuals_figures(p_entity, p_from, p_to, p_users) f;
end
$$;
