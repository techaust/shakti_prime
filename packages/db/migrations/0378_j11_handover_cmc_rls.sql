-- J11 Handover, warranty and the CMC register (docs/03-roadmap-appendix/phase4.md §9.1, PRD PRJ-06
-- and PRJ-07): row security, grants, the definers that write the two tables, the handover kit's
-- file purpose and its print read.
--
-- A handover and a CMC term are read with their project: projects.read for the company, or at
-- `own` scope by the project's owner or a person on it (app.project_is_mine()); the handover's kit
-- (its PDF, with the certificates) only by such a reader who is a person and reads the customer.
-- No request role inserts, updates or deletes either; the definers below write them:
-- * app.record_project_handover(): a person with projects.write for the company, at the handover
--   (a standard project just completed, a PM Surya Ghar project just past its net meter
--   approval); the row, projects.handed_over_at, the installed serials' warranty dates and, for
--   PM Surya Ghar, the first CMC term;
-- * app.request_handover_kit(): the same person asks for the kit to be printed again;
-- * app.attach_handover_kit(): the render worker (files.process) attaches the kit's PDF;
-- * app.renew_cmc(): a person with projects.write for the company renews a term;
-- * app.cmc_reminders_run(): the platform's daily run (projects.reminders.process) moves the
--   terms on their boundary days and marks each year's reminder once.

-- 1. The serials' new check met every row when it was added (the start is new and empty).
alter table serials validate constraint serials_warranty_dates_check;
--> statement-breakpoint

-- 2. project_handovers
create trigger set_updated_at before update on project_handovers
  for each row execute function app.set_updated_at();
--> statement-breakpoint
alter table project_handovers enable row level security;
--> statement-breakpoint
alter table project_handovers force row level security;
--> statement-breakpoint
create policy project_handovers_read on project_handovers for select to app_user, app_reader using (
  entity_id = any ((select app.entity_ids())::int[])
  and ((select app.has_perm('projects.read:entity'))
       or ((select app.has_perm('projects.read:own')) and app.project_is_mine(project_id))));
--> statement-breakpoint
grant select on project_handovers to app_user, app_reader;
--> statement-breakpoint

-- 3. cmc_register
create trigger set_updated_at before update on cmc_register
  for each row execute function app.set_updated_at();
--> statement-breakpoint
alter table cmc_register enable row level security;
--> statement-breakpoint
alter table cmc_register force row level security;
--> statement-breakpoint
create policy cmc_register_read on cmc_register for select to app_user, app_reader using (
  entity_id = any ((select app.entity_ids())::int[])
  and ((select app.has_perm('projects.read:entity'))
       or ((select app.has_perm('projects.read:own')) and app.project_is_mine(project_id))));
--> statement-breakpoint
grant select on cmc_register to app_user, app_reader;
--> statement-breakpoint

-- 4. J1's guard (0259's), with the handover's column: projects.handed_over_at is set once, from
--    empty to the time its handover row records, which only app.record_project_handover() writes
--    (no request role inserts a handover), and never changes afterwards.
create or replace function app.projects_guard() returns trigger
  language plpgsql security definer set search_path = '' as $$
begin
  if new.owner_id is distinct from old.owner_id and not app.has_perm('projects.write:entity') then
    raise exception 'projects.write for the company names the owner'
      using errcode = 'insufficient_privilege';
  end if;
  if (new.state, new.state_changed_at, new.hold_reason, new.cancel_reason)
       is distinct from (old.state, old.state_changed_at, old.hold_reason, old.cancel_reason)
     and not (app.has_perm('projects.write:entity') or app.has_perm('projects.draft:entity')) then
    raise exception 'projects.write for the company moves a project'
      using errcode = 'insufficient_privilege';
  end if;
  -- J11: the handover's time, set once by the handover's definer.
  if new.handed_over_at is distinct from old.handed_over_at
     and (old.handed_over_at is not null
          or not exists (select 1 from public.project_handovers h
                          where h.project_id = new.id and h.entity_id = new.entity_id
                            and h.handed_over_at = new.handed_over_at)) then
    raise exception 'a project''s handover is recorded only by its handover'
      using errcode = 'insufficient_privilege';
  end if;
  return new;
end
$$;
--> statement-breakpoint
revoke execute on function app.projects_guard() from public, readonly_reporter;
--> statement-breakpoint

