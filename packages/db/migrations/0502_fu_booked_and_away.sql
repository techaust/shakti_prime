-- Nobody is booked who cannot come (docs/runs/phase7/fu-booked-and-away.md): one rule of who cannot
-- come when, and the visits whose person cannot come. Both are the owner's alone; each door below
-- them checks its caller.

-- 1. app.who_cannot_come(company, people, from, to): each stretch between the two times in which one
--    of the people cannot go on a visit of the company, and why:
--    'no_role'    no role in the company, or one that opens no project there;
--    'left'       their sign-in was closed because they left, or, from the day after it on, their last
--                 day: that of the company's own staff record, or, where it keeps none, the last of
--                 all their records in companies in use;
--    'no_sign_in' invited and not in yet, or stopped for now;
--    'away'       approved leave of any company, from today on, and other time away recorded;
--    'asked'      leave asked for and not answered.
--    Nobody who can come has a row. Of the first three states a person has one row at most.
create function app.who_cannot_come(p_entity smallint, p_people uuid[], p_from timestamptz,
                                    p_to timestamptz)
  returns table (person_id uuid, why text, starts_at timestamptz, ends_at timestamptz)
  language sql stable set search_path = '' as $$
  with people as (
    select distinct x.id from pg_catalog.unnest(p_people) as x(id)
  ), standing as (
    select p.id, u.status,
           exists (select 1
                     from public.user_entity_roles r
                     join public.roles ro on ro.id = r.role_id and ro.archived_at is null
                     join public.role_permissions rp on rp.role_id = ro.id
                                                    and rp.permission_key = 'projects.read'
                    where r.user_id = p.id and r.entity_id = p_entity) as opens
      from people p
      left join public.users u on u.id = p.id
  ), whole as (
    select s.id,
           case when not s.opens then 'no_role'
                when s.status in ('invited', 'suspended') then 'no_sign_in'
                when s.status is distinct from 'active' then 'left' end as why
      from standing s
  ), last_days as (
    select e.user_id as id,
           coalesce(max(coalesce(e.left_on, 'infinity'::date)) filter (where e.entity_id = p_entity),
                    max(coalesce(e.left_on, 'infinity'::date))) as last_day
      from public.employees e
      join public.entities c on c.id = e.entity_id
      join whole w on w.id = e.user_id and w.why is null
     where e.entity_id = p_entity or c.archived_at is null
     group by e.user_id
  ), stretches as (
    select w.id, w.why, p_from as starts_at, p_to as ends_at from whole w where w.why is not null
    union all
    select l.id, 'left', (l.last_day + 1)::timestamp at time zone 'Asia/Kolkata', p_to
      from last_days l
     where l.last_day < 'infinity'::date
    union all
    select u.person_id, 'away', u.starts_at, u.ends_at
      from public.unavailability u
     where u.person_id in (select p.id from people p) and u.leave_request_id is null
       and u.starts_at >= p_from - interval '90 days' and u.starts_at < p_to
    union all
    -- Leave is said from today on, never the days of it gone by.
    select e.user_id, case r.state when 'approved' then 'away' else 'asked' end,
           greatest(r.from_date::timestamp at time zone 'Asia/Kolkata', app.start_of_today()),
           (r.to_date + 1)::timestamp at time zone 'Asia/Kolkata'
      from public.employees e
      join public.leave_requests r on r.employee_id = e.id and r.entity_id = e.entity_id
     where e.user_id in (select p.id from people p) and r.state in ('requested', 'approved')
  )
  select s.id, s.why, greatest(s.starts_at, p_from), least(s.ends_at, p_to)
    from stretches s
   where s.starts_at < p_to and s.ends_at > p_from
     and greatest(s.starts_at, p_from) < least(s.ends_at, p_to)
$$;
--> statement-breakpoint
revoke execute on function app.who_cannot_come(smallint, uuid[], timestamptz, timestamptz)
  from public, app_user, app_reader, readonly_reporter;
--> statement-breakpoint

