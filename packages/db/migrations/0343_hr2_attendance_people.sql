-- HR2 Attendance review (docs/03-roadmap-appendix/phase5.md §7.4, DATABASE §4.1): the people of
-- the attendance lists by id. The review queue and the waiting requests name each person, and a
-- Project Manager reads no employees row; this answers, for at most 500 ids, the people the
-- caller's attendance grant covers (app.attendance_covers(), as app.attendance_person()): their
-- name, company, sign-in, manager, shift and days on the staff. Never a phone number.
create or replace function app.attendance_people(p_employee_ids uuid[])
  returns table (id uuid, entity_id smallint, name text, user_id uuid, manager_id uuid,
                 shift_id uuid, joined_on date, left_on date, active boolean)
  language plpgsql stable security definer set search_path = '' as $$
begin
  if app.user_id() is null or p_employee_ids is null or cardinality(p_employee_ids) > 500 then
    return;
  end if;
  return query
    select e.id, e.entity_id, e.name, e.user_id, e.manager_id, e.shift_id, e.joined_on,
           e.left_on, e.active
      from public.employees e
     where e.id = any (p_employee_ids)
       and app.attendance_covers(e.entity_id, e.user_id, e.manager_id);
end
$$;
--> statement-breakpoint
revoke execute on function app.attendance_people(uuid[]) from public, readonly_reporter;
--> statement-breakpoint
grant execute on function app.attendance_people(uuid[]) to app_user, app_reader;
