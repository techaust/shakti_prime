-- What four papers print that their definers did not answer (docs/03-roadmap-appendix/phase5.md §6.1,
-- phase4.md §9.1, phase3.md §7.2 and §8.1), and the second PDF of a challan whose dispatch was
-- cancelled. The four readers stand as they did, with the fields named below: the render worker alone
-- may call them (files.process, or procurement.po.print for the purchase order), for a paper of the
-- request's company, and none writes.

-- 1. A proforma asks for what is due now: what was paid of each payment, the day it fell due and what
--    the customer's loan must reach first while it holds the payment back; and one that was cancelled
--    says when.
create or replace function app.proforma_for_print(p_proforma uuid) returns jsonb
  language plpgsql stable security definer set search_path = '' as $$
declare
  v_proforma jsonb;
begin
  if app.user_id() is null or not app.has_perm('files.process:entity') then
    raise exception 'files.process is required' using errcode = '42501';
  end if;
  select pg_catalog.jsonb_build_object(
           'id', p.id,
           'entityId', p.entity_id,
           'proformaNo', p.proforma_no,
           'state', p.state,
           'createdAt', p.created_at,
           'cancelledAt', p.cancelled_at,
           'soNo', so.so_no,
           'placeOfSupplyState', p.place_of_supply_state,
           'supplyKind', p.supply_kind,
           'subtotal', p.subtotal::text,
           'cgst', p.cgst::text,
           'sgst', p.sgst::text,
           'igst', p.igst::text,
           'roundOff', p.round_off::text,
           'grandTotal', p.grand_total::text,
           'customerName', a.name,
           'customerGstin', a.gstin,
           'site', case when cs.id is null then null else pg_catalog.jsonb_build_object(
                     'address', cs.address, 'village', cs.village, 'tehsil', cs.tehsil,
                     'district', cs.district, 'pin', cs.pin) end,
           'preparedBy', pr.display_name,
           'lines', (select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
                              'position', l.position,
                              'sku', l.sku,
                              'description', l.description,
                              'unit', l.unit,
                              'qty', l.qty::text,
                              'unitPrice', l.unit_price::text,
                              'hsn', l.hsn,
                              'taxRatePct', l.tax_rate_pct::text,
                              'goodsRatePct', l.goods_rate_pct::text,
                              'servicesRatePct', l.services_rate_pct::text,
                              'taxableValue', l.taxable_value::text,
                              'cgst', l.cgst::text,
                              'sgst', l.sgst::text,
                              'igst', l.igst::text) order by l.position), '[]'::jsonb)
                       from public.proforma_lines l where l.proforma_id = p.id),
           'milestones', (select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
                                   'label', m.label,
                                   'amount', m.amount::text,
                                   'paidAmount', m.paid_amount::text,
                                   'dueRule', m.due_rule,
                                   'dueDays', m.due_days,
                                   'dueOn', m.due_on,
                                   'state', m.state,
                                   'waitsForLoan', case
                                     when m.state in ('pending', 'due', 'part_paid')
                                          and app.payment_milestone_loan_held(m.sales_order_id, m.loan_gate)
                                       then m.loan_gate end) order by m.seq), '[]'::jsonb)
                            from public.payment_milestones m
                           where m.sales_order_id = p.sales_order_id))
    into v_proforma
    from public.proformas p
    join public.sales_orders so on so.id = p.sales_order_id
    join public.accounts a on a.id = so.account_id
    left join public.customer_sites cs on cs.id = so.site_id
    left join public.principals pr on pr.id = p.created_by
   where p.id = p_proforma
     and p.entity_id = any (coalesce(app.entity_ids(), '{}'::int[]));
  return v_proforma;
end
$$;
--> statement-breakpoint
revoke execute on function app.proforma_for_print(uuid) from public, readonly_reporter;
--> statement-breakpoint
grant execute on function app.proforma_for_print(uuid) to app_user, app_reader;
--> statement-breakpoint

-- 2. A handover kit's other items are counted in their own unit.
create or replace function app.handover_kit_for_print(p_handover uuid) returns jsonb
  language plpgsql stable security definer set search_path = '' as $$
declare
  v_out jsonb;
