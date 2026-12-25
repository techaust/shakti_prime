-- What a dispatch is worth (docs/03-roadmap-appendix/phase3.md §8.1, W20 of the joined walk): the
-- order line's total shared by `consignmentShares()` of the domain, by the parts' prices when the
-- order was made. The database gives the facts and keeps the answer; it no longer divides a kit by
-- the number of its parts.

-- 1. app.dispatch_consignment(dispatch): what the shares are worked out from. For each order line
--    the dispatch has picked goods of: its quantity and total, and for every item it needs how much
--    the line needs, its price on the order's list as it stood when the order was made (the change
--    log, never the price of today; null when it had none), what this dispatch picked, and what each
--    other dispatch that still stands carried, was valued at and got back. It locks the order and
--    the dispatch, as app.dispatch_ready() does after it, so nothing goes between the two. For who
--    sends dispatches (inventory.dispatch.write), who reads no order and no price list; the answer
--    stays inside `inventory.dispatch.ready`. Selling prices only, never a cost. A transfer: none.
create function app.dispatch_consignment(p_id uuid) returns jsonb
  language plpgsql volatile security definer set search_path = '' as $$
declare
  v_d public.dispatches;
begin
  if app.user_id() is null or not app.has_perm('inventory.dispatch.write:entity') then
    raise exception 'inventory.dispatch.write is required' using errcode = '42501';
  end if;
  v_d := app.dispatch_for_change(p_id);
  if v_d.sales_order_id is null then
    return '[]'::jsonb;
  end if;
  return coalesce((
    select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
             'lineId', sol.id, 'qty', sol.qty::text, 'total', sol.line_total::text,
             'parts', (
               select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
                        'itemId', rn.item_id,
                        'qtyNeeded', rn.qty_needed::text,
                        'unitPrice', price.then_price::text,
                        'picked', coalesce(dl.qty_picked, 0)::numeric(12, 3)::text,
                        'before', coalesce(others.sent, '[]'::jsonb)) order by rn.item_id)
                 from public.reservation_needs rn
                 left join public.dispatch_lines dl
                   on dl.dispatch_id = p_id and dl.sales_order_line_id = sol.id
                  and dl.item_id = rn.item_id
                 left join lateral (
                   select l.new_price as then_price
                     from public.price_list_items pi
                     join public.price_change_log l on l.price_list_item_id = pi.id
                    where pi.price_list_id = so.price_list_id and pi.item_id = rn.item_id
                      and l.created_at <= so.created_at
                    order by l.created_at desc, l.id desc
                    limit 1) price on true
                 left join lateral (
                   select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
                            'qtyPicked', o.qty_picked::text,
                            'qtyReturned', coalesce(back.qty, 0)::numeric(12, 3)::text,
                            'value', o.value::text) order by od.dispatch_no) as sent
                     from public.dispatch_lines o
                     join public.dispatches od on od.id = o.dispatch_id
                     left join lateral (
                       select sum(rl.qty) as qty
                         from public.stock_return_lines rl
                         join public.stock_returns r on r.id = rl.return_id
                        where rl.dispatch_line_id = o.id and r.state in ('received', 'closed')) back
                       on true
                    where o.sales_order_line_id = sol.id and o.item_id = rn.item_id
                      and o.dispatch_id <> p_id and o.qty_picked > 0
                      and od.state in ('ready', 'in_transit', 'delivered')) others on true
                where rn.sales_order_line_id = sol.id)) order by sol.position)
      from public.sales_order_lines sol
      join public.sales_orders so on so.id = sol.sales_order_id
     where sol.sales_order_id = v_d.sales_order_id
       and exists (select 1 from public.dispatch_lines x
                    where x.dispatch_id = p_id and x.sales_order_line_id = sol.id
                      and x.qty_picked > 0)), '[]'::jsonb);
end
$$;
--> statement-breakpoint
revoke execute on function app.dispatch_consignment(uuid) from public, readonly_reporter, app_reader;
--> statement-breakpoint
grant execute on function app.dispatch_consignment(uuid) to app_user;
--> statement-breakpoint

