-- D2 dispatch, the screens' lane (docs/runs/phase3/d2-dispatch.md): the hourly e-way bill watch
-- behind the platform-only inventory.eway.watch, who its notices are for, the delivery challan's
-- print loader and the attaching of its PDF, and the `dispatched` WhatsApp milestone of a delivery.

-- 1. The platform-only permissions: main's latest list (FN3's, with TC2's, U2's, FN1's and H2's
--    keys) and D2's inventory.eway.watch.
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
               'inventory.eway.watch']::text[]
$$;
--> statement-breakpoint

-- 2. app.eway_watch(company, warn_until, limit): the dispatches of the company in transit whose
--    latest e-way bill has lapsed, or lapses before `warn_until` (now plus
--    WORKSHOP_DEFAULTS.dispatch.ewayWarningHours), each at most once a stage of each bill: the
--    dispatch keeps the bill and the stage it was last told of (a new bill, an extension, starts
--    again). A bill lapsing that already lapsed is told as lapsed only. Only with
--    inventory.eway.watch for every company. Answers each dispatch with its maker, the bill, the
--    stage and the validity; ids and dates only.
create or replace function app.eway_watch(p_entity smallint, p_warn_until timestamptz, p_limit integer)
  returns table (dispatch_id uuid, created_by uuid, eway_bill_id uuid, stage text, valid_until timestamptz)
  language plpgsql volatile security definer set search_path = '' as $$
#variable_conflict use_column
begin
  if app.user_id() is null or not app.has_perm('inventory.eway.watch:all') then
    raise exception 'inventory.eway.watch is required' using errcode = '42501';
  end if;
  if not (p_entity = any (coalesce(app.entity_ids(), '{}'::int[]))) then
    raise exception 'the company is outside the request' using errcode = '42501';
  end if;
  return query
    with due as (
      select d.id, d.created_by, b.id as bill_id, b.valid_until,
             case when b.valid_until <= pg_catalog.now() then 'lapsed' else 'lapsing' end as stage
        from public.dispatches d
        cross join lateral (
          select e.id, e.valid_until from public.eway_bills e
           where e.dispatch_id = d.id
           order by e.recorded_at desc, e.id desc
           limit 1) b
       where d.entity_id = p_entity and d.state = 'in_transit'
         and b.valid_until <= p_warn_until
         and not (d.eway_alert_bill_id is not distinct from b.id
                  and (d.eway_alert_stage = 'lapsed'
                       or (d.eway_alert_stage = 'lapsing' and b.valid_until > pg_catalog.now())))
       order by d.departed_at, d.id
       limit greatest(coalesce(p_limit, 0), 0)
         for update of d skip locked),
    told as (
      update public.dispatches d
         set eway_alert_bill_id = due.bill_id, eway_alert_stage = due.stage
        from due
       where d.id = due.id
      returning d.id)
    select due.id, due.created_by, due.bill_id, due.stage, due.valid_until
      from due join told on told.id = due.id
     order by due.valid_until, due.id;
end
$$;
--> statement-breakpoint
revoke execute on function app.eway_watch(smallint, timestamptz, integer) from public, readonly_reporter, app_reader;
--> statement-breakpoint
grant execute on function app.eway_watch(smallint, timestamptz, integer) to app_user;
--> statement-breakpoint

-- 3. app.notice_eway_people(company, dispatch, maker): who the watch's notice is for (the notify
--    worker, notifications.send): the dispatch's maker and every active person of the company
--    whose role is the Inventory Manager's, while the dispatch is in transit; ids only.
create or replace function app.notice_eway_people(p_entity smallint, p_dispatch uuid, p_maker uuid)
  returns table (user_id uuid)
  language plpgsql stable security definer set search_path = '' as $$
#variable_conflict use_column
begin
  perform app.require_notice_sender(p_entity);
  return query
    select distinct w.uid
      from public.dispatches d
      join lateral (
        select p_maker as uid
        union
        select uer.user_id
          from public.user_entity_roles uer
          join public.roles r on r.id = uer.role_id
         where uer.entity_id = d.entity_id
           and r.key = 'inventory_manager') w on true
     where d.id = p_dispatch
       and d.entity_id = p_entity
       and d.state = 'in_transit'
       and app.notice_recipient_ok(w.uid, p_entity)
     order by w.uid;
