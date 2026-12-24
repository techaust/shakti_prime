-- What a customer is told of a cancelled visit stays true, and no message waits for ever on a
-- number out of use (docs/runs/phase7/fu-told-whatsapp.md). Each function redefined here is its
-- latest definition with only the lines named changed.

-- 1. The new value of the generated migration's check, against the rows there are.
alter table whatsapp_messages validate constraint whatsapp_messages_refusal_check;
--> statement-breakpoint

-- 2. Helpers of the definers below, called by them alone.

--    Whose chat it is: the person's number, or the chat itself once the number was removed. One
--    person has two chats with a company whose own number changed.
create or replace function app.whatsapp_chat_phone(p_thread uuid) returns text
  language sql stable set search_path = '' as $$
  select coalesce(t.wa_id, t.id::text) from public.whatsapp_threads t where t.id = p_thread
$$;
--> statement-breakpoint
revoke execute on function app.whatsapp_chat_phone(uuid)
  from public, app_user, app_reader, readonly_reporter;
--> statement-breakpoint

--    app.whatsapp_customer_chat(): where the chat named is on a number out of use, the same
--    person's chat on the number in use comes before anybody else's. Every other line and rule
--    (the number in use, the opt-out, the consent) stays.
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
     order by (t.id = p_thread) desc, (t.wa_id = app.whatsapp_chat_phone(p_thread)) desc,
              t.last_inbound_at desc nulls last, t.id desc
     limit 1
       for update;
  else
    select * into v_thread from public.whatsapp_threads t
     where t.entity_id = p_entity and t.account_id = p_account and t.wa_id is not null
       and exists (select 1 from public.entity_channels ec where ec.id = t.channel_id and ec.is_active)
     order by (t.id = p_thread) desc, (t.wa_id = app.whatsapp_chat_phone(p_thread)) desc,
              t.last_inbound_at desc nulls last, t.id desc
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

--    app.visit_time_taken(project, visits, start): whether a visit of the project other than these
--    is confirmed for the same start.
create or replace function app.visit_time_taken(p_project uuid, p_slots uuid[], p_starts timestamptz)
  returns boolean
  language sql stable set search_path = '' as $$
  select exists (select 1 from public.schedule_slots s
                  where s.project_id = p_project and s.id <> all (p_slots)
                    and s.state = 'confirmed' and s.starts_at = p_starts)
$$;
--> statement-breakpoint
revoke execute on function app.visit_time_taken(uuid, uuid[], timestamptz)
  from public, app_user, app_reader, readonly_reporter;
--> statement-breakpoint

--    app.visits_told(project, visits): what each person of the customer was last really told of
--    each visit, a row for each visit and person: the start and the chat of the last booking or
--    reminder of theirs that WhatsApp took and has not reported as undelivered since. One row with
--    no start for a visit nobody was told of. `last_word`: the visit's latest of all. `thread_id`
--    is one chat for all the visits a person was told of, the one last used. `answer_waited` as it
--    was: WhatsApp has one of the visit's messages and its answer is not recorded yet.
drop function app.visits_told(uuid, uuid[]);
--> statement-breakpoint
create or replace function app.visits_told(p_project uuid, p_visits uuid[])
  returns table (visit_id uuid, told_at timestamptz, thread_id uuid, sent_at timestamptz,
                 last_word boolean, answer_waited boolean)
  language sql stable set search_path = '' as $$
  with said as materialized (
    select v.id as visit_id, s.id as send_id, s.visit_times[1] as told_at, s.thread_id,
           app.whatsapp_chat_phone(s.thread_id) as phone, m.status, m.send_attempted_at as sent_at
      from pg_catalog.unnest(p_visits) v(id)
      join public.whatsapp_milestone_sends s
        on s.milestone in ('visit_booked', 'visit_reminder') and s.subject_kind = 'project'
       and s.subject_id = p_project and s.occasion like v.id::text || '@%'
      join public.whatsapp_messages m on m.id = s.message_id and m.entity_id = s.entity_id
     where m.send_attempted_at is not null
  ), went as (
    select * from said w where w.told_at is not null and w.status in ('sent', 'delivered', 'read')
  ), told as (
    select distinct on (w.visit_id, w.phone) w.visit_id, w.phone, w.told_at, w.sent_at, w.send_id
      from went w order by w.visit_id, w.phone, w.sent_at desc, w.send_id desc
  ), chat as (
    select distinct on (w.phone) w.phone, w.thread_id
      from went w order by w.phone, w.sent_at desc, w.send_id desc
  )
  select v.id, t.told_at, c.thread_id, t.sent_at,
         pg_catalog.row_number() over (partition by v.id
                                       order by t.sent_at desc nulls last, t.send_id desc) = 1,
         exists (select 1 from said w
                  where w.visit_id = v.id and w.status = 'queued'
                    and w.sent_at > pg_catalog.now() - interval '2 minutes')
    from pg_catalog.unnest(p_visits) v(id)
    left join told t on t.visit_id = v.id
    left join chat c on c.phone = t.phone
