-- Cancelling approved leave (docs/03-roadmap-appendix/phase5.md §6.4, DATABASE §4.1 and §6.8,
-- SECURITY §3.2 and §3.3): HR cancels approved leave whole or after a last day kept, the days go
-- back to the balance, and the time away on the visit schedule follows. Leave HR asks for on behalf
-- of someone is approved by a second person. The schedule holds the leave only of people who go on
-- visits.

-- 1. Whether the caller, an Executive of the request's company, is the only person there who may
--    approve this leave: nobody else active in the company holds hr.leave.approve for the company,
--    or for their team as the person's manager in post. The person themselves never counts, since
--    nobody decides their own leave. The approval's guard and command ask it when the caller typed
--    the request; the policies cannot, as nobody but an admin reads other people's roles.
create or replace function app.leave_sole_approver(p_request uuid) returns boolean
  language plpgsql stable security definer set search_path = '' as $$
declare
  v_user uuid := app.user_id();
  v_entity smallint;
  v_employee_user uuid;
  v_manager uuid;
begin
  if v_user is null or not app.has_perm('hr.leave.approve:team') then
    raise exception 'hr.leave.approve is required' using errcode = '42501';
  end if;
  select r.entity_id, e.user_id, e.manager_id into v_entity, v_employee_user, v_manager
    from public.leave_requests r
    join public.employees e on e.id = r.employee_id and e.entity_id = r.entity_id
   where r.id = p_request and r.entity_id = any (coalesce(app.entity_ids(), '{}'::int[]));
  if not found then
    raise exception 'the leave is outside the request' using errcode = '42501';
  end if;
  if not exists (select 1 from public.user_entity_roles uer
                   join public.roles ro on ro.id = uer.role_id and ro.archived_at is null
                  where uer.user_id = v_user and uer.entity_id = v_entity
                    and ro.key = 'executive') then
    return false;
  end if;
  return not exists (
    select 1
      from public.user_entity_roles uer
      join public.users u on u.id = uer.user_id and u.status = 'active'
      join public.roles ro on ro.id = uer.role_id and ro.archived_at is null
      join public.role_permissions rp on rp.role_id = ro.id
                                     and rp.permission_key = 'hr.leave.approve'
     where uer.entity_id = v_entity and uer.user_id <> v_user
       and uer.user_id is distinct from v_employee_user
       and (rp.scope in ('entity', 'all')
            or (rp.scope = 'team'
                and exists (select 1 from public.employees m
                             where m.id = v_manager and m.user_id = uer.user_id and m.active))));
end
$$;
--> statement-breakpoint
revoke execute on function app.leave_sole_approver(uuid) from public, readonly_reporter;
--> statement-breakpoint
grant execute on function app.leave_sole_approver(uuid) to app_user, app_reader;
--> statement-breakpoint

-- 2. The guard on a leave request, HR1's body with three changes:
--    - approved leave may be cancelled, or shortened to an earlier last day, by a person holding
--      hr.employee.write for every company, never on their own leave. The approval stays as it was
--      made, the last day it was approved to is kept, and the days fall by no more than the days
--      cut off. The last day, the days and the cancellation's columns change in no other way.
--    - whoever typed a request does not approve it, but for an Executive who is the only person in
--      the company who may (app.leave_sole_approver()).
--    - a waiting request HR made for someone is taken back by any holder of hr.employee.write for
--      every company; one the person made stays theirs.
--    Invoker rights, as before: the employee row is the one the update policy let the caller read.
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
          or new.days > old.days or old.days - new.days > old.to_date - new.to_date then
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
grant update (to_date, days, withdrawn_by, withdrawn_at, withdraw_reason, approved_to_date)
  on leave_requests to app_user;
--> statement-breakpoint

-- 3. Days given back (`return`): written by whoever cancelled the leave, naming it. The policy is
--    HR1's with that kind; a policy on leave_balances cannot read leave_balances, so the trigger
--    below holds the sum.
drop policy leave_balances_insert on leave_balances;
--> statement-breakpoint
create policy leave_balances_insert on leave_balances for insert to app_user with check (
  entity_id = any ((select app.entity_ids())::int[])
  and created_by = (select app.user_id())
  and exists (select 1 from leave_types t
               where t.id = leave_balances.leave_type_id
                 and (t.entity_id is null or t.entity_id = leave_balances.entity_id))
  and ((kind in ('grant', 'adjust')
        and (select app.has_perm('hr.employee.write:all'))
        and exists (select 1 from employees e
                     where e.id = leave_balances.employee_id
                       and e.entity_id = leave_balances.entity_id))
       or (kind = 'use'
           and exists (select 1 from leave_requests r
                        where r.id = leave_balances.leave_request_id
                          and r.entity_id = leave_balances.entity_id
                          and r.employee_id = leave_balances.employee_id
                          and r.leave_type_id = leave_balances.leave_type_id
                          and r.state = 'approved'
                          and r.decided_by = (select app.user_id())
                          and leave_balances.days = -r.days))
       or (kind = 'return'
           and (select app.has_perm('hr.employee.write:all'))
           and exists (select 1 from leave_requests r
                        where r.id = leave_balances.leave_request_id
                          and r.entity_id = leave_balances.entity_id
                          and r.employee_id = leave_balances.employee_id
                          and r.leave_type_id = leave_balances.leave_type_id
                          and r.withdrawn_by = (select app.user_id())))));