end
$$;
--> statement-breakpoint
revoke execute on function app.notice_eway_people(smallint, uuid, uuid) from public, readonly_reporter, app_reader;
--> statement-breakpoint
grant execute on function app.notice_eway_people(smallint, uuid, uuid) to app_user;
--> statement-breakpoint

-- 4. app.challan_for_print(challan): what the render worker prints on a delivery challan
--    (files.process): the dispatch, its order and customer, the vehicle and the latest e-way bill,
--    and its lines by order line: a kit is the order's one kit line with its value (the sum of its
--    components' values), its components listed under it with their quantities and serials and no
--    value; an item line with its quantity, value and serials. A transfer carries the two hubs
--    and no value, which would be a cost. Only the challan's own company.
create or replace function app.challan_for_print(p_challan uuid) returns jsonb
  language plpgsql stable security definer set search_path = '' as $$
declare
  v_out jsonb;
begin
  if app.user_id() is null or not app.has_perm('files.process:entity') then
    raise exception 'files.process is required' using errcode = '42501';
  end if;
  select pg_catalog.jsonb_build_object(
           'id', c.id,
           'entityId', c.entity_id,
           'challanNo', c.challan_no,
           'createdAt', c.created_at,
           'dispatchId', d.id,
           'dispatchNo', d.dispatch_no,
           'kind', d.kind,
           'state', d.state,
           'vehicleNo', d.vehicle_no,
           'driverName', d.driver_name,
           'consignmentValue', case when d.kind = 'transfer' then null else d.consignment_value::text end,
           'fromHub', pg_catalog.jsonb_build_object('code', fw.code, 'name', fw.name),
           'toHub', case when tw.id is null then null
                         else pg_catalog.jsonb_build_object('code', tw.code, 'name', tw.name) end,
           'soNo', so.so_no,
           'placeOfSupplyState', so.place_of_supply_state,
           'customerName', a.name,
           'customerGstin', a.gstin,
           'site', case when cs.id is null then null else pg_catalog.jsonb_build_object(
                     'address', cs.address, 'village', cs.village, 'tehsil', cs.tehsil,
                     'district', cs.district, 'pin', cs.pin) end,
           'ewayBillNo', (select e.ewb_no from public.eway_bills e where e.dispatch_id = d.id
                           order by e.recorded_at desc, e.id desc limit 1),
           'packages', (select count(*) from public.dispatch_packages p where p.dispatch_id = d.id),
           'lines', coalesce((
             select pg_catalog.jsonb_agg(x.line order by x.pos, x.sku)
               from (
                 -- A delivery: one row per order line (a kit's components under it).
                 select sol.position as pos, sol.sku,
                        pg_catalog.jsonb_build_object(
                          'sku', sol.sku,
                          'description', sol.description,
                          'hsn', sol.hsn,
                          'unit', sol.unit,
                          'kit', sol.kit_id is not null,
                          'qty', case when sol.kit_id is null then max(dl.qty_picked)::text
                                      else pg_catalog.floor(min(dl.qty_picked * sol.qty / rn.qty_needed))::text end,
                          'value', case when d.kind = 'transfer' then null else sum(dl.value)::text end,
                          'serials', case when sol.kit_id is null then coalesce((
                              select pg_catalog.jsonb_agg(s.serial_no order by s.serial_no)
                                from public.dispatch_serials ds join public.serials s on s.id = ds.serial_id
                               where ds.dispatch_line_id = any (pg_catalog.array_agg(dl.id))), '[]'::jsonb)
                                     else '[]'::jsonb end,
                          'components', case when sol.kit_id is null then '[]'::jsonb else (
                              select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
                                       'sku', i.sku, 'description', i.name, 'unit', i.unit,
                                       'qty', cl.qty_picked::text,
                                       'serials', coalesce((
                                          select pg_catalog.jsonb_agg(s.serial_no order by s.serial_no)
                                            from public.dispatch_serials ds
                                            join public.serials s on s.id = ds.serial_id
                                           where ds.dispatch_line_id = cl.id), '[]'::jsonb))
                                       order by cl.position)
                                from public.dispatch_lines cl join public.items i on i.id = cl.item_id
                               where cl.dispatch_id = d.id and cl.sales_order_line_id = sol.id
                                 and cl.qty_picked > 0) end) as line
                   from public.dispatch_lines dl
                   join public.sales_order_lines sol on sol.id = dl.sales_order_line_id
                   left join public.reservation_needs rn
                     on rn.sales_order_line_id = sol.id and rn.item_id = dl.item_id
                  where dl.dispatch_id = d.id and dl.qty_picked > 0
                  group by sol.id, sol.position, sol.sku, sol.description, sol.hsn, sol.unit,
                           sol.kit_id, sol.qty
                 union all
                 -- A transfer: one row per item, no value.
                 select dl.position, i.sku,
                        pg_catalog.jsonb_build_object(
                          'sku', i.sku, 'description', i.name, 'hsn', i.hsn, 'unit', i.unit,
                          'kit', false, 'qty', dl.qty_picked::text, 'value', null,
                          'serials', coalesce((
                             select pg_catalog.jsonb_agg(s.serial_no order by s.serial_no)
                               from public.dispatch_serials ds join public.serials s on s.id = ds.serial_id
                              where ds.dispatch_line_id = dl.id), '[]'::jsonb),
                          'components', '[]'::jsonb)
                   from public.dispatch_lines dl join public.items i on i.id = dl.item_id
                  where dl.dispatch_id = d.id and dl.sales_order_line_id is null and dl.qty_picked > 0
               ) x), '[]'::jsonb))
    into v_out
    from public.delivery_challans c
    join public.dispatches d on d.id = c.dispatch_id
    join public.warehouses fw on fw.id = d.from_warehouse_id
    left join public.warehouses tw on tw.id = d.to_warehouse_id
    left join public.sales_orders so on so.id = d.sales_order_id
    left join public.accounts a on a.id = so.account_id
    left join public.customer_sites cs on cs.id = so.site_id
   where c.id = p_challan
     and c.entity_id = any (coalesce(app.entity_ids(), '{}'::int[]));
  if v_out is null then
    perform app.stock_refuse('dispatch_missing');
  end if;
  return v_out;
