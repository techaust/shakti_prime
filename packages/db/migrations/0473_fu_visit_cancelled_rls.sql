-- A customer hears that their visit is cancelled (docs/runs/phase7/fu-visit-cancelled.md): the
-- WhatsApp milestone `visit_cancelled`, the notice when the customer cannot be told, and the refusal
-- of a visit's message that is no longer true. Each function redefined here is its latest
-- definition with only the lines named changed.

-- 1. The new values of the generated migration's checks, against the rows there are.
alter table notification_preferences validate constraint notification_preferences_type_check;
--> statement-breakpoint
alter table notifications validate constraint notifications_type_check;
--> statement-breakpoint
alter table whatsapp_messages validate constraint whatsapp_messages_refusal_check;
--> statement-breakpoint
alter table whatsapp_milestone_sends validate constraint whatsapp_milestone_sends_milestone_check;
--> statement-breakpoint
alter table whatsapp_milestones validate constraint whatsapp_milestones_milestone_check;
--> statement-breakpoint

-- 2. The rules that decide whether a milestone can reach a customer, each written once: the queue
--    (app.whatsapp_queue_milestone()) and a person's check before they cancel a visit
--    (app.visit_cancel_check()) both ask these, so the two cannot differ. Called by definers alone.

--    The template the company sends for a milestone: none while it chose none or switched it off.
create or replace function app.whatsapp_milestone_template(p_entity smallint, p_milestone text)
  returns setof public.whatsapp_templates
  language sql stable set search_path = '' as $$
  select wt.*
    from public.whatsapp_milestones m
    join public.whatsapp_templates wt on wt.id = m.template_id and wt.entity_id = m.entity_id
   where m.entity_id = p_entity and m.milestone = p_milestone and m.is_active
$$;
--> statement-breakpoint
revoke execute on function app.whatsapp_milestone_template(smallint, text)
  from public, app_user, app_reader, readonly_reporter;
--> statement-breakpoint

--    The customer's chat in the company: `p_thread` when it is theirs, else the one with the latest
--    message, unless its number stopped messages (`opted_out`) or no person with that number at the
--    customer agreed to WhatsApp (`no_consent`). A chat on a number the company no longer uses is
--    none: nothing can be sent on it. `queued` when a message may go. `p_lock` holds the chat for
--    the message about to be queued.
create or replace function app.whatsapp_customer_chat(p_entity smallint, p_account uuid, p_thread uuid,
                                                      p_lock boolean)
  returns table (outcome text, thread_id uuid)
  language plpgsql volatile set search_path = '' as $$
declare
  v_thread public.whatsapp_threads;
begin
  if p_lock then
    select * into v_thread from public.whatsapp_threads t
     where t.entity_id = p_entity and t.account_id = p_account and t.wa_id is not null
       and exists (select 1 from public.entity_channels ec where ec.id = t.channel_id and ec.is_active)
     order by (t.id = p_thread) desc, t.last_inbound_at desc nulls last, t.id desc
     limit 1
       for update;
  else
    select * into v_thread from public.whatsapp_threads t
     where t.entity_id = p_entity and t.account_id = p_account and t.wa_id is not null
       and exists (select 1 from public.entity_channels ec where ec.id = t.channel_id and ec.is_active)
     order by (t.id = p_thread) desc, t.last_inbound_at desc nulls last, t.id desc
     limit 1;
  end if;
  if v_thread.id is null then
    return query select 'no_chat'::text, null::uuid;
  elsif app.whatsapp_number_opted_out('+' || v_thread.wa_id, v_thread.opted_out_at) then
    return query select 'opted_out'::text, v_thread.id;
  elsif not exists (select 1 from public.contact_phones cp
                      join public.account_contacts ac on ac.contact_id = cp.contact_id
                      join public.consents g on g.contact_id = cp.contact_id
                     where cp.e164 = '+' || v_thread.wa_id and ac.account_id = p_account
                       and g.channel = 'whatsapp' and g.withdrawn_at is null) then
    return query select 'no_consent'::text, v_thread.id;
  else
    return query select 'queued'::text, v_thread.id;
  end if;
