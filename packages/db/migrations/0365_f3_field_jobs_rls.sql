-- F3 field jobs in the app (docs/03-roadmap-appendix/phase4.md §8.4, docs/runs/phase4/f3-field-jobs.md):
-- row security and grants of surveys, survey_photos and project_signatures; the file purposes of
-- the survey photo, the signature and the engineer's arrival photo; the arrival of a delivery by
-- the engineer on its job (inventory.dispatch.arrive, a new event of the dispatch machine) through
-- the delivery body D2's app.dispatch_deliver() shares; the engineer's view of their jobs'
-- dispatches; the customer's phone as its last four digits and the Project Manager's name; the
-- people of a confirmed visit put on its project; and J3's site photos met by tagged survey photos.

-- 1. surveys: read with the project; started and edited by whoever writes the project (a Field
--    Engineer on their own jobs), as themselves, on a project in progress; submitted once. Never
--    by an agent or the platform (app.surveys_guard()).
create trigger set_updated_at before update on surveys for each row execute function app.set_updated_at();
--> statement-breakpoint
alter table surveys enable row level security;
--> statement-breakpoint
alter table surveys force row level security;
--> statement-breakpoint
create policy surveys_read on surveys for select to app_user, app_reader using (
  entity_id = any ((select app.entity_ids())::int[])
  and exists (select 1 from projects p where p.id = surveys.project_id));
--> statement-breakpoint
create policy surveys_insert on surveys for insert to app_user with check (
  entity_id = any ((select app.entity_ids())::int[])
  and created_by = (select app.user_id())
  and engineer_id = (select app.user_id())
  and state = 'open'
  and exists (select 1 from projects p
               where p.id = surveys.project_id
                 and p.entity_id = surveys.entity_id
                 and p.state = 'active'
                 and ((select app.has_perm('projects.write:entity'))
                      or ((select app.has_perm('projects.write:own')) and app.project_is_mine(p.id)))));
--> statement-breakpoint
create policy surveys_update on surveys for update to app_user
  using (entity_id = any ((select app.entity_ids())::int[])
         and state = 'open'
         and exists (select 1 from projects p
                      where p.id = surveys.project_id
                        and p.state = 'active'
                        and ((select app.has_perm('projects.write:entity'))
                             or ((select app.has_perm('projects.write:own')) and app.project_is_mine(p.id)))))
  with check (entity_id = any ((select app.entity_ids())::int[])
              and updated_by = (select app.user_id())
              and (state = 'open' or submitted_by = (select app.user_id())));
--> statement-breakpoint
-- When each answer last changed and by whom, so an edit made offline merges field by field
-- (`field_newer_on_server` only for an answer someone else changed after the engineer did). Kept
-- on every write; a value the statement sets itself is replaced, so nobody writes a stamp by hand.
create or replace function app.surveys_stamp_fields() returns trigger
  language plpgsql set search_path = '' as $$
declare
  v_stamp jsonb := pg_catalog.jsonb_build_object('at', pg_catalog.now(), 'by', app.user_id());
  v_stamps jsonb := case when tg_op = 'UPDATE' then coalesce(old.field_changed_at, '{}'::jsonb)
                         else '{}'::jsonb end;
  v_old jsonb := case when tg_op = 'UPDATE' then old.answers_json else '{}'::jsonb end;
  v_key text;
begin
  for v_key in
    select k from pg_catalog.jsonb_object_keys(new.answers_json) k
    union
    select k from pg_catalog.jsonb_object_keys(v_old) k
  loop
    if (new.answers_json -> v_key) is distinct from (v_old -> v_key) then
      v_stamps := v_stamps || pg_catalog.jsonb_build_object(v_key, v_stamp);
    end if;
  end loop;
  new.field_changed_at := v_stamps;
  return new;
end
$$;
--> statement-breakpoint
revoke execute on function app.surveys_stamp_fields() from public, readonly_reporter;
--> statement-breakpoint
create trigger surveys_stamp_fields before insert or update on surveys
  for each row execute function app.surveys_stamp_fields();
--> statement-breakpoint
-- A person's alone; a survey keeps its project, kind and engineer, and a submitted one is final
-- (no reopen in Phase 4). Each of the three guards refuses a request that names a caller who is not
-- a person (an agent, the platform or a voice session), as J6's app.qc_inspections_guard() does; a
-- statement with no caller at all is the table owner's own (a migration, the suites' fixtures),
-- which every policy already refuses to a request role, since each asks for the caller as the
-- row's author.
create or replace function app.surveys_guard() returns trigger
  language plpgsql security definer set search_path = '' as $$
