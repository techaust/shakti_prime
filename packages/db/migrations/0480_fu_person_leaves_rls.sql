-- When a person leaves (docs/03-roadmap-appendix/phase5.md §6.4, DATABASE §4.1, SECURITY §2 and
-- §3.3): their staff record ends in one company, their sign-in is one for the group and stays open
-- until somebody closes it. The Executives are told while it is open, what waits is read from the
-- records and never from a mark, and the platform may close it the day after the last day where the
-- setting says so. The last Executive is counted by the companies they hold.

-- 1. The platform-only permissions, the latest list with the closing of a sign-in.
create or replace function app.platform_only_permissions() returns text[]
  language sql immutable set search_path = '' as $$
  select array['files.process', 'imports.process', 'crm.score.refresh', 'crm.duplicates.scan',
               'sales.quote.expire', 'notifications.send', 'knowledge.index',
               'crm.handover.run', 'platform.jobs.check', 'crm.retention.run',
               'webhooks.process', 'crm.dnd.record', 'knowledge.playbook.check',
               'calls.process', 'crm.ingest.run', 'messaging.process',
               'voice.session.record', 'sales.quote.accept.remote',
               'messaging.media.expire', 'projects.draft',
               'inventory.reservations.process',
               'finance.milestones.process',
               -- U2 reorder drafts and the purchase order's PDF and mail
               'procurement.reorder.draft', 'procurement.po.print',
               -- TC2 a Tally connector's own calls
               'tally.connector.sync',
               -- FN3 payment reminders
               'finance.reminders.process',
               -- D2 the e-way bill watch
               'inventory.eway.watch',
               -- AU1 the nightly demotion check
               'agents.autonomy.demote',
               -- TC3 reconciling Tally vouchers
               'finance.recon.match',
               -- J9 visit reminders
               'projects.reminders.process',
               -- J7 a customer's document from WhatsApp
               'documents.classify',
               -- HR3 the incentive close and ledger
               'hr.incentives.process',
               -- DP1 the export of a person's records
               'privacy.export.build',
               -- Approved leave on the visit schedule
               'projects.unavailability.process',
               -- The sign-in of a person who left
               'hr.signins.close']::text[]
$$;
--> statement-breakpoint

-- 2. The people who left by a day, found by the staff lists as a whole and never by a role in the
--    company they left (review DR1): at least one staff record of theirs has ended and none runs in
--    a company in use. A record still running in a company put away counts for nobody, as its roles
--    do. A row for each company in use where they still hold a role, whatever its own staff list
--    says, with the day they left it when it has one. Somebody a company in use still has on its
--    list (a last day there still to come included) has a row only for a company they did leave and
--    still hold a role in: the role is what goes there, not the sign-in.
--    A sign-in taken off a staff record that ends within 30 days is told as a leaving is (DR4): the
--    record's end is then that person's too, and taken_off says that no list names them any more.
--    recorded_at is when the last leaving was written down. Every read, notice and closing asks
--    this one function; it runs as its caller, a definer below, and nobody else may.
create function app.left_staff(p_day date, p_statuses text[], p_user uuid)
  returns table (entity_id smallint, user_id uuid, last_day date, employee_id uuid, left_on date,
                 on_staff_elsewhere boolean, taken_off boolean, recorded_at timestamptz)
  language sql stable set search_path = '' as $$
  with ended as (
    select e.id, e.entity_id, e.user_id, e.left_on, e.updated_at, false as taken_off
      from public.employees e
     where e.user_id is not null and not e.active and e.left_on <= p_day
       and (p_user is null or e.user_id = p_user)
     union all
    select e.id, e.entity_id, e.former_user_id, e.left_on, e.updated_at, true
      from public.employees e
     where e.former_user_id is not null and e.former_user_id is distinct from e.user_id
       and not e.active and e.left_on <= p_day and e.left_on <= e.former_user_on + 30
       and (p_user is null or e.former_user_id = p_user)
  ), person as (
    select x.user_id, max(x.left_on) as last_day, bool_and(x.taken_off) as taken_off,
           max(x.updated_at) as recorded_at
      from ended x
     group by x.user_id
  ), running as (
    select e.user_id, e.entity_id
      from public.employees e
      join public.entities c on c.id = e.entity_id and c.archived_at is null
     where (e.active or e.left_on > p_day)
       and e.user_id in (select p.user_id from person p)
  )
  select r.entity_id, p.user_id, p.last_day, o.id, o.left_on, s.anywhere,
         coalesce(o.taken_off, p.taken_off), p.recorded_at
    from person p
    join public.users u on u.id = p.user_id and u.status = any (p_statuses)
    join public.user_entity_roles r on r.user_id = p.user_id
    join public.entities c on c.id = r.entity_id and c.archived_at is null
    join public.roles ro on ro.id = r.role_id and ro.archived_at is null
   cross join lateral (
     select exists (select 1 from running n where n.user_id = p.user_id) as anywhere,
            exists (select 1 from running n
                     where n.user_id = p.user_id and n.entity_id = r.entity_id) as here) s
    left join lateral (
     select x.id, x.left_on, x.taken_off
       from ended x
      where x.user_id = p.user_id and x.entity_id = r.entity_id
      order by x.taken_off, x.left_on desc, x.id
      limit 1) o on true
   where not s.anywhere or (o.id is not null and not s.here)
