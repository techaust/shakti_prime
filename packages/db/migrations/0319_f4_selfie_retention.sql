-- F4 Attendance: a check-in's selfie is kept WORKSHOP_DEFAULTS.attendance.selfieDays (90, HR-1,
-- push plan P5-6; DPDP), then the hourly files sweep removes its bytes from the store and records
-- the file deleted, keeping the file's row and the check-in that names it
-- (docs/03-roadmap-appendix/phase4.md §8.5, DATABASE §7, SECURITY §3.3). Both definers are the
-- worker's (files.process, a platform-only grant), for the companies of its request alone; no
-- person reaches them.

-- 1. The selfies of the request's companies kept in the store `p_bucket` and stored before
--    `p_before`, oldest first (a selfie kept in another store is that store's to remove).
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
     order by f.created_at, f.id
     limit least(greatest(coalesce(p_limit, 0), 0), 500);
end
$$;
--> statement-breakpoint
revoke execute on function app.attendance_selfies_due(text, timestamptz, integer) from public, readonly_reporter;
--> statement-breakpoint
grant execute on function app.attendance_selfies_due(text, timestamptz, integer) to app_user;
--> statement-breakpoint

-- 2. One selfie of the company recorded deleted, once its bytes are gone from the store, and only
--    when it is older than `p_before` (the job's clock, checked again here).
create or replace function app.drop_attendance_selfie(p_entity smallint, p_file uuid,
                                                     p_before timestamptz)
  returns boolean
  language plpgsql volatile security definer set search_path = '' as $$
begin
  if app.user_id() is null or not app.has_perm('files.process:entity') then
    raise exception 'files.process is required' using errcode = '42501';
  end if;
  if not (p_entity = any (coalesce(app.entity_ids(), '{}'::int[]))) then
    raise exception 'the company is outside the request' using errcode = '42501';
  end if;
  update public.files f
     set deleted_at = pg_catalog.now()
   where f.id = p_file
     and f.entity_id = p_entity
     and f.purpose = 'attendance_selfie'
     and f.created_at < p_before
     and f.deleted_at is null;
  return found;
end
$$;
--> statement-breakpoint
revoke execute on function app.drop_attendance_selfie(smallint, uuid, timestamptz) from public, readonly_reporter;
--> statement-breakpoint
grant execute on function app.drop_attendance_selfie(smallint, uuid, timestamptz) to app_user;
