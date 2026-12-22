-- J7 Document collection on WhatsApp (docs/03-roadmap-appendix/phase4.md §7.5, PRD WA-02,
-- SECURITY §5, §11 items 7 and 8): row security, grants, triggers and definers for the document
-- requests, the documents taken in from WhatsApp and the companies' document settings, and the
-- platform-only documents.classify.
--
-- A person asks a project's customer for a step's missing documents with projects.write over the
-- project (document_requests_insert). Everything the platform does after that runs as
-- system:workers through definers that check a platform-only grant (ADR 0020): the request's
-- template is queued with messaging.process; a file the customer sends back is taken in, its
-- masked copy kept as the customer's document, and filed or kept for a person with
-- documents.classify. A file is only ever filed against the project's own customer, from a number
-- of that customer, outside the company's trial, and a model never sees anything but the masked
-- copy (the worker reads it from the copy these definers record).

-- 1. updated_at
create trigger set_updated_at before update on document_requests
  for each row execute function app.set_updated_at();
--> statement-breakpoint
create trigger set_updated_at before update on document_intakes
  for each row execute function app.set_updated_at();
--> statement-breakpoint
create trigger set_updated_at before update on document_settings
  for each row execute function app.set_updated_at();
--> statement-breakpoint

-- 2. The platform-only permissions: main's latest list (J9's, j9_visit_booking_rls, with D2's, FN3's,
--    TC2's, U2's, AU1's and TC3's keys) kept, documents.classify added.
create or replace function app.platform_only_permissions() returns text[]
  language sql immutable set search_path = '' as $$
  select array['files.process', 'imports.process', 'crm.score.refresh', 'crm.duplicates.scan',
               'sales.quote.expire', 'notifications.send', 'knowledge.index',
               'crm.handover.run', 'platform.jobs.check', 'crm.retention.run',
               'webhooks.process', 'crm.dnd.record', 'knowledge.playbook.check',
               'calls.process', 'crm.ingest.run', 'messaging.process',
               'voice.session.record', 'sales.quote.accept.remote',
               'messaging.media.expire', 'projects.draft',
               'inventory.reservations.process',
               'finance.milestones.process',
               -- U2 reorder drafts and the purchase order's PDF and mail
               'procurement.reorder.draft', 'procurement.po.print',
               -- TC2 a Tally connector's own calls
               'tally.connector.sync',
               -- FN3 payment reminders
               'finance.reminders.process',
               -- D2 the e-way bill watch
               'inventory.eway.watch',
               -- AU1 the nightly demotion check
               'agents.autonomy.demote',
               -- TC3 reconciling Tally vouchers
               'finance.recon.match',
               -- J9 visit reminders
               'projects.reminders.process',
               -- J7 a customer's document from WhatsApp
               'documents.classify']::text[]
$$;
--> statement-breakpoint

-- 3. document_requests: read with the project (projects.read for the company, or own as its owner
--    or assignee); made by a person who writes the project, as themselves, for the project's own
--    customer, before anything is sent. A person's later request for the same step closes the one
--    it replaces; what came of sending it and its fulfilment are the platform's, through the
--    definers below. A closed request stays closed, and a request is sent once.
alter table document_requests enable row level security;
--> statement-breakpoint
alter table document_requests force row level security;
--> statement-breakpoint
create policy document_requests_read on document_requests for select to app_user, app_reader using (
  entity_id = any ((select app.entity_ids())::int[])
  and ((select app.has_perm('projects.read:entity'))
       or ((select app.has_perm('projects.read:own')) and app.project_is_mine(project_id))));
--> statement-breakpoint
create policy document_requests_insert on document_requests for insert to app_user with check (
  entity_id = any ((select app.entity_ids())::int[])
  and requested_by = (select app.user_id())
  and send_outcome is null
  and closed_at is null
  and ((select app.has_perm('projects.write:entity'))
       or ((select app.has_perm('projects.write:own')) and app.project_is_mine(project_id)))
  and exists (select 1 from projects p
               where p.id = document_requests.project_id
                 and p.entity_id = document_requests.entity_id
                 and p.account_id = document_requests.account_id
                 and p.state in ('active', 'on_hold')));
--> statement-breakpoint
create policy document_requests_replace on document_requests for update to app_user
  using (entity_id = any ((select app.entity_ids())::int[])
         and closed_at is null
         and ((select app.has_perm('projects.write:entity'))
              or ((select app.has_perm('projects.write:own')) and app.project_is_mine(project_id))))
  with check (entity_id = any ((select app.entity_ids())::int[])
              and close_reason = 'replaced');