$$;
--> statement-breakpoint
revoke execute on function app.left_staff(date, text[], uuid) from public, app_user, app_reader, readonly_reporter;
--> statement-breakpoint

-- 3. The same people of the request's companies, for whoever manages people: what waits on Home and
--    Team members. A row per company where they still hold a role; ids, days and a yes or no.
--    p_recorded_before leaves out a leaving written down since, which the night's run still has its
--    turn at, where the platform closes sign-ins itself.
create function app.left_sign_ins(p_day date, p_recorded_before timestamptz)
  returns table (entity_id smallint, user_id uuid, employee_id uuid, left_on date,
                 on_staff_elsewhere boolean, taken_off boolean)
  language plpgsql stable security definer set search_path = '' as $$
begin
  if app.user_id() is null or not app.has_perm('admin.users.write:all') then
    raise exception 'admin.users.write:all is required' using errcode = '42501';
  end if;
  return query
    select l.entity_id, l.user_id, l.employee_id, l.left_on, l.on_staff_elsewhere, l.taken_off
      from app.left_staff(p_day, array['active', 'invited'], null) l
     where l.entity_id = any (coalesce(app.entity_ids(), '{}'::int[]))
       and (p_recorded_before is null or l.recorded_at < p_recorded_before);
end
$$;
--> statement-breakpoint
revoke execute on function app.left_sign_ins(date, timestamptz) from public, readonly_reporter;
--> statement-breakpoint
grant execute on function app.left_sign_ins(date, timestamptz) to app_user, app_reader;
--> statement-breakpoint

--    One of them, whatever their sign-in is now, for a notice's own line: the day where a company of
--    the request has one on its staff list, and whether they can still sign in. No row for anybody
--    who has not left, or who holds no role in a company of the request.
create function app.left_person(p_user uuid, p_day date)
  returns table (left_on date, can_sign_in boolean, taken_off boolean)
  language plpgsql stable security definer set search_path = '' as $$
begin
  if app.user_id() is null or not app.has_perm('admin.users.write:all') then
    raise exception 'admin.users.write:all is required' using errcode = '42501';
  end if;
  return query
    select max(l.left_on), bool_or(u.status in ('active', 'invited')), bool_and(l.taken_off)
      from app.left_staff(p_day, array['active', 'invited', 'suspended', 'offboarded'], p_user) l
      join public.users u on u.id = l.user_id
     where p_user is not null
       and l.entity_id = any (coalesce(app.entity_ids(), '{}'::int[]))
    having count(*) > 0;
end
$$;
--> statement-breakpoint
revoke execute on function app.left_person(uuid, date) from public, readonly_reporter;
--> statement-breakpoint
grant execute on function app.left_person(uuid, date) to app_user, app_reader;
--> statement-breakpoint