begin
  if app.user_id() is null or not app.has_perm('files.process:entity') then
    raise exception 'files.process is required' using errcode = '42501';
  end if;
  select pg_catalog.jsonb_build_object(
           'id', h.id,
           'entityId', h.entity_id,
           'projectId', p.id,
           'projectNo', p.project_no,
           'soNo', so.so_no,
           'flow', p.flow,
           'handedOverAt', h.handed_over_at,
           'customerName', a.name,
           'site', case when cs.id is null then null else pg_catalog.jsonb_build_object(
                     'village', cs.village, 'district', cs.district, 'pin', cs.pin,
                     'stateCode', cs.state_code) end,
           'cmc', (select pg_catalog.jsonb_build_object('startsOn', c.starts_on, 'endsOn', c.ends_on)
                     from public.cmc_register c
                    where c.project_id = p.id and c.renewed_from_id is null),
           'serials', coalesce((
             select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
                      'itemName', x.item_name, 'serialNo', x.serial_no,
                      'startsOn', x.warranty_starts_on, 'endsOn', x.warranty_until)
                      order by x.item_name, x.serial_no)
               from (select distinct s.id, i.name as item_name, s.serial_no, s.warranty_starts_on,
                                     s.warranty_until
                       from public.dispatches d
                       join public.dispatch_serials ds on ds.dispatch_id = d.id
                       join public.serials s on s.id = ds.serial_id
                       join public.items i on i.id = s.item_id
                      where d.sales_order_id = p.sales_order_id and d.entity_id = p.entity_id
                        and d.kind in ('delivery', 'collect') and d.state = 'delivered'
                        and s.state = 'with_customer' and s.account_id = p.account_id) x),
             '[]'::jsonb),
           'items', coalesce((
             select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
                      'name', i.name, 'qty', q.qty::text, 'unit', i.unit) order by i.name)
               from (select dl.item_id, sum(dl.qty_picked) as qty
                       from public.dispatch_lines dl
                       join public.dispatches d on d.id = dl.dispatch_id
                      where d.sales_order_id = p.sales_order_id and d.entity_id = p.entity_id
                        and d.kind in ('delivery', 'collect') and d.state = 'delivered'
                        and dl.qty_picked > 0
                      group by dl.item_id) q
               join public.items i on i.id = q.item_id
              where not i.is_serial_tracked), '[]'::jsonb),
           'certificates', (
             select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
                      'requirementKey', k.key,
                      'file', (select pg_catalog.jsonb_build_object(
                                        'id', f.id, 'key', f.key, 'contentType', f.content_type)
                                 from public.files f
                                where f.id = app.handover_certificate_file(p.id, k.key)))
                      order by k.pos)
               from (values (1, 'commissioning_report'), (2, 'net_meter_certificate')) as k(pos, key)))
    into v_out
    from public.project_handovers h
    join public.projects p on p.id = h.project_id and p.entity_id = h.entity_id
    join public.sales_orders so on so.id = p.sales_order_id
    join public.accounts a on a.id = p.account_id
    left join public.customer_sites cs on cs.id = p.site_id
   where h.id = p_handover
     and h.entity_id = any (coalesce(app.entity_ids(), '{}'::int[]));
  if v_out is null then
    raise exception 'the handover is not visible to the printer'
      using errcode = 'check_violation', constraint = 'project_handover_missing';
  end if;
  return v_out;
end
$$;
--> statement-breakpoint
revoke execute on function app.handover_kit_for_print(uuid) from public, readonly_reporter;
--> statement-breakpoint
grant execute on function app.handover_kit_for_print(uuid) to app_user, app_reader;
--> statement-breakpoint

-- 3. A challan whose dispatch was cancelled says when.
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

-- 4. A purchase order cancelled after its approval says when; why is never printed.
create or replace function app.purchase_order_for_print(p_order uuid, p_version int)
  returns jsonb
  language plpgsql stable security definer set search_path = '' as $$
declare
  v_order record;
