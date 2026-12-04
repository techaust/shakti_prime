-- F4 Attendance and expense capture (docs/03-roadmap-appendix/phase4.md §8.5, DATABASE §6.7 and
-- §6.8, SECURITY §3.2 and §8): row security, grants, triggers and the two file purposes.
--
-- A check-in and an expense claim are a person's own, through their `employees` row in the
-- company (HR1): the person reads and writes them; HR2, FN5 and HR4 add the team, Accounts and
-- export readers in Phase 5. Until then the only wider readers are
--   - for check-ins, holders of hr.attendance.manage for every company (HR, the Executive);
--   - for claims, holders of finance.expense.verify for every company (the Executive).
-- A check-in is append-only (a correction is HR2's regularisation). A claim is written by its
-- person while it is a draft, and submitted once with a receipt on every line; it then changes
-- only through Phase 5's approval. Offices and hubs (`attendance_sites`) are read in the company
-- and kept by HR (hr.employee.write), as shifts and holidays are.
--
-- The selfie (`attendance_selfie`) is uploaded by the person (hr.attendance.record) and read by
-- them and by HR alone; the receipt (`expense_receipt`) is uploaded and read by the person
-- (finance.expense.submit) until FN5 adds the approvers.

-- 1. updated_at
create trigger set_updated_at before update on attendance_sites
  for each row execute function app.set_updated_at();
--> statement-breakpoint
create trigger set_updated_at before update on expense_claims
  for each row execute function app.set_updated_at();
--> statement-breakpoint
create trigger set_updated_at before update on expense_lines
  for each row execute function app.set_updated_at();
--> statement-breakpoint

-- 2. A check-in is never changed or removed.
create trigger attendance_events_append_only before update or delete on attendance_events
  for each row execute function app.raise_append_only();
--> statement-breakpoint

-- 3. The file purposes: the latest definition (D2's `arrival_photo` and `challan_pdf`, after J3's
--    `customer_document`) with the two added;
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
    end
  end
$$;
--> statement-breakpoint
-- Nobody holds hr.attendance.record wider than their own, so files_read shows a selfie only to
-- the person who took it; HR reads every selfie of its companies here, and nobody else does.
create policy files_attendance_selfie_hr_read on files for select to app_user, app_reader using (
  purpose = 'attendance_selfie'
  and entity_id = any ((select app.entity_ids())::int[])
  and (select app.has_perm('hr.attendance.manage:all')));
--> statement-breakpoint

-- 4. Offices and hubs: read acting in the company, kept by HR.
alter table attendance_sites enable row level security;
--> statement-breakpoint
alter table attendance_sites force row level security;
--> statement-breakpoint
create policy attendance_sites_read on attendance_sites for select to app_user, app_reader using (
  entity_id = any ((select app.entity_ids())::int[]));
--> statement-breakpoint
create policy attendance_sites_insert on attendance_sites for insert to app_user with check (
  entity_id = any ((select app.entity_ids())::int[])
  and (select app.has_perm('hr.employee.write:all'))
  and created_by = (select app.user_id()));
--> statement-breakpoint
create policy attendance_sites_update on attendance_sites for update to app_user
  using (entity_id = any ((select app.entity_ids())::int[])
         and (select app.has_perm('hr.employee.write:all')))
  with check (entity_id = any ((select app.entity_ids())::int[])
              and (select app.has_perm('hr.employee.write:all'))
              and updated_by = (select app.user_id()));
--> statement-breakpoint

-- 5. Check-ins: the person's own, and HR's.
alter table attendance_events enable row level security;
--> statement-breakpoint
alter table attendance_events force row level security;
--> statement-breakpoint
create policy attendance_events_read on attendance_events for select to app_user, app_reader using (
  entity_id = any ((select app.entity_ids())::int[])
  and ((select app.has_perm('hr.attendance.manage:all'))
       or exists (select 1 from employees e
                   where e.id = attendance_events.employee_id
                     and e.entity_id = attendance_events.entity_id
                     and e.user_id = (select app.user_id()))));
--> statement-breakpoint
-- Recorded by the person for themselves, still on the staff, with a selfie they uploaded that
-- passed its upload; a site check-in only at the site of a project they are assigned to.
create policy attendance_events_insert on attendance_events for insert to app_user with check (
  entity_id = any ((select app.entity_ids())::int[])
  and (select app.has_perm('hr.attendance.record:own'))
  and created_by = (select app.user_id())
  and exists (select 1 from employees e
               where e.id = attendance_events.employee_id
                 and e.entity_id = attendance_events.entity_id
                 and e.user_id = (select app.user_id())
                 and e.active)
  and exists (select 1 from files f
               where f.id = attendance_events.selfie_file_id
                 and f.entity_id = attendance_events.entity_id
                 and f.purpose = 'attendance_selfie'
                 and f.created_by = (select app.user_id())
                 and f.status not in ('pending', 'rejected')
                 and f.deleted_at is null)
  and (project_id is null
       or exists (select 1 from project_assignments a
                    join projects p on p.id = a.project_id and p.entity_id = a.entity_id
                   where a.project_id = attendance_events.project_id
                     and a.entity_id = attendance_events.entity_id
                     and a.person_id = (select app.user_id())
                     and p.site_id = attendance_events.customer_site_id)));
--> statement-breakpoint

-- 6. Expense claims: the person's own, and the Executive's.
alter table expense_claims enable row level security;
--> statement-breakpoint
alter table expense_claims force row level security;
--> statement-breakpoint
create policy expense_claims_read on expense_claims for select to app_user, app_reader using (
  entity_id = any ((select app.entity_ids())::int[])
  and ((select app.has_perm('finance.expense.verify:all'))
       or exists (select 1 from employees e
                   where e.id = expense_claims.employee_id
                     and e.entity_id = expense_claims.entity_id
                     and e.user_id = (select app.user_id()))));
--> statement-breakpoint
create policy expense_claims_insert on expense_claims for insert to app_user with check (
  entity_id = any ((select app.entity_ids())::int[])
  and (select app.has_perm('finance.expense.submit:own'))
  and created_by = (select app.user_id())
  and state = 'draft'
  and exists (select 1 from employees e
               where e.id = expense_claims.employee_id
                 and e.entity_id = expense_claims.entity_id
                 and e.user_id = (select app.user_id())
                 and e.active));
--> statement-breakpoint
-- The person changes their own draft: its lines' total, and its submission.
create policy expense_claims_update on expense_claims for update to app_user
  using (entity_id = any ((select app.entity_ids())::int[])
         and (select app.has_perm('finance.expense.submit:own'))
         and state = 'draft'
         and exists (select 1 from employees e
                      where e.id = expense_claims.employee_id
                        and e.entity_id = expense_claims.entity_id
                        and e.user_id = (select app.user_id())))
  with check (entity_id = any ((select app.entity_ids())::int[])
              and updated_by = (select app.user_id())
              and state in ('draft', 'submitted'));
--> statement-breakpoint
-- A claim moves only from a draft to submitted here, with at least one line, a receipt on every
-- line and its total the sum of its lines (the machine's `submit` guard, held for any write).
-- Phase 5's approval replaces this with its own steps. Invoker rights: the lines are the ones the
-- update policy let the caller write.
create or replace function app.expense_claims_guard() returns trigger
  language plpgsql set search_path = '' as $$
declare
  v_lines integer;
  v_missing integer;
  v_sum numeric(14, 2);
begin
  if new.state is not distinct from old.state then
    return new;
  end if;
  if old.state <> 'draft' or new.state <> 'submitted' then
    raise exception 'the expense claim cannot move that way' using errcode = '42501';
  end if;
  select count(*), count(*) filter (where l.receipt_file_id is null), coalesce(sum(l.amount), 0)
    into v_lines, v_missing, v_sum
    from public.expense_lines l
   where l.claim_id = new.id and l.entity_id = new.entity_id;
  if v_lines = 0 or v_missing > 0 then
    raise exception 'every line of a submitted claim has its receipt' using errcode = '23514';
  end if;
  if v_sum <> new.total then
    raise exception 'a submitted claim''s total is the sum of its lines' using errcode = '23514';
  end if;
  return new;
end
$$;
--> statement-breakpoint
create trigger expense_claims_guard before update on expense_claims
  for each row execute function app.expense_claims_guard();
--> statement-breakpoint

-- 7. Expense lines: read with their claim, written by the person while it is their draft. Both
--    helpers run with the caller's rights: the claim, the person's employee row, the receipt and
--    the project are the ones the caller's own policies show.
create policy expense_lines_read on expense_lines for select to app_user, app_reader using (
  entity_id = any ((select app.entity_ids())::int[])
  and exists (select 1 from expense_claims c
               where c.id = expense_lines.claim_id and c.entity_id = expense_lines.entity_id));
--> statement-breakpoint
create or replace function app.expense_draft_is_mine(p_claim uuid, p_entity smallint)
  returns boolean language sql stable set search_path = '' as $$
  select app.user_id() is not null
     and app.has_perm('finance.expense.submit:own')
     and exists (select 1 from public.expense_claims c
                   join public.employees e on e.id = c.employee_id and e.entity_id = c.entity_id
                  where c.id = p_claim and c.entity_id = p_entity
                    and c.state = 'draft' and e.user_id = app.user_id())
$$;
--> statement-breakpoint
revoke execute on function app.expense_draft_is_mine(uuid, smallint) from public, readonly_reporter;
--> statement-breakpoint
grant execute on function app.expense_draft_is_mine(uuid, smallint) to app_user;
--> statement-breakpoint
-- A line's receipt is a file the person uploaded for it that passed its upload, and its project
-- one the person reads in the claim's company; no project is overhead.
create or replace function app.expense_line_refs_ok(p_entity smallint, p_receipt uuid,
                                                    p_project uuid)
  returns boolean language sql stable set search_path = '' as $$
  select (p_receipt is null
          or exists (select 1 from public.files f
                      where f.id = p_receipt and f.entity_id = p_entity
                        and f.purpose = 'expense_receipt'
                        and f.created_by = app.user_id()
                        and f.status not in ('pending', 'rejected')
                        and f.deleted_at is null))
     and (p_project is null
          or exists (select 1 from public.projects p
                      where p.id = p_project and p.entity_id = p_entity))
$$;
--> statement-breakpoint
revoke execute on function app.expense_line_refs_ok(smallint, uuid, uuid) from public, readonly_reporter;
--> statement-breakpoint
grant execute on function app.expense_line_refs_ok(smallint, uuid, uuid) to app_user;
--> statement-breakpoint
alter table expense_lines enable row level security;
--> statement-breakpoint
alter table expense_lines force row level security;
--> statement-breakpoint
create policy expense_lines_insert on expense_lines for insert to app_user with check (
  entity_id = any ((select app.entity_ids())::int[])
  and created_by = (select app.user_id())
  and app.expense_draft_is_mine(claim_id, entity_id)
  and app.expense_line_refs_ok(entity_id, receipt_file_id, project_id));
--> statement-breakpoint
create policy expense_lines_update on expense_lines for update to app_user
  using (entity_id = any ((select app.entity_ids())::int[])
         and app.expense_draft_is_mine(claim_id, entity_id))
  with check (entity_id = any ((select app.entity_ids())::int[])
              and updated_by = (select app.user_id())
              and app.expense_draft_is_mine(claim_id, entity_id)
              and app.expense_line_refs_ok(entity_id, receipt_file_id, project_id));
--> statement-breakpoint
create policy expense_lines_delete on expense_lines for delete to app_user using (
  entity_id = any ((select app.entity_ids())::int[])
  and app.expense_draft_is_mine(claim_id, entity_id));
--> statement-breakpoint

-- 8. Grants: every update is column by column, so a row keeps its company, person and history.
revoke all on attendance_sites, attendance_events, expense_claims, expense_lines
  from public, app_user, app_reader, readonly_reporter, auth_service, outbox_publisher, webhook_receiver;
--> statement-breakpoint
grant select, insert on attendance_sites, attendance_events, expense_claims, expense_lines
  to app_user;
--> statement-breakpoint
grant update (name, kind, lat, lng, radius_m, archived_at, updated_at, updated_by)
  on attendance_sites to app_user;
--> statement-breakpoint
grant update (state, total, submitted_at, updated_at, updated_by) on expense_claims to app_user;
--> statement-breakpoint
grant update (category, spent_on, amount, description, receipt_file_id, project_id, over_limit,
              updated_at, updated_by) on expense_lines to app_user;
--> statement-breakpoint
grant delete on expense_lines to app_user;
--> statement-breakpoint
grant select on attendance_sites, attendance_events, expense_claims, expense_lines to app_reader;