$$;
--> statement-breakpoint
revoke execute on function app.visits_told(uuid, uuid[])
  from public, app_user, app_reader, readonly_reporter;
--> statement-breakpoint

--    app.visit_days_told(project, visits, chat): the start by which the person of the chat knows
--    each visit: the one they were last told; the visit's own when nobody was told any; none when
--    only somebody else was. With no chat named, the last start anybody was told, or its own.
create or replace function app.visit_days_told(p_project uuid, p_visits uuid[], p_thread uuid)
  returns table (visit_id uuid, starts_at timestamptz)
  language sql stable set search_path = '' as $$
  with told as materialized (select * from app.visits_told(p_project, p_visits))
  select v.id,
         case when p_thread is null then coalesce(l.told_at, v.starts_at)
              when p.told_at is not null then p.told_at
              when l.told_at is null then v.starts_at end
    from public.schedule_slots v
    left join told l on l.visit_id = v.id and l.last_word
    left join told p on p.visit_id = v.id
                    and app.whatsapp_chat_phone(p.thread_id) = app.whatsapp_chat_phone(p_thread)
   where v.id = any (p_visits) and v.project_id = p_project
$$;
--> statement-breakpoint
revoke execute on function app.visit_days_told(uuid, uuid[], uuid)
  from public, app_user, app_reader, readonly_reporter;
--> statement-breakpoint

--    app.visit_times_called_off(project, chat, times, visits): whether the person of the chat
--    knows already that nobody comes at any of these times, so a cancellation of these visits says
--    nothing new: a cancellation that names the time waits for them, or one went, no booking or
--    reminder for that time after it, and these visits were cancelled already when it went. A visit
--    confirmed for the time since makes that word untrue, whether or not they were told of it, so
--    its own cancellation is told.
drop function app.visit_times_called_off(uuid, uuid, timestamptz[]);
--> statement-breakpoint
create or replace function app.visit_times_called_off(p_project uuid, p_thread uuid,
                                                       p_times timestamptz[], p_visits uuid[])
  returns boolean
  language sql stable set search_path = '' as $$
  with said as (
    select s.milestone, s.visit_times, m.status, m.send_attempted_at as sent_at
      from public.whatsapp_milestone_sends s
      join public.whatsapp_messages m on m.id = s.message_id and m.entity_id = s.entity_id
     where s.milestone in ('visit_booked', 'visit_reminder', 'visit_cancelled')
       and s.subject_kind = 'project' and s.subject_id = p_project
       and app.whatsapp_chat_phone(s.thread_id) = app.whatsapp_chat_phone(p_thread)
       and (m.status in ('sent', 'delivered', 'read')
            or (m.status = 'queued'
                and (m.send_attempted_at is null
                     or m.send_attempted_at > pg_catalog.now() - interval '2 minutes'))))
  select not exists (
    select 1 from pg_catalog.unnest(p_times) t(at)
     where not exists (
       select 1 from said c
        where c.milestone = 'visit_cancelled' and t.at = any (c.visit_times)
          and (c.sent_at is null
               or (not exists (select 1 from said b
                                where b.milestone <> 'visit_cancelled' and b.status <> 'queued'
                                  and t.at = any (b.visit_times) and b.sent_at > c.sent_at)
                   and not exists (select 1 from public.schedule_slots v
                                    where v.id = any (p_visits) and v.project_id = p_project
                                      and v.updated_at > c.sent_at)))))
$$;
--> statement-breakpoint
revoke execute on function app.visit_times_called_off(uuid, uuid, timestamptz[], uuid[])
  from public, app_user, app_reader, readonly_reporter;
