-- J9 review fixes (docs/runs/phase4/j9-visit-booking.md, Review of 30-11-2026). Every function
-- redefined here is its latest definition (0318) with only the lines named changed.
-- 1. A visit offer is bound to the assistant's reply that carries its times (`action_id`), and a
--    time is picked only once that very draft was sent to the customer, not failed, its words
--    still naming the picked time: an unrelated message no longer counts, and in Shadow, where no
--    draft is sent, nothing can be picked.
-- 2. `visit_booked` is decided against what the customer was last told of the visit: its start and
--    who comes (`app.visit_booked_occasion()`), so a move back to an earlier time, or another
--    engineer or crew at the same time, is told again.
-- 3. A pick locks every time of its offer, beside the partial unique index of 0319.
-- 7. The busy times the Concierge's slot finder reads give each visit's distance from the
--    project's own site, never another customer's coordinates.

-- 7. app.visit_offer_busy(): 0318's, with `distance_km` in place of `lat` and `lng`.
drop function if exists app.visit_offer_busy(uuid, timestamptz, timestamptz);
--> statement-breakpoint
create or replace function app.visit_offer_busy(p_project uuid, p_from timestamptz,
                                                p_to timestamptz)
  returns table (person_id uuid, kind text, item_id uuid, starts_at timestamptz,
                 ends_at timestamptz, distance_km double precision)
  language plpgsql stable security definer set search_path = '' as $$
declare
  v_entities int[] := coalesce(app.entity_ids(), '{}'::int[]);
  v_entity smallint;
  v_lat double precision;
  v_lng double precision;
begin
  if app.user_id() is null or not app.has_perm('projects.visit.propose:own') then
    raise exception 'projects.visit.propose is required' using errcode = '42501';
  end if;
  if p_from is null or p_to is null or p_to <= p_from or p_to - p_from > interval '15 days' then
    raise exception 'at most 15 days' using errcode = '22023';
  end if;
  select p.entity_id, cs.lat::double precision, cs.lng::double precision
    into v_entity, v_lat, v_lng
    from app.agent_thread_binding() b
    join public.projects p on p.entity_id = b.entity_id and p.account_id = b.account_id
    left join public.customer_sites cs on cs.id = p.site_id
   where p.id = p_project and p.state = 'active' and b.account_id is not null;
  if v_entity is null then
    raise exception 'the project is not the chat''s customer''s' using errcode = '42501';
  end if;
  return query
    with people as (
      select distinct r.user_id as id
        from public.user_entity_roles r
        join public.roles ro on ro.id = r.role_id
       where r.entity_id = v_entity and ro.key = 'field_engineer'
       limit 200
    ), slots as (
      select pp.id as person, s.id, s.entity_id, s.starts_at, s.ends_at, s.project_id
        from people pp
        join public.schedule_slots s on s.engineer_id = pp.id
       where s.engineer_id is not null and s.state <> 'cancelled'
         and s.starts_at >= p_from - interval '12 hours' and s.starts_at < p_to
         and s.ends_at > p_from
      union all
      select pp.id, s.id, s.entity_id, s.starts_at, s.ends_at, s.project_id
        from people pp
        join public.crew_members cm on cm.person_id = pp.id
        join public.schedule_slots s on s.crew_id = cm.crew_id
       where s.crew_id is not null and s.state <> 'cancelled'
         and s.starts_at >= p_from - interval '12 hours' and s.starts_at < p_to
         and s.ends_at > p_from
    )
    select pp.id, 'engineer'::text, null::uuid, null::timestamptz, null::timestamptz,
           null::double precision
      from people pp
    union all
    -- The great-circle distance, as distanceKm() reckons it, from the project's site; unknown for
    -- another company's visit, or a site without coordinates.
    select sl.person, 'slot'::text, sl.id, sl.starts_at, sl.ends_at,
           case when sl.entity_id = any (v_entities) and v_lat is not null and cs.lat is not null
                then 2 * 6371 * asin(least(1, sqrt(
                       power(sin(radians(cs.lat::double precision - v_lat) / 2), 2)
                       + cos(radians(v_lat)) * cos(radians(cs.lat::double precision))
                         * power(sin(radians(cs.lng::double precision - v_lng) / 2), 2))))
           end
      from slots sl
      join public.projects p on p.id = sl.project_id
      left join public.customer_sites cs on cs.id = p.site_id
    union all
    select pp.id, 'away'::text, u.id, u.starts_at, u.ends_at, null::double precision
      from people pp
      join public.unavailability u on u.person_id = pp.id
     where u.starts_at >= p_from - interval '90 days' and u.starts_at < p_to
       and u.ends_at > p_from;
