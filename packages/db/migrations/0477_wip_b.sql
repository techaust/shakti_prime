-- Review findings DR1 to DR6 and DR12.
drop function app.left_person_open(uuid);
--> statement-breakpoint
drop function app.left_sign_ins(date);
--> statement-breakpoint
drop function app.close_left_sign_ins(smallint, integer);
--> statement-breakpoint
drop function app.left_staff(smallint, date);
--> statement-breakpoint
drop function app.left_open(uuid, smallint, date);
--> statement-breakpoint

--    The people a company has to look at: who holds a role in it and left it by a day, or left the
--    group altogether, whichever company's staff list they were on, one in the archive among them.
--    Without a role here its records are closed to them already. With each, the staff record that
--    says so (this company's own, else the latest to end) and whether another company still has
--    them on its staff list, when their role here is what goes and not their sign-in. Somebody
--    never on a staff list is not among them. Whatever their sign-in is: left_staff() asks for the
--    open ones. Every read and the closing ask these two; each runs as its caller, a definer below,
--    and nobody else may.
create function app.left_people(p_entity smallint, p_day date)
  returns table (employee_id uuid, entity_id smallint, user_id uuid, left_on date,
                 on_staff_elsewhere boolean)
  language sql stable set search_path = '' as $$
  select e.id, e.entity_id, p.user_id, e.left_on, s.on_staff
    from (select distinct r.user_id
            from public.user_entity_roles r
            join public.entities c on c.id = r.entity_id and c.archived_at is null
            join public.roles ro on ro.id = r.role_id and ro.archived_at is null
           where r.entity_id = p_entity
             and exists (select 1 from public.employees x
                          where x.user_id = r.user_id and not x.active and x.left_on <= p_day)) p
   cross join lateral (select app.on_staff(p.user_id, p_day) as on_staff) s
   cross join lateral (
     select x.id, x.entity_id, x.left_on
       from public.employees x
      where x.user_id = p.user_id and not x.active and x.left_on <= p_day
        and (x.entity_id = p_entity or not s.on_staff)
      order by (x.entity_id = p_entity) desc, x.left_on desc, x.id
      limit 1) e
$$;
--> statement-breakpoint
revoke execute on function app.left_people(smallint, date) from public, app_user, app_reader, readonly_reporter;
--> statement-breakpoint
create function app.left_staff(p_entity smallint, p_day date)
  returns table (employee_id uuid, entity_id smallint, user_id uuid, left_on date,
                 on_staff_elsewhere boolean)
  language sql stable set search_path = '' as $$
  select l.employee_id, l.entity_id, l.user_id, l.left_on, l.on_staff_elsewhere
    from app.left_people(p_entity, p_day) l
    join public.users u on u.id = l.user_id and u.status in ('active', 'invited')
$$;
--> statement-breakpoint
revoke execute on function app.left_staff(smallint, date) from public, app_user, app_reader, readonly_reporter;
--> statement-breakpoint

-- 3. The same people of the request's companies, for whoever manages people: what waits on Home and
--    Team members. A row per staff record; ids, days, the company they left where it is one of the
--    request, and whether they are the last Executive of as many companies, whose sign-in nobody
--    may close (6 below).
create function app.left_sign_ins(p_day date)
  returns table (entity_id smallint, employee_id uuid, user_id uuid, left_on date,
                 on_staff_elsewhere boolean, last_executive boolean)
  language plpgsql stable security definer set search_path = '' as $$
#variable_conflict use_column
declare
  v_entities int[] := coalesce(app.entity_ids(), '{}'::int[]);
  v_widest integer;
begin
  if app.user_id() is null or not app.has_perm('admin.users.write:all') then
    raise exception 'admin.users.write:all is required' using errcode = '42501';
  end if;
  v_widest := app.widest_executive(null);
  return query
    select distinct case when l.entity_id = any (v_entities) then l.entity_id end, l.employee_id,
           l.user_id, l.left_on, l.on_staff_elsewhere,
           app.executive_in_use(l.user_id) and app.widest_executive(l.user_id) < v_widest
      from unnest(v_entities) as c(id)
     cross join lateral app.left_staff(c.id::smallint, p_day) l;
end
$$;
--> statement-breakpoint
revoke execute on function app.left_sign_ins(date) from public, readonly_reporter;
--> statement-breakpoint
grant execute on function app.left_sign_ins(date) to app_user, app_reader;
--> statement-breakpoint
--    The person a notice is about, for whoever manages people in a company of the request where
--    that person holds a role or was on the staff list: `employee`, somebody who left, by their
--    staff record; `user`, somebody whose sign-in was taken off their staff record. With each,
--    whether they can still sign in, by the same rule. Nobody is answered for a person who is back
--    on the staff list, and to anybody who does not manage people.
create function app.notice_person(p_kind text, p_subject uuid)
  returns table (user_id uuid, left_on date, can_sign_in boolean)
  language sql stable security definer set search_path = '' as $$
  with asked as (
    select e.user_id, e.entity_id, e.left_on,
           greatest(e.left_on, (now() at time zone 'Asia/Kolkata')::date) as day
      from public.employees e
     where p_kind = 'employee' and e.id = p_subject and not e.active and e.user_id is not null
    union all
    select p_subject, null::smallint, null::date, (now() at time zone 'Asia/Kolkata')::date
     where p_kind = 'user'
  ), person as (
    select a.*, app.on_staff(a.user_id, a.day) as on_staff from asked a
     where app.user_id() is not null and app.has_perm('admin.users.write:all')
  )
  select p.user_id, p.left_on,
         u.status in ('active', 'invited') and exists (
           select 1
             from public.user_entity_roles r
             join public.entities c on c.id = r.entity_id and c.archived_at is null
             join public.roles ro on ro.id = r.role_id and ro.archived_at is null
            where r.user_id = p.user_id
              and r.entity_id = any (coalesce(app.entity_ids(), '{}'::int[]))
              and (r.entity_id = p.entity_id or not p.on_staff))
    from person p
    join public.users u on u.id = p.user_id
   where (p_kind = 'employee' or not p.on_staff)
     and (p.entity_id = any (coalesce(app.entity_ids(), '{}'::int[]))
          or exists (select 1 from public.user_entity_roles r
                      where r.user_id = p.user_id
                        and r.entity_id = any (coalesce(app.entity_ids(), '{}'::int[]))))
$$;
--> statement-breakpoint
revoke execute on function app.notice_person(text, uuid) from public, readonly_reporter;
--> statement-breakpoint
grant execute on function app.notice_person(text, uuid) to app_user, app_reader;
--> statement-breakpoint

--    Whom to tell when HR takes a sign-in off a staff record, after which no staff list says whose
--    it is and no last day would find it: every Executive of the company but the person, while the
--    sign-in is open to a company in use and no staff list has it.
create function app.notice_unlinked_sign_in(p_entity smallint, p_user uuid)
  returns table (recipient_id uuid)
  language plpgsql stable security definer set search_path = '' as $$
begin
  perform app.require_notice_sender(p_entity);
  return query
    select x.user_id
      from app.notice_executives(p_entity) x
     where x.user_id <> p_user
       and not app.on_staff(p_user, (now() at time zone 'Asia/Kolkata')::date)
       and exists (select 1
                     from public.users u
                     join public.user_entity_roles r on r.user_id = u.id
                     join public.entities c on c.id = r.entity_id and c.archived_at is null
                    where u.id = p_user and u.status in ('active', 'invited'));
end
$$;
--> statement-breakpoint
revoke execute on function app.notice_unlinked_sign_in(smallint, uuid) from public, app_reader, readonly_reporter;
--> statement-breakpoint
grant execute on function app.notice_unlinked_sign_in(smallint, uuid) to app_user;
--> statement-breakpoint

--    Whether a person holds the Executive role in a company in use.
create function app.executive_in_use(p_user uuid) returns boolean
  language sql stable set search_path = '' as $$
  select exists (select 1
                   from public.user_entity_roles r
                   join public.roles ro on ro.id = r.role_id and ro.key = 'executive'
                                       and ro.archived_at is null
                   join public.entities c on c.id = r.entity_id and c.archived_at is null
                  where r.user_id = p_user)
$$;
--> statement-breakpoint
revoke execute on function app.executive_in_use(uuid) from public, app_user, app_reader, readonly_reporter;
--> statement-breakpoint

-- 10. The one way the platform closes a sign-in: of a person who has left (2), from the day after
--     their last day in India by the database's own clock, whatever roles they still hold. It takes
--     no person from its caller and finds them itself. Whoever a company in use still has on its
--     staff list keeps the sign-in, and so does whoever holds the Executive role in a company in
--     use: HR writes the staff list, and an Executive's sign-in is the Executives' to close
--     (status_after = status_before). Both stay among what waits for the Executives. Each person's
--     sign-in and staff records are held and read again before it is closed, so one being taken
--     back on the staff list at that moment is waited for and left alone. It ends the sign-ins and
--     the phones as a suspension does.
--     Whether it closes or not (`p_close`), it puts a closed sign-in's status right: Suspended
--     reads Left once the person has left, and Left reads Suspended once they are on a staff list
--     again. Neither opens anything.
create function app.close_left_sign_ins(p_entity smallint, p_limit integer, p_close boolean)
  returns table (user_id uuid, status_before text, status_after text, left_on date,
                 revoked_sessions integer)
  language plpgsql volatile security definer set search_path = '' as $$
#variable_conflict use_column
declare
  v_today date := (now() at time zone 'Asia/Kolkata')::date;
  v_person record;
  v_status text;
  v_sessions integer;
begin
  if app.user_id() is null or not app.has_perm('hr.signins.close:entity') then
    raise exception 'hr.signins.close is required' using errcode = '42501';
  end if;
  if not (p_entity = any (coalesce(app.entity_ids(), '{}'::int[]))) then
    raise exception 'the company is outside the request' using errcode = '42501';
  end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtext('admin.executives'));
  for v_person in
    select l.user_id, l.left_on
      from app.left_people(p_entity, v_today - 1) l
      join public.users u on u.id = l.user_id
     where not l.on_staff_elsewhere
       and (u.status = 'suspended' or (p_close and u.status in ('active', 'invited')))
     order by l.left_on, l.user_id
     limit p_limit
  loop
    select u.status into v_status from public.users u where u.id = v_person.user_id for update;
    perform 1 from public.employees e where e.user_id = v_person.user_id order by e.id for update;
    continue when v_status = 'offboarded' or not exists (
      select 1 from app.left_people(p_entity, v_today - 1) l
       where l.user_id = v_person.user_id and not l.on_staff_elsewhere);
    if v_status <> 'suspended' and app.executive_in_use(v_person.user_id) then
      return query select v_person.user_id, v_status, v_status, v_person.left_on, 0;
      continue;
    end if;
    update public.users set status = 'offboarded', updated_by = app.user_id()
     where id = v_person.user_id;
    update public.sessions set revoked_at = now(), revoked_reason = 'suspended'
     where user_id = v_person.user_id and revoked_at is null;
    get diagnostics v_sessions = row_count;
    update public.mobile_devices
       set revoked_at = now(), revoked_reason = 'suspended', revoked_by = app.user_id()
     where user_id = v_person.user_id and revoked_at is null;
    return query select v_person.user_id, v_status, 'offboarded'::text, v_person.left_on, v_sessions;
  end loop;
  return query
    update public.users u set status = 'suspended', updated_by = app.user_id()
     where u.status = 'offboarded'
       and u.id in (select r.user_id from public.user_entity_roles r where r.entity_id = p_entity)
       and app.on_staff(u.id, v_today)
    returning u.id, 'offboarded'::text, 'suspended'::text, null::date, 0;
end
$$;
--> statement-breakpoint
revoke execute on function app.close_left_sign_ins(smallint, integer, boolean) from public, app_reader, readonly_reporter;
--> statement-breakpoint
grant execute on function app.close_left_sign_ins(smallint, integer, boolean) to app_user;