-- 2. app.dispatch_ready(), as the dispatch costs migration has it, but a delivery's values come with
--    the call (`p_shares`) in place of a division of the kit by the number of its parts. Each picked
--    line takes exactly one, and together they never pass the order line's total.
drop function app.dispatch_ready(uuid, text, integer, text, jsonb, text, text, text);
--> statement-breakpoint
create function app.dispatch_ready(p_id uuid, p_fy text, p_seq integer, p_challan_no text,
                                   p_packages jsonb, p_vehicle text, p_driver text,
                                   p_phone text, p_shares jsonb)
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
    -- The domain's shares (`consignmentShares()`), one for each item picked: its own value, or the
    -- worth of the whole kits it can belong to.
    update public.dispatch_lines l set value = 0 where l.dispatch_id = p_id and l.qty_picked = 0;
    update public.dispatch_lines l
       set value = s.value, kit_value = s."kitValue"
      from pg_catalog.jsonb_to_recordset(p_shares)
             as s("lineId" uuid, "itemId" uuid, value numeric(14, 2), "kitValue" numeric(14, 2))
     where l.dispatch_id = p_id and l.qty_picked > 0
       and l.sales_order_line_id = s."lineId" and l.item_id = s."itemId";
    if exists (
      select 1 from public.dispatch_lines l
       where l.dispatch_id = p_id and (l.value is null) = (l.kit_value is null))
       or exists (
         select 1
           from public.dispatch_lines l
           join public.sales_order_lines sol on sol.id = l.sales_order_line_id
          where l.dispatch_id = p_id
          group by sol.id, sol.line_total
         having coalesce(sum(l.value), 0) + coalesce(max(l.kit_value), 0) > sol.line_total) then
      raise exception 'dispatch_ready: the shares are not those of what is picked' using errcode = '22023';
    end if;
    -- A kit without values of its own counts once, however many of its parts go.
    select coalesce(sum(x.value), 0) into v_value
      from (select coalesce(sum(l.value), 0) + coalesce(max(l.kit_value), 0) as value
              from public.dispatch_lines l
             where l.dispatch_id = p_id
             group by l.sales_order_line_id) x;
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
revoke execute on function app.dispatch_ready(uuid, text, integer, text, jsonb, text, text, text, jsonb) from public, readonly_reporter, app_reader;
--> statement-breakpoint
grant execute on function app.dispatch_ready(uuid, text, integer, text, jsonb, text, text, text, jsonb) to app_user;
--> statement-breakpoint

-- 3. app.dispatch_gate(), as the DCR and loan gates migration has it, but whether an e-way bill is
--    needed is asked of app.dispatch_needs_eway() in place of a second comparison of its own.
create or replace function app.dispatch_gate(p_d public.dispatches) returns void
  language plpgsql stable security definer set search_path = '' as $$
declare
  v_bill record;
  -- J8: the order's loan gate and the dispatch's DCR check.
  v_loan jsonb;
  v_dcr jsonb;
begin
  -- One answer, app.dispatch_needs_eway(), for the sheet, the machine's guard and this gate; none
  -- counts as needed, so the gate fails closed.
  if coalesce(app.dispatch_needs_eway(p_d.id), true) then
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
  -- J8: a delivery or a collection waits for the order's loan (CRM-08): `pending` refuses,
  -- loan_rejected while a turned-down loan is neither replaced nor waived; `none` and `met` pass,
  -- and no answer (an order the caller cannot see) refuses, so the gate fails closed. Then the
  -- DCR serials (PRJ-02) where the order's project, else its quote, is under a DCR scheme: every
  -- picked solar module passes app.dcr_serial_check(), the refusal naming each problem's reason,
  -- item and serial number, never a value.
  if p_d.kind in ('delivery', 'collect') then
    v_loan := case when p_d.sales_order_id is null then null
                   else app.order_loan_gate(p_d.sales_order_id) end;
    if coalesce(v_loan ->> 'dispatch', '') not in ('none', 'met') then
      perform app.stock_refuse(
        case when v_loan ->> 'reason' = 'loan_rejected' then 'loan_rejected'
             else 'loan_gate_pending' end);
    end if;
    v_dcr := app.dcr_dispatch_check(p_d);
    if pg_catalog.jsonb_array_length(v_dcr -> 'problems') > 0 then
      perform app.stock_refuse('dcr_serials_unvalidated',
                               pg_catalog.jsonb_build_object('problems', v_dcr -> 'problems'));
    end if;
  end if;
