-- The bytes of a retired file are deleted in the end (docs/05-database.md §6.10): a newer proof
-- page retires a company's earlier ones (`files.document.retire`, `file_replaced`) and the render
-- worker deletes their bytes at once, but a store that refuses would keep a page that prints the
-- bank account in full. The hourly files sweep deletes each retired file's key again and records
-- it deleted, keeping the row. Both definers are the worker's (files.process, a platform-only
-- grant), for the companies of its request alone; no person reaches them.

-- 1. The retired files of the request's companies kept in the store `p_bucket`, retired before
--    `p_before` and not yet recorded deleted. The bytes are named by the bucket and the key
--    together: a file is left out when a live file of any company uses them, as its own (which
--    `files_bucket_key_unique` also refuses, and serves) or as the upload its checked copy was made
--    from, so the sweep never deletes a file in use. The same key in another bucket is another
--    object. The order is shuffled by the hour of `p_before`: the sweep stops at a company's few
--    refusals, and the files a store keeps refusing must not go first every hour.
create or replace function app.retired_files_due(p_bucket text, p_before timestamptz,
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
     where f.status = 'rejected'
       and f.deleted_at is null
       and f.scan_result ->> 'rejectReason' = 'file_replaced'
       and f.bucket = p_bucket
       and f.updated_at < p_before
       and f.entity_id = any (coalesce(app.entity_ids(), '{}'::int[]))
       and not exists (select 1 from public.files o
                        where o.bucket = f.bucket
                          and o.key = f.key
                          and o.id <> f.id
                          and o.deleted_at is null
                          and o.status <> 'rejected')
       and not exists (select 1 from public.files o
                        where o.bucket = f.bucket
                          and o.scan_result ->> 'originalKey' = f.key
                          and o.id <> f.id
                          and o.deleted_at is null
                          and o.status <> 'rejected')
     order by pg_catalog.hashtextextended(
                f.id::text, pg_catalog.floor(extract(epoch from p_before) / 3600)::bigint),
              f.id
     limit least(greatest(coalesce(p_limit, 0), 0), 500);
end
$$;
--> statement-breakpoint
revoke execute on function app.retired_files_due(text, timestamptz, integer) from public, readonly_reporter;
--> statement-breakpoint
grant execute on function app.retired_files_due(text, timestamptz, integer) to app_user, app_reader;
--> statement-breakpoint

-- 2. The named retired files of the company recorded deleted, once their bytes are gone from the
--    store: only files still retired, retired before `p_before` (the job's clock, checked again
--    here) and not recorded before. Answers each file recorded.
create or replace function app.retired_files_gone(p_entity smallint, p_files uuid[],
                                                  p_before timestamptz)
  returns setof uuid
  language plpgsql volatile security definer set search_path = '' as $$
begin
  if app.user_id() is null or not app.has_perm('files.process:entity') then
    raise exception 'files.process is required' using errcode = '42501';
  end if;
  if p_entity is null or not (p_entity = any (coalesce(app.entity_ids(), '{}'::int[]))) then
    raise exception 'the company is outside the request' using errcode = '42501';
  end if;
  if coalesce(pg_catalog.cardinality(p_files), 0) > 500 then
    raise exception 'at most 500 files' using errcode = '22023';
  end if;
  return query
    update public.files f
       set deleted_at = pg_catalog.now()
     where f.id = any (p_files)
       and f.entity_id = p_entity
       and f.status = 'rejected'
       and f.scan_result ->> 'rejectReason' = 'file_replaced'
       and f.updated_at < p_before
       and f.deleted_at is null
    returning f.id;
end
$$;
--> statement-breakpoint
revoke execute on function app.retired_files_gone(smallint, uuid[], timestamptz) from public, readonly_reporter;
--> statement-breakpoint
grant execute on function app.retired_files_gone(smallint, uuid[], timestamptz) to app_user;