end
$$;
--> statement-breakpoint
revoke execute on function app.challan_for_print(uuid) from public, readonly_reporter;
--> statement-breakpoint
grant execute on function app.challan_for_print(uuid) to app_user, app_reader;
--> statement-breakpoint

-- 5. app.attach_challan_pdf(company, challan, file): the PDF the render worker recorded, on its
--    challan: a ready challan_pdf file of the challan's company, on a challan of the request with
--    no PDF yet or this one already. Only the worker principal (files.process). Answers whether
--    the challan now names the file.
create or replace function app.attach_challan_pdf(p_entity smallint, p_challan uuid, p_file uuid)
  returns boolean
  language plpgsql volatile security definer set search_path = '' as $$
declare
  v_attached uuid;
begin
  if app.user_id() is null or not app.has_perm('files.process:entity') then
    raise exception 'files.process is required' using errcode = '42501';
  end if;
  if not (p_entity = any (coalesce(app.entity_ids(), '{}'::int[]))) then
    raise exception 'the company is outside the request' using errcode = '42501';
  end if;
  if not exists (select 1 from public.files f
                  where f.id = p_file and f.entity_id = p_entity
                    and f.purpose = 'challan_pdf' and f.status = 'ready') then
    return false;
  end if;
  update public.delivery_challans c
     set pdf_file_id = p_file, updated_at = pg_catalog.now()
   where c.id = p_challan
     and c.entity_id = p_entity
     and (c.pdf_file_id is null or c.pdf_file_id = p_file)
  returning c.pdf_file_id into v_attached;
  return v_attached is not null;
end
$$;
--> statement-breakpoint
revoke execute on function app.attach_challan_pdf(smallint, uuid, uuid) from public, readonly_reporter;
--> statement-breakpoint
grant execute on function app.attach_challan_pdf(smallint, uuid, uuid) to app_user;
--> statement-breakpoint