--> statement-breakpoint
create or replace function app.document_requests_guard() returns trigger
  language plpgsql set search_path = '' as $$
begin
  if old.closed_at is not null and new.closed_at is distinct from old.closed_at then
    raise exception 'a closed document request stays closed' using errcode = 'check_violation';
  end if;
  if old.send_outcome is not null and new.send_outcome is distinct from old.send_outcome then
    raise exception 'a request is sent once' using errcode = 'check_violation';
  end if;
  return new;
end
$$;
--> statement-breakpoint
create trigger document_requests_guard before update on document_requests
  for each row execute function app.document_requests_guard();
--> statement-breakpoint
revoke all on document_requests from public, app_user, app_reader, readonly_reporter, auth_service, outbox_publisher;
--> statement-breakpoint
grant select, insert on document_requests to app_user;
--> statement-breakpoint
grant update (closed_at, close_reason, updated_at) on document_requests to app_user;
--> statement-breakpoint
grant select on document_requests to app_reader;
--> statement-breakpoint

-- 4. document_intakes: read with the project, as its requests are; written only through the
--    definers below.
alter table document_intakes enable row level security;
--> statement-breakpoint
alter table document_intakes force row level security;
--> statement-breakpoint
create policy document_intakes_read on document_intakes for select to app_user, app_reader using (
  entity_id = any ((select app.entity_ids())::int[])
  and ((select app.has_perm('projects.read:entity'))
       or ((select app.has_perm('projects.read:own')) and app.project_is_mine(project_id))));
--> statement-breakpoint
revoke all on document_intakes from public, app_user, app_reader, readonly_reporter, auth_service, outbox_publisher;
--> statement-breakpoint
grant select on document_intakes to app_user, app_reader;
--> statement-breakpoint

-- 5. document_settings: read by every principal acting in the company (the platform reads the
--    trial); written by an Executive (documents.write for every company), as themselves.
alter table document_settings enable row level security;
--> statement-breakpoint
alter table document_settings force row level security;
--> statement-breakpoint
create policy document_settings_read on document_settings for select to app_user, app_reader
  using (entity_id = any ((select app.entity_ids())::int[]));
--> statement-breakpoint
create policy document_settings_insert on document_settings for insert to app_user
  with check (entity_id = any ((select app.entity_ids())::int[])
              and (select app.has_perm('documents.write:all'))
              and updated_by = (select app.user_id()));
--> statement-breakpoint
create policy document_settings_update on document_settings for update to app_user
  using (entity_id = any ((select app.entity_ids())::int[])
         and (select app.has_perm('documents.write:all')))
  with check (entity_id = any ((select app.entity_ids())::int[])
              and (select app.has_perm('documents.write:all'))
              and updated_by = (select app.user_id()));
--> statement-breakpoint
revoke all on document_settings from public, app_user, app_reader, readonly_reporter, auth_service, outbox_publisher;
--> statement-breakpoint
-- A setting stays its company's: only the trial and who changed it change.
create or replace function app.document_settings_guard() returns trigger
  language plpgsql set search_path = '' as $$
begin
  if new.entity_id is distinct from old.entity_id then
    raise exception 'a setting stays its company''s' using errcode = 'check_violation';
  end if;
  return new;
end
$$;
--> statement-breakpoint
create trigger document_settings_guard before update on document_settings
  for each row execute function app.document_settings_guard();
--> statement-breakpoint
grant select, insert, update on document_settings to app_user;
--> statement-breakpoint
grant select on document_settings to app_reader;
--> statement-breakpoint

-- 6. The masked copy of a document waiting for a person: read by whoever writes its project, so
--    the queue shows it; an identity or bank paper only with documents.sensitive.read. Once filed,
--    it is read with its document (files_customer_document_read); once rejected, by no one.
create policy files_document_intake_read on files for select to app_user, app_reader using (
  purpose = 'customer_document'
  and entity_id = any ((select app.entity_ids())::int[])
  and exists (select 1 from document_intakes i
               where i.masked_file_id = files.id
                 and i.entity_id = files.entity_id
                 and i.state = 'masked'
                 and ((select app.has_perm('projects.write:entity'))
                      or ((select app.has_perm('projects.write:own'))
                          and app.project_is_mine(i.project_id)))
                 and (not i.sensitive
                      or (select app.has_perm('documents.sensitive.read:entity')))));
