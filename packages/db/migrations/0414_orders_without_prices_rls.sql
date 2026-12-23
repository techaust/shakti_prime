-- A dispatcher reads every order of their companies, without its prices.
--
-- `sales_orders_read` reads an order made from a quote with its lead and a dealer's own with the
-- dealer, so the Inventory Manager, who packs and sends every order and reads no lead, could open
-- the dealers' orders only. The policies stay as they are, because every table read through an order
-- (its lines, dispatches, loans, projects) and the order's amounts would widen with them. These
-- definers answer instead, to the holder of inventory.dispatch.write, what a dispatch already says
-- of its order (app.dispatch_order_facts()) and what there is to pack: its number and state, the
-- customer's name and the site, its items and quantities, and whether it is held for credit or
-- waits for stock, each a yes or no. None of them reads a rate, an amount, a tax or a total, or
-- answers the lead, the quote, the customer's id or phone, or why the credit check held the order.
-- What a payment or a loan holds back is answered as it is for a dispatch, by
-- app.order_dispatch_payment_gate() and app.order_loan_gate().

-- 1. Who may ask, in one place for the definers below: a person, never an agent, the system or a
--    voice session (as app.dispatch_order_facts() asks, ADR 0020), dispatching for the company.
--    Answers the request's companies.
create or replace function app.order_dispatcher_entities() returns int[]
  language plpgsql stable set search_path = '' as $$
begin
  if app.user_id() is null
     or app.request_is_person() is not true
     or not app.has_perm('inventory.dispatch.write:entity') then
    raise exception 'a person with inventory.dispatch.write is required' using errcode = '42501';
  end if;
  return coalesce(app.entity_ids(), '{}'::int[]);
end
$$;
--> statement-breakpoint
revoke execute on function app.order_dispatcher_entities()
  from public, app_user, app_reader, readonly_reporter;
--> statement-breakpoint

-- 2. What each of these orders is and where it goes: the list's rows and the order's page. An id
--    of another company, or of no order, gives no row.
create or replace function app.orders_without_prices(p_ids uuid[])
  returns table (order_id uuid, entity_id smallint, so_no text, state text, customer_name text,
                 address text, village text, tehsil text, district text, pin text,
                 created_at timestamptz, credit_held boolean, short_of_stock boolean)
  language plpgsql stable security definer set search_path = '' as $$
#variable_conflict use_column
declare
  v_entities int[] := app.order_dispatcher_entities();
begin
  if pg_catalog.cardinality(p_ids) > 500 then
    raise exception 'orders_without_prices: at most 500 orders' using errcode = '22023';
  end if;
  return query
    select so.id, so.entity_id, so.so_no, so.state, a.name,
           cs.address, cs.village, cs.tehsil, cs.district, cs.pin, so.created_at,
           -- Only a draft is held: a cancelled order is not, whatever it was before.
           so.state = 'draft' and so.credit_held_at is not null,
           exists (select 1 from public.sales_order_lines l
                    where l.sales_order_id = so.id and l.qty_backordered > 0)
      from public.sales_orders so
      join public.accounts a on a.id = so.account_id
      left join public.customer_sites cs on cs.id = so.site_id
     where so.id = any (p_ids) and so.entity_id = any (v_entities);
end
$$;
--> statement-breakpoint
revoke execute on function app.orders_without_prices(uuid[]) from public, readonly_reporter;
--> statement-breakpoint
grant execute on function app.orders_without_prices(uuid[]) to app_user, app_reader;
--> statement-breakpoint

-- 3. An order's items and quantities, in its own order.
create or replace function app.order_lines_without_prices(p_order uuid)
  returns table (line_id uuid, line_position integer, item_id uuid, kit_id uuid, sku text,
                 description text, unit text, qty numeric)
  language plpgsql stable security definer set search_path = '' as $$
#variable_conflict use_column
declare
  v_entities int[] := app.order_dispatcher_entities();
