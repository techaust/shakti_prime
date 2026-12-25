-- An order's money follows its goods (docs/runs/phase7/fu-goods-and-money.md). One reading of an
-- order for whoever follows it, one writing of its payments, and the morning's list of the orders
-- whose day has come. They take the place of app.order_waiting_milestones(), app.milestones_fall_due()
-- and app.recon_milestones_fall_due(), each of which knew a part.

-- 1. app.recon_order(): what following an order needs, as 0325 §12, now with every moment its payments
--    may wait for: the day its first dispatch still standing got its challan, the day its project's
--    installation was done, and each sale of Tally's matched to it, with its day and sum; and of each
--    payment the invoice it asks for.
create or replace function app.recon_order(p_order uuid, p_lock boolean) returns jsonb
  language plpgsql volatile security definer set search_path = '' as $$
declare
  v_entity smallint;
begin
  select so.entity_id into v_entity from public.sales_orders so
   where so.id = p_order and so.entity_id = any (coalesce(app.entity_ids(), '{}'::int[]));
  if not found then
    return null;
  end if;
  perform app.recon_caller(v_entity);
  if p_lock then
    perform 1 from public.sales_orders so where so.id = p_order for update;
  end if;
  return (
    select pg_catalog.jsonb_build_object(
             'orderId', so.id, 'entityId', so.entity_id, 'accountId', so.account_id,
             'soNo', so.so_no, 'state', so.state,
             'grandTotal', so.grand_total::numeric(14, 2)::text,
             'confirmedOn', ((so.confirmed_at at time zone 'Asia/Kolkata')::date)::text,
             'readyOn', app.order_ready_on(so.id)::text,
             'installedOn', app.order_installed_on(so.id)::text,
             'sales', coalesce((
               select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
                        'linkId', x.link_id, 'date', x.voucher_date::text,
                        'amount', x.amount::numeric(14, 2)::text) order by x.voucher_date, x.link_id)
                 from app.order_sales(so.id) x), '[]'::jsonb),
             'milestones', coalesce((
               select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
                        'id', m.id, 'seq', m.seq, 'amount', m.amount::numeric(14, 2)::text,
                        'paidAmount', m.paid_amount::numeric(14, 2)::text, 'state', m.state,
                        'dueOn', m.due_on::text, 'dueRule', m.due_rule, 'dueDays', m.due_days,
                        'loanGate', m.loan_gate, 'splitFrom', m.split_from,
                        'invoiceLinkId', m.invoice_link_id, 'invoicedOn', m.invoiced_on::text)
                        order by m.seq)
                 from public.payment_milestones m where m.sales_order_id = so.id), '[]'::jsonb),
             'commission', (select pg_catalog.jsonb_build_object(
                                     'id', c.id, 'state', c.state,
                                     'released', c.released_at is not null)
                              from public.commission_accruals c
                             where c.sales_order_id = so.id))
      from public.sales_orders so where so.id = p_order);
end
$$;
--> statement-breakpoint
revoke execute on function app.recon_order(uuid, boolean) from public, readonly_reporter;
--> statement-breakpoint
grant execute on function app.recon_order(uuid, boolean) to app_user;
--> statement-breakpoint

-- 2. The three moments, for the definers of this file alone.
-- Goods that left without a challan the BOS made have left all the same: known from today.
create function app.order_ready_on(p_order uuid) returns date
  language sql stable security definer set search_path = '' as $$
  select coalesce(
    (select min((c.created_at at time zone 'Asia/Kolkata')::date)
       from public.dispatches d
       join public.delivery_challans c on c.dispatch_id = d.id
      where d.sales_order_id = p_order and d.state <> 'cancelled'),
    (select (pg_catalog.now() at time zone 'Asia/Kolkata')::date
       from public.sales_orders so
      where so.id = p_order
        and so.state in ('partially_dispatched', 'dispatched', 'invoiced', 'closed')))
$$;
--> statement-breakpoint
revoke execute on function app.order_ready_on(uuid)
  from public, app_user, app_reader, readonly_reporter;