-- 2. app.visits_without_their_person(company, person): the company's visits still to come, kept or
--    confirmed, whose person, by name or in the crew, cannot come at their hour, or opens only their
--    own projects and is on this one no more though the visit is confirmed. A visit saved with a
--    reason once the time away stood, or whose crew the person joined then, is no such visit: whoever
--    saved it was told, and chose. A visit of a crew has a row for each such member. Of one person, or
--    of everybody where p_person is null.
create function app.visits_without_their_person(p_entity smallint, p_person uuid)
  returns table (slot_id uuid, project_id uuid, person_id uuid, starts_at timestamptz,
                 ends_at timestamptz, state text)
  language sql stable set search_path = '' as $$
  with visits as materialized (
    select s.id, s.project_id, w.id as person_id, s.starts_at, s.ends_at, s.state,
           greatest(case when s.override_reason is not null then s.updated_at end,
                    case when s.created_at <= w.joined_at then w.joined_at end) as saved_over
      from public.schedule_slots s
      join lateral (
        select s.engineer_id as id, null::timestamptz as joined_at where s.engineer_id is not null
        union all
        select cm.person_id, cm.created_at from public.crew_members cm
         where cm.crew_id = s.crew_id) w on true
     where s.entity_id = p_entity and s.state <> 'cancelled' and s.state in ('proposed', 'confirmed')
       -- A visit lasts at most 12 hours (schedule_slots_time_check).
       and s.starts_at > pg_catalog.now() - interval '12 hours' and s.ends_at > pg_catalog.now()
       and (p_person is null or w.id = p_person)
  ), gone as materialized (
    select c.person_id, c.why, c.starts_at, c.ends_at
      from (select pg_catalog.array_agg(distinct v.person_id) as people, min(v.starts_at) as first,
                   max(v.ends_at) as last
              from visits v) a
     cross join lateral app.who_cannot_come(p_entity, a.people, a.first, a.last) c
     where c.why <> 'asked'
  )
  select v.id, v.project_id, v.person_id, v.starts_at, v.ends_at, v.state
    from visits v
   where exists (select 1 from gone g
                  where g.person_id = v.person_id and g.starts_at < v.ends_at
                    and g.ends_at > v.starts_at
                    and (g.why <> 'away' or v.saved_over is null
                         or exists (select 1
                                      from public.employees e
                                      join public.leave_requests r on r.employee_id = e.id
                                                                  and r.entity_id = e.entity_id
                                     where e.user_id = v.person_id and r.state = 'approved'
                                       and r.decided_at > v.saved_over
                                       and r.from_date::timestamp at time zone 'Asia/Kolkata' < v.ends_at
                                       and (r.to_date + 1)::timestamp at time zone 'Asia/Kolkata'
                                             > v.starts_at)
                         or exists (select 1 from public.unavailability u
                                     where u.person_id = v.person_id and u.leave_request_id is null
                                       and u.created_at > v.saved_over
                                       and u.starts_at < v.ends_at and u.ends_at > v.starts_at)))
      or (v.state = 'confirmed'
          and not exists (select 1 from public.project_assignments pa
                           where pa.project_id = v.project_id and pa.person_id = v.person_id)
          and not exists (select 1 from public.projects p
                           where p.id = v.project_id and p.owner_id = v.person_id)
          and not exists (select 1
                            from public.user_entity_roles r
                            join public.role_permissions rp on rp.role_id = r.role_id
                                                           and rp.permission_key = 'projects.read'
                                                           and rp.scope in ('entity', 'all')
                           where r.user_id = v.person_id and r.entity_id = p_entity))
$$;
--> statement-breakpoint
revoke execute on function app.visits_without_their_person(smallint, uuid)
  from public, app_user, app_reader, readonly_reporter;
--> statement-breakpoint

-- 3. app.visits_to_come_of(person, from, to, companies): the visits to come of one person that touch
--    the time, in the companies named, or in all where none are. For the three doors after it.
create function app.visits_to_come_of(p_person uuid, p_from timestamptz, p_to timestamptz,
                                      p_entities smallint[])
  returns table (slot_id uuid, entity_id smallint, starts_at timestamptz)
  language sql stable set search_path = '' as $$
  select s.id, s.entity_id, s.starts_at
    from (select x.id from public.schedule_slots x
           where x.engineer_id = p_person and x.engineer_id is not null and x.state <> 'cancelled'
             and x.starts_at > pg_catalog.now() - interval '12 hours'
          union
          select x.id
            from public.crew_members cm
            join public.schedule_slots x on x.crew_id = cm.crew_id
           where cm.person_id = p_person and x.crew_id is not null and x.state <> 'cancelled'
             and x.starts_at > pg_catalog.now() - interval '12 hours') mine
    join public.schedule_slots s on s.id = mine.id
   where s.state in ('proposed', 'confirmed') and s.ends_at > pg_catalog.now()
     and s.starts_at < p_to and s.ends_at > p_from
     and (p_entities is null or s.entity_id = any (p_entities))