--> statement-breakpoint
-- A request's `use` and `return` rows add up to minus the days that still stand: its days while it
-- is approved, none once it is cancelled. So a day is given back once, whatever writes it. The
-- request is held first, so two returns written at once are added up one after the other.
create or replace function app.leave_balances_return_guard() returns trigger
  language plpgsql security definer set search_path = '' as $$
declare
  v_state text;
  v_days numeric;
  v_sum numeric;
begin
  if app.user_id() is not null
     and not (app.has_perm('hr.employee.write:all')
              and new.entity_id = any (coalesce(app.entity_ids(), '{}'::int[]))) then
    raise exception 'days of leave are given back by HR' using errcode = '42501';
  end if;
  select r.state, r.days into v_state, v_days
    from public.leave_requests r
   where r.id = new.leave_request_id and r.entity_id = new.entity_id
     and r.employee_id = new.employee_id and r.leave_type_id = new.leave_type_id
     and r.withdrawn_by is not null
     for no key update;
  if not found then
    raise exception 'days are given back only for leave that was cancelled'
      using errcode = 'check_violation', constraint = 'leave_balances_return_sum';
  end if;
  select coalesce(sum(b.days), 0) into v_sum
    from public.leave_balances b where b.leave_request_id = new.leave_request_id;
  if v_sum + new.days <> (case v_state when 'approved' then -v_days else 0 end) then
    raise exception 'the days given back do not match the days cancelled'
      using errcode = 'check_violation', constraint = 'leave_balances_return_sum';
  end if;
  return new;
end
$$;
--> statement-breakpoint
revoke execute on function app.leave_balances_return_guard() from public, readonly_reporter;
--> statement-breakpoint
create trigger leave_balances_return_guard before insert on leave_balances
  for each row when (new.kind = 'return') execute function app.leave_balances_return_guard();
--> statement-breakpoint

-- 4. Whether a person goes on visits in a company: the rule its board lists people by, a Field
--    Engineer of the company or a member of a crew still on the board, in both cases with a role
--    in the company; or a visit of the company still ahead of them, by name or in its crew, on the
--    board or archived, proposed or booked and not over, whatever their role is by now. So the
--    clash of a visit with a leave stays named until the visit has passed or is somebody else's.
--    A visit lasts at most 12 hours (schedule_slots_time_check), which bounds the two probes.
--    Only the definers below run it.
create or replace function app.goes_on_visits(p_entity smallint, p_person uuid) returns boolean
  language sql stable security definer set search_path = '' as $$
  select exists (
    select 1
      from public.user_entity_roles uer
      join public.roles ro on ro.id = uer.role_id
     where uer.user_id = p_person and uer.entity_id = p_entity
       and (ro.key = 'field_engineer'
            or exists (select 1 from public.crew_members cm
                         join public.crews c on c.id = cm.crew_id
                        where cm.person_id = p_person and c.entity_id = p_entity
                          and c.archived_at is null)))
  or exists (
    select 1 from public.schedule_slots s
     where s.engineer_id = p_person and s.engineer_id is not null and s.entity_id = p_entity
       and s.state <> 'cancelled' and s.state in ('proposed', 'confirmed')
       and s.starts_at > pg_catalog.now() - interval '12 hours' and s.ends_at > pg_catalog.now())
  or exists (
    select 1
      from public.crew_members cm
      join public.schedule_slots s on s.crew_id = cm.crew_id
     where cm.person_id = p_person and s.crew_id is not null and s.entity_id = p_entity
       and s.state <> 'cancelled' and s.state in ('proposed', 'confirmed')
       and s.starts_at > pg_catalog.now() - interval '12 hours' and s.ends_at > pg_catalog.now())
$$;
--> statement-breakpoint
revoke execute on function app.goes_on_visits(smallint, uuid)
  from public, app_user, app_reader, readonly_reporter;
--> statement-breakpoint

-- 5. The guard on time away, the latest body with one case more: the platform, holding
--    projects.unavailability.process, removes a row that names a leave. A person still removes no
--    such row, and the platform none that a person recorded. A person who left the company with a
--    visit there still ahead keeps the row of their leave.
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
              and app.goes_on_visits(new.entity_id, new.person_id)) then
    raise exception 'the person is not of the company'
      using errcode = 'check_violation', constraint = 'unavailability_person_outside';
  end if;
  return new;
end
$$;
--> statement-breakpoint

-- 6. The time away the leaves named stand for: one stretch for each 90 days of each approved leave
--    of a person who signs in and goes on visits in the company, and none otherwise. The days run
--    from midnight in India at the start of the first day to midnight at the end of the last, days
--    off between them included (unavailability_time_check bounds a stretch). Only the definer
--    below runs it.
create or replace function app.leave_stretches(p_entity smallint, p_requests uuid[])
  returns table (leave_id uuid, person_id uuid, starts_at timestamptz, ends_at timestamptz)
  language sql stable security definer set search_path = '' as $$
  select r.id, e.user_id,
         (r.from_date + n)::timestamp at time zone 'Asia/Kolkata',
         least(r.from_date + n + 90, r.to_date + 1)::timestamp at time zone 'Asia/Kolkata'
    from public.leave_requests r
    join public.employees e on e.id = r.employee_id and e.entity_id = r.entity_id
    cross join lateral pg_catalog.generate_series(0, r.to_date - r.from_date, 90) as n
   where r.id = any (p_requests) and r.entity_id = p_entity and r.state = 'approved'
     and e.user_id is not null and app.goes_on_visits(p_entity, e.user_id)
