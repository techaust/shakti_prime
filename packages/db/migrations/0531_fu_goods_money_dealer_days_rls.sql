-- A dealer pays by their own days, and an Executive may let goods go before they are paid
-- (docs/runs/phase7/fu-goods-and-money.md, point 1). Who a payment plan is for is answered once, by
-- the kind of customer the order was made for: the plan and the dispatch gate both ask it.

-- 1. app.order_terms(order): the line of business whose published terms the order follows, those
--    terms, and for a dealer's order with none published the dealer's own credit days. An order of
--    any other customer without a lead has no line, and follows the standard terms. For the definers
--    of this file alone.
create function app.order_terms(p_order uuid)
  returns table (segment text, template_id uuid, version integer, steps jsonb, on_credit boolean,
                 credit_days integer)
  language sql stable security definer set search_path = '' as $$
  select x.segment, t.id, t.version, t.steps_json, x.dealer and t.id is null,
         case when x.dealer and t.id is null
              then (select d.credit_days from public.dealer_terms d
                     where d.account_id = x.account_id and d.entity_id = x.entity_id
                     order by d.created_at desc, d.id desc
                     limit 1) end
    from (select so.entity_id, so.account_id, so.account_type = 'dealer' as dealer,
                 case when so.account_type = 'dealer' then 'dealer_wholesale'
                      else (select p.segment from public.opportunities o
                              join public.pipelines p on p.id = o.pipeline_id
                             where o.id = so.opportunity_id) end as segment
            from public.sales_orders so where so.id = p_order) x
    left join lateral (select m.id, m.version, m.steps_json
                         from public.payment_milestone_templates m
                        where m.entity_id = x.entity_id and m.segment = x.segment
                        order by m.version desc
                        limit 1) t on true
$$;
--> statement-breakpoint
revoke execute on function app.order_terms(uuid)
  from public, app_user, app_reader, readonly_reporter;
--> statement-breakpoint
-- 2. app.order_milestone_facts(): what a plan is made from, as 0264 §4, by the terms above.
create or replace function app.order_milestone_facts(p_order uuid)
  returns jsonb
  language plpgsql stable security definer set search_path = '' as $$
declare
  v_order record;
  v_terms record;
begin
  if app.user_id() is null
     or not (app.has_perm('finance.milestones.process:all')
             or app.has_perm('finance.payment.write:entity')) then
    raise exception 'finance.milestones.process or finance.payment.write is required'
      using errcode = '42501';
  end if;
  select so.id, so.entity_id, so.state, so.grand_total, so.confirmed_at
    into v_order
    from public.sales_orders so
   where so.id = p_order and so.entity_id = any (coalesce(app.entity_ids(), '{}'::int[]));
  if not found then
    return null;
  end if;
  select * into v_terms from app.order_terms(p_order);
  return pg_catalog.jsonb_build_object(
    'orderId', v_order.id,
    'entityId', v_order.entity_id,
    'state', v_order.state,
    'grandTotal', v_order.grand_total::numeric(14, 2)::text,
    'segment', v_terms.segment,
    'onCredit', v_terms.on_credit,
    'creditDays', v_terms.credit_days,
    'confirmedOn', (v_order.confirmed_at at time zone 'Asia/Kolkata')::date::text,
    'planned', exists (select 1 from public.payment_milestones m
                        where m.sales_order_id = v_order.id),
    'template', case when v_terms.template_id is null then null
                     else pg_catalog.jsonb_build_object('id', v_terms.template_id,
                                                        'version', v_terms.version,
                                                        'steps', v_terms.steps) end);
end
$$;
--> statement-breakpoint
-- 3. app.record_order_milestones(): as 0264, and a dealer's own plan held to the dealer's days.
create or replace function app.record_order_milestones(p_order uuid, p_template uuid, p_rows jsonb)
  returns integer
  language plpgsql volatile security definer set search_path = '' as $$
declare
  v_facts jsonb := app.order_milestone_facts(p_order);
  v_steps jsonb;
  v_sum numeric(14, 2);
  v_count integer;
