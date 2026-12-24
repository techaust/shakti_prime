-- vs-buying: app.import_vendors_undo(company, job, vendors), the body it had, with two changes. A
--    vendor the file added in which somebody has written since, or of which somebody has written a
--    person, is archived with all of it, where it was deleted when nothing named it. Judged from
--    its own times, so a vendor an earlier undo archived and this file brought back is archived
--    again too. And it answers which vendors those are, which the undo marks as kept.
drop function app.import_vendors_undo(smallint, uuid, uuid[]);
--> statement-breakpoint
create function app.import_vendors_undo(p_entity smallint, p_job uuid, p_ids uuid[])
  returns table (removed integer, archived integer, written uuid[])
  language plpgsql volatile security definer set search_path = '' as $$
declare
  v_actor uuid := app.user_id();
  v_ids uuid[];
  v_free uuid[];
  v_written uuid[];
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
  -- Written since: the vendor or one of its people changed after the row went in. The adding writes
  -- the vendor, its person and the row in one transaction, so their times are one.
  select coalesce(array_agg(v.id), '{}'::uuid[]) into v_written
    from public.vendors v
   where v.id = any (v_ids) and v.is_active
     and exists (select 1 from public.import_rows r
                  where r.job_id = p_job and r.created_id = v.id and r.state = 'committed'
                    and (v.updated_at > r.updated_at
                         or exists (select 1 from public.vendor_contacts c
                                     where c.vendor_id = v.id and c.updated_at > r.updated_at)));
  select coalesce(array_agg(v.id), '{}'::uuid[]) into v_free
    from public.vendors v
   where v.id = any (v_ids)
     and v.is_active
     and v.updated_at = v.created_at
     and not exists (select 1 from public.vendor_contacts c
                      where c.vendor_id = v.id and c.updated_at > v.created_at)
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
  return query select v_removed, v_archived, v_written;
end
$$;
--> statement-breakpoint
revoke all on function app.import_vendors_undo(smallint, uuid, uuid[]) from public, readonly_reporter, app_reader;
--> statement-breakpoint
grant execute on function app.import_vendors_undo(smallint, uuid, uuid[]) to app_user;
