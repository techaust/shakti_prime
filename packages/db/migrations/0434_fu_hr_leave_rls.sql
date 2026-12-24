-- Approved leave on the visit schedule (docs/03-roadmap-appendix/phase4.md §2, "Unavailability
-- before leave exists"; phase5.md §6.4, the seam for J5). On hr.leave.approved the platform writes
-- the person's time away for the leave's days, linked to the request. A scheduler still records and
-- removes every other time away as before; the board names a visit already booked on those days as a
-- clash, and a person books over it with a reason.

-- 1. The platform-only permissions, the latest list (DP1's) with the leave's.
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
               'projects.unavailability.process']::text[]
$$;
--> statement-breakpoint

-- 2. The guard on time away, the latest body (J5's review fixes) with a leave's rows: a row that
--    names a leave request is the platform's alone, so nobody links time away to a leave by hand,
--    and no person removes it while HR's record still says the leave is approved
--    (unavailability_approved_leave). Every other write stays a person's, and every other removal;
--    the platform removes none.
create or replace function app.unavailability_guard() returns trigger
  language plpgsql security definer set search_path = '' as $$
begin
  if app.user_id() is not null then
    if tg_op = 'INSERT' and new.leave_request_id is not null then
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
                  where r.user_id = new.person_id and r.entity_id = new.entity_id) then
    raise exception 'the person is not of the company'
      using errcode = 'check_violation', constraint = 'unavailability_person_outside';
  end if;
  return new;
end
$$;
--> statement-breakpoint

-- 3. The time away of one approved leave of the company, for projects.unavailability.record_leave
--    (projects.unavailability.process, platform-only). The person, the days and the state are read
--    from the request itself, never from the caller. The days run from midnight in India at the
--    start of the first day to midnight at the end of the last, days off between them included, in
--    stretches of at most 90 days (unavailability_time_check). Answers the rows it wrote; none when
--    the request is not approved or not the company's, the person has no sign-in or no role in the
--    company (they are on no board there), or its rows are already written. The request is held
--    against a change of its state, and the person's schedule as lockPeople() holds it, so a visit
--    and the time away never commit side by side unchecked.
create or replace function app.record_leave_unavailability(p_entity smallint, p_request uuid)
  returns table (away_id uuid, away_person uuid, away_from timestamptz, away_to timestamptz)
  language plpgsql volatile security definer set search_path = '' as $$
declare
  v_person uuid;
  v_first date;
  v_last date;
begin
  if app.user_id() is null or not app.has_perm('projects.unavailability.process:entity') then
    raise exception 'projects.unavailability.process is required' using errcode = '42501';
  end if;
  if not (p_entity = any (coalesce(app.entity_ids(), '{}'::int[]))) then
    raise exception 'the company is outside the request' using errcode = '42501';
  end if;
  select e.user_id, r.from_date, r.to_date into v_person, v_first, v_last
    from public.leave_requests r
    join public.employees e on e.id = r.employee_id and e.entity_id = r.entity_id
   where r.id = p_request and r.entity_id = p_entity and r.state = 'approved'
     and exists (select 1 from public.user_entity_roles uer
                  where uer.user_id = e.user_id and uer.entity_id = p_entity)
     for share of r;
  if not found then
    return;
  end if;
  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended('schedule:' || v_person::text, 0));
  return query
    insert into public.unavailability as u
      (id, entity_id, person_id, starts_at, ends_at, kind, leave_request_id, created_by)
    select app.uuid_v7(), p_entity, v_person,
           (v_first + n)::timestamp at time zone 'Asia/Kolkata',
           least(v_first + n + 90, v_last + 1)::timestamp at time zone 'Asia/Kolkata',
           'leave', p_request, app.user_id()
      from pg_catalog.generate_series(0, v_last - v_first, 90) as n
    on conflict (leave_request_id, starts_at) where leave_request_id is not null do nothing
    returning u.id, u.person_id, u.starts_at, u.ends_at;
end
$$;
--> statement-breakpoint
revoke execute on function app.record_leave_unavailability(smallint, uuid) from public, readonly_reporter;
--> statement-breakpoint
grant execute on function app.record_leave_unavailability(smallint, uuid) to app_user;
