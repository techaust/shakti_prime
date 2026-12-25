-- fu-files-certain (docs/runs/phase7/fu-files-certain.md): no file without its row, and no row
-- without its file. Every change to a function starts from its latest text; what is not named here
-- stands as it was, guards, company filters and grants included.

-- 1. The mark of a file the store will not delete is the worker's to set. It says nothing new of the
--    file, so it does not move `updated_at`, by which the sweeps count a file's hours. The guard has
--    set `updated_at` on every update since it came, so the older trigger that did the same goes.
grant update (delete_refused_since) on files to app_user;
--> statement-breakpoint
drop trigger set_updated_at on files;
--> statement-breakpoint
create or replace function app.files_guard_update() returns trigger
language plpgsql set search_path = '' as $$
begin
  -- A salary sheet's row is written by its two definers alone (6), as the person who makes the sheet;
  -- no policy lets a request change one.
  if old.purpose <> 'salary_sheet' and not app.has_perm('files.process:entity')
     and (new.key is distinct from old.key
          or new.content_type is distinct from old.content_type
          or new.size is distinct from old.size
          or new.sha256 is distinct from old.sha256
          or new.scan_result is distinct from old.scan_result
          or new.delete_refused_since is distinct from old.delete_refused_since) then
    raise exception 'only the file checks change a stored file'
      using errcode = 'insufficient_privilege';
  end if;
  -- Nothing but the mark: the file is as it was.
  if new.delete_refused_since is distinct from old.delete_refused_since
     and pg_catalog.to_jsonb(new) - 'delete_refused_since' = pg_catalog.to_jsonb(old) - 'delete_refused_since' then
    return new;
  end if;
  new.updated_by := coalesce(app.user_id(), new.updated_by);
  new.updated_at := pg_catalog.now();
  return new;
end
$$;
--> statement-breakpoint

-- 2. One lock for each key of the store. Whoever writes a file's row takes it, whichever way the row
--    comes, and so does the round of stored files while it deletes bytes no row names (13): a row
--    written meanwhile waits until those bytes are gone, and its writer then stores its own; bytes
--    whose row came first are left.
create or replace function app.lock_stored_key(p_bucket text, p_key text) returns void
  language sql volatile set search_path = '' as $$
  select pg_catalog.pg_advisory_xact_lock(
           pg_catalog.hashtextextended(coalesce(p_bucket, '') || '/' || coalesce(p_key, ''), 7100))
$$;
--> statement-breakpoint
create or replace function app.files_lock_key() returns trigger
  language plpgsql set search_path = '' as $$
begin
  perform app.lock_stored_key(new.bucket, new.key);
  return new;
end
$$;
--> statement-breakpoint
create trigger files_lock_key before insert on files
  for each row execute function app.files_lock_key();
--> statement-breakpoint
revoke execute on function app.files_lock_key() from public, readonly_reporter;
--> statement-breakpoint
revoke execute on function app.lock_stored_key(text, text) from public, readonly_reporter;
--> statement-breakpoint
grant execute on function app.lock_stored_key(text, text) to app_user;
--> statement-breakpoint

-- 3. A salary sheet that was never recorded holds everyone's pay inputs under a key nobody opens: the
--    worker sees that row alone (its place and size, never a recorded sheet), so the sweep of
--    abandoned uploads takes it as it takes any other.
drop policy files_salary_sheet_only on files;
--> statement-breakpoint
create policy files_salary_sheet_only on files as restrictive for select to app_user, app_reader using (
  purpose <> 'salary_sheet'
  or (select app.has_perm('hr.export:all'))
  or (status in ('pending', 'rejected') and (select app.has_perm('files.process:entity'))));
--> statement-breakpoint

-- 4. The sweep of abandoned uploads counts a file's day from its latest try (`reservedAt`).
create or replace function app.stale_upload_entities(p_minutes integer) returns setof smallint
language plpgsql stable security definer set search_path = '' as $$
begin
  if not app.has_perm('files.process:all') then
    raise exception 'permission files.process:all required' using errcode = 'insufficient_privilege';
  end if;
  return query
    select distinct f.entity_id
      from public.files f
     where f.status = 'pending'
       and coalesce((f.scan_result ->> 'reservedAt')::timestamptz, f.created_at)
           < pg_catalog.now() - pg_catalog.make_interval(mins => greatest(p_minutes, 0))
     order by f.entity_id;
end
$$;
--> statement-breakpoint
revoke execute on function app.stale_upload_entities(integer) from public, readonly_reporter;
--> statement-breakpoint
grant execute on function app.stale_upload_entities(integer) to app_user, app_reader;
--> statement-breakpoint

-- 5. app.attach_call_recording(): makes the recording's row, reserved before its bytes were stored,
--    ready; and answers `erased` when the lead or the person called was erased since the dial.
create or replace function app.attach_call_recording(
  p_entity smallint,
  p_call uuid,
  p_file uuid,
  p_bucket text,
  p_key text,
  p_name text,
  p_content_type text,
  p_size integer,
  p_sha256 text
) returns table (outcome text, file_id uuid)
  language plpgsql volatile security definer set search_path = '' as $$
declare
  v_call public.provider_calls%rowtype;
  v_account uuid;
  v_contact uuid;
  v_file public.files%rowtype;
begin
  perform app.require_calls_process(p_entity);
  if p_content_type is null or p_content_type not in ('audio/mpeg', 'audio/wav') then
    raise exception 'a call recording is an MP3 or a WAV file' using errcode = 'check_violation';
  end if;
  -- The extension's case sits in parentheses: an IF condition ends at its first bare THEN.
  if p_key is distinct from (p_entity::text || '/call_recording/' || p_file::text
       || (case p_content_type when 'audio/mpeg' then '.mp3' else '.wav' end)) then
    raise exception 'a call recording is stored under its own key' using errcode = 'check_violation';
  end if;
  -- The customer, then the person, then the call: the order an erasure takes them in, so the one that
  -- comes second waits, and sees what the first left.
  select o.account_id, cp.contact_id into v_account, v_contact
    from public.provider_calls pc
    left join public.opportunities o on o.id = pc.opportunity_id
    left join public.contact_phones cp on cp.id = pc.contact_phone_id
   where pc.id = p_call and pc.entity_id = p_entity;
  perform 1 from public.accounts a where a.id = v_account for share;
  perform 1 from public.contacts c where c.id = v_contact for share;
  select * into v_call from public.provider_calls pc
   where pc.id = p_call and pc.entity_id = p_entity
     for update;
  if not found then
    return query select 'missing'::text, null::uuid;
    return;
  end if;
  if v_call.recording_file_id = p_file then
    return query select 'already'::text, p_file;
    return;
  end if;
  if v_call.recording_file_id is not null then
    return query select 'other_file'::text, v_call.recording_file_id;
    return;
  end if;
  if app.provider_call_rank(v_call.status) < 3 then
    return query select 'not_ended'::text, null::uuid;
    return;
  end if;
  -- Erased meanwhile, the lead or the person called (a dial always names a number until its person
  -- goes): no recording of them is kept.
  if exists (select 1 from public.opportunities o
              where o.id = v_call.opportunity_id and o.anonymised_at is not null)
     or (v_call.contact_phone_id is null and (v_contact is not null or v_call.direction = 'outbound')) then
    return query select 'erased'::text, null::uuid;
    return;
  end if;
  select * into v_file from public.files f where f.id = p_file for update;
  if v_file.id is null then
    insert into public.files (id, entity_id, purpose, bucket, key, name, content_type, size, sha256,
                              status, scan_result, created_by)
      values (p_file, p_entity, 'call_recording', p_bucket, p_key, p_name, p_content_type, p_size,
              p_sha256, 'ready',
              pg_catalog.jsonb_build_object('scanner', 'none', 'source', 'call_provider'),
              app.user_id());
  elsif v_file.entity_id = p_entity and v_file.purpose = 'call_recording'
        and v_file.status = 'pending' and v_file.deleted_at is null
        and v_file.bucket = p_bucket and v_file.key = p_key then
    update public.files f
       set status = 'ready', size = p_size, sha256 = p_sha256, updated_by = app.user_id(),
           scan_result = pg_catalog.jsonb_build_object('scanner', 'none', 'source', 'call_provider')
     where f.id = p_file;
  elsif v_file.deleted_at is not null then
    return query select 'erased'::text, null::uuid;
    return;
  else
    raise exception 'the recording is not the one reserved' using errcode = 'check_violation';
  end if;
  update public.provider_calls pc set recording_file_id = p_file where pc.id = p_call;
  return query select 'attached'::text, p_file;