-- 6. The `dispatched` milestone of a delivery (D2, WA-01): sent once for each dispatch that left
--    its hub to a customer (a collection at the hub or a transfer is not due), with the order's
--    number and the challan's. app.whatsapp_milestone_subject() is 0201's with a dispatch's
--    subject and one more answer, `detail_ref` (the challan's number; null for the others), so it
--    is made again; app.whatsapp_queue_milestone() is 0227's with a dispatch's subject and the
--    milestone's due rule (in transit or delivered).
drop function if exists app.whatsapp_milestone_subject(smallint, text, text, uuid, uuid);
--> statement-breakpoint
create or replace function app.whatsapp_milestone_subject(
  p_entity smallint, p_milestone text, p_subject_kind text, p_subject_id uuid, p_thread uuid
) returns table (
    account_id uuid,
    ref text,
    grand_total numeric,
    valid_until timestamptz,
    subject_state text,
    thread_id uuid,
    already_sent boolean,
    detail_ref text
  )
  language plpgsql stable security definer set search_path = '' as $$
declare
  v_account uuid;
  v_ref text;
  v_total numeric;
  v_valid timestamptz;
  v_state text;
  v_detail text;
begin
  if app.user_id() is null or not app.has_perm('messaging.process:entity') then
    raise exception 'messaging.process is required' using errcode = '42501';
  end if;
  if not (p_entity = any (coalesce(app.entity_ids(), '{}'::int[]))) then
    raise exception 'the company is outside the request' using errcode = '42501';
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
  else
    raise exception 'a milestone is of a quote, an order or a dispatch' using errcode = 'check_violation';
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
                      and s.subject_id = p_subject_id),
           v_detail;
end
$$;
--> statement-breakpoint
revoke execute on function app.whatsapp_milestone_subject(smallint, text, text, uuid, uuid) from public, readonly_reporter;
--> statement-breakpoint
grant execute on function app.whatsapp_milestone_subject(smallint, text, text, uuid, uuid) to app_user, app_reader;
--> statement-breakpoint
create or replace function app.whatsapp_queue_milestone(
  p_entity smallint,
  p_milestone text,
  p_subject_kind text,
  p_subject_id uuid,
  p_thread uuid,
  p_params jsonb,
  p_requested_by uuid default null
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
  else
    raise exception 'a milestone is of a quote, an order or a dispatch' using errcode = 'check_violation';
  end if;
  if v_account is null then
    raise exception 'the subject is not of the company' using errcode = '42501';
  end if;
  if (p_milestone = 'quote_sent' and (p_subject_kind <> 'quote' or v_state <> 'sent'))
     or (p_milestone = 'order_confirmed'
         and (p_subject_kind <> 'sales_order' or v_state <> 'confirmed'))
     or (p_milestone = 'dispatched'
         and (p_subject_kind <> 'dispatch' or v_state not in ('in_transit', 'delivered')))
     or p_milestone not in ('quote_sent', 'order_confirmed', 'dispatched') then
    return query select 'not_due'::text, null::uuid, null::uuid;
    return;
  end if;
  if exists (select 1 from public.whatsapp_milestone_sends s
              where s.milestone = p_milestone and s.subject_kind = p_subject_kind
                and s.subject_id = p_subject_id) then
    return query select 'already'::text, null::uuid, null::uuid;
    return;
  end if;
  if v_template.status <> 'approved' then
    insert into public.whatsapp_milestone_sends (id, entity_id, milestone, subject_kind, subject_id,
                                                 outcome, requested_by, created_by)
    values (v_send, p_entity, p_milestone, p_subject_kind, p_subject_id, 'held', p_requested_by,
            v_actor)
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
                                               thread_id, message_id, outcome, requested_by,
                                               created_by)
  values (v_send, p_entity, p_milestone, p_subject_kind, p_subject_id, v_thread.id, v_message,
          'queued', p_requested_by, v_actor)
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
revoke execute on function app.whatsapp_queue_milestone(smallint, text, text, uuid, uuid, jsonb, uuid) from public, readonly_reporter;
--> statement-breakpoint
grant execute on function app.whatsapp_queue_milestone(smallint, text, text, uuid, uuid, jsonb, uuid) to app_user;
