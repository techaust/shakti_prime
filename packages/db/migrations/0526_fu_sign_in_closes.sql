-- Whom the Executives are asked about when a person leaves (docs/03-roadmap-appendix/phase5.md
-- §6.4, DATABASE §4.1, SECURITY §2). Where the platform closes sign-ins itself, only those wait whom
-- the coming night closes; whoever it never closes is named from the last day on, as soon as it is
-- written down, as where the platform closes none.

-- 1. Whether the night closes the sign-in of a person who left, of a row of app.left_staff(): not
--    while a company in use has them on its staff list, not for a record the sign-in was merely
--    taken off, and never of an Executive of a company in use, whom only another Executive closes.
--    The closing and what the Executives are asked rest on this one function, so the two cannot
--    part. It runs as its caller, a definer below, and nobody else may; so does the next.
create function app.night_closes(p_user uuid, p_on_staff_elsewhere boolean, p_taken_off boolean)
  returns boolean
  language sql stable set search_path = '' as $$
  select not p_on_staff_elsewhere and not p_taken_off
     and not exists (select 1
                       from public.user_entity_roles r
                       join public.roles ro on ro.id = r.role_id and ro.key = 'executive'
                       join public.entities c on c.id = r.entity_id and c.archived_at is null
                      where r.user_id = p_user)
$$;
--> statement-breakpoint
revoke execute on function app.night_closes(uuid, boolean, boolean) from public, app_user, app_reader, readonly_reporter, auth_service, outbox_publisher, webhook_receiver;
--> statement-breakpoint

-- 2. The people who left by p_day, can still sign in and do not wait for the night. p_since is the
--    midnight before the night's last run, null where the platform closes none: then everybody.
--    Somebody the night closes is named only when its last run should have closed them and did not:
--    it would have closed them the day before too, and nothing that lets it do so came since, which
--    is a leaving written down, the sign-in taken off the record that still had them at work, the
--    sign-in opened again or the role of Executive taken away. A person is asked about as a whole:
--    one row the night closes them by leaves all their rows out.
create function app.left_to_close(p_day date, p_since timestamptz)
  returns table (entity_id smallint, user_id uuid, last_day date, employee_id uuid, left_on date,
                 on_staff_elsewhere boolean, taken_off boolean)
  language sql stable set search_path = '' as $$
  with l as (
    select s.*, bool_or(app.night_closes(s.user_id, s.on_staff_elsewhere, s.taken_off))
                  over (partition by s.user_id) as closes
      from app.left_staff(p_day, array['active', 'invited'], null) s
  )
  select l.entity_id, l.user_id, l.last_day, l.employee_id, l.left_on, l.on_staff_elsewhere,
         l.taken_off
    from l
   where p_since is null
      or not l.closes
      or (exists (select 1
                    from app.left_staff(p_day - 1, array['active', 'invited'], l.user_id) y
                   where app.night_closes(y.user_id, y.on_staff_elsewhere, y.taken_off)
                     and y.recorded_at < p_since)
          and not exists (select 1
                            from public.employees e
                           where e.former_user_id = l.user_id
                             and e.former_user_on >= (p_since at time zone 'Asia/Kolkata')::date)
          and not exists (
            select 1
              from public.audit_logs a
             where a.aggregate_type = 'user' and a.aggregate_id = l.user_id::text
               and a.created_at >= p_since and a.outcome = 'ok'
               -- A sign-in found open already has no status in its row.
               and ((a.command = 'admin.user.reactivate' and a.after_json ->> 'status' is not null)
                    or (a.command = 'admin.user.role.set'
                        and a.before_json @> '{"entityRoles": [{"roleKey": "executive"}]}'::jsonb))))
$$;
--> statement-breakpoint
revoke execute on function app.left_to_close(date, timestamptz) from public, app_user, app_reader, readonly_reporter, auth_service, outbox_publisher, webhook_receiver;
--> statement-breakpoint

