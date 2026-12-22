-- The orders whose money a request reads, as a set the planner can see into, and one lock order
-- between a company's Tally match and its incentive close (docs/runs/phase7/fu-finance-speed.md).

-- 1. The orders a request reads the money of: exactly those app.order_finance_readable() (FN1)
--    answers true for, as rows. The function ran whole for each row of a read, about 26 µs a row,
--    and the planner cannot see into it. This view asks the caller's settings once per statement,
--    and the planner chooses, by the rows a read wants, between working the orders out once for the
--    whole statement (a hashed subplan) and finding each by its key (about 3 µs a row), so a read of
--    many rows is quick and a read of one order's money never works out every order.
--    It runs with its owner's rights, past the row security of the tables it joins, because
--    sales_orders is read with crm.lead.read and an order's money with finance.read alone; what it
--    shows is limited to the caller by the settings it reads, as the function's answer is:
--    - only orders of the request's companies, and nothing without a person;
--    - an order of a lead by the lead's owner and team, and a dealer's order without a lead by the
--      dealer's relationship in the order's company, and never one with neither;
--    - with finance.read for the company, the team or their own, each asked once. Whoever holds it
--      for the company reads every lead's order there, so their leads are never looked at.
--    It shows an order's id and nothing else, and security_barrier keeps a caller's own condition
--    from seeing the rows it leaves out. finance-readable-orders.test.ts holds it to the function.
create view app.finance_readable_orders with (security_barrier = true) as
  select so.id
    from public.sales_orders so
   where so.entity_id = any ((select app.entity_ids())::int[])
     and (select app.user_id()) is not null
     and case when so.opportunity_id is not null
              then (select app.has_perm('finance.read:entity'))
                   or exists (
                     select 1 from public.opportunities o
                      where o.id = so.opportunity_id
                        and (((select app.has_perm('finance.read:team'))
                              and o.team_id = (select app.team_id()))
                             or ((select app.has_perm('finance.read:own'))
                                 and o.owner_id = (select app.user_id()))))
              else exists (
                     select 1 from public.account_entities ae
                      where ae.account_id = so.account_id
                        and ae.entity_id = so.entity_id
                        and ((select app.has_perm('finance.read:entity'))
                             or ((select app.has_perm('finance.read:team'))
                                 and ae.team_id = (select app.team_id()))
                             or ((select app.has_perm('finance.read:own'))
                                 and ae.owner_id = (select app.user_id())))) end;
--> statement-breakpoint
revoke all on app.finance_readable_orders
  from public, app_user, app_reader, readonly_reporter, auth_service, outbox_publisher, webhook_receiver;
--> statement-breakpoint
grant select on app.finance_readable_orders to app_user, app_reader;
--> statement-breakpoint

-- 2. The read policies of an order's money ask the view, with the rows they had (FN1's milestones
--    and proformas, TC3's links and payments). app.order_finance_readable() stays for the reads of
--    one order (the dispatch's payment gate).
alter policy payment_milestones_read on payment_milestones using (
  entity_id = any ((select app.entity_ids())::int[])
  and exists (select 1 from app.finance_readable_orders r where r.id = payment_milestones.sales_order_id));
--> statement-breakpoint
alter policy proformas_read on proformas using (
  entity_id = any ((select app.entity_ids())::int[])
  and exists (select 1 from app.finance_readable_orders r where r.id = proformas.sales_order_id));
--> statement-breakpoint
alter policy reconciliation_links_read on reconciliation_links using (
  entity_id = any ((select app.entity_ids())::int[])
  and exists (select 1 from app.finance_readable_orders r where r.id = reconciliation_links.sales_order_id));
--> statement-breakpoint
alter policy payments_read on payments using (
  entity_id = any ((select app.entity_ids())::int[])
  and exists (select 1 from app.finance_readable_orders r where r.id = payments.sales_order_id));
--> statement-breakpoint

-- 3. The close takes the lock app.recon_waiting() (TC3) holds for the company's match, before it
--    locks any order: the match locks its orders voucher by voucher and the close in id order, so
--    the two at once (00:30 IST) could each wait for the other (40P01). In turn on this lock first,
--    neither holds an order the other waits for. HR3's latest definitions, each with this one line;
--    the close may call either first, and taking the lock again in one transaction changes nothing.
create or replace function app.incentive_orders_paid(p_entity smallint, p_orders uuid[])
  returns uuid[]
  language plpgsql volatile security definer set search_path = '' as $$
begin
  if app.incentive_caller(p_entity) <> 'platform' then
    raise exception 'the platform alone reads an order''s payment here' using errcode = '42501';
  end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtext('tc3.recon_waiting'), p_entity);
  perform app.incentive_lock_orders(p_orders);
  return coalesce((select pg_catalog.array_agg(so.id order by so.id)
                     from public.sales_orders so
                    where so.id = any (p_orders) and so.entity_id = p_entity
                      and app.incentive_order_paid(so.id)), '{}'::uuid[]);
end
$$;
--> statement-breakpoint
revoke execute on function app.incentive_orders_paid(smallint, uuid[])
  from public, app_reader, readonly_reporter;
