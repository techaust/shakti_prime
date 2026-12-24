-- Nobody is left waiting for a cancelled visit (docs/runs/phase7/fu-told-whatsapp.md, the review's
-- round). Each function redefined here is its latest definition with only the lines named changed.

-- 1. The new kind of notice, against the rows there are.
alter table notifications validate constraint notifications_type_check;
--> statement-breakpoint
alter table notification_preferences validate constraint notification_preferences_type_check;
--> statement-breakpoint

-- 2. Helpers of the definers below, called by them alone.

--    Whether WhatsApp was handed a message and its answer is not known, so nobody can say if it was
--    read: recorded as failed with no reason of WhatsApp's, or taken over two minutes ago with
--    nothing recorded.
create or replace function app.whatsapp_answer_unknown(p_status text, p_sent_at timestamptz,
                                                        p_error integer, p_provider text)
  returns boolean
  language sql stable set search_path = '' as $$
  select p_sent_at is not null and p_provider is null
         and ((p_status = 'failed' and p_error is null)
              or (p_status = 'queued' and p_sent_at <= pg_catalog.now() - interval '2 minutes'))
$$;
--> statement-breakpoint
revoke execute on function app.whatsapp_answer_unknown(text, timestamptz, integer, text)
  from public, app_user, app_reader, readonly_reporter;
--> statement-breakpoint

--    app.visit_customer_projects(project): the projects of its customer in its company, itself among them.
create or replace function app.visit_customer_projects(p_project uuid) returns setof uuid
  language sql stable set search_path = '' as $$
  select o.id from public.projects p
    join public.projects o on o.account_id = p.account_id and o.entity_id = p.entity_id
   where p.id = p_project
$$;
--> statement-breakpoint
revoke execute on function app.visit_customer_projects(uuid)
  from public, app_user, app_reader, readonly_reporter;
--> statement-breakpoint

--    app.visit_time_taken(project, visits, start): whether another visit than these comes, or came,
--    to the customer at that start, for any of their projects in the company.
create or replace function app.visit_time_taken(p_project uuid, p_slots uuid[], p_starts timestamptz)
  returns boolean
  language sql stable set search_path = '' as $$
  select exists (select 1 from public.schedule_slots s
                  where s.project_id in (select app.visit_customer_projects(p_project)) and s.id <> all (p_slots)
                    and s.state in ('confirmed', 'done') and s.starts_at = p_starts)
$$;
--> statement-breakpoint

--    app.visits_told(project, visits): a row for each visit, person and start they may know it by:
--    the last booking or reminder of theirs that WhatsApp took, and each later one it was handed and
--    never answered for, since nobody knows whether that was read. `last_word`: the rows of the
--    person who heard last of the visit. Every other line stays.
create or replace function app.visits_told(p_project uuid, p_visits uuid[])
  returns table (visit_id uuid, told_at timestamptz, thread_id uuid, sent_at timestamptz,
                 last_word boolean, answer_waited boolean)
  language sql stable set search_path = '' as $$
  with said as materialized (
    select v.id as visit_id, s.id as send_id, s.visit_times[1] as told_at, s.thread_id,
           app.whatsapp_chat_phone(s.thread_id) as phone, m.status, m.send_attempted_at as sent_at,
           app.whatsapp_answer_unknown(m.status, m.send_attempted_at, m.error_code,
                                       m.provider_message_id) as doubted
      from pg_catalog.unnest(p_visits) v(id)
      join public.whatsapp_milestone_sends s
        on s.milestone in ('visit_booked', 'visit_reminder') and s.subject_kind = 'project'
       and s.subject_id = p_project and s.occasion like v.id::text || '@%'
      join public.whatsapp_messages m on m.id = s.message_id and m.entity_id = s.entity_id
     where m.send_attempted_at is not null
  ), went as (
    select * from said w
     where w.told_at is not null and (w.doubted or w.status in ('sent', 'delivered', 'read'))
  ), sure as (
    select distinct on (w.visit_id, w.phone) w.visit_id, w.phone, w.sent_at, w.send_id
      from went w where not w.doubted order by w.visit_id, w.phone, w.sent_at desc, w.send_id desc
  ), told as (
    select distinct on (w.visit_id, w.phone, w.told_at) w.*
      from went w
      left join sure k on k.visit_id = w.visit_id and k.phone = w.phone
     where k.send_id is null or w.send_id = k.send_id or (w.doubted and w.sent_at > k.sent_at)
     order by w.visit_id, w.phone, w.told_at, w.sent_at desc, w.send_id desc
  ), last as (
    select distinct on (t.visit_id) t.visit_id, t.phone
      from told t order by t.visit_id, t.sent_at desc, t.send_id desc
  ), chat as (
    select distinct on (w.phone) w.phone, w.thread_id
      from went w order by w.phone, w.sent_at desc, w.send_id desc
  )
  select v.id, t.told_at, c.thread_id, t.sent_at, t.send_id is null or t.phone = l.phone,
         exists (select 1 from said w
                  where w.visit_id = v.id and w.status = 'queued' and not w.doubted)
    from pg_catalog.unnest(p_visits) v(id)
    left join told t on t.visit_id = v.id
    left join last l on l.visit_id = v.id
    left join chat c on c.phone = t.phone
$$;
--> statement-breakpoint

--    app.visit_days_told(project, visits, chat): every start by which the person of the chat may
--    know each visit; the visit's own when nobody was told any; one row with none when only
--    somebody else was. With no chat named, those of the person who heard last, or its own.
create or replace function app.visit_days_told(p_project uuid, p_visits uuid[], p_thread uuid)
  returns table (visit_id uuid, starts_at timestamptz)
  language sql stable set search_path = '' as $$
  with told as materialized (
    select t.visit_id, t.told_at,
           case when p_thread is null then t.last_word
                else app.whatsapp_chat_phone(t.thread_id) = app.whatsapp_chat_phone(p_thread) end as theirs
      from app.visits_told(p_project, p_visits) t where t.told_at is not null)
  select v.id, d.at
    from public.schedule_slots v
   cross join lateral (
     select t.told_at as at from told t where t.visit_id = v.id and t.theirs
      union all
     select case when exists (select 1 from told t where t.visit_id = v.id) then null
                 else v.starts_at end
      where not exists (select 1 from told t where t.visit_id = v.id and t.theirs)) d
   where v.id = any (p_visits) and v.project_id = p_project
$$;
--> statement-breakpoint