end
$$;
--> statement-breakpoint
revoke execute on function app.attach_call_recording(smallint, uuid, uuid, text, text, text, text, integer, text) from public, readonly_reporter;
--> statement-breakpoint
grant execute on function app.attach_call_recording(smallint, uuid, uuid, text, text, text, text, integer, text) to app_user;
--> statement-breakpoint

-- 6. The month's salary sheet. app.salary_sheet_reserve_file(): its file's row, `pending`, before its
--    bytes, by the people who may make the sheet; a row the sweep refused since is taken up again,
--    since a sheet's file has the sheet's id. app.salary_sheet_attach_file() makes that row ready.
create or replace function app.salary_sheet_reserve_file(p_sheet uuid, p_bucket text, p_key text,
                                                         p_name text, p_size integer, p_sha256 text)
  returns text
  language plpgsql volatile security definer set search_path = '' as $$
declare
  s public.salary_sheets;
  f public.files;
begin
  select * into s from public.salary_sheets x where x.id = p_sheet;
  if not found then
    raise exception 'hr.export for the company is required' using errcode = '42501';
  end if;
  perform app.salary_sheet_caller(s.entity_id);
  select * into s from public.salary_sheets x where x.id = p_sheet for update;
  if p_key is distinct from s.entity_id::text || '/salary_sheet/' || p_sheet::text || '.xlsx' then
    raise exception 'a sheet''s file is stored under its own key'
      using errcode = 'check_violation', constraint = 'salary_sheet_file_key';
  end if;
  if s.file_id is not null then
    return 'recorded';
  end if;
  insert into public.files (id, entity_id, purpose, bucket, key, name, content_type, size, sha256,
                            status, scan_result, created_by)
  values (p_sheet, s.entity_id, 'salary_sheet', p_bucket, p_key, p_name, 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
          p_size, p_sha256, 'pending',
          pg_catalog.jsonb_build_object('reservedAt', pg_catalog.now()), app.user_id())
  on conflict (id) do nothing;
  if found then
    return 'reserved';
  end if;
  select * into f from public.files x where x.id = p_sheet for update;
  if f.purpose is distinct from 'salary_sheet' or f.bucket is distinct from p_bucket
     or f.key is distinct from p_key then
    raise exception 'the version''s file is recorded already'
      using errcode = '23505', constraint = 'salary_sheet_file_recorded';
  end if;
  if f.deleted_at is not null
     or not (f.status = 'pending'
             or (f.status = 'rejected' and f.scan_result ->> 'rejectReason' = 'file_upload_abandoned')) then
    return 'refused';
  end if;
  update public.files x
     set status = 'pending', updated_by = app.user_id(), delete_refused_since = null,
         scan_result = pg_catalog.jsonb_build_object('reservedAt', pg_catalog.now())
   where x.id = p_sheet;
  return 'reserved';
end
$$;
--> statement-breakpoint
revoke execute on function app.salary_sheet_reserve_file(uuid, text, text, text, integer, text) from public, readonly_reporter;
--> statement-breakpoint
grant execute on function app.salary_sheet_reserve_file(uuid, text, text, text, integer, text) to app_user;
--> statement-breakpoint
create or replace function app.salary_sheet_attach_file(p_sheet uuid, p_file uuid, p_bucket text,
                                                        p_key text, p_name text, p_size integer,
                                                        p_sha256 text)
  returns boolean
  language plpgsql volatile security definer set search_path = '' as $$
declare
  s public.salary_sheets;
  f public.files;
begin
  select * into s from public.salary_sheets x where x.id = p_sheet;
  if not found then
    raise exception 'hr.export for the company is required' using errcode = '42501';
  end if;
  perform app.salary_sheet_caller(s.entity_id);
  select * into s from public.salary_sheets x where x.id = p_sheet for update;
  if p_file is null
     or p_key is distinct from s.entity_id::text || '/salary_sheet/' || p_file::text || '.xlsx' then
    raise exception 'a sheet''s file is stored under its own key'
      using errcode = 'check_violation', constraint = 'salary_sheet_file_key';
  end if;
  if s.file_id is not null then
    select * into f from public.files x where x.id = s.file_id;
    if s.file_id = p_file and f.bucket = p_bucket and f.size = p_size and f.sha256 = p_sha256 then
      return false;
    end if;
    raise exception 'the version''s file is recorded already'
      using errcode = '23505', constraint = 'salary_sheet_file_recorded';
  end if;
  select * into f from public.files x where x.id = p_file for update;
  if f.id is not null then
    if f.purpose <> 'salary_sheet' or f.status <> 'pending' or f.deleted_at is not null
       or f.bucket is distinct from p_bucket or f.key is distinct from p_key then
      raise exception 'the version''s file is recorded already'
        using errcode = '23505', constraint = 'salary_sheet_file_recorded';
    end if;
    update public.files x
       set status = 'ready', size = p_size, sha256 = p_sha256, updated_by = app.user_id(),
           scan_result = '{"scanner": "none", "sanitising": "made"}'::jsonb
     where x.id = p_file;
    update public.salary_sheets set file_id = p_file where id = p_sheet;
    return true;
  end if;
  insert into public.files (id, entity_id, purpose, bucket, key, name, content_type, size, sha256,
                            status, scan_result, created_by)
  values (p_file, s.entity_id, 'salary_sheet', p_bucket, p_key, p_name,
          'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', p_size, p_sha256,
          'ready', '{"scanner": "none", "sanitising": "made"}'::jsonb, app.user_id());
  update public.salary_sheets set file_id = p_file where id = p_sheet;
  return true;
end
$$;
--> statement-breakpoint

-- 7. The masked copy of a paper a customer sent. app.document_intake_reserve(): the copy's row,
--    `pending` and naming its customer, before its bytes, so an erasure takes it with the customer's
--    other papers; refused when the paper is no longer being taken in (an erasure deletes it).
--    app.document_intake_masked() makes that row ready.
create or replace function app.document_intake_reserve(
  p_intake uuid, p_file uuid, p_bucket text, p_key text, p_content_type text, p_size integer,
  p_sha256 text
) returns void
  language plpgsql volatile security definer set search_path = '' as $$
declare
  v_intake public.document_intakes;
begin
  if app.user_id() is null or not app.has_perm('documents.classify:entity') then
    raise exception 'documents.classify is required' using errcode = '42501';
  end if;
  -- The customer before the paper, as an erasure takes them.
  perform 1 from public.accounts a
   where a.id = (select i.account_id from public.document_intakes i
                  where i.id = p_intake and i.entity_id = any (coalesce(app.entity_ids(), '{}'::int[])))
     for key share;
  select * into v_intake from public.document_intakes i
   where i.id = p_intake and i.entity_id = any (coalesce(app.entity_ids(), '{}'::int[]))
   for update;
  if v_intake.id is null or v_intake.state <> 'scanning' or v_intake.scan_clean is not true then
    raise exception 'the document moved meanwhile' using errcode = '40001';
  end if;
  if not pg_catalog.starts_with(p_key, v_intake.entity_id::text || '/customer_document/' || p_file::text || '.') then
    raise exception 'a customer''s paper is stored under its own key' using errcode = 'check_violation';
  end if;
  insert into public.files (id, entity_id, purpose, bucket, key, name, content_type, size, sha256,
                            status, account_id, created_by)
  values (p_file, v_intake.entity_id, 'customer_document', p_bucket, p_key,
          case when p_content_type = 'application/pdf' then 'whatsapp-document.pdf'
               else 'whatsapp-document.' || pg_catalog.split_part(p_content_type, '/', 2) end,
          p_content_type, p_size, p_sha256, 'pending', v_intake.account_id, app.user_id());