begin
  return query
    select l.id, l.position, l.item_id, l.kit_id, l.sku, l.description, l.unit, l.qty
      from public.sales_orders so
      join public.sales_order_lines l on l.sales_order_id = so.id
     where so.id = p_order and so.entity_id = any (v_entities)
     order by l.position;
end
$$;
--> statement-breakpoint
revoke execute on function app.order_lines_without_prices(uuid) from public, readonly_reporter;
--> statement-breakpoint
grant execute on function app.order_lines_without_prices(uuid) to app_user, app_reader;
--> statement-breakpoint

-- 4. A page of /orders, the newest first by (created_at, id): of one company or every one of the
--    request, of one state, of those held for credit, of a number holding the text (escaped for
--    LIKE as containsPattern() escapes it). Each company is read on its own along
--    `sales_orders_entity_created_idx`, or on the trigram index of `so_no` where the text is rare,
--    and the companies are merged. plan_cache_mode = force_custom_plan plans each call with its own
--    values, so a filter that is not asked for costs nothing.
create or replace function app.order_page_without_prices(
    p_entity smallint, p_state text, p_held boolean, p_text text,
    p_before timestamptz, p_before_id uuid, p_limit integer)
  returns table (order_id uuid, created_at timestamptz)
  language plpgsql stable security definer set search_path = ''
  set plan_cache_mode = force_custom_plan as $$
#variable_conflict use_column
declare
  v_entities int[] := app.order_dispatcher_entities();
  v_limit integer := least(greatest(coalesce(p_limit, 0), 0), 200);
  v_pattern text := '%' || replace(replace(replace(p_text, '\', '\\'), '%', '\%'), '_', '\_') || '%';
begin
  return query
    select x.id, x.created_at
      from (select distinct e.id from pg_catalog.unnest(v_entities) e(id)
             where p_entity is null or e.id = p_entity) c
      cross join lateral (
        select so.id, so.created_at from public.sales_orders so
         where so.entity_id = c.id
           and (p_state is null or so.state = p_state)
           and (p_held is not true or (so.state = 'draft' and so.credit_held_at is not null))
           and (v_pattern is null or so.so_no ilike v_pattern)
           and (p_before is null or (so.created_at, so.id) < (p_before, p_before_id))
         order by so.created_at desc, so.id desc
         limit v_limit) x
     order by x.created_at desc, x.id desc
     limit v_limit;
end
$$;
--> statement-breakpoint
revoke execute on function
  app.order_page_without_prices(smallint, text, boolean, text, timestamptz, uuid, integer)
  from public, readonly_reporter;
--> statement-breakpoint
grant execute on function
  app.order_page_without_prices(smallint, text, boolean, text, timestamptz, uuid, integer)
  to app_user, app_reader;
--> statement-breakpoint

-- 5. The ⌘K search by number: at most p_limit (20 at most) orders whose number holds the text, a
--    number that is the text first, then the newest, as app.order_search_ids() orders them.
create or replace function app.order_search_without_prices(p_text text, p_limit integer)
  returns setof uuid
  language plpgsql stable security definer set search_path = ''
  set plan_cache_mode = force_custom_plan as $$
declare
  v_entities int[] := app.order_dispatcher_entities();
  v_pattern text := '%' || replace(replace(replace(p_text, '\', '\\'), '%', '\%'), '_', '\_') || '%';
begin
  return query
    select so.id from public.sales_orders so
     where so.entity_id = any (v_entities) and so.so_no ilike v_pattern
     order by lower(so.so_no) = lower(p_text) desc, so.created_at desc, so.id desc
     limit least(greatest(coalesce(p_limit, 0), 0), 20);
end
$$;
--> statement-breakpoint
revoke execute on function app.order_search_without_prices(text, integer)
  from public, readonly_reporter;
--> statement-breakpoint
grant execute on function app.order_search_without_prices(text, integer) to app_user, app_reader;
