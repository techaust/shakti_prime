-- G4's Phase 4 exit pack (docs/runs/phase4/g4-phase4-exit.md point 3): how each phone's sync
-- stands, and the counts the hourly jobs check raises the Phase 4 alerts on.
--
-- 1. mobile_devices' sync columns: the auth module writes them through `auth_service` (which holds
--    update on the whole row since F1), from the mobile routes' front after each sync answer;
--    `app_user` and `app_reader` read them as they read the phone's other columns without a
--    secret (Admin › Team members › Phones), and write none of them.
grant select (last_synced_at, sync_failures, sync_failing_since, photos_waiting, oldest_photo_at,
              commands_waiting, status_reported_at)
  on mobile_devices to app_user, app_reader;
--> statement-breakpoint

-- 2. app.field_alert_counts(reminders run, CMC notice days): `platform.jobs.check:all` only, the
--    jobs check's own platform-only permission, so no person, agent or voice principal may call
--    it (ADR 0020). It answers ids, codes, counts and ages, never a name, a phone number, a place
--    or a file's name:
--    - `phones`: each phone still signed in that failed a sync call since its last answered one,
--      or reported photos waiting: its row id, the failures and for how many seconds, how many
--      seconds since its last answered sync, and what it reported waiting (photos, the oldest's
--      age in minutes, commands);
--    - `uploads`: per company with any, the field photos begun more than 24 hours ago still in
--      their checks, those the files sweep refused as abandoned in the last 24 hours, and the
--      hours since the oldest of them began;
--    - `reminders`: with the time the daily reminders run last finished, per company with any,
--      the confirmed visits of live projects starting the day after that run (the day it reminds)
--      it left with no reminder sent or held, and the CMC terms whose year's reminder was due by
--      that run's day and was not raised. What the run, by design, sends nothing for is set
--      aside, in `app.whatsapp_queue_milestone()`'s own order: an archived company's visits and
--      terms (the run skips it); a visit of a company whose `visit_reminder` milestone is not
--      mapped or switched off, of a customer with no chat that has a WhatsApp number, or whose
--      chosen chat's number has opted out or has no live WhatsApp consent. A visit or term
--      changed after the run is not counted: the run never saw it. With no run, none.
create or replace function app.field_alert_counts(p_reminders_run_at timestamptz,
                                                  p_cmc_days integer)
  returns jsonb
  language plpgsql stable security definer set search_path = '' as $$
declare
  v_now timestamptz := pg_catalog.now();
  v_purposes text[] := array['survey_photo', 'qc_photo', 'arrival_photo', 'signature',
                             'attendance_selfie', 'expense_receipt'];
  v_run_day date;
  v_from timestamptz;
  v_phones jsonb;
  v_uploads jsonb;
  v_reminders jsonb := '[]'::jsonb;
