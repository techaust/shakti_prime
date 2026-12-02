-- J10 DISCOM packs (docs/03-roadmap-appendix/phase4.md §8.3, PRD PRJ-03): row security, the
-- guard, the file purpose, and the three definers that ask for a pack, record its PDF and read
-- what it prints.
--
-- A pack is read with its project: projects.read for the company, or at `own` scope by the
-- project's owner or a person on it (app.project_is_mine()), on both pools, as
-- subsidy_applications is. No request role inserts or updates one:
-- * app.request_discom_pack() adds a pack for a person who writes the project, for a gate of a
--   running PM Surya Ghar flow at its stage;
-- * app.attach_discom_pack() records the render worker's ready `discom_pack_pdf` file on it, once;
-- * app.discom_pack_for_print() is the worker's read of what the pack prints, from the records
--   only: no price, rate or cost, and no document's content, number or digits.
-- A pack's file is read only through its pack (files_discom_pack_read).

-- 1. discom_packs
alter table discom_packs enable row level security;
--> statement-breakpoint
alter table discom_packs force row level security;
--> statement-breakpoint
create policy discom_packs_read on discom_packs for select to app_user, app_reader using (
  entity_id = any ((select app.entity_ids())::int[])
  and ((select app.has_perm('projects.read:entity'))
       or ((select app.has_perm('projects.read:own')) and app.project_is_mine(project_id))));
--> statement-breakpoint
revoke all on discom_packs
  from public, app_user, app_reader, readonly_reporter, auth_service, outbox_publisher, webhook_receiver;
--> statement-breakpoint
grant select on discom_packs to app_user, app_reader;
--> statement-breakpoint

-- 2. The guard: a pack is never removed, and changes once, from preparing to ready with its file
--    and when, nothing else of it changing; whoever writes (the definers included).
create or replace function app.discom_packs_guard() returns trigger
  language plpgsql set search_path = '' as $$
begin
  if tg_op = 'DELETE' then
    raise exception 'a DISCOM pack is kept' using errcode = '42501';
  end if;
  if old.state <> 'preparing' or new.state <> 'ready' or new.file_id is null or new.ready_at is null
     or (new.id, new.entity_id, new.project_id, new.gate_id, new.gate, new.reason, new.requested_by,
         new.requested_at)
        is distinct from
        (old.id, old.entity_id, old.project_id, old.gate_id, old.gate, old.reason, old.requested_by,
         old.requested_at) then
    raise exception 'a DISCOM pack changes only once, when its file is ready' using errcode = '42501';
  end if;
  return new;
end
$$;
--> statement-breakpoint
revoke execute on function app.discom_packs_guard() from public, readonly_reporter;
--> statement-breakpoint
create trigger discom_packs_guard before update or delete on discom_packs
  for each row execute function app.discom_packs_guard();
--> statement-breakpoint

-- 3. The file purposes: J6's latest definition (0337) with `discom_pack_pdf`, which only the render
--    worker stores and which no generic rule reads (files_discom_pack_read below);
--    packages/domain/src/files/purposes.ts mirrors it and a test compares the two.
create or replace function app.file_purpose_grant(p_purpose text, p_access text) returns text
language sql immutable parallel safe set search_path = '' as $$
  select case p_access
    when 'write' then case p_purpose
      when 'import' then 'imports.write:entity'
      when 'quote_pdf' then 'files.process:entity'
      when 'signed_quote' then 'sales.quote.send:own'
      when 'entity_logo' then 'admin.entities.write:all'
      when 'letterhead' then 'admin.entities.write:all'
      when 'print_proof' then 'files.process:entity'
      when 'knowledge' then 'knowledge.vault.write:all'
      when 'consent_evidence' then 'crm.account.write:own'
      when 'vendor_quote' then 'procurement.rate.read:entity'
      when 'label_sheet' then 'files.process:entity'
      when 'proforma_pdf' then 'files.process:entity'
      when 'purchase_order_pdf' then 'files.process:entity'
      when 'customer_document' then 'documents.write:own'
      when 'arrival_photo' then 'inventory.dispatch.write:entity'
      when 'challan_pdf' then 'files.process:entity'
      when 'attendance_selfie' then 'hr.attendance.record:own'
      when 'expense_receipt' then 'finance.expense.submit:own'
      when 'qc_photo' then 'projects.write:own'
      when 'discom_pack_pdf' then 'files.process:entity'
    end
    when 'read' then case p_purpose
      when 'import' then 'imports.write'
      when 'quote_pdf' then 'crm.lead.read'
      when 'signed_quote' then 'crm.lead.read'
      when 'entity_logo' then 'company'
      when 'letterhead' then 'company'
      when 'print_proof' then 'admin.entities.write'
      when 'consent_evidence' then 'crm.account.write'
      when 'vendor_quote' then 'procurement.rate.read'
      when 'label_sheet' then 'inventory.stock.move'
      when 'proforma_pdf' then 'finance.read'
      when 'purchase_order_pdf' then 'procurement.rate.read'
      when 'arrival_photo' then 'inventory.stock.read'
      when 'challan_pdf' then 'inventory.stock.read'
      when 'attendance_selfie' then 'hr.attendance.record'
      when 'expense_receipt' then 'finance.expense.submit'
      when 'qc_photo' then 'projects.read'
    end
  end
