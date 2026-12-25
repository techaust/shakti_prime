-- When a person leaves: what the check after the build asked of the database
-- (docs/03-roadmap-appendix/phase5.md §6.4, DATABASE §4.1, SECURITY §2).

-- 1. Whether the caller has a staff record with a last day on it, in whatever company, one their
--    sign-in was taken off included. Nobody who left puts their own sign-in back on a staff list,
--    and a request reads only the records of its own companies. A yes or no and nothing else, of the
--    caller alone: it takes no person, and names no company, record or day.
create function app.caller_has_left() returns boolean
  language plpgsql stable security definer set search_path = '' as $$
begin
  if app.user_id() is null or not app.has_perm('hr.employee.write:all') then
    raise exception 'hr.employee.write:all is required' using errcode = '42501';
  end if;
  return exists (select 1 from public.employees e
                  where not e.active and e.user_id = app.user_id())
      or exists (select 1 from public.employees e
                  where not e.active and e.former_user_id = app.user_id());
end
$$;
--> statement-breakpoint
revoke execute on function app.caller_has_left() from public, app_reader, readonly_reporter;
--> statement-breakpoint
grant execute on function app.caller_has_left() to app_user;
--> statement-breakpoint

-- 2. Which of these people a company in use has on its staff list on the day, by the same rule as
--    app.person_has_left(): for the question an Executive answers about somebody who left, and for
--    the word Left on Team members, which end once somebody is back. Of people who hold a role in a
--    company of the request, as app.left_sign_ins() names them; the ids alone, never which company.
create function app.people_on_staff(p_users uuid[], p_day date) returns setof uuid
  language plpgsql stable security definer set search_path = '' as $$
begin
  if app.user_id() is null or not app.has_perm('admin.users.write:all') then
    raise exception 'admin.users.write:all is required' using errcode = '42501';
  end if;
  return query
    select u.id
      from (select distinct x.id from unnest(p_users) as x(id)) u
     where exists (select 1 from public.user_entity_roles r
                    where r.user_id = u.id
                      and r.entity_id = any (coalesce(app.entity_ids(), '{}'::int[])))
       and exists (select 1
                     from public.employees e
                     join public.entities c on c.id = e.entity_id and c.archived_at is null
                    where e.user_id = u.id and (e.active or e.left_on > p_day));
end
$$;
--> statement-breakpoint
revoke execute on function app.people_on_staff(uuid[], date) from public, readonly_reporter;
--> statement-breakpoint
grant execute on function app.people_on_staff(uuid[], date) to app_user, app_reader;
--> statement-breakpoint

-- 3. Whose sign-in the night closed since a moment, now for the days after it too: a person is
--    named until a staff list has them back and their sign-in is open, both at the same time. Once
--    that was so they are named no more, whatever comes later: a sign-in an Executive closes
--    afterwards was not closed by the night. "Both at once" is read from the trail as a putting back
--    and an opening with neither a new leaving nor a suspension between them. A company of the
--    request with no staff record of theirs names them only while the sign-in is closed.
create or replace function app.night_closed_sign_ins(p_since timestamptz)
  returns table (entity_id smallint, user_id uuid, name text, employee_id uuid,
                 back_on_staff boolean, still_closed boolean)
  language plpgsql stable security definer set search_path = '' as $$
declare
  v_admin boolean := app.has_perm('admin.users.write:all');
begin
  if app.user_id() is null
     or not (v_admin or app.has_perm('hr.employee.write:all')) then
    raise exception 'admin.users.write:all or hr.employee.write:all is required'
      using errcode = '42501';
  end if;
  return query
    with night as (
      select a.aggregate_id::uuid as id, max(a.created_at) as closed_at
        from public.audit_logs a
       where a.actor_principal_id = '01990000-0000-7000-8000-000000000501'
         and a.command = 'hr.sign_in.close_left' and a.outcome = 'ok'
         and a.created_at >= p_since
         and a.before_json ->> 'status' in ('active', 'invited')
       group by a.aggregate_id
    ), person as (
      select n.id, n.closed_at, u.name, u.status in ('active', 'invited') as is_open,
             exists (select 1
                       from public.employees e
                       join public.entities c on c.id = e.entity_id and c.archived_at is null
                      where e.user_id = n.id and app.on_staff(e.left_on)) as on_a_list
        from night n
        join public.users u on u.id = n.id
    ), since as (
      -- What was done about them since: a change that found nothing to do has no status in its row.
      select p.id, a.command, a.created_at as at
        from person p
        join public.audit_logs a
          on a.aggregate_type = 'user' and a.aggregate_id = p.id::text
         and a.created_at >= p_since and a.created_at > p.closed_at and a.outcome = 'ok'
         and a.command in ('admin.user.reactivate', 'admin.user.suspend')
         and a.after_json ->> 'status' is not null
       union all
      select p.id, a.command, a.created_at
        from person p
        join public.employees e on e.user_id = p.id
        join public.audit_logs a
          on a.aggregate_type = 'employee' and a.aggregate_id = e.id::text
         and a.created_at >= p_since and a.created_at > p.closed_at and a.outcome = 'ok'
         and a.command in ('hr.employee.reinstate', 'hr.employee.deactivate')
    ), named as (
      select p.*
        from person p
       where not (p.is_open and p.on_a_list)
         and not exists (
           select 1
             from since back
             join since opened on opened.id = back.id and opened.command = 'admin.user.reactivate'
            where back.id = p.id and back.command = 'hr.employee.reinstate'
              and not exists (
                select 1 from since undone
                 where undone.id = p.id
                   and undone.command in ('hr.employee.deactivate', 'admin.user.suspend')
                   and undone.at between least(back.at, opened.at) and greatest(back.at, opened.at)))
    )
    select c.id::smallint, p.id, coalesce(e.name, p.name), e.id,
           coalesce(e.id is not null and app.on_staff(e.left_on), false),
           not p.is_open
      from named p
     cross join unnest(coalesce(app.entity_ids(), '{}'::int[])) as c(id)
      left join public.employees e on e.user_id = p.id and e.entity_id = c.id
     where e.id is not null
        or (v_admin and not p.is_open
            and exists (select 1 from public.user_entity_roles r
                         where r.user_id = p.id and r.entity_id = c.id))
     order by lower(coalesce(e.name, p.name)), p.id, c.id;
end
$$;