end
$$;
--> statement-breakpoint
revoke execute on function app.visit_offer_busy(uuid, timestamptz, timestamptz) from public, readonly_reporter;
--> statement-breakpoint
grant execute on function app.visit_offer_busy(uuid, timestamptz, timestamptz) to app_user;
--> statement-breakpoint

-- 1. An offer bound to the reply that carries its times: the Concierge's own reply action on the
--    bound chat, once. Answers how many times it bound (none when already bound or not this
--    chat's).
create or replace function app.visit_offer_bind(p_batch uuid, p_action uuid) returns integer
  language plpgsql volatile security definer set search_path = '' as $$
declare
  v_thread uuid := app.agent_thread_id();
  v_bound integer;
begin
  if app.user_id() is null or not app.has_perm('projects.visit.propose:own') then
    raise exception 'projects.visit.propose is required' using errcode = '42501';
  end if;
  if not exists (select 1 from public.agent_actions a
                  where a.id = p_action and a.agent = 'agent:concierge'
                    and a.action_type = 'messaging.reply.send'
                    and a.input_json ->> 'threadId' = v_thread::text) then
    raise exception 'the reply is not the assistant''s on this chat'
      using errcode = 'check_violation', constraint = 'visit_offer_missing';
  end if;
  update public.visit_offers o set action_id = p_action
   where o.batch_id = p_batch and o.thread_id = v_thread and o.action_id is null
     and o.entity_id = any (coalesce(app.entity_ids(), '{}'::int[]));
  get diagnostics v_bound = row_count;
  return v_bound;
end
$$;
--> statement-breakpoint
revoke execute on function app.visit_offer_bind(uuid, uuid) from public, readonly_reporter;
--> statement-breakpoint
grant execute on function app.visit_offer_bind(uuid, uuid) to app_user;
--> statement-breakpoint

-- 1 and 3. The customer's pick (0318's), now: every time of the offer locked first; the offer's
--    own draft sent to the customer, not failed or refused, its words naming the picked time as
--    the offer numbered it (`p_expected`, the caller's `visitOfferLine()`), in place of any
--    person's message.
drop function if exists app.visit_offer_choose(uuid, uuid, integer);
--> statement-breakpoint
create or replace function app.visit_offer_choose(p_offer uuid, p_slot uuid, p_travel_min integer,
                                                  p_expected text)
  returns uuid
  language plpgsql volatile security definer set search_path = '' as $$
declare
  v_actor uuid := app.user_id();
  v_offer public.visit_offers;
  v_batch uuid;
begin
  if v_actor is null or not app.has_perm('projects.visit.propose:own') then
    raise exception 'projects.visit.propose is required' using errcode = '42501';
  end if;
  select o.batch_id into v_batch from public.visit_offers o
   where o.id = p_offer and o.thread_id = app.agent_thread_id()
     and o.entity_id = any (coalesce(app.entity_ids(), '{}'::int[]));
  if v_batch is null then
    raise exception 'the offer is not of the chat'
      using errcode = 'check_violation', constraint = 'visit_offer_missing';
  end if;
  -- Every time of the offer, so two picks of different places wait for each other.
  perform 1 from public.visit_offers o where o.batch_id = v_batch order by o.id for update;
  select * into v_offer from public.visit_offers o where o.id = p_offer;
  if exists (select 1 from public.visit_offers o
              where o.batch_id = v_batch and o.chosen_at is not null) then
    raise exception 'the offer was already picked'
      using errcode = 'check_violation', constraint = 'visit_offer_taken';
  end if;
  if v_offer.expires_at <= pg_catalog.now() or v_offer.starts_at <= pg_catalog.now() then
    raise exception 'the offer has lapsed'
      using errcode = 'check_violation', constraint = 'visit_offer_lapsed';
  end if;
  if v_offer.action_id is null
     or p_expected is null or p_expected = ''
     or not exists (select 1 from public.whatsapp_messages m
                     where m.thread_id = v_offer.thread_id and m.entity_id = v_offer.entity_id
                       and m.direction = 'outbound'
                       and m.drafted_by_agent_action_id = v_offer.action_id
                       and m.status not in ('failed', 'refused')
                       and pg_catalog.strpos(m.body_masked, p_expected) > 0) then
    raise exception 'the offer was not sent to the customer'
      using errcode = 'check_violation', constraint = 'visit_offer_unsent';
  end if;
  if not app.visit_project_open(v_offer.project_id, v_offer.milestone_id) then
    raise exception 'the project no longer waits for this visit'
      using errcode = 'check_violation', constraint = 'visit_offer_project_closed';
  end if;
  insert into public.schedule_slots (id, entity_id, project_id, milestone_id, engineer_id, crew_id,
                                     starts_at, ends_at, travel_min, state, state_changed_at,
                                     proposed_by, created_by)
  values (p_slot, v_offer.entity_id, v_offer.project_id, v_offer.milestone_id,
          v_offer.engineer_id, null, v_offer.starts_at, v_offer.ends_at, p_travel_min,
          'proposed', pg_catalog.now(), v_actor, v_actor);
  update public.visit_offers set chosen_at = pg_catalog.now(), slot_id = p_slot
   where id = v_offer.id;
  return p_slot;
end
$$;
--> statement-breakpoint
revoke execute on function app.visit_offer_choose(uuid, uuid, integer, text) from public, readonly_reporter;
--> statement-breakpoint
grant execute on function app.visit_offer_choose(uuid, uuid, integer, text) to app_user;
--> statement-breakpoint

-- 2. What a `visit_booked` message of a visit would be for now: null when the latest one of that
--    visit already told this start and who comes (the engineer, `e:<id>`, or the crew,
--    `c:<id>`); otherwise the visit, start and who, numbered after the visit's earlier ones, so a
--    move back to a time told before is told again. Called only inside the milestones' definers.
create or replace function app.visit_booked_occasion(p_project uuid, p_slot uuid,
                                                     p_starts timestamptz, p_who text)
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
   order by s.created_at desc, s.id desc limit 1;
  if v_last is not null and pg_catalog.split_part(v_last, '#', 1) = v_now then
    return null;
  end if;
  select count(*) into v_count from public.whatsapp_milestone_sends s
   where s.milestone = 'visit_booked' and s.subject_kind = 'project' and s.subject_id = p_project
     and s.occasion like p_slot::text || '@%';
  return v_now || '#' || (v_count + 1)::text;
end
$$;
--> statement-breakpoint
revoke execute on function app.visit_booked_occasion(uuid, uuid, timestamptz, text) from public, readonly_reporter;
--> statement-breakpoint

-- 2. A milestone's subject (0318's), its `already_sent` for `visit_booked` read against the last
--    message told.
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
    visit_with text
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
  v_occasion text := '';
