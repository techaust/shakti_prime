-- The file of a dispatch's package labels names the customer and the place, so it is kept 30 days
-- (docs/05-database.md §6.10): the hourly files sweep deletes its bytes, then records it deleted,
-- keeping the row. The deletion cannot be undone, so the rule stands here whole: only a
-- `package_label_sheet` file, whose key can name its own bytes alone
-- (`files_package_label_key_check`), and never one younger than 30 days by the database's clock,
-- whatever the caller passes. Both definers are the worker's (files.process, a platform-only
-- grant), for the companies of its request alone; no person reaches them.

-- 1. The file purposes: HR4's latest definition (hr4_salary_sheets_rls) with
--    `package_label_sheet`, which has the rights of `label_sheet`.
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
      when 'package_label_sheet' then 'files.process:entity'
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
      when 'package_label_sheet' then 'inventory.stock.move'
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
      -- HR4: a month's sheet for the CA.
      when 'salary_sheet' then 'hr.export'
    end
  end
$$;
--> statement-breakpoint

-- 2. The package label files of the request's companies kept in the store `p_bucket`, stored before
--    `p_before` and at least 30 days ago, and not yet recorded deleted, whatever their status. With
--    no `p_before` nothing is due. The order is shuffled by the hour of `p_before`: the sweep stops
--    at a company's few refusals, and the files a store keeps refusing must not go first every hour.
create or replace function app.package_labels_due(p_bucket text, p_before timestamptz,
                                                  p_limit integer)
  returns table (file_id uuid, entity_id smallint, bucket text, key text)
  language plpgsql stable security definer set search_path = '' as $$
begin
  if app.user_id() is null or not app.has_perm('files.process:entity') then
    raise exception 'files.process is required' using errcode = '42501';
  end if;
  return query
    select f.id, f.entity_id, f.bucket, f.key
      from public.files f
     where f.purpose = 'package_label_sheet'
       and f.deleted_at is null
       and f.bucket = p_bucket
       and f.created_at < p_before
       and f.created_at < pg_catalog.now() - interval '30 days'
       and f.entity_id = any (coalesce(app.entity_ids(), '{}'::int[]))
     order by pg_catalog.hashtextextended(
                f.id::text, pg_catalog.floor(extract(epoch from p_before) / 3600)::bigint),
              f.id
     limit least(greatest(coalesce(p_limit, 0), 0), 500);
end
$$;
--> statement-breakpoint
revoke execute on function app.package_labels_due(text, timestamptz, integer) from public, readonly_reporter;
--> statement-breakpoint
grant execute on function app.package_labels_due(text, timestamptz, integer) to app_user, app_reader;
--> statement-breakpoint

-- 3. The named package label files of the company recorded deleted, once their bytes are gone from
--    the store: the same rule checked again, the 30 days included. Answers each file recorded.
create or replace function app.package_labels_gone(p_entity smallint, p_files uuid[],
                                                   p_before timestamptz)
  returns setof uuid
  language plpgsql volatile security definer set search_path = '' as $$
begin
  if app.user_id() is null or not app.has_perm('files.process:entity') then
    raise exception 'files.process is required' using errcode = '42501';
  end if;
  if p_entity is null or not (p_entity = any (coalesce(app.entity_ids(), '{}'::int[]))) then
    raise exception 'the company is outside the request' using errcode = '42501';
  end if;
  if coalesce(pg_catalog.cardinality(p_files), 0) > 500 then
    raise exception 'at most 500 files' using errcode = '22023';
  end if;
  return query
    update public.files f
       set deleted_at = pg_catalog.now()
     where f.id = any (p_files)
       and f.entity_id = p_entity
       and f.purpose = 'package_label_sheet'
       and f.created_at < p_before
       and f.created_at < pg_catalog.now() - interval '30 days'
       and f.deleted_at is null
    returning f.id;
end
$$;
--> statement-breakpoint
revoke execute on function app.package_labels_gone(smallint, uuid[], timestamptz) from public, readonly_reporter;
--> statement-breakpoint
grant execute on function app.package_labels_gone(smallint, uuid[], timestamptz) to app_user;