begin
  if v_facts is null then
    raise exception 'the order is not one of the request' using errcode = '42501';
  end if;
  if v_facts ->> 'state' not in ('confirmed', 'partially_dispatched', 'dispatched', 'invoiced') then
    raise exception 'milestones are planned for a confirmed order' using errcode = 'check_violation';
  end if;
  if (v_facts -> 'template' ->> 'id') is distinct from p_template::text then
    raise exception 'milestones are planned from the current terms' using errcode = 'check_violation';
  end if;
  if pg_catalog.jsonb_typeof(p_rows) is distinct from 'array'
     or pg_catalog.jsonb_array_length(p_rows) not between 1 and 10 then
    raise exception 'one to ten milestones' using errcode = 'check_violation';
  end if;
  v_steps := v_facts -> 'template' -> 'steps';
  -- Each row is its step of the terms, in order: key, label, share, due rule and loan gate.
  if v_steps is not null and exists (
       select 1
         from pg_catalog.jsonb_array_elements(p_rows) with ordinality r(v, i)
         full join pg_catalog.jsonb_array_elements(v_steps) with ordinality s(v, i) using (i)
        where r.v is null or s.v is null
           or (r.v ->> 'key') is distinct from (s.v ->> 'key')
           or (r.v ->> 'label') is distinct from (s.v ->> 'label')
           or (r.v ->> 'percent')::numeric is distinct from (s.v ->> 'percent')::numeric
           or (s.v ->> 'amount' is not null
               and (r.v ->> 'amount')::numeric is distinct from (s.v ->> 'amount')::numeric)
           or (r.v ->> 'dueRule') is distinct from (s.v ->> 'dueRule')
           or (r.v ->> 'dueDays')::int is distinct from (s.v ->> 'dueDays')::int
           or (r.v ->> 'loanGate') is distinct from (s.v ->> 'loanGate')) then
    raise exception 'milestones are planned from the current terms' using errcode = 'check_violation';
  end if;
  -- A dealer's own order on credit is one payment, their days after the invoice.
  if (v_facts ->> 'onCredit')::boolean
     and (pg_catalog.jsonb_array_length(p_rows) <> 1
          or v_facts ->> 'creditDays' is null
          or (p_rows -> 0 ->> 'dueRule') is distinct from 'days_after_invoice'
          or (p_rows -> 0 ->> 'dueDays')::int is distinct from (v_facts ->> 'creditDays')::int
          or (p_rows -> 0 ->> 'loanGate') is distinct from 'none') then
    raise exception 'a dealer on credit pays by their own days' using errcode = 'check_violation';
  end if;
  select coalesce(sum((r.v ->> 'amount')::numeric(14, 2)), 0) into v_sum
    from pg_catalog.jsonb_array_elements(p_rows) r(v);
  if v_sum <> (v_facts ->> 'grandTotal')::numeric(14, 2) then
    raise exception 'the milestones add up to the order total' using errcode = 'check_violation';
  end if;
  insert into public.payment_milestones
    (id, entity_id, sales_order_id, template_id, seq, key, label, percent, amount, due_rule,
     due_days, loan_gate, state, due_on, created_by)
  select (r.v ->> 'id')::uuid, (v_facts ->> 'entityId')::smallint, p_order, p_template,
         r.i::smallint, r.v ->> 'key', r.v ->> 'label', (r.v ->> 'percent')::numeric(5, 2),
         (r.v ->> 'amount')::numeric(14, 2), r.v ->> 'dueRule', (r.v ->> 'dueDays')::smallint,
         r.v ->> 'loanGate', r.v ->> 'state', (r.v ->> 'dueOn')::date, app.user_id()
    from pg_catalog.jsonb_array_elements(p_rows) with ordinality r(v, i)
   where r.v ->> 'state' in ('pending', 'due');
  get diagnostics v_count = row_count;
  if v_count <> pg_catalog.jsonb_array_length(p_rows) then
    raise exception 'a milestone is planned pending or due' using errcode = 'check_violation';
  end if;
  -- A plan that failed before is no longer the order's state.
  update public.sales_orders so
     set payment_plan_failure = null, payment_plan_failed_at = null
   where so.id = p_order and so.payment_plan_failure is not null;
  return v_count;