$$;
--> statement-breakpoint
revoke execute on function app.visits_to_come_of(uuid, timestamptz, timestamptz, smallint[])
  from public, app_user, app_reader, readonly_reporter;
--> statement-breakpoint

-- 4. app.visits_in_leave(leave): the visits that stand in the days of a leave, of every company, for
--    whoever decides it: HR and the Executive, the company's General Manager, and the person's own
--    manager. Ids alone: what the caller may read of a visit comes from the visit's own policy.
create function app.visits_in_leave(p_request uuid) returns table (slot_id uuid)
  language plpgsql stable security definer set search_path = '' as $$
begin
  if app.user_id() is null or not app.has_perm('hr.leave.approve:team') then
    raise exception 'hr.leave.approve is required' using errcode = '42501';
  end if;
  return query
    select v.slot_id
      from public.leave_requests r
      join public.employees e on e.id = r.employee_id and e.entity_id = r.entity_id
     cross join lateral app.visits_to_come_of(
             e.user_id, r.from_date::timestamp at time zone 'Asia/Kolkata',
             (r.to_date + 1)::timestamp at time zone 'Asia/Kolkata', null) v
     where r.id = p_request and r.state in ('requested', 'approved')
       and r.entity_id = any (coalesce(app.entity_ids(), '{}'::int[]))
       and (app.has_perm('hr.leave.approve:entity') or app.hr_manages(e.manager_id))
     order by v.starts_at, v.slot_id;
end
$$;
--> statement-breakpoint
revoke execute on function app.visits_in_leave(uuid) from public, readonly_reporter;
--> statement-breakpoint
grant execute on function app.visits_in_leave(uuid) to app_user, app_reader;
--> statement-breakpoint

-- 5. app.visits_after_last_day(staff record, day): the visits the person of a staff record could go
--    on no more were the day their last there, for HR: those of its company, and, where no other
--    company has them on its staff list after it, those of every company that keeps no record of
--    theirs, as app.who_cannot_come() will say it. The visits' ids and companies alone.
create function app.visits_after_last_day(p_employee uuid, p_day date)
  returns table (slot_id uuid, entity_id smallint)
  language plpgsql stable security definer set search_path = '' as $$
begin
  if app.user_id() is null or not app.has_perm('hr.employee.write:all') then
    raise exception 'hr.employee.write:all is required' using errcode = '42501';
  end if;
  return query
    select v.slot_id, v.entity_id
      from public.employees e
     cross join lateral app.visits_to_come_of(
             e.user_id, (p_day + 1)::timestamp at time zone 'Asia/Kolkata',
             'infinity'::timestamptz, null) v
     where e.id = p_employee and e.user_id is not null
       and e.entity_id = any (coalesce(app.entity_ids(), '{}'::int[]))
       and v.starts_at >= (p_day + 1)::timestamp at time zone 'Asia/Kolkata'
       and (v.entity_id = e.entity_id
            or not exists (select 1
                             from public.employees o
                             join public.entities c on c.id = o.entity_id
                            where o.user_id = e.user_id and o.id <> e.id
                              and (o.entity_id = v.entity_id
                                   or (c.archived_at is null
                                       and (o.left_on is null
                                            or o.left_on >= (v.starts_at at time zone 'Asia/Kolkata')::date)))))
     order by v.starts_at, v.slot_id;
end
$$;
--> statement-breakpoint
revoke execute on function app.visits_after_last_day(uuid, date) from public, readonly_reporter;
--> statement-breakpoint
grant execute on function app.visits_after_last_day(uuid, date) to app_user, app_reader;
--> statement-breakpoint

-- 6. app.visits_of_role(person, companies): the visits to come of a person in companies of the
--    request, for whoever changes roles there. Ids alone.
create function app.visits_of_role(p_user uuid, p_entities smallint[]) returns table (slot_id uuid)
  language plpgsql stable security definer set search_path = '' as $$
