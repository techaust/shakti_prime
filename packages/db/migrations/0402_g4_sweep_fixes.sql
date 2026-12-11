-- G4's isolation sweep (docs/runs/phase4/g4-phase4-exit.md point 1, Report): the leaks it found,
-- each fixed from main's latest definition of its definer and changing only the leak. Grants stay
-- as they were (`create or replace` keeps them).
--
-- 1. app.project_qc_signed_off(project, step) answered whether a step's quality check was signed
--    off to any holder of projects.read in the project's company, so a Field Engineer learned it
--    of a project they are not on. It now answers only a caller who reads the project, as
--    projects_read does (the company's readers, or `own` on their own projects); the commands that
--    read it act on a project they read. From 0337.
create or replace function app.project_qc_signed_off(p_project uuid, p_step text) returns boolean
  language plpgsql stable security definer set search_path = '' as $$
begin
  if app.user_id() is null or not app.has_perm('projects.read:own') then
    raise exception 'projects.read is required' using errcode = '42501';
  end if;
  return exists (select 1 from public.projects p
                  where p.id = p_project
                    and p.entity_id = any (coalesce(app.entity_ids(), '{}'::int[]))
                    and (app.has_perm('projects.read:entity') or app.project_is_mine(p.id)))
     and app.qc_step_clear(p_project, p_step);
end
$$;
--> statement-breakpoint

-- 2. app.file_is_filed(file) and app.file_is_sensitive(file) answered whether a file was filed, or
--    filed as an identity or bank paper, whatever company it was in. Each now looks only at the
--    documents of the request's companies; every policy that calls them reads a file of those
--    companies, whose documents share its company (documents_file_entity_fk). From 0293.
create or replace function app.file_is_filed(p_file uuid) returns boolean
language plpgsql stable security definer set search_path = '' as $$
begin
  if not (app.has_perm('documents.write:own') or app.has_perm('files.process:entity')) then
    return false;
  end if;
  return exists (select 1 from public.documents d
                  where d.file_id = p_file and d.unfiled_at is null
                    and d.entity_id = any (coalesce(app.entity_ids(), '{}'::int[])));
end
$$;
--> statement-breakpoint
create or replace function app.file_is_sensitive(p_file uuid) returns boolean
language plpgsql stable security definer set search_path = '' as $$
begin
  if not (app.has_perm('documents.read:own') or app.has_perm('documents.write:own')
          or app.has_perm('files.process:entity')) then
    return false;
  end if;
  return exists (select 1 from public.documents d
                  where d.file_id = p_file and d.sensitive
                    and d.entity_id = any (coalesce(app.entity_ids(), '{}'::int[])));
end
$$;
--> statement-breakpoint

-- 3. app.document_intake_file_by_person() and app.document_intake_reject() let any principal with
--    projects.write and documents.write file or turn down a WhatsApp document at the database,
--    the Project Orchestrator's agent principal among them; only the people-only commands
--    `documents.intake.file` and `.reject` call them. Each now refuses a request that is not a
--    person's (`app.request_is_person()`), as their commands do. From 0344 and 0343.
create or replace function app.document_intake_file_by_person(
  p_intake uuid, p_kind text, p_requirement text, p_document uuid
) returns void
  language plpgsql volatile security definer set search_path = '' as $$
declare
  v_actor uuid := app.user_id();
  v_intake public.document_intakes;
  v_project public.projects;
  v_masked public.files;
  v_sensitive boolean := p_kind in ('identity_proof', 'bank_proof');
  v_paper boolean;
  v_number_kind text;
  v_from text;
  v_last_four text;
begin
  if v_actor is null or not app.has_perm('projects.write:own')
     or not app.has_perm('documents.write:own') then
    raise exception 'projects.write and documents.write are required' using errcode = '42501';
  end if;
  -- G4: a person files a document from the queue, never an agent, a voice session or the platform.
  if not app.request_is_person() then
    raise exception 'a person files a document' using errcode = '42501';
  end if;
  select * into v_intake from public.document_intakes i
   where i.id = p_intake and i.entity_id = any (coalesce(app.entity_ids(), '{}'::int[]))
   for update;
  if v_intake.id is null then
    raise exception 'document not found' using errcode = '42501';
  end if;
  select * into v_project from public.projects p
   where p.id = v_intake.project_id and p.entity_id = v_intake.entity_id
     and (app.has_perm('projects.write:entity') or app.project_is_mine(p.id));
  if v_project.id is null then
    raise exception 'document not found' using errcode = '42501';
  end if;
  -- J3's filing rule (documents_insert), exactly: documents.write for the company, or at own
  -- scope only as the customer's owner in the company (review M1).
  if not (app.has_perm('documents.write:entity')
          or exists (select 1 from public.account_entities ae
                      where ae.account_id = v_intake.account_id
                        and ae.entity_id = v_intake.entity_id
                        and ae.owner_id = v_actor)) then
    raise exception 'documents.write over the customer is required' using errcode = '42501';
  end if;
  if v_intake.state <> 'masked' then
    raise exception 'the document moved meanwhile' using errcode = '40001';
  end if;
  select * into v_masked from public.files f
   where f.id = v_intake.masked_file_id and f.entity_id = v_intake.entity_id;
  v_paper := v_intake.sensitive
    or pg_catalog.jsonb_array_length(coalesce(v_masked.scan_result -> 'lastFour' -> 'aadhaar', '[]'::jsonb)) > 0
    or pg_catalog.jsonb_array_length(coalesce(v_masked.scan_result -> 'lastFour' -> 'bankAccount', '[]'::jsonb)) > 0;
  if (v_sensitive or v_paper) and not app.has_perm('documents.sensitive.read:entity') then
    raise exception 'an identity or bank paper needs documents.sensitive.read' using errcode = '42501';
  end if;
  if v_paper and not v_sensitive then
    raise exception 'an identity or bank paper is filed only as one' using errcode = 'check_violation';
  end if;
  if v_project.account_id is distinct from v_intake.account_id
     or v_masked.account_id is distinct from v_intake.account_id then
    raise exception 'a document is filed against its own customer alone' using errcode = '42501';
  end if;
  if v_masked.purpose <> 'customer_document' or v_masked.status <> 'ready'
     or v_masked.deleted_at is not null
     or v_masked.scan_result ->> 'sanitising' is distinct from 'masked' then
    raise exception 'only a clean, masked copy is filed' using errcode = 'check_violation';
  end if;
  if p_requirement is not null
     and not exists (select 1 from public.document_requirements q
                      where q.entity_id = v_intake.entity_id and q.requirement_key = p_requirement
                        and q.active and p_kind = any (q.accepted_kinds)) then
    raise exception 'the requirement does not take this kind' using errcode = 'check_violation';
  end if;
  insert into public.documents (id, entity_id, account_id, project_id, requirement_key, kind,
                                file_id, sensitive, filed_by_kind, filed_by, confidence, filed_at)
  values (p_document, v_intake.entity_id, v_intake.account_id, v_intake.project_id,
          p_requirement, p_kind, v_masked.id, v_sensitive, 'person', v_actor, null,
          pg_catalog.now());
  if v_sensitive then
    v_number_kind := case p_kind when 'identity_proof' then 'aadhaar' else 'bank_proof' end;
    v_from := case p_kind when 'identity_proof' then 'aadhaar' else 'bankAccount' end;
    for v_last_four in
      select distinct x.value
        from pg_catalog.jsonb_array_elements_text(
               coalesce(v_masked.scan_result -> 'lastFour' -> v_from, '[]'::jsonb)) x
       where x.value ~ '^[0-9]{4}$'
    loop
      insert into public.identity_documents (id, entity_id, account_id, document_id, kind, last4,
                                             masked_file_id, created_by)
      values (app.uuid_v7(), v_intake.entity_id, v_intake.account_id, p_document, v_number_kind,
              v_last_four, v_masked.id, v_actor);
    end loop;
  end if;
  update public.document_intakes i
     set state = 'ready', document_id = p_document, decided_by = v_actor,
         sensitive = i.sensitive or v_sensitive, state_changed_at = pg_catalog.now(),
         updated_by = v_actor
   where i.id = v_intake.id;
  update public.document_requests r
     set close_reason = 'fulfilled', closed_at = pg_catalog.now()
   where r.id = v_intake.request_id and r.closed_at is null
     and not exists (
       select 1 from pg_catalog.unnest(r.requirement_keys) k(key)
        where not exists (select 1 from public.documents d
                           where d.entity_id = r.entity_id and d.account_id = v_intake.account_id
                             and d.unfiled_at is null and d.requirement_key = k.key
                             and (d.project_id is null or d.project_id = r.project_id)));
end
$$;
--> statement-breakpoint
create or replace function app.document_intake_reject(p_intake uuid, p_reason text)
  returns uuid
  language plpgsql volatile security definer set search_path = '' as $$
declare
  v_actor uuid := app.user_id();
  v_intake public.document_intakes;
begin
  if v_actor is null or not app.has_perm('projects.write:own') then
    raise exception 'projects.write is required' using errcode = '42501';
  end if;
  -- G4: a person turns a document down, never an agent, a voice session or the platform.
  if not app.request_is_person() then
    raise exception 'a person turns a document down' using errcode = '42501';
  end if;
  select * into v_intake from public.document_intakes i
   where i.id = p_intake and i.entity_id = any (coalesce(app.entity_ids(), '{}'::int[]))
     and exists (select 1 from public.projects p
                  where p.id = i.project_id and p.entity_id = i.entity_id
                    and (app.has_perm('projects.write:entity') or app.project_is_mine(p.id)))
   for update;
  if v_intake.id is null then
    raise exception 'document not found' using errcode = '42501';
  end if;
  if v_intake.sensitive and not app.has_perm('documents.sensitive.read:entity') then
    raise exception 'an identity or bank paper needs documents.sensitive.read' using errcode = '42501';
  end if;
  if v_intake.state not in ('pending', 'scanning', 'masked') then
    raise exception 'the document moved meanwhile' using errcode = '40001';
  end if;
  update public.document_intakes i
     set state = 'rejected', reject_reason = p_reason, decided_by = v_actor,
         state_changed_at = pg_catalog.now(), updated_by = v_actor
   where i.id = v_intake.id;
  if v_intake.masked_file_id is not null then
    update public.files f set deleted_at = pg_catalog.now()
     where f.id = v_intake.masked_file_id and f.deleted_at is null;
  end if;
  return v_intake.masked_file_id;
end
$$;