end
$$;
--> statement-breakpoint
revoke execute on function app.whatsapp_customer_chat(smallint, uuid, uuid, boolean)
  from public, app_user, app_reader, readonly_reporter;
--> statement-breakpoint

--    Whether another visit of the project is confirmed for the same start
--    (`schedule_slots_project_idx`): a cancellation of that time would then be untrue.
create or replace function app.visit_time_taken(p_project uuid, p_slot uuid, p_starts timestamptz)
  returns boolean
  language sql stable set search_path = '' as $$
  select exists (select 1 from public.schedule_slots s
                  where s.project_id = p_project and s.id <> p_slot
                    and s.state = 'confirmed' and s.starts_at = p_starts)
$$;
--> statement-breakpoint
revoke execute on function app.visit_time_taken(uuid, uuid, timestamptz)
  from public, app_user, app_reader, readonly_reporter;
--> statement-breakpoint

--    What the customer was last really told of each visit named: the start and the chat of its last
--    booking or reminder that WhatsApp took and has not reported as undelivered since, whatever
--    became of the visit after. No start while no such message went. `answer_waited`: WhatsApp has
--    one of the visit's messages and its answer is not recorded yet; after two minutes it never
--    will be, and the chat shows that message as not sent (`threadMessagesSql()`). The one place
--    that says it: the words of a cancellation, its clock, its chat and its repeats all ask here.
create or replace function app.visits_told(p_project uuid, p_visits uuid[])
  returns table (visit_id uuid, told_at timestamptz, thread_id uuid, sent_at timestamptz,
                 answer_waited boolean)
  language sql stable set search_path = '' as $$
  select v.id, t.told_at, t.thread_id, t.sent_at,
         exists (select 1 from public.whatsapp_milestone_sends s
                   join public.whatsapp_messages m on m.id = s.message_id and m.entity_id = s.entity_id
                  where s.milestone in ('visit_booked', 'visit_reminder') and s.subject_kind = 'project'
                    and s.subject_id = p_project and s.occasion like v.id::text || '@%'
                    and m.status = 'queued'
                    and m.send_attempted_at > pg_catalog.now() - interval '2 minutes')
    from pg_catalog.unnest(p_visits) v(id)
    left join lateral (
      select s.visit_times[1] as told_at, s.thread_id, m.send_attempted_at as sent_at
        from public.whatsapp_milestone_sends s
        join public.whatsapp_messages m on m.id = s.message_id and m.entity_id = s.entity_id
       where s.milestone in ('visit_booked', 'visit_reminder') and s.subject_kind = 'project'
         and s.subject_id = p_project and s.occasion like v.id::text || '@%'
         and s.visit_times is not null and m.status in ('sent', 'delivered', 'read')
       order by m.send_attempted_at desc, s.id desc
       limit 1) t on true
$$;
--> statement-breakpoint
revoke execute on function app.visits_told(uuid, uuid[])
  from public, app_user, app_reader, readonly_reporter;
--> statement-breakpoint

--    Whether every one of these times is spoken of by a cancellation on the chat already: one that
--    waits, or that went and was not followed by a booking or a reminder for that time. A second
--    visit cancelled for the same time says nothing new.
create or replace function app.visit_times_called_off(p_project uuid, p_thread uuid,
                                                       p_times timestamptz[])
  returns boolean
  language sql stable set search_path = '' as $$
  with said as (
    select s.milestone, s.visit_times, m.status, m.send_attempted_at as sent_at
      from public.whatsapp_milestone_sends s
      join public.whatsapp_messages m on m.id = s.message_id and m.entity_id = s.entity_id
     where s.milestone in ('visit_booked', 'visit_reminder', 'visit_cancelled')
       and s.subject_kind = 'project' and s.subject_id = p_project and s.thread_id = p_thread
       and (m.status in ('sent', 'delivered', 'read')
            or (m.status = 'queued'
                and (m.send_attempted_at is null
                     or m.send_attempted_at > pg_catalog.now() - interval '2 minutes'))))
  select not exists (
    select 1 from pg_catalog.unnest(p_times) t(at)
     where not exists (
       select 1 from said c
        where c.milestone = 'visit_cancelled' and t.at = any (c.visit_times)
          and (c.status = 'queued'
               or not exists (select 1 from said b
                               where b.milestone <> 'visit_cancelled' and b.status <> 'queued'
                                 and t.at = any (b.visit_times) and b.sent_at > c.sent_at))))
