-- Leave cut short, after its reviews (docs/03-roadmap-appendix/phase5.md §6.4, DATABASE §4.1 and
-- §6.8, SECURITY §3.2 and §3.3): the days that stay are counted afresh; whoever books visits is
-- told leave from today on, for a person who goes on visits in any company, and the save of a visit
-- or a crew names leave the schedule does not hold yet.

-- 1. The guard on a leave request, the latest body with one bound changed: the days that stay are
--    the working days of the days kept as the calendar and the shift stand now, so they are no
--    more than the leave had and no more than the dates kept, and there is at least part of one.
create or replace function app.leave_requests_guard() returns trigger
  language plpgsql set search_path = '' as $$
declare
  v_user uuid := app.user_id();
  v_employee_user uuid;
  v_manager uuid;
begin
  if old.state = 'approved' and new.state in ('approved', 'cancelled')
     and (new.state, new.to_date, new.days, new.withdrawn_by, new.withdrawn_at, new.withdraw_reason,
          new.approved_to_date)
         is distinct from
         (old.state, old.to_date, old.days, old.withdrawn_by, old.withdrawn_at, old.withdraw_reason,
          old.approved_to_date) then
    if v_user is null or not app.request_is_person()
       or not app.has_perm('hr.employee.write:all') then
      raise exception 'approved leave is cancelled by HR' using errcode = '42501';
    end if;
    if (new.decided_by, new.decided_at, new.decision_note)
       is distinct from (old.decided_by, old.decided_at, old.decision_note) then
      raise exception 'cancelling leave keeps its approval' using errcode = '42501';
    end if;
    if new.withdrawn_by is distinct from v_user or new.withdrawn_at is null
       or new.withdraw_reason is null
       or new.approved_to_date is distinct from coalesce(old.approved_to_date, old.to_date) then
      raise exception 'a cancellation says who, when, why and the approved last day'
        using errcode = '42501';
    end if;
    select e.user_id into v_employee_user
      from public.employees e
     where e.id = new.employee_id and e.entity_id = new.entity_id;
    if v_employee_user is not null and v_employee_user = v_user then
      raise exception 'nobody cancels their own approved leave' using errcode = '42501';
    end if;
    if new.state = 'cancelled' then
      if (new.to_date, new.days) is distinct from (old.to_date, old.days) then
        raise exception 'cancelled leave keeps its days' using errcode = '42501';
      end if;
    elsif new.to_date >= old.to_date or new.to_date < new.from_date
          or new.days > old.days or new.days <= 0
          or new.days > new.to_date - new.from_date + 1 then
      raise exception 'approved leave is only shortened, from its end' using errcode = '42501';
    end if;
    return new;
  end if;
  if (new.to_date, new.days, new.withdrawn_by, new.withdrawn_at, new.withdraw_reason,
      new.approved_to_date)
     is distinct from
     (old.to_date, old.days, old.withdrawn_by, old.withdrawn_at, old.withdraw_reason,
      old.approved_to_date) then
    raise exception 'the days of leave change only as approved leave is cancelled'
      using errcode = '42501';
  end if;
  if new.state is not distinct from old.state then
    if new.decided_by is distinct from old.decided_by
       or new.decided_at is distinct from old.decided_at
       or new.decision_note is distinct from old.decision_note then
      raise exception 'a decision on leave changes its state' using errcode = '42501';
    end if;
    return new;
  end if;
  if old.state <> 'requested' then
    raise exception 'the leave request is already decided' using errcode = '42501';
  end if;
  if v_user is null or new.decided_by is distinct from v_user then
    raise exception 'a decision on leave is recorded as its maker' using errcode = '42501';
  end if;
  select e.user_id, e.manager_id into v_employee_user, v_manager
    from public.employees e
   where e.id = new.employee_id and e.entity_id = new.entity_id;
  if new.state in ('approved', 'rejected') then
    if v_employee_user is not null and v_employee_user = v_user then
      raise exception 'nobody decides their own leave' using errcode = '42501';
    end if;
    if not (app.has_perm('hr.leave.approve:entity')
            or (app.has_perm('hr.leave.approve:team') and app.hr_manages(v_manager))) then
      raise exception 'the leave is outside the approver''s scope' using errcode = '42501';
    end if;
    if new.state = 'approved' and old.requested_by = v_user
       and not app.leave_sole_approver(new.id) then
      raise exception 'whoever asked for the leave does not approve it' using errcode = '42501';
    end if;
  elsif new.state = 'cancelled' then
    if not (old.requested_by = v_user
            or (v_employee_user is not null and v_employee_user = v_user)
            or (app.has_perm('hr.employee.write:all')
                and old.requested_by is distinct from v_employee_user)) then
      raise exception 'only the person who asked, or HR for its own requests, takes the leave back'
        using errcode = '42501';
    end if;
  else
    raise exception 'the leave request cannot go back' using errcode = '42501';
  end if;
  return new;