begin
  if app.user_id() is not null and not app.request_is_person() then
    raise exception 'only a person records a survey' using errcode = 'insufficient_privilege';
  end if;
  if tg_op = 'UPDATE'
     and (old.state <> 'open'
          or (new.project_id, new.entity_id, new.kind, new.engineer_id, new.created_by)
             is distinct from (old.project_id, old.entity_id, old.kind, old.engineer_id, old.created_by)) then
    raise exception 'a submitted survey is final, and a survey keeps its project'
      using errcode = 'insufficient_privilege';
  end if;
  return new;
end
$$;
--> statement-breakpoint
revoke execute on function app.surveys_guard() from public, readonly_reporter;
--> statement-breakpoint
create trigger surveys_guard before insert or update on surveys
  for each row execute function app.surveys_guard();
--> statement-breakpoint

-- 2. survey_photos: read with the project; added to an open survey by whoever may edit it, each
--    the person's own checked `survey_photo` of the company; removed (marked, kept) only while the
--    survey is open.
alter table survey_photos enable row level security;
--> statement-breakpoint
alter table survey_photos force row level security;
--> statement-breakpoint
create policy survey_photos_read on survey_photos for select to app_user, app_reader using (
  entity_id = any ((select app.entity_ids())::int[])
  and exists (select 1 from projects p where p.id = survey_photos.project_id));
--> statement-breakpoint
create policy survey_photos_insert on survey_photos for insert to app_user with check (
  entity_id = any ((select app.entity_ids())::int[])
  and added_by = (select app.user_id())
  and removed_at is null
  and exists (select 1 from surveys s
               where s.id = survey_photos.survey_id
                 and s.project_id = survey_photos.project_id
                 and s.state = 'open')
  and exists (select 1 from projects p
               where p.id = survey_photos.project_id
                 and p.state = 'active'
                 and ((select app.has_perm('projects.write:entity'))
                      or ((select app.has_perm('projects.write:own')) and app.project_is_mine(p.id))))
  and exists (select 1 from files f
               where f.id = survey_photos.file_id
                 and f.entity_id = survey_photos.entity_id
                 and f.purpose = 'survey_photo'
                 and f.status not in ('pending', 'rejected')
                 and f.deleted_at is null
                 and f.created_by = (select app.user_id())));
--> statement-breakpoint
create policy survey_photos_remove on survey_photos for update to app_user
  using (entity_id = any ((select app.entity_ids())::int[])
         and removed_at is null
         and exists (select 1 from surveys s where s.id = survey_photos.survey_id and s.state = 'open')
         and exists (select 1 from projects p
                      where p.id = survey_photos.project_id
                        and p.state = 'active'
                        and ((select app.has_perm('projects.write:entity'))
                             or ((select app.has_perm('projects.write:own')) and app.project_is_mine(p.id)))))
  with check (removed_at is not null and removed_by = (select app.user_id()));
--> statement-breakpoint
create or replace function app.survey_photos_guard() returns trigger
  language plpgsql security definer set search_path = '' as $$
begin
  if app.user_id() is not null and not app.request_is_person() then
    raise exception 'only a person records a survey photo' using errcode = 'insufficient_privilege';
  end if;
  if tg_op = 'UPDATE'
     and (old.removed_at is not null
          or (new.survey_id, new.project_id, new.entity_id, new.file_id, new.requirement_code,
              new.added_by, new.added_at)
             is distinct from (old.survey_id, old.project_id, old.entity_id, old.file_id,
                               old.requirement_code, old.added_by, old.added_at)) then
    raise exception 'a survey photo is only removed, once' using errcode = 'insufficient_privilege';
  end if;
  return new;
end
$$;
--> statement-breakpoint
revoke execute on function app.survey_photos_guard() from public, readonly_reporter;
--> statement-breakpoint
create trigger survey_photos_guard before insert or update on survey_photos
  for each row execute function app.survey_photos_guard();
--> statement-breakpoint