$$;
--> statement-breakpoint
-- A pack's PDF reaches whoever reads the pack that names it (the project's readers), on both
-- pools; the render worker reads what it stores through files_read.
create policy files_discom_pack_read on files for select to app_user, app_reader using (
  purpose = 'discom_pack_pdf'
  and entity_id = any ((select app.entity_ids())::int[])
  and exists (select 1 from discom_packs k
               where k.file_id = files.id and k.entity_id = files.entity_id));
--> statement-breakpoint

-- 4. app.request_discom_pack(gate, reason): a new pack of a gate, for a person who writes the
--    project (projects.write for the company, or `own` on the project), for a gate of a PM Surya
--    Ghar flow that has not ended, at the flow's stage. `submitted` and `resubmitted` are asked in
--    the transaction that sent the gate, so the gate is sent; `prepared` in any state of the gate.
--    Answers the new pack's id.
create or replace function app.request_discom_pack(p_gate uuid, p_reason text) returns uuid
  language plpgsql volatile security definer set search_path = '' as $$
declare
  v_gate public.subsidy_gates%rowtype;
  v_flow text;
  v_stage text;
  v_id uuid;
begin
  if app.user_id() is null or not app.request_is_person() then
    raise exception 'only a person asks for a DISCOM pack' using errcode = '42501';
  end if;
  if not app.has_perm('projects.write:own') then
    raise exception 'projects.write is required' using errcode = '42501';
  end if;
  if p_reason is null or p_reason not in ('submitted', 'resubmitted', 'prepared') then
    raise exception 'a DISCOM pack is asked for a sending or by hand'
      using errcode = 'check_violation', constraint = 'discom_packs_reason_check';
  end if;
  select g.* into v_gate from public.subsidy_gates g
   where g.id = p_gate and g.entity_id = any (coalesce(app.entity_ids(), '{}'::int[]));
  if v_gate.id is null then
    raise exception 'subsidy gate not found' using errcode = '42501';
  end if;
  select p.flow into v_flow from public.projects p
   where p.id = v_gate.project_id and p.entity_id = v_gate.entity_id
     and (app.has_perm('projects.write:entity') or app.project_is_mine(p.id));
  if v_flow is null then
    raise exception 'project not found' using errcode = '42501';
  end if;
  if v_flow <> 'surya_ghar' then
    raise exception 'a standard project has no DISCOM pack'
      using errcode = 'check_violation', constraint = 'subsidy_flow_standard';
  end if;
  select a.state into v_stage from public.subsidy_applications a
   where a.id = v_gate.application_id;
  if v_stage in ('completed', 'cancelled') then
    raise exception 'the subsidy flow has ended'
      using errcode = 'check_violation', constraint = 'discom_pack_flow_ended';
  end if;
  if v_stage is distinct from v_gate.gate then
    raise exception 'the project is not at this gate''s stage'
      using errcode = 'check_violation', constraint = 'subsidy_gate_not_at_stage';
  end if;
  if p_reason <> 'prepared' and v_gate.state <> 'submitted' then
    raise exception 'a pack for a sending is asked once the gate is sent' using errcode = '42501';
  end if;
  insert into public.discom_packs (id, entity_id, project_id, gate_id, gate, reason, requested_by)
  values (app.uuid_v7(), v_gate.entity_id, v_gate.project_id, v_gate.id, v_gate.gate, p_reason,
          app.user_id())
  returning id into v_id;
  return v_id;
end
$$;
--> statement-breakpoint
revoke execute on function app.request_discom_pack(uuid, text) from public, readonly_reporter;
--> statement-breakpoint
grant execute on function app.request_discom_pack(uuid, text) to app_user;
--> statement-breakpoint