end
$$;
--> statement-breakpoint

-- 2. Whether a person goes on visits whatever is booked: a Field Engineer of any company, or a
--    member of a crew still on the board of a company they have a role in. Only the definers below
--    run it.
create or replace function app.on_visit_board(p_person uuid) returns boolean
  language sql stable security definer set search_path = '' as $$
  select exists (
    select 1
      from public.user_entity_roles uer
      join public.roles ro on ro.id = uer.role_id
     where uer.user_id = p_person
       and (ro.key = 'field_engineer'
            or exists (select 1 from public.crew_members cm
                         join public.crews c on c.id = cm.crew_id
                        where cm.person_id = p_person and c.entity_id = uer.entity_id
                          and c.archived_at is null)))
$$;
--> statement-breakpoint
revoke execute on function app.on_visit_board(uuid)
  from public, app_user, app_reader, readonly_reporter;
--> statement-breakpoint

-- 3. Whether a person goes on visits, judged over every company, since their leave in one company
--    clashes with a visit of another: the rule above, or a visit still ahead of them, by name or in
--    its crew, proposed or booked and not over, whatever their role is by now. A visit lasts at
--    most 12 hours (schedule_slots_time_check), which bounds the two probes. It takes the place of
--    the function that judged one company. Only the definers below run it.
create or replace function app.goes_on_visits(p_person uuid) returns boolean
  language sql stable security definer set search_path = '' as $$
  select app.on_visit_board(p_person)
  or exists (
    select 1 from public.schedule_slots s
     where s.engineer_id = p_person and s.engineer_id is not null
       and s.state <> 'cancelled' and s.state in ('proposed', 'confirmed')
       and s.starts_at > pg_catalog.now() - interval '12 hours' and s.ends_at > pg_catalog.now())
  or exists (
    select 1
      from public.crew_members cm
      join public.schedule_slots s on s.crew_id = cm.crew_id
     where cm.person_id = p_person and s.crew_id is not null
       and s.state <> 'cancelled' and s.state in ('proposed', 'confirmed')
       and s.starts_at > pg_catalog.now() - interval '12 hours' and s.ends_at > pg_catalog.now())
$$;
--> statement-breakpoint
revoke execute on function app.goes_on_visits(uuid)
  from public, app_user, app_reader, readonly_reporter;
--> statement-breakpoint

-- 4. The guard on time away, the latest body with that function.
create or replace function app.unavailability_guard() returns trigger
  language plpgsql security definer set search_path = '' as $$
begin
  if app.user_id() is not null then
    if (tg_op = 'INSERT' and new.leave_request_id is not null)
       or (tg_op = 'DELETE' and old.leave_request_id is not null and not app.request_is_person()) then
      if app.request_is_person() or not app.has_perm('projects.unavailability.process:entity') then
        raise exception 'only the platform records time away for a leave'
          using errcode = 'insufficient_privilege';
      end if;
    elsif not app.request_is_person() then
      raise exception 'only a person records time away' using errcode = 'insufficient_privilege';
    elsif tg_op = 'DELETE' and old.leave_request_id is not null then
      raise exception 'the time away of an approved leave is not removed by hand'
        using errcode = 'check_violation', constraint = 'unavailability_approved_leave';
    end if;
  end if;
  if tg_op = 'DELETE' then
    return old;
  end if;
  if not exists (select 1 from public.user_entity_roles r
                  where r.user_id = new.person_id and r.entity_id = new.entity_id)
     and not (new.leave_request_id is not null
              and app.goes_on_visits(new.person_id)) then
    raise exception 'the person is not of the company'
      using errcode = 'check_violation', constraint = 'unavailability_person_outside';
  end if;
  return new;
