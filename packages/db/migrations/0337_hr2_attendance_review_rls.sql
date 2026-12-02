-- HR2 Attendance review and regularisation (docs/03-roadmap-appendix/phase5.md §7.4, DATABASE
-- §6.8 and §4.1, SECURITY §3.2): row security, grants, triggers and the definers.
--
-- A team's attendance is read with hr.attendance.read: at team scope (a Sales Team Lead) for the
-- people whose manager is the caller's own employee record, in post (app.attendance_manages()); at
-- company scope (the GM, the Project Manager) for the whole company; HR and the Executive (who
-- hold it for every company, and hr.attendance.manage) for everyone. F4's own-and-HR readers of
-- the check-ins stay as they are; this adds the team and company readers beside them.
--
-- Who decides a request to correct a day, or a check-in under review: a holder of
-- hr.attendance.manage for every company (HR, the Executive) for anyone on the staff; anyone else
-- only for the people they manage, while holding hr.attendance.read. Reading a whole company does
-- not widen it: the GM and the Project Manager decide only for their own team. Nobody decides
-- their own day or check-in, or a request they asked for themselves.
--
-- The Project Manager reads no employees row and no leave (HR1's policies are unchanged): the
-- team views read people through app.attendance_roster() and the approved leave through
-- app.attendance_leave_days(), each answering only the people the caller's attendance grant
-- covers, never a phone number, a leave type or a note.

-- 1. updated_at
create trigger set_updated_at before update on regularisations
  for each row execute function app.set_updated_at();
--> statement-breakpoint

-- 2. A decision on a check-in is final: never changed or removed.
create trigger attendance_event_reviews_append_only before update or delete
  on attendance_event_reviews for each row execute function app.raise_append_only();
--> statement-breakpoint

-- 3. Whether the employee `p_employee`'s manager is the caller's own record, in post, in one of the
--    request's companies: the caller's team for hr.attendance.read at team scope. The policies
--    below cannot read employees for a Project Manager, so they ask this definer, which answers
--    only to a holder of that grant (every wider scope implies team).
create or replace function app.attendance_manages(p_employee uuid)
  returns boolean language plpgsql stable security definer set search_path = '' as $$
begin
  if p_employee is null or app.user_id() is null
     or not app.has_perm('hr.attendance.read:team') then
    return false;
  end if;
  return exists (select 1 from public.employees e
                   join public.employees m on m.id = e.manager_id and m.entity_id = e.entity_id
                  where e.id = p_employee
                    and e.entity_id = any (coalesce(app.entity_ids(), '{}'::int[]))
                    and m.user_id = app.user_id()
                    and m.active);
end
$$;
--> statement-breakpoint
revoke execute on function app.attendance_manages(uuid) from public, readonly_reporter;
--> statement-breakpoint
grant execute on function app.attendance_manages(uuid) to app_user, app_reader;
--> statement-breakpoint

-- 4. Whether the caller's attendance grant covers an employee of company `p_entity` with sign-in
--    `p_user` and manager `p_manager`, in one of the request's companies: their own record; anyone
--    with hr.attendance.manage for every company or hr.attendance.read for the company; the people
--    they manage with it at team scope. Called only inside the definers below (no request role
--    may call it).
create or replace function app.attendance_covers(p_entity smallint, p_user uuid, p_manager uuid)
  returns boolean language sql stable set search_path = '' as $$
  select app.user_id() is not null
     and p_entity = any (coalesce(app.entity_ids(), '{}'::int[]))
     and ((p_user is not null and p_user = app.user_id())
          or app.has_perm('hr.attendance.manage:all')
          or app.has_perm('hr.attendance.read:entity')
          or (app.has_perm('hr.attendance.read:team')
              and exists (select 1 from public.employees m
                           where m.id = p_manager and m.entity_id = p_entity
                             and m.user_id = app.user_id() and m.active)))
$$;
--> statement-breakpoint
revoke execute on function app.attendance_covers(smallint, uuid, uuid)
  from public, readonly_reporter, app_user, app_reader;
--> statement-breakpoint

-- 5. The roster of a company for the team views: a page of `p_limit` people (at most 200) by name
--    after (`p_after_name`, `p_after_id`), on the staff on or after `p_staff_from` when given.
--    Answers holders of hr.attendance.read or hr.attendance.manage only, and only the people their
--    grant covers, their own record with them: never a phone number or a manager.
create or replace function app.attendance_roster(
  p_entity smallint, p_after_name text, p_after_id uuid, p_limit integer,
  p_staff_from date default null)
  returns table (id uuid, name text, shift_id uuid, joined_on date, left_on date, active boolean)
  language plpgsql stable security definer set search_path = '' as $$
declare
  v_user uuid := app.user_id();
  v_limit integer := least(greatest(coalesce(p_limit, 50), 1), 200);
  v_after uuid := coalesce(p_after_id, '00000000-0000-0000-0000-000000000000'::uuid);
begin
  if v_user is null or p_entity is null
     or not (p_entity = any (coalesce(app.entity_ids(), '{}'::int[])))
     or not (app.has_perm('hr.attendance.read:team')
             or app.has_perm('hr.attendance.manage:all')) then
    return;
  end if;
  if app.has_perm('hr.attendance.manage:all') or app.has_perm('hr.attendance.read:entity') then
    return query
      select e.id, e.name, e.shift_id, e.joined_on, e.left_on, e.active
        from public.employees e
       where e.entity_id = p_entity
         and (p_staff_from is null or e.left_on is null or e.left_on >= p_staff_from)
         and (p_after_name is null or (lower(e.name), e.id) > (lower(p_after_name), v_after))
       order by lower(e.name), e.id
       limit v_limit;
    return;
  end if;
  -- Team scope: the caller's own record and the people it manages.
  return query
    select e.id, e.name, e.shift_id, e.joined_on, e.left_on, e.active
      from public.employees e
     where e.entity_id = p_entity
       and (e.user_id = v_user
            or e.manager_id in (select m.id from public.employees m
                                 where m.entity_id = p_entity and m.user_id = v_user
                                   and m.active))
       and (p_staff_from is null or e.left_on is null or e.left_on >= p_staff_from)
       and (p_after_name is null or (lower(e.name), e.id) > (lower(p_after_name), v_after))
     order by lower(e.name), e.id
     limit v_limit;
end
$$;
--> statement-breakpoint
revoke execute on function app.attendance_roster(smallint, text, uuid, integer, date)
  from public, readonly_reporter;
--> statement-breakpoint
grant execute on function app.attendance_roster(smallint, text, uuid, integer, date)
  to app_user, app_reader;
--> statement-breakpoint

-- 6. The approved leave of the people in `p_employee_ids` (at most 500) whom the caller's grant
--    covers, their own included, overlapping `p_from` to `p_to`, cut to it: the spans' dates
--    only, never the type or a note.
create or replace function app.attendance_leave_days(
  p_employee_ids uuid[], p_from date, p_to date)
  returns table (employee_id uuid, from_date date, to_date date)
  language plpgsql stable security definer set search_path = '' as $$
begin
  if app.user_id() is null or p_employee_ids is null or p_from is null or p_to is null
     or cardinality(p_employee_ids) > 500 then
    return;
  end if;
  return query
    select r.employee_id, greatest(r.from_date, p_from), least(r.to_date, p_to)
      from public.employees e
      join public.leave_requests r on r.employee_id = e.id and r.entity_id = e.entity_id
     where e.id = any (p_employee_ids)
       and app.attendance_covers(e.entity_id, e.user_id, e.manager_id)
       and r.state = 'approved'
       and r.from_date <= p_to
       and r.to_date >= p_from;
end
$$;
--> statement-breakpoint
revoke execute on function app.attendance_leave_days(uuid[], date, date)
  from public, readonly_reporter;
--> statement-breakpoint
grant execute on function app.attendance_leave_days(uuid[], date, date) to app_user, app_reader;
--> statement-breakpoint

-- 7. One person's facts for the attendance commands and queries, when the caller's grant covers
--    them: their company, sign-in and manager (who decides for them), shift and days on the staff.
--    Never a phone number.
create or replace function app.attendance_person(p_employee uuid)
  returns table (id uuid, entity_id smallint, user_id uuid, manager_id uuid, shift_id uuid,
                 joined_on date, left_on date, active boolean)
  language plpgsql stable security definer set search_path = '' as $$
begin
  if app.user_id() is null or p_employee is null then
    return;
  end if;
  return query
    select e.id, e.entity_id, e.user_id, e.manager_id, e.shift_id, e.joined_on, e.left_on,
           e.active
      from public.employees e
     where e.id = p_employee
       and app.attendance_covers(e.entity_id, e.user_id, e.manager_id);
end
$$;
--> statement-breakpoint
revoke execute on function app.attendance_person(uuid) from public, readonly_reporter;
--> statement-breakpoint
grant execute on function app.attendance_person(uuid) to app_user, app_reader;
--> statement-breakpoint

-- 8. Check-ins: the team and company readers, beside F4's attendance_events_read (unchanged).
create policy attendance_events_team_read on attendance_events for select to app_user, app_reader using (
  entity_id = any ((select app.entity_ids())::int[])
  and ((select app.has_perm('hr.attendance.read:entity'))
       or ((select app.has_perm('hr.attendance.read:team'))
           and app.attendance_manages(employee_id))));
--> statement-breakpoint

-- 9. Requests to correct a day: read by the person, the company's readers and HR, and a team
--    reader for the people they manage; asked by the person for their own day, or by HR for anyone
--    on the staff; decided as the guard below holds.
alter table regularisations enable row level security;
--> statement-breakpoint
alter table regularisations force row level security;
--> statement-breakpoint
create policy regularisations_read on regularisations for select to app_user, app_reader using (
  entity_id = any ((select app.entity_ids())::int[])
  and ((select app.has_perm('hr.attendance.manage:all'))
       or (select app.has_perm('hr.attendance.read:entity'))
       or exists (select 1 from employees e
                   where e.id = regularisations.employee_id
                     and e.entity_id = regularisations.entity_id
                     and e.user_id = (select app.user_id()))
       or ((select app.has_perm('hr.attendance.read:team'))
           and app.attendance_manages(employee_id))));
--> statement-breakpoint
create policy regularisations_insert on regularisations for insert to app_user with check (
  entity_id = any ((select app.entity_ids())::int[])
  and requested_by = (select app.user_id())
  and state = 'requested'
  and exists (select 1 from employees e
               where e.id = regularisations.employee_id
                 and e.entity_id = regularisations.entity_id
                 and ((e.user_id = (select app.user_id()) and e.active
                       and (select app.has_perm('hr.attendance.record:own')))
                      or (select app.has_perm('hr.attendance.manage:all')))));
--> statement-breakpoint
create policy regularisations_update on regularisations for update to app_user
  using (entity_id = any ((select app.entity_ids())::int[])
         and state = 'requested'
         and (requested_by = (select app.user_id())
              or (select app.has_perm('hr.attendance.manage:all'))
              or ((select app.has_perm('hr.attendance.read:team'))
                  and app.attendance_manages(employee_id))))
  with check (entity_id = any ((select app.entity_ids())::int[])
              and updated_by = (select app.user_id()));
--> statement-breakpoint
-- Every move, for any write: a decision by a decider in scope, never on one's own day or on a
-- request one asked for; a cancel only by the person who asked; nothing after a final state; and
-- each stamp only in its own step (the decision's maker and time with its state; the note with a
-- rejection alone, by regularisations_rejected_check). Invoker rights: a person always reads their
-- own employee record, and the team scope is app.attendance_manages()'s.
create or replace function app.regularisations_guard() returns trigger
  language plpgsql set search_path = '' as $$
declare
  v_user uuid := app.user_id();
begin
  if new.state is not distinct from old.state then
    if new.decided_by is distinct from old.decided_by
       or new.decided_at is distinct from old.decided_at
       or new.decision_note is distinct from old.decision_note then
      raise exception 'a decision on a regularisation changes its state' using errcode = '42501';
    end if;
    return new;
  end if;
  if old.state <> 'requested' then
    raise exception 'the regularisation is already decided' using errcode = '42501';
  end if;
  if v_user is null or new.decided_by is distinct from v_user or new.decided_at is null then
    raise exception 'a decision on a regularisation is recorded as its maker'
      using errcode = '42501';
  end if;
  if new.state in ('approved', 'rejected') then
    if exists (select 1 from public.employees e
                where e.id = new.employee_id and e.entity_id = new.entity_id
                  and e.user_id = v_user) then
      raise exception 'nobody decides their own day' using errcode = '42501';
    end if;
    if old.requested_by = v_user then
      raise exception 'nobody decides a request they asked for' using errcode = '42501';
    end if;
    if not (app.has_perm('hr.attendance.manage:all')
            or app.attendance_manages(new.employee_id)) then
      raise exception 'the regularisation is outside the decider''s scope' using errcode = '42501';
    end if;
  elsif new.state = 'cancelled' then
    if old.requested_by is distinct from v_user then
      raise exception 'only the person who asked cancels the regularisation'
        using errcode = '42501';
    end if;
  else
    raise exception 'the regularisation cannot go back' using errcode = '42501';
  end if;
  return new;
end
$$;
--> statement-breakpoint
create trigger regularisations_guard before update on regularisations
  for each row execute function app.regularisations_guard();
--> statement-breakpoint

-- 10. Decisions on check-ins under review: read with their check-in; recorded by a decider in
--     scope, never on their own check-in, and only on a check-in marked for review.
alter table attendance_event_reviews enable row level security;
--> statement-breakpoint
alter table attendance_event_reviews force row level security;
--> statement-breakpoint
create policy attendance_event_reviews_read on attendance_event_reviews for select
  to app_user, app_reader using (
  entity_id = any ((select app.entity_ids())::int[])
  and exists (select 1 from attendance_events ev
               where ev.id = attendance_event_reviews.event_id
                 and ev.entity_id = attendance_event_reviews.entity_id));
--> statement-breakpoint
create policy attendance_event_reviews_insert on attendance_event_reviews for insert to app_user
  with check (
  entity_id = any ((select app.entity_ids())::int[])
  and decided_by = (select app.user_id())
  and exists (select 1 from attendance_events ev
               where ev.id = attendance_event_reviews.event_id
                 and ev.entity_id = attendance_event_reviews.entity_id
                 and ev.needs_review
                 and ((select app.has_perm('hr.attendance.manage:all'))
                      or app.attendance_manages(ev.employee_id))
                 and not exists (select 1 from employees e
                                  where e.id = ev.employee_id
                                    and e.entity_id = ev.entity_id
                                    and e.user_id = (select app.user_id()))));
--> statement-breakpoint
-- Only a check-in marked for review is decided, whoever writes (a check-in the writer cannot
-- read is the insert policy's refusal).
create or replace function app.attendance_event_reviews_check() returns trigger
  language plpgsql set search_path = '' as $$
begin
  if exists (select 1 from public.attendance_events ev
              where ev.id = new.event_id and ev.entity_id = new.entity_id
                and not ev.needs_review) then
    raise exception 'only a check-in marked for review is decided' using errcode = '23514';
  end if;
  return new;
end
$$;
--> statement-breakpoint
create trigger attendance_event_reviews_check before insert on attendance_event_reviews
  for each row execute function app.attendance_event_reviews_check();
--> statement-breakpoint

-- 11. Grants: a request changes column by column, so it keeps its person, day, times and reason;
--     a decision on a check-in is append-only.
revoke all on regularisations, attendance_event_reviews
  from public, app_user, app_reader, readonly_reporter, auth_service, outbox_publisher, webhook_receiver;
--> statement-breakpoint
grant select, insert on regularisations, attendance_event_reviews to app_user;
--> statement-breakpoint
grant update (state, decided_by, decided_at, decision_note, updated_at, updated_by)
  on regularisations to app_user;
--> statement-breakpoint
grant select on regularisations, attendance_event_reviews to app_reader;
