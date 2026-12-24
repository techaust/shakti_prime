-- What a paper would print without, asked before it is made (docs/03-roadmap-appendix/phase4.md
-- §8.3, §9.1): a person who may open a project's papers reads what the pack for the electricity
-- company and the handover kit would lack. The printers read the same records through the same
-- functions, so what a person is told is what the paper lacks. Nothing here writes.

-- 1. The records a pack is made of, for one gate. Called by the two functions below only: no role
--    holds it, and each of them checks its own caller first.
create or replace function app.discom_pack_records(p_gate uuid) returns jsonb
  language plpgsql stable security definer set search_path = '' as $$
declare
  v_out jsonb;
begin
  select pg_catalog.jsonb_build_object(
           'entityId', p.entity_id,
           'projectId', p.id,
           'projectNo', p.project_no,
           'gate', g.gate,
           'customerName', ac.name,
           'site', case when cs.id is null then null else pg_catalog.jsonb_build_object(
                     'address', cs.address, 'village', cs.village, 'tehsil', cs.tehsil,
                     'district', cs.district, 'pin', cs.pin, 'stateCode', cs.state_code,
                     'lat', cs.lat::text, 'lng', cs.lng::text) end,
           'connection', pg_catalog.jsonb_build_object(
                     'discom', a.discom,
                     'consumerNo', a.consumer_no,
                     'portalApplicationNo', a.portal_application_no,
                     'sanctionedLoadKw', a.sanctioned_load_kw::text,
                     'sanctionedLoadLocked', a.sanctioned_load_locked_at is not null),
           'lines', coalesce((
             select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
                      'itemId', i.id, 'name', i.name, 'sku', i.sku, 'category', i.category,
                      'qty', x.qty::text, 'isDcr', i.is_dcr, 'almmRef', i.almm_ref,
                      'specs', i.specs_json)
                    order by pg_catalog.array_position(
                               array['solar_module', 'inverter', 'structure', 'cable', 'battery']::text[],
                               i.category), i.name, i.id)
               from (select l.item_id, sum(l.qty) as qty
                       from (select ol.item_id, ol.qty
                               from public.sales_order_lines ol
                              where ol.sales_order_id = p.sales_order_id
                                and ol.entity_id = p.entity_id and ol.item_id is not null
                             union all
                             select c.item_id, ol.qty * c.qty
                               from public.sales_order_lines ol
                               join public.kit_components c on c.kit_id = ol.kit_id
                              where ol.sales_order_id = p.sales_order_id
                                and ol.entity_id = p.entity_id and ol.kit_id is not null) l
                      group by l.item_id) x
               join public.items i on i.id = x.item_id
              where i.category in ('solar_module', 'inverter', 'structure', 'cable', 'battery')),
             '[]'::jsonb),
           'sizing', case when sz.id is null then null else pg_catalog.jsonb_build_object(
                     'recommendedKwp', sz.result_json -> 'rooftop' -> 'recommendedKwp',
                     'moduleCount', sz.result_json -> 'rooftop' -> 'moduleCount') end,
           'delivered', exists (select 1 from public.dispatches d
                                 where d.sales_order_id = p.sales_order_id
                                   and d.entity_id = p.entity_id and d.state = 'delivered'),
           'serials', coalesce((
             select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
                      'itemId', i.id, 'itemName', i.name, 'serialNo', s.serial_no)
                    order by i.name, i.id, s.serial_no)
               from public.dispatches d
               join public.dispatch_serials ds on ds.dispatch_id = d.id
               join public.serials s on s.id = ds.serial_id
               join public.items i on i.id = s.item_id
              where d.sales_order_id = p.sales_order_id
                and d.entity_id = p.entity_id and d.state = 'delivered'), '[]'::jsonb),
           'documents', coalesce((
             select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
                      'requirementKey', r.requirement_key,
                      'mandatory', r.mandatory,
                      'filedAt', (select max(doc.filed_at) from public.documents doc
                                   where doc.entity_id = p.entity_id
                                     and doc.account_id = p.account_id
                                     and doc.unfiled_at is null
                                     and doc.requirement_key = r.requirement_key
                                     and doc.kind = any (r.accepted_kinds)
                                     and (doc.project_id is null or doc.project_id = p.id)))
                    order by r.position, r.requirement_key)
               from public.document_requirements r
              where r.entity_id = p.entity_id and r.flow = 'surya_ghar'
                and r.step_key = g.gate and r.active), '[]'::jsonb))
    into v_out
    from public.subsidy_gates g
    join public.projects p on p.id = g.project_id and p.entity_id = g.entity_id
    join public.subsidy_applications a on a.id = g.application_id
    join public.accounts ac on ac.id = p.account_id
    left join public.customer_sites cs on cs.id = p.site_id
    left join public.sales_orders so on so.id = p.sales_order_id
    left join public.quotes q on q.id = so.quote_id
    left join public.sizings sz on sz.id = q.sizing_id and sz.kind = 'rooftop'
   where g.id = p_gate;
  return v_out;
end
$$;
revoke execute on function app.discom_pack_records(uuid)
  from public, app_user, app_reader, readonly_reporter;
--> statement-breakpoint

-- 2. The render worker's read of a pack, as it stood: the pack's own fields over its gate's records.
create or replace function app.discom_pack_for_print(p_pack uuid) returns jsonb
  language plpgsql stable security definer set search_path = '' as $$
declare
  v_out jsonb;
