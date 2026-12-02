-- J9 visit booking and the customer's messages (docs/03-roadmap-appendix/phase4.md §4, §8.2, PRD
-- PRJ-04 and WA-01): the platform-only projects.reminders.process and the Concierge's agent-only
-- projects.visit.propose; the offers the Concierge makes a chat's customer, with their row
-- security and the definers its tool reads and picks through; the visit milestones of a project
-- (`visit_booked` once per visit and confirmed time, `visit_reminder` once per visit and day),
-- through the milestones' own definers; and the visits due their reminder.
--
-- The Concierge holds no schedule or project grant (phase4 §4): its tool reads only the chat's own
-- customer's projects in the chat's company and the free times of the company's Field Engineers,
-- and records the time the customer picked as a *proposed* visit, through narrow definers that
-- check the tool's grant and the run's thread binding. J5's guard still holds the visit to a person
-- from then on, so only a person confirms it.

-- 1. projects.reminders.process is platform-only, like the other workers' grants: every key of the
--    latest definition (TC3's: D2's inventory.eway.watch, AU1's agents.autonomy.demote and TC3's
--    finance.recon.match), kept, and this one.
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
               'projects.reminders.process']::text[]
$$;
--> statement-breakpoint

-- 2. projects.visit.propose is agent-only, as agents.note.write is (0223): the role editor never
--    offers it to a staff role and the holder guard refuses it to one. Every other clause is the
--    latest definition's (AU1's, with its Executive-only agents.promotion.signoff), unchanged.
create or replace function app.role_may_hold(p_role_key text, p_permission_key text) returns boolean
  language sql immutable set search_path = '' as $$
  select case
    when p_permission_key = any (app.platform_only_permissions()) then p_role_key like 'system:%'
    when p_permission_key in ('agents.note.write', 'projects.visit.propose')
      then p_role_key like 'agent:%'
    when p_permission_key like 'admin.%' or p_permission_key = 'integrations.dlq.replay'
      or p_permission_key = 'agents.promotion.signoff'
      then p_role_key = 'executive'
    when p_permission_key = 'finance.cost.read' then p_role_key in ('executive', 'accounts')
    when p_permission_key = 'procurement.rate.read'
      then p_role_key in ('executive', 'inventory_manager', 'accounts')
    else true
  end
$$;
--> statement-breakpoint
revoke execute on function app.role_may_hold(text, text) from public, readonly_reporter;
--> statement-breakpoint
grant execute on function app.role_may_hold(text, text) to app_user;
--> statement-breakpoint

-- 3. Whether the tool may offer a visit to a project now: the caller holds the tool's grant in a
--    run bound to a chat of a company of the request; the project is of that company and of the
--    chat's own customer, in progress; and the step named (or, with none named, its current step)
--    is its first open one, with no visit proposed or booked for it. False otherwise, so the
--    policies and definers that ask it fail closed.
create or replace function app.visit_project_open(p_project uuid, p_milestone uuid)
  returns boolean
  language sql stable security definer set search_path = '' as $$
  select app.has_perm('projects.visit.propose:own')
     and exists (
       select 1
         from app.agent_thread_binding() b
         join public.projects p
           on p.entity_id = b.entity_id and p.account_id = b.account_id
         join lateral (select pm.id from public.project_milestones pm
                        where pm.project_id = p.id and pm.state = 'open'
                        order by pm.position limit 1) m on true
        where p.id = p_project and p.state = 'active'
          and b.account_id is not null
          and (p_milestone is null or m.id = p_milestone)
          and not exists (select 1 from public.schedule_slots s
                           where s.milestone_id = m.id and s.state <> 'cancelled'))
$$;
--> statement-breakpoint
revoke execute on function app.visit_project_open(uuid, uuid) from public, readonly_reporter;
--> statement-breakpoint
grant execute on function app.visit_project_open(uuid, uuid) to app_user;
--> statement-breakpoint

-- 4. visit_offers: read by whoever reads the chat (the people answering it, and the Concierge in a
--    run bound to it) and by the company's schedulers and project readers; made only by the
--    Concierge's tool for its bound chat, about a project the tool may offer a visit to now. No
--    request updates or removes an offer: the pick goes through app.visit_offer_choose().
alter table visit_offers enable row level security;
--> statement-breakpoint
alter table visit_offers force row level security;
--> statement-breakpoint
create policy visit_offers_read on visit_offers for select to app_user, app_reader using (
  entity_id = any ((select app.entity_ids())::int[])
  and ((select app.has_perm('projects.schedule.write:entity'))
       or (select app.has_perm('projects.read:entity'))
       or exists (select 1 from whatsapp_threads t
                   where t.id = visit_offers.thread_id and t.entity_id = visit_offers.entity_id)));