-- 3. project_signatures: read with the project; recorded on the project's handover step by whoever
--    writes the project, as themselves, with their own checked `signature` file; append-only (a
--    new signature replaces the old one for display, and both are kept).
alter table project_signatures enable row level security;
--> statement-breakpoint
alter table project_signatures force row level security;
--> statement-breakpoint
create policy project_signatures_read on project_signatures for select to app_user, app_reader using (
  entity_id = any ((select app.entity_ids())::int[])
  and exists (select 1 from projects p where p.id = project_signatures.project_id));
--> statement-breakpoint
create policy project_signatures_insert on project_signatures for insert to app_user with check (
  entity_id = any ((select app.entity_ids())::int[])
  and recorded_by = (select app.user_id())
  and exists (select 1 from projects p
                join project_milestones m on m.project_id = p.id
               where p.id = project_signatures.project_id
                 and p.entity_id = project_signatures.entity_id
                 and p.state = 'active'
                 and m.id = project_signatures.milestone_id
                 and m.key = 'handover'
                 and ((select app.has_perm('projects.write:entity'))
                      or ((select app.has_perm('projects.write:own')) and app.project_is_mine(p.id))))
  and exists (select 1 from files f
               where f.id = project_signatures.file_id
                 and f.entity_id = project_signatures.entity_id
                 and f.purpose = 'signature'
                 and f.status not in ('pending', 'rejected')
                 and f.deleted_at is null
                 and f.created_by = (select app.user_id())));
--> statement-breakpoint
create or replace function app.project_signatures_guard() returns trigger
  language plpgsql security definer set search_path = '' as $$
begin
  if app.user_id() is not null and not app.request_is_person() then
    raise exception 'only a person records a signature' using errcode = 'insufficient_privilege';
  end if;
  return new;
end
$$;
--> statement-breakpoint
revoke execute on function app.project_signatures_guard() from public, readonly_reporter;
--> statement-breakpoint
create trigger project_signatures_guard before insert on project_signatures
  for each row execute function app.project_signatures_guard();
--> statement-breakpoint
create trigger project_signatures_append_only before update or delete on project_signatures
  for each row execute function app.raise_append_only();
--> statement-breakpoint

-- 4. Grants: a survey changes only in its answers and state; a photo only in its removal; a
--    signature never.
revoke all on surveys, survey_photos, project_signatures
  from public, app_user, app_reader, readonly_reporter, auth_service, outbox_publisher, webhook_receiver;
--> statement-breakpoint
grant select on surveys, survey_photos, project_signatures to app_user, app_reader;
--> statement-breakpoint
grant insert on surveys, survey_photos, project_signatures to app_user;
--> statement-breakpoint
grant update (answers_json, state, state_changed_at, submitted_at, submitted_by, updated_at, updated_by)
  on surveys to app_user;
--> statement-breakpoint
grant update (removed_at, removed_by) on survey_photos to app_user;
--> statement-breakpoint

-- 5. File purposes: a survey photo and the customer's signature are taken by whoever writes the
--    project (the engineer on it at `own` scope) and read with the project; the arrival photo is
--    taken by whoever records an arrival, now inventory.dispatch.arrive (every holder of
--    inventory.dispatch.write holds it for the company, and the Field Engineer for their own jobs).
--    Every earlier purpose as 0337 has it, and J10's `discom_pack_pdf` (0354), stored only by the
--    render worker.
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
      when 'arrival_photo' then 'inventory.dispatch.arrive:own'
      when 'challan_pdf' then 'files.process:entity'
      when 'attendance_selfie' then 'hr.attendance.record:own'
      when 'expense_receipt' then 'finance.expense.submit:own'
      when 'qc_photo' then 'projects.write:own'
      when 'discom_pack_pdf' then 'files.process:entity'
      when 'survey_photo' then 'projects.write:own'
      when 'signature' then 'projects.write:own'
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
      when 'survey_photo' then 'projects.read'
      when 'signature' then 'projects.read'
    end
  end
$$;
--> statement-breakpoint
-- A customer's signature is a person's to read, never an agent's (the Orchestrator holds
-- projects.read) or a voice session's, as D2's files_dispatch_people keeps its two purposes. The
-- worker (files.process) still reads what it checks.
create policy files_signature_people on files as restrictive for select to app_user, app_reader using (
  purpose <> 'signature'
  or (select app.has_perm('files.process:entity'))
  or ((select coalesce(pg_catalog.current_setting('app.role', true), '') not like 'agent:%')
      and (select coalesce(pg_catalog.current_setting('app.role', true), '') not like 'system:%')
      and (select coalesce(pg_catalog.current_setting('app.voice_session_id', true), '') = '')));
