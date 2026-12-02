-- TC4 the connector's self-update (docs/03-roadmap-appendix/phase5.md §9.2): the row security of the
-- releases and of the connectors' update reports, and the definers through which an Executive
-- publishes a release, a connector reads the latest one and reports an update that failed. No
-- request role inserts, updates or deletes either table directly; a release is never changed.

-- 1. Releases: read by an Executive (admin.integrations.write) in a request with a company, as the
--    connectors are; append-only.
alter table tally_connector_releases enable row level security;
--> statement-breakpoint
alter table tally_connector_releases force row level security;
--> statement-breakpoint
create policy tally_connector_releases_read on tally_connector_releases for select
  to app_user, app_reader
  using ((select app.has_perm('admin.integrations.write:all'))
         and cardinality((select app.entity_ids())) > 0);
--> statement-breakpoint
revoke all on tally_connector_releases from public, app_user, app_reader, readonly_reporter, auth_service, outbox_publisher;
--> statement-breakpoint
grant select on tally_connector_releases to app_user, app_reader;
--> statement-breakpoint

-- 2. Update reports: read as the releases are; written only by the connector's definer.
alter table tally_connector_update_reports enable row level security;
--> statement-breakpoint
alter table tally_connector_update_reports force row level security;
--> statement-breakpoint
create policy tally_connector_update_reports_read on tally_connector_update_reports for select
  to app_user, app_reader
  using ((select app.has_perm('admin.integrations.write:all'))
         and cardinality((select app.entity_ids())) > 0);
--> statement-breakpoint
revoke all on tally_connector_update_reports from public, app_user, app_reader, readonly_reporter, auth_service, outbox_publisher;
--> statement-breakpoint
grant select on tally_connector_update_reports to app_user, app_reader;
--> statement-breakpoint

-- 3. Publish a release (an Executive in person, app.tally_require_admin()): newer than every
--    release before it, compared number by number, or refused (tally_release_not_newer). The table
--    is locked for the check, so two publishes cannot both pass it.
create or replace function app.tally_release_publish(p_id uuid, p_version text, p_url text,
                                                     p_sha256 text, p_signature text)
  returns void
  language plpgsql volatile security definer set search_path = '' as $$
begin
  perform app.tally_require_admin();
  if p_version is null or p_version !~ '^[0-9]{1,4}\.[0-9]{1,4}\.[0-9]{1,6}$' then
    raise exception 'not a version'
      using errcode = '23514', constraint = 'tally_connector_releases_version_check';
  end if;
  lock table public.tally_connector_releases in share row exclusive mode;
  if exists (select 1 from public.tally_connector_releases r
              where pg_catalog.string_to_array(r.version, '.')::int[]
                    >= pg_catalog.string_to_array(p_version, '.')::int[]) then
    raise exception 'a release as new or newer is published'
      using errcode = '23505', constraint = 'tally_release_not_newer';
  end if;
  insert into public.tally_connector_releases
      (id, version, download_url, sha256, signature, published_by)
    values (p_id, p_version, p_url, p_sha256, p_signature, app.user_id());
end
$$;
--> statement-breakpoint
revoke execute on function app.tally_release_publish(uuid, text, text, text, text) from public, readonly_reporter;
--> statement-breakpoint
grant execute on function app.tally_release_publish(uuid, text, text, text, text) to app_user;
--> statement-breakpoint

-- 4. The latest release, for a live connector only (app.tally_require_connector(), which reads no
--    company): the highest version, compared number by number; none before the first.
create or replace function app.tally_release_latest()
  returns table (version text, download_url text, sha256 text, signature text,
                 published_at timestamptz)
  language plpgsql stable security definer set search_path = '' as $$
#variable_conflict use_column
begin
  perform app.tally_require_connector(null, null);
  return query
    select r.version, r.download_url, r.sha256, r.signature, r.published_at
      from public.tally_connector_releases r
     order by pg_catalog.string_to_array(r.version, '.')::int[] desc
     limit 1;
end
$$;
--> statement-breakpoint
revoke execute on function app.tally_release_latest() from public, readonly_reporter;
--> statement-breakpoint
grant execute on function app.tally_release_latest() to app_user, app_reader;
--> statement-breakpoint

-- 5. A connector's update report, with each heartbeat: its last self-update that failed, kept with
--    when the BOS first heard of it, or none (null), which removes the row.
create or replace function app.tally_update_report_write(p_version text, p_problem text)
  returns void
  language plpgsql volatile security definer set search_path = '' as $$
begin
  perform app.tally_require_connector(null, null);
  if p_version is null then
    delete from public.tally_connector_update_reports u where u.connector_id = app.user_id();
    return;
  end if;
  insert into public.tally_connector_update_reports (connector_id, version, problem)
    values (app.user_id(), p_version, p_problem)
  on conflict (connector_id) do update
    set version = excluded.version, problem = excluded.problem,
        reported_at = pg_catalog.now()
    where (public.tally_connector_update_reports.version, public.tally_connector_update_reports.problem)
          is distinct from (excluded.version, excluded.problem);
end
$$;
--> statement-breakpoint
revoke execute on function app.tally_update_report_write(text, text) from public, readonly_reporter;
--> statement-breakpoint
grant execute on function app.tally_update_report_write(text, text) to app_user;