-- 5. The file purposes (HP1's), with the handover kit: stored by the render worker, read with no
--    generic grant (its handover's policy below reads it).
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
      when 'role_guide' then 'files.process:entity'
      when 'handover_kit_pdf' then 'files.process:entity'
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
      when 'role_guide' then 'company'
    end
  end
$$;
--> statement-breakpoint

-- 6. A handover kit is read only as the kit its handover names now, by a person who reads that
--    handover (its project's readers) and the customer: the kit carries the customer's name, the
--    site and the pages of the project's commissioning report and net meter certificate, so, as
--    J10's DISCOM packs are, it is read only by a person (app.request_is_person(): never an agent,
--    the platform or a voice session) who also holds crm.account.read (at any scope). A Field
--    Engineer or another project reader without the customer read sees the handover, not its kit.
--    The render worker still reads what it stores through files_read (files.process). The policy
--    runs on app_reader too, which executes app.request_is_person() (an invoker function reading
--    only principals, which app_reader selects) by J10's grant; repeating it here changes nothing.
grant execute on function app.request_is_person() to app_reader;
--> statement-breakpoint
create policy files_handover_kit_read on files for select to app_user, app_reader using (
  purpose = 'handover_kit_pdf'
  and entity_id = any ((select app.entity_ids())::int[])
  and (select app.request_is_person())
  and (select app.has_perm('crm.account.read:own'))
  and exists (select 1 from project_handovers h
               where h.kit_file_id = files.id and h.entity_id = files.entity_id));
--> statement-breakpoint

-- 7. app.record_project_handover(project, basis, cmc years, at): the handover of a project of the
--    request, once, by a person with projects.write for the company, at its handover: a standard
--    project just completed, or a PM Surya Ghar project in progress whose flow has just passed
--    its net meter approval (`dbt_tracking`). Writes the handover row (with `warranty_basis`, the
--    workshop's default the command passes), `projects.handed_over_at`, and the warranty of each
--    installed serial: a serial of a delivered delivery or collection of the project's order still
--    with the project's customer. On the `handover` basis its start is the handover day in India
--    and its end that day plus the item's warranty months (D2's formula; none without months); on
--    `delivery` its start is its delivery day in India and its end stays as D2 set it. Only the
--    start, the end and `updated_by` change; no movement, no state. A PM Surya Ghar project's
--    first CMC term opens with it: from the handover day for `cmc years`, to the day before its
--    last anniversary. `at` is the command's clock, never ahead of the database's. Answers the
--    handover as `HandoverRecordedSchema` reads it.
create or replace function app.record_project_handover(
  p_project uuid, p_basis text, p_cmc_years integer, p_at timestamptz
) returns jsonb
  language plpgsql volatile security definer set search_path = '' as $$
declare
  v_actor uuid := app.user_id();
  v_p public.projects;
  v_stage text;
  v_day date;
  v_handover uuid := app.uuid_v7();
  v_serials integer;
  v_cmc uuid;
begin
  if not app.request_is_person() or not app.has_perm('projects.write:entity') then
    raise exception 'projects.write for the company is required, by a person'
      using errcode = '42501';
  end if;
  if p_basis is null or p_basis not in ('handover', 'delivery')
     or p_cmc_years is null or p_cmc_years not between 1 and 10
     or p_at is null or p_at > pg_catalog.now() + interval '5 minutes' then
    raise exception 'a handover takes its basis, a term of 1 to 10 years and its time'
      using errcode = 'check_violation';
  end if;
  select * into v_p from public.projects p
   where p.id = p_project and p.entity_id = any (coalesce(app.entity_ids(), '{}'::int[]))
     for update;
  if v_p.id is null then
    raise exception 'the project is outside the request' using errcode = '42501';
  end if;
  if v_p.flow = 'surya_ghar' then
    select a.state into v_stage from public.subsidy_applications a where a.project_id = v_p.id;
  end if;
  if (v_p.flow = 'standard' and v_p.state <> 'completed')
     or (v_p.flow = 'surya_ghar'
         and (v_p.state <> 'active' or v_stage is distinct from 'dbt_tracking')) then
    raise exception 'the project is not at its handover'
      using errcode = 'check_violation', constraint = 'project_not_at_handover';
  end if;
  if v_p.handed_over_at is not null
     or exists (select 1 from public.project_handovers h where h.project_id = v_p.id) then
    raise exception 'the project''s handover is recorded'
      using errcode = 'check_violation', constraint = 'project_handover_recorded';
  end if;
  v_day := (pg_catalog.timezone('Asia/Kolkata', p_at))::date;

  with installed as (
    select distinct s.id, s.delivered_at, i.warranty_months
      from public.dispatches d
      join public.dispatch_serials ds on ds.dispatch_id = d.id
      join public.serials s on s.id = ds.serial_id
      join public.items i on i.id = s.item_id
     where d.sales_order_id = v_p.sales_order_id and d.entity_id = v_p.entity_id
       and d.kind in ('delivery', 'collect') and d.state = 'delivered'
       and s.state = 'with_customer' and s.account_id = v_p.account_id
       and s.entity_id = v_p.entity_id
  )
  update public.serials s
     set warranty_starts_on = case when p_basis = 'handover' then v_day
                                   else (pg_catalog.timezone('Asia/Kolkata', x.delivered_at))::date end,
         warranty_until = case when p_basis = 'delivery' then s.warranty_until
                               when x.warranty_months is null then null
                               else (v_day + pg_catalog.make_interval(months => x.warranty_months::integer))::date end,
         updated_by = v_actor
    from installed x
   where s.id = x.id;
  get diagnostics v_serials = row_count;

  insert into public.project_handovers (id, entity_id, project_id, handed_over_at, handed_over_by,
                                        warranty_basis, serials_registered, kit_requested_at)
  values (v_handover, v_p.entity_id, v_p.id, p_at, v_actor, p_basis, v_serials, p_at);
  update public.projects
     set handed_over_at = p_at, updated_by = v_actor
   where id = v_p.id;

  if v_p.flow = 'surya_ghar' then
    v_cmc := app.uuid_v7();
    insert into public.cmc_register (id, entity_id, project_id, starts_on, ends_on, term_years,
                                     state, state_changed_at, created_by)
    values (v_cmc, v_p.entity_id, v_p.id, v_day,
            (v_day + pg_catalog.make_interval(years => p_cmc_years))::date - 1, p_cmc_years,
            'active', p_at, v_actor);
  end if;

  return pg_catalog.jsonb_build_object(
    'handoverId', v_handover,
    'entityId', v_p.entity_id,
    'projectId', v_p.id,
    'accountId', v_p.account_id,
    'handedOverAt', p_at,
    'warrantyBasis', p_basis,
    'serialsRegistered', v_serials,
    'cmcId', v_cmc);
end
$$;
--> statement-breakpoint
revoke execute on function app.record_project_handover(uuid, text, integer, timestamptz) from public, readonly_reporter;
--> statement-breakpoint
grant execute on function app.record_project_handover(uuid, text, integer, timestamptz) to app_user;
--> statement-breakpoint

-- 8. app.request_handover_kit(company, project, at): a person with projects.write for the company
--    asks for the project's kit to be printed again; `kit_requested_at` moves to `at`. Answers the
--    handover's id, or refuses a project with no handover (`project_handover_missing`).
create or replace function app.request_handover_kit(p_entity smallint, p_project uuid, p_at timestamptz)
  returns uuid
  language plpgsql volatile security definer set search_path = '' as $$
declare
  v_handover uuid;
begin
  if not app.request_is_person() or not app.has_perm('projects.write:entity') then
    raise exception 'projects.write for the company is required, by a person'
      using errcode = '42501';
  end if;
  if not (p_entity = any (coalesce(app.entity_ids(), '{}'::int[]))) then
    raise exception 'the company is outside the request' using errcode = '42501';
  end if;
  if p_at is null or p_at > pg_catalog.now() + interval '5 minutes' then
    raise exception 'a request takes its time' using errcode = 'check_violation';
  end if;
  update public.project_handovers h
     set kit_requested_at = greatest(h.kit_requested_at, p_at)
   where h.project_id = p_project and h.entity_id = p_entity
  returning h.id into v_handover;
  if v_handover is null then
    raise exception 'the project has no handover'
      using errcode = 'check_violation', constraint = 'project_handover_missing';
  end if;
  return v_handover;
end
$$;
--> statement-breakpoint
revoke execute on function app.request_handover_kit(smallint, uuid, timestamptz) from public, readonly_reporter;
--> statement-breakpoint
grant execute on function app.request_handover_kit(smallint, uuid, timestamptz) to app_user;
--> statement-breakpoint

-- 9. app.attach_handover_kit(company, handover, file): the kit's PDF the render worker recorded,
--     on its handover: a ready handover_kit_pdf file of the handover's company. The same file
--     again changes nothing; a file made later replaces the one named, and the earlier files
--     stay; an earlier file delivered late changes nothing. Only the worker principal
--     (files.process). Answers `{ projectId, changed }`, or null for a file or handover it does
--     not take.
create or replace function app.attach_handover_kit(p_entity smallint, p_handover uuid, p_file uuid)
  returns jsonb
  language plpgsql volatile security definer set search_path = '' as $$
declare
  v_h public.project_handovers;
  v_file_at timestamptz;
  v_named_at timestamptz;
begin
  if app.user_id() is null or not app.has_perm('files.process:entity') then
    raise exception 'files.process is required' using errcode = '42501';
  end if;
  if not (p_entity = any (coalesce(app.entity_ids(), '{}'::int[]))) then
    raise exception 'the company is outside the request' using errcode = '42501';
  end if;
  select f.created_at into v_file_at from public.files f
   where f.id = p_file and f.entity_id = p_entity and f.purpose = 'handover_kit_pdf'
     and f.status = 'ready' and f.deleted_at is null;
  if v_file_at is null then
    return null;
  end if;
  select * into v_h from public.project_handovers h
   where h.id = p_handover and h.entity_id = p_entity
     for update;
  if v_h.id is null then
    return null;
  end if;
  if v_h.kit_file_id = p_file then
    return pg_catalog.jsonb_build_object('projectId', v_h.project_id, 'changed', false);
  end if;
  if v_h.kit_file_id is not null then
    select f.created_at into v_named_at from public.files f where f.id = v_h.kit_file_id;
    if v_named_at > v_file_at then
      return pg_catalog.jsonb_build_object('projectId', v_h.project_id, 'changed', false);
    end if;
  end if;
  update public.project_handovers
     set kit_file_id = p_file, kit_ready_at = pg_catalog.now()
   where id = v_h.id;
  return pg_catalog.jsonb_build_object('projectId', v_h.project_id, 'changed', true);
end
$$;
--> statement-breakpoint
revoke execute on function app.attach_handover_kit(smallint, uuid, uuid) from public, readonly_reporter;
--> statement-breakpoint
grant execute on function app.attach_handover_kit(smallint, uuid, uuid) to app_user;
--> statement-breakpoint

-- 10. app.handover_kit_for_print(handover): what the render worker prints in a handover kit
--     (files.process), for a handover of the request's companies only: the project's and the
--     order's numbers, the handover's time, the customer's name and the site's village, district,
--     PIN and state; for PM Surya Ghar the first CMC term's dates; each installed serial (as the
--     handover reads them) with its item's name and its warranty's start and end; the items of
--     the delivered dispatches without serials, by name and quantity; and the project's filed
--     commissioning report and net-meter certificate (its own, else the customer's, never a
--     sensitive one), each with the stored file its masked copy is. Never a price, rate, cost or
--     value, a phone number, an email or an identity digit. Refuses a handover it cannot see
--     (`project_handover_missing`).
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
                                 from public.documents doc
                                 join public.files f on f.id = doc.file_id and f.entity_id = doc.entity_id
                                where doc.entity_id = p.entity_id and doc.requirement_key = k.key
                                  and doc.unfiled_at is null and not doc.sensitive
                                  and doc.kind not in ('identity_proof', 'bank_proof')
                                  and (doc.project_id = p.id
                                       or (doc.project_id is null and doc.account_id = p.account_id))
                                  and f.status = 'ready' and f.deleted_at is null
                                  and f.content_type in ('image/jpeg', 'image/png', 'image/webp',
                                                         'application/pdf')
                                order by (doc.project_id is not null) desc, doc.filed_at desc, doc.id desc
                                limit 1))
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

