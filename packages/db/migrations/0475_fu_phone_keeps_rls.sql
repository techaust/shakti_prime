-- The office keeps no file nobody names (docs/05-database.md §6.10 and §7). Two sweeps of the hourly
-- files job, both the worker's (files.process, a platform-only grant), for the companies of its
-- request alone; no person reaches a definer here.
--
--   * A photo or a signature that a person took for a record and that no record names, 60 days after
--     it came: "Remove this photo" acts on the phone alone, so what had already gone stays behind.
--     It is first refused (`file_unused`), so a record that comes later is refused too and never
--     names bytes that are going, and its bytes go at a later run.
--   * The bytes of a printed paper whose file was never recorded: the render worker stores a PDF
--     before it records it, so when every try to record it fails the bytes stay under a key no row
--     names.
--
-- Neither deletion can be undone, so the rules stand here whole, whatever the caller passes. A legal
-- hold stops both.

-- 0. Is a legal hold on for the company? The flag `files.legal_hold` (`admin.flag.set`, an
--    Executive's, audited), on for the company or for the whole group: unlike every other flag, a
--    company's own row that is off never lifts the group's.
create or replace function app.files_held(p_entity smallint) returns boolean
  language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.feature_flags f
                  where f.key = 'files.legal_hold' and f.enabled
                    and (f.entity_id is null or f.entity_id = p_entity))
$$;
--> statement-breakpoint
revoke execute on function app.files_held(smallint) from public, readonly_reporter, app_user, app_reader;
--> statement-breakpoint

-- The check the definers below start with: the worker's grant and a company of the request.
create or replace function app.require_files_process(p_entity smallint) returns void
  language plpgsql stable security definer set search_path = '' as $$
begin
  if app.user_id() is null or not app.has_perm('files.process:entity') then
    raise exception 'files.process is required' using errcode = '42501';
  end if;
  if p_entity is null or not (p_entity = any (coalesce(app.entity_ids(), '{}'::int[]))) then
    raise exception 'the company is outside the request' using errcode = '42501';
  end if;
end
$$;
--> statement-breakpoint
revoke execute on function app.require_files_process(smallint) from public, readonly_reporter, app_user, app_reader;
--> statement-breakpoint

-- 1. Of the files named, those a record names: any foreign key to files(id) and any WhatsApp message
--    (app.whatsapp_media_files_in_use(), which finds the keys in the catalogue at run time, so a
--    column added later counts with no change here), and the photos of a quality check, an array no
--    foreign key can hold. A test lists every column that can name a file and fails when one appears.
create or replace function app.files_named(p_files uuid[]) returns setof uuid
  language sql stable security definer set search_path = '' as $$
  select u.id
    from app.whatsapp_media_files_in_use(p_files, '{}'::uuid[], '-infinity'::timestamptz) as u(id)
  union
  select p.id
    from public.qc_inspections q
    cross join lateral pg_catalog.unnest(q.photo_file_ids) as p(id)
   where q.photo_file_ids operator(pg_catalog.&&) p_files and p.id = any (p_files)
$$;
--> statement-breakpoint
revoke execute on function app.files_named(uuid[]) from public, readonly_reporter, app_user, app_reader;
--> statement-breakpoint

-- 2. One step of the pass over a company's checked photos and signatures, in the order they came: it
--    looks at the next `p_examine` (at most 1,000) that came before `p_before` and at least 60 days
--    ago by the database's clock, refuses those no record names (`file_unused`), and keeps where it
--    stopped in retention_runs (job `field-files-unused`), so a run that ends early goes on from
--    there, and one that reached the end starts again at the oldest. A file a transaction holds (a
--    record being written about it) is passed by until the next pass; the rest are locked, and only
--    then looked up again. A file came when its checks finished (`updated_at`), if that was later
--    than its row (`created_at`). Answers the files refused, and whether more wait to be looked at.
create or replace function app.unused_files_retire(p_entity smallint, p_before timestamptz,
                                                   p_examine integer)
  returns table (file_ids uuid[], more boolean)
  language plpgsql volatile security definer set search_path = '' as $$
declare
  v_started timestamptz := pg_catalog.clock_timestamp();
  v_limit integer := least(greatest(coalesce(p_examine, 0), 0), 1000);
  v_before timestamptz := least(p_before, pg_catalog.now() - interval '60 days');
  v_resume text;
  v_at timestamptz := '-infinity';
  v_id uuid := '00000000-0000-0000-0000-000000000000';
  v_page uuid[];
  v_named uuid[];
  v_free uuid[];
  v_gone uuid[] := '{}';
  v_next text;