--> statement-breakpoint
create policy visit_offers_insert on visit_offers for insert to app_user with check (
  (select app.has_perm('projects.visit.propose:own'))
  and entity_id = any ((select app.entity_ids())::int[])
  and thread_id = (select app.agent_thread_id())
  and created_by = (select app.user_id())
  and chosen_at is null and slot_id is null
  and app.visit_project_open(project_id, milestone_id));
--> statement-breakpoint
-- The engineer offered is a person of the offer's company, and the time is still ahead.
create or replace function app.visit_offers_guard() returns trigger
  language plpgsql security definer set search_path = '' as $$
begin
  if not exists (select 1 from public.user_entity_roles r
                  where r.user_id = new.engineer_id and r.entity_id = new.entity_id) then
    raise exception 'the engineer is not of the company'
      using errcode = 'check_violation', constraint = 'visit_offer_person_outside';
  end if;
  if new.starts_at <= pg_catalog.now() then
    raise exception 'an offered time is ahead'
      using errcode = 'check_violation', constraint = 'visit_offer_in_past';
  end if;
  return new;
end
$$;
--> statement-breakpoint
revoke execute on function app.visit_offers_guard() from public, readonly_reporter;
--> statement-breakpoint
create trigger visit_offers_guard before insert on visit_offers
  for each row execute function app.visit_offers_guard();
--> statement-breakpoint
revoke all on visit_offers
  from public, app_user, app_reader, readonly_reporter, auth_service, outbox_publisher, webhook_receiver;
--> statement-breakpoint
grant select, insert on visit_offers to app_user;
--> statement-breakpoint
grant select on visit_offers to app_reader;
--> statement-breakpoint

-- 5. The projects the tool may offer a visit to, for the Concierge's bound chat: the chat's own
--    customer's projects in the chat's company, in progress, whose current step waits for a visit,
--    with the step and the site's point (the slot finder's travel); oldest first, at most five.
--    Nothing for a caller bound to no chat.
create or replace function app.visit_projects()
  returns table (project_id uuid, project_no text, milestone_id uuid, step_key text,
                 step_title text, lat numeric, lng numeric)
  language plpgsql stable security definer set search_path = '' as $$
begin
  if app.user_id() is null or not app.has_perm('projects.visit.propose:own') then
    raise exception 'projects.visit.propose is required' using errcode = '42501';
  end if;
  return query
    select p.id, p.project_no, m.id, m.key, m.title, cs.lat, cs.lng
      from app.agent_thread_binding() b
      join public.projects p on p.entity_id = b.entity_id and p.account_id = b.account_id
      join lateral (select pm.id, pm.key, pm.title from public.project_milestones pm
                     where pm.project_id = p.id and pm.state = 'open'
                     order by pm.position limit 1) m on true
      left join public.customer_sites cs on cs.id = p.site_id
     where b.account_id is not null and p.state = 'active'
       and not exists (select 1 from public.schedule_slots s
                        where s.milestone_id = m.id and s.state <> 'cancelled')
     order by p.created_at, p.id
     limit 5;
end
$$;
--> statement-breakpoint
revoke execute on function app.visit_projects() from public, readonly_reporter;
--> statement-breakpoint
grant execute on function app.visit_projects() to app_user, app_reader;
--> statement-breakpoint

-- 6. When the company's Field Engineers are busy between two times, for the tool's slot finder and
--    its conflict check, about a project of the bound chat's customer in progress: one `engineer`
--    row per Field Engineer of the project's company, then their visits not cancelled (as engineer
--    or crew member) and their time away in every company, as app.schedule_busy() (0286, 0287)
--    finds them: another company's visit by its time alone, never its site, and no kind of time
--    away. At most 15 days.
create or replace function app.visit_offer_busy(p_project uuid, p_from timestamptz,
                                                p_to timestamptz)
  returns table (person_id uuid, kind text, item_id uuid, starts_at timestamptz,
                 ends_at timestamptz, lat numeric, lng numeric)
  language plpgsql stable security definer set search_path = '' as $$
declare
  v_entities int[] := coalesce(app.entity_ids(), '{}'::int[]);
  v_entity smallint;