-- 3. What waits on Home and Team members, and who is still to be told: as they were, of those people.
create or replace function app.left_sign_ins(p_day date, p_recorded_before timestamptz)
  returns table (entity_id smallint, user_id uuid, employee_id uuid, left_on date,
                 on_staff_elsewhere boolean, taken_off boolean)
  language plpgsql stable security definer set search_path = '' as $$
begin
  if app.user_id() is null or not app.has_perm('admin.users.write:all') then
    raise exception 'admin.users.write:all is required' using errcode = '42501';
  end if;
  return query
    select l.entity_id, l.user_id, l.employee_id, l.left_on, l.on_staff_elsewhere, l.taken_off
      from app.left_to_close(p_day, p_recorded_before) l
     where l.entity_id = any (coalesce(app.entity_ids(), '{}'::int[]));
end
$$;
--> statement-breakpoint
create or replace function app.notice_left_sign_ins(p_entity smallint, p_day date,
                                                    p_recorded_before timestamptz, p_employee uuid,
                                                    p_limit integer)
  returns table (recipient_id uuid, user_id uuid, dedupe_key text)
  language plpgsql stable security definer set search_path = '' as $$
begin
  perform app.require_notice_sender(p_entity);
  return query
    select x.user_id, l.user_id, k.dedupe_key
      from app.left_to_close(p_day, p_recorded_before) l
     cross join lateral (
       select 'left_can_sign_in:' || l.user_id::text || ':' || l.last_day::text) k(dedupe_key)
     cross join app.notice_executives(p_entity) x
     where l.entity_id = p_entity
       and (p_employee is null
            or exists (select 1 from public.employees e
                        where e.id = p_employee and e.entity_id = p_entity
                          and l.user_id in (e.user_id, e.former_user_id)))
       and x.user_id <> l.user_id
       and not exists (select 1 from public.notifications n
                        where n.user_id = x.user_id and n.dedupe_key = k.dedupe_key)
     order by l.last_day, l.user_id, x.user_id
     limit p_limit;
end
$$;
--> statement-breakpoint

-- 4. The night's closing, as it was but for the question of whom it closes.
create or replace function app.close_left_sign_ins(p_entity smallint, p_limit integer)
  returns table (user_id uuid, closed boolean, status_before text, revoked_sessions integer)
  language plpgsql volatile security definer set search_path = '' as $$
#variable_conflict use_column
declare
  v_yesterday date := (now() at time zone 'Asia/Kolkata')::date - 1;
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
    select l.user_id, l.last_day, x.closes
      from app.left_staff(v_yesterday, array['active', 'invited'], null) l
     cross join lateral (
       select app.night_closes(l.user_id, l.on_staff_elsewhere, l.taken_off) as closes) x
     where l.entity_id = p_entity and not l.on_staff_elsewhere and not l.taken_off
     order by x.closes desc, l.last_day, l.user_id
     limit p_limit
  loop
    -- An Executive, answered as left open.
    if not v_person.closes then
      return query select v_person.user_id, false, null::text, 0;
      continue;
    end if;
    perform 1 from public.employees e where e.user_id = v_person.user_id order by e.id for share;
    select u.status into v_status from public.users u
     where u.id = v_person.user_id and u.status in ('active', 'invited') for no key update;
    continue when not found;
    continue when not exists (
      select 1 from app.left_staff(v_yesterday, array['active', 'invited'], v_person.user_id) l
       where l.entity_id = p_entity
         and app.night_closes(l.user_id, l.on_staff_elsewhere, l.taken_off));
    update public.users set status = 'offboarded', updated_by = app.user_id()
     where id = v_person.user_id;
    update public.sessions set revoked_at = now(), revoked_reason = 'suspended'
     where user_id = v_person.user_id and revoked_at is null;
    get diagnostics v_sessions = row_count;
    update public.mobile_devices
       set revoked_at = now(), revoked_reason = 'suspended', revoked_by = app.user_id()
     where user_id = v_person.user_id and revoked_at is null;
    return query select v_person.user_id, true, v_status, v_sessions;
  end loop;
end
$$;