$$;
--> statement-breakpoint
revoke execute on function app.visit_times_called_off(uuid, uuid, timestamptz[])
  from public, app_user, app_reader, readonly_reporter;
--> statement-breakpoint

--    What asking again answers: `already`, but a cancelled visit's held message answers `held` each
--    time, so a delivery that stopped before the office was told tells it when it comes again.
create or replace function app.whatsapp_milestone_repeat(p_milestone text, p_subject_kind text,
                                                         p_subject_id uuid, p_occasion text)
  returns text
  language sql stable set search_path = '' as $$
  select case when p_milestone = 'visit_cancelled'
                   and exists (select 1 from public.whatsapp_milestone_sends s
                                where s.milestone = p_milestone and s.subject_kind = p_subject_kind
                                  and s.subject_id = p_subject_id and s.occasion = p_occasion
                                  and s.outcome = 'held')
              then 'held' else 'already' end
$$;
--> statement-breakpoint
revoke execute on function app.whatsapp_milestone_repeat(text, text, uuid, text)
  from public, app_user, app_reader, readonly_reporter;
--> statement-breakpoint

-- 3. The milestone queued once, by those rules, and `visit_cancelled`: due for a cancelled visit
--    whose message names the time the customer was told, or the visit's own while they were told
--    none, with no time named that has come, whatever became of its project, unless somebody comes
--    at such a time after all. `p_visit_times`: every time a cancellation speaks of. The record of a
--    visit's message keeps the times it names. Every other line stays.
drop function if exists app.whatsapp_queue_milestone(smallint, text, text, uuid, uuid, jsonb, uuid, uuid, timestamptz, text);
--> statement-breakpoint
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
  p_visit_times timestamptz[] default null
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
  v_told timestamptz;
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
                       then app.visit_booked_occasion(p_subject_id, p_slot, v_starts, v_who)
                       else app.visit_milestone_occasion(p_milestone, p_slot, v_starts) end;
    if p_milestone = 'visit_cancelled' then
      v_times := array(select distinct t from pg_catalog.unnest(p_visit_times) t order by t);
      select coalesce(t.told_at, v_starts) into v_told
        from app.visits_told(p_subject_id, array[p_slot]) t;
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
              or v_state <> 'cancelled' or v_times[1] is null
              or v_times[1] <= pg_catalog.now()
              or (v_told > pg_catalog.now() and v_told <> all (v_times))
              or exists (select 1 from pg_catalog.unnest(v_times) t
                          where app.visit_time_taken(p_subject_id, p_slot, t))))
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
    from app.whatsapp_customer_chat(p_entity, v_account, p_thread, true) r;
  if v_reach <> 'queued' then
    return query select v_reach, null::uuid, v_thread;
    return;
  end if;
  -- Asked with the chat held, so of two visits cancelled for one time only the first is told.
  if p_milestone = 'visit_cancelled'
     and app.visit_times_called_off(p_subject_id, v_thread, v_times) then
    return query select 'already'::text, null::uuid, null::uuid;
    return;
  end if;
  insert into public.whatsapp_milestone_sends (id, entity_id, milestone, subject_kind, subject_id,
                                               occasion, visit_times, thread_id, message_id, outcome,
                                               requested_by, created_by)
  values (v_send, p_entity, p_milestone, p_subject_kind, p_subject_id, v_occasion, v_times, v_thread,
          v_message, 'queued', p_requested_by, v_actor)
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
revoke execute on function app.whatsapp_queue_milestone(smallint, text, text, uuid, uuid, jsonb, uuid, uuid, timestamptz, text, timestamptz[]) from public, readonly_reporter;
--> statement-breakpoint
grant execute on function app.whatsapp_queue_milestone(smallint, text, text, uuid, uuid, jsonb, uuid, uuid, timestamptz, text, timestamptz[]) to app_user;
--> statement-breakpoint