--> statement-breakpoint

--    app.visit_cancel_asked(occasion): the chat a cancellation was asked for, which its occasion
--    ends with; none for one asked for nobody, where the customer was told of no visit.
create or replace function app.visit_cancel_asked(p_occasion text) returns uuid
  language sql immutable set search_path = '' as $$
  select case when p_occasion ~ '#[0-9a-f-]{36}$'
              then pg_catalog.split_part(p_occasion, '#', 2)::uuid end
$$;
--> statement-breakpoint
revoke execute on function app.visit_cancel_asked(text)
  from public, app_user, app_reader, readonly_reporter;
--> statement-breakpoint

--    app.visit_message_state(message): a visit's message against the visits as they stand. `stands`:
--    what it says is so. A booking or a reminder while its visit is confirmed for the minute it
--    names; a cancellation while nobody else comes at a time it names and each time is still the
--    one its person was last told. `replaced`, of a cancellation: somebody comes at every time its
--    person knows of, so there is nothing to call off. No row for any other message. The last look
--    before a message is sent, the taking of it and the record of its refusal all ask here.
create or replace function app.visit_message_state(p_message uuid)
  returns table (stands boolean, replaced boolean)
  language sql stable set search_path = '' as $$
  select case when s.milestone <> 'visit_cancelled'
              then exists (select 1 from public.schedule_slots v
                            where v.id = k.visits[1] and v.project_id = s.subject_id
                              and v.state = 'confirmed'
                              and (s.visit_times is null
                                   or pg_catalog.date_trunc('minute', v.starts_at)
                                      = pg_catalog.date_trunc('minute', s.visit_times[1])))
              else d.known and not exists (select 1 from pg_catalog.unnest(s.visit_times) t(at)
                                            where app.visit_time_taken(s.subject_id, k.visits, t.at))
         end,
         s.milestone = 'visit_cancelled' and d.taken
    from public.whatsapp_milestone_sends s
   cross join lateral (
     select coalesce(s.visit_ids,
                     array[pg_catalog.split_part(s.occasion, '@', 1)::uuid]) as visits) k
    left join lateral (
      select pg_catalog.count(*) > 0
               and pg_catalog.bool_and(coalesce(x.starts_at = any (s.visit_times), false)) as known,
             coalesce(pg_catalog.bool_and(app.visit_time_taken(s.subject_id, k.visits, x.starts_at)),
                      false) as taken
        from app.visit_days_told(s.subject_id, k.visits, app.visit_cancel_asked(s.occasion)) x
    ) d on s.milestone = 'visit_cancelled'
   where s.message_id = p_message
     and s.milestone in ('visit_booked', 'visit_reminder', 'visit_cancelled')
$$;
--> statement-breakpoint
revoke execute on function app.visit_message_state(uuid)
  from public, app_user, app_reader, readonly_reporter;
--> statement-breakpoint