end
$$;
--> statement-breakpoint
revoke execute on function app.document_intake_reserve(uuid, uuid, text, text, text, integer, text) from public, readonly_reporter;
--> statement-breakpoint
grant execute on function app.document_intake_reserve(uuid, uuid, text, text, text, integer, text) to app_user;
--> statement-breakpoint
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
  v_copy public.files;
begin
  if v_actor is null or not app.has_perm('documents.classify:entity') then
    raise exception 'documents.classify is required' using errcode = '42501';
  end if;
  -- The copy's row is held by now, while the store was asked, and an erasure takes the two the other
  -- way round: so this never waits for the document, and the next delivery tries again.
  select * into v_intake from public.document_intakes i
   where i.id = p_intake and i.entity_id = any (coalesce(app.entity_ids(), '{}'::int[]))
   for update nowait;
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
  select * into v_copy from public.files f where f.id = p_file for update;
  if v_copy.id is null then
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
  elsif v_copy.entity_id = v_intake.entity_id and v_copy.purpose = 'customer_document'
        and v_copy.status = 'pending' and v_copy.deleted_at is null
        and v_copy.bucket = p_bucket and v_copy.key = p_key then
    update public.files f
       set status = 'ready', content_type = p_content_type, size = p_size, sha256 = p_sha256,
           updated_by = v_actor,
           scan_result = pg_catalog.jsonb_strip_nulls(pg_catalog.jsonb_build_object(
             'scanner', v_scan -> 'scanner', 'verdict', v_scan -> 'verdict',
             'sanitising', 'masked', 'regionsMasked', v_scan -> 'regionsMasked')
           ) || pg_catalog.jsonb_build_object('lastFour', v_last_four)
     where f.id = p_file;
  else
    raise exception 'the copy is not the one reserved' using errcode = '40001';
  end if;
  update public.document_intakes i
     set state = 'masked', masked_file_id = p_file, sensitive = v_sensitive,
         state_changed_at = pg_catalog.now(), updated_by = v_actor
   where i.id = v_intake.id;
  return v_sensitive;
end
$$;
--> statement-breakpoint
revoke execute on function app.document_intake_masked(uuid, uuid, text, text, text, integer, text) from public, readonly_reporter;
--> statement-breakpoint
grant execute on function app.document_intake_masked(uuid, uuid, text, text, text, integer, text) to app_user;
--> statement-breakpoint

-- 8. app.whatsapp_attach_media(): false for a chat whose person was erased meanwhile, so the file
--    they sent is dropped as one another delivery's file came before.
create or replace function app.whatsapp_attach_media(p_message uuid, p_file uuid) returns boolean
  language plpgsql volatile security definer set search_path = '' as $$
declare
  v_created_at timestamptz;
  v_entity smallint;
  v_file uuid;
  v_thread uuid;
begin
  if app.user_id() is null or not app.has_perm('messaging.process:entity') then
    raise exception 'messaging.process is required' using errcode = '42501';
  end if;
  -- The chat first, as an erasure takes it: a chat whose person was erased keeps no file they sent.
  select m.thread_id into v_thread
    from public.whatsapp_messages m
   where m.id = p_message and m.entity_id = any (coalesce(app.entity_ids(), '{}'::int[]));
  perform 1 from public.whatsapp_threads t where t.id = v_thread for share;
  if exists (select 1 from public.whatsapp_threads t where t.id = v_thread and t.wa_id is null) then
    return false;
  end if;
  select m.created_at, m.entity_id, m.file_id into v_created_at, v_entity, v_file
    from public.whatsapp_messages m
   where m.id = p_message and m.direction = 'inbound' and m.kind = 'media'
     and m.entity_id = any (coalesce(app.entity_ids(), '{}'::int[]))
   for update;
  if v_created_at is null then
    raise exception 'message % is no inbound file of the request''s companies', p_message
      using errcode = 'check_violation';
  end if;
  if v_file is not null then
    return v_file = p_file;
  end if;
  if not exists (select 1 from public.files f
                  where f.id = p_file and f.entity_id = v_entity and f.purpose = 'whatsapp_media')
     or exists (select 1 from public.whatsapp_messages o where o.file_id = p_file) then
    raise exception 'file % is not this message''s to hold', p_file using errcode = 'check_violation';
  end if;
  update public.whatsapp_messages m
     set file_id = p_file
   where m.id = p_message and m.created_at = v_created_at;
  return true;
end
$$;
--> statement-breakpoint
revoke execute on function app.whatsapp_attach_media(uuid, uuid) from public, readonly_reporter;
--> statement-breakpoint
grant execute on function app.whatsapp_attach_media(uuid, uuid) to app_user;
--> statement-breakpoint

-- 9. app.attach_quote_pdf(): false for a quote whose customer was erased after the quote was read for
--    the print: the render worker reads app.quote_erasure_mark() before the quote and keeps it with the
--    file while it is recorded (`erasureSeen`), and the mark must be the same once the customer is held.
--    A mark and not a time, since an erasure that began before the read may end after it; and one of
--    everything the paper says of the customer and of every erasure that reached them, the lead or the
--    order it waited for, since a customer others share may be reached more than once. The other papers that name a customer are kept by law, so an erasure
--    leaves them.
create or replace function app.quote_erasure_mark(p_entity smallint, p_quote uuid) returns text
  language plpgsql stable security definer set search_path = '' as $$
begin
  if app.user_id() is null or not app.has_perm('files.process:entity') then
    raise exception 'files.process is required' using errcode = '42501';
  end if;
  if not (p_entity = any (coalesce(app.entity_ids(), '{}'::int[]))) then
    raise exception 'the company is outside the request' using errcode = '42501';
  end if;
  return coalesce((select pg_catalog.md5(pg_catalog.concat_ws('|', a.name, a.gstin, a.anonymised_at,
                                    a.erasure_reached_at, o.anonymised_at, cs.address, cs.village, cs.pin,
                                    (select pg_catalog.max(i.done_at) from public.privacy_request_items i
                                       join public.sales_orders so on so.id = i.order_id
                                      where so.quote_id = q.id)))
                     from public.quotes q
                     join public.accounts a on a.id = q.account_id
                     left join public.opportunities o on o.id = q.opportunity_id
                     left join public.customer_sites cs on cs.id = q.site_id
                    where q.id = p_quote and q.entity_id = p_entity), 'none');
end
$$;
--> statement-breakpoint
revoke execute on function app.quote_erasure_mark(smallint, uuid) from public, readonly_reporter;
--> statement-breakpoint
grant execute on function app.quote_erasure_mark(smallint, uuid) to app_user, app_reader;
--> statement-breakpoint
create or replace function app.attach_quote_pdf(p_entity smallint, p_quote uuid, p_file uuid)
  returns boolean
  language plpgsql volatile security definer set search_path = '' as $$
declare
  v_attached uuid;
  v_account uuid;
  v_seen text;
