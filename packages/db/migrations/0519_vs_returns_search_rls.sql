-- The search of the lists of returns, leftover stock and warranty claims (vs-returns).

-- app.returned_from_customer(text): the dispatches that a return or a lot of leftover stock of the
-- request's companies came back from, and the orders a lot was left over from, whose customer's name
-- holds the text; none under two letters. It tells no more than the lists' rows: the customer of
-- those dispatches is app.dispatch_order_facts()' to tell, for whom this is, and that of the orders
-- app.orders_without_prices()', so orders come only to who sees off the company's dispatches. The
-- rows of the lists are read by the caller under the policies, the blind count's included.
create function app.returned_from_customer(p_text text)
  returns table (source_kind text, source_id uuid)
  language plpgsql stable security definer set search_path = '' as $$
#variable_conflict use_column
declare
  v_entities int[] := coalesce(app.entity_ids(), '{}'::int[]);
  v_text text := pg_catalog.lower(pg_catalog.btrim(coalesce(p_text, '')));
begin
  if app.user_id() is null
     or not app.request_is_person()
     or not (app.has_perm('inventory.stock.read:entity')
             or app.has_perm('inventory.dispatch.write:entity')) then
    raise exception 'a person with inventory.stock.read or inventory.dispatch.write is required' using errcode = '42501';
  end if;
  if pg_catalog.char_length(v_text) < 2 then
    return;
  end if;
  return query
    select 'dispatch', d.id
      from (select r.dispatch_id as id from public.stock_returns r
             where r.dispatch_id is not null and r.entity_id = any (v_entities)
            union
            select p.source_id from public.surplus_pool p
             where p.source_kind = 'dispatch' and p.entity_id = any (v_entities)) x
      join public.dispatches d on d.id = x.id
      join public.sales_orders so on so.id = d.sales_order_id
      join public.accounts a on a.id = so.account_id
     where d.entity_id = any (v_entities)
       and pg_catalog.strpos(pg_catalog.lower(a.name), v_text) > 0;
  if app.has_perm('inventory.dispatch.write:entity') then
    return query
      select 'order', so.id
        from (select distinct p.source_id as id from public.surplus_pool p
               where p.source_kind = 'order' and p.entity_id = any (v_entities)) x
        join public.sales_orders so on so.id = x.id
        join public.accounts a on a.id = so.account_id
       where so.entity_id = any (v_entities)
         and pg_catalog.strpos(pg_catalog.lower(a.name), v_text) > 0;
  end if;
end
$$;
--> statement-breakpoint
revoke execute on function app.returned_from_customer(text) from public, readonly_reporter;
--> statement-breakpoint
grant execute on function app.returned_from_customer(text) to app_user, app_reader;
