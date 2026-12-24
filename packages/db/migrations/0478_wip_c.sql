create or replace function app.entities_archive_guard() returns trigger
  language plpgsql security definer set search_path = '' as $$
begin
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtext('admin.executives'));
  if new.archived_at is not null then
    if app.widest_executive(null) = 0 and exists (
      select 1
        from public.user_entity_roles r
        join public.users u on u.id = r.user_id and u.status = 'active'
        join public.roles ro on ro.id = r.role_id and ro.key = 'executive' and ro.archived_at is null
       where r.entity_id = new.id) then
      raise exception 'no Executive would be left with a company in use'
        using errcode = '23514', constraint = 'entities_last_executive';
    end if;
  elsif not exists (
    select 1
      from public.user_entity_roles r
      join public.users u on u.id = r.user_id and u.status = 'active'
      join public.roles ro on ro.id = r.role_id and ro.key = 'executive' and ro.archived_at is null
     where r.entity_id = new.id) then
    raise warning 'company % is back in use and no active Executive holds it: nobody can give a role in it', new.id
      using hint = 'Give one the role before you commit: docs/runbooks/incidents.md, "A company nobody holds".';
  end if;
  return null;
end
$$;