-- 11. app.renew_cmc(cmc, years, today): a person with projects.write for the company renews a
--     term of the request's companies that is due or has expired, for 1 to 5 years: the term is
--     marked renewed and the next opens, from the day after the old end when it was due, or from
--     `today` (the command's day in India, never ahead of the database's next day) when it had
--     expired, to the day before its last anniversary. No price is recorded. Answers the next
--     term's id; refuses a term that is neither due nor expired (`cmc_not_renewable`).
create or replace function app.renew_cmc(p_cmc uuid, p_years integer, p_today date)
  returns uuid
  language plpgsql volatile security definer set search_path = '' as $$
declare
  v_actor uuid := app.user_id();
  v_c public.cmc_register;
  v_starts date;
  v_next uuid := app.uuid_v7();
begin
  if not app.request_is_person() or not app.has_perm('projects.write:entity') then
    raise exception 'projects.write for the company is required, by a person'
      using errcode = '42501';
  end if;
  if p_years is null or p_years not between 1 and 5 or p_today is null
     or p_today > (pg_catalog.timezone('Asia/Kolkata', pg_catalog.now()))::date + 1 then
    raise exception 'a renewal runs 1 to 5 years from a day not ahead of today'
      using errcode = 'check_violation';
  end if;
  select * into v_c from public.cmc_register c
   where c.id = p_cmc and c.entity_id = any (coalesce(app.entity_ids(), '{}'::int[]))
     for update;
  if v_c.id is null then
    raise exception 'the CMC is outside the request' using errcode = '42501';
  end if;
  if v_c.state not in ('due', 'expired') then
    raise exception 'only a CMC that is due or has expired is renewed'
      using errcode = 'check_violation', constraint = 'cmc_not_renewable';
  end if;
  v_starts := case when v_c.state = 'due' then v_c.ends_on + 1
                   else greatest(p_today, v_c.ends_on + 1) end;
  update public.cmc_register
     set state = 'renewed', state_changed_at = pg_catalog.now(), updated_by = v_actor
   where id = v_c.id;
  insert into public.cmc_register (id, entity_id, project_id, starts_on, ends_on, term_years, state,
                                   state_changed_at, renewed_from_id, created_by)
  values (v_next, v_c.entity_id, v_c.project_id, v_starts,
          (v_starts + pg_catalog.make_interval(years => p_years))::date - 1, p_years, 'active',
          pg_catalog.now(), v_c.id, v_actor);
  return v_next;