--    app.visit_times_called_off(): of all the customer's projects in the company, since the message
--    names a time and no project; and a booking for the time that may have been read since makes the
--    word untrue too. Every other line stays.
create or replace function app.visit_times_called_off(p_project uuid, p_thread uuid,
                                                       p_times timestamptz[], p_visits uuid[])
  returns boolean
  language sql stable set search_path = '' as $$
  with said as (
    select s.milestone, s.visit_times, m.status, m.send_attempted_at as sent_at,
           app.whatsapp_answer_unknown(m.status, m.send_attempted_at, m.error_code,
                                       m.provider_message_id) as doubted
      from public.whatsapp_milestone_sends s
      join public.whatsapp_messages m on m.id = s.message_id and m.entity_id = s.entity_id
     where s.milestone in ('visit_booked', 'visit_reminder', 'visit_cancelled')
       and s.subject_kind = 'project' and s.subject_id in (select app.visit_customer_projects(p_project))
       and app.whatsapp_chat_phone(s.thread_id) = app.whatsapp_chat_phone(p_thread)
       and m.status in ('queued', 'sent', 'delivered', 'read', 'failed'))
  select not exists (
    select 1 from pg_catalog.unnest(p_times) t(at)
     where not exists (
       select 1 from said c
        where c.milestone = 'visit_cancelled' and t.at = any (c.visit_times)
          and c.status <> 'failed' and not c.doubted
          and (c.sent_at is null
               or (not exists (select 1 from said b
                                where b.milestone <> 'visit_cancelled' and (b.doubted or b.status not in ('queued', 'failed'))
                                  and t.at = any (b.visit_times) and b.sent_at > c.sent_at)
                   and not exists (select 1 from public.schedule_slots v
                                    where v.id = any (p_visits) and v.project_id = p_project
                                      and v.updated_at > c.sent_at)))))
$$;
--> statement-breakpoint

--    app.visit_cancel_told(project, visit, chat, start): whether a cancellation of the visit that
--    names this start was made for the person of the chat, whatever became of it: one that failed
--    or was refused had the office asked to call. Not one refused because the visit had changed,
--    since that is where nothing was to be said yet. With no chat named, for anybody.
create or replace function app.visit_cancel_told(p_project uuid, p_visit uuid, p_thread uuid,
                                                  p_at timestamptz)
  returns boolean
  language sql stable set search_path = '' as $$
  select exists (
    select 1 from public.whatsapp_milestone_sends s
      join public.whatsapp_messages m on m.id = s.message_id and m.entity_id = s.entity_id
     where s.milestone = 'visit_cancelled' and s.subject_kind = 'project' and s.subject_id = p_project
       and p_at = any (s.visit_times)
       and p_visit = any (coalesce(s.visit_ids,
                                   array[pg_catalog.split_part(s.occasion, '@', 1)::uuid]))
       and (p_thread is null
            or app.whatsapp_chat_phone(coalesce(app.visit_cancel_asked(s.occasion), s.thread_id))
               = app.whatsapp_chat_phone(p_thread))
       and m.refusal is distinct from 'visit_changed')
$$;
--> statement-breakpoint
revoke execute on function app.visit_cancel_told(uuid, uuid, uuid, timestamptz)
  from public, app_user, app_reader, readonly_reporter;
--> statement-breakpoint

--    app.visit_days_named(project, visits, chat, times): whether a cancellation of these visits that
--    names these times tells the person of the chat what is so: each visit at a start they know it
--    by, and no other such start left unsaid, but one that has come, one somebody else comes at, and
--    one they know already that nobody comes at.
create or replace function app.visit_days_named(p_project uuid, p_visits uuid[], p_thread uuid,
                                                 p_times timestamptz[])
  returns boolean
  language sql stable set search_path = '' as $$
  select coalesce(pg_catalog.bool_and(x.known and x.whole), false)
    from (select pg_catalog.bool_or(coalesce(d.starts_at = any (p_times), false)) as known,
                 pg_catalog.bool_and(coalesce(
                   d.starts_at = any (p_times) or d.starts_at <= pg_catalog.now()
                   or app.visit_time_taken(p_project, p_visits, d.starts_at)
                   or app.visit_cancel_told(p_project, d.visit_id, p_thread, d.starts_at)
                   or app.visit_times_called_off(p_project, p_thread, array[d.starts_at],
                                                 array[d.visit_id]), false)) as whole
            from app.visit_days_told(p_project, p_visits, p_thread) d
           group by d.visit_id) x
$$;
--> statement-breakpoint
revoke execute on function app.visit_days_named(uuid, uuid[], uuid, timestamptz[])
  from public, app_user, app_reader, readonly_reporter;
--> statement-breakpoint

--    app.visit_message_state(message): `stands` also asks whose chat it is now, so nothing goes to
--    one that is another customer's since; a cancellation by app.visit_days_named(). `replaced`:
--    somebody comes at every start its person knows of that is not called off otherwise.
create or replace function app.visit_message_state(p_message uuid)
  returns table (stands boolean, replaced boolean)
  language sql stable set search_path = '' as $$
  select exists (select 1 from public.whatsapp_threads t
                   join public.projects p on p.account_id = t.account_id
                  where t.id = s.thread_id and p.id = s.subject_id)
         and case when s.milestone <> 'visit_cancelled'
                  then exists (select 1 from public.schedule_slots v
                                where v.id = k.visits[1] and v.project_id = s.subject_id
                                  and v.state = 'confirmed'
                                  and (s.visit_times is null
                                       or pg_catalog.date_trunc('minute', v.starts_at)
                                          = pg_catalog.date_trunc('minute', s.visit_times[1])))
                  else app.visit_days_named(s.subject_id, k.visits, k.asked, s.visit_times)
                       and not exists (select 1 from pg_catalog.unnest(s.visit_times) t(at)
                                        where app.visit_time_taken(s.subject_id, k.visits, t.at))
             end,
         s.milestone = 'visit_cancelled'
         and (select coalesce(pg_catalog.bool_and(
                       app.visit_time_taken(s.subject_id, k.visits, x.starts_at)
                       or (x.starts_at <> all (s.visit_times)
                           and (x.starts_at <= pg_catalog.now()
                                or app.visit_cancel_told(s.subject_id, x.visit_id, k.asked,
                                                         x.starts_at)))), false)
                from app.visit_days_told(s.subject_id, k.visits, k.asked) x)
    from public.whatsapp_milestone_sends s
   cross join lateral (
     select coalesce(s.visit_ids, array[pg_catalog.split_part(s.occasion, '@', 1)::uuid]) as visits,
            case when s.milestone = 'visit_cancelled'
                 then app.visit_cancel_asked(s.occasion) end as asked) k
   where s.message_id = p_message
     and s.milestone in ('visit_booked', 'visit_reminder', 'visit_cancelled')
$$;
--> statement-breakpoint

--    app.visits_waited_for(project, gone, since): the cancelled visits of the customer's projects in
--    the company that a person of theirs may still wait for, at a start after `since`: told of it,
--    with nobody else coming then, and no cancellation of it made for them. A cancellation says
--    nothing while another visit stands at its time, and this is who is looked at again once that
--    visit has left it. `gone`: visits to be taken as cancelled too.
create or replace function app.visits_waited_for(p_project uuid, p_gone uuid[], p_since timestamptz)
  returns table (project_id uuid, visit_id uuid, thread_id uuid, told_at timestamptz,
                 sent_at timestamptz)
  language sql stable set search_path = '' as $$
  with cancelled as materialized (
    select s.subject_id, pg_catalog.array_agg(distinct v.id) as visits
      from public.whatsapp_milestone_sends s
      join public.schedule_slots v on v.id = pg_catalog.split_part(s.occasion, '@', 1)::uuid
                                  and v.project_id = s.subject_id
     where s.milestone in ('visit_booked', 'visit_reminder') and s.subject_kind = 'project'
       and s.subject_id in (select app.visit_customer_projects(p_project))
       and s.visit_times[1] > p_since and v.state = 'cancelled'
     group by s.subject_id)
  select c.subject_id, t.visit_id, t.thread_id, t.told_at, t.sent_at
    from cancelled c
   cross join lateral app.visits_told(c.subject_id, c.visits) t
   where t.told_at > p_since
     and not app.visit_time_taken(c.subject_id, p_gone || t.visit_id, t.told_at)
     and not app.visit_cancel_told(c.subject_id, t.visit_id, t.thread_id, t.told_at)
     and not app.visit_times_called_off(c.subject_id, t.thread_id, array[t.told_at],
                                        array[t.visit_id])
