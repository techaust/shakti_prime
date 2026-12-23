-- A delivery challan names the hub the goods left from and, for a transfer, the hub they go to, each
-- with its address and PIN code, so the driver and the guard at the gate can check both places. The
-- function is the challan's reader as it stood with the hubs' address and PIN code added.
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