begin
  if app.user_id() is null or not app.has_perm('files.process:entity') then
    raise exception 'files.process is required' using errcode = '42501';
  end if;
  if not (p_entity = any (coalesce(app.entity_ids(), '{}'::int[]))) then
    raise exception 'the company is outside the request' using errcode = '42501';
  end if;
  if not exists (select 1 from public.files f
                  where f.id = p_file and f.entity_id = p_entity
                    and f.purpose = 'quote_pdf' and f.status = 'ready') then
    return false;
  end if;
  -- An erasure of the customer that came after the quote was read for this print: the paper still
  -- names them, so it is not the quote's; the next try prints what is left to print.
  select q.account_id into v_account from public.quotes q where q.id = p_quote and q.entity_id = p_entity;
  perform 1 from public.accounts a where a.id = v_account for share;
  select f.scan_result ->> 'erasureSeen' into v_seen from public.files f where f.id = p_file;
  if v_seen is not null and v_seen is distinct from app.quote_erasure_mark(p_entity, p_quote) then
    return false;
  end if;
  update public.quotes q
     set pdf_file_id = p_file,
         updated_by = app.user_id()
   where q.id = p_quote
     and q.entity_id = p_entity
     and (q.pdf_file_id is null or q.pdf_file_id = p_file)
  returning q.pdf_file_id into v_attached;
  -- The mark has done its work: nothing made from the customer's details stays with the file.
  if v_attached is not null and v_seen is not null then
    update public.files f set scan_result = f.scan_result - 'erasureSeen' where f.id = p_file;
  end if;
  return v_attached is not null;
end
$$;
--> statement-breakpoint
revoke execute on function app.attach_quote_pdf(smallint, uuid, uuid) from public, readonly_reporter;
--> statement-breakpoint
grant execute on function app.attach_quote_pdf(smallint, uuid, uuid) to app_user;
--> statement-breakpoint

-- 10. An export that is only being made (`pending`) is not one nobody may open any more: the removal
--     of exports leaves it to its worker, and to the sweep of abandoned uploads.
create or replace function app.due_privacy_exports(p_entity smallint, p_limit integer)
  returns table (file_id uuid, key text)
  language plpgsql stable security definer set search_path = '' as $$
begin
  perform app.require_privacy_export_build(p_entity);
  if p_limit is null or p_limit < 1 or p_limit > 500 then
    raise exception 'a sweep takes 1 to 500 exports' using errcode = '22023';
  end if;
  return query
    select f.id, f.key
      from public.files f
     where f.entity_id = p_entity and f.purpose = 'privacy_export' and f.status = 'ready'
       and f.deleted_at is null
       and not exists (select 1 from public.privacy_requests r
                        where r.export_file_id = f.id and r.export_expires_at > pg_catalog.now())
     order by f.delete_refused_since is not null,
              case when f.delete_refused_since is null then f.created_at end,
              pg_catalog.hashtextextended(
                f.id::text, pg_catalog.floor(extract(epoch from pg_catalog.now()) / 3600)::bigint),
              f.id
     limit p_limit;
end
$$;
--> statement-breakpoint
revoke execute on function app.due_privacy_exports(smallint, integer) from public, readonly_reporter;
--> statement-breakpoint
grant execute on function app.due_privacy_exports(smallint, integer) to app_user, app_reader;
--> statement-breakpoint
create or replace function app.expired_privacy_export_entities() returns setof smallint
  language plpgsql stable security definer set search_path = '' as $$
begin
  if app.user_id() is null or not app.has_perm('privacy.export.build:all') then
    raise exception 'privacy.export.build is required' using errcode = '42501';
  end if;
  return query
    select distinct f.entity_id
      from public.files f
     where f.purpose = 'privacy_export' and f.status = 'ready'
       and f.deleted_at is null
       and not exists (select 1 from public.privacy_requests r
                        where r.export_file_id = f.id and r.export_expires_at > pg_catalog.now());
end
$$;
--> statement-breakpoint
revoke execute on function app.expired_privacy_export_entities() from public, readonly_reporter;
--> statement-breakpoint
grant execute on function app.expired_privacy_export_entities() to app_user, app_reader;
--> statement-breakpoint
create or replace function app.expire_privacy_exports(p_entity smallint, p_files uuid[])
  returns table (file_id uuid, request_id uuid)
  language plpgsql volatile security definer set search_path = '' as $$
begin
  perform app.require_privacy_export_build(p_entity);
  if pg_catalog.cardinality(coalesce(p_files, '{}')) > 500 then
    raise exception 'a sweep takes at most 500 exports' using errcode = '22023';
  end if;
  return query
    with gone as (
      update public.files f
         set deleted_at = pg_catalog.now(), updated_by = app.user_id()
       where f.id = any (coalesce(p_files, '{}')) and f.entity_id = p_entity
         and f.purpose = 'privacy_export' and f.status = 'ready'
       and f.deleted_at is null
         and not exists (select 1 from public.privacy_requests r
                          where r.export_file_id = f.id and r.export_expires_at > pg_catalog.now())
      returning f.id
    )
    select g.id, (select r.id from public.privacy_requests r where r.export_file_id = g.id)
      from gone g
     order by g.id;
end
$$;
--> statement-breakpoint
revoke execute on function app.expire_privacy_exports(smallint, uuid[]) from public, readonly_reporter;
--> statement-breakpoint
grant execute on function app.expire_privacy_exports(smallint, uuid[]) to app_user;
--> statement-breakpoint

-- 10a. A sweep leaves a kind of a company after three refusals, so what the store keeps for good must
--     never stand first in its list: the exports (10), the files of an erasure, the selfies, the
--     recordings and the voice notes come oldest first, those never refused before those that were, and
--     these in an order of each hour's own.
create or replace function app.pending_erased_files(p_entity smallint, p_limit integer, p_files uuid[])
  returns table (file_id uuid, bucket text, key text, original_key text, content_type text)
  language plpgsql stable security definer set search_path = '' as $$
begin
  if app.user_id() is null or not app.has_perm('files.process:entity') then
    raise exception 'files.process is required' using errcode = '42501';
  end if;
  if not (p_entity = any (coalesce(app.entity_ids(), '{}'::int[]))) then
    raise exception 'the company is outside the request' using errcode = '42501';
  end if;
  if p_limit is null or p_limit < 1 or p_limit > 500 then
    raise exception 'a sweep takes 1 to 500 files' using errcode = '22023';
  end if;
  return query
    select f.id, f.bucket, f.key, f.scan_result ->> 'originalKey', f.content_type
      from public.files f
     where f.entity_id = p_entity and f.bytes_pending
       and (p_files is null or f.id = any (p_files))
     order by f.delete_refused_since is not null,
              case when f.delete_refused_since is null then f.created_at end,
              pg_catalog.hashtextextended(
                f.id::text, pg_catalog.floor(extract(epoch from pg_catalog.now()) / 3600)::bigint),
              f.id
     limit p_limit;