-- 3. The milestone queued once, by those rules. Of `visit_cancelled`: `p_visits`, the visits of the
--    act this message speaks of, each at the time the person of `p_thread` was told; one message to
--    a person for one act; nothing to another person in place of one of several who were told
--    (`p_this_person_only`); and nobody is called about a time somebody else comes for, whatever
--    the template. Every other line and the grants stay.
drop function app.whatsapp_queue_milestone(smallint, text, text, uuid, uuid, jsonb, uuid, uuid, timestamptz, text, timestamptz[]);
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
                       then app.visit_booked_occasion(p_subject_id, p_slot, v_starts, v_who)
                       else app.visit_milestone_occasion(p_milestone, p_slot, v_starts) end;
    if p_milestone = 'visit_cancelled' then
      v_times := array(select distinct t from pg_catalog.unnest(p_visit_times) t order by t);
      v_asked := coalesce(p_thread, (select t.thread_id from app.visits_told(p_subject_id, v_visits) t
                                      where t.last_word and t.told_at is not null
                                      order by t.sent_at desc limit 1));
      v_occasion := v_occasion || coalesce('#' || v_asked::text, '');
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
              or exists (select 1 from app.visit_days_told(p_subject_id, v_visits, v_asked) d
                          where d.starts_at is null or d.starts_at <> all (v_times))))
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
    from app.whatsapp_customer_chat(p_entity, v_account, coalesce(v_asked, p_thread), true) r;
  if p_milestone = 'visit_cancelled' and p_this_person_only
     and app.whatsapp_chat_phone(v_thread) is distinct from app.whatsapp_chat_phone(v_asked) then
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
     and (exists (select 1 from public.whatsapp_milestone_sends s
                   where s.milestone = 'visit_cancelled' and s.subject_kind = 'project'
                     and s.subject_id = p_subject_id and s.occasion like p_slot::text || '@%'
                     and s.outcome = 'queued'
                     and (v_asked is null
                          or app.whatsapp_chat_phone(s.thread_id) = app.whatsapp_chat_phone(v_thread)))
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
revoke execute on function app.whatsapp_queue_milestone(smallint, text, text, uuid, uuid, jsonb, uuid, uuid, timestamptz, text, timestamptz[], uuid[], boolean) from public, readonly_reporter;
--> statement-breakpoint
grant execute on function app.whatsapp_queue_milestone(smallint, text, text, uuid, uuid, jsonb, uuid, uuid, timestamptz, text, timestamptz[], uuid[], boolean) to app_user;
--> statement-breakpoint

--    app.visit_messages_told(company, project, visits): the same for the visit worker, before it
--    writes a cancellation's words: a row for each visit and person told of it, one for a visit
--    nobody was told of, and the times the act's own cancellations name for that person once they
--    are queued (`called_off`). No row for a project that is not the company's, nor for a visit that
--    is not the project's. The latest told first.
drop function app.visit_messages_told(smallint, uuid, uuid[]);
--> statement-breakpoint
create or replace function app.visit_messages_told(p_entity smallint, p_project uuid, p_visits uuid[])
  returns table (visit_id uuid, told_at timestamptz, thread_id uuid, last_word boolean,
                 answer_waited boolean, called_off timestamptz[])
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
             where s.milestone = 'visit_cancelled' and s.subject_kind = 'project'
               and s.subject_id = p_project and s.outcome = 'queued'
               and t.visit_id = any (s.visit_ids)
               and (t.thread_id is null
                    or app.whatsapp_chat_phone(coalesce(app.visit_cancel_asked(s.occasion), s.thread_id))
                       = app.whatsapp_chat_phone(t.thread_id)))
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

-- 4. What the messaging worker reads of a message as it sends it, with whether a visit's message
--    still says what is so (`visit_stands`), whether there is nothing left for a cancellation to
--    call off (`visit_replaced`), and, of a booking or a reminder reported as not delivered, the
--    cancellation that then named the wrong day (`miscalled_slot_id`, `miscalled_by`).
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
    miscalled_by uuid
  )
  language plpgsql stable security definer set search_path = '' as $$
begin
  if app.user_id() is null or not app.has_perm('messaging.process:entity') then
    raise exception 'messaging.process is required' using errcode = '42501';
  end if;
  return query
    select s.milestone, s.subject_kind, s.subject_id, wt.purpose, f.bucket, f.key, f.name, f.status,
           s.requested_by, wt.header, v.id, v.state, v.starts_at, coalesce(e.display_name, c.name),
           k.replaced, s.visit_times[1], k.stands, w.slot_id, w.cancelled_by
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
     where m.id = p_message and m.direction = 'outbound'
       and m.entity_id = any (coalesce(app.entity_ids(), '{}'::int[]));
end
$$;
--> statement-breakpoint
revoke execute on function app.whatsapp_send_extras(uuid) from public, readonly_reporter;
--> statement-breakpoint
grant execute on function app.whatsapp_send_extras(uuid) to app_user, app_reader;
--> statement-breakpoint

-- 5. A message to a customer on a number the company put out of use is refused, whichever command
--    queued it.

--    app.whatsapp_send_facts(): whether the chat's number is in use, apart from whether the company
--    entered how WhatsApp names it (`phone_number_id`). Every other line and the grants stay.
drop function app.whatsapp_send_facts(uuid);
--> statement-breakpoint
create or replace function app.whatsapp_send_facts(p_message uuid)
  returns table (
    message_id uuid,
    created_at timestamptz,
    entity_id smallint,
    thread_id uuid,
    kind text,
    status text,
    send_attempted boolean,
    template_name text,
    template_params jsonb,
    body_masked text,
    file_id uuid,
    wa_id text,
    phone_number_id text,
    window_open_until timestamptz,
    opted_out boolean,
    confirmation boolean,
    template_category text,
    template_status text,
    sent_last_hour int,
    number_in_use boolean
  )
  language plpgsql stable security definer set search_path = '' as $$