-- 4. For HR, before it marks a person as left: no sign-in linked to the record (none), one that is
--    closed, or one that opens a company in use (open); and whether anybody hears of it, an active
--    Executive but the person themselves in a company where they hold a role: the Executives are who
--    closes it (DR13). HR reads no sign-in's status itself (users_read), and is told of no other
--    company by name. No row for a record outside the request.
create function app.employee_leaving(p_employee uuid)
  returns table (sign_in text, someone_told boolean)
  language plpgsql stable security definer set search_path = '' as $$
begin
  if app.user_id() is null or not app.has_perm('hr.employee.write:all') then
    raise exception 'hr.employee.write:all is required' using errcode = '42501';
  end if;
  return query
    select case when e.user_id is null then 'none'
                when u.status in ('active', 'invited') and w.companies <> '{}' then 'open'
                else 'closed' end,
           exists (select 1
                     from public.user_entity_roles x
                     join public.users xu on xu.id = x.user_id and xu.status = 'active'
                     join public.roles xr on xr.id = x.role_id and xr.key = 'executive'
                                         and xr.archived_at is null
                    where x.entity_id = any (w.companies)
                      and x.user_id is distinct from e.user_id)
      from public.employees e
      left join public.users u on u.id = e.user_id
     cross join lateral (
       select coalesce(array_agg(r.entity_id), '{}'::smallint[]) as companies
         from public.user_entity_roles r
         join public.entities c on c.id = r.entity_id and c.archived_at is null
         join public.roles ro on ro.id = r.role_id and ro.archived_at is null
        where r.user_id = e.user_id) w
     where e.id = p_employee
       and e.entity_id = any (coalesce(app.entity_ids(), '{}'::int[]));
end
$$;
--> statement-breakpoint
revoke execute on function app.employee_leaving(uuid) from public, readonly_reporter;
--> statement-breakpoint
grant execute on function app.employee_leaving(uuid) to app_user, app_reader;
--> statement-breakpoint

-- 5. For the notify worker: who is still to be told of whom. Every Executive of a company where a
--    person who left still holds a role, but the person themselves, once a last day (the notice's
--    own key), so the event, the five-minute scan and a repeat of either tell nobody twice, and a
--    run that was missed is caught up. The event asks about its one staff record, in its own
--    company; the scan leaves it out and reaches the others.
create function app.notice_left_sign_ins(p_entity smallint, p_day date,
                                         p_recorded_before timestamptz, p_employee uuid,
                                         p_limit integer)
  returns table (recipient_id uuid, user_id uuid, dedupe_key text)
  language plpgsql stable security definer set search_path = '' as $$
begin
  perform app.require_notice_sender(p_entity);
  return query
    select x.user_id, l.user_id, k.dedupe_key
      from app.left_staff(p_day, array['active', 'invited'], null) l
     cross join lateral (
       select 'left_can_sign_in:' || l.user_id::text || ':' || l.last_day::text) k(dedupe_key)
     cross join app.notice_executives(p_entity) x
     where l.entity_id = p_entity
       and (p_recorded_before is null or l.recorded_at < p_recorded_before)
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
revoke execute on function app.notice_left_sign_ins(smallint, date, timestamptz, uuid, integer) from public, app_reader, readonly_reporter;
--> statement-breakpoint
grant execute on function app.notice_left_sign_ins(smallint, date, timestamptz, uuid, integer) to app_user;
--> statement-breakpoint

-- 6. The last Executive. Until now any active Executive counted, whatever companies they held, so
--    two who held every company could suspend each other at once while a third held one, and nobody
--    was left to manage the people of the others. What counts now is how many live companies the
--    widest active Executive holds: a change may not make that fewer. While somebody holds every
--    company, one who does must remain; where nobody does yet (a company just added), the widest
--    must, and nobody is stopped from giving the role in the new one. The internal count may leave
--    one person out, to ask before a change instead of after it.
create function app.widest_executive(p_without uuid) returns integer
  language sql stable set search_path = '' as $$
  select coalesce(max(h.companies), 0)::int
    from (select count(distinct r.entity_id) as companies
            from public.users u
            join public.user_entity_roles r on r.user_id = u.id
            join public.roles ro on ro.id = r.role_id and ro.key = 'executive'
                                 and ro.archived_at is null
            join public.entities c on c.id = r.entity_id and c.archived_at is null
           where u.status = 'active'
             and u.id is distinct from p_without
           group by u.id) h
