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
--    customer agreed to WhatsApp (`no_consent`). `queued` when a message may go. `p_lock` holds the
--    chat for the message about to be queued.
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
     order by (t.id = p_thread) desc, t.last_inbound_at desc nulls last, t.id desc
     limit 1
       for update;
  else
    select * into v_thread from public.whatsapp_threads t
     where t.entity_id = p_entity and t.account_id = p_account and t.wa_id is not null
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

-- 3. The milestone queued once, by those rules, and `visit_cancelled`: due for the visit cancelled
--    while it was still to come, at the time the message says, whatever became of its project,
--    unless somebody comes at that time after all. Every other line and its grants stay.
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
  p_visit_who text default null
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
              or v_state <> 'cancelled' or v_starts <= pg_catalog.now()
              or p_visit_at is null or v_starts <> p_visit_at
              or app.visit_time_taken(p_subject_id, p_slot, v_starts)))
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
  insert into public.whatsapp_milestone_sends (id, entity_id, milestone, subject_kind, subject_id,
                                               occasion, thread_id, message_id, outcome,
                                               requested_by, created_by)
  values (v_send, p_entity, p_milestone, p_subject_kind, p_subject_id, v_occasion, v_thread,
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

-- 4. What the messaging worker reads of a message as it sends it, with the visit a visit's
--    milestone is about, as it stands now, so a message no longer true is not sent.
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
    visit_replaced boolean
  )
  language plpgsql stable security definer set search_path = '' as $$
begin
  if app.user_id() is null or not app.has_perm('messaging.process:entity') then
    raise exception 'messaging.process is required' using errcode = '42501';
  end if;
  return query
    select s.milestone, s.subject_kind, s.subject_id, wt.purpose, f.bucket, f.key, f.name, f.status,
           s.requested_by, wt.header, v.id, v.state, v.starts_at, coalesce(e.display_name, c.name),
           app.visit_time_taken(v.project_id, v.id, v.starts_at)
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

-- 5. app.visit_cancel_check(company, project): whether the customer of a project's cancelled visit
--    would be told on WhatsApp now, for the person about to cancel one: `queued`, or why not
--    (`not_mapped`, `held`, `no_chat`, `opted_out`, `no_consent`), and nothing else of the customer.
--    For a person who schedules the company's visits or runs its projects; null for a project
--    outside the request's companies.
create or replace function app.visit_cancel_check(p_entity smallint, p_project uuid) returns text
  language plpgsql stable security definer set search_path = '' as $$
declare
  v_account uuid;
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
  select * into v_template from app.whatsapp_milestone_template(p_entity, 'visit_cancelled');
  if v_template.id is null then
    return 'not_mapped';
  end if;
  if v_template.status <> 'approved' then
    return 'held';
  end if;
  select r.outcome into v_outcome from app.whatsapp_customer_chat(p_entity, v_account, null, false) r;
  return v_outcome;
end
$$;
--> statement-breakpoint
revoke execute on function app.visit_cancel_check(smallint, uuid) from public, readonly_reporter;
--> statement-breakpoint
grant execute on function app.visit_cancel_check(smallint, uuid) to app_user, app_reader;