--> statement-breakpoint
-- The step `install` of a standard project; of a subsidy's, whose steps keep no day of their own, the
-- day its application reached the stage it stands at past the installation.
create function app.order_installed_on(p_order uuid) returns date
  language sql stable security definer set search_path = '' as $$
  select min((x.at at time zone 'Asia/Kolkata')::date)
    from public.projects p
    cross join lateral (
      select s.done_at as at from public.project_milestones s
       where s.project_id = p.id and s.key = 'install' and s.state = 'done'
      union all
      select a.state_changed_at from public.subsidy_applications a
       where a.project_id = p.id
         and a.state in ('qc', 'net_metering', 'dbt_tracking', 'completed')) x
   where p.sales_order_id = p_order and p.state <> 'cancelled'
$$;
--> statement-breakpoint
revoke execute on function app.order_installed_on(uuid)
  from public, app_user, app_reader, readonly_reporter;
--> statement-breakpoint
create function app.order_sales(p_order uuid)
  returns table (link_id uuid, voucher_date date, amount numeric)
  language sql stable security definer set search_path = '' as $$
  select l.id, v.voucher_date, v.amount
    from public.reconciliation_links l
    join public.tally_vouchers v on v.id = l.tally_voucher_id
   where l.sales_order_id = p_order and v.type = 'sales' and l.reverses_id is null
     and not exists (select 1 from public.reconciliation_links u where u.reverses_id = l.id)
$$;
--> statement-breakpoint
revoke execute on function app.order_sales(uuid)
  from public, app_user, app_reader, readonly_reporter;
--> statement-breakpoint

-- 3. app.order_payments_follow(order, rows): an order's payments as followMilestones() leaves them
--    (p_rows [{id, isNew, seq, splitFrom, amount, state, dueOn, invoiceLinkId}]), for whoever
--    reconciles in the order's company. It works nothing out but holds the answer to what is true:
--    what is paid is never touched, a waived or cancelled payment is left alone, only a payment "so
--    many days after the invoice" is parted, each part asks for a sale matched to this order now, a
--    payment falls due only on a day its own rule has reached, and the payments add up to what they
--    did. Answers how many it wrote.
create function app.order_payments_follow(p_order uuid, p_rows jsonb) returns integer
  language plpgsql volatile security definer set search_path = '' as $$
declare
  so public.sales_orders;
  v_today date := (pg_catalog.now() at time zone 'Asia/Kolkata')::date;
  v_before numeric;
  v_after numeric;
  v_newest date;
  v_changed integer;
  v_added integer;