$$;
--> statement-breakpoint
revoke execute on function app.widest_executive(uuid) from public, app_user, app_reader, readonly_reporter;
--> statement-breakpoint
create function app.executive_reach() returns integer
  language plpgsql stable security definer set search_path = '' as $$
begin
  if app.user_id() is null or not app.has_perm('admin.users.write:all') then
    raise exception 'admin.users.write:all is required' using errcode = '42501';
  end if;
  return app.widest_executive(null);
end
$$;
--> statement-breakpoint
revoke execute on function app.executive_reach() from public, readonly_reporter;
--> statement-breakpoint
grant execute on function app.executive_reach() to app_user;
--> statement-breakpoint
drop function app.active_executive_count();
--> statement-breakpoint

--    A company put away, or taken back into use, changes what every Executive holds, so whoever
--    writes it waits for the same lock as a change of a person, and the two never miss each other.
--    One who held every company in use still does when one of them goes; what it can do is take the
--    only company of the only Executive, after which nobody could manage anybody: that is refused.
--    Taking a company back is never refused: whoever holds a role in it holds it again, and where
--    nobody does the widest Executive still counts, as when a company is added.
create function app.entities_archive_guard() returns trigger
  language plpgsql security definer set search_path = '' as $$
begin
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtext('admin.executives'));
  if new.archived_at is not null and app.widest_executive(null) = 0 and exists (
    select 1
      from public.user_entity_roles r
      join public.users u on u.id = r.user_id and u.status = 'active'
      join public.roles ro on ro.id = r.role_id and ro.key = 'executive' and ro.archived_at is null
     where r.entity_id = new.id) then
    raise exception 'no Executive would be left with a company in use'
      using errcode = '23514', constraint = 'entities_last_executive';
  end if;
  return null;
end
$$;
--> statement-breakpoint
revoke execute on function app.entities_archive_guard() from public, app_user, app_reader, readonly_reporter;
--> statement-breakpoint
create trigger entities_archive_guard after update of archived_at on public.entities
  for each row when ((old.archived_at is null) <> (new.archived_at is null))
  execute function app.entities_archive_guard();
--> statement-breakpoint

-- 7. Whether the caller still is who the request says: a request's rights are read when it starts,
--    so one that waited for the admin changes' lock asks again whether its person's sign-in is
--    open and still manages people in every company of the request.
create function app.still_manages_people() returns boolean
  language plpgsql stable security definer set search_path = '' as $$
declare
  v_user uuid := app.user_id();
  v_entities int[] := coalesce(app.entity_ids(), '{}'::int[]);
begin
  if v_user is null or not app.has_perm('admin.users.write:all') then
    raise exception 'admin.users.write:all is required' using errcode = '42501';
  end if;
  return cardinality(v_entities) > 0
     and exists (select 1 from public.users u where u.id = v_user and u.status = 'active')
     and not exists (
       select 1 from unnest(v_entities) as c(id)
        where not exists (
          select 1
            from public.user_entity_roles r
            join public.entities x on x.id = r.entity_id and x.archived_at is null
            join public.roles ro on ro.id = r.role_id and ro.archived_at is null
            join public.role_permissions rp on rp.role_id = ro.id
                                           and rp.permission_key = 'admin.users.write'
                                           and rp.scope = 'all'
           where r.user_id = v_user and r.entity_id = c.id));
end
$$;
--> statement-breakpoint
revoke execute on function app.still_manages_people() from public, readonly_reporter;
--> statement-breakpoint
grant execute on function app.still_manages_people() to app_user;
--> statement-breakpoint

-- 8. What a sign-in opens to when it is opened again: active for a person who has set a password,
--    else the invitation it was. Read from the auth module's own row, which no request reads, and
--    answered as a yes or no for a person whose every company is in the request.
create function app.user_has_password(p_user uuid) returns boolean
  language plpgsql stable security definer set search_path = '' as $$