end
$$;
--> statement-breakpoint
revoke execute on function app.pending_erased_files(smallint, integer, uuid[]) from public, readonly_reporter;
--> statement-breakpoint
grant execute on function app.pending_erased_files(smallint, integer, uuid[]) to app_user, app_reader;
--> statement-breakpoint
create or replace function app.attendance_selfies_due(p_bucket text, p_before timestamptz,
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
     where f.purpose = 'attendance_selfie'
       and f.deleted_at is null
       and f.bucket = p_bucket
       and f.created_at < p_before
       and f.entity_id = any (coalesce(app.entity_ids(), '{}'::int[]))
     order by f.delete_refused_since is not null,
              case when f.delete_refused_since is null then f.created_at end,
              pg_catalog.hashtextextended(
                f.id::text, pg_catalog.floor(extract(epoch from pg_catalog.now()) / 3600)::bigint),
              f.id
     limit least(greatest(coalesce(p_limit, 0), 0), 500);
end
$$;
--> statement-breakpoint
revoke execute on function app.attendance_selfies_due(text, timestamptz, integer) from public, readonly_reporter;
--> statement-breakpoint
grant execute on function app.attendance_selfies_due(text, timestamptz, integer) to app_user;
--> statement-breakpoint
create or replace function app.call_recordings_due(p_before timestamptz, p_limit integer)
  returns table (file_id uuid, entity_id smallint, bucket text, key text)
  language plpgsql stable security definer set search_path = '' as $$
begin
  if app.user_id() is null or not app.has_perm('calls.process:entity') then
    raise exception 'calls.process is required' using errcode = '42501';
  end if;
  return query
    select f.id, f.entity_id, f.bucket, f.key
      from public.files f
     where f.purpose in ('call_recording', 'call_transcript')
       and f.deleted_at is null
       and f.entity_id = any (coalesce(app.entity_ids(), '{}'::int[]))
       and (f.created_at < p_before
            or exists (select 1 from public.provider_calls pc
                         join public.opportunities o on o.id = pc.opportunity_id
                        where (pc.recording_file_id = f.id or pc.transcript_file_id = f.id)
                          and o.anonymised_at is not null))
     order by f.delete_refused_since is not null,
              case when f.delete_refused_since is null then f.created_at end,
              pg_catalog.hashtextextended(
                f.id::text, pg_catalog.floor(extract(epoch from pg_catalog.now()) / 3600)::bigint),
              f.id
     limit least(greatest(coalesce(p_limit, 0), 0), 500);
end
$$;
--> statement-breakpoint
revoke execute on function app.call_recordings_due(timestamptz, integer) from public, readonly_reporter;
--> statement-breakpoint
grant execute on function app.call_recordings_due(timestamptz, integer) to app_user;
--> statement-breakpoint
create or replace function app.voice_notes_due(p_before timestamptz, p_limit integer)
  returns table (file_id uuid, entity_id smallint, bucket text, key text)
  language plpgsql stable security definer set search_path = '' as $$
begin
  if app.user_id() is null or not app.has_perm('calls.process:entity') then
    raise exception 'calls.process is required' using errcode = '42501';
  end if;
  return query
    with kept as (
      select m.id, m.created_at, m.file_id, m.entity_id
        from public.whatsapp_messages m
       where m.entity_id = any (coalesce(app.entity_ids(), '{}'::int[]))
         and m.kind = 'media' and m.file_id is not null and m.media_summary is null
         and m.created_at < p_before
      union
      select m.id, m.created_at, m.file_id, m.entity_id
        from public.whatsapp_threads t
        join public.whatsapp_messages m on m.thread_id = t.id and m.entity_id = t.entity_id
       where t.wa_id is null
         and t.entity_id = any (coalesce(app.entity_ids(), '{}'::int[]))
         and m.kind = 'media' and m.file_id is not null and m.media_summary is null
    ),
    due as (
      select k.id, k.created_at, f.id as file_id, f.entity_id, f.bucket, f.key,
             pg_catalog.row_number() over (order by f.delete_refused_since is not null,
                             case when f.delete_refused_since is null then k.created_at end,
                             pg_catalog.hashtextextended(
                               f.id::text, pg_catalog.floor(extract(epoch from pg_catalog.now()) / 3600)::bigint),
                             f.id) as turn
        from kept k
        join public.files f on f.id = k.file_id and f.entity_id = k.entity_id
       where f.purpose = 'whatsapp_media' and pg_catalog.starts_with(f.content_type, 'audio/')
         and f.status = 'ready' and f.deleted_at is null
       order by turn
       limit least(greatest(coalesce(p_limit, 0), 0), 500)
    )
    select d.file_id, d.entity_id, d.bucket, d.key
      from due d
     where not (d.file_id in (
             select u.id from app.whatsapp_media_files_in_use(
                      array(select x.file_id from due x), array(select x.id from due x),
                      '-infinity'::timestamptz) as u(id)))
     order by d.turn;
end
$$;
--> statement-breakpoint
revoke execute on function app.voice_notes_due(timestamptz, integer) from public, readonly_reporter;
--> statement-breakpoint
grant execute on function app.voice_notes_due(timestamptz, integer) to app_user;
--> statement-breakpoint

-- 11. app.files_refused(bucket): how many files of each company and kind the store has refused to
--     delete for two days, for the notice of the hourly files sweep: codes and counts, never a
--     file's name or key; and those with no row that the last whole round of stored files (13) could
--     not delete. A file an erasure deleted is of the kind `erased`. The worker's alone,
--     across the companies (`files.process:all`).
create or replace function app.files_refused(p_bucket text)
  returns table (company text, kind text, files integer)
  language plpgsql stable security definer set search_path = '' as $$
begin
  if app.user_id() is null or not app.has_perm('files.process:all') then
    raise exception 'files.process is required' using errcode = '42501';
  end if;
  return query
    select e.code, x.kind, pg_catalog.sum(x.files)::integer
      from (select f.entity_id::integer as entity_id,
                   case when f.bytes_pending then 'erased' else f.purpose end as kind,
                   pg_catalog.count(*) as files
              from public.files f
             where f.delete_refused_since < pg_catalog.now() - interval '2 days'
               and f.bucket = p_bucket
             group by 1, 2
            union all
            -- What the last whole round of stored files found with no row and the store kept.
            select pg_catalog.split_part(k.key, ':', 1)::integer, pg_catalog.split_part(k.key, ':', 2),
                   k.value::bigint
              from (select r.counts_json from public.retention_runs r
                     where r.job = 'stored-files-round' and r.bucket = p_bucket
                       and r.finished_at is not null and r.resume_key is null
                     order by r.started_at desc, r.id desc limit 1) w,
                   pg_catalog.jsonb_each_text(w.counts_json -> 'refused') k) x
      join public.entities e on e.id = x.entity_id
     group by e.code, x.kind
     order by e.code, x.kind;
end
$$;
--> statement-breakpoint
revoke execute on function app.files_refused(text) from public, readonly_reporter;
--> statement-breakpoint
grant execute on function app.files_refused(text) to app_user;
--> statement-breakpoint

-- 12. Is a legal hold on for the company? The flag `files.legal_hold` (`admin.flag.set`), on for the
--     company or for the whole group: unlike every other flag, a company's own row that is off never
--     lifts the group's. Off where the flag was never set. The round of stored files deletes nothing
--     under one.
create or replace function app.files_held(p_entity smallint) returns boolean
  language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.feature_flags f
                  where f.key = 'files.legal_hold' and f.enabled
                    and (f.entity_id is null or f.entity_id = p_entity))
$$;
--> statement-breakpoint
revoke execute on function app.files_held(smallint) from public, readonly_reporter, app_user, app_reader;
--> statement-breakpoint

