-- D2 the delivery's order step (docs/runs/phase3/d2-dispatch.md): app.dispatch_deliver() answers the
-- state the order moved from beside its event, so the command fires the sales order machine from
-- that state. The function is the dispatch migration's with that one change.
create or replace function app.dispatch_deliver(p_id uuid, p_photo uuid)
  returns jsonb
  language plpgsql volatile security definer set search_path = '' as $$
declare
  v_actor uuid := app.user_id();
  v_d public.dispatches;
  v_order record;
  v_receiving uuid;
  v_moves jsonb;
  v_ids uuid[] := '{}';
  v_complete boolean;
  v_event text;
  v_today date := (pg_catalog.timezone('Asia/Kolkata', pg_catalog.now()))::date;
begin
  if v_actor is null or not app.has_perm('inventory.dispatch.write:entity') then
    raise exception 'inventory.dispatch.write is required' using errcode = '42501';
  end if;
  v_d := app.dispatch_for_change(p_id);
  if v_d.state <> 'in_transit' then
    perform app.stock_refuse('dispatch_transition_not_allowed');
  end if;
  if p_photo is null
     or not exists (select 1 from public.files f
                     where f.id = p_photo and f.entity_id = v_d.entity_id
                       and f.purpose = 'arrival_photo' and f.status = 'ready'
                       and f.deleted_at is null and f.created_by = v_actor) then
    perform app.stock_refuse('arrival_photo_missing');
  end if;
  update public.dispatches
     set state = 'delivered', state_changed_at = pg_catalog.now(), delivered_at = pg_catalog.now(),
         arrival_photo_file_id = p_photo, updated_by = v_actor
   where id = p_id;

  if v_d.kind = 'transfer' then
    v_receiving := app.dispatch_hub_bin(v_d.to_warehouse_id, 'receiving', 'dispatch_receiving_bin_missing');
    select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
             'reason', 'transfer', 'entity_id', v_d.entity_id, 'item_id', x.item_id,
             'serial_id', x.serial_id, 'from_bin_id', x.to_bin_id, 'to_bin_id', v_receiving,
             'qty', x.qty, 'ref_type', 'dispatch', 'ref_id', p_id)
             order by x.item_id, x.serial_id)
      into v_moves
      from (select m.item_id, m.serial_id, m.to_bin_id, sum(m.qty) as qty
              from public.stock_movements m
             where m.ref_type = 'dispatch' and m.ref_id = p_id and m.reason = 'issue'
             group by m.item_id, m.serial_id, m.to_bin_id) x;
    v_ids := app.stock_move(v_moves);
    return pg_catalog.jsonb_build_object('movementIds', pg_catalog.to_jsonb(v_ids), 'orderEvent', null,
                                         'orderFrom', null);
  end if;

  select so.id, so.account_id, so.site_id, so.state into v_order
    from public.sales_orders so where so.id = v_d.sales_order_id;
  update public.serials s
     set state = 'with_customer', bin_id = null, state_changed_at = pg_catalog.now(),
         account_id = v_order.account_id, site_id = v_order.site_id,
         delivered_at = pg_catalog.now(),
         warranty_until = case when i.warranty_months is null then null
                               else (v_today + pg_catalog.make_interval(months => i.warranty_months))::date end,
         updated_by = v_actor
    from public.dispatch_serials ds, public.items i
   where ds.dispatch_id = p_id and s.id = ds.serial_id and i.id = s.item_id
     and s.state = 'in_transit';
  select coalesce(bool_and(coalesce(d.delivered, 0) >= rn.qty_needed), true) into v_complete
    from public.reservation_needs rn
    left join lateral (
      select sum(dl.qty_picked) as delivered
        from public.dispatch_lines dl
        join public.dispatches dd on dd.id = dl.dispatch_id
       where dd.sales_order_id = rn.sales_order_id and dd.state = 'delivered'
         and dl.sales_order_line_id = rn.sales_order_line_id and dl.item_id = rn.item_id) d on true
   where rn.sales_order_id = v_d.sales_order_id;
  if v_order.state in ('confirmed', 'partially_dispatched') then
    v_event := case when v_complete then 'dispatch.complete' else 'dispatch.partial' end;
    update public.sales_orders
       set state = case when v_complete then 'dispatched' else 'partially_dispatched' end,
           state_changed_at = case when state = case when v_complete then 'dispatched'
                                                     else 'partially_dispatched' end
                                   then state_changed_at else pg_catalog.now() end,
           updated_by = v_actor
     where id = v_d.sales_order_id;
  end if;
  return pg_catalog.jsonb_build_object('movementIds', pg_catalog.to_jsonb(v_ids), 'orderEvent', v_event,
                                       'orderFrom', v_order.state);
end
$$;