begin
  if app.user_id() is null or not app.has_perm('admin.users.write:all') then
    raise exception 'admin.users.write:all is required' using errcode = '42501';
  end if;
  if app.user_roles_outside_request(p_user) <> '{}' then
    raise exception 'the person works in a company outside the request' using errcode = '42501';
  end if;
  return exists (select 1 from public.auth_accounts a
                  where a.user_id = p_user and a.password is not null);
end
$$;
--> statement-breakpoint
revoke execute on function app.user_has_password(uuid) from public, readonly_reporter;
--> statement-breakpoint
grant execute on function app.user_has_password(uuid) to app_user;
--> statement-breakpoint

-- 9. Whether a person has left: a staff record of theirs has ended by the day and no company in use
--    has them on its list any more. A sign-in closed for them reads Left, and for anybody else
--    Suspended.
create function app.person_has_left(p_user uuid, p_day date) returns boolean
  language plpgsql stable security definer set search_path = '' as $$
begin
  if app.user_id() is null or not app.has_perm('admin.users.write:all') then
    raise exception 'admin.users.write:all is required' using errcode = '42501';
  end if;
  if app.user_roles_outside_request(p_user) <> '{}' then
    raise exception 'the person works in a company outside the request' using errcode = '42501';
  end if;
  return (select coalesce(bool_or(not e.active and e.left_on <= p_day), false)
                 and not coalesce(bool_or((e.active or e.left_on > p_day)
                                          and c.archived_at is null), false)
            from public.employees e
            join public.entities c on c.id = e.entity_id
           where e.user_id = p_user);
end
$$;
--> statement-breakpoint
revoke execute on function app.person_has_left(uuid, date) from public, readonly_reporter;
--> statement-breakpoint
grant execute on function app.person_has_left(uuid, date) to app_user;
--> statement-breakpoint

-- 10. The one way the platform closes a sign-in: of a person who left, from the day after their last
--     day in India by the database's own clock. It takes no person from its caller and finds them
--     itself. It never closes the sign-in of an Executive of a company in use, whom only another
--     Executive closes (closed = false; DR2, DR3): HR says who left, and closing an Executive is not
--     HR's. Whoever a company still has on its staff list keeps the sign-in, and so does whoever a
--     sign-in merely taken off a record points at; all of them stay among what waits for the
--     Executives. It waits for the lock every such change takes, hr.employee.reinstate included,
--     and reads each person again under their own rows' locks, in the order HR's commands take them,
--     so somebody put back meanwhile is left alone (DR6). It ends the sign-ins and the phones as a
--     suspension does.
create function app.close_left_sign_ins(p_entity smallint, p_limit integer)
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
    select l.user_id, l.last_day, x.executive
      from app.left_staff(v_yesterday, array['active', 'invited'], null) l
     cross join lateral (
       select exists (select 1
                        from public.user_entity_roles r
                        join public.roles ro on ro.id = r.role_id and ro.key = 'executive'
                        join public.entities c on c.id = r.entity_id and c.archived_at is null
                       where r.user_id = l.user_id) as executive) x
     where l.entity_id = p_entity and not l.on_staff_elsewhere and not l.taken_off
     order by x.executive, l.last_day, l.user_id
     limit p_limit
  loop
    if v_person.executive then
      return query select v_person.user_id, false, null::text, 0;
      continue;
    end if;
    perform 1 from public.employees e where e.user_id = v_person.user_id order by e.id for share;
    select u.status into v_status from public.users u
     where u.id = v_person.user_id and u.status in ('active', 'invited') for no key update;
    continue when not found;
    continue when not exists (
      select 1 from app.left_staff(v_yesterday, array['active', 'invited'], v_person.user_id) l
       where l.entity_id = p_entity and not l.on_staff_elsewhere and not l.taken_off);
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
--> statement-breakpoint
revoke execute on function app.close_left_sign_ins(smallint, integer) from public, app_reader, readonly_reporter;
--> statement-breakpoint
grant execute on function app.close_left_sign_ins(smallint, integer) to app_user;
--> statement-breakpoint

-- 11. A sign-in already suspended when its person leaves reads Left from their last day on (DR5):
--     the status says why it is closed, and somebody who left holds no team back. It opens and closes
--     nothing, so it runs every night whatever the setting, and answers whom it changed.
create function app.settle_left_statuses(p_entity smallint, p_limit integer) returns setof uuid
  language plpgsql volatile security definer set search_path = '' as $$