end
$$;
--> statement-breakpoint
revoke execute on function app.renew_cmc(uuid, integer, date) from public, readonly_reporter;
--> statement-breakpoint
grant execute on function app.renew_cmc(uuid, integer, date) to app_user;
--> statement-breakpoint

-- 12. app.cmc_reminders_run(company, today, days, after, limit): the platform's daily run
--     (projects.reminders.process) over at most `limit` live terms of the company after `after`,
--     in id order, each locked: the reminder of the latest anniversary of the term's start (years
--     1 to its term, the last the day after its end) that is `days` or fewer days away, once per
--     year (`reminded_year`, under the row's lock); then the move due by `today` (the run's day in
--     India, never ahead of the database's next day): `expire` the day after the end, else
--     `fall_due` `days` days before it. A run missed catches up. Answers every term it looked at,
--     with its end, its move (or none) and the year reminded (or null).
create or replace function app.cmc_reminders_run(
  p_entity smallint, p_today date, p_days integer, p_after uuid, p_limit integer
) returns table (cmc_id uuid, project_id uuid, ends_on date, from_state text, to_state text,
                 remind_year integer, is_last boolean)
  language plpgsql volatile security definer set search_path = '' as $$
declare
  v_actor uuid := app.user_id();
  v_c public.cmc_register;
  v_year integer;
  v_to text;
  v_k integer;
begin
  if v_actor is null or not app.has_perm('projects.reminders.process:entity') then
    raise exception 'projects.reminders.process is required' using errcode = '42501';
  end if;
  if not (p_entity = any (coalesce(app.entity_ids(), '{}'::int[]))) then
    raise exception 'the company is outside the request' using errcode = '42501';
  end if;
  if p_today is null or p_days is null or p_days < 1
     or p_limit is null or p_limit not between 1 and 500
     or p_today > (pg_catalog.timezone('Asia/Kolkata', pg_catalog.now()))::date + 1 then
    raise exception 'a run takes its day, at least one day of notice and a batch of 1 to 500'
      using errcode = 'check_violation';
  end if;
  for v_c in
    select * from public.cmc_register c
     where c.entity_id = p_entity and c.state in ('active', 'due')
       and (p_after is null or c.id > p_after)
     order by c.id
     limit p_limit
       for update
  loop
    v_year := null;
    for v_k in reverse v_c.term_years .. 1 loop
      if (v_c.starts_on + pg_catalog.make_interval(years => v_k))::date - p_days <= p_today then
        if v_k > v_c.reminded_year then
          v_year := v_k;
        end if;
        exit;
      end if;
    end loop;
    v_to := case when p_today > v_c.ends_on then 'expired'
                 when v_c.state = 'active' and p_today >= v_c.ends_on - p_days then 'due'
                 else v_c.state end;
    if v_year is not null or v_to <> v_c.state then
      update public.cmc_register c
         set state = v_to,
             state_changed_at = case when v_to <> v_c.state then pg_catalog.now()
                                     else c.state_changed_at end,
             reminded_year = coalesce(v_year, c.reminded_year),
             updated_by = v_actor
       where c.id = v_c.id;
    end if;
    cmc_id := v_c.id;
    project_id := v_c.project_id;
    ends_on := v_c.ends_on;
    from_state := v_c.state;
    to_state := v_to;
    remind_year := v_year;
    is_last := v_year is not null and v_year = v_c.term_years;
    return next;
  end loop;
end
$$;
--> statement-breakpoint
revoke execute on function app.cmc_reminders_run(smallint, date, integer, uuid, integer) from public, readonly_reporter;
--> statement-breakpoint
grant execute on function app.cmc_reminders_run(smallint, date, integer, uuid, integer) to app_user;
