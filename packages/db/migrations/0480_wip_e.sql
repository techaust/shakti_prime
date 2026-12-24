do $$
declare f record;
begin
  drop trigger if exists entities_archive_guard on public.entities;
  for f in select p.oid::regprocedure as sig from pg_proc p join pg_namespace n on n.oid = p.pronamespace
            where n.nspname = 'app' and p.proname = any (array['attendance_away_days', 'close_left_sign_ins', 'closed_sign_ins', 'employee_can_sign_in', 'employee_sign_in', 'entities_archive_guard', 'executive_in_use', 'executive_reach', 'left_open', 'left_people', 'left_person_open', 'left_sign_ins', 'left_staff', 'notice_closed_sign_ins', 'notice_left_sign_ins', 'notice_person', 'notice_unlinked_sign_in', 'on_staff', 'person_left_on', 'still_manages_people', 'user_has_password', 'widest_executive']) loop
    execute 'drop function ' || f.sig;
  end loop;
end $$;
--> statement-breakpoint
-- When a person leaves (docs/03-roadmap-appendix/phase5.md §6.4, DATABASE §4.1, SECURITY §2 and
-- §3.3): their staff record ends in one company, their sign-in is one for the group and stays open
-- until somebody closes it. The Executives are told while it is open, what waits is read from the
-- records and never from a mark, and the platform may close it the day after the last day where the
-- setting says so. The last Executive is counted by the companies they hold.

-- 0. The new values of the generated migration's checks, against the rows there are.
alter table notification_preferences validate constraint notification_preferences_type_check;
--> statement-breakpoint
alter table notifications validate constraint notifications_type_check;
--> statement-breakpoint
alter table notifications validate constraint notifications_subject_type_check;
--> statement-breakpoint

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

-- 2. Who has left. A person works for the group while any company in use has them on its staff list,
--    a last day there still to come included: whoever left one company and is on no such list any
--    more has left, whatever roles they still hold. A staff list in the archive keeps nobody.
create function app.on_staff(p_user uuid, p_day date) returns boolean
  language sql stable set search_path = '' as $$
  select exists (select 1
                   from public.employees e
                   join public.entities c on c.id = e.entity_id and c.archived_at is null
                  where e.user_id = p_user and (e.active or e.left_on > p_day))
