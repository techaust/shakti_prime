-- The Tally connector's writers follow ADR 0016 (docs/adr/0016-catalogue-and-tax-writes-for-all-companies.md):
-- a connector and a release serve the whole group, so registering, rotating, retiring a key,
-- revoking and publishing need a request that acts for every active company
-- (app.request_covers_group()), beside app.tally_require_admin()'s person and
-- admin.integrations.write:all. Until now an Executive acting in one company could turn off the
-- connector another company's records come through. app.tally_connector_map() and _unmap() keep
-- their own rule, a company of the request. Each body is otherwise the one it replaces; the grants
-- stay as they are.
create or replace function app.tally_connector_register(p_id uuid, p_name text, p_key_sealed jsonb,
                                                        p_key_hint text)
  returns void
  language plpgsql volatile security definer set search_path = '' as $$
begin
  perform app.tally_require_admin();
  if not app.request_covers_group() then
    raise exception 'the request must act for every company' using errcode = '42501';
  end if;
  insert into public.principals (id, kind, display_name, created_by, updated_by)
    values (p_id, 'system', p_name, app.user_id(), app.user_id());
  insert into public.tally_connectors (id, name, key_sealed, key_hint, created_by, updated_by)
    values (p_id, p_name, p_key_sealed, p_key_hint, app.user_id(), app.user_id());
end
$$;
--> statement-breakpoint
create or replace function app.tally_connector_rotate(p_connector uuid, p_next_sealed jsonb,
                                                      p_next_hint text)
  returns void
  language plpgsql volatile security definer set search_path = '' as $$
begin
  perform app.tally_require_admin();
  if not app.request_covers_group() then
    raise exception 'the request must act for every company' using errcode = '42501';
  end if;
  update public.tally_connectors c
     set next_key_sealed = p_next_sealed, next_key_hint = p_next_hint, updated_by = app.user_id()
   where c.id = p_connector and c.revoked_at is null;
  if not found then
    raise exception 'the connector is revoked'
      using errcode = '40001', constraint = 'tally_connector_revoked';
  end if;
end
$$;
--> statement-breakpoint
create or replace function app.tally_connector_retire_key(p_connector uuid) returns void
  language plpgsql volatile security definer set search_path = '' as $$
begin
  perform app.tally_require_admin();
  if not app.request_covers_group() then
    raise exception 'the request must act for every company' using errcode = '42501';
  end if;
  update public.tally_connectors c
     set key_sealed = c.next_key_sealed, key_hint = c.next_key_hint, next_key_sealed = null,
         next_key_hint = null, key_rotated_at = pg_catalog.now(), updated_by = app.user_id()
   where c.id = p_connector and c.revoked_at is null and c.next_key_sealed is not null;
  if not found then
    raise exception 'no new key waits'
      using errcode = '40001', constraint = 'tally_connector_no_next_key';
  end if;
end
$$;
--> statement-breakpoint
create or replace function app.tally_connector_revoke(p_connector uuid) returns void
  language plpgsql volatile security definer set search_path = '' as $$
begin
  perform app.tally_require_admin();
  if not app.request_covers_group() then
    raise exception 'the request must act for every company' using errcode = '42501';
  end if;
  update public.tally_connectors c
     set revoked_at = pg_catalog.now(), revoked_by = app.user_id(), next_key_sealed = null,
         next_key_hint = null, updated_by = app.user_id()
   where c.id = p_connector and c.revoked_at is null;
  if not found then
    raise exception 'the connector is revoked'
      using errcode = '40001', constraint = 'tally_connector_revoked';
  end if;
  delete from public.tally_connector_companies m where m.connector_id = p_connector;
  update public.principals p set archived_at = pg_catalog.now(), updated_by = app.user_id()
   where p.id = p_connector;
end
$$;
--> statement-breakpoint
create or replace function app.tally_release_publish(p_id uuid, p_version text, p_url text,
                                                     p_sha256 text, p_signature text)
  returns void
  language plpgsql volatile security definer set search_path = '' as $$
begin
  perform app.tally_require_admin();
  if not app.request_covers_group() then
    raise exception 'the request must act for every company' using errcode = '42501';
  end if;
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
-- A feature flag's row for the group is a setting of every company too, so it is written only in a
-- request for every active company, as agent_configs is; a company's row keeps its own rule.
alter policy feature_flags_insert on feature_flags
  with check ((select app.has_perm('admin.flags.write:all'))
              and ((entity_id is null and (select app.request_covers_group()))
                   or entity_id = any ((select app.entity_ids())::int[])));
--> statement-breakpoint
alter policy feature_flags_update on feature_flags
  using ((select app.has_perm('admin.flags.write:all'))
         and ((entity_id is null and (select app.request_covers_group()))
              or entity_id = any ((select app.entity_ids())::int[])))
  with check ((select app.has_perm('admin.flags.write:all'))
              and ((entity_id is null and (select app.request_covers_group()))
                   or entity_id = any ((select app.entity_ids())::int[])));
