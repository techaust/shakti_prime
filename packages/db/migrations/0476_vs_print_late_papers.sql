-- vs-print: a paper printed late never replaces the newer one of the same record. Two definers of the
-- render worker, each from its latest text, guard, company filter and grants as they were.

-- 1. app.attach_proforma_pdf(company, proforma, file, version): the PDF the render worker recorded, on
--    its proforma: a ready proforma_pdf file of the proforma's company, on a proforma of the request.
--    Version 1 is the proforma as issued: it goes on a live proforma that has no PDF. Version 2 is
--    marked cancelled: it goes on a cancelled proforma alone, in place of the first. The same file
--    again changes nothing. Only the worker principal (files.process). Answers 'attached' when the
--    proforma names the file; 'superseded' for a version 1 that comes once the proforma is cancelled,
--    which is never attached, since it says "Pay now" and the marked one is on its way or there; and
--    'refused' for anything else.
drop function app.attach_proforma_pdf(smallint, uuid, uuid);
--> statement-breakpoint
create function app.attach_proforma_pdf(p_entity smallint, p_proforma uuid, p_file uuid,
                                        p_version integer)
  returns text
  language plpgsql volatile security definer set search_path = '' as $$
declare
  v_attached uuid;
  v_cancelled boolean;
begin
  if app.user_id() is null or not app.has_perm('files.process:entity') then
    raise exception 'files.process is required' using errcode = '42501';
  end if;
  if not (p_entity = any (coalesce(app.entity_ids(), '{}'::int[]))) then
    raise exception 'the company is outside the request' using errcode = '42501';
  end if;
  if not exists (select 1 from public.files f
                  where f.id = p_file and f.entity_id = p_entity
                    and f.purpose = 'proforma_pdf' and f.status = 'ready') then
    return 'refused';
  end if;
  -- The update waits for a cancel under way and judges the proforma as the cancel left it.
  update public.proformas p
     set pdf_file_id = p_file,
         updated_by = app.user_id()
   where p.id = p_proforma
     and p.entity_id = p_entity
     and (p.pdf_file_id = p_file
          or (p_version = 1 and p.pdf_file_id is null and p.state <> 'cancelled')
          or (p_version = 2 and p.state = 'cancelled'))
  returning p.pdf_file_id into v_attached;
  if v_attached is not null then
    return 'attached';
  end if;
  select p.state = 'cancelled' into v_cancelled
    from public.proformas p where p.id = p_proforma and p.entity_id = p_entity;
  return case when p_version = 1 and v_cancelled then 'superseded' else 'refused' end;
end
$$;
--> statement-breakpoint
revoke execute on function app.attach_proforma_pdf(smallint, uuid, uuid, integer) from public, readonly_reporter;
--> statement-breakpoint
grant execute on function app.attach_proforma_pdf(smallint, uuid, uuid, integer) to app_user;
--> statement-breakpoint

-- 2. app.attach_handover_kit(company, handover, file): the kit's PDF the render worker recorded, on
--    its handover: a ready handover_kit_pdf file of the handover's company. The same file again
--    changes nothing; a kit asked for later replaces the one named, and the earlier files stay; a
--    kit asked for earlier changes nothing, however late it was printed. A kit's file has the id of
--    the event that asked for it, and those ids are UUIDv7, so their order is the order of asking;
--    the day a file was recorded is only when its print ended. Only the worker principal
--    (files.process). Answers `{ projectId, changed }`, or null for a file or handover it does not
--    take.
create or replace function app.attach_handover_kit(p_entity smallint, p_handover uuid, p_file uuid)
  returns jsonb
  language plpgsql volatile security definer set search_path = '' as $$
declare
  v_h public.project_handovers;
begin
  if app.user_id() is null or not app.has_perm('files.process:entity') then
    raise exception 'files.process is required' using errcode = '42501';
  end if;
  if not (p_entity = any (coalesce(app.entity_ids(), '{}'::int[]))) then
    raise exception 'the company is outside the request' using errcode = '42501';
  end if;
  if not exists (select 1 from public.files f
                  where f.id = p_file and f.entity_id = p_entity and f.purpose = 'handover_kit_pdf'
                    and f.status = 'ready' and f.deleted_at is null) then
    return null;
  end if;
  select * into v_h from public.project_handovers h
   where h.id = p_handover and h.entity_id = p_entity
     for update;
  if v_h.id is null then
    return null;
  end if;
  if v_h.kit_file_id >= p_file then
    return pg_catalog.jsonb_build_object('projectId', v_h.project_id, 'changed', false);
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
