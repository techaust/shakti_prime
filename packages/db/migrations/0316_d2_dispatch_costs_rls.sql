-- D2 fix round 2 (review finding 7; CLAUDE.md, cost data isolation): a transfer's consignment
-- value is the picked stock at the company's moving average, a cost, so row security on its table
-- keeps it, not only the DTO.
--
-- 1. dispatch_costs: restricted, as goods_receipt_line_rates is for rates. Read in the company
--    with finance.cost.read, on both pools; no request role writes it; append-only for every role.
--    app.dispatch_ready() writes a transfer's row once; app.dispatch_gate() reads it.
alter table dispatch_costs enable row level security;
--> statement-breakpoint
alter table dispatch_costs force row level security;
--> statement-breakpoint
create policy dispatch_costs_read on dispatch_costs for select to app_user, app_reader using (
  entity_id = any ((select app.entity_ids())::int[])
  and (select app.has_perm('finance.cost.read:entity')));
--> statement-breakpoint
create trigger dispatch_costs_append_only before update or delete on dispatch_costs
  for each row execute function app.raise_append_only();
--> statement-breakpoint
revoke all on dispatch_costs
  from public, app_user, app_reader, readonly_reporter, auth_service, outbox_publisher, webhook_receiver;
--> statement-breakpoint
grant select on dispatch_costs to app_user, app_reader;
--> statement-breakpoint

-- 2. app.dispatch_ready(), as 0293 has it, but a transfer's value goes to dispatch_costs and the
--    dispatch keeps none (dispatches_value_check).
create or replace function app.dispatch_ready(p_id uuid, p_fy text, p_seq integer, p_challan_no text,
                                              p_packages jsonb, p_vehicle text, p_driver text,
                                              p_phone text)
  returns uuid
  language plpgsql volatile security definer set search_path = '' as $$
declare
  v_actor uuid := app.user_id();
  v_d public.dispatches;
  v_value numeric(14, 2);
  v_challan uuid := app.uuid_v7();
begin
  if v_actor is null or not app.has_perm('inventory.dispatch.write:entity') then
    raise exception 'inventory.dispatch.write is required' using errcode = '42501';
  end if;
  v_d := app.dispatch_for_change(p_id);
  if v_d.state <> 'draft' then
    perform app.stock_refuse('dispatch_transition_not_allowed');
  end if;
  if not exists (select 1 from public.dispatch_lines l where l.dispatch_id = p_id and l.qty_picked > 0) then
    perform app.stock_refuse('dispatch_nothing_picked');
  end if;
  if not exists (select 1 from public.document_sequences s
                  where s.entity_id = v_d.entity_id and s.doc_type = 'challan' and s.fy = p_fy
                    and s.next_no = p_seq + 1) then
    raise exception 'dispatch_ready: challan % is not the number just drawn', p_seq using errcode = '22023';
  end if;

  if v_d.kind = 'transfer' then
    if exists (select 1 from public.dispatch_lines l
                 left join public.item_costs c on c.entity_id = l.entity_id and c.item_id = l.item_id
                where l.dispatch_id = p_id and l.qty_picked > 0
                  and coalesce(c.moving_avg_cost, 0) <= 0) then
      perform app.stock_refuse('dispatch_transfer_uncosted');
    end if;
    select coalesce(pg_catalog.round(sum(l.qty_picked * c.moving_avg_cost), 2), 0)
      into v_value
      from public.dispatch_lines l
      join public.item_costs c on c.entity_id = l.entity_id and c.item_id = l.item_id
     where l.dispatch_id = p_id;
  else
    update public.dispatch_lines l
       set value = case when l.qty_picked = 0 then 0
                        else pg_catalog.round(sol.line_total * l.qty_picked / rn.qty_needed / n.needs, 2) end
      from public.sales_order_lines sol
      join public.reservation_needs rn on rn.sales_order_line_id = sol.id
      cross join lateral (select count(*) as needs from public.reservation_needs x
                           where x.sales_order_line_id = sol.id) n
     where l.dispatch_id = p_id and sol.id = l.sales_order_line_id and rn.item_id = l.item_id;
    select coalesce(sum(l.value), 0) into v_value from public.dispatch_lines l where l.dispatch_id = p_id;
  end if;

  if p_packages is not null and pg_catalog.jsonb_typeof(p_packages) = 'array'
     and pg_catalog.jsonb_array_length(p_packages) > 0 then
    if pg_catalog.jsonb_array_length(p_packages) > 999
       or exists (
         select 1
           from pg_catalog.jsonb_array_elements(p_packages) p(v)
          where pg_catalog.jsonb_typeof(p.v -> 'lines') is distinct from 'array'
             or pg_catalog.jsonb_array_length(p.v -> 'lines') = 0
             or ((p.v ->> 'weight_kg') is not null and (p.v ->> 'weight_kg')::numeric <= 0))
       or exists (
         select 1
           from pg_catalog.jsonb_array_elements(p_packages) p(v)
           cross join lateral pg_catalog.jsonb_array_elements(p.v -> 'lines') pl(v)
           left join public.dispatch_lines l
             on l.id = (pl.v ->> 'line_id')::uuid and l.dispatch_id = p_id
          group by (pl.v ->> 'line_id'), l.qty_picked, l.id
         having l.id is null or bool_or((pl.v ->> 'qty')::numeric(12, 3) <= 0)
             or sum((pl.v ->> 'qty')::numeric(12, 3)) > l.qty_picked) then
      perform app.stock_refuse('dispatch_package_lines');
    end if;
    insert into public.dispatch_packages (id, entity_id, dispatch_id, package_no, weight_kg, lines, created_by)
    select app.uuid_v7(), v_d.entity_id, p_id, p.n, (p.v ->> 'weight_kg')::numeric(9, 2),
           (select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
                     'lineId', pl.v ->> 'line_id', 'qty', (pl.v ->> 'qty')::numeric(12, 3)::text))
              from pg_catalog.jsonb_array_elements(p.v -> 'lines') pl(v)),
           v_actor
      from pg_catalog.jsonb_array_elements(p_packages) with ordinality as p(v, n);
  end if;

  insert into public.delivery_challans (id, entity_id, dispatch_id, challan_no, fy, seq, created_by)
  values (v_challan, v_d.entity_id, p_id, p_challan_no, p_fy, p_seq, v_actor);
  -- A transfer's value is a cost: kept in dispatch_costs, never on the dispatch.
  if v_d.kind = 'transfer' then
    insert into public.dispatch_costs (dispatch_id, entity_id, consignment_value)
    values (p_id, v_d.entity_id, v_value);
  end if;
  update public.dispatches
     set state = 'ready', state_changed_at = pg_catalog.now(),
         consignment_value = case when v_d.kind = 'transfer' then null else v_value end,
         vehicle_no = coalesce(p_vehicle, vehicle_no), driver_name = coalesce(p_driver, driver_name),
         driver_phone = coalesce(p_phone, driver_phone), updated_by = v_actor
   where id = p_id;
  return v_challan;
