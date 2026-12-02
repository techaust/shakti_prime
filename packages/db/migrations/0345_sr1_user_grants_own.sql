-- SR1-L8 (docs/04-architecture-appendix/asvs-l2.md, ASVS 4.1.3): app.user_grants() answers a
-- person's name, email, authenticator state and grants without a permission check, because the
-- auth module calls it to build a principal before any request context exists (DATABASE §4.1).
-- Inside a request context (app.user_id() set) it now answers only for the caller: a request,
-- whatever it holds, cannot read another person's grants through it. Sign-in and the import
-- worker call it outside a request, where app.user_id() is null, and keep working.
--
-- Every line of the latest definition (the contrast migration's) is kept; the body moves to
-- plpgsql only so the refusal can raise. `use_column` keeps the query's column names from
-- clashing with the output columns of the same names.
create or replace function app.user_grants(p_user uuid)
returns table (
  status text, theme text, contrast text, name text, email text, two_factor_enabled boolean,
  entity_id smallint, entity_name text, role_key text, team_id uuid, permission_key text, scope text
)
language plpgsql stable security definer set search_path = '' as $$
#variable_conflict use_column
begin
  if app.user_id() is not null and p_user is distinct from app.user_id() then
    raise exception 'a request may read only its own grants' using errcode = '42501';
  end if;
  return query
  select u.status, u.theme, u.contrast, u.name, u.email, u.two_factor_enabled,
         uer.entity_id, e.brand_name, r.key, uer.team_id, rp.permission_key, rp.scope
    from public.users u
    left join public.user_entity_roles uer
      on uer.user_id = u.id
     and exists (select 1 from public.entities x where x.id = uer.entity_id and x.archived_at is null)
    left join public.entities e on e.id = uer.entity_id
    left join public.roles r on r.id = uer.role_id and r.archived_at is null
    left join public.role_permissions rp on rp.role_id = r.id
   where u.id = p_user;
end
$$;
--> statement-breakpoint
revoke all on function app.user_grants(uuid) from public, readonly_reporter;
--> statement-breakpoint
grant execute on function app.user_grants(uuid) to app_user;