begin
  if app.user_id() is null or not app.has_perm('messaging.process:entity') then
    raise exception 'messaging.process is required' using errcode = '42501';
  end if;
  if not (p_entity = any (coalesce(app.entity_ids(), '{}'::int[]))) then
    raise exception 'the company is outside the request' using errcode = '42501';
  end if;
  if (p_subject_kind = 'project') <> (p_slot is not null) then
    raise exception 'a visit is named for a project''s milestone only' using errcode = 'check_violation';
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
           v_detail, v_starts, v_with;
end
$$;
--> statement-breakpoint
revoke execute on function app.whatsapp_milestone_subject(smallint, text, text, uuid, uuid, uuid) from public, readonly_reporter;
--> statement-breakpoint
grant execute on function app.whatsapp_milestone_subject(smallint, text, text, uuid, uuid, uuid) to app_user, app_reader;
--> statement-breakpoint

-- 2. The milestone queued once (0318's), `visit_booked` decided against the last message told.
drop function if exists app.whatsapp_queue_milestone(smallint, text, text, uuid, uuid, jsonb, uuid, uuid, timestamptz);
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
  p_visit_at timestamptz default null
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
  if (p_subject_kind = 'project') <> (p_slot is not null) then
    raise exception 'a visit is named for a project''s milestone only' using errcode = 'check_violation';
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
              or p_visit_at is null or v_starts <> p_visit_at))
     or (p_milestone = 'visit_reminder'
         and (p_subject_kind <> 'project' or v_project_state <> 'active'
              or v_state <> 'confirmed' or p_visit_at is null or v_starts <> p_visit_at
              or (v_starts at time zone 'Asia/Kolkata')::date
                 <> (pg_catalog.now() at time zone 'Asia/Kolkata')::date + 1))
     or p_milestone not in ('quote_sent', 'order_confirmed', 'dispatched', 'visit_booked',
                             'visit_reminder') then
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
          case when p_subject_kind = 'quote' then v_file end, 'queued', v_actor, pg_catalog.now());
  return query select 'queued'::text, v_message, v_thread.id;
end
$$;
--> statement-breakpoint
revoke execute on function app.whatsapp_queue_milestone(smallint, text, text, uuid, uuid, jsonb, uuid, uuid, timestamptz) from public, readonly_reporter;
--> statement-breakpoint
grant execute on function app.whatsapp_queue_milestone(smallint, text, text, uuid, uuid, jsonb, uuid, uuid, timestamptz) to app_user;
--> statement-breakpoint