begin
  if app.user_id() is null or not app.has_perm('admin.users.write:all') then
    raise exception 'admin.users.write:all is required' using errcode = '42501';
  end if;
  if not (coalesce(p_entities, '{}'::smallint[])::int[] <@ coalesce(app.entity_ids(), '{}'::int[])) then
    raise exception 'a company is outside the request' using errcode = '42501';
  end if;
  return query
    select v.slot_id
      from app.visits_to_come_of(p_user, '-infinity'::timestamptz, 'infinity'::timestamptz,
                                 coalesce(p_entities, '{}'::smallint[])) v
     order by v.starts_at, v.slot_id;
end
$$;
--> statement-breakpoint
revoke execute on function app.visits_of_role(uuid, smallint[]) from public, readonly_reporter;
--> statement-breakpoint
grant execute on function app.visits_of_role(uuid, smallint[]) to app_user, app_reader;
--> statement-breakpoint

-- 7. app.visits_needing_somebody(company): the visits of the second function for the company's
--    schedule. Which and whose, never why.
create function app.visits_needing_somebody(p_entity smallint)
  returns table (slot_id uuid, person_id uuid)
  language plpgsql stable security definer set search_path = '' as $$
begin
  if app.user_id() is null
     or not (app.has_perm('projects.schedule.write:entity') or app.has_perm('projects.read:entity')) then
    raise exception 'projects.schedule.write or projects.read for the company is required'
      using errcode = '42501';
  end if;
  if not (p_entity = any (coalesce(app.entity_ids(), '{}'::int[]))) then
    raise exception 'the company is outside the request' using errcode = '42501';
  end if;
  return query
    select v.slot_id, v.person_id from app.visits_without_their_person(p_entity, null) v
     order by v.starts_at, v.slot_id, v.person_id;
end
$$;
--> statement-breakpoint
revoke execute on function app.visits_needing_somebody(smallint) from public, readonly_reporter;
--> statement-breakpoint
grant execute on function app.visits_needing_somebody(smallint) to app_user, app_reader;
--> statement-breakpoint

-- 8. app.schedule_people(company, people, from, to): what the board and the clash check say of its
--    people beside their visits and their time away (app.schedule_busy()): who can go on none, or on
--    none from a day on, and who asked to be away. Leave asked for is told of whoever goes on
--    visits, as approved leave is on the schedule: nobody looks up the leave of anybody else day by
--    day. No kind of leave and no reason.
create function app.schedule_people(p_entity smallint, p_people uuid[], p_from timestamptz,
                                    p_to timestamptz)
  returns table (person_id uuid, why text, starts_at timestamptz, ends_at timestamptz)
  language plpgsql stable security definer set search_path = '' as $$
begin
  if app.user_id() is null
     or not (app.has_perm('projects.schedule.write:entity') or app.has_perm('projects.read:entity')) then
    raise exception 'projects.schedule.write or projects.read for the company is required'
      using errcode = '42501';
  end if;
  if not (p_entity = any (coalesce(app.entity_ids(), '{}'::int[]))) then
    raise exception 'the company is outside the request' using errcode = '42501';
  end if;
  if p_from is null or p_to is null or p_to <= p_from or p_to - p_from > interval '15 days'
     or coalesce(pg_catalog.cardinality(p_people), 0) > 200 then
    raise exception 'at most 15 days and 200 people' using errcode = '22023';
  end if;
  return query
    select c.person_id, c.why, c.starts_at, c.ends_at
      from app.who_cannot_come(p_entity, p_people, p_from, p_to) c
     where c.why in ('no_role', 'left', 'no_sign_in')
        or (c.why = 'asked' and app.goes_on_visits(c.person_id)
            and exists (select 1 from public.user_entity_roles r
                         where r.user_id = c.person_id and r.entity_id = p_entity))
     order by c.person_id, c.starts_at, c.why;
end
$$;
--> statement-breakpoint
revoke execute on function app.schedule_people(smallint, uuid[], timestamptz, timestamptz)
  from public, readonly_reporter;
--> statement-breakpoint
grant execute on function app.schedule_people(smallint, uuid[], timestamptz, timestamptz)
  to app_user, app_reader;
--> statement-breakpoint

-- 9. app.people_not_going(), its answer taken from the one rule, as it stands now: `left` for
--    whoever goes on no visit there, whatever the cause, and `no_sign_in`.
create or replace function app.people_not_going(p_entity smallint, p_people uuid[])
  returns table (person_id uuid, why text)
  language plpgsql stable security definer set search_path = '' as $$