$$;
--> statement-breakpoint
revoke execute on function app.leave_stretches(smallint, uuid[])
  from public, app_user, app_reader, readonly_reporter;
--> statement-breakpoint

-- 7. Makes the time away of the leaves named equal those stretches. The person, the days and the
--    state are read here, never given by the caller, so run twice, or for events in any order, it
--    ends the same. Answers what it removed and added.
--    Its locks, always in this order: the leaves by id, in a mode two runs do not share; then the
--    staff records by id, so a sign-in being changed is waited for; then the people's schedules in
--    lockPeople()'s order, so a visit booked at that moment is checked against one truth. Each is
--    read again in a statement of its own after its lock.
--    Only the three definers below run it.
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
                          and w.starts_at = u.starts_at and w.ends_at = u.ends_at)
    returning 'removed'::text, u.id, u.leave_request_id, u.person_id, u.starts_at, u.ends_at;
  return query
    insert into public.unavailability as u
      (id, entity_id, person_id, starts_at, ends_at, kind, leave_request_id, created_by)
    select app.uuid_v7(), p_entity, w.person_id, w.starts_at, w.ends_at, 'leave', w.leave_id,
           app.user_id()
      from app.leave_stretches(p_entity, p_requests) w
    on conflict (leave_request_id, starts_at) where leave_request_id is not null do nothing
    returning 'added'::text, u.id, u.leave_request_id, u.person_id, u.starts_at, u.ends_at;
end
$$;
--> statement-breakpoint
revoke execute on function app.sync_leave_unavailability(smallint, uuid[])
  from public, app_user, app_reader, readonly_reporter;
--> statement-breakpoint

-- 8. The three ways in, for the platform's worker (projects.unavailability.process, platform-only),
--    each for a company of the request.
--    app.record_leave_unavailability(entity, leave): one leave, after its approval or its
--    cancellation, in place of the definer that only added rows. Another company's leave, or none,
--    answers nothing.
drop function app.record_leave_unavailability(smallint, uuid);
--> statement-breakpoint
create function app.record_leave_unavailability(p_entity smallint, p_request uuid)
  returns table (change text, away_id uuid, away_leave uuid, away_person uuid,
                 away_from timestamptz, away_to timestamptz)
  language plpgsql volatile security definer set search_path = '' as $$
begin
  if app.user_id() is null or not app.has_perm('projects.unavailability.process:entity') then
    raise exception 'projects.unavailability.process is required' using errcode = '42501';
  end if;
  if not (p_entity = any (coalesce(app.entity_ids(), '{}'::int[]))) then
    raise exception 'the company is outside the request' using errcode = '42501';
  end if;
  return query select * from app.sync_leave_unavailability(p_entity, array[p_request]);
end
$$;
--> statement-breakpoint
revoke execute on function app.record_leave_unavailability(smallint, uuid) from public, readonly_reporter;
--> statement-breakpoint
grant execute on function app.record_leave_unavailability(smallint, uuid) to app_user;
--> statement-breakpoint
--    app.record_person_leave_unavailability(entity, employee, person): every leave of one person,
--    past leave too, after their sign-in is linked, corrected or taken away (their staff record),
--    or after they start or stop going on visits (their sign-in). Exactly one of the two is named.
--    The rows the leaves already have are looked at as well, so none stays on the wrong person.
create function app.record_person_leave_unavailability(p_entity smallint, p_employee uuid, p_person uuid)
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
  if (p_employee is null) = (p_person is null) then
    raise exception 'name the staff record or the person' using errcode = '22023';
  end if;
  v_requests := array(
    select r.id
      from public.leave_requests r
      join public.employees e on e.id = r.employee_id and e.entity_id = r.entity_id
     where r.entity_id = p_entity and (e.id = p_employee or e.user_id = p_person)
       and (r.state = 'approved'
            or exists (select 1 from public.unavailability u where u.leave_request_id = r.id))
    union
    select u.leave_request_id
      from public.unavailability u
     where u.person_id = p_person and u.entity_id = p_entity and u.leave_request_id is not null);
  return query select * from app.sync_leave_unavailability(p_entity, v_requests);
end
$$;
--> statement-breakpoint
revoke execute on function app.record_person_leave_unavailability(smallint, uuid, uuid)
  from public, readonly_reporter;
--> statement-breakpoint
grant execute on function app.record_person_leave_unavailability(smallint, uuid, uuid) to app_user;
--> statement-breakpoint
--    app.settle_leave_unavailability(entity): the leave of everybody on the company's schedule who
--    goes on no visits any more, the daily run's, since a visit passes with no event to say so.
create function app.settle_leave_unavailability(p_entity smallint)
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
    with people as materialized (
      select distinct u.person_id
        from public.unavailability u
       where u.entity_id = p_entity and u.leave_request_id is not null
    ), settled as materialized (
      select p.person_id from people p where not app.goes_on_visits(p_entity, p.person_id)
    )
    select distinct u.leave_request_id
      from settled s
      join public.unavailability u on u.person_id = s.person_id
     where u.entity_id = p_entity and u.leave_request_id is not null);
  return query select * from app.sync_leave_unavailability(p_entity, v_requests);
end
$$;
--> statement-breakpoint
revoke execute on function app.settle_leave_unavailability(smallint) from public, readonly_reporter;
--> statement-breakpoint
grant execute on function app.settle_leave_unavailability(smallint) to app_user;
--> statement-breakpoint