end
$$;
--> statement-breakpoint

-- 4. app.challan_for_print(), as the papers migration has it, but each part of a kit carries its own
--    value, a kit that goes in part says so by its whole kits (0), counted by every part it needs,
--    and one whose parts have no values names the worth of the kit they are a part of.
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
           'cancelledAt', case when d.state = 'cancelled' then d.state_changed_at end,
           'vehicleNo', d.vehicle_no,
           'driverName', d.driver_name,
           'consignmentValue', case when d.kind = 'transfer' then null else d.consignment_value::text end,
           'fromHub', pg_catalog.jsonb_build_object('code', fw.code, 'name', fw.name,
                     'address', fw.address, 'pin', fw.pin_code),
           'toHub', case when tw.id is null then null
                         else pg_catalog.jsonb_build_object('code', tw.code, 'name', tw.name,
                     'address', tw.address, 'pin', tw.pin_code) end,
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
                 -- A delivery: one row per order line (a kit's components under it, each at its
                 -- own value). A kit whose parts have none is worth its whole kits where the
                 -- dispatch carries nothing else of it; else the line says what it is a part of.
                 select sol.position as pos, sol.sku,
                        pg_catalog.jsonb_build_object(
                          'sku', sol.sku,
                          'description', sol.description,
                          'hsn', sol.hsn,
                          'unit', sol.unit,
                          'kit', sol.kit_id is not null,
                          'qty', case when sol.kit_id is null then g.qty_picked::text
                                      else k.whole::text end,
                          'value', case when g.kit_value is null then g.value::text
                                        when k.even then g.kit_value::text end,
                          'partOfValue', case when g.kit_value is not null and not k.even
                                              then g.kit_value::text end,
                          'serials', case when sol.kit_id is null then coalesce((
                              select pg_catalog.jsonb_agg(s.serial_no order by s.serial_no)
                                from public.dispatch_serials ds join public.serials s on s.id = ds.serial_id
                               where ds.dispatch_line_id = any (g.ids)), '[]'::jsonb)
                                     else '[]'::jsonb end,
                          'components', case when sol.kit_id is null then '[]'::jsonb else (
                              select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
                                       'sku', i.sku, 'description', i.name, 'unit', i.unit,
                                       'qty', cl.qty_picked::text,
                                       'value', cl.value::text,
                                       'serials', coalesce((
                                          select pg_catalog.jsonb_agg(s.serial_no order by s.serial_no)
                                            from public.dispatch_serials ds
                                            join public.serials s on s.id = ds.serial_id
                                           where ds.dispatch_line_id = cl.id), '[]'::jsonb))
                                       order by cl.position)
                                from public.dispatch_lines cl join public.items i on i.id = cl.item_id
                               where cl.id = any (g.ids)) end) as line
                   from public.sales_order_lines sol
                   cross join lateral (
                     select pg_catalog.array_agg(dl.id) as ids, max(dl.qty_picked) as qty_picked,
                            sum(dl.value) as value, max(dl.kit_value) as kit_value
                       from public.dispatch_lines dl
                      where dl.dispatch_id = d.id and dl.sales_order_line_id = sol.id
                        and dl.qty_picked > 0) g
                   -- Whole kits in this dispatch, by every part the kit needs, and whether it
                   -- carries whole kits only.
                   cross join lateral (
                     select pg_catalog.floor(min(x.kits)) as whole,
                            min(x.kits) = max(x.kits)
                              and min(x.kits) = pg_catalog.floor(min(x.kits)) as even
                       from (select coalesce(dl.qty_picked, 0) * sol.qty / rn.qty_needed as kits
                               from public.reservation_needs rn
                               left join public.dispatch_lines dl
                                 on dl.dispatch_id = d.id and dl.sales_order_line_id = sol.id
                                and dl.item_id = rn.item_id
                              where rn.sales_order_line_id = sol.id) x) k
                  where sol.sales_order_id = d.sales_order_id and g.ids is not null
                 union all
                 -- A transfer: one row per item, no value.
                 select dl.position, i.sku,
                        pg_catalog.jsonb_build_object(
                          'sku', i.sku, 'description', i.name, 'hsn', i.hsn, 'unit', i.unit,
                          'kit', false, 'qty', dl.qty_picked::text, 'value', null,
                          'partOfValue', null,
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