end
$$;
--> statement-breakpoint
-- 4. A dealer with no credit days cannot be planned: kept on the order, as the other reasons are.
create or replace function app.record_order_milestone_failure(p_order uuid, p_reason text)
  returns boolean
  language plpgsql volatile security definer set search_path = '' as $$
declare
  v_done uuid;
begin
  if app.user_id() is null or not app.has_perm('finance.milestones.process:all') then
    raise exception 'finance.milestones.process is required' using errcode = '42501';
  end if;
  if p_reason not in ('milestone_amounts_exceed_total', 'forbidden', 'dealer_days_missing') then
    raise exception 'an unknown reason' using errcode = 'check_violation';
  end if;
  update public.sales_orders so
     set payment_plan_failure = p_reason,
         payment_plan_failed_at = now()
   where so.id = p_order
     and so.entity_id = any (coalesce(app.entity_ids(), '{}'::int[]))
     and so.state in ('confirmed', 'partially_dispatched', 'dispatched', 'invoiced')
     and not exists (select 1 from public.payment_milestones m where m.sales_order_id = so.id)
  returning so.id into v_done;
  return v_done is not null;
end
$$;
--> statement-breakpoint
-- 5. app.order_payment_gate_now(): the dispatch gate's own answer. A payment let go holds nothing,
--    and a dealer on credit is not waited for, once their days are known.
create or replace function app.order_payment_gate_now(p_order uuid)
  returns text
  language plpgsql stable security definer set search_path = '' as $$
declare
  v_order record;
  v_terms record;