declare
  v_today date := (now() at time zone 'Asia/Kolkata')::date;
begin
  if app.user_id() is null or not app.has_perm('hr.signins.close:entity') then
    raise exception 'hr.signins.close is required' using errcode = '42501';
  end if;
  if not (p_entity = any (coalesce(app.entity_ids(), '{}'::int[]))) then
    raise exception 'the company is outside the request' using errcode = '42501';
  end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtext('admin.executives'));
  return query
    update public.users u set status = 'offboarded', updated_by = app.user_id()
     where u.status = 'suspended'
       and u.id in (select l.user_id
                      from app.left_staff(v_today, array['suspended'], null) l
                     where l.entity_id = p_entity and not l.on_staff_elsewhere and not l.taken_off
                     order by l.last_day, l.user_id
                     limit p_limit)
    returning u.id;
end
$$;
--> statement-breakpoint
revoke execute on function app.settle_left_statuses(smallint, integer) from public, app_reader, readonly_reporter;
--> statement-breakpoint
grant execute on function app.settle_left_statuses(smallint, integer) to app_user;
--> statement-breakpoint

-- 12. Whoever has a last day still to come, today included, is on the staff list and works as before;
--     the day after, by the date alone and with no job to run, they are not. `active` says only
--     that no last day is known (`employees_active_check`), so everything that asks who is on the
--     staff list asks this instead.
create function app.on_staff(p_left_on date)
returns boolean
language sql
stable
set search_path = ''
as $$
  select p_left_on is null or p_left_on >= (now() at time zone 'Asia/Kolkata')::date
$$;
--> statement-breakpoint
revoke execute on function app.on_staff(date) from public, readonly_reporter;
--> statement-breakpoint
grant execute on function app.on_staff(date) to app_user, app_reader;
--> statement-breakpoint
-- The functions as they were, but for that question.
create or replace function app.attendance_covers(p_entity smallint, p_user uuid, p_manager uuid)
returns boolean
language sql
stable
set search_path = ''
as $$
  select app.user_id() is not null
     and p_entity = any (coalesce(app.entity_ids(), '{}'::int[]))
     and ((p_user is not null and p_user = app.user_id())
          or app.has_perm('hr.attendance.manage:all')
          or app.has_perm('hr.attendance.read:entity')
          or (app.has_perm('hr.attendance.read:team')
              and exists (select 1 from public.employees m
                           where m.id = p_manager and m.entity_id = p_entity
                             and m.user_id = app.user_id() and app.on_staff(m.left_on))))
$$;
--> statement-breakpoint
create or replace function app.attendance_manages(p_employee uuid)
returns boolean
language plpgsql
stable
security definer
set search_path = ''
as $$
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
                    and app.on_staff(m.left_on));
end
$$;
--> statement-breakpoint
create or replace function app.attendance_people(p_employee_ids uuid[])
returns TABLE(id uuid, entity_id smallint, name text, user_id uuid, manager_id uuid, shift_id uuid, joined_on date, left_on date, active boolean)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if app.user_id() is null or p_employee_ids is null or cardinality(p_employee_ids) > 500 then
    return;
  end if;
  return query
    select e.id, e.entity_id, e.name, e.user_id, e.manager_id, e.shift_id, e.joined_on,
           e.left_on, app.on_staff(e.left_on)
      from public.employees e
     where e.id = any (p_employee_ids)
       and app.attendance_covers(e.entity_id, e.user_id, e.manager_id);
end
$$;
--> statement-breakpoint
create or replace function app.attendance_person(p_employee uuid)
returns TABLE(id uuid, entity_id smallint, user_id uuid, manager_id uuid, shift_id uuid, joined_on date, left_on date, active boolean)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if app.user_id() is null or p_employee is null then
    return;
  end if;
  return query
    select e.id, e.entity_id, e.user_id, e.manager_id, e.shift_id, e.joined_on, e.left_on,
           app.on_staff(e.left_on)
      from public.employees e
     where e.id = p_employee
       and app.attendance_covers(e.entity_id, e.user_id, e.manager_id);