begin
  if app.user_id() is null or not app.has_perm('messaging.process:entity') then
    raise exception 'messaging.process is required' using errcode = '42501';
  end if;
  return query
    select m.id, m.created_at, m.entity_id, m.thread_id, m.kind, m.status,
           m.send_attempted_at is not null, m.template_name, m.template_params, m.body_masked,
           m.file_id, t.wa_id,
           (select ec.provider_ref from public.entity_channels ec
             where ec.id = t.channel_id and ec.is_active),
           t.window_open_until,
           app.whatsapp_number_opted_out('+' || t.wa_id, t.opted_out_at),
           (m.kind = 'system' and t.opted_out_at is not null and m.created_at >= t.opted_out_at),
           wt.category, wt.status,
           (select pg_catalog.count(*)::int from public.whatsapp_messages s
             where s.thread_id = t.id and s.direction = 'outbound'
               and s.created_at > pg_catalog.now() - interval '2 hours'
               and s.send_attempted_at > pg_catalog.now() - interval '1 hour'),
           exists (select 1 from public.entity_channels ec where ec.id = t.channel_id and ec.is_active)
      from public.whatsapp_messages m
      join public.whatsapp_threads t on t.id = m.thread_id
      left join public.whatsapp_templates wt
        on wt.entity_id = m.entity_id and wt.name = m.template_name and wt.language = 'en'
     where m.id = p_message and m.direction = 'outbound'
       and m.entity_id = any (coalesce(app.entity_ids(), '{}'::int[]));
end
$$;
--> statement-breakpoint
revoke execute on function app.whatsapp_send_facts(uuid) from public, readonly_reporter;
--> statement-breakpoint
grant execute on function app.whatsapp_send_facts(uuid) to app_user, app_reader;
--> statement-breakpoint

--    app.whatsapp_claim_send(message): the worker takes a queued message to send it, once. Asked
--    again as it is taken, with the number and the visits held so neither changes under it: the
--    number is in use, the customer has not opted out, and a visit's message still stands. A message
--    that is not taken stays as it is, and the worker looks again to say why. The time is the
--    moment it was taken, after everything it was checked against.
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

--    app.whatsapp_record_send(): a refusal that is true no more is not recorded (`changed` false):
--    of a number that is in use again, or of a cancellation that stands again. Every other line and
--    the grants stay.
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
  if p_refusal = 'visit_changed'
     and exists (select 1 from public.whatsapp_milestone_sends s
                  cross join lateral app.visit_message_state(p_message) k
                  where s.message_id = p_message and s.milestone = 'visit_cancelled' and k.stands) then
    return query select v_thread, v_status, false;
    return;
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