begin
  if app.user_id() is null
     or not (app.has_perm('projects.schedule.write:entity') or app.has_perm('projects.read:entity')
             or app.has_perm('projects.write:entity')) then
    raise exception 'projects.schedule.write, projects.read or projects.write for the company is required'
      using errcode = '42501';
  end if;
  if not (p_entity = any (coalesce(app.entity_ids(), '{}'::int[]))) then
    raise exception 'the company is outside the request' using errcode = '42501';
  end if;
  if coalesce(pg_catalog.cardinality(p_people), 0) > 5000 then
    raise exception 'at most 5000 people' using errcode = '22023';
  end if;
  return query
    select distinct c.person_id, case c.why when 'no_sign_in' then 'no_sign_in' else 'left' end
      from app.who_cannot_come(p_entity, p_people, pg_catalog.now(),
                               pg_catalog.now() + interval '1 second') c
     where c.why in ('no_role', 'left', 'no_sign_in')
     order by c.person_id;
end
$$;
--> statement-breakpoint

-- 10. app.leave_meeting_visit(), the latest body, with leave asked for as `asked`: as a visit is
--     saved, leave asked for is named of whoever is on it, somebody on their first visit among them.
create or replace function app.leave_meeting_visit(p_entity smallint, p_people uuid[], p_from timestamptz,
                                        p_to timestamptz)
  returns table (person_id uuid, away_kind text)
  language plpgsql stable security definer set search_path = '' as $$
declare
  v_entities int[] := coalesce(app.entity_ids(), '{}'::int[]);
begin
  if app.user_id() is null or not app.has_perm('projects.schedule.write:entity') then
    raise exception 'projects.schedule.write is required' using errcode = '42501';
  end if;
  if not (p_entity = any (v_entities)) then
    raise exception 'the company is outside the request' using errcode = '42501';
  end if;
  if p_from is null or p_to is null or p_to <= p_from or p_to - p_from > interval '12 hours'
     or coalesce(pg_catalog.cardinality(p_people), 0) > 200 then
    raise exception 'one visit and at most 200 people' using errcode = '22023';
  end if;
  return query
    (select distinct on (e.user_id) e.user_id,
            case when r.entity_id = any (v_entities) then 'leave' end
       from public.employees e
       join public.leave_requests r on r.employee_id = e.id and r.entity_id = e.entity_id
      where e.user_id = any (p_people) and r.state = 'approved'
        and exists (select 1 from public.user_entity_roles uer
                     where uer.user_id = e.user_id and uer.entity_id = p_entity)
        and r.from_date::timestamp at time zone 'Asia/Kolkata' < p_to
        and (r.to_date + 1)::timestamp at time zone 'Asia/Kolkata'
              > greatest(p_from, app.start_of_today())
        and p_to > app.start_of_today()
        and not exists (select 1 from public.unavailability u
                         where u.leave_request_id = r.id and u.person_id = e.user_id
                           and u.starts_at < p_to and u.ends_at > p_from)
      order by e.user_id, (r.entity_id = any (v_entities)) desc)
    union all
    select distinct c.person_id, 'asked'
      from app.who_cannot_come(p_entity, p_people, p_from, p_to) c
     where c.why = 'asked'
       and exists (select 1 from public.user_entity_roles uer
                    where uer.user_id = c.person_id and uer.entity_id = p_entity);
end
$$;
--> statement-breakpoint

-- 11. app.visit_offer_busy(), the latest body, with what else keeps an engineer from coming as time
--     away: leave asked for, a last day, leave the schedule does not hold yet. The assistant offers
--     none of it, and a customer's pick of it is answered with new times. Never why.
create or replace function app.visit_offer_busy(p_project uuid, p_from timestamptz,
                                                p_to timestamptz)
  returns table (person_id uuid, kind text, item_id uuid, starts_at timestamptz,
                 ends_at timestamptz, distance_km double precision)
  language plpgsql stable security definer set search_path = '' as $$
declare
  v_entities int[] := coalesce(app.entity_ids(), '{}'::int[]);
  v_entity smallint;
  v_lat double precision;
  v_lng double precision;