-- 13. The round of stored files: the store's keys held against the rows.
--     a. app.stored_keys_standing(bucket, keys): of each key asked for, whether a row holds it:
--        - `recorded`: the row that names it, or the row of its id while that is still being made or
--          checked (any copy beside it), or whose own sweep has still to delete it (a replaced file, one
--          no record used, an erased one);
--        - `unrecorded`: no row, or one that says its bytes are gone (deleted, refused) or that a
--          checked copy took their place;
--        - `unknown`: not a key the app makes, or one whose row stands in another store. Left alone.
--        The form is the one app.stored_key_form() knows for the kind: a printed paper is a PDF and
--        nothing else, and only what goes through the checks has a checked copy or masked pages.
--        One answer for each key, or none at all: it refuses to run where row security would hide a
--        row from it, since a row not seen is a file deleted.
create or replace function app.stored_key_form(p_purpose text, p_ending text) returns boolean
  language sql immutable set search_path = '' as $$
  select case
    when p_purpose in ('quote_pdf', 'print_proof', 'label_sheet', 'package_label_sheet',
                       'purchase_order_pdf', 'proforma_pdf', 'role_guide', 'challan_pdf',
                       'handover_kit_pdf', 'discom_pack_pdf') then p_ending = '.pdf'
    when p_purpose = 'privacy_export' then p_ending = '.zip'
    when p_purpose = 'salary_sheet' then p_ending = '.xlsx'
    when p_purpose = 'call_transcript' then p_ending = '.txt'
    when p_purpose = 'call_recording' then p_ending in ('.mp3', '.wav')
    when p_purpose = 'import' then p_ending in ('.csv', '.xlsx')
    when p_purpose = 'signature' then p_ending in ('.png', '-checked.png')
    when p_purpose in ('entity_logo', 'letterhead', 'qc_photo', 'survey_photo', 'arrival_photo',
                       'attendance_selfie') then p_ending ~ '^(-checked)?[.](jpg|png|webp)$'
    when p_purpose in ('signed_quote', 'consent_evidence', 'vendor_quote', 'expense_receipt')
      then p_ending ~ '^(-checked)?[.](jpg|png|webp|pdf)$'
    when p_purpose = 'customer_document'
      then p_ending ~ '^((-checked)?[.](jpg|png|webp|pdf)|-checked/p[0-9]{4}[.](jpg|json))$'
    when p_purpose = 'knowledge'
      then p_ending ~ '^((-checked)?[.](jpg|png|webp|pdf|docx|xlsx|wav)|-checked/p[0-9]{4}[.](jpg|json))$'
    when p_purpose = 'whatsapp_media'
      then p_ending ~ '^((-checked)?[.](jpg|png|webp|pdf|aac|amr|mp3|m4a|ogg|mp4|3gp)|-checked/p[0-9]{4}[.](jpg|json))$'
    else false
  end
$$;
--> statement-breakpoint
revoke execute on function app.stored_key_form(text, text) from public, readonly_reporter, app_user, app_reader;
--> statement-breakpoint
create or replace function app.stored_keys_standing(p_bucket text, p_keys text[])
  returns table (key text, standing text)
  language plpgsql stable security definer set search_path = '' as $$
#variable_conflict use_column
begin
  if app.user_id() is null or not app.has_perm('files.process:entity') then
    raise exception 'files.process is required' using errcode = '42501';
  end if;
  if pg_catalog.row_security_active('public.files') then
    raise exception 'the rows cannot be read in full' using errcode = '42501';
  end if;
  if coalesce(pg_catalog.cardinality(p_keys), 0) > 1000 then
    raise exception 'at most 1,000 keys at a time' using errcode = '22023';
  end if;
  return query
    with asked as materialized (
      select k.key, pg_catalog.regexp_match(
               k.key, '^([0-9]{1,4})/([a-z_]{1,40})/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})([-.][-a-z0-9./]{1,40})$') as m
        from pg_catalog.unnest(coalesce(p_keys, '{}'::text[])) as k(key)
    ), formed as materialized (
      select a.key, (a.m)[3]::uuid as id,
             coalesce(app.stored_key_form((a.m)[2], (a.m)[4])
                      and exists (select 1 from public.entities e where e.id = (a.m)[1]::int), false) as known
        from asked a
    )
    select f.key,
           case
             when not f.known then 'unknown'
             when exists (select 1 from public.files r
                           where r.bucket = p_bucket and r.key = f.key
                             and (r.bytes_pending
                                  or (r.deleted_at is null
                                      and (r.status <> 'rejected'
                                           or r.scan_result ->> 'rejectReason' in ('file_replaced', 'file_unused'))))) then 'recorded'
             when exists (select 1 from public.files r
                           where r.id = f.id and r.bucket <> p_bucket and r.deleted_at is null) then 'unknown'
             when exists (select 1 from public.files r
                           where r.id = f.id and r.bucket = p_bucket
                             and (r.bytes_pending
                                  or (r.deleted_at is null
                                      and (r.status not in ('ready', 'rejected')
                                           or (r.status = 'rejected'
                                               and r.scan_result ->> 'rejectReason' in ('file_replaced', 'file_unused')))))) then 'recorded'
             when exists (select 1 from public.files r
                           where r.bucket = p_bucket and r.scan_result ->> 'originalKey' = f.key
                             and r.id <> f.id and r.deleted_at is null and r.status <> 'rejected') then 'recorded'
             else 'unrecorded'
           end
      from formed f;
end
$$;
--> statement-breakpoint
revoke execute on function app.stored_keys_standing(text, text[]) from public, readonly_reporter;
--> statement-breakpoint
grant execute on function app.stored_keys_standing(text, text[]) to app_user;
--> statement-breakpoint
--     b. What a round is held to (docs/05-database.md §7). A database that was put back from a copy is
--        older than the store: the rows of what was stored since are gone, and the round would take
--        those files for ones nobody needs. So each round is kept with what a restore changes, each
--        whole round leaves its number in the store too (files/row-first.ts), and where either says
--        that this database is not the one that counted last, or where a round would take more files
--        than the few there should ever be, the round deletes nothing until an Executive says it may
--        go on. Such a stop is a row of `retention_runs` too (`stored-files-stop`, not finished while
--        it stands), with its cause and, once the files are counted, how many have no record.
create or replace function app.stored_round_database() returns text
  language sql stable set search_path = '' as $$
  select (select c.system_identifier from pg_catalog.pg_control_system() c)::text
         || '.' || (select c.timeline_id from pg_catalog.pg_control_checkpoint() c)::text
         || '.' || 'public.files'::pg_catalog.regclass::oid::text
$$;
--> statement-breakpoint
revoke execute on function app.stored_round_database() from public, readonly_reporter, app_user, app_reader;
--> statement-breakpoint
--        Of a round's counts: the files with no record it would take, now or once they are two days
--        old, and those of them it has not deleted.
create or replace function app.stored_round_takes(p_counts jsonb, out takes bigint, out remain bigint)
  language sql immutable set search_path = '' as $$
  with n as (
    select coalesce((select pg_catalog.sum(u.value::bigint)
                       from pg_catalog.jsonb_each_text(p_counts -> 'unrecorded') u), 0)::bigint
           - coalesce((p_counts ->> 'kept')::bigint, 0)
           + coalesce((p_counts ->> 'young')::bigint, 0) as takes,
           coalesce((select pg_catalog.sum(d.value::bigint)
                       from pg_catalog.jsonb_each_text(p_counts -> 'deleted') d), 0)::bigint as gone)
  select n.takes, n.takes - n.gone from n
$$;
--> statement-breakpoint
revoke execute on function app.stored_round_takes(jsonb) from public, readonly_reporter, app_user, app_reader;
--> statement-breakpoint
--        At most 20, and at most 1 in 100 of those with a record.
create or replace function app.stored_round_limit(p_counts jsonb) returns bigint
  language sql immutable set search_path = '' as $$
  select least(20, coalesce((p_counts ->> 'recorded')::bigint, 0) / 100)
$$;
--> statement-breakpoint
revoke execute on function app.stored_round_limit(jsonb) from public, readonly_reporter, app_user, app_reader;
--> statement-breakpoint
--        The last step and the last whole round of a bucket that still count: what was counted before
--        the database was put back does not.
create or replace function app.stored_round_last(p_bucket text)
  returns table (step_key text, step_counts jsonb, first_at timestamptz, whole_at timestamptz, whole_counts jsonb)
  language sql stable set search_path = '' as $$
  with since as (
    select coalesce(pg_catalog.max(s.started_at), '-infinity'::timestamptz) as at
      from public.retention_runs s
     where s.job = 'stored-files-stop' and s.bucket = p_bucket and s.counts_json ->> 'cause' <> 'too_many')
  select l.resume_key, l.counts_json,
         (select pg_catalog.min(r.started_at) from public.retention_runs r
           where r.job = 'stored-files-round' and r.bucket = p_bucket and r.finished_at >= since.at),
         w.finished_at, w.counts_json
    from since
    left join lateral (
      select r.resume_key, r.counts_json from public.retention_runs r
       where r.job = 'stored-files-round' and r.bucket = p_bucket and r.finished_at >= since.at
       order by r.started_at desc, r.id desc limit 1) l on true
    left join lateral (
      select r.finished_at, r.counts_json from public.retention_runs r
       where r.job = 'stored-files-round' and r.bucket = p_bucket and r.finished_at >= since.at
         and r.resume_key is null
       order by r.started_at desc, r.id desc limit 1) w on true