--    app.whatsapp_waiting_out_of_use(company, after, limit): the messages of the company that wait
--    to be sent on a number it put out of use, by id after the one named: none was handed to
--    WhatsApp, and none can be. The company's queued messages by `whatsapp_messages_queued_idx`.
create or replace function app.whatsapp_waiting_out_of_use(p_entity smallint, p_after uuid,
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
      join public.whatsapp_threads t on t.id = m.thread_id
      join public.entity_channels ec on ec.id = t.channel_id
     where m.entity_id = p_entity and m.status = 'queued' and m.direction = 'outbound'
       and m.send_attempted_at is null and not ec.is_active
       and (p_after is null or m.id > p_after)
     order by m.id
     limit least(p_limit, 500);
end
$$;
--> statement-breakpoint
revoke execute on function app.whatsapp_waiting_out_of_use(smallint, uuid, integer) from public, readonly_reporter;
--> statement-breakpoint
grant execute on function app.whatsapp_waiting_out_of_use(smallint, uuid, integer) to app_user, app_reader;
--> statement-breakpoint

-- 6. app.visit_cancel_check(company, project, visit): the plan the visit worker would follow now, in
--    one word: `time_taken` when another visit of the project is confirmed for each time the
--    customer knows, so nothing is sent; `queued_in_part` when of several people who were told some
--    can be told and some cannot; and the rest as before. Who may ask, and that it answers nothing
--    else of the customer, stay, as do the grants.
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
  -- A message for each person told of a visit still ahead, the last one told first; a visit nobody
  -- was told of goes with that one, or alone to the customer's latest chat.
  with visit as (
    select t.thread_id, t.sent_at, coalesce(t.told_at, s.starts_at) as at
      from app.visits_told(p_project, v_visits) t
      join public.schedule_slots s on s.id = t.visit_id
  ), ahead as (
    select coalesce(v.thread_id, (select l.thread_id from visit l
                                   where l.at > pg_catalog.now() and l.thread_id is not null
                                   order by l.sent_at desc limit 1)) as chat,
           v.sent_at, v.at
      from visit v where v.at > pg_catalog.now()
  ), person as (
    select a.chat, pg_catalog.max(a.sent_at) as sent_at,
           pg_catalog.bool_or(app.visit_time_taken(p_project, v_visits, a.at)) as taken
      from ahead a group by a.chat)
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
    select case when v_people > 1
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
drop function app.visit_time_taken(uuid, uuid, timestamptz);
--> statement-breakpoint

-- 7. A payment reminder and the papers asked for go on the chat every other message to a customer
--    does (app.whatsapp_customer_chat()): never one on a number out of use, and `no_chat` where
--    there is no other. The rules of who may be written to stay: the opt-out and the consent are the
--    same for a reminder, and the papers go on asking for a service or a promotional consent that
--    was given by now. Every other line and the grants stay.
create or replace function app.payment_reminder_queue(
  p_milestone uuid,
  p_today date,
  p_steps smallint[],
  p_values jsonb,
  p_upi_link text
) returns table (outcome text, message_id uuid, thread_id uuid, days_after_due smallint)
  language plpgsql volatile security definer set search_path = '' as $$
declare
  v_actor uuid := app.user_id();
  v_m public.payment_milestones;
  v_order public.sales_orders;
  v_step smallint;
  v_template_id uuid;
  v_active boolean;
  v_template public.whatsapp_templates;
  v_upi text;
  v_with_upi boolean;
  v_params jsonb;
  v_reach text;
  v_thread uuid;
  v_message uuid := app.uuid_v7();
  v_recorded uuid;
begin
  if v_actor is null or not app.has_perm('finance.reminders.process:all') then
    raise exception 'finance.reminders.process is required' using errcode = '42501';
  end if;
  if p_steps is null or pg_catalog.cardinality(p_steps) = 0 or p_today is null then
    raise exception 'the day and the steps are required' using errcode = 'check_violation';
  end if;
  if p_values is null or pg_catalog.jsonb_typeof(p_values) <> 'array' then
    raise exception 'the reminder takes its values as a list' using errcode = 'check_violation';
  end if;
  select * into v_m from public.payment_milestones m
   where m.id = p_milestone and m.entity_id = any (coalesce(app.entity_ids(), '{}'::int[]))
     for update;
  if v_m.id is null then
    raise exception 'the milestone is outside the request' using errcode = '42501';
  end if;
  select * into v_order from public.sales_orders so
   where so.id = v_m.sales_order_id and so.entity_id = v_m.entity_id;
  v_step := app.payment_reminder_step(v_m.due_on, p_today, p_steps);
  if v_m.state not in ('due', 'part_paid') or v_m.due_on is null or v_order.state = 'cancelled'
     or v_m.amount - v_m.paid_amount <= 0 or v_step is null then
    return query select 'not_due'::text, null::uuid, null::uuid, null::smallint;
    return;
  end if;
  if exists (select 1 from public.payment_reminders r
              where r.payment_milestone_id = v_m.id
                and (r.reminded_on = p_today or r.days_after_due >= v_step)) then
    return query select 'already'::text, null::uuid, null::uuid, v_step;
    return;
  end if;
  if exists (select 1 from public.payment_reminders r
              where r.account_id = v_order.account_id and r.reminded_on = p_today) then
    return query select 'customer_today'::text, null::uuid, null::uuid, v_step;
    return;
  end if;
  if app.payment_milestone_loan_held(v_m.sales_order_id, v_m.loan_gate) then
    return query select 'loan_held'::text, null::uuid, null::uuid, v_step;
    return;
  end if;
  select wm.template_id, wm.is_active into v_template_id, v_active
    from public.whatsapp_milestones wm
   where wm.entity_id = v_m.entity_id and wm.milestone = 'payment_due';
  if v_template_id is null or not v_active then
    return query select 'not_mapped'::text, null::uuid, null::uuid, v_step;
    return;
  end if;
  select * into v_template from public.whatsapp_templates wt
   where wt.id = v_template_id and wt.entity_id = v_m.entity_id;
  if v_template.status <> 'approved' then
    return query select 'template_waiting'::text, null::uuid, null::uuid, v_step;
    return;
  end if;
  v_with_upi := v_template.header = 'image';
  if v_with_upi then
    select e.upi_id into v_upi from public.entities e where e.id = v_m.entity_id;
    if v_upi is null or p_upi_link is null then
      return query select 'no_upi'::text, null::uuid, null::uuid, v_step;
      return;
    end if;
    if not pg_catalog.starts_with(p_upi_link, 'upi://pay?pa=' || v_upi || '&') then
      raise exception 'the link pays another UPI id' using errcode = 'check_violation';
    end if;
    v_params := p_values || pg_catalog.jsonb_build_array(p_upi_link);
  else
    v_params := p_values;
  end if;
  if pg_catalog.jsonb_array_length(v_params) <> pg_catalog.jsonb_array_length(v_template.params) then
    raise exception 'the reminder takes as many values as its template' using errcode = 'check_violation';
  end if;
  select r.outcome, r.thread_id into v_reach, v_thread
    from app.whatsapp_customer_chat(v_m.entity_id, v_order.account_id, null, true) r;
  if v_reach <> 'queued' then
    return query select v_reach, null::uuid, v_thread, v_step;
    return;
  end if;
  insert into public.payment_reminders (id, entity_id, payment_milestone_id, sales_order_id,
                                        account_id, days_after_due, reminded_on, amount_due,
                                        with_upi, thread_id, message_id, created_by)
  values (app.uuid_v7(), v_m.entity_id, v_m.id, v_m.sales_order_id, v_order.account_id, v_step,
          p_today, v_m.amount - v_m.paid_amount, v_with_upi, v_thread, v_message, v_actor)
  on conflict do nothing
  returning id into v_recorded;
  if v_recorded is null then
    return query select 'customer_today'::text, null::uuid, null::uuid, v_step;
    return;
  end if;
  insert into public.whatsapp_messages (id, entity_id, thread_id, direction, kind, template_name,
                                        template_params, status, sent_by, created_at)
  values (v_message, v_m.entity_id, v_thread, 'outbound', 'template', v_template.name,
          v_params, 'queued', v_actor, pg_catalog.now());
  return query select 'queued'::text, v_message, v_thread, v_step;
end
$$;
--> statement-breakpoint
create or replace function app.documents_request_route(p_entity smallint, p_account uuid)
  returns table (outcome text, thread_id uuid, template_name text)
  language plpgsql stable security definer set search_path = '' as $$
declare
  v_template public.whatsapp_templates;
  v_reach text;
  v_thread uuid;
begin
  select * into v_template from public.whatsapp_templates wt
   where wt.entity_id = p_entity and wt.purpose = 'documents_requested' and wt.language = 'en';
  if v_template.id is null then
    return query select 'no_template'::text, null::uuid, null::text;
    return;
  end if;
  if v_template.status <> 'approved' then
    return query select 'template_not_approved'::text, null::uuid, null::text;
    return;
  end if;
  select r.outcome, r.thread_id into v_reach, v_thread
    from app.whatsapp_customer_chat(p_entity, p_account, null, false) r;
  if v_reach <> 'queued' then
    return query select v_reach, null::uuid, null::text;
    return;
  end if;
  if not exists (select 1 from public.contact_phones cp
                   join public.account_contacts ac on ac.contact_id = cp.contact_id
                   join public.consents g on g.contact_id = cp.contact_id
                  where cp.e164 = '+' || app.whatsapp_chat_phone(v_thread) and ac.account_id = p_account
                    and g.channel = 'whatsapp' and g.purpose in ('service', 'promotional')
                    and g.withdrawn_at is null and g.given_at <= pg_catalog.now()) then
    return query select 'no_consent'::text, null::uuid, null::text;
    return;
  end if;
  return query select 'queued'::text, v_thread, v_template.name;
end
$$;