begin
  if app.user_id() is null or not app.has_perm('files.process:entity') then
    raise exception 'files.process is required' using errcode = '42501';
  end if;
  select app.discom_pack_records(k.gate_id) || pg_catalog.jsonb_build_object(
           'id', k.id,
           'entityId', k.entity_id,
           'gate', k.gate,
           'reason', k.reason,
           'requestedAt', k.requested_at)
    into v_out
    from public.discom_packs k
   where k.id = p_pack
     and k.entity_id = any (coalesce(app.entity_ids(), '{}'::int[]));
  if v_out is null then
    raise exception 'DISCOM pack not found'
      using errcode = 'check_violation', constraint = 'discom_pack_missing';
  end if;
  return v_out;
end
$$;
revoke execute on function app.discom_pack_for_print(uuid) from public, readonly_reporter;
--> statement-breakpoint
grant execute on function app.discom_pack_for_print(uuid) to app_user, app_reader;
--> statement-breakpoint

-- 3. Whether the caller may open a project's papers: a person who reads the customer and the
--    project, as the packs' and the kit's own row security asks. A project outside the request
--    answers no. Called by the functions below only.
create or replace function app.may_open_project_papers(p_project uuid) returns boolean
  language sql stable security definer set search_path = '' as $$
  select app.request_is_person()
     and app.has_perm('crm.account.read:own')
     and exists (select 1 from public.projects p
                  where p.id = p_project
                    and p.entity_id = any (coalesce(app.entity_ids(), '{}'::int[]))
                    and (app.has_perm('projects.read:entity')
                         or (app.has_perm('projects.read:own') and app.project_is_mine(p.id))))
$$;
revoke execute on function app.may_open_project_papers(uuid)
  from public, app_user, app_reader, readonly_reporter;
--> statement-breakpoint

-- 4. A gate's records before its pack is made, for a person who could open the pack.
create or replace function app.discom_pack_preview(p_gate uuid) returns jsonb
  language plpgsql stable security definer set search_path = '' as $$
begin
  if app.may_open_project_papers(
       (select g.project_id from public.subsidy_gates g where g.id = p_gate)) is not true then
    raise exception 'reading the project and its customer is required' using errcode = '42501';
  end if;
  return app.discom_pack_records(p_gate);
end
$$;
revoke execute on function app.discom_pack_preview(uuid) from public, readonly_reporter;
--> statement-breakpoint
grant execute on function app.discom_pack_preview(uuid) to app_user, app_reader;
--> statement-breakpoint

-- 5. The file the kit prints for a certificate: the project's newest filed copy, else the
--    customer's; null when none is filed. Called by the two functions below only.
create or replace function app.handover_certificate_file(p_project uuid, p_key text) returns uuid
  language sql stable security definer set search_path = '' as $$
  select f.id
    from public.projects p
    join public.documents doc on doc.entity_id = p.entity_id and doc.requirement_key = p_key
    join public.files f on f.id = doc.file_id and f.entity_id = doc.entity_id
   where p.id = p_project
     and doc.unfiled_at is null and not doc.sensitive
     and doc.kind not in ('identity_proof', 'bank_proof')
     and (doc.project_id = p.id or (doc.project_id is null and doc.account_id = p.account_id))
     and f.status = 'ready' and f.deleted_at is null
     and f.content_type in ('image/jpeg', 'image/png', 'image/webp', 'application/pdf')
   order by (doc.project_id is not null) desc, doc.filed_at desc, doc.id desc
   limit 1
$$;
revoke execute on function app.handover_certificate_file(uuid, text)
  from public, app_user, app_reader, readonly_reporter;
--> statement-breakpoint

-- 6. The render worker's read of a kit, as it stood, its certificates from the function above.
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
                      'name', i.name, 'qty', q.qty::text) order by i.name)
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

-- 7. What a project's kit would lack, before or after the handover, for a person who could open it:
--    the products whose warranty has no dates (before the handover, those whose item records no
--    warranty months), and the certificates the company asks for in this flow with no copy filed.
create or replace function app.handover_kit_gaps(p_project uuid) returns jsonb
  language plpgsql stable security definer set search_path = '' as $$
begin
  if app.may_open_project_papers(p_project) is not true then
    raise exception 'reading the project and its customer is required' using errcode = '42501';
  end if;
  return (
    select pg_catalog.jsonb_build_object(
             'handedOver', h.id is not null,
             'warranties', coalesce((
               select pg_catalog.jsonb_agg(x.name order by x.name)
                 from (select distinct i.name
                         from public.dispatches d
                         join public.dispatch_serials ds on ds.dispatch_id = d.id
                         join public.serials s on s.id = ds.serial_id
                         join public.items i on i.id = s.item_id
                        where d.sales_order_id = p.sales_order_id and d.entity_id = p.entity_id
                          and d.kind in ('delivery', 'collect') and d.state = 'delivered'
                          and s.state = 'with_customer' and s.account_id = p.account_id
                          and s.warranty_until is null
                          and (h.id is not null or i.warranty_months is null)) x), '[]'::jsonb),
             'certificates', coalesce((
               select pg_catalog.jsonb_agg(k.key order by k.pos)
                 from (values (1, 'commissioning_report'), (2, 'net_meter_certificate')) as k(pos, key)
                where app.handover_certificate_file(p.id, k.key) is null
                  and exists (select 1 from public.document_requirements r
                               where r.entity_id = p.entity_id and r.flow = p.flow
                                 and r.requirement_key = k.key and r.active)), '[]'::jsonb))
      from public.projects p
      left join public.project_handovers h on h.project_id = p.id and h.entity_id = p.entity_id
     where p.id = p_project);
end
$$;
revoke execute on function app.handover_kit_gaps(uuid) from public, readonly_reporter;
--> statement-breakpoint
grant execute on function app.handover_kit_gaps(uuid) to app_user, app_reader;
