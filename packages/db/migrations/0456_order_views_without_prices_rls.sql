-- What an order waits for, told to whoever reads it, and the views of /orders for whoever sends its
-- goods (docs/07-security.md §3.2).
--
-- 1. app.order_dispatch_payment_gate() answered a dispatcher and a reader of payments. It now also
--    answers a person who reads the order itself: that a payment due before dispatch is awaited, yes
--    or no, never how much or which. The milestones stay behind finance.read.
-- 2. The Inventory Manager's Orders gets the views, their counts and an order's history from definers
--    beside app.orders_without_prices(). None selects an amount, a lender, a reference, the lead, the
--    quote, why credit held the order or a reason somebody typed.

-- Whether the caller, a person, reads the order as sales_orders_read lets them: one made from a quote
-- with its lead; a dealer's own with the dealer and, where every customer is read, leads too. For
-- definers to ask; no request role runs it.
create function app.order_person_reads(p_order uuid) returns boolean
  language sql stable set search_path = '' as $$
  select app.request_is_person() is true and exists (
    select 1
      from public.sales_orders so
      left join public.opportunities o on o.id = so.opportunity_id
      left join public.account_entities ae
             on so.opportunity_id is null
            and ae.account_id = so.account_id
            and ae.entity_id = so.entity_id
     where so.id = p_order
       and so.entity_id = any (coalesce(app.entity_ids(), '{}'::int[]))
       and case when so.opportunity_id is not null
                then app.scope_ok('crm.lead.read', o.owner_id, o.team_id)
                else ae.account_id is not null
                     and (not app.has_perm('crm.account.read:entity')
                          or app.has_perm('crm.lead.read:own'))
                     and (app.scope_ok('crm.account.read', ae.owner_id, ae.team_id)
                          or exists (
                            select 1 from public.opportunities lo
                             where lo.account_id = ae.account_id
                               and lo.entity_id = ae.entity_id
                               and lo.archived_at is null
                               and app.scope_ok('crm.lead.read', lo.owner_id, lo.team_id))) end)
$$;
--> statement-breakpoint
revoke execute on function app.order_person_reads(uuid)
  from public, app_user, app_reader, readonly_reporter;
--> statement-breakpoint
create or replace function app.order_dispatch_payment_gate(p_order uuid) returns text
  language plpgsql stable security definer set search_path = '' as $$
declare
  v_order record;
  v_steps jsonb;
  -- Each asked only while the one before it does not settle the answer: the views ask of every order
  -- still to send.
  v_sends boolean := app.has_perm('inventory.dispatch.write:entity');
  v_pays boolean := not v_sends and app.has_perm('finance.read:own');
  v_reads boolean := not v_sends and not v_pays and app.request_is_person() is true
                     and (app.has_perm('crm.lead.read:own') or app.has_perm('crm.account.read:own'));
begin
  if not (v_sends or v_pays or v_reads) then
    raise exception 'inventory.dispatch.write or finance.read is required, or a person who reads the order'
      using errcode = '42501';
  end if;
  select so.id, so.entity_id, so.state, so.payment_plan_failure,
         coalesce(p.segment, 'dealer_wholesale') as segment
    into v_order
    from public.sales_orders so
    left join public.opportunities o on o.id = so.opportunity_id
    left join public.pipelines p on p.id = o.pipeline_id
   where so.id = p_order and so.entity_id = any (coalesce(app.entity_ids(), '{}'::int[]));
  if not found
     or not (v_sends
             or (v_pays and app.order_finance_readable(p_order))
             -- A reader of payments may read an order whose payments they do not.
             or app.order_person_reads(p_order)) then
    return null;
  end if;
  if exists (select 1 from public.payment_milestones m
              where m.sales_order_id = p_order
                and m.due_rule = 'before_dispatch'
                and m.state in ('pending', 'due', 'part_paid')) then
    return 'open';
  end if;
  if v_order.state not in ('confirmed', 'partially_dispatched', 'dispatched', 'invoiced')
     or exists (select 1 from public.payment_milestones m where m.sales_order_id = p_order) then
    return 'clear';
  end if;
  if v_order.payment_plan_failure is not null then
    return 'open';
  end if;
  select t.steps_json into v_steps
    from public.payment_milestone_templates t
   where t.entity_id = v_order.entity_id and t.segment = v_order.segment
   order by t.version desc
   limit 1;
  if v_steps is null
     or exists (select 1 from pg_catalog.jsonb_array_elements(v_steps) s(v)
                 where s.v ->> 'dueRule' = 'before_dispatch') then
    return 'open';
  end if;
  return 'clear';