end
$$;
--> statement-breakpoint
create or replace function app.attendance_roster(p_entity smallint, p_after_name text, p_after_id uuid, p_limit integer, p_staff_from date default null)
returns TABLE(id uuid, name text, shift_id uuid, joined_on date, left_on date, active boolean)
language plpgsql
stable
security definer
set search_path = ''
as $$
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
      select e.id, e.name, e.shift_id, e.joined_on, e.left_on, app.on_staff(e.left_on)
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
    select e.id, e.name, e.shift_id, e.joined_on, e.left_on, app.on_staff(e.left_on)
      from public.employees e
     where e.entity_id = p_entity
       and (e.user_id = v_user
            or e.manager_id in (select m.id from public.employees m
                                 where m.entity_id = p_entity and m.user_id = v_user
                                   and app.on_staff(m.left_on)))
       and (p_staff_from is null or e.left_on is null or e.left_on >= p_staff_from)
       and (p_after_name is null or (lower(e.name), e.id) > (lower(p_after_name), v_after))
     order by lower(e.name), e.id
     limit v_limit;
end
$$;
--> statement-breakpoint
create or replace function app.expense_managed_employees()
returns SETOF uuid
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if app.user_id() is null or not app.has_perm('finance.expense.approve:team') then
    return;
  end if;
  return query
    select e.id
      from public.employees m
      join public.employees e on e.manager_id = m.id and e.entity_id = m.entity_id
     where m.user_id = app.user_id()
       and app.on_staff(m.left_on)
       and m.entity_id = any (coalesce(app.entity_ids(), '{}'::int[]));
end
$$;
--> statement-breakpoint
create or replace function app.expense_manages(p_employee uuid)
returns boolean
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if p_employee is null or app.user_id() is null
     or not app.has_perm('finance.expense.approve:team') then
    return false;
  end if;
  return exists (select 1 from public.employees e
                   join public.employees m on m.id = e.manager_id and m.entity_id = e.entity_id
                  where e.id = p_employee
                    and e.entity_id = any (coalesce(app.entity_ids(), '{}'::int[]))
                    and m.user_id = app.user_id()
                    and app.on_staff(m.left_on));
end
$$;
--> statement-breakpoint
create or replace function app.hr_manages(p_manager uuid)
returns boolean
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if p_manager is null or app.user_id() is null
     or not app.has_perm('hr.leave.approve:team') then
    return false;
  end if;
  return exists (select 1 from public.employees m
                  where m.id = p_manager and m.user_id = app.user_id() and app.on_staff(m.left_on));
end
$$;
--> statement-breakpoint
create or replace function app.leave_sole_approver(p_request uuid)
returns boolean
language plpgsql
stable
security definer
set search_path = ''
as $$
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
                             where m.id = v_manager and m.user_id = uer.user_id and app.on_staff(m.left_on)))));
end
$$;
--> statement-breakpoint
drop policy leave_requests_insert on leave_requests;
--> statement-breakpoint
create policy leave_requests_insert on leave_requests for insert to app_user with check (
  entity_id = any ((select app.entity_ids())::int[])
  and requested_by = (select app.user_id())
  and state = 'requested'
  and exists (select 1 from employees e
               where e.id = leave_requests.employee_id and e.entity_id = leave_requests.entity_id
                 and app.on_staff(e.left_on)
                 and ((e.user_id = (select app.user_id())
                       and (select app.has_perm('hr.leave.request:own')))
                      or (select app.has_perm('hr.employee.write:all'))))
  and exists (select 1 from leave_types t
               where t.id = leave_requests.leave_type_id and t.archived_at is null
                 and (t.entity_id is null or t.entity_id = leave_requests.entity_id)));