--> statement-breakpoint

-- 7. Where a request for a company's customer goes on WhatsApp: the company's approved template of
--    the purpose documents_requested, on the customer's newest chat with a number, not opted out,
--    whose person holds a WhatsApp consent in force. Called by the definers below only.
create or replace function app.documents_request_route(p_entity smallint, p_account uuid)
  returns table (outcome text, thread_id uuid, template_name text)
  language plpgsql stable security definer set search_path = '' as $$
declare
  v_template public.whatsapp_templates;
  v_thread public.whatsapp_threads;
begin
  select * into v_template from public.whatsapp_templates wt
   where wt.entity_id = p_entity and wt.purpose = 'documents_requested' and wt.language = 'en';
  if v_template.id is null then
    return query select 'no_template'::text, null::uuid, null::text;
    return;
  end if;
  if v_template.status <> 'approved' then
    return query select 'template_not_approved'::text, null::uuid, null::text;
    return;
  end if;
  select * into v_thread from public.whatsapp_threads t
   where t.entity_id = p_entity and t.account_id = p_account and t.wa_id is not null
   order by t.last_inbound_at desc nulls last, t.id desc
   limit 1;
  if v_thread.id is null then
    return query select 'no_chat'::text, null::uuid, null::text;
    return;
  end if;
  if app.whatsapp_number_opted_out('+' || v_thread.wa_id, v_thread.opted_out_at) then
    return query select 'opted_out'::text, null::uuid, null::text;
    return;
  end if;
  if not exists (select 1 from public.contact_phones cp
                   join public.account_contacts ac on ac.contact_id = cp.contact_id
                   join public.consents g on g.contact_id = cp.contact_id
                  where cp.e164 = '+' || v_thread.wa_id and ac.account_id = p_account
                    and g.channel = 'whatsapp' and g.purpose in ('service', 'promotional')
                    and g.withdrawn_at is null and g.given_at <= pg_catalog.now()) then
    return query select 'no_consent'::text, null::uuid, null::text;
    return;
  end if;
  return query select 'queued'::text, v_thread.id, v_template.name;
end
$$;
--> statement-breakpoint
revoke execute on function app.documents_request_route(smallint, uuid)
  from public, app_user, app_reader, readonly_reporter;
--> statement-breakpoint

-- 8. A person's check before asking (documents.request.create): where the request would go, for a
--    caller who writes the project. Answers the outcome alone.
create or replace function app.documents_request_check(p_project uuid) returns text
  language plpgsql stable security definer set search_path = '' as $$
declare
  v_entity smallint;
  v_account uuid;
  v_outcome text;
begin
  if app.user_id() is null or not app.has_perm('projects.write:own') then
    raise exception 'projects.write is required' using errcode = '42501';
  end if;
  select p.entity_id, p.account_id into v_entity, v_account
    from public.projects p
   where p.id = p_project
     and p.entity_id = any (coalesce(app.entity_ids(), '{}'::int[]))
     and (app.has_perm('projects.write:entity') or app.project_is_mine(p.id));
  if not found then
    raise exception 'project not found' using errcode = '42501';
  end if;
  select r.outcome into v_outcome from app.documents_request_route(v_entity, v_account) r;
  return v_outcome;
end
$$;
--> statement-breakpoint
revoke execute on function app.documents_request_check(uuid) from public, readonly_reporter;
--> statement-breakpoint
grant execute on function app.documents_request_check(uuid) to app_user;
--> statement-breakpoint

-- 9. The platform sends a request (documents.request.deliver, messaging.process): once, the
--    company's template queued on the customer's chat with the list as its one value, or what
--    stopped it recorded. No row when the request is not of the request's companies.
create or replace function app.documents_request_deliver(p_request uuid, p_params jsonb)
  returns table (outcome text, message_id uuid, thread_id uuid)
  language plpgsql volatile security definer set search_path = '' as $$
declare
  v_actor uuid := app.user_id();
  v_request public.document_requests;
  v_outcome text;
  v_thread uuid;
  v_template text;
  v_message uuid := app.uuid_v7();
