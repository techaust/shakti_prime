-- J11 handover (docs/runs/phase4/j11-handover-cmc.md, point 9): the installed serials of a project
-- as its Handover tab shows them.

-- app.project_handover_serials(project): the serials of the delivered deliveries and collections of
-- the project's order that are with its customer, as the handover dated them (the item's name, the
-- serial number, the warranty's start and end), for the project's readers: projects.read for the
-- company, or a project the caller owns or is on. A Project Manager or an engineer reads no
-- serial of the store otherwise. Never a cost, a rate or a phone number.
create or replace function app.project_handover_serials(p_project uuid)
  returns table (serial_id uuid, item_name text, serial_no text, starts_on date, ends_on date)
  language plpgsql stable security definer set search_path = '' as $$
#variable_conflict use_column
begin
  if app.user_id() is null or not app.has_perm('projects.read:own') then
    raise exception 'projects.read is required' using errcode = '42501';
  end if;
  return query
    select distinct s.id, i.name, s.serial_no, s.warranty_starts_on, s.warranty_until
      from public.projects p
      join public.dispatches d
        on d.sales_order_id = p.sales_order_id and d.entity_id = p.entity_id
       and d.kind in ('delivery', 'collect') and d.state = 'delivered'
      join public.dispatch_serials ds on ds.dispatch_id = d.id
      join public.serials s
        on s.id = ds.serial_id and s.state = 'with_customer' and s.account_id = p.account_id
       and s.entity_id = p.entity_id
      join public.items i on i.id = s.item_id
     where p.id = p_project
       and p.entity_id = any (coalesce(app.entity_ids(), '{}'::int[]))
       and (app.has_perm('projects.read:entity') or app.project_is_mine(p.id))
     order by i.name, s.serial_no
     limit 500;
end
$$;
--> statement-breakpoint
revoke execute on function app.project_handover_serials(uuid) from public, readonly_reporter;
--> statement-breakpoint
grant execute on function app.project_handover_serials(uuid) to app_user, app_reader;