-- 5. app.attach_discom_pack(company, pack, file): the PDF the render worker recorded, on its pack:
--    a ready `discom_pack_pdf` file of the pack's company that no other pack names, on a pack of
--    the request being prepared. The same file again changes nothing. Only the worker principal
--    (files.process). Answers whether the pack now names the file.
create or replace function app.attach_discom_pack(p_entity smallint, p_pack uuid, p_file uuid)
  returns boolean
  language plpgsql volatile security definer set search_path = '' as $$
declare
  v_pack public.discom_packs%rowtype;
begin
  if app.user_id() is null or not app.has_perm('files.process:entity') then
    raise exception 'files.process is required' using errcode = '42501';
  end if;
  if not (p_entity = any (coalesce(app.entity_ids(), '{}'::int[]))) then
    raise exception 'the company is outside the request' using errcode = '42501';
  end if;
  select k.* into v_pack from public.discom_packs k
   where k.id = p_pack and k.entity_id = p_entity
   for update;
  if v_pack.id is null then
    return false;
  end if;
  if v_pack.file_id = p_file then
    return true;
  end if;
  if v_pack.state <> 'preparing'
     or not exists (select 1 from public.files f
                     where f.id = p_file and f.entity_id = p_entity
                       and f.purpose = 'discom_pack_pdf' and f.status = 'ready'
                       and f.deleted_at is null)
     or exists (select 1 from public.discom_packs o where o.file_id = p_file) then
    return false;
  end if;
  update public.discom_packs k
     set state = 'ready', file_id = p_file, ready_at = pg_catalog.now()
   where k.id = p_pack;
  return true;
end
$$;
--> statement-breakpoint
revoke execute on function app.attach_discom_pack(smallint, uuid, uuid) from public, readonly_reporter;
--> statement-breakpoint
grant execute on function app.attach_discom_pack(smallint, uuid, uuid) to app_user;
--> statement-breakpoint

-- 6. app.discom_pack_for_print(pack): what a pack prints, for the render worker (files.process)
--    of the pack's company only, from the records alone:
--    * the project's number, the gate and when the pack was asked for;
--    * the customer's name and the project's site;
--    * the application's DISCOM, consumer number, portal number and sanctioned load;
--    * the order's modules, inverters, structures, cables and batteries, kits counted through
--      their components (as app.subsidy_module_lines() counts them), with their specifications;
--    * the rooftop sizing the order's quote names;
--    * the serials of the order's delivered dispatches;
--    * the requirements of the gate's stage, each with when its document was filed.
--    Never a price, rate, cost or value, and never a document's content, kind, number or digits.
create or replace function app.discom_pack_for_print(p_pack uuid) returns jsonb
  language plpgsql stable security definer set search_path = '' as $$
declare
  v_out jsonb;
begin
  if app.user_id() is null or not app.has_perm('files.process:entity') then
    raise exception 'files.process is required' using errcode = '42501';
  end if;
  select pg_catalog.jsonb_build_object(
           'id', k.id,
           'entityId', k.entity_id,
           'projectId', p.id,
           'projectNo', p.project_no,
           'gate', k.gate,
           'reason', k.reason,
           'requestedAt', k.requested_at,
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
                and r.step_key = k.gate and r.active), '[]'::jsonb))
    into v_out
    from public.discom_packs k
    join public.projects p on p.id = k.project_id and p.entity_id = k.entity_id
    join public.subsidy_gates g on g.id = k.gate_id
    join public.subsidy_applications a on a.id = g.application_id
    join public.accounts ac on ac.id = p.account_id
    left join public.customer_sites cs on cs.id = p.site_id
    left join public.sales_orders so on so.id = p.sales_order_id
    left join public.quotes q on q.id = so.quote_id
    left join public.sizings sz on sz.id = q.sizing_id and sz.kind = 'rooftop'
   where k.id = p_pack
     and k.entity_id = any (coalesce(app.entity_ids(), '{}'::int[]));
  if v_out is null then
    raise exception 'DISCOM pack not found'
      using errcode = 'check_violation', constraint = 'discom_pack_missing';
  end if;
  return v_out;
end
$$;
--> statement-breakpoint
revoke execute on function app.discom_pack_for_print(uuid) from public, readonly_reporter;
--> statement-breakpoint
grant execute on function app.discom_pack_for_print(uuid) to app_user, app_reader;