--> statement-breakpoint

-- 6. The delivery body D2's app.dispatch_deliver() ran, moved into one private function that it and
--    app.dispatch_arrive() call: the dispatch (locked by app.dispatch_for_change(), in transit, its
--    photo checked by the caller) becomes delivered with its photo; a transfer's stock moves into
--    the receiving hub; a delivery's serials go to the customer under warranty from today and its
--    order is partly or wholly dispatched. The body of 0308's app.dispatch_deliver(), unchanged.
--    Called only by the two definers.
create or replace function app.dispatch_deliver_apply(p_d public.dispatches, p_photo uuid, p_actor uuid)
  returns jsonb
  language plpgsql volatile security definer set search_path = '' as $$
declare
  v_order record;
  v_receiving uuid;
  v_moves jsonb;
  v_ids uuid[] := '{}';
  v_complete boolean;
  v_event text;
  v_today date := (pg_catalog.timezone('Asia/Kolkata', pg_catalog.now()))::date;
begin
  update public.dispatches
     set state = 'delivered', state_changed_at = pg_catalog.now(), delivered_at = pg_catalog.now(),
         arrival_photo_file_id = p_photo, updated_by = p_actor
   where id = p_d.id;

  if p_d.kind = 'transfer' then
    v_receiving := app.dispatch_hub_bin(p_d.to_warehouse_id, 'receiving', 'dispatch_receiving_bin_missing');
    select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
             'reason', 'transfer', 'entity_id', p_d.entity_id, 'item_id', x.item_id,
             'serial_id', x.serial_id, 'from_bin_id', x.to_bin_id, 'to_bin_id', v_receiving,
             'qty', x.qty, 'ref_type', 'dispatch', 'ref_id', p_d.id)
             order by x.item_id, x.serial_id)
      into v_moves
      from (select m.item_id, m.serial_id, m.to_bin_id, sum(m.qty) as qty
              from public.stock_movements m
             where m.ref_type = 'dispatch' and m.ref_id = p_d.id and m.reason = 'issue'
             group by m.item_id, m.serial_id, m.to_bin_id) x;
    v_ids := app.stock_move(v_moves);
    return pg_catalog.jsonb_build_object('movementIds', pg_catalog.to_jsonb(v_ids), 'orderEvent', null,
                                         'orderFrom', null);
  end if;

  select so.id, so.account_id, so.site_id, so.state into v_order
    from public.sales_orders so where so.id = p_d.sales_order_id;
  update public.serials s
     set state = 'with_customer', bin_id = null, state_changed_at = pg_catalog.now(),
         account_id = v_order.account_id, site_id = v_order.site_id,
         delivered_at = pg_catalog.now(),
         warranty_until = case when i.warranty_months is null then null
                               else (v_today + pg_catalog.make_interval(months => i.warranty_months))::date end,
         updated_by = p_actor
    from public.dispatch_serials ds, public.items i
   where ds.dispatch_id = p_d.id and s.id = ds.serial_id and i.id = s.item_id
     and s.state = 'in_transit';
  select coalesce(bool_and(coalesce(d.delivered, 0) >= rn.qty_needed), true) into v_complete
    from public.reservation_needs rn
    left join lateral (
      select sum(dl.qty_picked) as delivered
        from public.dispatch_lines dl
        join public.dispatches dd on dd.id = dl.dispatch_id
       where dd.sales_order_id = rn.sales_order_id and dd.state = 'delivered'
         and dl.sales_order_line_id = rn.sales_order_line_id and dl.item_id = rn.item_id) d on true
   where rn.sales_order_id = p_d.sales_order_id;
  if v_order.state in ('confirmed', 'partially_dispatched') then
    v_event := case when v_complete then 'dispatch.complete' else 'dispatch.partial' end;
    update public.sales_orders
       set state = case when v_complete then 'dispatched' else 'partially_dispatched' end,
           state_changed_at = case when state = case when v_complete then 'dispatched'
                                                     else 'partially_dispatched' end
                                   then state_changed_at else pg_catalog.now() end,
           updated_by = p_actor
     where id = p_d.sales_order_id;
  end if;
  return pg_catalog.jsonb_build_object('movementIds', pg_catalog.to_jsonb(v_ids), 'orderEvent', v_event,
                                       'orderFrom', v_order.state);
