-- DP1 the removal of expired exports (docs/runs/phase7/dp1-privacy-rights.md): the hourly files
-- sweep, as the platform's workers (privacy.export.build, platform-only), marks each export no
-- person may open any more as deleted and then deletes its bytes from the store, as the sweep of
-- abandoned uploads does: an export whose request let it expire, and one no request names (built
-- after its request asked for a newer one, answered or refused).

-- The companies holding an export to remove, across the group (privacy.export.build:all).
create or replace function app.expired_privacy_export_entities() returns setof smallint
  language plpgsql stable security definer set search_path = '' as $$
begin
  if app.user_id() is null or not app.has_perm('privacy.export.build:all') then
    raise exception 'privacy.export.build is required' using errcode = '42501';
  end if;
  return query
    select distinct f.entity_id
      from public.files f
     where f.purpose = 'privacy_export' and f.deleted_at is null
       and not exists (select 1 from public.privacy_requests r
                        where r.export_file_id = f.id and r.export_expires_at > pg_catalog.now());
end
$$;
--> statement-breakpoint
revoke execute on function app.expired_privacy_export_entities() from public, readonly_reporter;
--> statement-breakpoint
grant execute on function app.expired_privacy_export_entities() to app_user, app_reader;
--> statement-breakpoint

-- Marks at most p_limit of the company's exports no person may open any more as deleted, oldest
-- first, and answers each with its key and the request it answered (null when none names it), so
-- the worker deletes their bytes. privacy.export.build for a company in the request.
create or replace function app.expire_privacy_exports(p_entity smallint, p_limit integer)
  returns table (file_id uuid, key text, request_id uuid)
  language plpgsql volatile security definer set search_path = '' as $$
begin
  perform app.require_privacy_export_build(p_entity);
  if p_limit is null or p_limit < 1 or p_limit > 500 then
    raise exception 'a sweep takes 1 to 500 exports' using errcode = '22023';
  end if;
  return query
    with due as (
      select f.id
        from public.files f
       where f.entity_id = p_entity and f.purpose = 'privacy_export' and f.deleted_at is null
         and not exists (select 1 from public.privacy_requests r
                          where r.export_file_id = f.id
                            and r.export_expires_at > pg_catalog.now())
       order by f.created_at, f.id
       limit p_limit
         for update of f skip locked
    ), gone as (
      update public.files f
         set deleted_at = pg_catalog.now(), updated_by = app.user_id()
        from due
       where f.id = due.id
      returning f.id, f.key
    )
    select g.id, g.key,
           (select r.id from public.privacy_requests r where r.export_file_id = g.id)
      from gone g
     order by g.id;
end
$$;
--> statement-breakpoint
revoke execute on function app.expire_privacy_exports(smallint, integer) from public, readonly_reporter;
--> statement-breakpoint
grant execute on function app.expire_privacy_exports(smallint, integer) to app_user;