$$;
--> statement-breakpoint
revoke execute on function app.stored_round_last(text) from public, readonly_reporter, app_user, app_reader;
--> statement-breakpoint
--        How many files a round may take now; null when it may delete nothing at all: no whole round of
--        this database has counted yet, a stop stands, or the last count found more than may go. What
--        an Executive let go on with is added until the next whole round has ended.
create or replace function app.stored_round_allowance(p_bucket text) returns integer
  language sql stable set search_path = '' as $$
  select case
           when l.whole_at is null
             or l.whole_counts ->> 'database' is distinct from app.stored_round_database()
             or exists (select 1 from public.retention_runs s
                         where s.job = 'stored-files-stop' and s.bucket = p_bucket and s.finished_at is null)
             or (app.stored_round_takes(l.whole_counts)).remain > m.most then null
           else least(m.most, 2147483647)::integer
         end
    from app.stored_round_last(p_bucket) l
    cross join lateral (
      select app.stored_round_limit(l.whole_counts)
             + coalesce((select (s.counts_json ->> 'files')::bigint from public.retention_runs s
                          where s.job = 'stored-files-stop' and s.bucket = p_bucket
                            and s.finished_at >= l.whole_at
                          order by s.finished_at desc, s.id desc limit 1), 0) as most) m
$$;
--> statement-breakpoint
revoke execute on function app.stored_round_allowance(text) from public, readonly_reporter, app_user, app_reader;
--> statement-breakpoint
--     c. app.stored_round_check(bucket, the number the store holds): asked before a round's step. It
--        stops the rounds of a database that was put back, and answers the cause when it does so now,
--        with the last whole round's number for the store.
create or replace function app.stored_round_check(p_bucket text, p_store_round integer)
  returns table (stopped text, round integer)
  language plpgsql volatile security definer set search_path = '' as $$
#variable_conflict use_column
declare
  v_round integer;
  v_database text;
  v_cause text;
  v_was text;
begin
  if app.user_id() is null or not app.has_perm('files.process:all') then
    raise exception 'files.process is required' using errcode = '42501';
  end if;
  select pg_catalog.max((r.counts_json ->> 'round')::integer) into v_round
    from public.retention_runs r
   where r.job in ('stored-files-round', 'stored-files-stop') and r.bucket = p_bucket;
  select r.counts_json ->> 'database' into v_database
    from public.retention_runs r
   where r.job = 'stored-files-round' and r.bucket = p_bucket
   order by r.started_at desc, r.id desc limit 1;
  v_cause := case when v_database is distinct from app.stored_round_database() and v_database is not null then 'database'
                  when coalesce(p_store_round, 0) > coalesce(v_round, 0) then 'store_ahead' end;
  if v_cause is not null then
    v_round := greatest(v_round, p_store_round);
    select s.counts_json ->> 'cause' into v_was from public.retention_runs s
     where s.job = 'stored-files-stop' and s.bucket = p_bucket and s.finished_at is null
       for update;
    if found then
      -- What was counted before no longer counts, whatever the stop was for.
      update public.retention_runs s
         set started_at = pg_catalog.clock_timestamp(),
             counts_json = pg_catalog.jsonb_build_object('cause', v_cause, 'round', v_round)
       where s.job = 'stored-files-stop' and s.bucket = p_bucket and s.finished_at is null;
    else
      insert into public.retention_runs (id, job, started_at, bucket, counts_json)
      values (app.uuid_v7(), 'stored-files-stop', pg_catalog.clock_timestamp(), p_bucket,
              pg_catalog.jsonb_build_object('cause', v_cause, 'round', v_round));
    end if;
  end if;
  return query select case when v_cause is distinct from v_was then v_cause end, v_round;
end
$$;
--> statement-breakpoint
revoke execute on function app.stored_round_check(text, integer) from public, readonly_reporter;
--> statement-breakpoint
grant execute on function app.stored_round_check(text, integer) to app_user;
--> statement-breakpoint
--     d. app.stored_round_state(bucket): where the round of a bucket stands: the key it goes on after
--        with its counts so far, when the last whole round ended and the first step began, how many
--        files it may take, the
--        database's clock, and the companies a legal hold is on for.
create or replace function app.stored_round_state(p_bucket text)
  returns table (resume_key text, counts jsonb, last_finished_at timestamptz, first_started_at timestamptz,
                 may_take integer, now timestamptz, held integer[])
  language plpgsql stable security definer set search_path = '' as $$
#variable_conflict use_column
begin
  if app.user_id() is null or not app.has_perm('files.process:all') then
    raise exception 'files.process is required' using errcode = '42501';
  end if;
  return query
    select l.step_key,
           case when l.step_key is not null then l.step_counts - '{round,database}'::text[] end,
           l.whole_at, l.first_at, app.stored_round_allowance(p_bucket), pg_catalog.now(),
           array(select e.id::integer from public.entities e where app.files_held(e.id) order by e.id)
      from app.stored_round_last(p_bucket) l;
end
$$;
--> statement-breakpoint
revoke execute on function app.stored_round_state(text) from public, readonly_reporter;
--> statement-breakpoint
grant execute on function app.stored_round_state(text) to app_user;
--> statement-breakpoint
--     e. app.stored_round_record(): one step of the round, as a run of the retention jobs, with the
--        database it was counted by. A whole round has a number, one more than any before it; where the
--        environment owns the bucket (p_owned) it stops the next ones when it met more files with no
--        record than it may take, and says so, or tells a stop that stands how many it counted.
create or replace function app.stored_round_record(p_bucket text, p_started timestamptz,
                                                   p_resume_key text, p_counts jsonb, p_deleted integer,
                                                   p_refused integer, p_owned boolean)
  returns table (stopped text, round integer, files bigint)
  language plpgsql volatile security definer set search_path = '' as $$
#variable_conflict use_column
declare
  v_at timestamptz := pg_catalog.clock_timestamp();
  v_whole boolean := p_resume_key is null and coalesce(p_owned, false);
  v_may bigint;
  v_round integer;
  v_counts jsonb;
  v_takes bigint;
  v_remain bigint;
  v_stopped text;
