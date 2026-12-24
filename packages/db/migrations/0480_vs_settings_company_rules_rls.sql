-- Which other company of the group has a GSTIN (docs/05-database.md §3, docs/07-security.md §3.2).
--
-- A request reads the companies it is for, and `entities_gstin_unique` alone could not say whose
-- the GSTIN is. This answers the company's name, to who may change a company's details for the
-- whole group and to nobody else; null when no other company has it.
create function app.company_with_gstin(p_gstin text, p_entity smallint) returns text
  language plpgsql stable security definer set search_path = '' as $$
begin
  if app.has_perm('admin.entities.write:all') is not true then
    raise exception 'admin.entities.write is required' using errcode = '42501';
  end if;
  return (select e.legal_name from public.entities e
           where e.gstin = p_gstin and e.id <> p_entity
           limit 1);
end
$$;
--> statement-breakpoint
revoke execute on function app.company_with_gstin(text, smallint) from public, readonly_reporter;
--> statement-breakpoint
grant execute on function app.company_with_gstin(text, smallint) to app_user;