begin
  if not app.has_perm('platform.jobs.check:all') then
    raise exception 'platform.jobs.check:all is required' using errcode = '42501';
  end if;
  if p_reminders_run_at is not null and (p_cmc_days is null or p_cmc_days < 1) then
    raise exception 'the CMC notice is at least a day' using errcode = '22023';
  end if;

  select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
           'id', d.id,
           'failures', d.sync_failures,
           'failingSeconds',
             case when d.sync_failing_since is null then null
                  else greatest(0, pg_catalog.floor(extract(epoch from v_now - d.sync_failing_since)))::bigint end,
           'syncedSecondsAgo',
             case when d.last_synced_at is null then null
                  else greatest(0, pg_catalog.floor(extract(epoch from v_now - d.last_synced_at)))::bigint end,
           'photosWaiting', d.photos_waiting,
           'oldestPhotoMinutes',
             case when d.oldest_photo_at is null then null
                  else greatest(0, pg_catalog.floor(extract(epoch from v_now - d.oldest_photo_at) / 60))::bigint end,
           'commandsWaiting', d.commands_waiting) order by d.id), '[]'::jsonb)
    into v_phones
    from public.mobile_devices d
   where d.revoked_at is null
     and (d.sync_failures > 0 or coalesce(d.photos_waiting, 0) > 0);

  -- Two ranges of the partial indexes `files_field_checking_idx` and `files_field_refused_idx`.
  with stuck as (
    select f.entity_id, f.created_at
      from public.files f
     where f.purpose = any (v_purposes)
       and f.status in ('pending', 'scanning', 'scanned', 'not_scanned', 'masked')
       and f.created_at < v_now - interval '24 hours'
  ), abandoned as (
    select f.entity_id, f.created_at
      from public.files f
     where f.purpose = any (v_purposes)
       and f.status = 'rejected'
       and f.updated_at >= v_now - interval '24 hours'
       and f.scan_result ->> 'rejectReason' = 'file_upload_abandoned'
  ), counted as (
    select x.entity_id, (count(*) filter (where x.kind = 's'))::integer as stuck,
           (count(*) filter (where x.kind = 'a'))::integer as abandoned,
           pg_catalog.min(x.created_at) as oldest
      from (select s.entity_id, s.created_at, 's' as kind from stuck s
            union all
            select a.entity_id, a.created_at, 'a' from abandoned a) x
     group by x.entity_id
  )
  select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
           'entityId', e.id, 'code', e.code, 'stuck', c.stuck, 'abandoned', c.abandoned,
           'oldestHours', greatest(0, pg_catalog.floor(extract(epoch from v_now - c.oldest) / 3600))::bigint)
           order by e.id), '[]'::jsonb)
    into v_uploads
    from counted c
    join public.entities e on e.id = c.entity_id;

  if p_reminders_run_at is not null then
    v_run_day := (p_reminders_run_at at time zone 'Asia/Kolkata')::date;
    v_from := ((v_run_day + 1)::timestamp at time zone 'Asia/Kolkata');
    -- Per company the run reminds (live, with its `visit_reminder` milestone mapped and on), a
    -- range of `schedule_slots_entity_starts_idx` over the day the run reminds.
    with visits as (
      select e.entity_id, count(*)::integer as n
        from (select x.id as entity_id from public.entities x
               where x.archived_at is null
                 and exists (select 1 from public.whatsapp_milestones m
                              where m.entity_id = x.id and m.milestone = 'visit_reminder'
                                and m.is_active)) e
        cross join lateral (
          select d.id, d.project_id, d.starts_at, d.state, d.updated_at
            from public.schedule_slots d
           where d.entity_id = e.entity_id
             and d.starts_at >= v_from and d.starts_at < v_from + interval '1 day') s
        join public.projects p on p.id = s.project_id and p.entity_id = e.entity_id
       where s.state = 'confirmed' and p.state = 'active'
         and s.updated_at <= p_reminders_run_at
         and not exists (select 1 from public.whatsapp_milestone_sends ms
                          where ms.milestone = 'visit_reminder' and ms.subject_kind = 'project'
                            and ms.subject_id = s.project_id
                            and ms.occasion = app.visit_milestone_occasion('visit_reminder', s.id,
                                                                            s.starts_at))
         -- The chat the reminder would go to, chosen as the milestones' queue chooses it (the run
         -- names no chat): no such chat, an opted-out number (WA-01) or a number with no live
         -- WhatsApp consent is the run's choice, not its failure.
         and exists (select 1
                       from (select t.wa_id, t.opted_out_at
                               from public.whatsapp_threads t
                              where t.entity_id = e.entity_id and t.account_id = p.account_id
                                and t.wa_id is not null
                              order by t.last_inbound_at desc nulls last, t.id desc
                              limit 1) chat
                      where not app.whatsapp_number_opted_out('+' || chat.wa_id, chat.opted_out_at)
                        and exists (select 1 from public.contact_phones cp
                                      join public.account_contacts ac on ac.contact_id = cp.contact_id
                                      join public.consents g on g.contact_id = cp.contact_id
                                     where cp.e164 = '+' || chat.wa_id and ac.account_id = p.account_id
                                       and g.channel = 'whatsapp' and g.withdrawn_at is null))
       group by e.entity_id
    ), terms as (
      select c.entity_id, count(*)::integer as n
        from public.cmc_register c
        join public.entities x on x.id = c.entity_id and x.archived_at is null
       where c.state in ('active', 'due')
         and c.created_at <= p_reminders_run_at
         and c.updated_at <= p_reminders_run_at
         and c.reminded_year < c.term_years
         and (c.starts_on + pg_catalog.make_interval(years => c.reminded_year + 1))::date
               - p_cmc_days <= v_run_day
       group by c.entity_id
    )
    select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
             'entityId', e.id, 'code', e.code,
             'visits', coalesce(v.n, 0), 'cmc', coalesce(t.n, 0)) order by e.id), '[]'::jsonb)
      into v_reminders
      from public.entities e
      left join visits v on v.entity_id = e.id
      left join terms t on t.entity_id = e.id
     where v.n is not null or t.n is not null;
  end if;

  return pg_catalog.jsonb_build_object('phones', v_phones, 'uploads', v_uploads,
                                       'reminders', v_reminders);
end
$$;
--> statement-breakpoint
revoke execute on function app.field_alert_counts(timestamptz, integer) from public, readonly_reporter, auth_service, outbox_publisher, webhook_receiver;
--> statement-breakpoint
grant execute on function app.field_alert_counts(timestamptz, integer) to app_user, app_reader;
