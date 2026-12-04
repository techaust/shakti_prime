-- D2 fix round (review finding 4): a transfer's consignment value is what was picked at the
-- company's moving average, and the gate reads it. An item whose average is zero (stock gained or
-- opened at no cost) counted as ₹0 as an item with none did, so a transfer of uncosted stock left
-- with no e-way bill. app.dispatch_ready() now refuses a transfer while any picked item has no
-- moving average above zero in the company (dispatch_transfer_uncosted); the rest of its body is
-- as written before.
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
  update public.dispatches
     set state = 'ready', state_changed_at = pg_catalog.now(), consignment_value = v_value,
         vehicle_no = coalesce(p_vehicle, vehicle_no), driver_name = coalesce(p_driver, driver_name),
         driver_phone = coalesce(p_phone, driver_phone), updated_by = v_actor
   where id = p_id;
  return v_challan;
end
$$;
