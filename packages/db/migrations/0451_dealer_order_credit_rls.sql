-- What a dealer owes and may owe, for the person about to make the dealer's order.
--
-- A dealer's order over the limit, or past the credit days, is held when it is confirmed, and the
-- held order tells its maker the limit, what the dealer would owe and the unpaid invoice. The same
-- figures are now answered one step earlier, while the order is being made, and to the same people.
--
-- The rule stays in one place: app.dealer_credit_position()'s body moves, line for line, into a
-- helper that no request role may run, and the two definers that check their caller both call it.

-- 1. The figures, from the entries made by hand (0117) or from Tally's ledger (0326), unchanged.
--    Checks nothing: only the definers below run it, after their own checks.
create or replace function app.dealer_credit_figures(p_entity smallint, p_account uuid, p_exclude uuid)
  returns table (credit_limit numeric, credit_days integer, terms_at timestamptz,
                 outstanding numeric, oldest_unpaid_invoice_date date,
                 oldest_unpaid_invoice_no text, as_of date, confirmed_unpaid numeric)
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
         -- What the order still owes (app.recon_order_balance(), written out so it plans in).
         and case when exists (select 1 from public.payment_milestones m
                                where m.sales_order_id = so.id)
                  then exists (select 1 from public.payment_milestones m
                                where m.sales_order_id = so.id
                                  and m.state in ('pending', 'due', 'part_paid')
                                  and m.amount > m.paid_amount)
                  else so.grand_total > 0 end
    )
    select t.credit_limit, t.credit_days, t.created_at, v_owed, u.voucher_date,
           nullif(u.voucher_no, ''), v_ledger.as_of,
           (select coalesce(sum(so.grand_total), 0::numeric)
              from public.sales_orders so
             where so.entity_id = p_entity
               and so.account_id = p_account
               and so.state in ('confirmed', 'partially_dispatched', 'dispatched', 'invoiced')
               and (p_exclude is null or so.id <> p_exclude)
               and not exists (select 1 from public.reconciliation_links l
                                 join public.tally_vouchers v on v.id = l.tally_voucher_id
                                where l.sales_order_id = so.id and v.type = 'sales'
                                  and l.reverses_id is null
                                  and not exists (select 1 from public.reconciliation_links u
                                                   where u.reverses_id = l.id)))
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
revoke execute on function app.dealer_credit_figures(smallint, uuid, uuid)
  from public, app_user, app_reader, readonly_reporter;
--> statement-breakpoint

-- 2. The position as before: the same callers, the same answer.
create or replace function app.dealer_credit_position(p_entity smallint, p_account uuid, p_exclude uuid)
  returns table (credit_limit numeric, credit_days integer, terms_at timestamptz,
                 outstanding numeric, oldest_unpaid_invoice_date date,
                 oldest_unpaid_invoice_no text, as_of date, confirmed_unpaid numeric)
  language plpgsql stable security definer set search_path = '' as $$
begin
  if app.user_id() is null
     or not (p_entity = any (coalesce(app.entity_ids(), '{}'::int[]))) then
    raise exception 'the company is outside the request' using errcode = '42501';
  end if;
  if not app.has_perm('sales.credit.write:entity')
     and not (p_exclude is not null
              and exists (select 1 from public.sales_orders so
                           where so.id = p_exclude
                             and so.entity_id = p_entity
                             and so.account_id = p_account)
              and app.may_confirm_order(p_exclude)) then
    raise exception 'sales.credit.write or sales.order.confirm over the order is required'
      using errcode = '42501';
  end if;
  return query select * from app.dealer_credit_figures(p_entity, p_account, p_exclude);
end
$$;
--> statement-breakpoint
revoke execute on function app.dealer_credit_position(smallint, uuid, uuid) from public, readonly_reporter;
--> statement-breakpoint
grant execute on function app.dealer_credit_position(smallint, uuid, uuid) to app_user, app_reader;
--> statement-breakpoint

-- 3. The position of a dealer the caller may make an order for: a person, never an agent, the
--    system or a voice session, by the test the order's insert policy makes (sales.order.create
--    over the dealer's relationship in the company), who also reads the customer by the same
--    relationship. A dealer out of their reach, a customer who is no dealer and one who does not
--    exist all give no row, so the answer never tells one from another.
create or replace function app.dealer_order_credit(p_entity smallint, p_account uuid)
  returns table (credit_limit numeric, credit_days integer, outstanding numeric,
                 confirmed_unpaid numeric, oldest_unpaid_invoice_date date,
                 oldest_unpaid_invoice_no text)
  language plpgsql stable security definer set search_path = '' as $$
begin
  if app.user_id() is null
     or app.request_is_person() is not true
     or not app.has_perm('sales.order.create:own')
     or not app.has_perm('crm.account.read:own') then
    raise exception 'a person with sales.order.create is required' using errcode = '42501';
  end if;
  if not (p_entity = any (coalesce(app.entity_ids(), '{}'::int[]))) then
    raise exception 'the company is outside the request' using errcode = '42501';
  end if;
  return query
    select f.credit_limit, f.credit_days, f.outstanding, f.confirmed_unpaid,
           f.oldest_unpaid_invoice_date, f.oldest_unpaid_invoice_no
      from public.account_entities ae
      join public.accounts a on a.id = ae.account_id
      cross join lateral app.dealer_credit_figures(p_entity, p_account, null) f
     where ae.account_id = p_account and ae.entity_id = p_entity
       and a.type = 'dealer' and a.archived_at is null
       and app.scope_ok('sales.order.create', ae.owner_id, ae.team_id)
       and app.scope_ok('crm.account.read', ae.owner_id, ae.team_id);
end
$$;
--> statement-breakpoint
revoke execute on function app.dealer_order_credit(smallint, uuid) from public, readonly_reporter;
--> statement-breakpoint
grant execute on function app.dealer_order_credit(smallint, uuid) to app_user, app_reader;