--    app.visit_messages_told(company, project, visits): the same for the visit worker, before it
--    writes a cancellation's words, and the times the act's own cancellation names once it is
--    queued (`called_off`), kept with the last visit of the act. No row for a project that is not
--    the company's, nor for a visit that is not the project's. The latest told first.
create or replace function app.visit_messages_told(p_entity smallint, p_project uuid, p_visits uuid[])
  returns table (visit_id uuid, told_at timestamptz, thread_id uuid, answer_waited boolean,
                 called_off timestamptz[])
  language plpgsql stable security definer set search_path = '' as $$
begin
  if app.user_id() is null or not app.has_perm('messaging.process:entity') then
    raise exception 'messaging.process is required' using errcode = '42501';
  end if;
  if not (p_entity = any (coalesce(app.entity_ids(), '{}'::int[]))) then
    raise exception 'the company is outside the request' using errcode = '42501';
  end if;
  return query
    select t.visit_id, t.told_at, t.thread_id, t.answer_waited,
           (select s.visit_times from public.whatsapp_milestone_sends s
             where s.milestone = 'visit_cancelled' and s.subject_kind = 'project'
               and s.subject_id = p_project and s.occasion like t.visit_id::text || '@%'
               and s.outcome = 'queued'
             limit 1)
      from app.visits_told(p_project, array(select v.id from public.schedule_slots v
                                             where v.id = any (p_visits) and v.project_id = p_project
                                               and v.entity_id = p_entity)) t
     order by t.sent_at desc nulls last, t.visit_id;
end
$$;
--> statement-breakpoint
revoke execute on function app.visit_messages_told(smallint, uuid, uuid[]) from public, readonly_reporter;
--> statement-breakpoint
grant execute on function app.visit_messages_told(smallint, uuid, uuid[]) to app_user, app_reader;
--> statement-breakpoint

-- 4. What the messaging worker reads of a message as it sends it, with the visit a visit's
--    milestone is about, as it stands now, and the first time the message names, so a message no
--    longer true, or one that comes too late, is not sent.
drop function if exists app.whatsapp_send_extras(uuid);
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
    visit_first_time timestamptz
  )
  language plpgsql stable security definer set search_path = '' as $$
begin
  if app.user_id() is null or not app.has_perm('messaging.process:entity') then
    raise exception 'messaging.process is required' using errcode = '42501';
  end if;
  return query
    select s.milestone, s.subject_kind, s.subject_id, wt.purpose, f.bucket, f.key, f.name, f.status,
           s.requested_by, wt.header, v.id, v.state, v.starts_at, coalesce(e.display_name, c.name),
           exists (select 1 from pg_catalog.unnest(s.visit_times) t
                    where app.visit_time_taken(v.project_id, v.id, t)),
           s.visit_times[1]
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
      left join public.principals e on e.id = v.engineer_id
      left join public.crews c on c.id = v.crew_id
     where m.id = p_message and m.direction = 'outbound'
       and m.entity_id = any (coalesce(app.entity_ids(), '{}'::int[]));
end
$$;
--> statement-breakpoint
revoke execute on function app.whatsapp_send_extras(uuid) from public, readonly_reporter;
--> statement-breakpoint
grant execute on function app.whatsapp_send_extras(uuid) to app_user, app_reader;
--> statement-breakpoint

