-- D2 the dispatch screens (docs/runs/phase3/d2-dispatch.md): what a dispatcher reads of the order
-- a dispatch delivers. The Inventory Manager holds no customer or order grant, yet must know which
-- order a dispatch is for and where it goes, as its challan says (the challan's PDF is read with
-- inventory.stock.read). app.dispatch_order_facts() answers, for the dispatches of the request's
-- companies whose company the caller reads stock in or dispatches for, the order's number, the
-- customer's name and the site's address, never a phone number, a price or a cost.
create or replace function app.dispatch_order_facts(p_ids uuid[])
  returns table (dispatch_id uuid, so_no text, customer_name text, address text, village text,
                 tehsil text, district text, pin text)
  language plpgsql stable security definer set search_path = '' as $$
#variable_conflict use_column
begin
  if app.user_id() is null
     or not (app.has_perm('inventory.stock.read:entity')
             or app.has_perm('inventory.dispatch.write:entity')) then
    raise exception 'inventory.stock.read or inventory.dispatch.write is required' using errcode = '42501';
  end if;
  if pg_catalog.cardinality(p_ids) > 500 then
    raise exception 'dispatch_order_facts: at most 500 dispatches' using errcode = '22023';
  end if;
  return query
    select d.id, so.so_no, a.name, cs.address, cs.village, cs.tehsil, cs.district, cs.pin
      from public.dispatches d
      join public.sales_orders so on so.id = d.sales_order_id
      join public.accounts a on a.id = so.account_id
      left join public.customer_sites cs on cs.id = so.site_id
     where d.id = any (p_ids)
       and d.entity_id = any (coalesce(app.entity_ids(), '{}'::int[]));
end
$$;
--> statement-breakpoint
revoke execute on function app.dispatch_order_facts(uuid[]) from public, readonly_reporter;
--> statement-breakpoint
grant execute on function app.dispatch_order_facts(uuid[]) to app_user, app_reader;
