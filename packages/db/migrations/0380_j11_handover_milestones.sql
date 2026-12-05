-- J11 handover (docs/runs/phase4/j11-handover-cmc.md, points 6 and 7): the CMC reminders' notices
-- and the `installed` and `handover_kit` WhatsApp milestones. Each function redefined here is its
-- latest definition on `main` (J9's re-check) with only the lines named changed.

-- 1. The two notice kinds the generated migration added, checked against the rows there are.
alter table notifications validate constraint notifications_type_check;
--> statement-breakpoint
alter table notification_preferences validate constraint notification_preferences_type_check;
--> statement-breakpoint

-- 2. A milestone's subject: a project's `installed` and `handover_kit` name no visit, and are about
--    the project's order (its number); `installed` answers the project's done `install` step, so
--    the worker sends it for that step's completion only.
drop function if exists app.whatsapp_milestone_subject(smallint, text, text, uuid, uuid, uuid);
--> statement-breakpoint
create or replace function app.whatsapp_milestone_subject(
  p_entity smallint, p_milestone text, p_subject_kind text, p_subject_id uuid, p_thread uuid,
  p_slot uuid default null
) returns table (
    account_id uuid,
    ref text,
    grand_total numeric,
    valid_until timestamptz,
    subject_state text,
    thread_id uuid,
    already_sent boolean,
    detail_ref text,
    visit_starts_at timestamptz,
    visit_with text,
    visit_who text,
    install_step uuid
  )
  language plpgsql stable security definer set search_path = '' as $$
declare
  v_account uuid;
  v_ref text;
  v_total numeric;
  v_valid timestamptz;
  v_state text;
  v_detail text;
  v_starts timestamptz;
  v_with text;
  v_who text;
  v_step uuid;
  v_occasion text := '';
begin
  if app.user_id() is null or not app.has_perm('messaging.process:entity') then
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
  if p_subject_kind = 'quote' then
    select q.account_id, q.quote_no, q.grand_total, q.valid_until, q.state
      into v_account, v_ref, v_total, v_valid, v_state
      from public.quotes q where q.id = p_subject_id and q.entity_id = p_entity;
  elsif p_subject_kind = 'sales_order' then
    select so.account_id, so.so_no, so.grand_total, null::timestamptz, so.state
      into v_account, v_ref, v_total, v_valid, v_state
      from public.sales_orders so where so.id = p_subject_id and so.entity_id = p_entity;
  elsif p_subject_kind = 'dispatch' then
    select so.account_id, so.so_no, null::numeric, null::timestamptz, d.state, c.challan_no
      into v_account, v_ref, v_total, v_valid, v_state, v_detail
      from public.dispatches d
      join public.sales_orders so on so.id = d.sales_order_id
      left join public.delivery_challans c on c.dispatch_id = d.id
     where d.id = p_subject_id and d.entity_id = p_entity and d.kind = 'delivery';
  elsif p_subject_kind = 'project' and p_slot is null then
    -- J11: the installation and the handover kit, once per project, about its order.
    select p.account_id, so.so_no, p.state,
           (select m.id from public.project_milestones m
             where m.project_id = p.id and m.entity_id = p.entity_id and m.key = 'install'
               and m.state = 'done')
      into v_account, v_ref, v_state, v_step
      from public.projects p
      join public.sales_orders so on so.id = p.sales_order_id and so.entity_id = p.entity_id
     where p.id = p_subject_id and p.entity_id = p_entity;
  elsif p_subject_kind = 'project' then
    select p.account_id, p.project_no, s.state, s.starts_at, coalesce(e.display_name, c.name),
           coalesce('e:' || s.engineer_id::text, 'c:' || s.crew_id::text)
      into v_account, v_ref, v_state, v_starts, v_with, v_who
      from public.projects p
      join public.schedule_slots s on s.project_id = p.id and s.entity_id = p.entity_id
      left join public.principals e on e.id = s.engineer_id
      left join public.crews c on c.id = s.crew_id
     where p.id = p_subject_id and p.entity_id = p_entity and s.id = p_slot;
    v_occasion := case when p_milestone = 'visit_booked'
                       then app.visit_booked_occasion(p_subject_id, p_slot, v_starts, v_who)
                       else app.visit_milestone_occasion(p_milestone, p_slot, v_starts) end;
  else
    raise exception 'a milestone is of a quote, an order, a dispatch or a project' using errcode = 'check_violation';
  end if;
  if v_account is null then
    return;
  end if;
  return query
    select v_account, v_ref, v_total, v_valid, v_state,
           (select t.id from public.whatsapp_threads t
             where t.entity_id = p_entity and t.account_id = v_account and t.wa_id is not null
             order by (t.id = p_thread) desc, t.last_inbound_at desc nulls last, t.id desc
             limit 1),
           v_occasion is null
           or exists (select 1 from public.whatsapp_milestone_sends s
                       where s.milestone = p_milestone and s.subject_kind = p_subject_kind
                         and s.subject_id = p_subject_id and s.occasion = v_occasion),
           v_detail, v_starts, v_with, v_who, v_step;
end
$$;
--> statement-breakpoint
revoke execute on function app.whatsapp_milestone_subject(smallint, text, text, uuid, uuid, uuid) from public, readonly_reporter;
--> statement-breakpoint
grant execute on function app.whatsapp_milestone_subject(smallint, text, text, uuid, uuid, uuid) to app_user, app_reader;
--> statement-breakpoint

-- 3. The milestone queued once: a project subject with no visit for `installed` (not cancelled,
--    its install step done or its PM Surya Ghar stage past the installation) and `handover_kit`
--    (its handover's kit ready), once per project; the kit is the message's file.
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
  p_visit_who text default null
) returns table (outcome text, message_id uuid, thread_id uuid)
  language plpgsql volatile security definer set search_path = '' as $$
declare
  v_actor uuid := app.user_id();
  v_template_id uuid;
  v_active boolean;
  v_template public.whatsapp_templates;
  v_account uuid;
  v_state text;
  v_file uuid;
  v_project_state text;
  v_starts timestamptz;
  v_who text;
  v_occasion text := '';
  v_thread public.whatsapp_threads;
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
  select m.template_id, m.is_active into v_template_id, v_active
    from public.whatsapp_milestones m
   where m.entity_id = p_entity and m.milestone = p_milestone;
  if v_template_id is null or not v_active then
    return query select 'not_mapped'::text, null::uuid, null::uuid;
    return;
  end if;
  select * into v_template from public.whatsapp_templates wt
   where wt.id = v_template_id and wt.entity_id = p_entity;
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
     or (p_milestone = 'installed'
         and (p_subject_kind <> 'project' or p_slot is not null
              or v_project_state = 'cancelled' or v_state is distinct from 'installed'))
     or (p_milestone = 'handover_kit'
         and (p_subject_kind <> 'project' or p_slot is not null or v_file is null))
     or p_milestone not in ('quote_sent', 'order_confirmed', 'dispatched', 'visit_booked',
                             'visit_reminder', 'installed', 'handover_kit') then
    return query select 'not_due'::text, null::uuid, null::uuid;
    return;
  end if;
  if v_occasion is null
     or exists (select 1 from public.whatsapp_milestone_sends s
                 where s.milestone = p_milestone and s.subject_kind = p_subject_kind
                   and s.subject_id = p_subject_id and s.occasion = v_occasion) then
    return query select 'already'::text, null::uuid, null::uuid;
    return;
  end if;
  if v_template.status <> 'approved' then
    insert into public.whatsapp_milestone_sends (id, entity_id, milestone, subject_kind, subject_id,
                                                 occasion, outcome, requested_by, created_by)
    values (v_send, p_entity, p_milestone, p_subject_kind, p_subject_id, v_occasion, 'held',
            p_requested_by, v_actor)
    on conflict on constraint whatsapp_milestone_sends_subject_unique do nothing
    returning id into v_recorded;
    return query select case when v_recorded is null then 'already' else 'held' end,
                        null::uuid, null::uuid;
    return;
  end if;
  if p_params is null or pg_catalog.jsonb_typeof(p_params) <> 'array'
     or pg_catalog.jsonb_array_length(p_params) <> pg_catalog.jsonb_array_length(v_template.params) then
    raise exception 'the milestone takes as many values as its template' using errcode = 'check_violation';
  end if;
  select * into v_thread from public.whatsapp_threads t
   where t.entity_id = p_entity and t.account_id = v_account and t.wa_id is not null
   order by (t.id = p_thread) desc, t.last_inbound_at desc nulls last, t.id desc
   limit 1
     for update;
  if v_thread.id is null then
    return query select 'no_chat'::text, null::uuid, null::uuid;
    return;
  end if;
  if app.whatsapp_number_opted_out('+' || v_thread.wa_id, v_thread.opted_out_at) then
    return query select 'opted_out'::text, null::uuid, v_thread.id;
    return;
  end if;
  if not exists (select 1 from public.contact_phones cp
                   join public.account_contacts ac on ac.contact_id = cp.contact_id
                   join public.consents g on g.contact_id = cp.contact_id
                  where cp.e164 = '+' || v_thread.wa_id and ac.account_id = v_account
                    and g.channel = 'whatsapp' and g.withdrawn_at is null) then
    return query select 'no_consent'::text, null::uuid, v_thread.id;
    return;
  end if;
  insert into public.whatsapp_milestone_sends (id, entity_id, milestone, subject_kind, subject_id,
                                               occasion, thread_id, message_id, outcome,
                                               requested_by, created_by)
  values (v_send, p_entity, p_milestone, p_subject_kind, p_subject_id, v_occasion, v_thread.id,
          v_message, 'queued', p_requested_by, v_actor)
  on conflict on constraint whatsapp_milestone_sends_subject_unique do nothing
  returning id into v_recorded;
  if v_recorded is null then
    return query select 'already'::text, null::uuid, null::uuid;
    return;
  end if;
  insert into public.whatsapp_messages (id, entity_id, thread_id, direction, kind, template_name,
                                        template_params, file_id, status, sent_by, created_at)
  values (v_message, p_entity, v_thread.id, 'outbound', 'template', v_template.name, p_params,
          case when p_subject_kind = 'quote' or p_milestone = 'handover_kit' then v_file end,
          'queued', v_actor, pg_catalog.now());
  return query select 'queued'::text, v_message, v_thread.id;
end
$$;
--> statement-breakpoint
revoke execute on function app.whatsapp_queue_milestone(smallint, text, text, uuid, uuid, jsonb, uuid, uuid, timestamptz, text) from public, readonly_reporter;
--> statement-breakpoint
grant execute on function app.whatsapp_queue_milestone(smallint, text, text, uuid, uuid, jsonb, uuid, uuid, timestamptz, text) to app_user;
--> statement-breakpoint

-- 4. app.project_milestone_sends(project): what came of a project's `installed` and `handover_kit`
--    milestones, for the project's readers (the Handover tab): the record (queued or held) and the
--    queued message's status; nothing for a milestone never recorded. The sends table is the
--    platform's own and stays closed to people.
create or replace function app.project_milestone_sends(p_project uuid)
  returns table (milestone text, outcome text, message_status text, recorded_at timestamptz)
  language plpgsql stable security definer set search_path = '' as $$
#variable_conflict use_column
begin
  if app.user_id() is null or not app.has_perm('projects.read:own') then
    raise exception 'projects.read is required' using errcode = '42501';
  end if;
  return query
    select s.milestone, s.outcome, m.status, s.created_at
      from public.projects p
      join public.whatsapp_milestone_sends s
        on s.subject_kind = 'project' and s.subject_id = p.id and s.entity_id = p.entity_id
       and s.milestone in ('installed', 'handover_kit') and s.occasion = ''
      left join public.whatsapp_messages m on m.id = s.message_id and m.entity_id = s.entity_id
     where p.id = p_project
       and p.entity_id = any (coalesce(app.entity_ids(), '{}'::int[]))
       and (app.has_perm('projects.read:entity') or app.project_is_mine(p.id))
     order by s.milestone;
end
$$;
--> statement-breakpoint
revoke execute on function app.project_milestone_sends(uuid) from public, readonly_reporter;
--> statement-breakpoint
grant execute on function app.project_milestone_sends(uuid) to app_user, app_reader;
--> statement-breakpoint

-- 5. app.notice_cmc_people(company, cmc): who a CMC reminder is for (the notify worker,
--    notifications.send): every active General Manager of the CMC's company, or, in a company with
--    none, its Executives; with the project's customer for the notice's link. Ids only.
create or replace function app.notice_cmc_people(p_entity smallint, p_cmc uuid)
  returns table (user_id uuid, account_id uuid, project_id uuid)
  language plpgsql stable security definer set search_path = '' as $$
#variable_conflict use_column
declare
  v_account uuid;
  v_project uuid;
begin
  perform app.require_notice_sender(p_entity);
  select p.account_id, p.id into v_account, v_project
    from public.cmc_register c
    join public.projects p on p.id = c.project_id and p.entity_id = c.entity_id
   where c.id = p_cmc and c.entity_id = p_entity;
  if v_account is null then
    return;
  end if;
  return query
    with people as (
      select distinct uer.user_id as uid, r.key as role_key
        from public.user_entity_roles uer
        join public.roles r on r.id = uer.role_id
       where uer.entity_id = p_entity
         and r.key in ('general_manager', 'executive')
         and app.notice_recipient_ok(uer.user_id, p_entity))
    select distinct x.uid, v_account, v_project
      from people x
     where x.role_key = 'general_manager'
        or (x.role_key = 'executive'
            and not exists (select 1 from people g where g.role_key = 'general_manager'))
     order by x.uid;
end
$$;
--> statement-breakpoint
revoke execute on function app.notice_cmc_people(smallint, uuid) from public, app_reader, readonly_reporter, auth_service, outbox_publisher;
--> statement-breakpoint
grant execute on function app.notice_cmc_people(smallint, uuid) to app_user;