begin
  if app.user_id() is null or not app.has_perm('files.process:all') then
    raise exception 'files.process is required' using errcode = '42501';
  end if;
  if coalesce(p_deleted, -1) < 0 or coalesce(p_refused, -1) < 0
     or pg_catalog.jsonb_typeof(p_counts) is distinct from 'object' then
    raise exception 'counts are 0 or more' using errcode = 'check_violation';
  end if;
  v_counts := p_counts - '{round,database}'::text[]
              || pg_catalog.jsonb_build_object('database', app.stored_round_database());
  if v_whole then
    select coalesce(pg_catalog.max((r.counts_json ->> 'round')::integer), 0) + 1 into v_round
      from public.retention_runs r
     where r.job in ('stored-files-round', 'stored-files-stop') and r.bucket = p_bucket;
    v_counts := v_counts || pg_catalog.jsonb_build_object('round', v_round);
    v_may := greatest(app.stored_round_limit(p_counts), coalesce(app.stored_round_allowance(p_bucket), 0));
    select t.takes, t.remain into v_takes, v_remain from app.stored_round_takes(p_counts) t;
  end if;
  insert into public.retention_runs (id, job, started_at, finished_at, rows_affected, error,
                                     resume_key, bucket, counts_json)
  values (app.uuid_v7(), 'stored-files-round', least(coalesce(p_started, v_at), v_at), v_at, p_deleted,
          case when p_refused = 0 then null
               else 'the store refused ' || p_refused::text
                    || case when p_refused = 1 then ' file' else ' files' end end,
          p_resume_key, p_bucket, v_counts);
  if v_whole then
    update public.retention_runs s
       set counts_json = s.counts_json || pg_catalog.jsonb_build_object(
             'files', v_remain, 'recorded', coalesce((p_counts ->> 'recorded')::bigint, 0))
     where s.job = 'stored-files-stop' and s.bucket = p_bucket and s.finished_at is null;
    if not found and v_takes > v_may then
      insert into public.retention_runs (id, job, started_at, bucket, counts_json)
      values (app.uuid_v7(), 'stored-files-stop', v_at, p_bucket,
              pg_catalog.jsonb_build_object('cause', 'too_many', 'round', v_round, 'files', v_remain,
                'recorded', coalesce((p_counts ->> 'recorded')::bigint, 0)));
      v_stopped := 'too_many';
    end if;
  end if;
  return query select v_stopped, v_round, v_remain;
end
$$;
--> statement-breakpoint
revoke execute on function app.stored_round_record(text, timestamptz, text, jsonb, integer, integer, boolean) from public, readonly_reporter;
--> statement-breakpoint
grant execute on function app.stored_round_record(text, timestamptz, text, jsonb, integer, integer, boolean) to app_user;
--> statement-breakpoint
--     f. app.stored_round_trusted(bucket): whether a round may delete at all, asked before every deletion.
create or replace function app.stored_round_trusted(p_bucket text) returns boolean
  language sql stable security definer set search_path = '' as $$
  select app.has_perm('files.process:entity') and app.stored_round_allowance(p_bucket) is not null
$$;
--> statement-breakpoint
revoke execute on function app.stored_round_trusted(text) from public, readonly_reporter;
--> statement-breakpoint
grant execute on function app.stored_round_trusted(text) to app_user;
--> statement-breakpoint
--     g. The stop that stands, for whoever looks after the platform's connections, and their word that
--        the round may go on: for the count they were shown and no other, and never before there is one.
create or replace function app.stored_round_stopped()
  returns table (id uuid, cause text, stopped_at timestamptz, files bigint, recorded bigint)
  language plpgsql stable security definer set search_path = '' as $$
#variable_conflict use_column
begin
  if app.user_id() is null or not app.has_perm('admin.integrations.write:all') then
    raise exception 'admin.integrations.write is required' using errcode = '42501';
  end if;
  return query
    select s.id, s.counts_json ->> 'cause', s.started_at, (s.counts_json ->> 'files')::bigint,
           (s.counts_json ->> 'recorded')::bigint
      from public.retention_runs s
     where s.job = 'stored-files-stop' and s.finished_at is null
     order by s.started_at desc, s.id desc limit 1;
end
$$;
--> statement-breakpoint
revoke execute on function app.stored_round_stopped() from public, readonly_reporter;
--> statement-breakpoint
grant execute on function app.stored_round_stopped() to app_user;
--> statement-breakpoint
create or replace function app.release_stored_round(p_stop uuid, p_files bigint) returns boolean
  language plpgsql volatile security definer set search_path = '' as $$
begin
  if app.user_id() is null or not app.has_perm('admin.integrations.write:all') then
    raise exception 'admin.integrations.write is required' using errcode = '42501';
  end if;
  -- The round goes through every company's files, so the word is for every company.
  if app.request_covers_group() is not true then
    raise exception 'a request for every company is required' using errcode = '42501';
  end if;
  update public.retention_runs s set finished_at = pg_catalog.clock_timestamp()
   where s.id = p_stop and s.job = 'stored-files-stop' and s.finished_at is null
     and (s.counts_json ->> 'files')::bigint = p_files;
  return found;
end
$$;
--> statement-breakpoint
revoke execute on function app.release_stored_round(uuid, bigint) from public, readonly_reporter;
--> statement-breakpoint
grant execute on function app.release_stored_round(uuid, bigint) to app_user;
--> statement-breakpoint
--     h. Who is told of a stop that stands: everyone who may let the round go on, once, in the first of
--        their companies.
create or replace function app.notice_round_stopped(p_entity smallint)
  returns table (stop_id uuid, user_ids uuid[], dedupe_key text)
  language plpgsql stable security definer set search_path = '' as $$
#variable_conflict use_column
declare
  v_people uuid[];
begin
  perform app.require_notice_sender(p_entity);
  if not exists (select 1 from public.retention_runs s
                  where s.job = 'stored-files-stop' and s.finished_at is null) then
    return;
  end if;
  v_people := array(
    select uer.user_id from public.user_entity_roles uer
     where exists (select 1 from public.role_permissions rp
                    where rp.role_id = uer.role_id and rp.permission_key = 'admin.integrations.write')
       and app.notice_recipient_ok(uer.user_id, p_entity)
     group by uer.user_id having pg_catalog.min(uer.entity_id) = p_entity
     order by uer.user_id);
  if pg_catalog.cardinality(v_people) = 0 then
    return;
  end if;
  return query
    select s.id, v_people, 'stored_files_stopped:' || s.id::text
      from public.retention_runs s
     where s.job = 'stored-files-stop' and s.finished_at is null
       and exists (select 1 from pg_catalog.unnest(v_people) p(id)
                    where not exists (select 1 from public.notifications n
                                       where n.user_id = p.id
                                         and n.dedupe_key = 'stored_files_stopped:' || s.id::text));
end
$$;
--> statement-breakpoint
revoke execute on function app.notice_round_stopped(smallint) from public, readonly_reporter;
--> statement-breakpoint
grant execute on function app.notice_round_stopped(smallint) to app_user;
--> statement-breakpoint
--     i. app.stored_key_unheld(company, bucket, key, stored_at): asked just before the deletion, in its
--        transaction. It holds the key against every row still to be written (2) and the row of its id
--        against a try that takes it up again, and then asks for its standing once more. Only a key of
--        the request's company with no legal hold on, stored more than two days ago by the database's clock, in a bucket whose
--        rounds may delete.
create or replace function app.stored_key_unheld(p_entity smallint, p_bucket text, p_key text,
                                                 p_stored_at timestamptz)
  returns boolean
  language plpgsql volatile security definer set search_path = '' as $$
begin
  if app.user_id() is null or not app.has_perm('files.process:entity') then
    raise exception 'files.process is required' using errcode = '42501';
  end if;
  if p_entity is null or not (p_entity = any (coalesce(app.entity_ids(), '{}'::int[]))) then
    raise exception 'the company is outside the request' using errcode = '42501';
  end if;
  if not pg_catalog.starts_with(p_key, p_entity::text || '/')
     or p_stored_at is null or p_stored_at > pg_catalog.now() - interval '2 days'
     or app.files_held(p_entity)
     or not app.stored_round_trusted(p_bucket) then
    return false;
  end if;
  perform app.lock_stored_key(p_bucket, p_key);
  perform 1 from public.files f
   where f.id = pg_catalog.substring(p_key, '^[0-9]+/[a-z_]+/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})')::uuid
     for update;
  perform 1 from public.files f where f.bucket = p_bucket and f.key = p_key for update;
  return (select s.standing = 'unrecorded' from app.stored_keys_standing(p_bucket, array[p_key]) s);
end
$$;
--> statement-breakpoint
revoke execute on function app.stored_key_unheld(smallint, text, text, timestamptz) from public, readonly_reporter;
--> statement-breakpoint
grant execute on function app.stored_key_unheld(smallint, text, text, timestamptz) to app_user;