end
$$;
--> statement-breakpoint

-- 5. Midnight in India at the start of today: leave that ends by then is over, and nobody who books
--    visits is told of it.
create or replace function app.start_of_today() returns timestamptz
  language sql stable set search_path = '' as $$
  select pg_catalog.date_trunc('day', pg_catalog.now() at time zone 'Asia/Kolkata')
         at time zone 'Asia/Kolkata'
$$;
--> statement-breakpoint
revoke execute on function app.start_of_today() from public, readonly_reporter;
--> statement-breakpoint
grant execute on function app.start_of_today() to app_user, app_reader;
--> statement-breakpoint

-- 6. The time away the leaves named stand for: one stretch for each 90 days of each approved leave
--    of a person who signs in and goes on visits, and none otherwise. A stretch that is over is
--    left out, and one under way starts today. `begins_at` is where the stretch began, so a row
--    written before the leave started stays as it is. Only the definer below runs it.
drop function app.leave_stretches(smallint, uuid[]);
--> statement-breakpoint
create function app.leave_stretches(p_entity smallint, p_requests uuid[])
  returns table (leave_id uuid, person_id uuid, begins_at timestamptz, starts_at timestamptz,
                 ends_at timestamptz)
  language sql stable security definer set search_path = '' as $$
  select x.leave_id, x.person_id, x.begins_at,
         greatest(x.begins_at, app.start_of_today()), x.ends_at
    from (
      select r.id as leave_id, e.user_id as person_id,
             (r.from_date + n)::timestamp at time zone 'Asia/Kolkata' as begins_at,
             least(r.from_date + n + 90, r.to_date + 1)::timestamp at time zone 'Asia/Kolkata'
               as ends_at
        from public.leave_requests r
        join public.employees e on e.id = r.employee_id and e.entity_id = r.entity_id
        cross join lateral pg_catalog.generate_series(0, r.to_date - r.from_date, 90) as n
       where r.id = any (p_requests) and r.entity_id = p_entity and r.state = 'approved'
         and e.user_id is not null and app.goes_on_visits(e.user_id)) x
   where x.ends_at > app.start_of_today()
$$;
--> statement-breakpoint
revoke execute on function app.leave_stretches(smallint, uuid[])
  from public, app_user, app_reader, readonly_reporter;
--> statement-breakpoint

-- 7. Makes the time away of the leaves named equal those stretches, the latest body with one
--    change: a row of the same person with the same end that began no later than the stretch now
--    starts is the right one, so leave under way is not written again every day.
create or replace function app.sync_leave_unavailability(p_entity smallint, p_requests uuid[])
  returns table (change text, away_id uuid, away_leave uuid, away_person uuid,
                 away_from timestamptz, away_to timestamptz)
  language plpgsql volatile security definer set search_path = '' as $$
declare
  v_person uuid;