begin
  select * into so from public.sales_orders x
   where x.id = p_order and x.entity_id = any (coalesce(app.entity_ids(), '{}'::int[]))
     for update;
  if not found then
    raise exception 'the order is not one of the request' using errcode = '42501';
  end if;
  perform app.recon_caller(so.entity_id);
  if so.state in ('draft', 'cancelled') then
    raise exception 'the order has no payments to follow' using errcode = 'check_violation';
  end if;
  select coalesce(sum(m.amount), 0) into v_before
    from public.payment_milestones m where m.sales_order_id = p_order;
  if so.state in ('invoiced', 'closed') then
    select max(s.voucher_date) into v_newest from app.order_sales(p_order) s;
  end if;

  with r as (
    select (e.v ->> 'id')::uuid as id, (e.v ->> 'isNew')::boolean as is_new,
           (e.v ->> 'splitFrom')::uuid as split_from, (e.v ->> 'amount')::numeric(14, 2) as amount,
           e.v ->> 'state' as state, (e.v ->> 'dueOn')::date as due_on,
           (e.v ->> 'invoiceLinkId')::uuid as link_id
      from pg_catalog.jsonb_array_elements(coalesce(p_rows, '[]'::jsonb)) e(v)
  ), x as (
    select r.*, m.id as was_id, m.amount as was_amount, m.paid_amount, m.state as was_state,
           m.due_on as was_due_on, m.invoice_link_id as was_link_id, m.split_from as was_split_from,
           coalesce(m.due_rule, b.due_rule) as due_rule, coalesce(m.due_days, b.due_days) as due_days,
           b.id as base_id, b.split_from as base_split_from, s.voucher_date as invoiced_on
      from r
      left join public.payment_milestones m on m.id = r.id and m.sales_order_id = p_order
      left join public.payment_milestones b on b.id = r.split_from and b.sales_order_id = p_order
      left join app.order_sales(p_order) s on s.link_id = r.link_id
  )
  select count(*) into v_changed from x
   where -- one of the order's payments, or a part of one
         case when x.is_new
              then x.was_id is not null or x.base_id is null or x.base_split_from is not null
                   or x.amount <= 0 or x.link_id is null or x.state not in ('pending', 'due')
              else x.was_id is null or x.split_from is distinct from x.was_split_from end
      -- a payment closed for good stays as it is, and what is paid keeps its state
      or (not x.is_new and (x.was_state in ('waived', 'cancelled')
                            or x.state <> x.was_state
                               and not (x.was_state = 'pending' and x.state = 'due'
                                        or x.was_state = 'due' and x.state = 'pending'
                                        or x.was_state = 'part_paid' and x.state = 'paid')
                            or x.amount > x.was_amount or x.amount < x.paid_amount))
      -- only invoices part a payment, and only one after the invoice
      or ((x.is_new or x.amount <> x.was_amount or x.link_id is distinct from x.was_link_id)
          and x.due_rule <> 'days_after_invoice')
      -- an invoice is a sale matched to this order now; one let go of is so no more
      or (x.link_id is not null and x.invoiced_on is null)
      or (not x.is_new and x.was_link_id is not null and x.link_id is distinct from x.was_link_id
          and exists (select 1 from app.order_sales(p_order) s where s.link_id = x.was_link_id))
      -- a day is forgotten only with its invoice
      or (x.was_due_on is not null and x.due_on is distinct from x.was_due_on
          and not (x.was_link_id is not null and x.was_link_id is distinct from x.link_id))
      -- a payment falls due on a day its rule has reached
      or (x.due_on is not null and (x.is_new or x.due_on is distinct from x.was_due_on)
          and (x.due_on > v_today
               or x.due_on is distinct from case x.due_rule
                    when 'on_confirmation' then (so.confirmed_at at time zone 'Asia/Kolkata')::date
                    when 'before_dispatch' then app.order_ready_on(p_order)
                    when 'on_installation' then app.order_installed_on(p_order)
                    when 'days_after_invoice' then coalesce(x.invoiced_on, v_newest) + x.due_days
                  end));
  if v_changed > 0 then
    raise exception 'a payment does not follow its order that way' using errcode = 'check_violation';
  end if;

  update public.payment_milestones m
     set amount = (r ->> 'amount')::numeric(14, 2), state = r ->> 'state',
         due_on = (r ->> 'dueOn')::date, invoice_link_id = (r ->> 'invoiceLinkId')::uuid,
         invoiced_on = (select s.voucher_date from app.order_sales(p_order) s
                         where s.link_id = (r ->> 'invoiceLinkId')::uuid),
         updated_by = app.user_id()
    from pg_catalog.jsonb_array_elements(coalesce(p_rows, '[]'::jsonb)) r
   where not (r ->> 'isNew')::boolean and m.id = (r ->> 'id')::uuid and m.sales_order_id = p_order;
  get diagnostics v_changed = row_count;
  insert into public.payment_milestones
    (id, entity_id, sales_order_id, template_id, seq, key, label, percent, amount, due_rule,
     due_days, loan_gate, state, due_on, split_from, invoice_link_id, invoiced_on, created_by)
  select (r ->> 'id')::uuid, b.entity_id, p_order, b.template_id, (r ->> 'seq')::smallint,
         pg_catalog.left(b.key, 34) || '_i' || (r ->> 'seq'), b.label, null,
         (r ->> 'amount')::numeric(14, 2), b.due_rule, b.due_days, b.loan_gate, r ->> 'state',
         (r ->> 'dueOn')::date, b.id, s.link_id, s.voucher_date, app.user_id()
    from pg_catalog.jsonb_array_elements(coalesce(p_rows, '[]'::jsonb)) r
    join public.payment_milestones b on b.id = (r ->> 'splitFrom')::uuid and b.sales_order_id = p_order
    join app.order_sales(p_order) s on s.link_id = (r ->> 'invoiceLinkId')::uuid
   where (r ->> 'isNew')::boolean;
  get diagnostics v_added = row_count;

  select coalesce(sum(m.amount), 0) into v_after
    from public.payment_milestones m where m.sales_order_id = p_order;
  if v_after <> v_before then
    raise exception 'the payments add up to the order total' using errcode = 'check_violation';
  end if;
  return v_changed + v_added;