$$;
--> statement-breakpoint
revoke execute on function app.on_staff(uuid, date) from public, app_user, app_reader, readonly_reporter;
--> statement-breakpoint
--    A person's ended staff records by a day: those that name their sign-in, and those it was taken
--    off at most 30 days before the record ended, or after, so taking it off first hides nobody
--    (`linked` false). The people a company has to look at: who holds a role in it and left it by a
--    day, or left the group altogether, whichever company's staff list they were on, one in the
--    archive among them. Without a role here its records are closed to them already. With each, the
--    staff record that says so (this company's own, else the latest to end), when HR marked it, and
--    whether another company still has them on its staff list, when their role here is what goes and
--    not their sign-in. Somebody never on a staff list is not among them. Whatever their sign-in is:
--    left_staff() asks for the open ones. Every read and the closing ask these two; each runs as its
--    caller, a definer below, and nobody else may.
create function app.left_people(p_entity smallint, p_day date)
  returns table (employee_id uuid, entity_id smallint, user_id uuid, left_on date,
                 marked_at timestamptz, linked boolean, on_staff_elsewhere boolean)
  language sql stable set search_path = '' as $$
  with holders as (
    select distinct r.user_id
      from public.user_entity_roles r
      join public.entities c on c.id = r.entity_id and c.archived_at is null
      join public.roles ro on ro.id = r.role_id and ro.archived_at is null
     where r.entity_id = p_entity
  ), ended as (
    select x.id, x.entity_id, x.user_id, x.left_on, x.updated_at, true as linked
      from holders h
      join public.employees x on x.user_id = h.user_id
     where not x.active and x.left_on <= p_day
    union all
    select x.id, x.entity_id, h.user_id, x.left_on, x.updated_at, false
      from public.employees x
     cross join lateral unnest(x.unlinked_user_ids) as o(user_id)
      join holders h on h.user_id = o.user_id
     where x.unlinked_on is not null and not x.active and x.left_on <= p_day
       and x.left_on <= x.unlinked_on + 30
  ), people as (
    -- Whoever is on this company's own list again, on a record of its own, has not left it.
    select e.user_id, app.on_staff(e.user_id, p_day) as on_staff
      from (select distinct user_id from ended) e
     where not exists (select 1 from public.employees o
                        where o.user_id = e.user_id and o.entity_id = p_entity
                          and (o.active or o.left_on > p_day))
  )
  select distinct on (p.user_id)
         e.id, e.entity_id, p.user_id, e.left_on, e.updated_at, e.linked, p.on_staff
    from people p
    join ended e on e.user_id = p.user_id and (e.entity_id = p_entity or not p.on_staff)
   order by p.user_id, (e.entity_id = p_entity) desc, e.linked desc, e.left_on desc, e.id
$$;
--> statement-breakpoint
revoke execute on function app.left_people(smallint, date) from public, app_user, app_reader, readonly_reporter;
--> statement-breakpoint
create function app.left_staff(p_entity smallint, p_day date)
  returns table (employee_id uuid, entity_id smallint, user_id uuid, left_on date,
                 marked_at timestamptz, linked boolean, on_staff_elsewhere boolean)
  language sql stable set search_path = '' as $$
  select l.*
    from app.left_people(p_entity, p_day) l
    join public.users u on u.id = l.user_id and u.status in ('active', 'invited')
$$;
--> statement-breakpoint
revoke execute on function app.left_staff(smallint, date) from public, app_user, app_reader, readonly_reporter;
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

-- 3. The same people of the request's companies, for whoever manages people: what waits on Home and
--    Team members. A row per staff record; ids, days, the company they left where it is one of the
--    request, and whether they are the last Executive of as many companies, whose sign-in nobody
--    may close (6 below). Where the platform closes sign-ins itself, only who was marked before
--    `p_marked_before`, the night's turn having passed.
create function app.left_sign_ins(p_day date, p_marked_before timestamptz)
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
     cross join lateral app.left_staff(c.id::smallint, p_day) l
     where p_marked_before is null or l.marked_at < p_marked_before;
end
$$;
--> statement-breakpoint
revoke execute on function app.left_sign_ins(date, timestamptz) from public, readonly_reporter;
--> statement-breakpoint
grant execute on function app.left_sign_ins(date, timestamptz) to app_user, app_reader;
--> statement-breakpoint
--    The sign-ins the platform closed since a time and nobody has touched after it, with the staff
--    record of the request's companies that ended: for whoever manages people, and for HR, who may
--    put a person back whose staff record was ended by mistake. The closing stands as the last
--    change of the person's row; anybody who opens it again, or changes it, takes it off.
create function app.closed_sign_ins(p_since timestamptz)
  returns table (entity_id smallint, employee_id uuid, user_id uuid, name text, left_on date,
                 closed_at timestamptz)
  language plpgsql stable security definer set search_path = '' as $$
#variable_conflict use_column
begin
  if app.user_id() is null or not (app.has_perm('admin.users.write:all')
                                   or app.has_perm('hr.employee.write:all')) then
    raise exception 'admin.users.write:all or hr.employee.write:all is required'
      using errcode = '42501';
  end if;
  return query
    select e.entity_id, e.id, u.id, e.name, e.left_on, u.updated_at
      from public.users u
      join public.employees e on e.user_id = u.id and not e.active
     where u.status = 'offboarded'
       and u.updated_by = '01990000-0000-7000-8000-000000000501'::uuid
       and u.updated_at >= p_since
       and e.entity_id = any (coalesce(app.entity_ids(), '{}'::int[]));
end
$$;
--> statement-breakpoint
revoke execute on function app.closed_sign_ins(timestamptz) from public, readonly_reporter;
--> statement-breakpoint
grant execute on function app.closed_sign_ins(timestamptz) to app_user, app_reader;
--> statement-breakpoint
--    The person a notice of these is about, by their ended staff record: for whoever manages people
--    in a company of the request where that person holds a role or was on the staff list, and for HR
--    of the company they left. With whether they can still sign in, by the same rule. Nobody is
--    answered once the record runs again, nor to anybody else.
create function app.notice_person(p_employee uuid, p_user uuid)
  returns table (user_id uuid, name text, left_on date, can_sign_in boolean)
  language sql stable security definer set search_path = '' as $$
  select u.id, u.name, e.left_on,
         u.status in ('active', 'invited') and exists (
           select 1
             from public.user_entity_roles r
             join public.entities c on c.id = r.entity_id and c.archived_at is null
             join public.roles ro on ro.id = r.role_id and ro.archived_at is null
            where r.user_id = u.id
              and r.entity_id = any (coalesce(app.entity_ids(), '{}'::int[]))
              and (r.entity_id = e.entity_id
                   or not app.on_staff(u.id, greatest(e.left_on,
                                                      (now() at time zone 'Asia/Kolkata')::date))))
    from public.employees e
    join public.users u on u.id = p_user
   where app.user_id() is not null
     and e.id = p_employee and not e.active
     and (e.user_id = p_user or p_user = any (e.unlinked_user_ids))
     and ((app.has_perm('admin.users.write:all')
           and (e.entity_id = any (coalesce(app.entity_ids(), '{}'::int[]))
                or exists (select 1 from public.user_entity_roles r
                            where r.user_id = p_user
                              and r.entity_id = any (coalesce(app.entity_ids(), '{}'::int[])))))
          or (app.has_perm('hr.employee.write:all')
              and e.entity_id = any (coalesce(app.entity_ids(), '{}'::int[]))))
$$;
--> statement-breakpoint
revoke execute on function app.notice_person(uuid, uuid) from public, readonly_reporter;
--> statement-breakpoint
grant execute on function app.notice_person(uuid, uuid) to app_user, app_reader;
--> statement-breakpoint

-- 4. For HR, before it marks a person as left: whether a sign-in is linked to the staff record at
--    all, whether that person can still sign in after it, by the rule above (a role in this
--    company, or in any once this was the last staff list they were on), and whether an active
--    Executive but themselves holds every company they work in, without whom nobody could close it.
--    Three answers of yes or no; HR reads no sign-in's status itself (users_read), and is told of no
--    other company.
create function app.employee_sign_in(p_employee uuid)
  returns table (linked boolean, can_sign_in boolean, executive_to_close boolean)
  language plpgsql stable security definer set search_path = '' as $$
#variable_conflict use_column
declare
  v_user uuid;
  v_entity smallint;
begin
  if app.user_id() is null or not app.has_perm('hr.employee.write:all') then
    raise exception 'hr.employee.write:all is required' using errcode = '42501';
  end if;
  select e.user_id, e.entity_id into v_user, v_entity
    from public.employees e
   where e.id = p_employee and e.entity_id = any (coalesce(app.entity_ids(), '{}'::int[]));
  return query
    select v_user is not null,
           exists (
             select 1
               from public.users u
               join public.user_entity_roles r on r.user_id = u.id
               join public.roles ro on ro.id = r.role_id and ro.archived_at is null
               join public.entities c on c.id = r.entity_id and c.archived_at is null
              where u.id = v_user and u.status in ('active', 'invited')
                and (r.entity_id = v_entity
                     or not exists (
                       select 1
                         from public.employees o
                         join public.entities oc on oc.id = o.entity_id and oc.archived_at is null
                        where o.user_id = v_user and o.id <> p_employee
                          and (o.active
                               or o.left_on > (now() at time zone 'Asia/Kolkata')::date)))),
           exists (
             select 1
               from public.users x
              where x.status = 'active' and x.id is distinct from v_user
                and app.executive_in_use(x.id)
                and not exists (
                  select 1
                    from public.user_entity_roles r
                    join public.entities c on c.id = r.entity_id and c.archived_at is null
                   where r.user_id = v_user
                     and not exists (
                       select 1
                         from public.user_entity_roles h
                         join public.roles ro on ro.id = h.role_id and ro.key = 'executive'
                                             and ro.archived_at is null
                        where h.user_id = x.id and h.entity_id = r.entity_id)));
end
$$;
--> statement-breakpoint
revoke execute on function app.employee_sign_in(uuid) from public, readonly_reporter;
--> statement-breakpoint
grant execute on function app.employee_sign_in(uuid) to app_user, app_reader;
--> statement-breakpoint

-- 5. For the notify worker: who is still to be told of whom. Every Executive of a company the person
--    can still open but the person themselves, once a last day (the notice's own key), so the event,
--    the five-minute scan and a repeat of either tell nobody twice, and a run that was missed is
--    caught up. The event asks about its one staff record; the scan leaves it out.
create function app.notice_left_sign_ins(p_entity smallint, p_day date, p_marked_before timestamptz,
                                         p_employee uuid, p_limit integer)
  returns table (recipient_id uuid, employee_id uuid, person_id uuid, dedupe_key text)
  language plpgsql stable security definer set search_path = '' as $$
#variable_conflict use_column
begin
  perform app.require_notice_sender(p_entity);
  return query
    select x.user_id, l.employee_id, l.user_id, k.dedupe_key
      from app.left_staff(p_entity, p_day) l
     cross join lateral (
       select 'left_can_sign_in:' || l.employee_id::text || ':' || l.left_on::text
              || case when l.linked then '' else ':' || l.user_id::text end) k(dedupe_key)
     cross join app.notice_executives(p_entity) x
     where (p_employee is null or l.employee_id = p_employee)
       and (p_marked_before is null or l.marked_at < p_marked_before)
       and x.user_id <> l.user_id
       and not exists (select 1 from public.notifications n
                        where n.user_id = x.user_id and n.dedupe_key = k.dedupe_key)
     order by l.left_on, l.employee_id, x.user_id
     limit p_limit;
end
$$;
--> statement-breakpoint
revoke execute on function app.notice_left_sign_ins(smallint, date, timestamptz, uuid, integer) from public, app_reader, readonly_reporter;
--> statement-breakpoint
grant execute on function app.notice_left_sign_ins(smallint, date, timestamptz, uuid, integer) to app_user;
--> statement-breakpoint
--    And of whom the platform closed since a time (closed_sign_ins()): the company's Executives and
--    its HR, whoever may put a person back on the staff list, once a closing.
create function app.notice_closed_sign_ins(p_entity smallint, p_since timestamptz, p_limit integer)
  returns table (recipient_id uuid, employee_id uuid, person_id uuid, dedupe_key text)
  language plpgsql stable security definer set search_path = '' as $$
#variable_conflict use_column
begin
  perform app.require_notice_sender(p_entity);
  return query
    select x.user_id, e.id, u.id, k.dedupe_key
      from public.users u
      join public.employees e on e.user_id = u.id and e.entity_id = p_entity and not e.active
     cross join lateral (
       select 'left_sign_in_closed:' || e.id::text || ':' || e.left_on::text) k(dedupe_key)
     cross join (select distinct r.user_id
                   from public.user_entity_roles r
                   join public.roles ro on ro.id = r.role_id and ro.archived_at is null
                   join public.role_permissions rp on rp.role_id = ro.id and rp.scope = 'all'
                    and rp.permission_key in ('hr.employee.write', 'admin.users.write')
                  where r.entity_id = p_entity
                    and app.notice_recipient_ok(r.user_id, p_entity)) x
     where u.status = 'offboarded'
       and u.updated_by = '01990000-0000-7000-8000-000000000501'::uuid
       and u.updated_at >= p_since
       and not exists (select 1 from public.notifications n
                        where n.user_id = x.user_id and n.dedupe_key = k.dedupe_key)
     order by e.left_on, e.id, x.user_id
     limit p_limit;
end
$$;
--> statement-breakpoint
revoke execute on function app.notice_closed_sign_ins(smallint, timestamptz, integer) from public, app_reader, readonly_reporter;
--> statement-breakpoint
grant execute on function app.notice_closed_sign_ins(smallint, timestamptz, integer) to app_user;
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

--    A company put away, or taken back into use, changes what every Executive holds, so whoever
--    writes it waits for the same lock as a change of a person, and the two never miss each other.
--    One who held every company in use still does when one of them goes; what it can do is take the
--    only company of the only Executive, after which nobody could manage anybody: that is refused.
--    Taking a company back is never refused: whoever holds a role in it holds it again, and where
--    nobody does the widest Executive still counts, as when a company is added. Whoever takes it
--    back is then warned that nobody can give a role in it.
create function app.entities_archive_guard() returns trigger
  language plpgsql security definer set search_path = '' as $$
begin
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtext('admin.executives'));
  if new.archived_at is not null then
    if app.widest_executive(null) = 0 and exists (
      select 1
        from public.user_entity_roles r
        join public.users u on u.id = r.user_id and u.status = 'active'
        join public.roles ro on ro.id = r.role_id and ro.key = 'executive' and ro.archived_at is null
       where r.entity_id = new.id) then
      raise exception 'no Executive would be left with a company in use'
        using errcode = '23514', constraint = 'entities_last_executive';
    end if;
  elsif not exists (
    select 1
      from public.user_entity_roles r
      join public.users u on u.id = r.user_id and u.status = 'active'
      join public.roles ro on ro.id = r.role_id and ro.key = 'executive' and ro.archived_at is null
     where r.entity_id = new.id) then
    raise warning 'company % is back in use and no active Executive holds it: nobody can give a role in it', new.id
      using hint = 'Give one the role before you commit: docs/runbooks/incidents.md, "A company nobody holds".';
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

-- 9. The last day of a person who has left (2), null for anybody else, somebody never on a staff
--    list among them: a sign-in closed for them reads Left, and for anybody else Suspended.
create function app.person_left_on(p_user uuid, p_day date) returns date
  language plpgsql stable security definer set search_path = '' as $$
begin
  if app.user_id() is null or not app.has_perm('admin.users.write:all') then
    raise exception 'admin.users.write:all is required' using errcode = '42501';
  end if;
  if app.user_roles_outside_request(p_user) <> '{}' then
    raise exception 'the person works in a company outside the request' using errcode = '42501';
  end if;
  if app.on_staff(p_user, p_day) then
    return null;
  end if;
  return (select max(e.left_on) from public.employees e
           where not e.active and e.left_on <= p_day
             and (e.user_id = p_user
                  or (e.unlinked_on is not null and p_user = any (e.unlinked_user_ids)
                      and e.left_on <= e.unlinked_on + 30)));
end
$$;
--> statement-breakpoint
revoke execute on function app.person_left_on(uuid, date) from public, readonly_reporter;
--> statement-breakpoint
grant execute on function app.person_left_on(uuid, date) to app_user;
--> statement-breakpoint

-- 10. The one way the platform closes a sign-in: of a person who has left (2), from the day after
--     their last day in India by the database's own clock, whatever roles they still hold. It takes
--     no person from its caller and finds them itself. Whoever a company in use still has on its
--     staff list keeps the sign-in, and so does whoever holds the Executive role in a company in
--     use: HR writes the staff list, and an Executive's sign-in is the Executives' to close
--     (status_after = status_before). Nor does it close one that was taken off the staff record that
--     ended. All of them stay among what waits for the Executives. Each person's
--     sign-in and staff records are held and read again before it is closed, so one being taken
--     back on the staff list at that moment is waited for and left alone. It ends the sign-ins and
--     the phones as a suspension does.
--     Whether it closes or not (`p_close`), it puts a closed sign-in's status right: Suspended
--     reads Left once the person has left, and Left reads Suspended once they are on a staff list
--     again. Neither opens anything, and whoever closed it stays the last who changed it.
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
       and (u.status = 'suspended'
            or (p_close and l.linked and u.status in ('active', 'invited')))
     order by l.left_on, l.user_id
     limit p_limit
  loop
    select u.status into v_status from public.users u where u.id = v_person.user_id for update;
    perform 1 from public.employees e where e.user_id = v_person.user_id order by e.id for update;
    continue when v_status = 'offboarded' or not exists (
      select 1 from app.left_people(p_entity, v_today - 1) l
       where l.user_id = v_person.user_id and not l.on_staff_elsewhere
         and (l.linked or v_status = 'suspended'));
    if v_status = 'suspended' then
      update public.users set status = 'offboarded' where id = v_person.user_id;
      return query select v_person.user_id, v_status, 'offboarded'::text, v_person.left_on, 0;
      continue;
    end if;
    if app.executive_in_use(v_person.user_id) then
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
    update public.users u set status = 'suspended'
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
--> statement-breakpoint

-- 11. A person taken back on the staff list keeps their record, and the days between are days they
--     were not on the staff (`employees.away_days`): never absent, scheduled or paid for. HR writes
--     them with the record, and with it the sign-ins it took off it and when it last did (2).
grant update (away_days, unlinked_user_ids, unlinked_on) on public.employees to app_user;
--> statement-breakpoint
--     Those days of the people in `p_employee_ids` (at most 500) whom the caller's grant covers,
--     cut to the span, as app.attendance_leave_days() answers their leave.
create function app.attendance_away_days(p_employee_ids uuid[], p_from date, p_to date)
  returns table (employee_id uuid, from_date date, to_date date)
  language plpgsql stable security definer set search_path = '' as $$
begin
  if app.user_id() is null or p_employee_ids is null or p_from is null or p_to is null
     or p_to < p_from or cardinality(p_employee_ids) > 500 then
    return;
  end if;
  return query
    select e.id, lower(d.span), upper(d.span) - 1
      from public.employees e
     cross join lateral unnest(e.away_days * datemultirange(daterange(p_from, p_to, '[]')))
                          as d(span)
     where e.id = any (p_employee_ids)
       and e.away_days <> '{}'
       and app.attendance_covers(e.entity_id, e.user_id, e.manager_id);
end
$$;
--> statement-breakpoint
revoke execute on function app.attendance_away_days(uuid[], date, date) from public, readonly_reporter;
--> statement-breakpoint
grant execute on function app.attendance_away_days(uuid[], date, date) to app_user, app_reader;
--> statement-breakpoint
--     Who is on a month's salary sheet, as before, but that a person away the whole month was not
--     employed in it.
create or replace function app.salary_sheet_month_people(p_entity smallint, p_month_end date)
  returns table (id uuid, name text, office text, shift_id uuid, joined_on date, left_on date,
                 user_id uuid, employed boolean)
  language sql stable set search_path = '' as $$
  with month as (
    select ((p_month_end + 1) - interval '1 month')::date as first_day
  ), staff as (
    select e.*,
           case when e.joined_on <= p_month_end and (e.left_on is null or e.left_on >= m.first_day)
                then not daterange(greatest(e.joined_on, m.first_day),
                                   least(e.left_on, p_month_end), '[]') <@ e.away_days
                else false end as employed
      from public.employees e
     cross join month m
     where e.entity_id = p_entity
  )
  select e.id, e.name, e.office, e.shift_id, e.joined_on, e.left_on, e.user_id, e.employed
    from staff e
   where e.employed
      or e.user_id in (select i.user_id
                         from app.salary_sheet_month_incentives(p_entity, p_month_end) i)
      or e.id in (select c.employee_id
                    from app.salary_sheet_month_claims(p_entity, p_month_end) c)
$$;
--> statement-breakpoint
--     What the sheet's days are decided from, as before, with one kind more: `away`, each span of
--     days within the month between leaving and being taken back.
create or replace function app.salary_sheet_attendance(p_entity smallint, p_month_end date)
  returns table (kind text, id uuid, employee_id uuid, at timestamptz, event_type text,
                 needs_review boolean, decision text, on_date date, check_in_at timestamptz,
                 check_out_at timestamptz, decided_at timestamptz, from_date date, to_date date,
                 is_paid boolean)
  language plpgsql stable security definer set search_path = '' as $$
declare
  v_first date := ((p_month_end + 1) - interval '1 month')::date;
  v_people uuid[];
begin
  perform app.salary_sheet_caller(p_entity);
  select coalesce(pg_catalog.array_agg(p.id), '{}'::uuid[]) into v_people
    from app.salary_sheet_month_people(p_entity, p_month_end) p
   where p.employed;
  return query
    select 'check_in'::text, ev.id, ev.employee_id, ev.occurred_at, ev.type, ev.needs_review,
           rv.decision, null::date, null::timestamptz, null::timestamptz, null::timestamptz,
           null::date, null::date, null::boolean
      from public.attendance_events ev
      left join public.attendance_event_reviews rv on rv.event_id = ev.id
     where ev.employee_id = any (v_people) and ev.entity_id = p_entity
       and ev.occurred_at >= (v_first - 1)::timestamp at time zone 'Asia/Kolkata'
       and ev.occurred_at < (p_month_end + 3)::timestamp at time zone 'Asia/Kolkata'
    union all
    select case r.state when 'approved' then 'regularisation' else 'waiting' end, r.id,
           r.employee_id, null::timestamptz, null::text, null::boolean, null::text, r.on_date,
           case when r.state = 'approved' then r.check_in_at end,
           case when r.state = 'approved' then r.check_out_at end,
           case when r.state = 'approved' then r.decided_at end,
           null::date, null::date, null::boolean
      from public.regularisations r
     where r.employee_id = any (v_people) and r.entity_id = p_entity
       and r.on_date between v_first and p_month_end
       and (r.state = 'requested' or (r.state = 'approved' and r.decided_at is not null))
    union all
    select 'leave'::text, l.id, l.employee_id, null::timestamptz, null::text, null::boolean,
           null::text, null::date, null::timestamptz, null::timestamptz, null::timestamptz,
           greatest(l.from_date, v_first), least(l.to_date, p_month_end), t.is_paid
      from public.leave_requests l
      join public.leave_types t on t.id = l.leave_type_id
     where l.employee_id = any (v_people) and l.entity_id = p_entity
       and l.state = 'approved'
       and l.from_date <= p_month_end and l.to_date >= v_first
    union all
    select 'away'::text, e.id, e.id, null::timestamptz, null::text, null::boolean, null::text,
           null::date, null::timestamptz, null::timestamptz, null::timestamptz,
           lower(d.span), upper(d.span) - 1, null::boolean
      from public.employees e
     cross join lateral unnest(e.away_days * datemultirange(daterange(v_first, p_month_end, '[]')))
                          as d(span)
     where e.id = any (v_people) and e.entity_id = p_entity;
end
$$;