begin
  if v_actor is null or not app.has_perm('messaging.process:entity') then
    raise exception 'messaging.process is required' using errcode = '42501';
  end if;
  if p_params is null or pg_catalog.jsonb_typeof(p_params) <> 'array'
     or pg_catalog.jsonb_array_length(p_params) <> 1 then
    raise exception 'a request takes the list as its one value' using errcode = 'check_violation';
  end if;
  select * into v_request from public.document_requests r
   where r.id = p_request and r.entity_id = any (coalesce(app.entity_ids(), '{}'::int[]))
   for update;
  if v_request.id is null then
    return;
  end if;
  if v_request.send_outcome is not null then
    return query select 'already'::text, v_request.message_id, v_request.thread_id;
    return;
  end if;
  select r.outcome, r.thread_id, r.template_name into v_outcome, v_thread, v_template
    from app.documents_request_route(v_request.entity_id, v_request.account_id) r;
  if v_outcome <> 'queued' then
    update public.document_requests r set send_outcome = v_outcome, sent_at = pg_catalog.now()
     where r.id = v_request.id;
    return query select v_outcome, null::uuid, null::uuid;
    return;
  end if;
  insert into public.whatsapp_messages (id, entity_id, thread_id, direction, kind, template_name,
                                        template_params, status, sent_by, created_at)
  values (v_message, v_request.entity_id, v_thread, 'outbound', 'template', v_template, p_params,
          'queued', v_actor, pg_catalog.now());
  update public.document_requests r
     set send_outcome = 'queued', thread_id = v_thread, message_id = v_message,
         sent_at = pg_catalog.now()
   where r.id = v_request.id;
  return query select 'queued'::text, v_message, v_thread;
end
$$;
--> statement-breakpoint
revoke execute on function app.documents_request_deliver(uuid, jsonb) from public, readonly_reporter;
--> statement-breakpoint
grant execute on function app.documents_request_deliver(uuid, jsonb) to app_user;
--> statement-breakpoint

-- 10. A customer's WhatsApp file that passed its checks, taken in (documents.intake.receive,
--     documents.classify): when its chat's customer, or the chat a request went to, has an open
--     request on a live project, the newest such request's project takes it, once. Whether the
--     chat's number belongs to the project's customer is recorded now; a stranger's file is never
--     filed by the platform. No row when the file is not a WhatsApp file of the request's companies.
create or replace function app.document_intake_receive(p_file uuid)
  returns table (outcome text, intake_id uuid)
  language plpgsql volatile security definer set search_path = '' as $$
declare
  v_actor uuid := app.user_id();
  v_file public.files;
  v_message_id uuid;
  v_thread_id uuid;
  v_thread public.whatsapp_threads;
  v_request public.document_requests;
  v_account uuid;
  v_id uuid;
begin
  if v_actor is null or not app.has_perm('documents.classify:entity') then
    raise exception 'documents.classify is required' using errcode = '42501';
  end if;
  select * into v_file from public.files f
   where f.id = p_file and f.entity_id = any (coalesce(app.entity_ids(), '{}'::int[]))
     and f.purpose = 'whatsapp_media';
  if v_file.id is null then
    return;
  end if;
  select i.id into v_id from public.document_intakes i where i.source_file_id = p_file;
  if v_id is not null then
    return query select 'already'::text, v_id;
    return;
  end if;
  if v_file.status <> 'ready' or v_file.deleted_at is not null then
    return query select 'not_ready'::text, null::uuid;
    return;
  end if;
  select m.id, m.thread_id into v_message_id, v_thread_id
    from public.whatsapp_messages m
   where m.file_id = p_file and m.entity_id = v_file.entity_id and m.direction = 'inbound'
   limit 1;
  if v_message_id is null then
    return query select 'no_request'::text, null::uuid;
    return;
  end if;
  select * into v_thread from public.whatsapp_threads t where t.id = v_thread_id;
  select r.* into v_request
    from public.document_requests r
    join public.projects p on p.id = r.project_id and p.entity_id = r.entity_id
   where r.entity_id = v_file.entity_id
     and r.closed_at is null
     and p.state in ('active', 'on_hold')
     and (r.account_id = v_thread.account_id or r.thread_id = v_thread.id)
   order by r.requested_at desc, r.id desc
   limit 1;
  if v_request.id is null then
    return query select 'no_request'::text, null::uuid;
    return;
  end if;
  -- Filed only ever against the project's own customer, whoever the chat is matched to now.
  select p.account_id into v_account from public.projects p where p.id = v_request.project_id;
  v_id := app.uuid_v7();
  insert into public.document_intakes (id, entity_id, request_id, project_id, account_id,
                                       thread_id, message_id, source_file_id, state,
                                       sender_is_customer, created_by)
  values (v_id, v_file.entity_id, v_request.id, v_request.project_id, v_account, v_thread.id,
          v_message_id, p_file, 'pending',
          v_thread.wa_id is not null
            and exists (select 1 from public.contact_phones cp
                          join public.account_contacts ac on ac.contact_id = cp.contact_id
                         where cp.e164 = '+' || v_thread.wa_id and ac.account_id = v_account),
          v_actor)
  on conflict on constraint document_intakes_source_file_unique do nothing;
  if not found then
    select i.id into v_id from public.document_intakes i where i.source_file_id = p_file;
    return query select 'already'::text, v_id;
    return;
  end if;
  return query select 'received'::text, v_id;
