-- fu-calls-lists: what the undo of an import may write, and what it answers.
--
-- 1. The undo marks the rows whose records it kept (`import_rows.kept_in_use`).
grant update (kept_in_use) on import_rows to app_user;
--> statement-breakpoint

-- 2. app.installed_base_remove(job, serials): the body G3 left, which removes the serials nothing
--    has used since. It answers the serials it kept, where it answered only how many it removed, so
--    the undo can say which rows they are. A function cannot change what it answers, so it is made
--    again, with the grants it had.
drop function app.installed_base_remove(uuid, uuid[]);
--> statement-breakpoint
create function app.installed_base_remove(p_job uuid, p_serials uuid[])
  returns uuid[]
  language plpgsql volatile security definer set search_path = '' as $$
declare
  v_entity smallint;
  v_kind text;
  v_kept uuid[];
begin
  if app.user_id() is null
     or not app.has_perm('imports.write:entity')
     or not app.has_perm('inventory.warranty.write:entity') then
    raise exception 'permission imports.write and inventory.warranty.write required to undo an installed base'
      using errcode = 'insufficient_privilege';
  end if;
  select j.entity_id, j.kind into v_entity, v_kind from public.import_jobs j where j.id = p_job;
  if not found or not (v_entity = any (coalesce(app.entity_ids(), '{}'::int[]))) then
    raise exception 'import job % outside the request scope', p_job
      using errcode = 'insufficient_privilege';
  end if;
  if v_kind <> 'installed_base' then
    raise exception 'import job % is not an installed base', p_job
      using errcode = 'check_violation', constraint = 'import_job_state';
  end if;
  delete from public.serials s
   where s.id = any (p_serials)
     and s.entity_id = v_entity
     and s.state = 'with_customer'
     and exists (select 1 from public.import_rows r
                  where r.job_id = p_job and r.created_type = 'serial' and r.created_id = s.id)
     and not exists (select 1 from public.stock_movements m where m.serial_id = s.id)
     and not exists (select 1 from public.warranty_claims c
                      where s.id in (c.serial_id, c.replacement_serial_id, c.supplier_serial_id))
     and not exists (select 1 from public.stock_count_lines l where l.serial_id = s.id)
     and not exists (select 1 from public.dispatch_picks p where p.serial_id = s.id)
     and not exists (select 1 from public.dispatch_serials ds where ds.serial_id = s.id)
     and not exists (select 1 from public.stock_return_serials rs where rs.serial_id = s.id)
     and not exists (select 1 from public.surplus_pool sp where sp.serial_id = s.id);
  -- What the undo left: every serial of the job named here that is still there.
  select coalesce(pg_catalog.array_agg(s.id order by s.id), '{}'::uuid[]) into v_kept
    from public.serials s
   where s.id = any (p_serials)
     and exists (select 1 from public.import_rows r
                  where r.job_id = p_job and r.created_type = 'serial' and r.created_id = s.id);
  return v_kept;
end
$$;
--> statement-breakpoint
revoke execute on function app.installed_base_remove(uuid, uuid[]) from public, readonly_reporter, app_reader;
--> statement-breakpoint
grant execute on function app.installed_base_remove(uuid, uuid[]) to app_user;