begin
  select so.state, so.payment_plan_failure into v_order
    from public.sales_orders so
   where so.id = p_order;
  if not found then
    return null;
  end if;
  if exists (select 1 from public.payment_milestones m
              where m.sales_order_id = p_order
                and m.due_rule = 'before_dispatch'
                and m.let_go_at is null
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
  select * into v_terms from app.order_terms(p_order);
  if v_terms.on_credit then
    return case when v_terms.credit_days is null then 'open' else 'clear' end;
  end if;
  if v_terms.steps is null
     or exists (select 1 from pg_catalog.jsonb_array_elements(v_terms.steps) s(v)
                 where s.v ->> 'dueRule' = 'before_dispatch') then
    return 'open';
  end if;
  return 'clear';
end
$$;
--> statement-breakpoint
-- 6. app.order_payments_lock(order): the order's row, held before any of its payments by whoever
--    changes one, so that a match, a waiver, a payment let go, a cancellation and the platform's
--    follower come one after the other and never wait for each other. False for an order that is not
--    one of the request.
create function app.order_payments_lock(p_order uuid) returns boolean
  language plpgsql volatile security definer set search_path = '' as $$
begin
  if app.user_id() is null or not app.has_perm('finance.payment.write:entity') then
    raise exception 'finance.payment.write is required' using errcode = '42501';
  end if;
  perform 1 from public.sales_orders so
   where so.id = p_order and so.entity_id = any (coalesce(app.entity_ids(), '{}'::int[]))
     for update;
  return found;
end
$$;
--> statement-breakpoint
revoke execute on function app.order_payments_lock(uuid) from public, app_reader, readonly_reporter;
--> statement-breakpoint
grant execute on function app.order_payments_lock(uuid) to app_user;
--> statement-breakpoint
-- 7. app.payment_let_go(payment, reason): an Executive in person lets the goods go before a payment
--    the dispatch waits for. What is owed stays owed, due from that day where it had no day yet.
create function app.payment_let_go(p_payment uuid, p_reason text) returns date
  language plpgsql volatile security definer set search_path = '' as $$
declare
  v_order uuid;
  v_due date;
begin
  if app.request_is_person() is not true or not app.has_perm('finance.payment.write:all') then
    raise exception 'a person with finance.payment.write over the whole company is required'
      using errcode = '42501';
  end if;
  select m.sales_order_id into v_order from public.payment_milestones m
   where m.id = p_payment and m.entity_id = any (coalesce(app.entity_ids(), '{}'::int[]));
  if v_order is null or not app.order_payments_lock(v_order) then
    raise exception 'the payment is not one of the request' using errcode = '42501';
  end if;
  update public.payment_milestones m
     set let_go_at = pg_catalog.now(), let_go_by = app.user_id(), let_go_reason = p_reason,
         due_on = coalesce(m.due_on, (pg_catalog.now() at time zone 'Asia/Kolkata')::date),
         state = case when m.state = 'pending' then 'due' else m.state end,
         updated_by = app.user_id()
   where m.id = p_payment and m.due_rule = 'before_dispatch' and m.let_go_at is null
     and m.state in ('pending', 'due', 'part_paid')
  returning m.due_on into v_due;
  if v_due is null then
    raise exception 'the dispatch does not wait for this payment' using errcode = 'check_violation';
  end if;
  return v_due;
end
$$;
--> statement-breakpoint
revoke execute on function app.payment_let_go(uuid, text) from public, app_reader, readonly_reporter;
--> statement-breakpoint
grant execute on function app.payment_let_go(uuid, text) to app_user;
--> statement-breakpoint
-- 8. A dealer's dues: an order counts beside Tally's balance for what is not invoiced yet, and no
--    longer drops out whole at its first invoice; and the oldest unpaid invoice is one whose own share
--    is unpaid. The two places say the same, held to each other by their test.
create or replace function app.dealer_credit_figures(p_entity smallint, p_account uuid, p_exclude uuid)
  returns TABLE(credit_limit numeric, credit_days integer, terms_at timestamp with time zone, outstanding numeric, oldest_unpaid_invoice_date date, oldest_unpaid_invoice_no text, as_of date, confirmed_unpaid numeric)
  language plpgsql stable set search_path = '' as $$
declare
  v_as_of date;
  v_entered timestamptz;
  v_ledger record;
  v_owed numeric;
begin
  select * into v_ledger from app.dealer_tally_ledger(p_entity, p_account);
  if not found then
    -- No synced company, or no ledger of the dealer in Tally: the figure entered by hand, as 0117.
    select d.as_of, d.created_at into v_as_of, v_entered
      from public.dealer_outstanding d
     where d.account_id = p_account and d.entity_id = p_entity
     order by d.as_of desc, d.created_at desc
     limit 1;
    return query
      select t.credit_limit, t.credit_days, t.created_at,
             coalesce(d.outstanding, 0::numeric), d.oldest_unpaid_invoice_date,
             d.oldest_unpaid_invoice_no, d.as_of,
             (select coalesce(sum(so.grand_total), 0::numeric)
                from public.sales_orders so
               where so.entity_id = p_entity
                 and so.account_id = p_account
                 and so.state in ('confirmed', 'partially_dispatched', 'dispatched', 'invoiced')
                 and (p_exclude is null or so.id <> p_exclude)
                 and (v_as_of is null
                      or so.confirmed_at > v_entered
                      or (so.confirmed_at at time zone 'Asia/Kolkata')::date > v_as_of))
        from (select 1) one
        left join lateral (select dt.credit_limit, dt.credit_days, dt.created_at
                             from public.dealer_terms dt
                            where dt.account_id = p_account and dt.entity_id = p_entity
                            order by dt.created_at desc, dt.id desc
                            limit 1) t on true
        left join lateral (select x.outstanding, x.oldest_unpaid_invoice_date,
                                  x.oldest_unpaid_invoice_no, x.as_of
                             from public.dealer_outstanding x
                            where x.account_id = p_account and x.entity_id = p_entity
                            order by x.as_of desc, x.created_at desc
                            limit 1) d on true;
    return;
  end if;
  v_owed := greatest(-coalesce(v_ledger.closing_balance, 0), 0::numeric);
  return query
    with tally_sales as (
      -- The dealer's live sales in that Tally company, newest first, with what they add up to.
      select v.voucher_date, v.voucher_no, v.amount,
             sum(v.amount) over (order by v.voucher_date desc, v.voucher_no desc, v.id desc
                                 rows unbounded preceding) as running
        from public.tally_vouchers v
       where v.entity_id = p_entity and v.tally_company = v_ledger.tally_company
         and v.type = 'sales' and v.state not in ('tombstoned', 'reversed')
         and not v.is_cancelled and not v.is_optional
         and ((v_ledger.ledger_gstin is not null and v.party_gstin = v_ledger.ledger_gstin)
              or (v_ledger.ledger_gstin is null
                  and pg_catalog.lower(pg_catalog.btrim(v.party_name))
                      = pg_catalog.lower(pg_catalog.btrim(v_ledger.ledger_name))))
    ), unpaid as (
      -- The sales the balance still covers: each whose newer sales add up to less than it.
      select s.voucher_date, s.voucher_no from tally_sales s
       where v_owed > 0 and s.running - s.amount < v_owed
      union all
      -- The oldest Tally sale linked to an order of the dealer still owing money.
      select v.voucher_date, v.voucher_no
        from public.reconciliation_links l
        join public.tally_vouchers v on v.id = l.tally_voucher_id
        join public.sales_orders so on so.id = l.sales_order_id
       where so.entity_id = p_entity and so.account_id = p_account
         and v.type = 'sales' and l.reverses_id is null
         and not exists (select 1 from public.reconciliation_links u where u.reverses_id = l.id)
         -- What the order still owes, of a payment after the invoice only this invoice's own share.
         and case when exists (select 1 from public.payment_milestones m
                                where m.sales_order_id = so.id)
                  then exists (select 1 from public.payment_milestones m
                                where m.sales_order_id = so.id
                                  and (m.due_rule <> 'days_after_invoice' or m.invoice_link_id = l.id)
                                  and m.state in ('pending', 'due', 'part_paid')
                                  and m.amount > m.paid_amount)
                  else so.grand_total > 0 end
    )
    select t.credit_limit, t.credit_days, t.created_at, v_owed, u.voucher_date,
           nullif(u.voucher_no, ''), v_ledger.as_of,
           -- Of each order what is not invoiced yet: Tally's balance holds the rest.
           (select coalesce(sum(greatest(so.grand_total - coalesce(s.invoiced, 0), 0)), 0::numeric)
              from public.sales_orders so
              left join lateral (select sum(v.amount) as invoiced
                                   from public.reconciliation_links l
                                   join public.tally_vouchers v on v.id = l.tally_voucher_id
                                  where l.sales_order_id = so.id and v.type = 'sales'
                                    and l.reverses_id is null
                                    and not exists (select 1 from public.reconciliation_links u
                                                     where u.reverses_id = l.id)) s on true
             where so.entity_id = p_entity
               and so.account_id = p_account
               and so.state in ('confirmed', 'partially_dispatched', 'dispatched', 'invoiced')
               and (p_exclude is null or so.id <> p_exclude))
      from (select 1) one
      left join lateral (select dt.credit_limit, dt.credit_days, dt.created_at
                           from public.dealer_terms dt
                          where dt.account_id = p_account and dt.entity_id = p_entity
                          order by dt.created_at desc, dt.id desc
                          limit 1) t on true
      left join lateral (select x.voucher_date, x.voucher_no from unpaid x
                          order by x.voucher_date, x.voucher_no
                          limit 1) u on true;
end
$$;
--> statement-breakpoint
create or replace function app.dealer_credit_positions(p_entities integer[], p_accounts uuid[])
  returns TABLE(entity_id smallint, account_id uuid, credit_limit numeric, credit_days integer, terms_at timestamp with time zone, outstanding numeric, oldest_unpaid_invoice_date date, oldest_unpaid_invoice_no text, as_of date, confirmed_unpaid numeric, from_tally boolean)
  language plpgsql stable security definer set search_path = '' as $$
#variable_conflict use_column
begin
  if app.user_id() is null
     or (p_entities <@ coalesce(app.entity_ids(), '{}'::int[])) is not true then
    raise exception 'the company is outside the request' using errcode = '42501';
  end if;
  if app.has_perm('sales.credit.write:entity') is not true then
    raise exception 'sales.credit.write is required' using errcode = '42501';
  end if;
  return query
    with dealer as materialized (
      select ae.entity_id, a.id, a.gstin,
             pg_catalog.lower(pg_catalog.btrim(a.name)) as name
        from public.account_entities ae
        join public.accounts a on a.id = ae.account_id
       where ae.entity_id = any (p_entities)
         and a.type = 'dealer' and a.archived_at is null
         and (p_accounts is null or a.id = any (p_accounts))
    ), books as materialized (
      -- app.dealer_tally_ledger(): the ledgers of a synced company that are the dealer's, by GSTIN,
      -- else by name where no ledger of the company has the dealer's GSTIN.
      select l.entity_id, l.tally_company, l.closing_balance, l.as_of, l.gstin, l.name,
             pg_catalog.lower(pg_catalog.btrim(l.name)) as name_key
        from public.tally_ledgers l
       where l.entity_id in (select e.id from pg_catalog.unnest(p_entities) as e(id)
                              where app.tally_company_synced(e.id::smallint))
    ), matched as (
      select d.entity_id, d.id, b.tally_company, b.closing_balance, b.as_of, b.gstin, b.name
        from dealer d
        join books b on b.entity_id = d.entity_id and b.gstin = d.gstin
      union all
      select d.entity_id, d.id, b.tally_company, b.closing_balance, b.as_of, b.gstin, b.name
        from dealer d
        join books b on b.entity_id = d.entity_id and b.name_key = d.name and b.gstin is null
       where not exists (select 1 from books g
                          where g.entity_id = d.entity_id and g.gstin = d.gstin)
    ), newest as (
      select distinct on (m.entity_id, m.id) m.entity_id, m.id, m.tally_company
        from matched m
       order by m.entity_id, m.id, m.as_of desc, m.tally_company
    ), ledger as materialized (
      select n.entity_id, n.id, n.tally_company, max(m.as_of) as as_of, max(m.gstin) as gstin,
             pg_catalog.lower(pg_catalog.btrim(min(m.name))) as name_key,
             greatest(-coalesce(sum(m.closing_balance), 0), 0::numeric) as owed
        from newest n
        join matched m on m.entity_id = n.entity_id and m.id = n.id
                      and m.tally_company = n.tally_company
       group by n.entity_id, n.id, n.tally_company
    ), sale as materialized (
      -- The live sales of the companies asked for.
      select v.id, v.entity_id, v.tally_company, v.voucher_date, v.voucher_no, v.amount,
             v.party_gstin, pg_catalog.lower(pg_catalog.btrim(v.party_name)) as party_key
        from public.tally_vouchers v
       where v.entity_id = any (p_entities)
         and v.type = 'sales' and v.state not in ('tombstoned', 'reversed')
         and not v.is_cancelled and not v.is_optional
    ), theirs as (
      select l.entity_id, l.id as account_id, l.owed, s.id, s.voucher_date, s.voucher_no, s.amount
        from ledger l
        join sale s on s.entity_id = l.entity_id and s.tally_company = l.tally_company
                   and s.party_gstin = l.gstin
       where l.owed > 0
      union all
      select l.entity_id, l.id, l.owed, s.id, s.voucher_date, s.voucher_no, s.amount
        from ledger l
        join sale s on s.entity_id = l.entity_id and s.tally_company = l.tally_company
                   and s.party_key = l.name_key
       where l.owed > 0 and l.gstin is null
    ), running as (
      -- Newest first, with what each dealer's sales add up to.
      select t.*, sum(t.amount) over (partition by t.entity_id, t.account_id
                                      order by t.voucher_date desc, t.voucher_no desc, t.id desc
                                      rows unbounded preceding) as total
        from theirs t
    ), linked as materialized (
      -- The live links of a Tally sale to an order of a dealer with a ledger.
      select so.entity_id, so.account_id, so.id as order_id, so.grand_total,
             r.id as link_id, v.voucher_date, v.voucher_no, v.amount
        from ledger l
        join public.sales_orders so on so.entity_id = l.entity_id and so.account_id = l.id
        join public.reconciliation_links r on r.sales_order_id = so.id and r.reverses_id is null
        join public.tally_vouchers v on v.id = r.tally_voucher_id and v.type = 'sales'
       where not exists (select 1 from public.reconciliation_links u where u.reverses_id = r.id)
    ), invoiced as materialized (
      select k.order_id, sum(k.amount) as total from linked k group by k.order_id
    ), unpaid as (
      -- The sales the balance still covers: each whose newer sales add up to less than it.
      select r.entity_id, r.account_id, r.voucher_date, r.voucher_no
        from running r
       where r.total - r.amount < r.owed
      union all
      -- The Tally sales linked to an order of the dealer still owing money.
      select k.entity_id, k.account_id, k.voucher_date, k.voucher_no
        from linked k
       where case when exists (select 1 from public.payment_milestones m
                                where m.sales_order_id = k.order_id)
                  then exists (select 1 from public.payment_milestones m
                                where m.sales_order_id = k.order_id
                                  and (m.due_rule <> 'days_after_invoice'
                                       or m.invoice_link_id = k.link_id)
                                  and m.state in ('pending', 'due', 'part_paid')
                                  and m.amount > m.paid_amount)
                  else k.grand_total > 0 end
    ), oldest as (
      select distinct on (u.entity_id, u.account_id)
             u.entity_id, u.account_id, u.voucher_date, u.voucher_no
        from unpaid u
       order by u.entity_id, u.account_id, u.voucher_date, u.voucher_no
    ), figure as materialized (
      -- Tally's figure where the dealer has a ledger, else the newest one entered by hand.
      select d.entity_id, d.id, l.id is not null as from_tally,
             case when l.id is not null then l.owed else coalesce(h.outstanding, 0::numeric) end as owed,
             case when l.id is not null then l.as_of else h.as_of end as as_of,
             h.created_at as entered_at, h.oldest_unpaid_invoice_date, h.oldest_unpaid_invoice_no
        from dealer d
        left join ledger l on l.entity_id = d.entity_id and l.id = d.id
        left join lateral (select x.outstanding, x.oldest_unpaid_invoice_date,
                                  x.oldest_unpaid_invoice_no, x.as_of, x.created_at
                             from public.dealer_outstanding x
                            where x.account_id = d.id and x.entity_id = d.entity_id
                            order by x.as_of desc, x.created_at desc
                            limit 1) h on true
    ), confirmed as (
      -- What of the confirmed orders is not yet in that figure: beside Tally's balance the part not
      -- invoiced, else those confirmed after the figure was entered or its day.
      select f.entity_id, f.id,
             sum(case when f.from_tally
                      then greatest(so.grand_total - coalesce(n.total, 0), 0)
                      else so.grand_total end) as total
        from figure f
        join public.sales_orders so on so.entity_id = f.entity_id and so.account_id = f.id
        left join invoiced n on n.order_id = so.id
       where so.state in ('confirmed', 'partially_dispatched', 'dispatched', 'invoiced')
         and (f.from_tally or f.as_of is null
              or so.confirmed_at > f.entered_at
              or (so.confirmed_at at time zone 'Asia/Kolkata')::date > f.as_of)
       group by f.entity_id, f.id
    )
    select f.entity_id, f.id, t.credit_limit, t.credit_days, t.created_at, f.owed,
           case when f.from_tally then o.voucher_date else f.oldest_unpaid_invoice_date end,
           case when f.from_tally then nullif(o.voucher_no, '') else f.oldest_unpaid_invoice_no end,
           f.as_of, coalesce(c.total, 0::numeric), f.from_tally
      from figure f
      left join oldest o on o.entity_id = f.entity_id and o.account_id = f.id
      left join confirmed c on c.entity_id = f.entity_id and c.id = f.id
      left join lateral (select dt.credit_limit, dt.credit_days, dt.created_at
                           from public.dealer_terms dt
                          where dt.account_id = f.id and dt.entity_id = f.entity_id
                          order by dt.created_at desc, dt.id desc
                          limit 1) t on true;
end
$$;