end
$$;
--> statement-breakpoint
revoke execute on function app.document_intake_receive(uuid) from public, readonly_reporter;
--> statement-breakpoint
grant execute on function app.document_intake_receive(uuid) to app_user;
--> statement-breakpoint

-- 11. What the platform's commands read of a document taken in (documents.classify): the intake,
--     its request's list and step, its project's flow and customer, and the checks of the file as
--     it came and of its masked copy (codes and the last-four lists, never a store key).
create or replace function app.document_intake_facts(p_intake uuid)
  returns table (
    id uuid,
    entity_id smallint,
    request_id uuid,
    project_id uuid,
    account_id uuid,
    state text,
    sender_is_customer boolean,
    scan_clean boolean,
    masked_file_id uuid,
    sensitive boolean,
    suggested_kind text,
    confidence numeric,
    review_reason text,
    classified_at timestamptz,
    document_id uuid,
    created_at timestamptz,
    source_file_id uuid,
    source_status text,
    source_scan jsonb,
    masked_status text,
    masked_scan jsonb,
    masked_account_id uuid,
    requirement_keys text[],
    step_key text,
    flow text,
    project_account_id uuid
  )
  language plpgsql stable security definer set search_path = '' as $$
begin
  if app.user_id() is null or not app.has_perm('documents.classify:entity') then
    raise exception 'documents.classify is required' using errcode = '42501';
  end if;
  return query
    select i.id, i.entity_id, i.request_id, i.project_id, i.account_id, i.state,
           i.sender_is_customer, i.scan_clean, i.masked_file_id, i.sensitive, i.suggested_kind,
           i.confidence, i.review_reason, i.classified_at, i.document_id, i.created_at,
           s.id, s.status, s.scan_result, m.status, m.scan_result, m.account_id,
           r.requirement_keys, r.step_key, p.flow, p.account_id
      from public.document_intakes i
      join public.document_requests r on r.id = i.request_id and r.entity_id = i.entity_id
      join public.projects p on p.id = i.project_id and p.entity_id = i.entity_id
      join public.files s on s.id = i.source_file_id and s.entity_id = i.entity_id
      left join public.files m on m.id = i.masked_file_id and m.entity_id = i.entity_id
     where i.id = p_intake
       and i.entity_id = any (coalesce(app.entity_ids(), '{}'::int[]));
end
$$;
--> statement-breakpoint
revoke execute on function app.document_intake_facts(uuid) from public, readonly_reporter;
--> statement-breakpoint
grant execute on function app.document_intake_facts(uuid) to app_user;
--> statement-breakpoint

-- 12. The file's malware scan recorded (documents.intake.scan): pending to scanning, once.
create or replace function app.document_intake_scanned(p_intake uuid, p_clean boolean)
  returns void
  language plpgsql volatile security definer set search_path = '' as $$
declare
  v_actor uuid := app.user_id();
begin
  if v_actor is null or not app.has_perm('documents.classify:entity') then
    raise exception 'documents.classify is required' using errcode = '42501';
  end if;
  update public.document_intakes i
     set state = 'scanning', scan_clean = p_clean, state_changed_at = pg_catalog.now(),
         updated_by = v_actor
   where i.id = p_intake and i.entity_id = any (coalesce(app.entity_ids(), '{}'::int[]))
     and i.state = 'pending';
  if not found then
    raise exception 'the document moved meanwhile' using errcode = '40001';
  end if;
end
$$;
--> statement-breakpoint
revoke execute on function app.document_intake_scanned(uuid, boolean) from public, readonly_reporter;
--> statement-breakpoint
grant execute on function app.document_intake_scanned(uuid, boolean) to app_user;
--> statement-breakpoint

