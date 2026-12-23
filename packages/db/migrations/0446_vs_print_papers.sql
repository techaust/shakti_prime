-- What two papers print that their definers did not answer (docs/03-roadmap-appendix/phase5.md §6.1,
-- phase4.md §9.1). Both stand as they did, with the fields named below: the render worker alone may
-- call them (files.process), for a paper of the request's company, and neither writes.

-- 1. A proforma asks for what is due now: what was paid of each payment and the day it fell due;
--    and one that was cancelled says when.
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
                                   'state', m.state) order by m.seq), '[]'::jsonb)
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