begin
  perform app.require_files_process(p_entity);
  if p_before is null or v_limit = 0 or app.files_held(p_entity) then
    return query select '{}'::uuid[], false;
    return;
  end if;

  select r.resume_key into v_resume
    from public.retention_runs r
   where r.job = 'field-files-unused' and r.entity_id = p_entity
   order by r.started_at desc, r.id desc
   limit 1;
  if v_resume is not null then
    v_at := pg_catalog.split_part(v_resume, '|', 1)::timestamptz;
    v_id := pg_catalog.split_part(v_resume, '|', 2)::uuid;
  end if;

  select pg_catalog.array_agg(x.id order by x.created_at, x.id),
         (pg_catalog.array_agg(x.created_at order by x.created_at desc, x.id desc))[1],
         (pg_catalog.array_agg(x.id order by x.created_at desc, x.id desc))[1]
    into v_page, v_at, v_id
    from (select f.id, f.created_at
            from public.files f
           where f.entity_id = p_entity
             and f.purpose in ('survey_photo', 'qc_photo', 'arrival_photo', 'signature',
                               'attendance_selfie', 'expense_receipt')
             and f.status = 'ready'
             and f.deleted_at is null
             and f.created_at < v_before
             and (f.created_at, f.id) > (v_at, v_id)
           order by f.created_at, f.id
           limit v_limit) x;

  if v_page is not null then
    v_named := array(select n.id from app.files_named(v_page) as n(id));
    v_free := array(select f.id
                      from public.files f
                     where f.id = any (v_page)
                       and not (f.id = any (v_named))
                       and f.status = 'ready'
                       and f.deleted_at is null
                       and f.updated_at < v_before
                     order by f.id
                       for update skip locked);
    -- Held now: a record written since the look above is seen here, and none can come after
    -- (app.refuse_unused_file() waits for this transaction, then refuses it).
    v_named := array(select n.id from app.files_named(v_free) as n(id));
    with gone as (
      update public.files f
         set status = 'rejected',
             scan_result = case when pg_catalog.jsonb_typeof(f.scan_result) = 'object'
                                then f.scan_result else '{}'::jsonb end
                           || pg_catalog.jsonb_build_object('rejectReason', 'file_unused')
       where f.id = any (v_free) and not (f.id = any (v_named))
      returning f.id
    )
    select coalesce(pg_catalog.array_agg(g.id order by g.id), '{}') into v_gone from gone g;
    if pg_catalog.cardinality(v_page) = v_limit then
      v_next := pg_catalog.to_char(v_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"')
                || '|' || v_id::text;
    end if;
  end if;

  -- A step that found nothing to refuse and nothing to go on from writes no row.
  if v_next is not null or v_resume is not null or pg_catalog.cardinality(v_gone) > 0 then
    insert into public.retention_runs (id, job, started_at, finished_at, rows_affected, entity_id,
                                       resume_key)
    values (app.uuid_v7(), 'field-files-unused', v_started, pg_catalog.clock_timestamp(),
            pg_catalog.cardinality(v_gone), p_entity, v_next);
  end if;
  return query select v_gone, v_next is not null;
end
$$;
--> statement-breakpoint
revoke execute on function app.unused_files_retire(smallint, timestamptz, integer) from public, readonly_reporter;
--> statement-breakpoint
grant execute on function app.unused_files_retire(smallint, timestamptz, integer) to app_user;
--> statement-breakpoint

-- 3. The files the pass refused in the request's companies kept in the store `p_bucket`, refused
--    before `p_before` and not yet recorded deleted, with the upload's own key where the checks kept
--    a changed copy: never one a record names all the same, and none of a company under a hold. In
--    an order that changes with the hour of `p_before`, as app.retired_files_due() has it and why.
create or replace function app.unused_files_due(p_bucket text, p_before timestamptz, p_limit integer)
  returns table (file_id uuid, entity_id smallint, bucket text, key text, original_key text)
  language plpgsql stable security definer set search_path = '' as $$
declare
  v_ids uuid[];
begin
  if app.user_id() is null or not app.has_perm('files.process:entity') then
    raise exception 'files.process is required' using errcode = '42501';
  end if;
  v_ids := array(
    select f.id
      from public.files f
     where f.status = 'rejected'
       and f.deleted_at is null
       and f.scan_result ->> 'rejectReason' = 'file_unused'
       and f.bucket = p_bucket
       and f.updated_at < p_before
       and f.entity_id = any (coalesce(app.entity_ids(), '{}'::int[]))
       and not app.files_held(f.entity_id)
     order by pg_catalog.hashtextextended(
                f.id::text, pg_catalog.floor(extract(epoch from p_before) / 3600)::bigint),
              f.id
     limit least(greatest(coalesce(p_limit, 0), 0), 500));
  return query
    select f.id, f.entity_id, f.bucket, f.key, f.scan_result ->> 'originalKey'
      from public.files f
     where f.id = any (v_ids)
       and not (f.id = any (array(select n.id from app.files_named(v_ids) as n(id))))
     order by pg_catalog.array_position(v_ids, f.id);
end
$$;
--> statement-breakpoint
revoke execute on function app.unused_files_due(text, timestamptz, integer) from public, readonly_reporter;
--> statement-breakpoint
grant execute on function app.unused_files_due(text, timestamptz, integer) to app_user;
--> statement-breakpoint

-- 4. The named files of the company recorded deleted, once their bytes are gone from the store: only
--    files the pass refused, before `p_before`. Answers each file recorded.
create or replace function app.unused_files_gone(p_entity smallint, p_files uuid[],
                                                 p_before timestamptz)
  returns setof uuid
  language plpgsql volatile security definer set search_path = '' as $$
begin
  perform app.require_files_process(p_entity);
  if coalesce(pg_catalog.cardinality(p_files), 0) > 500 then
    raise exception 'at most 500 files' using errcode = '22023';
  end if;
  return query
    update public.files f
       set deleted_at = pg_catalog.now()
     where f.id = any (p_files)
       and f.entity_id = p_entity
       and f.status = 'rejected'
       and f.scan_result ->> 'rejectReason' = 'file_unused'
       and f.updated_at < p_before
       and f.deleted_at is null
    returning f.id;
end
$$;
--> statement-breakpoint
revoke execute on function app.unused_files_gone(smallint, uuid[], timestamptz) from public, readonly_reporter;
--> statement-breakpoint
grant execute on function app.unused_files_gone(smallint, uuid[], timestamptz) to app_user;
--> statement-breakpoint

-- 5. A record never names a file the pass refused. The commands and policies read the file's status
--    before they write; this closes the moment between, and holds for the photos of a quality check,
--    which no foreign key holds: the file is locked until the record is written, so the pass passes
--    it by, and a record that waited for the pass reads what it did. The trigger's argument is the
--    column that names the file, or the array of them.
create or replace function app.refuse_unused_file() returns trigger
  language plpgsql security definer set search_path = '' as $$
declare
  v_named jsonb := pg_catalog.to_jsonb(new) -> tg_argv[0];
  v_ids uuid[];
begin
  v_ids := case pg_catalog.jsonb_typeof(v_named)
             when 'string' then array[(v_named #>> '{}')::uuid]
             when 'array' then array(select e.id::uuid
                                       from pg_catalog.jsonb_array_elements_text(v_named) as e(id))
           end;
  if coalesce(pg_catalog.cardinality(v_ids), 0) = 0 then
    return new;
  end if;
  perform 1 from public.files f where f.id = any (v_ids) order by f.id for key share;
  if exists (select 1 from public.files f
              where f.id = any (v_ids)
                and f.status = 'rejected'
                and f.scan_result ->> 'rejectReason' = 'file_unused') then
    raise exception 'the office no longer keeps this file'
      using errcode = 'check_violation', constraint = 'file_unused';
  end if;
  return new;
end
$$;
--> statement-breakpoint
revoke execute on function app.refuse_unused_file() from public, readonly_reporter, app_user, app_reader;
--> statement-breakpoint
create trigger refuse_unused_file before insert or update of selfie_file_id on attendance_events
  for each row execute function app.refuse_unused_file('selfie_file_id');
--> statement-breakpoint
create trigger refuse_unused_file before insert or update of receipt_file_id on expense_lines
  for each row execute function app.refuse_unused_file('receipt_file_id');
--> statement-breakpoint
create trigger refuse_unused_file before insert or update of file_id on survey_photos
  for each row execute function app.refuse_unused_file('file_id');
--> statement-breakpoint
create trigger refuse_unused_file before insert or update of file_id on project_signatures
  for each row execute function app.refuse_unused_file('file_id');
--> statement-breakpoint
create trigger refuse_unused_file before insert or update of photo_file_ids on qc_inspections
  for each row execute function app.refuse_unused_file('photo_file_ids');
--> statement-breakpoint
create trigger refuse_unused_file before insert or update of arrival_photo_file_id on dispatches
  for each row execute function app.refuse_unused_file('arrival_photo_file_id');
--> statement-breakpoint

-- 6. Of the keys the job found under a company's folders of printed papers, those no file row names:
--    no row of any company, whatever its state, holds the key, was made from it or has the id the key
--    carries. A key of any other shape, company or purpose is never answered, and none under a hold.
create or replace function app.printed_keys_unnamed(p_entity smallint, p_bucket text, p_keys text[])
  returns setof text
  language plpgsql stable security definer set search_path = '' as $$
begin
  perform app.require_files_process(p_entity);
  if coalesce(pg_catalog.cardinality(p_keys), 0) > 1000 then
    raise exception 'at most 1,000 keys at a time' using errcode = '22023';
  end if;
  if p_bucket is null or app.files_held(p_entity) then
    return;
  end if;
  return query
    select k.key
      from (select u.key,
                   pg_catalog.substring(
                     u.key,
                     '^' || p_entity::text || '/(?:quote_pdf|print_proof|label_sheet|package_label_sheet'
                     || '|purchase_order_pdf|proforma_pdf|role_guide|challan_pdf|handover_kit_pdf'
                     || '|discom_pack_pdf)/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})[.]pdf$'
                   )::uuid as id
              from pg_catalog.unnest(coalesce(p_keys, '{}'::text[])) as u(key)) k
     where k.id is not null
       and not exists (select 1 from public.files f where f.id = k.id)
       and not exists (select 1 from public.files f where f.bucket = p_bucket and f.key = k.key)
       and not exists (select 1 from public.files f
                        where f.bucket = p_bucket and f.scan_result ->> 'originalKey' = k.key);
end
$$;
--> statement-breakpoint
revoke execute on function app.printed_keys_unnamed(smallint, text, text[]) from public, readonly_reporter;
--> statement-breakpoint
grant execute on function app.printed_keys_unnamed(smallint, text, text[]) to app_user;
--> statement-breakpoint

-- 7. Where a company's next look at those keys starts: after the last key of the latest run, when it
--    stopped before the end; null for the first folder.
create or replace function app.printed_keys_resume(p_entity smallint) returns text
  language plpgsql stable security definer set search_path = '' as $$
begin
  perform app.require_files_process(p_entity);
  return (select r.resume_key
            from public.retention_runs r
           where r.job = 'printed-files-unnamed' and r.entity_id = p_entity
           order by r.started_at desc, r.id desc
           limit 1);
end
$$;
--> statement-breakpoint
revoke execute on function app.printed_keys_resume(smallint) from public, readonly_reporter;
--> statement-breakpoint
grant execute on function app.printed_keys_resume(smallint) to app_user;
--> statement-breakpoint

-- 8. The record of one company's run over them: one row of retention_runs (job
--    `printed-files-unnamed`, the keys removed, those the store refused as its error, and where it
--    stopped).
create or replace function app.printed_keys_record(p_entity smallint, p_started timestamptz,
                                                   p_removed integer, p_failed integer,
                                                   p_resume_key text)
  returns void
  language plpgsql volatile security definer set search_path = '' as $$
begin
  perform app.require_files_process(p_entity);
  if coalesce(p_removed, -1) < 0 or coalesce(p_failed, -1) < 0 then
    raise exception 'counts are 0 or more' using errcode = 'check_violation';
  end if;
  if p_resume_key is not null
     and not pg_catalog.starts_with(p_resume_key, p_entity::text || '/') then
    raise exception 'a run stops in its company''s folder' using errcode = 'check_violation';
  end if;
  insert into public.retention_runs (id, job, started_at, finished_at, rows_affected, error,
                                     entity_id, resume_key)
  values (app.uuid_v7(), 'printed-files-unnamed',
          least(coalesce(p_started, pg_catalog.clock_timestamp()), pg_catalog.clock_timestamp()),
          pg_catalog.clock_timestamp(), p_removed,
          case when p_failed = 0 then null
               else 'the store refused ' || p_failed::text
                    || case when p_failed = 1 then ' key' else ' keys' end end,
          p_entity, p_resume_key);
end
$$;
--> statement-breakpoint
revoke execute on function app.printed_keys_record(smallint, timestamptz, integer, integer, text) from public, readonly_reporter;
--> statement-breakpoint
grant execute on function app.printed_keys_record(smallint, timestamptz, integer, integer, text) to app_user;