$$;
--> statement-breakpoint
revoke execute on function app.visits_waited_for(uuid, uuid[], timestamptz)
  from public, app_user, app_reader, readonly_reporter;
--> statement-breakpoint

--    app.visit_untold(project, visit): the start of a confirmed visit still to come, and who last
--    changed it, when somebody of the customer may expect otherwise: they were last told another
--    start of it, or that nobody comes at this one. No row while no earlier word is untrue.
create or replace function app.visit_untold(p_project uuid, p_visit uuid)
  returns table (starts_at timestamptz, changed_by uuid)
  language sql stable set search_path = '' as $$
  select v.starts_at, v.updated_by
    from public.schedule_slots v
   where v.id = p_visit and v.project_id = p_project and v.state = 'confirmed'
     and v.starts_at > pg_catalog.now()
     and (exists (select 1 from app.visits_told(p_project, array[p_visit]) t
                   where t.told_at <> v.starts_at)
          or exists (
            select 1 from (
              select distinct on (app.whatsapp_chat_phone(s.thread_id)) s.milestone
                from public.whatsapp_milestone_sends s
                join public.whatsapp_messages m on m.id = s.message_id and m.entity_id = s.entity_id
               where s.milestone in ('visit_booked', 'visit_reminder', 'visit_cancelled')
                 and s.subject_kind = 'project'
                 and s.subject_id in (select app.visit_customer_projects(p_project))
                 and v.starts_at = any (s.visit_times)
                 and (m.status in ('sent', 'delivered', 'read')
                      or app.whatsapp_answer_unknown(m.status, m.send_attempted_at, m.error_code,
                                                     m.provider_message_id))
               order by app.whatsapp_chat_phone(s.thread_id), m.send_attempted_at desc, s.id desc) w
             where w.milestone = 'visit_cancelled'))
$$;
--> statement-breakpoint
revoke execute on function app.visit_untold(uuid, uuid)
  from public, app_user, app_reader, readonly_reporter;
--> statement-breakpoint
--    app.visit_booked_occasion(): for the person of `p_thread` when one is named, since a move goes to
--    each chat told of the visit; and a message refused because the visit had changed told nobody,
--    so a move back is told anew. Every other line stays.
drop function app.visit_booked_occasion(uuid, uuid, timestamptz, text);
--> statement-breakpoint
create or replace function app.visit_booked_occasion(p_project uuid, p_slot uuid,
                                                     p_starts timestamptz, p_who text,
                                                     p_thread uuid default null)
  returns text
  language plpgsql stable set search_path = '' as $$