end
$$;
--> statement-breakpoint
revoke execute on function app.order_payments_follow(uuid, jsonb) from public, readonly_reporter;
--> statement-breakpoint
grant execute on function app.order_payments_follow(uuid, jsonb) to app_user;
--> statement-breakpoint

-- 4. app.orders_to_follow(entity, after, limit): the company's orders something may have come due on,
--    by id, for the platform's morning run: a payment without a day whose rule has reached one, a
--    delivered order with its sale matched, an invoiced one that owes nothing. The follower decides;
--    this only leaves out the orders nothing can have happened to. Ids alone, no sum and no customer.
create function app.orders_to_follow(p_entity smallint, p_after uuid, p_limit integer)
  returns setof uuid
  language plpgsql stable security definer set search_path = '' as $$
declare
  v_today date := (pg_catalog.now() at time zone 'Asia/Kolkata')::date;
begin
  if app.user_id() is null or not app.has_perm('finance.milestones.process:all') then
    raise exception 'finance.milestones.process is required' using errcode = '42501';
  end if;
  if not (p_entity = any (coalesce(app.entity_ids(), '{}'::int[]))) then
    raise exception 'the company is outside the request' using errcode = '42501';
  end if;
  if p_limit is null or p_limit not between 1 and 500 then
    raise exception 'a limit of 1 to 500 is required' using errcode = 'check_violation';
  end if;
  return query
    with waiting as (
      select distinct m.sales_order_id as id
        from public.payment_milestones m
        join public.sales_orders so on so.id = m.sales_order_id and so.entity_id = m.entity_id
       where m.entity_id = p_entity and m.due_on is null and m.state in ('pending', 'part_paid')
         and so.state not in ('draft', 'cancelled')
         and case m.due_rule
               when 'on_confirmation' then so.confirmed_at is not null
               when 'before_dispatch' then app.order_ready_on(so.id) is not null
               when 'on_installation' then app.order_installed_on(so.id) is not null
               when 'days_after_invoice' then
                 case when m.invoiced_on is not null then m.invoiced_on + m.due_days <= v_today
                      else exists (select 1 from app.order_sales(so.id) s
                                    where s.voucher_date + m.due_days <= v_today
                                       or not exists (select 1 from public.payment_milestones p
                                                       where p.invoice_link_id = s.link_id)) end
             end
    ), standing as (
      select so.id from public.sales_orders so
       where so.entity_id = p_entity
         and (so.state = 'dispatched' and exists (select 1 from app.order_sales(so.id))
              or so.state = 'invoiced' and app.recon_order_balance(so.id) = 0)
    )
    select u.id from (select w.id from waiting w union select s.id from standing s) u
     where p_after is null or u.id > p_after
     order by u.id
     limit p_limit;
end
$$;
--> statement-breakpoint
revoke execute on function app.orders_to_follow(smallint, uuid, integer) from public, readonly_reporter;
--> statement-breakpoint
grant execute on function app.orders_to_follow(smallint, uuid, integer) to app_user, app_reader;
--> statement-breakpoint

drop function app.order_waiting_milestones(uuid);
--> statement-breakpoint
drop function app.milestones_fall_due(uuid, uuid[], date);
--> statement-breakpoint
drop function app.recon_milestones_fall_due(uuid, jsonb);