--> statement-breakpoint
drop policy attendance_events_insert on attendance_events;
--> statement-breakpoint
create policy attendance_events_insert on attendance_events for insert to app_user with check (
  entity_id = any ((select app.entity_ids())::int[])
  and (select app.has_perm('hr.attendance.record:own'))
  and created_by = (select app.user_id())
  and exists (select 1 from employees e
               where e.id = attendance_events.employee_id
                 and e.entity_id = attendance_events.entity_id
                 and e.user_id = (select app.user_id())
                 and app.on_staff(e.left_on))
  and exists (select 1 from files f
               where f.id = attendance_events.selfie_file_id
                 and f.entity_id = attendance_events.entity_id
                 and f.purpose = 'attendance_selfie'
                 and f.created_by = (select app.user_id())
                 and f.status not in ('pending', 'rejected')
                 and f.deleted_at is null)
  and (project_id is null
       or exists (select 1 from project_assignments a
                    join projects p on p.id = a.project_id and p.entity_id = a.entity_id
                   where a.project_id = attendance_events.project_id
                     and a.entity_id = attendance_events.entity_id
                     and a.person_id = (select app.user_id())
                     and p.site_id = attendance_events.customer_site_id)));
--> statement-breakpoint
drop policy expense_claims_insert on expense_claims;
--> statement-breakpoint
create policy expense_claims_insert on expense_claims for insert to app_user with check (
  entity_id = any ((select app.entity_ids())::int[])
  and (select app.has_perm('finance.expense.submit:own'))
  and created_by = (select app.user_id())
  and state = 'draft'
  and exists (select 1 from employees e
               where e.id = expense_claims.employee_id
                 and e.entity_id = expense_claims.entity_id
                 and e.user_id = (select app.user_id())
                 and app.on_staff(e.left_on)));
--> statement-breakpoint
drop policy regularisations_insert on regularisations;
--> statement-breakpoint
create policy regularisations_insert on regularisations for insert to app_user with check (
  entity_id = any ((select app.entity_ids())::int[])
  and requested_by = (select app.user_id())
  and state = 'requested'
  and exists (select 1 from employees e
               where e.id = regularisations.employee_id
                 and e.entity_id = regularisations.entity_id
                 and ((e.user_id = (select app.user_id()) and app.on_staff(e.left_on)
                       and (select app.has_perm('hr.attendance.record:own')))
                      or (select app.has_perm('hr.attendance.manage:all')))));
--> statement-breakpoint

-- 13. Whose sign-in the night closed since a moment, for the Executives and HR in the morning (DR9),
--     from the trail: a row for each company of the request that has them on its staff list, or, for
--     whoever manages people, where they hold a role; with their name, whether that company has put
--     them back since, and whether the sign-in is still closed. Somebody back on the list who can
--     sign in again is no longer named.
create function app.night_closed_sign_ins(p_since timestamptz)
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
    select c.id::smallint, u.id, coalesce(e.name, u.name), e.id,
           coalesce(e.id is not null and app.on_staff(e.left_on), false),
           u.status not in ('active', 'invited')
      from (select distinct a.aggregate_id::uuid as id
              from public.audit_logs a
             where a.actor_principal_id = '01990000-0000-7000-8000-000000000501'
               and a.command = 'hr.sign_in.close_left' and a.outcome = 'ok'
               and a.created_at >= p_since
               and a.before_json ->> 'status' in ('active', 'invited')) n
      join public.users u on u.id = n.id
     cross join unnest(coalesce(app.entity_ids(), '{}'::int[])) as c(id)
      left join public.employees e on e.user_id = u.id and e.entity_id = c.id
     where (e.id is not null
            or (v_admin and exists (select 1 from public.user_entity_roles r
                                     where r.user_id = u.id and r.entity_id = c.id)))
       and not (u.status in ('active', 'invited') and (e.id is null or app.on_staff(e.left_on)))
     order by lower(coalesce(e.name, u.name)), u.id, c.id;
end
$$;
--> statement-breakpoint
revoke execute on function app.night_closed_sign_ins(timestamptz) from public, readonly_reporter;
--> statement-breakpoint
grant execute on function app.night_closed_sign_ins(timestamptz) to app_user, app_reader;
--> statement-breakpoint

-- 14. What HR's change of a record's sign-in keeps beside it.
grant update (former_user_id, former_user_on) on employees to app_user;
--> statement-breakpoint
alter table notification_preferences validate constraint notification_preferences_type_check;
--> statement-breakpoint
alter table notifications validate constraint notifications_type_check;
--> statement-breakpoint
alter table notifications validate constraint notifications_subject_type_check;