begin
  if app.user_id() is null or not app.has_perm('procurement.po.print:all') then
    raise exception 'procurement.po.print is required to print a purchase order' using errcode = '42501';
  end if;
  select p.id, p.entity_id, p.vendor_id into v_order
    from public.purchase_orders p
   where p.id = p_order
     and p.entity_id = any (coalesce(app.entity_ids(), '{}'::int[]))
     and p.approved_at is not null
     and ((p_version = 1
           and p.state in ('approved', 'sent', 'partially_received', 'received', 'closed', 'cancelled'))
          or (p_version = 2 and p.state = 'cancelled'));
  if not found then
    return null;
  end if;
  return pg_catalog.jsonb_build_object(
    'cancelledAt', (select case when p.state = 'cancelled' then p.state_changed_at end
                      from public.purchase_orders p where p.id = v_order.id),
    'order', (
      select pg_catalog.to_jsonb(o) from (
        select p.id, p.entity_id as "entityId", p.po_no as "poNo", p.vendor_id as "vendorId",
               v.name as "vendorName", p.deliver_to_warehouse_id as "deliverToWarehouseId",
               w.name as "hubName", p.state, p.source, p.expected_at::text as "expectedAt",
               p.drafted_by as "draftedBy", d.display_name as "draftedByName",
               p.approved_by as "approvedBy", a.display_name as "approvedByName",
               p.approved_at as "approvedAt", p.sent_at as "sentAt", p.sent_via as "sentVia",
               p.cancel_reason as "cancelReason", p.close_reason as "closeReason",
               p.vendor_state_code as "vendorStateCode",
               p.place_of_supply_state_code as "placeOfSupplyStateCode", p.notes,
               p.created_at as "createdAt"
          from public.purchase_orders p
          join public.vendors v on v.id = p.vendor_id
          join public.warehouses w on w.id = p.deliver_to_warehouse_id
          left join public.principals d on d.id = p.drafted_by
          left join public.principals a on a.id = p.approved_by
         where p.id = v_order.id) o),
    'lines', coalesce((
      select pg_catalog.jsonb_agg(pg_catalog.to_jsonb(l) order by l."lineNo") from (
        select l.id, l.line_no as "lineNo", l.item_id as "itemId", i.sku, i.name as "itemName",
               i.is_serial_tracked as "isSerialTracked", i.serial_pattern as "serialPattern",
               l.qty::text as qty, l.purchase_unit as "purchaseUnit", i.unit as "stockUnit",
               l.unit_factor::text as "unitFactor", l.qty_received::text as "qtyReceived", l.hsn,
               l.tax_rate_id as "taxRateId", l.tax_rate_pct::text as "taxRatePct"
          from public.po_lines l join public.items i on i.id = l.item_id
         where l.po_id = v_order.id) l), '[]'::jsonb),
    'rates', coalesce((
      select pg_catalog.jsonb_agg(pg_catalog.to_jsonb(r)) from (
        select r.po_line_id as "poLineId", r.unit_rate::text as "unitRate", r.amount::text as amount,
               r.quote_id as "quoteId"
          from public.po_line_rates r join public.po_lines l on l.id = r.po_line_id
         where l.po_id = v_order.id) r), '[]'::jsonb),
    'company', (
      select pg_catalog.to_jsonb(c) from (
        select e.legal_name as "legalName", e.brand_name as "brandName", e.gstin,
               e.address_line1 as "line1", e.address_line2 as "line2", e.city, e.pin
          from public.entities e where e.id = v_order.entity_id) c),
    'hub', (
      select pg_catalog.to_jsonb(w) from (
        select w.address, w.pin_code as pin
          from public.purchase_orders p join public.warehouses w on w.id = p.deliver_to_warehouse_id
         where p.id = v_order.id) w),
    'vendor', (
      select pg_catalog.to_jsonb(v) from (
        select v.name, v.gstin, v.address_json as address
          from public.vendors v where v.id = v_order.vendor_id) v)
  );
end
$$;
--> statement-breakpoint
revoke execute on function app.purchase_order_for_print(uuid, int) from public, readonly_reporter, app_reader;
--> statement-breakpoint
grant execute on function app.purchase_order_for_print(uuid, int) to app_user;
--> statement-breakpoint

-- 5. app.attach_challan_pdf(company, challan, file, version): the PDF the render worker recorded, on
--    its challan: a ready challan_pdf file of the challan's company, on a challan of the request.
--    Version 1 is the challan as its dispatch was ready; version 2 is marked cancelled, and only a
--    cancelled dispatch's challan takes it. Each is attached once and never replaced, so both files
--    are kept; the same file again answers true and changes nothing. Only the worker principal
--    (files.process). Answers whether the challan now names the file.
drop function app.attach_challan_pdf(smallint, uuid, uuid);
--> statement-breakpoint
create or replace function app.attach_challan_pdf(p_entity smallint, p_challan uuid, p_file uuid,
                                                  p_version integer)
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
  if p_version = 1 then
    update public.delivery_challans c
       set pdf_file_id = p_file, updated_at = pg_catalog.now()
     where c.id = p_challan
       and c.entity_id = p_entity
       and (c.pdf_file_id is null or c.pdf_file_id = p_file)
       and c.cancelled_pdf_file_id is distinct from p_file
    returning c.pdf_file_id into v_attached;
  elsif p_version = 2 then
    update public.delivery_challans c
       set cancelled_pdf_file_id = p_file, updated_at = pg_catalog.now()
      from public.dispatches d
     where c.id = p_challan
       and c.entity_id = p_entity
       and d.id = c.dispatch_id
       and d.state = 'cancelled'
       and (c.cancelled_pdf_file_id is null or c.cancelled_pdf_file_id = p_file)
       and c.pdf_file_id is distinct from p_file
    returning c.cancelled_pdf_file_id into v_attached;
  end if;
  return v_attached is not null;
end
$$;
--> statement-breakpoint
revoke execute on function app.attach_challan_pdf(smallint, uuid, uuid, integer) from public, readonly_reporter;
--> statement-breakpoint
grant execute on function app.attach_challan_pdf(smallint, uuid, uuid, integer) to app_user;