end
$$;
--> statement-breakpoint
revoke execute on function app.dispatch_deliver_apply(public.dispatches, uuid, uuid)
  from public, readonly_reporter, app_user, app_reader;
--> statement-breakpoint

--    D2's app.dispatch_deliver(), with its checks as 0308 has them and its body in the function
--    above: the office's delivery behaves exactly as before.
create or replace function app.dispatch_deliver(p_id uuid, p_photo uuid)
  returns jsonb
  language plpgsql volatile security definer set search_path = '' as $$
declare
  v_actor uuid := app.user_id();
  v_d public.dispatches;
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
  return app.dispatch_deliver_apply(v_d, p_photo, v_actor);
end
$$;
--> statement-breakpoint

-- 7. app.dispatch_arrive(dispatch, photo): the material of a delivery arrived at the site of the
--    caller's job, with the photo they took (inventory.dispatch.arrive, the dispatch machine's
--    `arrive`). For the company with the grant at `entity` scope or wider; at `own` scope only for a
--    delivery whose order's project the caller runs or is on (app.project_is_mine()). A person only.
--    Refused for a transfer or a collection (dispatch_arrive_delivery_only), a dispatch not in
--    transit, and a photo that is not the caller's own arrival photo of the company whose upload
--    completed and was not refused (F4's rule, as the two insert policies above); then
--    the delivery body D2's deliver runs. A dispatch the office delivered first is no longer in
--    transit, so an arrival sent again moves nothing a second time.
create or replace function app.dispatch_arrive(p_id uuid, p_photo uuid)
  returns jsonb
  language plpgsql volatile security definer set search_path = '' as $$
declare
  v_actor uuid := app.user_id();
  v_d public.dispatches;
begin
  if v_actor is null or not app.request_is_person()
     or not app.has_perm('inventory.dispatch.arrive:own') then
    raise exception 'inventory.dispatch.arrive is required' using errcode = '42501';
  end if;
  v_d := app.dispatch_for_change(p_id);
  if not app.has_perm('inventory.dispatch.arrive:entity')
     and not exists (select 1 from public.projects p
                      where p.sales_order_id = v_d.sales_order_id
                        and p.entity_id = v_d.entity_id
                        and p.state <> 'cancelled'
                        and app.project_is_mine(p.id)) then
    perform app.stock_refuse('dispatch_missing');
  end if;
  if v_d.kind <> 'delivery' then
    perform app.stock_refuse('dispatch_arrive_delivery_only');
  end if;
  if v_d.state <> 'in_transit' then
    perform app.stock_refuse('dispatch_transition_not_allowed');
  end if;
  if p_photo is null
     or not exists (select 1 from public.files f
                     where f.id = p_photo and f.entity_id = v_d.entity_id
                       and f.purpose = 'arrival_photo'
                       and f.status not in ('pending', 'rejected')
                       and f.deleted_at is null and f.created_by = v_actor) then
    perform app.stock_refuse('arrival_photo_missing');
  end if;
  return app.dispatch_deliver_apply(v_d, p_photo, v_actor);
end
$$;
--> statement-breakpoint
revoke execute on function app.dispatch_arrive(uuid, uuid) from public, readonly_reporter, app_reader;
--> statement-breakpoint
grant execute on function app.dispatch_arrive(uuid, uuid) to app_user;
--> statement-breakpoint

-- 8. app.job_dispatches(projects): the deliveries of the orders of the caller's own jobs that have
--    left the hub (in transit or delivered), for the field app's `material_issues` and the job
--    screen: the challan's number, the state and times, the vehicle and the driver's name (never
--    the driver's phone), and the lines issued (each item's SKU, name, unit and quantity, summed from
--    the ledger's `issue` movements of the dispatch) with their serial numbers. Never a value, a
--    rate, a cost or a hub's stock. For a caller who holds inventory.stock.read or
--    inventory.dispatch.arrive and runs or is on the project (app.project_is_mine()); D2's policies
--    stay as they are, so an engineer still reads no dispatch row of their own.
create or replace function app.job_dispatches(p_projects uuid[])
  returns table (dispatch_id uuid, project_id uuid, project_created_at timestamptz, entity_id smallint,
                 dispatch_no integer, challan_no text, state text, departed_at timestamptz,
                 delivered_at timestamptz, vehicle_no text, driver_name text,
                 arrival_recorded boolean, updated_at timestamptz, lines jsonb)
  language plpgsql stable security definer set search_path = '' as $$
begin
  if app.user_id() is null
     or not (app.has_perm('inventory.stock.read:own') or app.has_perm('inventory.dispatch.arrive:own')) then
    raise exception 'inventory.stock.read or inventory.dispatch.arrive is required' using errcode = '42501';
  end if;
  return query
    select d.id, p.id, p.created_at, d.entity_id, d.dispatch_no, c.challan_no, d.state, d.departed_at,
           d.delivered_at, d.vehicle_no, d.driver_name, d.arrival_photo_file_id is not null,
           d.updated_at,
           coalesce((
             select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
                      'itemId', x.item_id, 'sku', i.sku, 'name', i.name, 'unit', i.unit,
                      'qty', x.qty::text,
                      'serialNos', coalesce((
                        select pg_catalog.jsonb_agg(s.serial_no order by s.serial_no)
                          from public.dispatch_serials ds
                          join public.serials s on s.id = ds.serial_id
                         where ds.dispatch_id = d.id and s.item_id = x.item_id), '[]'::jsonb))
                      order by i.sku)
               from (select m.item_id, sum(m.qty) as qty
                       from public.stock_movements m
                      where m.ref_type = 'dispatch' and m.ref_id = d.id and m.reason = 'issue'
                      group by m.item_id) x
               join public.items i on i.id = x.item_id), '[]'::jsonb)
      from public.projects p
      join public.dispatches d on d.sales_order_id = p.sales_order_id and d.entity_id = p.entity_id
      left join public.delivery_challans c on c.dispatch_id = d.id
     where p.id = any (p_projects)
       and p.entity_id = any (coalesce(app.entity_ids(), '{}'::int[]))
       and app.project_is_mine(p.id)
       and d.kind = 'delivery'
       and d.state in ('in_transit', 'delivered');