begin
  perform 1 from public.leave_requests r
    where r.id = any (p_requests) and r.entity_id = p_entity
    order by r.id for no key update;
  perform 1 from public.employees e
    where e.entity_id = p_entity
      and e.id in (select r.employee_id from public.leave_requests r
                    where r.id = any (p_requests) and r.entity_id = p_entity)
    order by e.id for share;
  for v_person in
    select x.person
      from (select e.user_id as person
              from public.leave_requests r
              join public.employees e on e.id = r.employee_id and e.entity_id = r.entity_id
             where r.id = any (p_requests) and r.entity_id = p_entity and e.user_id is not null
            union
            select u.person_id
              from public.unavailability u
             where u.leave_request_id = any (p_requests) and u.entity_id = p_entity) x
     order by x.person
  loop
    perform pg_catalog.pg_advisory_xact_lock(
      pg_catalog.hashtextextended('schedule:' || v_person::text, 0));
  end loop;
  return query
    with wanted as materialized (
      select * from app.leave_stretches(p_entity, p_requests)
    )
    delete from public.unavailability u
     where u.leave_request_id = any (p_requests) and u.entity_id = p_entity
       and not exists (select 1 from wanted w
                        where w.leave_id = u.leave_request_id and w.person_id = u.person_id
                          and w.ends_at = u.ends_at
                          and u.starts_at between w.begins_at and w.starts_at)
    returning 'removed'::text, u.id, u.leave_request_id, u.person_id, u.starts_at, u.ends_at;
  return query
    insert into public.unavailability as u
      (id, entity_id, person_id, starts_at, ends_at, kind, leave_request_id, created_by)
    select app.uuid_v7(), p_entity, w.person_id, w.starts_at, w.ends_at, 'leave', w.leave_id,
           app.user_id()
      from app.leave_stretches(p_entity, p_requests) w
     where not exists (select 1 from public.unavailability h
                        where h.leave_request_id = w.leave_id and h.person_id = w.person_id
                          and h.ends_at = w.ends_at
                          and h.starts_at between w.begins_at and w.starts_at)
    on conflict (leave_request_id, starts_at) where leave_request_id is not null do nothing
    returning 'added'::text, u.id, u.leave_request_id, u.person_id, u.starts_at, u.ends_at;
end
$$;
--> statement-breakpoint

-- 8. The daily run, the latest body with one reason more: leave that is over comes off as well.
create or replace function app.settle_leave_unavailability(p_entity smallint)
  returns table (change text, away_id uuid, away_leave uuid, away_person uuid,
                 away_from timestamptz, away_to timestamptz)
  language plpgsql volatile security definer set search_path = '' as $$
declare
  v_requests uuid[];
begin
  if app.user_id() is null or not app.has_perm('projects.unavailability.process:entity') then
    raise exception 'projects.unavailability.process is required' using errcode = '42501';
  end if;
  if not (p_entity = any (coalesce(app.entity_ids(), '{}'::int[]))) then
    raise exception 'the company is outside the request' using errcode = '42501';
  end if;
  v_requests := array(
    with rows as materialized (
      select u.leave_request_id, u.person_id, u.ends_at
        from public.unavailability u
       where u.entity_id = p_entity and u.leave_request_id is not null
    ), settled as materialized (
      select p.person_id
        from (select distinct r.person_id from rows r) p
       where not app.goes_on_visits(p.person_id)
    )
    select distinct r.leave_request_id
      from rows r
     where r.ends_at <= app.start_of_today()
        or r.person_id in (select s.person_id from settled s));
  return query select * from app.sync_leave_unavailability(p_entity, v_requests);
end
$$;
--> statement-breakpoint

-- 9. Which companies hold leave of a person, for the platform's worker: after a visit, a crew or a
--    role of one company changed, their leave is put right in each. Company ids alone.
create function app.person_leave_companies(p_person uuid)
  returns table (entity_id smallint)
  language plpgsql stable security definer set search_path = '' as $$
begin
  if app.user_id() is null or not app.has_perm('projects.unavailability.process:entity') then
    raise exception 'projects.unavailability.process is required' using errcode = '42501';
  end if;
  return query
    select e.entity_id
      from public.employees e
     where e.user_id = p_person
       and exists (select 1 from public.leave_requests r
                    where r.employee_id = e.id and r.entity_id = e.entity_id
                      and r.state = 'approved')
    union
    select u.entity_id
      from public.unavailability u
     where u.person_id = p_person and u.leave_request_id is not null
     order by 1;
end
$$;
--> statement-breakpoint
revoke execute on function app.person_leave_companies(uuid) from public, readonly_reporter;
--> statement-breakpoint
grant execute on function app.person_leave_companies(uuid) to app_user, app_reader;
--> statement-breakpoint

