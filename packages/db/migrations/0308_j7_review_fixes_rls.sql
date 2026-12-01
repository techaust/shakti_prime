-- J7 review fixes (docs/runs/phase4/j7-whatsapp-documents.md, Review): the person's filing from
-- the queue holds J3's filing rule exactly (M1), and the platform's filing checks the threshold
-- the command decided on again (L1). Both definers as 0306 and 0307 wrote them otherwise.

-- 1. A person files a waiting document: as 0307, with documents.write at own scope only for the
--    customer's owner in the company, as documents_insert allows.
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

-- 2. The classifier's answer recorded: as 0306, taking the threshold the command decided on and
--    refusing a platform filing below it. The six-argument form is dropped, so no caller files
--    without the check.
drop function if exists app.document_intake_classified(uuid, text, numeric, text, text, uuid);
--> statement-breakpoint
create or replace function app.document_intake_classified(
  p_intake uuid, p_kind text, p_confidence numeric, p_review_reason text, p_requirement text,
  p_document uuid, p_threshold numeric
) returns text
  language plpgsql volatile security definer set search_path = '' as $$
declare
  v_actor uuid := app.user_id();
  v_intake public.document_intakes;
  v_request public.document_requests;
  v_project public.projects;
  v_masked public.files;
  v_sensitive boolean;
  v_number_kind text;
  v_from text;
  v_last_four text;
begin
  if v_actor is null or not app.has_perm('documents.classify:entity') then
    raise exception 'documents.classify is required' using errcode = '42501';
  end if;
  select * into v_intake from public.document_intakes i
   where i.id = p_intake and i.entity_id = any (coalesce(app.entity_ids(), '{}'::int[]))
   for update;
  if v_intake.id is null or v_intake.state <> 'masked' or v_intake.classified_at is not null then
    raise exception 'the document moved meanwhile' using errcode = '40001';
  end if;
  if (p_kind is null) <> (p_confidence is null) then
    raise exception 'a kind is suggested with its confidence' using errcode = 'check_violation';
  end if;
  if p_requirement is null then
    if p_review_reason is null then
      raise exception 'a document left for a person says why' using errcode = 'check_violation';
    end if;
    update public.document_intakes i
       set suggested_kind = p_kind, confidence = p_confidence, review_reason = p_review_reason,
           classified_at = pg_catalog.now(),
           sensitive = i.sensitive or coalesce(p_kind in ('identity_proof', 'bank_proof'), false),
           updated_by = v_actor
     where i.id = v_intake.id;
    return 'masked';
  end if;

  if p_review_reason is not null or p_kind is null or p_document is null then
    raise exception 'a filing names its kind and document' using errcode = 'check_violation';
  end if;
  -- The threshold the command decided on, checked again here (review L1): a filing below it, or
  -- with no threshold, is refused whatever the command decided.
  if p_threshold is null or p_threshold <= 0 or p_threshold > 1 or p_confidence < p_threshold then
    raise exception 'the platform files only a confidence at or above the threshold'
      using errcode = '42501';
  end if;
  if not v_intake.sender_is_customer then
    raise exception 'a file from a number not of the customer is never filed by the platform'
      using errcode = '42501';
  end if;
  if coalesce((select s.trial from public.document_settings s
                where s.entity_id = v_intake.entity_id), true) then
    raise exception 'every document waits for a person during the trial' using errcode = '42501';
  end if;
  select * into v_request from public.document_requests r where r.id = v_intake.request_id;
  select * into v_project from public.projects p where p.id = v_intake.project_id;
  select * into v_masked from public.files f
   where f.id = v_intake.masked_file_id and f.entity_id = v_intake.entity_id;
  if v_project.account_id is distinct from v_intake.account_id
     or v_masked.account_id is distinct from v_intake.account_id then
    raise exception 'a document is filed against its own customer alone' using errcode = '42501';
  end if;
  if v_masked.purpose <> 'customer_document' or v_masked.status <> 'ready'
     or v_masked.deleted_at is not null
     or v_masked.scan_result ->> 'sanitising' is distinct from 'masked' then
    raise exception 'only a clean, masked copy is filed' using errcode = 'check_violation';
  end if;
  v_sensitive := p_kind in ('identity_proof', 'bank_proof');
  if v_intake.sensitive and not v_sensitive then
    raise exception 'an identity or bank paper is filed only as one' using errcode = 'check_violation';
  end if;
  if not (p_requirement = any (v_request.requirement_keys))
     or not exists (select 1 from public.document_requirements q
                     where q.entity_id = v_intake.entity_id and q.flow = v_project.flow
                       and q.step_key = v_request.step_key and q.requirement_key = p_requirement
                       and q.active and p_kind = any (q.accepted_kinds)) then
    raise exception 'the request did not ask for this kind' using errcode = 'check_violation';
  end if;

  insert into public.documents (id, entity_id, account_id, project_id, requirement_key, kind,
                                file_id, sensitive, filed_by_kind, filed_by, confidence, filed_at)
  values (p_document, v_intake.entity_id, v_intake.account_id, v_intake.project_id,
          p_requirement, p_kind, v_masked.id, v_sensitive, 'classifier', v_actor, p_confidence,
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
     set state = 'ready', document_id = p_document, suggested_kind = p_kind,
         confidence = p_confidence, review_reason = null, classified_at = pg_catalog.now(),
         sensitive = i.sensitive or v_sensitive, state_changed_at = pg_catalog.now(),
         updated_by = v_actor
   where i.id = v_intake.id;
  update public.document_requests r
     set close_reason = 'fulfilled', closed_at = pg_catalog.now()
   where r.id = v_request.id and r.closed_at is null
     and not exists (
       select 1 from pg_catalog.unnest(r.requirement_keys) k(key)
        where not exists (select 1 from public.documents d
                           where d.entity_id = r.entity_id and d.account_id = v_intake.account_id
                             and d.unfiled_at is null and d.requirement_key = k.key
                             and (d.project_id is null or d.project_id = r.project_id)));
  return 'ready';
end
$$;
--> statement-breakpoint
revoke execute on function app.document_intake_classified(uuid, text, numeric, text, text, uuid, numeric)
  from public, readonly_reporter;
--> statement-breakpoint
grant execute on function app.document_intake_classified(uuid, text, numeric, text, text, uuid, numeric)
  to app_user;