end
$$;
--> statement-breakpoint
revoke execute on function app.job_dispatches(uuid[]) from public, readonly_reporter;
--> statement-breakpoint
grant execute on function app.job_dispatches(uuid[]) to app_user, app_reader;
--> statement-breakpoint

-- 9. app.project_contacts(projects): for the projects a caller reads, the customer's main phone as
--    its last four digits (the owner contact's primary number, as the web's lists show it) and the
--    Project Manager's name. A Field Engineer reads no customer row; the full number never leaves
--    here (SECURITY §2; the lead's option (a) of 01-12-2026).
create or replace function app.project_contacts(p_projects uuid[])
  returns table (project_id uuid, phone_last4 text, manager_name text)
  language plpgsql stable security definer set search_path = '' as $$
begin
  if app.user_id() is null or not app.has_perm('projects.read:own') then
    raise exception 'projects.read is required' using errcode = '42501';
  end if;
  return query
    select p.id,
           (select pg_catalog.right(cp.e164, 4)
              from public.account_contacts ac
              join public.contact_phones cp on cp.contact_id = ac.contact_id and cp.is_primary
             where ac.account_id = p.account_id and ac.role = 'owner'
             order by ac.contact_id
             limit 1),
           (select pr.display_name from public.principals pr where pr.id = p.owner_id)
      from public.projects p
     where p.id = any (p_projects)
       and p.entity_id = any (coalesce(app.entity_ids(), '{}'::int[]))
       and (app.has_perm('projects.read:entity') or app.project_is_mine(p.id));
end
$$;
--> statement-breakpoint
revoke execute on function app.project_contacts(uuid[]) from public, readonly_reporter;
--> statement-breakpoint
grant execute on function app.project_contacts(uuid[]) to app_user, app_reader;
--> statement-breakpoint

-- 10. app.slot_assign_people(slot): the people of a confirmed visit (its engineer, or each member
--     of its crew) put on its project when they are not on it already, so the visit's engineer
--     reads the project, its steps, its site and its dispatch (app.project_is_mine() stays the one
--     `own` predicate). For a scheduler (projects.schedule.write for the company), from
--     projects.slot.confirm and .move; nobody is taken off. Answers the project's whole set of
--     people before and after (`{ before, after }`, each sorted; null for a visit not confirmed),
--     so the audit row of a confirmed or moved visit records the set as J1's assign does.
create or replace function app.slot_assign_people(p_slot uuid)
  returns jsonb
  language plpgsql volatile security definer set search_path = '' as $$
declare
  v_actor uuid := app.user_id();
  v_slot public.schedule_slots;
  v_before uuid[];
  v_added uuid[];
begin
  if v_actor is null or not app.has_perm('projects.schedule.write:entity') then
    raise exception 'projects.schedule.write is required' using errcode = '42501';
  end if;
  select * into v_slot from public.schedule_slots s
   where s.id = p_slot and s.entity_id = any (coalesce(app.entity_ids(), '{}'::int[]));
  if not found or v_slot.state <> 'confirmed' then
    return null;
  end if;
  select coalesce(pg_catalog.array_agg(pa.person_id order by pa.person_id), '{}'::uuid[])
    into v_before
    from public.project_assignments pa
   where pa.project_id = v_slot.project_id;
  with people as (
    select v_slot.engineer_id as person_id where v_slot.engineer_id is not null
    union
    select cm.person_id from public.crew_members cm where cm.crew_id = v_slot.crew_id
  ), added as (
    insert into public.project_assignments (id, entity_id, project_id, person_id, created_by)
    select app.uuid_v7(), v_slot.entity_id, v_slot.project_id, x.person_id, v_actor
      from people x
     order by x.person_id
    on conflict (project_id, person_id) do nothing
    returning person_id
  )
  select coalesce(pg_catalog.array_agg(a.person_id order by a.person_id), '{}'::uuid[]) into v_added
    from added a;
  return pg_catalog.jsonb_build_object(
    'before', pg_catalog.to_jsonb(v_before),
    'after', (select coalesce(pg_catalog.jsonb_agg(x.p order by x.p), '[]'::jsonb)
                from (select pg_catalog.unnest(v_before || v_added) as p) x));
end
$$;
--> statement-breakpoint
revoke execute on function app.slot_assign_people(uuid) from public, readonly_reporter, app_reader;
--> statement-breakpoint
grant execute on function app.slot_assign_people(uuid) to app_user;
--> statement-breakpoint

-- 11. J3's completeness check (0293's app.documents_missing()), with one clause: on a project, the
--     requirement `site_photos` is also met by a survey photo of the project tagged with it and not
--     removed, while its file stands (its checks have not refused it and its bytes were not removed;
--     a roof or a borewell is no identity paper, so it stays a `survey_photo` file). Every other
--     line as 0293 has it.
create or replace function app.documents_missing(
  p_entity_id smallint, p_account_id uuid, p_project_id uuid, p_flow text, p_step_key text
) returns text[]
language plpgsql stable security definer set search_path = '' as $$
begin
  -- A project's step (J1's guard) is asked with its project; a customer's documents with
  -- documents.read over the customer: the whole company, or own as the customer's owner.
  if not (p_entity_id = any (coalesce(app.entity_ids(), '{}'::int[]))
          and (app.has_perm('documents.read:entity')
               or (app.has_perm('documents.read:own')
                   and exists (select 1 from public.account_entities ae
                                where ae.account_id = p_account_id
                                  and ae.entity_id = p_entity_id
                                  and ae.owner_id = app.user_id()))
               or (p_project_id is not null
                   and (app.has_perm('projects.read:own') or app.has_perm('projects.write:own'))))) then
    raise exception 'documents_missing needs documents.read over the customer, or a project'
      using errcode = 'insufficient_privilege';
  end if;
  return coalesce((
    select array_agg(r.requirement_key order by r.position, r.requirement_key)
      from public.document_requirements r
     where r.entity_id = p_entity_id
       and r.flow = p_flow
       and r.step_key = p_step_key
       and r.active
       and r.mandatory
       and not exists (
         select 1 from public.documents d
          where d.entity_id = p_entity_id
            and d.account_id = p_account_id
            and d.unfiled_at is null
            and d.requirement_key = r.requirement_key
            and d.kind = any (r.accepted_kinds)
            and (d.project_id is null or d.project_id = p_project_id))
       -- F3: the site photos taken with the project's survey, each while its file stands.
       and not (r.requirement_key = 'site_photos'
                and p_project_id is not null
                and exists (select 1 from public.survey_photos sp
                              join public.files f on f.id = sp.file_id
                             where sp.project_id = p_project_id
                               and sp.entity_id = p_entity_id
                               and sp.requirement_code = 'site_photos'
                               and sp.removed_at is null
                               and f.status not in ('pending', 'rejected')
                               and f.deleted_at is null))), '{}'::text[]);
end
$$;