begin
  if app.user_id() is null or not app.has_perm('projects.visit.propose:own') then
    raise exception 'projects.visit.propose is required' using errcode = '42501';
  end if;
  if p_from is null or p_to is null or p_to <= p_from or p_to - p_from > interval '15 days' then
    raise exception 'at most 15 days' using errcode = '22023';
  end if;
  select p.entity_id into v_entity
    from app.agent_thread_binding() b
    join public.projects p on p.entity_id = b.entity_id and p.account_id = b.account_id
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
           null::numeric, null::numeric
      from people pp
    union all
    select sl.person, 'slot'::text, sl.id, sl.starts_at, sl.ends_at,
           case when sl.entity_id = any (v_entities) then cs.lat end,
           case when sl.entity_id = any (v_entities) then cs.lng end
      from slots sl
      join public.projects p on p.id = sl.project_id
      left join public.customer_sites cs on cs.id = p.site_id
    union all
    select pp.id, 'away'::text, u.id, u.starts_at, u.ends_at, null::numeric, null::numeric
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

-- 7. The customer's pick: the offered time becomes a proposed visit by the Concierge, and the offer
--    is marked picked, together. Only for the tool's bound chat, for an offer not yet picked, still
--    open (`expires_at`) and ahead, of an offer no other time of which was picked, after a person
--    sent the chat a message since the offer was made (a pick of an offer no person sent is
--    refused), for a project the tool may still offer the visit to. The caller has already held
--    the engineer's schedule and found no conflict (`findScheduleConflicts()`); J5's guard checks
--    the step and the engineer, as on every visit. Answers the visit's id; raises otherwise, with
--    the reason as its constraint.
create or replace function app.visit_offer_choose(p_offer uuid, p_slot uuid, p_travel_min integer)
  returns uuid
  language plpgsql volatile security definer set search_path = '' as $$
declare
  v_actor uuid := app.user_id();
  v_offer public.visit_offers;
begin
  if v_actor is null or not app.has_perm('projects.visit.propose:own') then
    raise exception 'projects.visit.propose is required' using errcode = '42501';
  end if;
  select * into v_offer from public.visit_offers o
   where o.id = p_offer and o.thread_id = app.agent_thread_id()
     and o.entity_id = any (coalesce(app.entity_ids(), '{}'::int[]))
     for update;
  if v_offer.id is null then
    raise exception 'the offer is not of the chat'
      using errcode = 'check_violation', constraint = 'visit_offer_missing';
  end if;
  if v_offer.chosen_at is not null
     or exists (select 1 from public.visit_offers o
                 where o.batch_id = v_offer.batch_id and o.chosen_at is not null) then
    raise exception 'the offer was already picked'
      using errcode = 'check_violation', constraint = 'visit_offer_taken';
  end if;
  if v_offer.expires_at <= pg_catalog.now() or v_offer.starts_at <= pg_catalog.now() then
    raise exception 'the offer has lapsed'
      using errcode = 'check_violation', constraint = 'visit_offer_lapsed';
  end if;
  if not exists (select 1 from public.whatsapp_messages m
                   join public.principals pr on pr.id = m.sent_by and pr.kind = 'user'
                  where m.thread_id = v_offer.thread_id and m.entity_id = v_offer.entity_id
                    and m.direction = 'outbound' and m.created_at > v_offer.created_at) then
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
revoke execute on function app.visit_offer_choose(uuid, uuid, integer) from public, readonly_reporter;
--> statement-breakpoint
grant execute on function app.visit_offer_choose(uuid, uuid, integer) to app_user;
--> statement-breakpoint