-- 10. The people on visits of a company who go on visits for no other reason, for the commands that
--     make, move, cancel or finish a visit, or end its project: their leave comes on the schedule
--     and goes off it with the visit alone. Ids alone. Whoever ends a project, records a visit done
--     or cancels a project for its order reads neither every crew nor other people's roles; a
--     person holding projects.write for their own work asks it of the visits they are on.
create function app.visit_only_people(p_entity smallint, p_slots uuid[])
  returns table (person_id uuid)
  language plpgsql stable security definer set search_path = '' as $$
declare
  v_user uuid := app.user_id();
  v_every boolean := app.has_perm('projects.schedule.write:entity')
                     or app.has_perm('projects.write:entity') or app.has_perm('projects.draft:entity');
begin
  if v_user is null or not (v_every or app.has_perm('projects.write:own')) then
    raise exception 'projects.schedule.write, projects.write or projects.draft is required'
      using errcode = '42501';
  end if;
  if not (p_entity = any (coalesce(app.entity_ids(), '{}'::int[]))) then
    raise exception 'the company is outside the request' using errcode = '42501';
  end if;
  return query
    with slots as (
      select s.engineer_id, s.crew_id
        from public.schedule_slots s
       where s.id = any (p_slots) and s.entity_id = p_entity
         and (v_every or s.engineer_id = v_user
              or exists (select 1 from public.crew_members me
                          where me.crew_id = s.crew_id and me.person_id = v_user))
    ), people as (
      select s.engineer_id as id from slots s where s.engineer_id is not null
      union
      select cm.person_id from slots s join public.crew_members cm on cm.crew_id = s.crew_id
    )
    select p.id from people p where not app.on_visit_board(p.id) order by p.id;
end
$$;
--> statement-breakpoint
revoke execute on function app.visit_only_people(smallint, uuid[]) from public, readonly_reporter;
--> statement-breakpoint
grant execute on function app.visit_only_people(smallint, uuid[]) to app_user;
--> statement-breakpoint