declare
  v_now text := p_slot::text || '@'
                || pg_catalog.to_char(p_starts at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"')
                || '@' || coalesce(p_who, '');
  v_last text;
  v_count integer;
begin
  if p_slot is null or p_starts is null then
    return '';
  end if;
  select s.occasion into v_last from public.whatsapp_milestone_sends s
   where s.milestone = 'visit_booked' and s.subject_kind = 'project' and s.subject_id = p_project
     and s.occasion like p_slot::text || '@%'
     and (p_thread is null or s.thread_id is null
          or app.whatsapp_chat_phone(s.thread_id) = app.whatsapp_chat_phone(p_thread))
     and not exists (select 1 from public.whatsapp_messages m
                      where m.id = s.message_id and m.entity_id = s.entity_id
                        and m.refusal = 'visit_changed')
   order by s.created_at desc, s.id desc limit 1;
  if v_last is not null and pg_catalog.split_part(v_last, '#', 1) = v_now then
    return null;
  end if;
  select count(*) into v_count from public.whatsapp_milestone_sends s
   where s.milestone = 'visit_booked' and s.subject_kind = 'project' and s.subject_id = p_project
     and s.occasion like p_slot::text || '@%';
  return v_now || '#' || (v_count + 1)::text || coalesce('#' || p_thread::text, '');
end
$$;
--> statement-breakpoint
revoke execute on function app.visit_booked_occasion(uuid, uuid, timestamptz, text, uuid)
  from public, app_user, app_reader, readonly_reporter;
--> statement-breakpoint
--    app.visit_cancel_covered(project, visits, chat, times): whether cancellations made for the person
--    of the chat, or for anybody when none is named, tell them of these visits at these times
--    already, whatever became of them.
create or replace function app.visit_cancel_covered(p_project uuid, p_visits uuid[], p_thread uuid,
                                                     p_times timestamptz[])
  returns boolean
  language sql stable set search_path = '' as $$
  select not exists (select 1 from app.visit_days_told(p_project, p_visits, p_thread) d
                      where d.starts_at = any (p_times)
                        and not app.visit_cancel_told(p_project, d.visit_id, p_thread, d.starts_at))
$$;
--> statement-breakpoint
revoke execute on function app.visit_cancel_covered(uuid, uuid[], uuid, timestamptz[])
  from public, app_user, app_reader, readonly_reporter;
--> statement-breakpoint

-- 3. The milestone queued. Of `visit_cancelled`: due while it names each day its person knows that is
--    not called off otherwise; made again, under a number of its own, where an earlier one was
--    refused because the visit had changed. `visit_booked` with a chat named goes to that person,
--    as a cancellation does. Every other line and the grants stay.
create or replace function app.whatsapp_queue_milestone(
  p_entity smallint,
  p_milestone text,
  p_subject_kind text,
  p_subject_id uuid,
  p_thread uuid,
  p_params jsonb,
  p_requested_by uuid default null,
  p_slot uuid default null,
  p_visit_at timestamptz default null,
  p_visit_who text default null,
  p_visit_times timestamptz[] default null,
  p_visits uuid[] default null,
  p_this_person_only boolean default false
) returns table (outcome text, message_id uuid, thread_id uuid)
  language plpgsql volatile security definer set search_path = '' as $$
declare
  v_actor uuid := app.user_id();
  v_template public.whatsapp_templates;
  v_account uuid;
  v_state text;
  v_file uuid;
  v_project_state text;
  v_starts timestamptz;
  v_who text;
  v_occasion text := '';
  v_times timestamptz[];
  v_visits uuid[];
  v_asked uuid;
  v_again bigint;
  v_reach text;
  v_thread uuid;
  v_send uuid := app.uuid_v7();
  v_message uuid := app.uuid_v7();
  v_recorded uuid;
begin
  if v_actor is null or not app.has_perm('messaging.process:entity') then
    raise exception 'messaging.process is required' using errcode = '42501';
  end if;
  if not (p_entity = any (coalesce(app.entity_ids(), '{}'::int[]))) then
    raise exception 'the company is outside the request' using errcode = '42501';
  end if;
  if (p_slot is not null and p_subject_kind <> 'project')
     or (p_subject_kind = 'project'
         and (p_slot is null) <> (p_milestone in ('installed', 'handover_kit'))) then
    raise exception 'a visit is named for a project''s visit milestone only' using errcode = 'check_violation';
  end if;
  -- Before the template: with somebody else coming at the time there is nothing to tell, whether or
  -- not the company could.
  if p_milestone = 'visit_cancelled' and p_subject_kind = 'project' then
    v_visits := case when coalesce(pg_catalog.cardinality(p_visits), 0) = 0 then array[p_slot]
                     else p_visits end;
    if exists (select 1 from public.projects p
                cross join pg_catalog.unnest(p_visit_times) t(at)
                where p.id = p_subject_id and p.entity_id = p_entity
                  and app.visit_time_taken(p.id, v_visits, t.at)) then
      return query select 'not_due'::text, null::uuid, null::uuid;
      return;
    end if;
  end if;
  select * into v_template from app.whatsapp_milestone_template(p_entity, p_milestone);
  if v_template.id is null then
    return query select 'not_mapped'::text, null::uuid, null::uuid;
    return;
  end if;
  if p_subject_kind = 'quote' then
    select q.account_id, q.state, q.pdf_file_id into v_account, v_state, v_file
      from public.quotes q where q.id = p_subject_id and q.entity_id = p_entity;
  elsif p_subject_kind = 'sales_order' then
    select so.account_id, case when so.confirmed_at is null then 'draft' else 'confirmed' end
      into v_account, v_state
      from public.sales_orders so where so.id = p_subject_id and so.entity_id = p_entity;
  elsif p_subject_kind = 'dispatch' then
    select so.account_id, case when d.kind <> 'delivery' then 'not_delivery' else d.state end
      into v_account, v_state
      from public.dispatches d
      join public.sales_orders so on so.id = d.sales_order_id
     where d.id = p_subject_id and d.entity_id = p_entity;
  elsif p_subject_kind = 'project' and p_slot is null then
    -- J11: installed once its install step is done or its PM Surya Ghar stage is past the
    -- installation; the handover kit once its PDF is attached and ready, carried as the file.
    select p.account_id, p.state,
           case when p_milestone = 'installed'
                 and ((p.flow = 'standard'
                       and exists (select 1 from public.project_milestones m
                                    where m.project_id = p.id and m.entity_id = p.entity_id
                                      and m.key = 'install' and m.state = 'done'))
                      or (p.flow = 'surya_ghar'
                          and exists (select 1 from public.subsidy_applications a
                                       where a.project_id = p.id and a.entity_id = p.entity_id
                                         and a.state in ('qc', 'net_metering', 'dbt_tracking',
                                                         'completed'))))
                then 'installed' end,
           (select f.id from public.project_handovers h
              join public.files f on f.id = h.kit_file_id and f.entity_id = h.entity_id
             where p_milestone = 'handover_kit' and h.project_id = p.id
               and h.entity_id = p.entity_id and f.status = 'ready')
      into v_account, v_project_state, v_state, v_file
      from public.projects p
     where p.id = p_subject_id and p.entity_id = p_entity;
  elsif p_subject_kind = 'project' then
    select p.account_id, p.state, s.state, s.starts_at,
           coalesce('e:' || s.engineer_id::text, 'c:' || s.crew_id::text)
      into v_account, v_project_state, v_state, v_starts, v_who
      from public.projects p
      join public.schedule_slots s on s.project_id = p.id and s.entity_id = p.entity_id
     where p.id = p_subject_id and p.entity_id = p_entity and s.id = p_slot
       for share of s;
    v_occasion := case when p_milestone = 'visit_booked'
                       then app.visit_booked_occasion(p_subject_id, p_slot, v_starts, v_who, p_thread)
                       else app.visit_milestone_occasion(p_milestone, p_slot, v_starts) end;
    if p_milestone = 'visit_cancelled' then
      v_times := array(select distinct t from pg_catalog.unnest(p_visit_times) t order by t);
      v_asked := coalesce(p_thread, (select t.thread_id from app.visits_told(p_subject_id, v_visits) t
                                      where t.last_word and t.told_at is not null
                                      order by t.sent_at desc limit 1));
      -- Made anew when an earlier one was refused as no longer so, or named other days: numbered.
      v_again := 1 + (select pg_catalog.count(*) from public.whatsapp_milestone_sends s
                       where s.milestone = 'visit_cancelled' and s.subject_kind = 'project'
                         and s.subject_id = p_subject_id and s.occasion like p_slot::text || '@%'
                         and s.outcome = 'queued'
                         and app.visit_cancel_asked(s.occasion) is not distinct from v_asked);
      v_occasion := v_occasion || case when v_again > 1 then '~' || v_again::text else '' end
                    || coalesce('#' || v_asked::text, '');
    else
      v_times := array[v_starts];
    end if;
  else
    raise exception 'a milestone is of a quote, an order, a dispatch or a project' using errcode = 'check_violation';
  end if;
  if v_account is null then
    raise exception 'the subject is not of the company' using errcode = '42501';
  end if;
  if (p_milestone = 'quote_sent' and (p_subject_kind <> 'quote' or v_state <> 'sent'))
     or (p_milestone = 'order_confirmed'
         and (p_subject_kind <> 'sales_order' or v_state <> 'confirmed'))
     or (p_milestone = 'dispatched'
         and (p_subject_kind <> 'dispatch' or v_state not in ('in_transit', 'delivered')))
     or (p_milestone = 'visit_booked'
         and (p_subject_kind <> 'project' or v_project_state <> 'active'
              or v_state <> 'confirmed' or v_starts <= pg_catalog.now()
              or p_visit_at is null or v_starts <> p_visit_at
              or p_visit_who is distinct from v_who))
     or (p_milestone = 'visit_reminder'
         and (p_subject_kind <> 'project' or v_project_state <> 'active'
              or v_state <> 'confirmed' or p_visit_at is null or v_starts <> p_visit_at
              or p_visit_who is distinct from v_who
              or (v_starts at time zone 'Asia/Kolkata')::date
                 <> (pg_catalog.now() at time zone 'Asia/Kolkata')::date + 1))
     or (p_milestone = 'visit_cancelled'
         and (p_subject_kind <> 'project' or p_slot is null
              or v_times[1] is null or v_times[1] <= pg_catalog.now()
              or exists (select 1 from pg_catalog.unnest(v_visits || p_slot) v(id)
                          where not exists (select 1 from public.schedule_slots s
                                             where s.id = v.id and s.project_id = p_subject_id
                                               and s.state = 'cancelled'))
              or not app.visit_days_named(p_subject_id, v_visits, v_asked, v_times)))
     or (p_milestone = 'installed'
         and (p_subject_kind <> 'project' or p_slot is not null
              or v_project_state = 'cancelled' or v_state is distinct from 'installed'))
     or (p_milestone = 'handover_kit'
         and (p_subject_kind <> 'project' or p_slot is not null or v_file is null))
     or p_milestone not in ('quote_sent', 'order_confirmed', 'dispatched', 'visit_booked',
                             'visit_reminder', 'visit_cancelled', 'installed',
                             'handover_kit') then
    return query select 'not_due'::text, null::uuid, null::uuid;
    return;
  end if;
  if p_milestone = 'visit_cancelled'
     and app.visit_cancel_covered(p_subject_id, v_visits, v_asked, v_times) then
    return query select 'already'::text, null::uuid, null::uuid;
    return;
  end if;
  if v_occasion is null
     or exists (select 1 from public.whatsapp_milestone_sends s
                 where s.milestone = p_milestone and s.subject_kind = p_subject_kind
                   and s.subject_id = p_subject_id and s.occasion = v_occasion) then
    return query select app.whatsapp_milestone_repeat(p_milestone, p_subject_kind, p_subject_id, v_occasion),
                        null::uuid, null::uuid;
    return;
  end if;
  if v_template.status <> 'approved' then
    insert into public.whatsapp_milestone_sends (id, entity_id, milestone, subject_kind, subject_id,
                                                 occasion, outcome, requested_by, created_by)
    values (v_send, p_entity, p_milestone, p_subject_kind, p_subject_id, v_occasion, 'held',
            p_requested_by, v_actor)
    on conflict on constraint whatsapp_milestone_sends_subject_unique do nothing
    returning id into v_recorded;
    return query select case when v_recorded is null
                             then app.whatsapp_milestone_repeat(p_milestone, p_subject_kind,
                                                                p_subject_id, v_occasion)
                             else 'held' end,
                        null::uuid, null::uuid;
    return;
  end if;
  if p_params is null or pg_catalog.jsonb_typeof(p_params) <> 'array'
     or pg_catalog.jsonb_array_length(p_params) <> pg_catalog.jsonb_array_length(v_template.params) then
    raise exception 'the milestone takes as many values as its template' using errcode = 'check_violation';
  end if;
  select r.outcome, r.thread_id into v_reach, v_thread
    from app.whatsapp_customer_chat(p_entity, v_account, coalesce(v_asked, p_thread), true) r;
  if p_this_person_only
     and app.whatsapp_chat_phone(v_thread)
         is distinct from app.whatsapp_chat_phone(coalesce(v_asked, p_thread)) then
    -- The others were told of the visits too, and each hears by a message of their own.
    return query select 'no_chat'::text, null::uuid, null::uuid;
    return;
  end if;
  if v_reach <> 'queued' then
    return query select v_reach, null::uuid, v_thread;
    return;
  end if;
  -- Asked with the chat held: a person hears once of one act, whichever chat it was asked for, and
  -- of two visits cancelled for one time only the first is told.
  if p_milestone = 'visit_cancelled'
     and (app.visit_cancel_covered(p_subject_id, v_visits, v_asked, v_times)
          or app.visit_times_called_off(p_subject_id, v_thread, v_times, v_visits)) then
    return query select 'already'::text, null::uuid, null::uuid;
    return;
  end if;
  insert into public.whatsapp_milestone_sends (id, entity_id, milestone, subject_kind, subject_id,
                                               occasion, visit_times, visit_ids, thread_id,
                                               message_id, outcome,
                                               requested_by, created_by)
  values (v_send, p_entity, p_milestone, p_subject_kind, p_subject_id, v_occasion, v_times, v_visits,
          v_thread, v_message, 'queued', p_requested_by, v_actor)
  on conflict on constraint whatsapp_milestone_sends_subject_unique do nothing
  returning id into v_recorded;
  if v_recorded is null then
    return query select app.whatsapp_milestone_repeat(p_milestone, p_subject_kind, p_subject_id, v_occasion),
                        null::uuid, null::uuid;
    return;
  end if;
  insert into public.whatsapp_messages (id, entity_id, thread_id, direction, kind, template_name,
                                        template_params, file_id, status, sent_by, created_at)
  values (v_message, p_entity, v_thread, 'outbound', 'template', v_template.name, p_params,
          case when p_subject_kind = 'quote' or p_milestone = 'handover_kit' then v_file end,
          'queued', v_actor, pg_catalog.now());
  return query select 'queued'::text, v_message, v_thread;
end
$$;
--> statement-breakpoint
--    app.visit_messages_told(): with whether somebody else comes at the start (`taken`), so there is
--    nothing to call off; `called_off` counts no message refused because the visit had changed.
--    Every other line and the grants stay.
drop function app.visit_messages_told(smallint, uuid, uuid[]);
--> statement-breakpoint
create or replace function app.visit_messages_told(p_entity smallint, p_project uuid, p_visits uuid[])
  returns table (visit_id uuid, told_at timestamptz, thread_id uuid, last_word boolean,
                 answer_waited boolean, called_off timestamptz[],
                 taken boolean)
  language plpgsql stable security definer set search_path = '' as $$
begin
  if app.user_id() is null or not app.has_perm('messaging.process:entity') then
    raise exception 'messaging.process is required' using errcode = '42501';
  end if;
  if not (p_entity = any (coalesce(app.entity_ids(), '{}'::int[]))) then
    raise exception 'the company is outside the request' using errcode = '42501';
  end if;
  return query
    select t.visit_id, t.told_at, t.thread_id, t.last_word, t.answer_waited,
           (select pg_catalog.array_agg(distinct x.at)
              from public.whatsapp_milestone_sends s
             cross join pg_catalog.unnest(s.visit_times) x(at)
              join public.whatsapp_messages m on m.id = s.message_id and m.entity_id = s.entity_id
             where s.milestone = 'visit_cancelled' and s.subject_kind = 'project'
               and s.subject_id = p_project and s.outcome = 'queued'
               and t.visit_id = any (s.visit_ids)
               and m.refusal is distinct from 'visit_changed'
               and (t.thread_id is null
                    or app.whatsapp_chat_phone(coalesce(app.visit_cancel_asked(s.occasion), s.thread_id))
                       = app.whatsapp_chat_phone(t.thread_id))),
           app.visit_time_taken(p_project, p_visits, coalesce(t.told_at, o.starts_at))
      from app.visits_told(p_project, array(select v.id from public.schedule_slots v
                                             where v.id = any (p_visits) and v.project_id = p_project
                                               and v.entity_id = p_entity)) t
      join public.schedule_slots o on o.id = t.visit_id
     order by t.sent_at desc nulls last, t.visit_id;
end
$$;
--> statement-breakpoint
revoke execute on function app.visit_messages_told(smallint, uuid, uuid[]) from public, readonly_reporter;
--> statement-breakpoint
grant execute on function app.visit_messages_told(smallint, uuid, uuid[]) to app_user, app_reader;
--> statement-breakpoint

--    app.visit_acts_waiting(company, project, since): the acts that cancelled a visit somebody of the
--    project's customer may still wait for (app.visits_waited_for()), for the visit worker to tell
--    again: whoever cancelled, when, and those visits, each with its own start.
create or replace function app.visit_acts_waiting(p_entity smallint, p_project uuid,
                                                   p_since timestamptz)
  returns table (project_id uuid, cancelled_by uuid, cancelled_at timestamptz, visit_ids uuid[],
                 visit_starts timestamptz[])
  language plpgsql stable security definer set search_path = '' as $$
begin
  if app.user_id() is null or not app.has_perm('messaging.process:entity') then
    raise exception 'messaging.process is required' using errcode = '42501';
  end if;
  if not (p_entity = any (coalesce(app.entity_ids(), '{}'::int[]))) then
    raise exception 'the company is outside the request' using errcode = '42501';
  end if;
  return query
    select v.project_id, (pg_catalog.array_agg(v.updated_by))[1], v.state_changed_at,
           pg_catalog.array_agg(v.id order by v.id),
           pg_catalog.array_agg(v.starts_at order by v.id)
      from public.schedule_slots v
     where v.id in (select w.visit_id from public.projects p
                     cross join lateral app.visits_waited_for(p.id, '{}'::uuid[], p_since) w
                     where p.id = p_project and p.entity_id = p_entity)
     group by v.project_id, v.state_changed_at
     order by v.state_changed_at, v.project_id;
end
$$;
--> statement-breakpoint
revoke execute on function app.visit_acts_waiting(smallint, uuid, timestamptz) from public, readonly_reporter;
--> statement-breakpoint
grant execute on function app.visit_acts_waiting(smallint, uuid, timestamptz) to app_user, app_reader;
--> statement-breakpoint

--    app.visit_booking_untold(company, project, visit): app.visit_untold() for the visit worker, when
--    a booking or a move could not be queued.
create or replace function app.visit_booking_untold(p_entity smallint, p_project uuid, p_visit uuid)
  returns table (starts_at timestamptz, changed_by uuid)
  language plpgsql stable security definer set search_path = '' as $$
begin
  if app.user_id() is null or not app.has_perm('messaging.process:entity') then
    raise exception 'messaging.process is required' using errcode = '42501';
  end if;
  if not (p_entity = any (coalesce(app.entity_ids(), '{}'::int[]))) then
    raise exception 'the company is outside the request' using errcode = '42501';
  end if;
  return query
    select u.starts_at, u.changed_by from public.projects p
     cross join lateral app.visit_untold(p.id, p_visit) u
     where p.id = p_project and p.entity_id = p_entity;
end
$$;
--> statement-breakpoint
revoke execute on function app.visit_booking_untold(smallint, uuid, uuid) from public, readonly_reporter;
--> statement-breakpoint
grant execute on function app.visit_booking_untold(smallint, uuid, uuid) to app_user, app_reader;
--> statement-breakpoint

-- 4. app.whatsapp_send_extras(): with how many people were told of the message's visits
--    (`visit_people`), and, of a booking that is still so, the start its customer may not expect
--    and who changed the visit (`untold_at`, `untold_by`). Every other line and the grants stay.
drop function app.whatsapp_send_extras(uuid);
--> statement-breakpoint
create or replace function app.whatsapp_send_extras(p_message uuid)
  returns table (
    milestone text,
    subject_kind text,
    subject_id uuid,
    template_purpose text,
    file_bucket text,
    file_key text,
    file_name text,
    file_status text,
    requested_by uuid,
    template_header text,
    visit_id uuid,
    visit_state text,
    visit_starts_at timestamptz,
    visit_with text,
    visit_replaced boolean,
    visit_first_time timestamptz,
    visit_stands boolean,
    miscalled_slot_id uuid,
    miscalled_by uuid,
    visit_people integer,
    untold_at timestamptz,
    untold_by uuid
  )
  language plpgsql stable security definer set search_path = '' as $$
begin
  if app.user_id() is null or not app.has_perm('messaging.process:entity') then
    raise exception 'messaging.process is required' using errcode = '42501';
  end if;
  return query
    select s.milestone, s.subject_kind, s.subject_id, wt.purpose, f.bucket, f.key, f.name, f.status,
           s.requested_by, wt.header, v.id, v.state, v.starts_at, coalesce(e.display_name, c.name),
           k.replaced, s.visit_times[1], k.stands, w.slot_id, w.cancelled_by,
           case when v.id is not null
                then (select pg_catalog.count(distinct app.whatsapp_chat_phone(t.thread_id))::integer
                        from app.visits_told(s.subject_id, coalesce(s.visit_ids, array[v.id])) t) end,
           u.starts_at, u.changed_by
      from public.whatsapp_messages m
      left join public.whatsapp_milestone_sends s
        on s.message_id = m.id and s.entity_id = m.entity_id
      left join public.whatsapp_templates wt
        on wt.entity_id = m.entity_id and wt.name = m.template_name and wt.language = 'en'
      left join public.files f on f.id = m.file_id and f.entity_id = m.entity_id
      -- The visit a visit's milestone names first in its occasion.
      left join public.schedule_slots v
        on v.id = case when s.milestone in ('visit_booked', 'visit_reminder', 'visit_cancelled')
                       then pg_catalog.split_part(s.occasion, '@', 1)::uuid end
       and v.project_id = s.subject_id and v.entity_id = s.entity_id
      left join lateral app.visit_message_state(m.id) k on v.id is not null
      -- A booking or a reminder WhatsApp did not deliver after all, once the cancellation of its
      -- visit went to that person with another day than the one they now were told last.
      left join lateral (
        select pg_catalog.split_part(c.occasion, '@', 1)::uuid as slot_id,
               c.requested_by as cancelled_by
          from public.whatsapp_milestone_sends c
          join public.whatsapp_messages cm on cm.id = c.message_id and cm.entity_id = c.entity_id
         cross join lateral app.visit_days_told(s.subject_id, array[v.id], s.thread_id) d
         where c.milestone = 'visit_cancelled' and c.subject_kind = 'project'
           and c.subject_id = s.subject_id and v.id = any (c.visit_ids)
           and app.whatsapp_chat_phone(coalesce(app.visit_cancel_asked(c.occasion), c.thread_id))
               = app.whatsapp_chat_phone(s.thread_id)
           and cm.send_attempted_at is not null and cm.status in ('queued', 'sent', 'delivered', 'read')
           and d.starts_at > pg_catalog.now() and d.starts_at <> all (c.visit_times)
           and not app.visit_time_taken(s.subject_id, array[v.id], d.starts_at)
         order by cm.send_attempted_at desc
         limit 1) w on s.milestone in ('visit_booked', 'visit_reminder') and m.status = 'failed'
      left join public.principals e on e.id = v.engineer_id
      left join public.crews c on c.id = v.crew_id
      -- Not once the visit is another person's or at another time: that change has its own message.
      left join lateral app.visit_untold(s.subject_id, v.id) u
        on s.milestone = 'visit_booked' and v.starts_at = s.visit_times[1]
       and m.template_params ->> 0 = coalesce(e.display_name, c.name)
     where m.id = p_message and m.direction = 'outbound'
       and m.entity_id = any (coalesce(app.entity_ids(), '{}'::int[]));
end
$$;
--> statement-breakpoint
revoke execute on function app.whatsapp_send_extras(uuid) from public, readonly_reporter;
--> statement-breakpoint
grant execute on function app.whatsapp_send_extras(uuid) to app_user, app_reader;
--> statement-breakpoint

-- 5. The taking of a message and its record.

--    app.whatsapp_claim_send(): with the chat held too, before the message as everywhere else, so it
--    is still the customer's as the message is taken. Every other line and the grants stay.
create or replace function app.whatsapp_claim_send(p_message uuid) returns boolean
  language plpgsql volatile security definer set search_path = '' as $$
declare
  v_created_at timestamptz;
  v_thread uuid;
  v_kind text;
  v_in_use boolean;
begin
  if app.user_id() is null or not app.has_perm('messaging.process:entity') then
    raise exception 'messaging.process is required' using errcode = '42501';
  end if;
  perform 1 from public.whatsapp_threads t
   where t.id = (select m.thread_id from public.whatsapp_messages m
                  where m.id = p_message
                    and m.entity_id = any (coalesce(app.entity_ids(), '{}'::int[])))
     for share;
  select m.created_at, m.thread_id, m.kind into v_created_at, v_thread, v_kind
    from public.whatsapp_messages m
   where m.id = p_message and m.direction = 'outbound' and m.status = 'queued'
     and m.send_attempted_at is null
     and m.entity_id = any (coalesce(app.entity_ids(), '{}'::int[]))
     for update;
  if v_thread is null then
    return false;
  end if;
  select ec.is_active into v_in_use
    from public.entity_channels ec
    join public.whatsapp_threads t on t.channel_id = ec.id
   where t.id = v_thread
     for share of ec;
  if v_in_use is not true then
    return false;
  end if;
  if v_kind <> 'system'
     and exists (select 1 from public.whatsapp_threads t
                  where t.id = v_thread
                    and app.whatsapp_number_opted_out('+' || t.wa_id, t.opted_out_at)) then
    return false;
  end if;
  perform 1 from public.schedule_slots v
    join public.whatsapp_milestone_sends s on s.subject_id = v.project_id
   where s.message_id = p_message
     and v.id = any (case when s.milestone = 'visit_cancelled' then s.visit_ids
                          when s.milestone in ('visit_booked', 'visit_reminder')
                          then array[pg_catalog.split_part(s.occasion, '@', 1)::uuid] end)
   order by v.id
     for share of v;
  if exists (select 1 from app.visit_message_state(p_message) k where not k.stands) then
    return false;
  end if;
  update public.whatsapp_messages m
     set send_attempted_at = pg_catalog.clock_timestamp()
   where m.id = p_message and m.created_at = v_created_at;
  return true;
end
$$;
--> statement-breakpoint

--    app.whatsapp_record_send(): `visit_changed` is recorded with the visits it rests on held, so none
--    of them leaves or takes the time meanwhile unseen; and not of a booking or a reminder that is
--    so again, for the same person coming. Every other line and the grants stay.
create or replace function app.whatsapp_record_send(
  p_message uuid,
  p_status text,
  p_provider_message_id text,
  p_refusal text,
  p_error_code int
) returns table (thread_id uuid, status text, changed boolean)
  language plpgsql volatile security definer set search_path = '' as $$
declare
  v_created_at timestamptz;
  v_entity smallint;
  v_thread uuid;
  v_status text;
  v_attempted_at timestamptz;
  v_in_use boolean;
begin
  if app.user_id() is null or not app.has_perm('messaging.process:entity') then
    raise exception 'messaging.process is required' using errcode = '42501';
  end if;
  if not ((p_status = 'sent' and p_provider_message_id is not null and p_refusal is null)
          or (p_status = 'failed' and p_provider_message_id is null and p_refusal is null)
          or (p_status = 'refused' and p_provider_message_id is null and p_refusal is not null)) then
    raise exception 'a send is sent with Meta''s id, failed, or refused with its reason'
      using errcode = 'check_violation';
  end if;
  -- A cancellation's refusal waits for whoever holds its chat to queue another: a visit cancelled
  -- meanwhile was left untold because this message still waited, so it goes after all.
  if p_refusal = 'visit_changed' then
    perform 1 from public.whatsapp_threads t
     where t.id = (select m.thread_id from public.whatsapp_messages m
                    where m.id = p_message
                      and m.entity_id = any (coalesce(app.entity_ids(), '{}'::int[])))
       for update;
  end if;
  select m.created_at, m.entity_id, m.thread_id, m.status, m.send_attempted_at
    into v_created_at, v_entity, v_thread, v_status, v_attempted_at
    from public.whatsapp_messages m
   where m.id = p_message and m.direction = 'outbound'
     and m.entity_id = any (coalesce(app.entity_ids(), '{}'::int[]))
   for update;
  if v_thread is null then
    return;
  end if;
  if v_status <> 'queued'
     or (p_status in ('sent', 'failed') and v_attempted_at is null)
     or (p_status = 'refused' and v_attempted_at is not null) then
    return query select v_thread, v_status, false;
    return;
  end if;
  if p_refusal = 'visit_changed' then
    -- The booking's own visit, or whichever comes at a time the cancellation names.
    perform 1 from public.schedule_slots v
     where v.id = any (array(
             select o.id from public.whatsapp_milestone_sends s
               join public.schedule_slots o on o.project_id in (select app.visit_customer_projects(s.subject_id))
              where s.message_id = p_message and s.subject_kind = 'project'
                and case when s.milestone = 'visit_cancelled'
                         then o.state = 'confirmed' and o.starts_at = any (s.visit_times)
                         else o.id::text = pg_catalog.split_part(s.occasion, '@', 1) end))
     order by v.id
       for share;
    if exists (select 1 from public.whatsapp_milestone_sends s
                 join public.whatsapp_messages m on m.id = s.message_id and m.entity_id = s.entity_id
                cross join lateral app.visit_message_state(p_message) k
                where s.message_id = p_message and k.stands
                  and (s.milestone = 'visit_cancelled'
                       or m.template_params ->> 0
                          = (select coalesce(e.display_name, c.name)
                               from public.schedule_slots v
                               left join public.principals e on e.id = v.engineer_id
                               left join public.crews c on c.id = v.crew_id
                              where v.id = pg_catalog.split_part(s.occasion, '@', 1)::uuid))) then
      return query select v_thread, v_status, false;
      return;
    end if;
  end if;
  if p_refusal = 'number_out_of_use' then
    select ec.is_active into v_in_use
      from public.entity_channels ec
      join public.whatsapp_threads t on t.channel_id = ec.id
     where t.id = v_thread
       for share of ec;
    if v_in_use then
      return query select v_thread, v_status, false;
      return;
    end if;
  end if;
  update public.whatsapp_messages m
     set status = p_status, status_at = pg_catalog.now(), refusal = p_refusal,
         error_code = p_error_code, provider_message_id = p_provider_message_id
   where m.id = p_message and m.created_at = v_created_at;
  if p_status = 'sent' then
    insert into public.whatsapp_message_keys (provider_message_id, entity_id, message_id,
                                              message_created_at, thread_id)
    values (p_provider_message_id, v_entity, p_message, v_created_at, v_thread);
  end if;
  return query select v_thread, p_status, true;
end
$$;
--> statement-breakpoint

--    app.whatsapp_waiting_unanswered(company, after, limit): the messages of the company that a worker
--    took over an hour ago and never recorded an answer for, by id after the one named: nothing
--    sends them again, and nobody knows whether they arrived.
create or replace function app.whatsapp_waiting_unanswered(p_entity smallint, p_after uuid,
                                                            p_limit integer)
  returns table (message_id uuid)
  language plpgsql stable security definer set search_path = '' as $$
begin
  if app.user_id() is null or not app.has_perm('messaging.process:entity') then
    raise exception 'messaging.process is required' using errcode = '42501';
  end if;
  if not (p_entity = any (coalesce(app.entity_ids(), '{}'::int[]))) then
    raise exception 'the company is outside the request' using errcode = '42501';
  end if;
  return query
    select m.id
      from public.whatsapp_messages m
     where m.entity_id = p_entity and m.status = 'queued' and m.direction = 'outbound'
       and m.send_attempted_at < pg_catalog.now() - interval '1 hour'
       and (p_after is null or m.id > p_after)
     order by m.id
     limit least(p_limit, 500);
end
$$;
--> statement-breakpoint
revoke execute on function app.whatsapp_waiting_unanswered(smallint, uuid, integer) from public, readonly_reporter;
--> statement-breakpoint
grant execute on function app.whatsapp_waiting_unanswered(smallint, uuid, integer) to app_user, app_reader;
--> statement-breakpoint
-- 6. app.visit_cancel_check(): counts whoever waits for a visit cancelled before, once this one
--    leaves its time; asks for each person told whether that very person can be told, however many
--    they are; and looks for another visit in all the customer's projects. Who may ask, and that it
--    answers nothing else of the customer, stay, as do the grants.
create or replace function app.visit_cancel_check(p_entity smallint, p_project uuid,
                                                   p_visit uuid default null)
  returns text
  language plpgsql stable security definer set search_path = '' as $$
declare
  v_account uuid;
  v_visits uuid[];
  v_ahead boolean;
  v_chats uuid[];
  v_people integer;
  v_template public.whatsapp_templates;
  v_outcomes text[];
begin
  if app.user_id() is null or not app.request_is_person()
     or not (app.has_perm('projects.schedule.write:entity')
             or app.has_perm('projects.write:entity')) then
    raise exception 'projects.schedule.write or projects.write for the company, by a person, is required'
      using errcode = '42501';
  end if;
  select p.account_id into v_account
    from public.projects p
   where p.id = p_project and p.entity_id = p_entity
     and p.entity_id = any (coalesce(app.entity_ids(), '{}'::int[]));
  if v_account is null then
    return null;
  end if;
  v_visits := array(select s.id from public.schedule_slots s
                     where s.project_id = p_project and s.entity_id = p_entity
                       and s.state = 'confirmed'
                       and case when p_visit is null then s.starts_at > pg_catalog.now()
                                else s.id = p_visit end);
  -- A message for each person told of a visit still ahead that nobody else comes for, the last one
  -- told first; a visit nobody was told of goes with that one, or alone to the customer's latest
  -- chat. Whoever waits for a visit cancelled before is told with them, once these are gone too.
  with visit as (
    select t.thread_id, t.sent_at, coalesce(t.told_at, s.starts_at) as at,
           app.visit_time_taken(p_project, v_visits, coalesce(t.told_at, s.starts_at)) as taken
      from app.visits_told(p_project, v_visits) t
      join public.schedule_slots s on s.id = t.visit_id
  ), ahead as (
    select coalesce(v.thread_id, (select l.thread_id from visit l
                                   where l.at > pg_catalog.now() and not l.taken
                                     and l.thread_id is not null
                                   order by l.sent_at desc limit 1)) as chat,
           v.sent_at, v.taken
      from visit v where v.at > pg_catalog.now()
     union all
    select w.thread_id, w.sent_at, false
      from app.visits_waited_for(p_project, v_visits, pg_catalog.now()) w
     where pg_catalog.cardinality(v_visits) > 0
  ), person as (
    select (pg_catalog.array_agg(a.chat order by a.sent_at desc nulls last))[1] as chat,
           pg_catalog.max(a.sent_at) as sent_at, pg_catalog.bool_and(a.taken) as taken
      from ahead a group by app.whatsapp_chat_phone(a.chat))
  select (select pg_catalog.count(*) from visit) = 0 or pg_catalog.count(*) > 0,
         pg_catalog.array_agg(p.chat order by p.sent_at desc nulls last) filter (where not p.taken),
         pg_catalog.count(*)
    into v_ahead, v_chats, v_people
    from person p;
  if not v_ahead then
    return 'not_due';
  end if;
  if v_people > 0 and v_chats is null then
    return 'time_taken';
  end if;
  select * into v_template from app.whatsapp_milestone_template(p_entity, 'visit_cancelled');
  if v_template.id is null then
    return 'not_mapped';
  end if;
  if v_template.status <> 'approved' then
    return 'held';
  end if;
  v_outcomes := array(
    select case when c.chat is not null
                     and app.whatsapp_chat_phone(r.thread_id)
                         is distinct from app.whatsapp_chat_phone(c.chat)
                then 'no_chat' else r.outcome end
      from pg_catalog.unnest(coalesce(v_chats, array[null::uuid])) with ordinality c(chat, n)
     cross join lateral app.whatsapp_customer_chat(p_entity, v_account, c.chat, false) r
     order by c.n);
  return case when 'queued' = all (v_outcomes) then 'queued'
              when 'queued' = any (v_outcomes) then 'queued_in_part'
              else v_outcomes[1] end;
end
$$;
--> statement-breakpoint

-- 7. app.notice_visit_cancel_people(): with the visit that stands for its whole act (`about`), the
--    same whichever of them the notice comes for, so one act has one notice. Every other line stays.
drop function app.notice_visit_cancel_people(smallint, uuid, uuid);
--> statement-breakpoint
create or replace function app.notice_visit_cancel_people(p_entity smallint, p_project uuid, p_who uuid,
                                                          p_visit uuid)
  returns table (user_id uuid, about uuid)
  language plpgsql stable security definer set search_path = '' as $$
declare
  v_about uuid;
begin
  perform app.require_notice_sender(p_entity);
  if not exists (
       select 1 from public.projects p
         join public.accounts a on a.id = p.account_id
        where p.id = p_project and p.entity_id = p_entity
          and not (a.anonymised_at is not null
                   or (a.erasure_reached_at is not null
                       and not exists (select 1 from public.account_contacts ac
                                         join public.contact_phones cp on cp.contact_id = ac.contact_id
                                        where ac.account_id = a.id)))) then
    return;
  end if;
  select coalesce(pg_catalog.min(o.id::text)::uuid, p_visit) into v_about
    from public.schedule_slots v
    join public.schedule_slots o on o.project_id = v.project_id and o.state = 'cancelled'
                                and o.state_changed_at = v.state_changed_at
   where v.id = p_visit and v.project_id = p_project and v.state = 'cancelled';
  if p_who is not null and app.notice_recipient_ok(p_who, p_entity) then
    return query select p_who, v_about;
  else
    return query select n.user_id, v_about from app.notice_project_people(p_entity, p_project) n;
  end if;
end
$$;
--> statement-breakpoint
revoke execute on function app.notice_visit_cancel_people(smallint, uuid, uuid, uuid) from public, readonly_reporter;
--> statement-breakpoint
grant execute on function app.notice_visit_cancel_people(smallint, uuid, uuid, uuid) to app_user;