-- 8. Which time of a visit a milestone is for (`whatsapp_milestone_sends.occasion`): its
--    confirmation names the visit and its start (a move to another time is told again), its
--    reminder the visit and its day in India (one reminder a day however it moves within the day).
--    Empty for every other milestone.
create or replace function app.visit_milestone_occasion(p_milestone text, p_slot uuid,
                                                        p_starts timestamptz)
  returns text
  language sql stable set search_path = '' as $$
  select case
    when p_slot is null or p_starts is null then ''
    when p_milestone = 'visit_reminder'
      then p_slot::text || '@' || ((p_starts at time zone 'Asia/Kolkata')::date)::text
    else p_slot::text || '@'
         || pg_catalog.to_char(p_starts at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"')
  end
$$;
--> statement-breakpoint
revoke execute on function app.visit_milestone_occasion(text, uuid, timestamptz) from public, readonly_reporter;
--> statement-breakpoint
grant execute on function app.visit_milestone_occasion(text, uuid, timestamptz) to app_user, app_reader;
--> statement-breakpoint

-- 9. A milestone's subject as the platform reads it to make the template's values (D2's 0310), now
--    also a project's visit (`p_slot`): the project's number, the visit's state and start, and who
--    comes (the engineer's name, or the crew's), and whether the milestone was already sent or held
--    for the visit at that time (`visit_booked`) or on that day (`visit_reminder`). Every clause
--    for a quote, an order or a dispatch is the latest definition's (D2's 0310), unchanged.
drop function if exists app.whatsapp_milestone_subject(smallint, text, text, uuid, uuid);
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
    select p.account_id, p.project_no, s.state, s.starts_at, coalesce(e.display_name, c.name)
      into v_account, v_ref, v_state, v_starts, v_with
      from public.projects p
      join public.schedule_slots s on s.project_id = p.id and s.entity_id = p.entity_id
      left join public.principals e on e.id = s.engineer_id
      left join public.crews c on c.id = s.crew_id
     where p.id = p_subject_id and p.entity_id = p_entity and s.id = p_slot;
    v_occasion := app.visit_milestone_occasion(p_milestone, p_slot, v_starts);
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
           exists (select 1 from public.whatsapp_milestone_sends s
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

-- 10. The milestone queued once (D2's 0310), now also a project's visit milestones, once per visit
--     and time (`occasion`): `visit_booked` is due for a confirmed visit still ahead, of a project in
--     progress, at the start the caller made the values from (`p_visit_at`: a visit moved since is
--     `not_due`, and its own move tells the customer); `visit_reminder` for a confirmed visit of a
--     project in progress starting the next day in India, at that start. A template not approved
--     holds it, recorded once (WA-01). Every clause for a quote, an order or a dispatch is the
--     latest definition's (D2's 0310), unchanged.
drop function if exists app.whatsapp_queue_milestone(smallint, text, text, uuid, uuid, jsonb, uuid);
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
    select p.account_id, p.state, s.state, s.starts_at
      into v_account, v_project_state, v_state, v_starts
      from public.projects p
      join public.schedule_slots s on s.project_id = p.id and s.entity_id = p.entity_id
     where p.id = p_subject_id and p.entity_id = p_entity and s.id = p_slot
       for share of s;
    v_occasion := app.visit_milestone_occasion(p_milestone, p_slot, v_starts);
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
  if exists (select 1 from public.whatsapp_milestone_sends s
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

-- 11. The visits due their reminder (projects.visit.remind, projects.reminders.process): a
--     company's confirmed visits of projects in progress starting the next day in India, with no
--     reminder recorded for that visit and day, in order of start after the place the caller
--     reached (`p_after_start`, `p_after_slot`), at most `p_limit` (up to 200). The start is
--     answered so the reminder is made from, and queued for, that very time.
create or replace function app.visit_reminders_due(p_entity smallint, p_after_start timestamptz,
                                                   p_after_slot uuid, p_limit integer)
  returns table (slot_id uuid, project_id uuid, starts_at timestamptz)
  language plpgsql stable security definer set search_path = '' as $$
declare
  v_day date := (pg_catalog.now() at time zone 'Asia/Kolkata')::date + 1;
  v_from timestamptz := (v_day::timestamp at time zone 'Asia/Kolkata');
begin
  if app.user_id() is null or not app.has_perm('projects.reminders.process:entity') then
    raise exception 'projects.reminders.process is required' using errcode = '42501';
  end if;
  if not (p_entity = any (coalesce(app.entity_ids(), '{}'::int[]))) then
    raise exception 'the company is outside the request' using errcode = '42501';
  end if;
  if p_limit is null or p_limit < 1 or p_limit > 200 then
    raise exception 'between 1 and 200 visits' using errcode = '22023';
  end if;
  return query
    select s.id, s.project_id, s.starts_at
      from public.schedule_slots s
      join public.projects p on p.id = s.project_id and p.entity_id = s.entity_id
     where s.entity_id = p_entity and s.state = 'confirmed' and p.state = 'active'
       and s.starts_at >= v_from and s.starts_at < v_from + interval '1 day'
       and (p_after_start is null
            or (s.starts_at, s.id) > (p_after_start,
                                      coalesce(p_after_slot, '00000000-0000-0000-0000-000000000000'::uuid)))
       and not exists (select 1 from public.whatsapp_milestone_sends ms
                        where ms.milestone = 'visit_reminder' and ms.subject_kind = 'project'
                          and ms.subject_id = s.project_id
                          and ms.occasion = app.visit_milestone_occasion('visit_reminder', s.id,
                                                                          s.starts_at))
     order by s.starts_at, s.id
     limit p_limit;
end
$$;
--> statement-breakpoint
revoke execute on function app.visit_reminders_due(smallint, timestamptz, uuid, integer) from public, readonly_reporter;
--> statement-breakpoint
grant execute on function app.visit_reminders_due(smallint, timestamptz, uuid, integer) to app_user;