-- 11. Approved leave the schedule does not hold yet that meets a visit about to be saved, for each
--     of its people: somebody who goes on visits from this save on has none there until its event is
--     worked. For the company's schedulers, for its own people and one visit's time at most
--     (schedule_slots_time_check), and never for days gone by. It answers who and, for a company of
--     the request, that it is leave; no date, no type and no reason.
create function app.leave_meeting_visit(p_entity smallint, p_people uuid[], p_from timestamptz,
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
    select distinct on (e.user_id) e.user_id,
           case when r.entity_id = any (v_entities) then 'leave' end
      from public.employees e
      join public.leave_requests r on r.employee_id = e.id and r.entity_id = e.entity_id
     where e.user_id = any (p_people) and r.state = 'approved'
       and exists (select 1 from public.user_entity_roles uer
                    where uer.user_id = e.user_id and uer.entity_id = p_entity)
       and r.from_date::timestamp at time zone 'Asia/Kolkata' < p_to
       and (r.to_date + 1)::timestamp at time zone 'Asia/Kolkata'
             > greatest(p_from, app.start_of_today())
       and not exists (select 1 from public.unavailability u
                        where u.leave_request_id = r.id and u.person_id = e.user_id
                          and u.starts_at < p_to and u.ends_at > p_from)
     order by e.user_id, (r.entity_id = any (v_entities)) desc;
end
$$;
--> statement-breakpoint
revoke execute on function app.leave_meeting_visit(smallint, uuid[], timestamptz, timestamptz)
  from public, readonly_reporter;
--> statement-breakpoint
grant execute on function app.leave_meeting_visit(smallint, uuid[], timestamptz, timestamptz)
  to app_user;
--> statement-breakpoint

-- 12. When people are busy, the latest body with one change: approved leave is told from today on.
create or replace function app.schedule_busy(p_people uuid[], p_from timestamptz, p_to timestamptz)
  returns table (person_id uuid, kind text, item_id uuid, entity_id smallint,
                 starts_at timestamptz, ends_at timestamptz, lat numeric, lng numeric,
                 away_kind text)
  language plpgsql stable security definer set search_path = '' as $$
declare
  v_entities int[] := coalesce(app.entity_ids(), '{}'::int[]);
begin
  if app.user_id() is null
     or not (app.has_perm('projects.schedule.write:entity') or app.has_perm('projects.read:entity')) then
    raise exception 'projects.schedule.write or projects.read for the company is required'
      using errcode = '42501';
  end if;
  if p_from is null or p_to is null or p_to <= p_from or p_to - p_from > interval '15 days'
     or coalesce(pg_catalog.cardinality(p_people), 0) > 200 then
    raise exception 'at most 15 days and 200 people' using errcode = '22023';
  end if;
  return query
    with people as (
      select distinct x.id
        from pg_catalog.unnest(p_people) as x(id)
       where exists (select 1 from public.user_entity_roles r
                      where r.user_id = x.id and r.entity_id = any (v_entities))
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
    select sl.person, 'slot'::text, sl.id, sl.entity_id, sl.starts_at, sl.ends_at,
           case when sl.entity_id = any (v_entities) then cs.lat end,
           case when sl.entity_id = any (v_entities) then cs.lng end,
           null::text
      from slots sl
      join public.projects p on p.id = sl.project_id
      left join public.customer_sites cs on cs.id = p.site_id
    union all
    select pp.id, 'away'::text, u.id, u.entity_id,
           case when u.leave_request_id is null then u.starts_at
                else greatest(u.starts_at, app.start_of_today()) end,
           u.ends_at, null::numeric,
           null::numeric, case when u.entity_id = any (v_entities) then u.kind end
      from people pp
      join public.unavailability u on u.person_id = pp.id
     where u.starts_at >= p_from - interval '90 days' and u.starts_at < p_to
       and u.ends_at > p_from
       and (u.leave_request_id is null or u.ends_at > app.start_of_today());
end
$$;
--> statement-breakpoint

-- 13. Who reads time away: as before, but approved leave that is over is read by the person alone.
drop policy unavailability_read on unavailability;
--> statement-breakpoint
create policy unavailability_read on unavailability for select to app_user, app_reader using (
  entity_id = any ((select app.entity_ids())::int[])
  and (((select app.has_perm('projects.schedule.write:entity'))
        and (leave_request_id is null or ends_at > (select app.start_of_today())))
       or person_id = (select app.user_id())));
--> statement-breakpoint

-- 14. Whether a leave stands on the visit schedule, or is about to, for the question HR confirms
--     before cancelling it. For whoever may cancel approved leave, in the leave's company.
create function app.leave_on_schedule(p_request uuid) returns boolean
  language plpgsql stable security definer set search_path = '' as $$
declare
  v_entity smallint;
begin
  if app.user_id() is null or not app.has_perm('hr.employee.write:all') then
    raise exception 'hr.employee.write is required' using errcode = '42501';
  end if;
  select r.entity_id into v_entity
    from public.leave_requests r
   where r.id = p_request and r.entity_id = any (coalesce(app.entity_ids(), '{}'::int[]));
  if not found then
    raise exception 'the leave is outside the request' using errcode = '42501';
  end if;
  return exists (select 1 from app.leave_stretches(v_entity, array[p_request]));
end
$$;
--> statement-breakpoint
revoke execute on function app.leave_on_schedule(uuid) from public, readonly_reporter;
--> statement-breakpoint
grant execute on function app.leave_on_schedule(uuid) to app_user, app_reader;
--> statement-breakpoint

-- 15. The rows already written follow: leave that is over, or of somebody who goes on no visits,
--     comes off, and leave to come of somebody who goes on visits in another company comes on.
delete from public.unavailability u
 where u.leave_request_id is not null
   and (u.ends_at <= app.start_of_today() or not app.goes_on_visits(u.person_id));
--> statement-breakpoint
insert into public.unavailability
  (id, entity_id, person_id, starts_at, ends_at, kind, leave_request_id, created_by)
select app.uuid_v7(), r.entity_id, w.person_id, w.starts_at, w.ends_at, 'leave', r.id, r.decided_by
  from public.leave_requests r
 cross join lateral app.leave_stretches(r.entity_id, array[r.id]) w
 where r.state = 'approved' and r.decided_by is not null
   and not exists (select 1 from public.unavailability u where u.leave_request_id = r.id);
--> statement-breakpoint
drop function app.goes_on_visits(smallint, uuid);