end
$$;
--> statement-breakpoint

-- 3. app.dispatch_gate(), as 0286 has it, but a transfer's value is read from dispatch_costs; a
--    transfer with none counts as above the threshold.
create or replace function app.dispatch_gate(p_d public.dispatches) returns void
  language plpgsql stable security definer set search_path = '' as $$
declare
  v_bill record;
  v_value numeric(14, 2) := p_d.consignment_value;
begin
  -- A transfer's value is read from dispatch_costs (a cost); none recorded counts as above the
  -- threshold, so the gate fails closed.
  if p_d.kind = 'transfer' then
    select c.consignment_value into v_value from public.dispatch_costs c where c.dispatch_id = p_d.id;
  end if;
  if v_value is null or v_value > app.dispatch_eway_threshold() then
    select b.ewb_no, b.valid_from, b.valid_until, b.vehicle_no into v_bill
      from public.eway_bills b
     where b.dispatch_id = p_d.id
     order by b.recorded_at desc, b.id desc
     limit 1;
    if not found then
      perform app.stock_refuse('eway_bill_required');
    end if;
    if v_bill.vehicle_no is null or p_d.vehicle_no is distinct from v_bill.vehicle_no then
      perform app.stock_refuse('vehicle_required');
    end if;
    if v_bill.valid_from > pg_catalog.now() then
      perform app.stock_refuse('eway_bill_not_yet_valid');
    end if;
    if v_bill.valid_until <= pg_catalog.now() then
      perform app.stock_refuse('eway_bill_expired');
    end if;
  end if;
  if p_d.sales_order_id is not null
     and app.order_dispatch_payment_gate(p_d.sales_order_id) = 'open' then
    perform app.stock_refuse('payment_milestone_open');
  end if;
end
$$;
--> statement-breakpoint

-- 4. app.dispatch_needs_eway(dispatch): whether a dispatch of the request's companies is above the
--    e-way bill threshold, null before `ready`: a yes or no, never the value, for whoever reads
--    the dispatch by its stock, dispatches it or records its e-way bill (the sheet, and the
--    machine's guard before app.dispatch_gate() checks again); null for anyone else, as for a
--    dispatch the caller does not see. A transfer's answer comes from dispatch_costs, which the
--    caller may not read.
create or replace function app.dispatch_needs_eway(p_id uuid) returns boolean
  language plpgsql stable security definer set search_path = '' as $$
declare
  v_d public.dispatches;
  v_value numeric(14, 2);
begin
  if app.user_id() is null
     or not (app.has_perm('inventory.stock.read:entity')
             or app.has_perm('inventory.dispatch.write:entity')
             or app.has_perm('inventory.eway.write:entity')) then
    return null;
  end if;
  select * into v_d from public.dispatches d
   where d.id = p_id and d.entity_id = any (coalesce(app.entity_ids(), '{}'::int[]));
  if not found or v_d.state = 'draft' then
    return null;
  end if;
  if v_d.kind = 'transfer' then
    select c.consignment_value into v_value from public.dispatch_costs c where c.dispatch_id = p_id;
    return v_value is null or v_value > app.dispatch_eway_threshold();
  end if;
  return v_d.consignment_value > app.dispatch_eway_threshold();
end
$$;
--> statement-breakpoint
revoke execute on function app.dispatch_needs_eway(uuid) from public, readonly_reporter;
--> statement-breakpoint
grant execute on function app.dispatch_needs_eway(uuid) to app_user, app_reader;