end
$$;
--> statement-breakpoint
-- What an order waits for, the first that holds, as the views of /orders say it
-- (`packages/domain/src/queries/sales/order-views.ts`; a test holds the two equal): null for an order
-- on its way, delivered or cancelled. For definers to ask; no request role runs it.
create function app.order_wait(p_order uuid, p_state text, p_held boolean) returns text
  language plpgsql stable set search_path = '' as $$
begin
  if p_state = 'draft' then
    return case when p_held then 'credit' else 'confirmation' end;
  end if;
  if p_state not in ('confirmed', 'partially_dispatched') then
    return null;
  end if;
  if app.order_dispatch_payment_gate(p_order) = 'open' then
    return 'payment';
  end if;
  if exists (select 1 from public.customer_loans cl where cl.sales_order_id = p_order)
     and coalesce(app.order_loan_gate(p_order) ->> 'dispatch', 'pending') = 'pending' then
    return 'loan';
  end if;
  if exists (select 1 from public.sales_order_lines l
              where l.sales_order_id = p_order and l.qty_backordered > 0) then
    return 'stock';
  end if;
  if exists (select 1 from public.dispatches d
              where d.sales_order_id = p_order and d.state = 'ready') then
    return 'ready';
  end if;
  return null;
end
$$;
--> statement-breakpoint
revoke execute on function app.order_wait(uuid, text, boolean)
  from public, app_user, app_reader, readonly_reporter;
--> statement-breakpoint
create function app.order_view_without_prices(
    p_view text, p_entity smallint, p_state text, p_held boolean, p_accounts uuid[], p_text text,
    p_before timestamptz, p_before_id uuid, p_limit integer)
  returns table (order_id uuid, entity_id smallint, so_no text, state text, customer_name text,
                 wait text, since timestamptz, created_at timestamptz)
  language plpgsql stable security definer set search_path = '' as $$