-- 9. The rows already written for people who do not go on visits come off the schedule.
delete from public.unavailability u
 where u.leave_request_id is not null and not app.goes_on_visits(u.entity_id, u.person_id);
--> statement-breakpoint

-- 10. A staff member's copy of their data, the latest body (the privacy coverage's): their leave
--     gains the last day it was approved to, and the day and reason of a cancellation.
create or replace function app.privacy_export_records(p_entity smallint, p_request uuid, p_file uuid)
  returns jsonb
  language plpgsql stable security definer set search_path = '' as $$
declare
  r public.privacy_requests%rowtype;
  v_accounts uuid[];
  v_people uuid[];
  -- The customers whose own record the copy lists: v_accounts with the joined ones that were theirs.
  v_records uuid[];
  v_contacts uuid[];
  v_phones uuid[];
  v_leads uuid[];
  v_orders uuid[];
  v_threads uuid[];
  v_sites uuid[];
  v_calls uuid[];
  v_customer_wide boolean;
  v_projects uuid[];
  v_user uuid;
begin
  perform app.require_privacy_export_build(p_entity);
  select * into r from public.privacy_requests pr
   where pr.id = p_request and pr.entity_id = p_entity;
  if not found or r.kind <> 'access' or r.state <> 'in_progress'
     or r.export_requested_file_id is distinct from p_file then
    return null;
  end if;
  if r.subject_kind = 'employee' then
    select e.user_id into v_user from public.employees e
     where e.id = r.employee_id and e.entity_id = p_entity;
    return jsonb_build_object(
      'employee', (select coalesce(jsonb_agg(jsonb_build_object(
                     'name', e.name, 'phone', e.phone, 'office', e.office,
                     'joinedOn', e.joined_on, 'leftOn', e.left_on)), '[]'::jsonb)
                     from public.employees e
                    where e.id = r.employee_id and e.entity_id = p_entity),
      'leave', (select coalesce(jsonb_agg(jsonb_build_object(
                  'type', lt.name, 'fromDate', l.from_date, 'toDate', l.to_date, 'days', l.days,
                  'state', l.state, 'note', l.note, 'decisionNote', l.decision_note,
                  'askedAt', l.created_at, 'approvedToDate', l.approved_to_date,
                  'cancelledAt', l.withdrawn_at, 'cancelReason', l.withdraw_reason) order by l.from_date, l.id), '[]'::jsonb)
                  from public.leave_requests l
                  join public.leave_types lt on lt.id = l.leave_type_id
                 where l.employee_id = r.employee_id and l.entity_id = p_entity),
      -- DP1b: their own check-ins (never the selfie), the corrections they asked for, the
      -- decisions on their check-ins (without the reviewer's note) and their time away.
      'attendance', (select coalesce(jsonb_agg(jsonb_build_object(
                       'entry', 'check_in', 'type', a.type, 'at', a.occurred_at, 'latitude', a.lat,
                       'longitude', a.lng, 'accuracyM', a.accuracy_m,
                       'withinSite', a.within_geofence) order by a.occurred_at, a.id), '[]'::jsonb)
                       from public.attendance_events a
                      where a.employee_id = r.employee_id and a.entity_id = p_entity)
                 || (select coalesce(jsonb_agg(jsonb_build_object(
                       'entry', 'correction', 'onDate', g.on_date, 'checkIn', g.check_in_at,
                       'checkOut', g.check_out_at, 'reason', g.reason, 'state', g.state,
                       'at', g.created_at) order by g.on_date, g.id), '[]'::jsonb)
                       from public.regularisations g
                      where g.employee_id = r.employee_id and g.entity_id = p_entity)
                 || (select coalesce(jsonb_agg(jsonb_build_object(
                       'entry', 'review', 'state', v.decision, 'at', v.decided_at)
                       order by v.decided_at, v.id), '[]'::jsonb)
                       from public.attendance_event_reviews v
                       join public.attendance_events a on a.id = v.event_id and a.entity_id = v.entity_id
                      where a.employee_id = r.employee_id and v.entity_id = p_entity)
                 || (select coalesce(jsonb_agg(jsonb_build_object(
                       'entry', 'time_away', 'type', u.kind, 'at', u.starts_at, 'until', u.ends_at)
                       order by u.starts_at, u.id), '[]'::jsonb)
                       from public.unavailability u
                      where v_user is not null and u.person_id = v_user and u.entity_id = p_entity),
      -- Their expense claims and each line, never the receipt or the policy's limit.
      'expenses', (select coalesce(jsonb_agg(jsonb_build_object(
                     'entry', 'claim', 'state', c.state, 'total', c.total,
                     'submittedAt', c.submitted_at, 'approvedAt', c.approved_at,
                     'reimbursedAt', c.reimbursed_at) order by c.created_at, c.id), '[]'::jsonb)
                     from public.expense_claims c
                    where c.employee_id = r.employee_id and c.entity_id = p_entity)
               || (select coalesce(jsonb_agg(jsonb_build_object(
                     'entry', 'line', 'category', l.category, 'spentOn', l.spent_on,
                     'amount', l.amount, 'description', l.description)
                     order by c.created_at, l.spent_on, l.id), '[]'::jsonb)
                     from public.expense_lines l
                     join public.expense_claims c on c.id = l.claim_id and c.entity_id = l.entity_id
                    where c.employee_id = r.employee_id and c.entity_id = p_entity),
      -- Their own incentive movements, never another person's.
      'incentives', (select coalesce(jsonb_agg(jsonb_build_object(
                       'month', x.month, 'kind', x.kind, 'state', x.state, 'amount', x.amount)
                       order by x.month, x.seq, x.id), '[]'::jsonb)
                       from public.incentive_accruals x
                      where v_user is not null and x.user_id = v_user and x.entity_id = p_entity),
      -- HP1: their own words about a help page, never another person's.
      'feedback', (select coalesce(jsonb_agg(jsonb_build_object(
                     'screen', f.screen, 'words', f.body, 'at', f.created_at)
                     order by f.created_at, f.id), '[]'::jsonb)
                     from public.help_feedback f
                    where v_user is not null and f.author_id = v_user and f.entity_id = p_entity));
  end if;
  if r.subject_kind = 'lead' then
    v_accounts := array(select o.account_id from public.opportunities o
                         where o.id = r.opportunity_id and o.entity_id = p_entity);
    v_leads := array[r.opportunity_id];
    -- The customer's person, when it has only one, by one record or several (app.same_person()).
    v_people := array(select ac.contact_id from public.account_contacts ac
                       where ac.account_id = any (v_accounts) order by 1);
    v_contacts := case when v_people <@ app.same_person(v_people[1], p_entity)
                       then v_people else '{}'::uuid[] end;
    v_records := v_accounts || app.joined_customers_of_person(v_accounts, v_contacts);
    v_phones := array(select p.id from public.contact_phones p where p.contact_id = any (v_contacts));
    v_sites := array(select o.site_id from public.opportunities o
                      where o.id = r.opportunity_id and o.site_id is not null);
    -- The lead's chats with its person, or with no one named; never another person's.
    v_threads := array(select th.id from public.whatsapp_threads th
                        where th.entity_id = p_entity and th.opportunity_id = r.opportunity_id
                          and (th.contact_phone_id is null or th.contact_phone_id = any (v_phones)));
    v_customer_wide := false;
  else
    v_contacts := app.same_person(r.contact_id, p_entity);
    v_phones := array(select p.id from public.contact_phones p where p.contact_id = any (v_contacts));
    -- The customers of the company the person is the only person of.
    v_accounts := array(select distinct ac.account_id from public.account_contacts ac
                          join public.account_entities ae
                            on ae.account_id = ac.account_id and ae.entity_id = p_entity
                         where ac.contact_id = any (v_contacts)
                           and not exists (select 1 from public.account_contacts x
                                            where x.account_id = ac.account_id
                                              and not (x.contact_id = any (v_contacts))));
    -- With them the customers that were the person's own before they were joined, into one of these
    -- or into a customer with other people; never one that was someone else's, kept for tax with
    -- its name when that person was erased.
    v_people := array(select distinct ac.account_id from public.account_contacts ac
                       where ac.contact_id = any (v_contacts));
    v_records := v_accounts || app.joined_customers_of_person(v_people, v_contacts);
    v_leads := array(select o.id from public.opportunities o
                      where o.entity_id = p_entity and o.account_id = any (v_accounts));
    v_sites := array(select s.id from public.customer_sites s where s.account_id = any (v_accounts));
    v_threads := array(select th.id from public.whatsapp_threads th
                        where th.entity_id = p_entity
                          and (th.contact_phone_id = any (v_phones) or th.account_id = any (v_accounts)));
    v_customer_wide := true;
  end if;
  -- A customer joined into another is listed only when it dealt with this company itself.
  v_records := array(
    select distinct a from pg_catalog.unnest(v_records) a
     where a = any (v_accounts)
        or exists (select 1 from public.account_entities ae
                    where ae.account_id = a and ae.entity_id = p_entity)
        or exists (select 1 from public.customer_merges cm
                     join public.account_entities ae
                       on ae.id = any (app.merge_moved_ids(cm.moved_json, 'relationships'))
                    where cm.merged_account_id = a and cm.undone_at is null and ae.entity_id = p_entity));
  v_orders := array(select so.id from public.sales_orders so
                     where so.entity_id = p_entity and so.opportunity_id = any (v_leads));
  v_projects := array(select pj.id from public.projects pj
                       where pj.entity_id = p_entity and pj.sales_order_id = any (v_orders));
  -- The calls: those of the leads but to another person's number, and those to the person's.
  v_calls := array(select k.id from public.calls k
                    where k.entity_id = p_entity and k.opportunity_id = any (v_leads)
                      and not exists (select 1 from public.provider_calls pc
                                       where pc.call_id = k.id and pc.contact_phone_id is not null
                                         and not (pc.contact_phone_id = any (v_phones)))
                   union
                   select pc.call_id from public.provider_calls pc
                    where pc.entity_id = p_entity and pc.call_id is not null
                      and pc.contact_phone_id = any (v_phones));
  return jsonb_build_object(
    'people', (select coalesce(jsonb_agg(jsonb_build_object(
                 'name', c.name, 'email', c.email, 'language', c.preferred_language,
                 'addedAt', c.created_at) order by c.created_at, c.id), '[]'::jsonb)
                 from public.contacts c where c.id = any (v_contacts)),
    'phones', (select coalesce(jsonb_agg(jsonb_build_object(
                 'person', c.name, 'phone', p.e164, 'primary', p.is_primary,
                 'whatsapp', p.is_whatsapp, 'dnd', p.is_dnd) order by p.created_at, p.id), '[]'::jsonb)
                 from public.contact_phones p join public.contacts c on c.id = p.contact_id
                where p.id = any (v_phones)),
    'customers', (select coalesce(jsonb_agg(jsonb_build_object(
                    'name', a.name, 'type', a.type, 'gstin', a.gstin, 'addedAt', a.created_at)
                    order by a.created_at, a.id), '[]'::jsonb)
                    from public.accounts a where a.id = any (v_records) and a.name <> ''),
    'sites', (select coalesce(jsonb_agg(jsonb_build_object(
                'type', s.type, 'address', s.address, 'village', s.village, 'tehsil', s.tehsil,
                'district', s.district, 'stateCode', s.state_code, 'pin', s.pin,
                'latitude', s.lat, 'longitude', s.lng) order by s.created_at, s.id), '[]'::jsonb)
                from public.customer_sites s where s.id = any (v_sites)),
    'consents', (select coalesce(jsonb_agg(jsonb_build_object(
                   'person', c.name, 'channel', k.channel, 'purpose', k.purpose,
                   'source', k.source, 'textVersion', k.text_version, 'givenAt', k.given_at,
                   'withdrawnAt', k.withdrawn_at) order by k.created_at, k.id), '[]'::jsonb)
                   from public.consents k join public.contacts c on c.id = k.contact_id
                  where k.contact_id = any (v_contacts)),
    'leads', (select coalesce(jsonb_agg(jsonb_build_object(
                'stage', st.name, 'state', o.state, 'source', ls.name,
                'createdAt', o.created_at, 'qualifiedAt', o.qualified_at,
                'anonymisedAt', o.anonymised_at) order by o.created_at, o.id), '[]'::jsonb)
                from public.opportunities o
                join public.pipeline_stages st on st.id = o.stage_id
                left join public.lead_sources ls on ls.id = o.source_id
               where o.id = any (v_leads)),
    'qualifications', (select coalesce(jsonb_agg(jsonb_build_object(
                         'pumpDepthFt', q.pump_depth_ft, 'requiredHp', q.required_hp,
                         'monthlyBill', q.monthly_bill_rupees, 'roofAreaSqFt', q.roof_area_sq_ft,
                         'sanctionedLoadKw', q.sanctioned_load_kw,
                         'consumerNo', q.discom_consumer_no) order by q.created_at), '[]'::jsonb)
                         from public.lead_qualifications q
                        where q.entity_id = p_entity and q.opportunity_id = any (v_leads)),
    'sizings', (select coalesce(jsonb_agg(jsonb_build_object(
                  'kind', z.kind, 'inputs', z.inputs_json::text, 'withinLimits', z.in_bounds,
                  'at', z.created_at) order by z.created_at, z.id), '[]'::jsonb)
                  from public.sizings z
                 where z.entity_id = p_entity and z.opportunity_id = any (v_leads)),
    'timeline', (select coalesce(jsonb_agg(jsonb_build_object(
                   'type', t.type, 'note', t.body, 'at', t.created_at)
                   order by t.created_at, t.id), '[]'::jsonb)
                   from public.activities t
                  where t.entity_id = p_entity
                    and (t.opportunity_id = any (v_leads)
                         or (v_customer_wide and t.account_id = any (v_accounts))
                         or t.payload_json ->> 'contactId'
                            = any (array(select c::text from pg_catalog.unnest(v_contacts) c)))
                    -- An entry naming another person is theirs.
                    and (t.payload_json ->> 'contactId' is null
                         or t.payload_json ->> 'contactId'
                            = any (array(select c::text from pg_catalog.unnest(v_contacts) c)))),
    'calls', (select coalesce(jsonb_agg(jsonb_build_object(
                'direction', k.direction, 'outcome', d.label, 'startedAt', k.started_at,
                'seconds', k.duration_s) order by k.started_at, k.id), '[]'::jsonb)
                from public.calls k
                left join public.call_dispositions d on d.id = k.disposition_id
               where k.id = any (v_calls)),
    'tasks', (select coalesce(jsonb_agg(jsonb_build_object(
                'kind', t.kind, 'title', t.title, 'dueAt', t.due_at, 'state', t.state)
                order by t.created_at, t.id), '[]'::jsonb)
                from public.tasks t
               where t.entity_id = p_entity
                 and (t.opportunity_id = any (v_leads)
                      or (v_customer_wide and t.account_id = any (v_accounts)))),
    'quotes', (select coalesce(jsonb_agg(jsonb_build_object(
                 'number', q.quote_no, 'state', q.state, 'total', q.grand_total,
                 'createdAt', q.created_at, 'validUntil', q.valid_until)
                 order by q.created_at, q.id), '[]'::jsonb)
                 from public.quotes q
                where q.entity_id = p_entity and q.opportunity_id = any (v_leads)),
    'orders', (select coalesce(jsonb_agg(jsonb_build_object(
                 'number', so.so_no, 'state', so.state, 'total', so.grand_total,
                 'createdAt', so.created_at) order by so.created_at, so.id), '[]'::jsonb)
                 from public.sales_orders so where so.id = any (v_orders)),
    'payments', (select coalesce(jsonb_agg(jsonb_build_object(
                   'order', so.so_no, 'label', pm.label, 'amount', pm.amount,
                   'paid', pm.paid_amount, 'state', pm.state, 'dueOn', pm.due_on)
                   order by so.created_at, pm.seq), '[]'::jsonb)
                   from public.payment_milestones pm
                   join public.sales_orders so on so.id = pm.sales_order_id
                  where pm.sales_order_id = any (v_orders))
                -- DP1b: each payment received, and each reminder sent.
                || (select coalesce(jsonb_agg(jsonb_build_object(
                      'order', so.so_no, 'amount', p.amount, 'paidOn', p.paid_on, 'source', p.source)
                      order by p.paid_on, p.id), '[]'::jsonb)
                      from public.payments p join public.sales_orders so on so.id = p.sales_order_id
                     where p.entity_id = p_entity and p.sales_order_id = any (v_orders))
                || (select coalesce(jsonb_agg(jsonb_build_object(
                      'order', so.so_no, 'amount', rm.amount_due, 'remindedOn', rm.reminded_on)
                      order by rm.reminded_on, rm.id), '[]'::jsonb)
                      from public.payment_reminders rm
                      join public.sales_orders so on so.id = rm.sales_order_id
                     where rm.entity_id = p_entity and rm.sales_order_id = any (v_orders)),
    'loans', (select coalesce(jsonb_agg(jsonb_build_object(
                'lender', cl.lender_name, 'amount', cl.amount, 'state', cl.state,
                'sanctioned', cl.sanctioned_amount, 'createdAt', cl.created_at)
                order by cl.created_at, cl.id), '[]'::jsonb)
                from public.customer_loans cl
               where cl.entity_id = p_entity and cl.sales_order_id = any (v_orders)),
    'messages', (select coalesce(jsonb_agg(jsonb_build_object(
                   'direction', m.direction, 'kind', m.kind, 'text', m.body_masked,
                   'at', m.created_at) order by m.created_at, m.id), '[]'::jsonb)
                   from public.whatsapp_messages m
                  where m.thread_id = any (v_threads) and m.entity_id = p_entity),
    'media', (select coalesce(jsonb_agg(jsonb_build_object(
                'at', m.created_at, 'key', f.key, 'contentType', f.content_type)
                order by m.created_at, m.id), '[]'::jsonb)
                from public.whatsapp_messages m
                join public.files f on f.id = m.file_id and f.entity_id = m.entity_id
               where m.thread_id = any (v_threads) and m.entity_id = p_entity
                 and m.direction = 'inbound' and f.status = 'ready' and f.deleted_at is null),
    'warranty_claims', (select coalesce(jsonb_agg(jsonb_build_object(
                          'number', w.claim_no, 'state', w.state, 'fault', w.reported_fault,
                          'createdAt', w.created_at) order by w.created_at, w.id), '[]'::jsonb)
                          from public.warranty_claims w
                         where v_customer_wide and w.entity_id = p_entity
                           and w.account_id = any (v_accounts)),
    'serials', (select coalesce(jsonb_agg(jsonb_build_object(
                  'product', i.name, 'serialNo', s.serial_no, 'deliveredAt', s.delivered_at,
                  'warrantyUntil', s.warranty_until) order by s.delivered_at, s.id), '[]'::jsonb)
                  from public.serials s join public.items i on i.id = s.item_id
                 where v_customer_wide and s.entity_id = p_entity and s.account_id = any (v_accounts)),
    'projects', (select coalesce(jsonb_agg(jsonb_build_object(
                   'number', pj.project_no, 'state', pj.state, 'segment', pj.segment,
                   'createdAt', pj.created_at, 'handedOverAt', pj.handed_over_at)
                   order by pj.created_at, pj.id), '[]'::jsonb)
                   from public.projects pj
                  where pj.entity_id = p_entity and pj.sales_order_id = any (v_orders)),
    -- DP1b: the records of the projects of the person's orders, and their dispatches.
    'surveys', (select coalesce(jsonb_agg(jsonb_build_object(
                  'kind', s.kind, 'state', s.state, 'submittedAt', s.submitted_at,
                  'answers', s.answers_json::text) order by s.created_at, s.id), '[]'::jsonb)
                  from public.surveys s
                 where s.entity_id = p_entity and s.project_id = any (v_projects)),
    -- Each photo with the place it was taken, never the image.
    'site_photos', (select coalesce(jsonb_agg(jsonb_build_object(
                      'requirement', sp.requirement_code, 'addedAt', sp.added_at,
                      'takenAt', f.captured_at, 'latitude', f.captured_lat,
                      'longitude', f.captured_lng) order by sp.added_at, sp.id), '[]'::jsonb)
                      from public.survey_photos sp
                      join public.files f on f.id = sp.file_id and f.entity_id = sp.entity_id
                     where sp.entity_id = p_entity and sp.project_id = any (v_projects)),
    -- The signer's name and the day, never the image; for a lead, only when its customer has the
    -- one person (review 3: a signer may be another person of the customer).
    'signatures', (select coalesce(jsonb_agg(jsonb_build_object(
                     'signer', g.signer_name, 'at', g.created_at) order by g.created_at, g.id),
                     '[]'::jsonb)
                     from public.project_signatures g
                    where g.entity_id = p_entity and g.project_id = any (v_projects)
                      and (v_customer_wide or pg_catalog.cardinality(v_contacts) > 0)),
    -- Each paper asked for, each paper the person sent on their chats, each paper filed, and an
    -- identity paper by its kind and last four digits (for a lead, only when its customer has the
    -- one person); never a file, and never a bank detail.
    'documents', (select coalesce(jsonb_agg(jsonb_build_object(
                    'entry', 'request', 'step', q.step_key, 'at', q.requested_at,
                    'sent', q.sent_at is not null) order by q.requested_at, q.id), '[]'::jsonb)
                    from public.document_requests q
                   where q.entity_id = p_entity and q.project_id = any (v_projects))
              || (select coalesce(jsonb_agg(jsonb_build_object(
                    'entry', 'paper_sent', 'kind', i.suggested_kind, 'at', i.created_at,
                    'state', case i.state when 'ready' then 'filed'
                                          when 'rejected' then 'not_used' else 'received' end)
                    order by i.created_at, i.id), '[]'::jsonb)
                    from public.document_intakes i
                   where i.entity_id = p_entity and i.thread_id = any (v_threads))
              || (select coalesce(jsonb_agg(jsonb_build_object(
                    'entry', 'paper_filed', 'kind', d.kind, 'step', d.requirement_key,
                    'at', d.filed_at) order by d.filed_at, d.id), '[]'::jsonb)
                    from public.documents d
                   where d.entity_id = p_entity and d.unfiled_at is null
                     and (d.project_id = any (v_projects)
                          or (v_customer_wide and d.account_id = any (v_accounts))))
              || (select coalesce(jsonb_agg(jsonb_build_object(
                    'entry', 'identity_paper',
                    'kind', case x.kind when 'pan' then 'PAN' else x.kind end, 'lastFour', x.last4,
                    'at', x.created_at) order by x.created_at, x.id), '[]'::jsonb)
                    from public.identity_documents x
                    join public.documents d on d.id = x.document_id and d.entity_id = x.entity_id
                   where x.entity_id = p_entity and x.kind <> 'bank_proof' and d.unfiled_at is null
                     and (v_customer_wide or pg_catalog.cardinality(v_contacts) > 0)
                     and (d.project_id = any (v_projects)
                          or (v_customer_wide and d.account_id = any (v_accounts)))),
    -- The visit times offered on the person's chats, and the project's visits.
    'visits', (select coalesce(jsonb_agg(jsonb_build_object(
                 'entry', 'offered', 'startsAt', v.starts_at, 'endsAt', v.ends_at,
                 'chosen', v.chosen_at is not null) order by v.starts_at, v.id), '[]'::jsonb)
                 from public.visit_offers v
                where v.entity_id = p_entity and v.thread_id = any (v_threads))
           || (select coalesce(jsonb_agg(jsonb_build_object(
                 'entry', 'visit', 'startsAt', s.starts_at, 'endsAt', s.ends_at, 'state', s.state)
                 order by s.starts_at, s.id), '[]'::jsonb)
                 from public.schedule_slots s
                where s.entity_id = p_entity and s.project_id = any (v_projects)),
    -- The subsidy application, each gate's state and days, and each DISCOM pack's day, without
    -- the staff's reasons; the numbers by their last four.
    'subsidy', (select coalesce(jsonb_agg(jsonb_build_object(
                  'entry', 'application', 'state', a.state, 'discom', a.discom,
                  'consumerNo', a.consumer_no, 'portalNo', a.portal_application_no,
                  'sanctionedLoadKw', a.sanctioned_load_kw, 'at', a.created_at)
                  order by a.created_at, a.id), '[]'::jsonb)
                  from public.subsidy_applications a
                 where a.entity_id = p_entity and a.project_id = any (v_projects))
            || (select coalesce(jsonb_agg(jsonb_build_object(
                  'entry', 'gate', 'gate', g.gate, 'state', g.state, 'at', g.submitted_at,
                  'decidedAt', g.decided_at) order by g.position, g.id), '[]'::jsonb)
                  from public.subsidy_gates g
                 where g.entity_id = p_entity and g.project_id = any (v_projects))
            || (select coalesce(jsonb_agg(jsonb_build_object(
                  'entry', 'pack', 'gate', k.gate, 'state', k.state, 'at', k.ready_at)
                  order by k.requested_at, k.id), '[]'::jsonb)
                  from public.discom_packs k
                 where k.entity_id = p_entity and k.project_id = any (v_projects)),
    -- The dispatches of the person's orders; no driver, vehicle or photo.
    'dispatches', (select coalesce(jsonb_agg(jsonb_build_object(
                     'number', d.dispatch_no, 'state', d.state, 'departedAt', d.departed_at,
                     'deliveredAt', d.delivered_at) order by d.created_at, d.id), '[]'::jsonb)
                     from public.dispatches d
                    where d.entity_id = p_entity and d.sales_order_id = any (v_orders)),
    -- J11: the project's handover (the kit by its day, never the PDF) and each maintenance
    -- contract term's dates and state.
    'handover', (select coalesce(jsonb_agg(jsonb_build_object(
                   'entry', 'handover', 'at', h.handed_over_at, 'warrantyBasis', h.warranty_basis,
                   'kitReadyAt', h.kit_ready_at) order by h.handed_over_at, h.id), '[]'::jsonb)
                   from public.project_handovers h
                  where h.entity_id = p_entity and h.project_id = any (v_projects))
             || (select coalesce(jsonb_agg(jsonb_build_object(
                   'entry', 'maintenance', 'startsOn', c.starts_on, 'endsOn', c.ends_on,
                   'termYears', c.term_years, 'state', c.state) order by c.starts_on, c.id),
                   '[]'::jsonb)
                   from public.cmc_register c
                  where c.entity_id = p_entity and c.project_id = any (v_projects)));
end
$$;
