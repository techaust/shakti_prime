-- fu-calls-lists: a vendor a person archived is never brought back by a vendor list.
--
-- 1. The import job whose undo archived a vendor. An import brings back only such a vendor; one a
--    person archived, before the undo or after a later file brought it back, names no job.
ALTER TABLE "vendors" ADD COLUMN "archived_by_import" uuid;--> statement-breakpoint
ALTER TABLE "vendors" ADD CONSTRAINT "vendors_archived_by_import_check" CHECK ("vendors"."archived_by_import" is null or not "vendors"."is_active");--> statement-breakpoint
grant update (archived_by_import) on vendors to app_user;
--> statement-breakpoint
-- 2. app.import_vendors_undo(): the body it had, with three changes. It names its job on the vendors
--    it archives; it leaves a vendor a person archived as it is, also one nothing refers to, which it
--    would otherwise remove and a later file add anew; and it answers a person only, as the undo has always been one's own: a voice session,
--    which carries its speaker's grants, is refused.
create or replace function app.import_vendors_undo(p_entity smallint, p_job uuid, p_ids uuid[])
  returns table (removed integer, archived integer)
  language plpgsql volatile security definer set search_path = '' as $$
declare
  v_actor uuid := app.user_id();
  v_ids uuid[];
  v_free uuid[];
  v_removed integer := 0;
  v_archived integer := 0;
begin
  if v_actor is null
     or not app.request_is_person()
     or not app.has_perm('imports.write:entity')
     or not app.has_perm('procurement.po.write:entity') then
    raise exception 'a person with imports.write and procurement.po.write is required' using errcode = '42501';
  end if;
  if not (p_entity = any (coalesce(app.entity_ids(), '{}'::int[]))) then
    raise exception 'the company is outside the request' using errcode = '42501';
  end if;
  if not exists (select 1 from public.import_jobs j
                  where j.id = p_job and j.entity_id = p_entity and j.kind = 'vendors') then
    raise exception 'no vendors import of the company' using errcode = '42501';
  end if;
  select coalesce(array_agg(distinct r.created_id), '{}'::uuid[]) into v_ids
    from public.import_rows r
   where r.job_id = p_job and r.created_type = 'vendor' and r.state = 'committed'
     and r.created_id = any (coalesce(p_ids, '{}'::uuid[]));
  perform 1 from public.vendors v where v.id = any (v_ids) order by v.id for update;
  select coalesce(array_agg(v.id), '{}'::uuid[]) into v_free
    from public.vendors v
   where v.id = any (v_ids)
     and v.is_active
     and not exists (select 1 from public.vendor_quotes q where q.vendor_id = v.id)
     and not exists (select 1 from public.item_vendors iv where iv.vendor_id = v.id)
     and not exists (select 1 from public.purchase_orders po where po.vendor_id = v.id)
     and not exists (select 1 from public.serials s where s.vendor_id = v.id)
     and not exists (select 1 from public.warranty_claims wc where wc.vendor_id = v.id)
     and not exists (select 1 from public.project_cost_lines cl where cl.vendor_id = v.id);
  delete from public.vendor_contacts c where c.vendor_id = any (v_free);
  delete from public.vendors v where v.id = any (v_free);
  get diagnostics v_removed = row_count;
  update public.vendors v set is_active = false, archived_by_import = p_job, updated_by = v_actor
   where v.id = any (v_ids) and not (v.id = any (v_free)) and v.is_active;
  get diagnostics v_archived = row_count;
  return query select v_removed, v_archived;
end
$$;