#variable_conflict use_column
declare
  v_entities int[] := app.order_dispatcher_entities();
  v_pattern text := '%' || replace(replace(replace(p_text, '\', '\\'), '%', '\%'), '_', '\_') || '%';
begin
  if p_view is null or p_view not in ('attention', 'on_the_way', 'delivered', 'all') then
    raise exception 'order_view_without_prices: no such view' using errcode = '22023';
  end if;
  return query
    select x.id, x.entity_id, x.so_no, x.state, a.name, x.wait,
           case x.wait
             when 'credit' then x.credit_held_at
             when 'confirmation' then x.state_changed_at
             when 'ready' then (select min(d.state_changed_at) from public.dispatches d
                                 where d.sales_order_id = x.id and d.state = 'ready')
             else case when x.wait is not null then x.confirmed_at end
           end,
           x.created_at
      from (select so.id, so.entity_id, so.so_no, so.state, so.account_id, so.credit_held_at,
                   so.state_changed_at, so.confirmed_at, so.created_at, w.wait
              from public.sales_orders so
              cross join lateral (
                select app.order_wait(so.id, so.state, so.credit_held_at is not null) as wait
                offset 0) w
             where so.entity_id = any (v_entities)
               and (p_entity is null or so.entity_id = p_entity)
               and (p_state is null or so.state = p_state)
               and (p_held is not true or (so.state = 'draft' and so.credit_held_at is not null))
               and exists (select 1 from public.account_entities ae
                            where ae.account_id = so.account_id and ae.entity_id = so.entity_id)
               and (p_text is null
                    or so.account_id = any (p_accounts) or so.so_no ilike v_pattern)
               and (p_before is null or (so.created_at, so.id) < (p_before, p_before_id))
               and case p_view
                     when 'attention' then
                       so.state in ('draft', 'confirmed', 'partially_dispatched') and w.wait is not null
                     when 'on_the_way' then
                       so.state in ('confirmed', 'partially_dispatched') and w.wait is null
                     when 'delivered' then so.state in ('dispatched', 'invoiced', 'closed')
                     else true end
             order by so.created_at desc, so.id desc
             limit least(greatest(coalesce(p_limit, 0), 0), 200)) x
      join public.accounts a on a.id = x.account_id
     order by x.created_at desc, x.id desc;
end
$$;
--> statement-breakpoint
revoke execute on function app.order_view_without_prices(
    text, smallint, text, boolean, uuid[], text, timestamptz, uuid, integer)
  from public, readonly_reporter;
--> statement-breakpoint
grant execute on function app.order_view_without_prices(
    text, smallint, text, boolean, uuid[], text, timestamptz, uuid, integer)
  to app_user, app_reader;
--> statement-breakpoint
create function app.order_view_counts_without_prices(
    p_entity smallint, p_state text, p_held boolean, p_accounts uuid[], p_text text)
  returns table (attention integer, on_the_way integer, delivered integer, all_orders integer)
  language plpgsql stable security definer set search_path = '' as $$
#variable_conflict use_column
declare
  v_entities int[] := app.order_dispatcher_entities();
  v_pattern text := '%' || replace(replace(replace(p_text, '\', '\\'), '%', '\%'), '_', '\_') || '%';
begin
  return query
    select (count(*) filter (where x.wait is not null))::integer,
           (count(*) filter (where x.wait is null
                               and x.state in ('confirmed', 'partially_dispatched')))::integer,
           (count(*) filter (where x.state in ('dispatched', 'invoiced', 'closed')))::integer,
           (count(*))::integer
      from (select so.state,
                   case when so.state in ('draft', 'confirmed', 'partially_dispatched')
                        then app.order_wait(so.id, so.state, so.credit_held_at is not null) end as wait
              from public.sales_orders so
             where so.entity_id = any (v_entities)
               and (p_entity is null or so.entity_id = p_entity)
               and (p_state is null or so.state = p_state)
               and (p_held is not true or (so.state = 'draft' and so.credit_held_at is not null))
               and exists (select 1 from public.account_entities ae
                            where ae.account_id = so.account_id and ae.entity_id = so.entity_id)
               and (p_text is null
                    or so.account_id = any (p_accounts) or so.so_no ilike v_pattern)
            offset 0) x;
end
$$;
--> statement-breakpoint
revoke execute on function app.order_view_counts_without_prices(smallint, text, boolean, uuid[], text)
  from public, readonly_reporter;
--> statement-breakpoint
grant execute on function app.order_view_counts_without_prices(smallint, text, boolean, uuid[], text)
  to app_user, app_reader;
--> statement-breakpoint
-- What happened to one order, as readOrderHistory() tells it, without the reasons people typed: a
-- release's, a cancellation's or a return's could name a sum. A return shows to a reader of the
-- company's stock, as stock_returns_read has it.
create function app.order_history_without_prices(p_order uuid)
  returns table (what text, happened_at timestamptz, by_id uuid, number integer)
  language plpgsql stable security definer set search_path = '' as $$
#variable_conflict use_column
declare
  v_entities int[] := app.order_dispatcher_entities();
  v_returns boolean := app.has_perm('inventory.stock.read:entity');
begin
  return query
    with so as (select o.* from public.sales_orders o
                 where o.id = p_order and o.entity_id = any (v_entities)),
         sent as (select d.* from public.dispatches d join so on so.id = d.sales_order_id)
    select 'made', so.created_at, so.created_by, null::integer from so
    union all
    select 'held', so.credit_held_at, null, null from so
     where so.state = 'draft' and so.credit_held_at is not null
    union all
    select 'released', so.credit_released_at, so.credit_release_by, null from so
     where so.credit_released_at is not null
    union all
    select 'confirmed', so.confirmed_at, so.confirmed_by, null from so
     where so.confirmed_at is not null
    union all
    select 'cancelled', so.state_changed_at, null, null from so where so.state = 'cancelled'
    union all
    select 'sent', d.departed_at, null, d.dispatch_no from sent d where d.departed_at is not null
    union all
    select 'delivered', d.delivered_at, null, d.dispatch_no from sent d
     where d.delivered_at is not null
    union all
    select 'returned', r.received_at, null, r.return_no
      from public.stock_returns r join sent d on d.id = r.dispatch_id
     where v_returns and r.received_at is not null;
end
$$;
--> statement-breakpoint
revoke execute on function app.order_history_without_prices(uuid) from public, readonly_reporter;
--> statement-breakpoint
grant execute on function app.order_history_without_prices(uuid) to app_user, app_reader;