--> statement-breakpoint
create or replace function app.incentive_close_record(p jsonb) returns boolean
  language plpgsql volatile security definer set search_path = '' as $$
declare
  v_entity smallint := (p ->> 'entityId')::smallint;
  v_month date := (p ->> 'month')::date;
  v_from timestamptz := v_month::timestamp at time zone 'Asia/Kolkata';
  v_to timestamptz := (v_month + interval '1 month')::timestamp at time zone 'Asia/Kolkata';
  v_rows jsonb := coalesce(p -> 'accruals', '[]'::jsonb);
  v_releases jsonb := coalesce(p -> 'releases', '[]'::jsonb);
  r jsonb;
  v_n integer;
begin
  if app.incentive_caller(v_entity) <> 'platform' then
    raise exception 'the platform alone closes a month' using errcode = '42501';
  end if;
  if extract(day from v_month) <> 1 or v_to > pg_catalog.now() then
    raise exception 'the month has not ended in India'
      using errcode = 'check_violation', constraint = 'incentive_month_open';
  end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtext('tc3.recon_waiting'), v_entity);
  insert into public.incentive_closes (id, entity_id, month, closed_by)
  values ((p ->> 'id')::uuid, v_entity, v_month, app.user_id())
  on conflict (entity_id, month) do nothing;
  get diagnostics v_n = row_count;
  if v_n = 0 then
    return false;
  end if;
  perform app.incentive_lock_orders(
    (select pg_catalog.array_agg((x ->> 'orderId')::uuid)
       from pg_catalog.jsonb_array_elements(v_rows) x
      where (x ->> 'orderId') is not null));
  insert into public.incentive_accruals
    (id, entity_id, seq, kind, state, outcome, user_id, rule_id, month, metric, target, actual,
     slab_pct, rate, measure, sales_order_id, amount, created_by)
  select (x ->> 'id')::uuid, v_entity, 0, 'accrue', 'accrued', x ->> 'outcome',
         (x ->> 'userId')::uuid, ru.id, v_month, ru.metric, (x ->> 'target')::numeric,
         (x ->> 'actual')::numeric, (x ->> 'slabPct')::numeric, (x ->> 'rate')::numeric,
         (x ->> 'measure')::numeric, (x ->> 'orderId')::uuid, (x ->> 'amount')::numeric,
         app.user_id()
    from pg_catalog.jsonb_array_elements(v_rows) x
    join public.incentive_rules ru
      on ru.id = (x ->> 'ruleId')::uuid and ru.entity_id = v_entity and not ru.archived
         and ru.id = (select r2.id from public.incentive_rules r2
                       where r2.entity_id = v_entity and r2.role_key = ru.role_key
                         and r2.metric = ru.metric and r2.effective_from <= v_month
                       order by r2.version desc limit 1)
   where exists (select 1 from public.user_entity_roles u
                   join public.roles ro on ro.id = u.role_id
                  where u.user_id = (x ->> 'userId')::uuid and u.entity_id = v_entity
                    and ro.key = ru.role_key)
     and ((x ->> 'orderId') is null
          or exists (select 1 from public.sales_orders so
                      where so.id = (x ->> 'orderId')::uuid and so.entity_id = v_entity
                        and so.confirmed_by = (x ->> 'userId')::uuid
                        and so.confirmed_at >= v_from and so.confirmed_at < v_to
                        and so.state <> 'cancelled'));
  get diagnostics v_n = row_count;
  if v_n <> pg_catalog.jsonb_array_length(v_rows) then
    raise exception 'an accrual names a rule, person or order outside the month''s close'
      using errcode = 'check_violation';
  end if;
  if (select coalesce(pg_catalog.array_agg(a.id order by a.id), '{}'::uuid[])
        from public.incentive_accruals a
        join public.incentive_rules ru on ru.id = a.rule_id
       where a.entity_id = v_entity and a.month = v_month and a.kind = 'accrue'
         and a.user_id is not null and a.outcome = 'earned' and ru.release_on = 'order_paid'
         and app.incentive_order_paid(a.sales_order_id))
     is distinct from
     (select coalesce(pg_catalog.array_agg(distinct (x ->> 'accrualId')::uuid
                                           order by (x ->> 'accrualId')::uuid), '{}'::uuid[])
        from pg_catalog.jsonb_array_elements(v_releases) x)
     or (select count(*) from pg_catalog.jsonb_array_elements(v_releases))
        <> (select count(distinct x ->> 'accrualId')
              from pg_catalog.jsonb_array_elements(v_releases) x) then
    raise exception 'the parts released at the close are those of orders their receipts paid'
      using errcode = '40001', constraint = 'incentive_accrual_moved';
  end if;
  for r in select * from pg_catalog.jsonb_array_elements(v_releases) loop
    perform app.incentive_insert_movement(
      pg_catalog.jsonb_build_object('id', r ->> 'id', 'accrualId', r ->> 'accrualId',
                                    'kind', 'release'), 'accrued');
  end loop;
  return true;
end
$$;
--> statement-breakpoint
revoke execute on function app.incentive_close_record(jsonb)
  from public, app_reader, readonly_reporter;