begin
  if app.user_id() is null or not app.has_perm('projects.visit.propose:own') then
    raise exception 'projects.visit.propose is required' using errcode = '42501';
  end if;
  if p_from is null or p_to is null or p_to <= p_from or p_to - p_from > interval '15 days' then
    raise exception 'at most 15 days' using errcode = '22023';
  end if;
  select p.entity_id, cs.lat::double precision, cs.lng::double precision
    into v_entity, v_lat, v_lng
    from app.agent_thread_binding() b
    join public.projects p on p.entity_id = b.entity_id and p.account_id = b.account_id
    left join public.customer_sites cs on cs.id = p.site_id
   where p.id = p_project and p.state = 'active' and b.account_id is not null;
  if v_entity is null then
    raise exception 'the project is not the chat''s customer''s' using errcode = '42501';
  end if;
  return query
    with people as (
      select distinct r.user_id as id
        from public.user_entity_roles r
        join public.roles ro on ro.id = r.role_id
       where r.entity_id = v_entity and ro.key = 'field_engineer'
         and app.notice_recipient_ok(r.user_id, v_entity)
       limit 200
    ), slots as (
      select pp.id as person, s.id, s.entity_id, s.starts_at, s.ends_at, s.project_id
        from people pp
        join public.schedule_slots s on s.engineer_id = pp.id
       where s.engineer_id is not null and s.state <> 'cancelled'
         and s.starts_at >= p_from - interval '12 hours' and s.starts_at < p_to
         and s.ends_at > p_from
      union all
      select pp.id, s.id, s.entity_id, s.starts_at, s.ends_at, s.project_id
        from people pp
        join public.crew_members cm on cm.person_id = pp.id
        join public.schedule_slots s on s.crew_id = cm.crew_id
       where s.crew_id is not null and s.state <> 'cancelled'
         and s.starts_at >= p_from - interval '12 hours' and s.starts_at < p_to
         and s.ends_at > p_from
    )
    select pp.id, 'engineer'::text, null::uuid, null::timestamptz, null::timestamptz,
           null::double precision
      from people pp
    union all
    -- The great-circle distance, as distanceKm() reckons it, from the project's site; unknown for
    -- another company's visit, or a site without coordinates.
    select sl.person, 'slot'::text, sl.id, sl.starts_at, sl.ends_at,
           case when sl.entity_id = any (v_entities) and v_lat is not null and cs.lat is not null
                then 2 * 6371 * asin(least(1, sqrt(
                       power(sin(radians(cs.lat::double precision - v_lat) / 2), 2)
                       + cos(radians(v_lat)) * cos(radians(cs.lat::double precision))
                         * power(sin(radians(cs.lng::double precision - v_lng) / 2), 2))))
           end
      from slots sl
      join public.projects p on p.id = sl.project_id
      left join public.customer_sites cs on cs.id = p.site_id
    union all
    select pp.id, 'away'::text, u.id, u.starts_at, u.ends_at, null::double precision
      from people pp
      join public.unavailability u on u.person_id = pp.id
     where u.starts_at >= p_from - interval '90 days' and u.starts_at < p_to
       and u.ends_at > p_from
    union all
    select c.person_id, 'away'::text, null::uuid, c.starts_at, c.ends_at, null::double precision
      from (select pg_catalog.array_agg(pp.id) as ids from people pp) a
     cross join lateral app.who_cannot_come(v_entity, a.ids, p_from, p_to) c;
end
$$;
--> statement-breakpoint

-- 12. app.notice_visit_people(), as it stands, without whoever can open the visit's project no more:
--     a visit is not told to them as theirs.
create or replace function app.notice_visit_people(p_entity smallint, p_slot uuid)
  returns table (user_id uuid, project_id uuid, state text, starts_at timestamptz)
  language plpgsql stable security definer set search_path = '' as $$
#variable_conflict use_column
begin
  perform app.require_notice_sender(p_entity);
  return query
    select w.uid, s.project_id, s.state, s.starts_at
      from public.schedule_slots s
      join lateral (
        select s.engineer_id as uid where s.engineer_id is not null
        union
        select cm.person_id from public.crew_members cm
         where cm.crew_id = s.crew_id and cm.entity_id = s.entity_id) w on true
     where s.id = p_slot
       and s.entity_id = p_entity
       and app.notice_recipient_ok(w.uid, p_entity)
       and not exists (select 1
                         from app.who_cannot_come(p_entity, array[w.uid], s.starts_at, s.ends_at) c
                        where c.why in ('no_role', 'left'))
     order by w.uid;
end
$$;