-- 13. The masked copy kept (documents.intake.mask): a clean, masked WhatsApp file's bytes, copied
--     by the worker, recorded as a ready customer document of the project's customer, carrying the
--     checks' codes and the last four digits the masking step kept, under a plain name (never the
--     customer's own words). Whether it is an identity or bank paper follows from those digits.
create or replace function app.document_intake_masked(
  p_intake uuid, p_file uuid, p_bucket text, p_key text, p_content_type text, p_size integer,
  p_sha256 text
) returns boolean
  language plpgsql volatile security definer set search_path = '' as $$
declare
  v_actor uuid := app.user_id();
  v_intake public.document_intakes;
  v_source public.files;
  v_scan jsonb;
  v_last_four jsonb;
  v_sensitive boolean;
begin
  if v_actor is null or not app.has_perm('documents.classify:entity') then
    raise exception 'documents.classify is required' using errcode = '42501';
  end if;
  select * into v_intake from public.document_intakes i
   where i.id = p_intake and i.entity_id = any (coalesce(app.entity_ids(), '{}'::int[]))
   for update;
  if v_intake.id is null or v_intake.state <> 'scanning' then
    raise exception 'the document moved meanwhile' using errcode = '40001';
  end if;
  select * into v_source from public.files f
   where f.id = v_intake.source_file_id and f.entity_id = v_intake.entity_id;
  v_scan := coalesce(v_source.scan_result, '{}'::jsonb);
  if v_intake.scan_clean is not true or v_source.status <> 'ready'
     or v_scan ->> 'sanitising' is distinct from 'masked' then
    raise exception 'only a clean, masked file is kept' using errcode = 'check_violation';
  end if;
  v_last_four := pg_catalog.jsonb_build_object(
    'aadhaar', coalesce(v_scan -> 'lastFour' -> 'aadhaar', '[]'::jsonb),
    'bankAccount', coalesce(v_scan -> 'lastFour' -> 'bankAccount', '[]'::jsonb));
  v_sensitive := pg_catalog.jsonb_array_length(v_last_four -> 'aadhaar') > 0
                 or pg_catalog.jsonb_array_length(v_last_four -> 'bankAccount') > 0;
  insert into public.files (id, entity_id, purpose, bucket, key, name, content_type, size, sha256,
                            status, scan_result, account_id, created_by)
  values (p_file, v_intake.entity_id, 'customer_document', p_bucket, p_key,
          case when p_content_type = 'application/pdf' then 'whatsapp-document.pdf'
               else 'whatsapp-document.' || pg_catalog.split_part(p_content_type, '/', 2) end,
          p_content_type, p_size, p_sha256, 'ready',
          pg_catalog.jsonb_strip_nulls(pg_catalog.jsonb_build_object(
            'scanner', v_scan -> 'scanner', 'verdict', v_scan -> 'verdict',
            'sanitising', 'masked', 'regionsMasked', v_scan -> 'regionsMasked')
          ) || pg_catalog.jsonb_build_object('lastFour', v_last_four),
          v_intake.account_id, v_actor);
  update public.document_intakes i
     set state = 'masked', masked_file_id = p_file, sensitive = v_sensitive,
         state_changed_at = pg_catalog.now(), updated_by = v_actor
   where i.id = v_intake.id;
  return v_sensitive;
end
$$;
--> statement-breakpoint
revoke execute on function app.document_intake_masked(uuid, uuid, text, text, text, integer, text)
  from public, readonly_reporter;
--> statement-breakpoint
grant execute on function app.document_intake_masked(uuid, uuid, text, text, text, integer, text)
  to app_user;
--> statement-breakpoint

-- 14. The classifier's answer recorded (documents.intake.classify), once: with no requirement key,
--     the document waits for a person with the suggestion and the reason; with one, the platform
--     files it there. A filing is refused here too, whatever the command decided, for a stranger's
--     number, a company in its trial, a copy that is not the project's customer's clean masked
--     document, an identity or bank paper named as another kind, or a requirement the request did
--     not ask for or that does not take the kind. An identity or bank paper keeps the last four
--     digits the masking step kept as its identity document (SECURITY §5). A request whose
--     documents are all filed is closed as fulfilled.
create or replace function app.document_intake_classified(
  p_intake uuid, p_kind text, p_confidence numeric, p_review_reason text, p_requirement text,
  p_document uuid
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
revoke execute on function app.document_intake_classified(uuid, text, numeric, text, text, uuid)
  from public, readonly_reporter;
--> statement-breakpoint
grant execute on function app.document_intake_classified(uuid, text, numeric, text, text, uuid)
  to app_user;
