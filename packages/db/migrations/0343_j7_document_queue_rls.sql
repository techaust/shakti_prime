-- J7 Documents waiting for a person (docs/03-roadmap-appendix/phase4.md §7.5 point 5): a person
-- who writes the project files a waiting document (choosing or confirming its kind) or rejects it
-- with a reason, each through a definer of its own, since the document taken in is written by no
-- request. Filing follows J3's rules: the project's own customer, a masked copy that is theirs, an
-- identity or bank paper only as one and only with documents.sensitive.read; a rejected document's
-- masked copy is marked removed and its bytes deleted by the worker (documents.intake.rejected).

-- 1. A person files a waiting document (documents.intake.file): projects.write over the project
--    and documents.write, the kind a requirement of the company takes when one is named.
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
revoke execute on function app.document_intake_file_by_person(uuid, text, text, uuid)
  from public, readonly_reporter;
--> statement-breakpoint
grant execute on function app.document_intake_file_by_person(uuid, text, text, uuid) to app_user;
--> statement-breakpoint

-- 2. A person rejects a waiting document (documents.intake.reject), with the reason: projects.write
--    over the project, and documents.sensitive.read for an identity or bank paper. Its masked copy
--    is marked removed at once, so no one reads it again; the answer names the copy, whose bytes
--    the worker deletes.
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
--> statement-breakpoint
revoke execute on function app.document_intake_reject(uuid, text) from public, readonly_reporter;
--> statement-breakpoint
grant execute on function app.document_intake_reject(uuid, text) to app_user;
--> statement-breakpoint

-- 3. The platform's worker reads a document taken in on the read-only pool too, between its
--    steps (executeQuery), so the facts definer is the reader's as well.
grant execute on function app.document_intake_facts(uuid) to app_reader;