-- 5. app.visit_cancel_check(company, project, visit): whether the customer of a project's cancelled
--    visit would be told on WhatsApp now, for the person about to cancel it, or to end the project
--    with its confirmed visits still to come (no visit named): `queued`, or why not (`not_due`: the
--    time they were told has passed; `not_mapped`, `held`, `no_chat`, `opted_out`, `no_consent`),
--    and nothing else of the customer. It asks of the chat the queue would send on. For a person
--    who schedules the company's visits or runs its projects; null for a project outside the
--    request's companies.
create or replace function app.visit_cancel_check(p_entity smallint, p_project uuid,
                                                   p_visit uuid default null)
  returns text
  language plpgsql stable security definer set search_path = '' as $$
declare
  v_account uuid;
  v_visits uuid[];
  v_thread uuid;
  v_ahead boolean;
  v_template public.whatsapp_templates;
  v_outcome text;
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
  with visit as (
    select t.thread_id, t.sent_at, coalesce(t.told_at, s.starts_at) > pg_catalog.now() as ahead
      from app.visits_told(p_project, v_visits) t
      join public.schedule_slots s on s.id = t.visit_id)
  select coalesce(pg_catalog.bool_or(v.ahead), true),
         (select l.thread_id from visit l where l.ahead and l.thread_id is not null
           order by l.sent_at desc limit 1)
    into v_ahead, v_thread
    from visit v;
  if not v_ahead then
    return 'not_due';
  end if;
  select * into v_template from app.whatsapp_milestone_template(p_entity, 'visit_cancelled');
  if v_template.id is null then
    return 'not_mapped';
  end if;
  if v_template.status <> 'approved' then
    return 'held';
  end if;
  select r.outcome into v_outcome
    from app.whatsapp_customer_chat(p_entity, v_account, v_thread, false) r;
  return v_outcome;
end
$$;
--> statement-breakpoint
revoke execute on function app.visit_cancel_check(smallint, uuid, uuid) from public, readonly_reporter;
--> statement-breakpoint
grant execute on function app.visit_cancel_check(smallint, uuid, uuid) to app_user, app_reader;
--> statement-breakpoint

-- 6. app.notice_visit_cancel_people(company, project, who): who calls the customer of a cancelled
--    visit that WhatsApp did not tell: whoever cancelled, while they may get a notice of the
--    company, else the project's people; nobody when the customer was erased and nobody of theirs is
--    left to call.
create or replace function app.notice_visit_cancel_people(p_entity smallint, p_project uuid, p_who uuid)
  returns table (user_id uuid)
  language plpgsql stable security definer set search_path = '' as $$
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
  if p_who is not null and app.notice_recipient_ok(p_who, p_entity) then
    return query select p_who;
  else
    return query select n.user_id from app.notice_project_people(p_entity, p_project) n;
  end if;
end
$$;
--> statement-breakpoint
revoke execute on function app.notice_visit_cancel_people(smallint, uuid, uuid) from public, readonly_reporter;
--> statement-breakpoint
grant execute on function app.notice_visit_cancel_people(smallint, uuid, uuid) to app_user;
--> statement-breakpoint

-- 7. app.field_alert_counts(): the reminders the hourly check counts as left out follow the queue's
--    choice of a chat, so a customer whose only chat is on a number the company no longer uses is
--    set aside, as one with no chat is. Every other line and its grants stay.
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
         -- names no chat, and a chat on a number the company no longer uses is none): no such chat,
         -- an opted-out number (WA-01) or a number with no live WhatsApp consent is the run's
         -- choice, not its failure.
         and exists (select 1
                       from (select t.wa_id, t.opted_out_at
                               from public.whatsapp_threads t
                              where t.entity_id = e.entity_id and t.account_id = p.account_id
                                and t.wa_id is not null
                                and exists (select 1 from public.entity_channels ec
                                             where ec.id = t.channel_id and ec.is_active)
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
