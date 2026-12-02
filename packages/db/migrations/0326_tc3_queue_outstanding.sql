-- TC3 Reconciliation, the review queue and dealer outstanding (docs/03-roadmap-appendix/phase5.md
-- §7.1, question 11 (a)). Once a company's connector has synced, a dealer whose ledger Tally holds
-- takes its outstanding from Tally, not from the figure entered by hand: app.dealer_credit_position(),
-- the one place the exposure is worked out (S2, 0117), reads it, and the manual command is refused
-- for that dealer. A company without a connector, and a dealer whose ledger is not found in Tally,
-- keep the manual entry, so the credit check never reads nothing where Tally has no answer.

-- 1. The review queue reads each company's waiting vouchers newest first, and the linked ones by
--    when they were linked (reconciliation_links_entity_created_idx).
create index tally_vouchers_queue_idx on tally_vouchers (entity_id, voucher_date desc, id desc)
  where state in ('unlinked', 'tombstoned');
--> statement-breakpoint
create index tally_purchase_vouchers_queue_idx
  on tally_purchase_vouchers (entity_id, voucher_date desc, id desc)
  where state in ('unlinked', 'tombstoned');
--> statement-breakpoint
create index tally_vouchers_linked_idx on tally_vouchers (entity_id, state_changed_at desc, id desc)
  where state = 'linked';
--> statement-breakpoint

-- 2. A dealer's ledgers in Tally are found by the dealer's GSTIN, else by its name as Tally holds
--    it, in any case.
create index tally_ledgers_entity_gstin_idx on tally_ledgers (entity_id, gstin) where gstin is not null;
--> statement-breakpoint
create index tally_ledgers_entity_lower_name_idx
  on tally_ledgers (entity_id, pg_catalog.lower(pg_catalog.btrim(name)));
--> statement-breakpoint

-- 3. Whether a company of the request has synced from Tally: a batch of its connector was
--    accepted (its cursor moved past 0). Answered to anyone acting in the company; it says
--    nothing else.
create or replace function app.tally_company_synced(p_entity smallint) returns boolean
  language sql stable security definer set search_path = '' as $$
  select app.user_id() is not null
     and p_entity = any (coalesce(app.entity_ids(), '{}'::int[]))
     and exists (select 1 from public.tally_cursors c
                  where c.entity_id = p_entity and c.last_alter_id > 0)
$$;
--> statement-breakpoint
revoke execute on function app.tally_company_synced(smallint) from public, readonly_reporter;
--> statement-breakpoint
grant execute on function app.tally_company_synced(smallint) to app_user, app_reader;
--> statement-breakpoint

-- 4. A dealer's ledgers in a company's Tally books: the Sundry Debtors ledgers with the dealer's
--    GSTIN, else, for a dealer without one in Tally, the ledgers of the dealer's name (in any case)
--    that carry no GSTIN of their own, so a namesake with a GSTIN is never read; of those, the
--    ones in the Tally company holding the newest (each financial year's company carries the
--    last one's balance forward), summed. No row when the company has not synced or none is
--    found. For the definers only.
create or replace function app.dealer_tally_ledger(p_entity smallint, p_account uuid)
  returns table (tally_company text, closing_balance numeric, as_of date, ledger_gstin text,
                 ledger_name text)
  language sql stable security definer set search_path = '' as $$
  with dealer as (
    select a.gstin, pg_catalog.lower(pg_catalog.btrim(a.name)) as name
      from public.accounts a where a.id = p_account
  ), matched as (
    select l.tally_company, l.closing_balance, l.as_of, l.gstin, l.name
      from public.tally_ledgers l, dealer d
     where l.entity_id = p_entity and d.gstin is not null and l.gstin = d.gstin
    union all
    select l.tally_company, l.closing_balance, l.as_of, l.gstin, l.name
      from public.tally_ledgers l, dealer d
     where l.entity_id = p_entity and l.gstin is null
       and pg_catalog.lower(pg_catalog.btrim(l.name)) = d.name
       and not exists (select 1 from public.tally_ledgers g
                        where g.entity_id = p_entity and d.gstin is not null and g.gstin = d.gstin)
  ), newest as (
    select m.tally_company from matched m order by m.as_of desc, m.tally_company limit 1
  )
  select n.tally_company, sum(m.closing_balance), max(m.as_of), max(m.gstin), min(m.name)
    from newest n join matched m on m.tally_company = n.tally_company
   where app.tally_company_synced(p_entity)
   group by n.tally_company
$$;
--> statement-breakpoint
revoke execute on function app.dealer_tally_ledger(smallint, uuid) from public, app_user, readonly_reporter;
--> statement-breakpoint

-- 5. Whether a dealer's outstanding in a company comes from Tally (its ledger is found in a synced
--    company): for the dealer credit screen and the manual command, which is refused then.
create or replace function app.dealer_outstanding_from_tally(p_entity smallint, p_account uuid)
  returns boolean
  language sql stable security definer set search_path = '' as $$
  select app.user_id() is not null
     and p_entity = any (coalesce(app.entity_ids(), '{}'::int[]))
     and exists (select 1 from app.dealer_tally_ledger(p_entity, p_account))
$$;
--> statement-breakpoint
revoke execute on function app.dealer_outstanding_from_tally(smallint, uuid) from public, readonly_reporter;
--> statement-breakpoint
grant execute on function app.dealer_outstanding_from_tally(smallint, uuid) to app_user, app_reader;
--> statement-breakpoint

-- 6. A dealer's position in a company (as 0117), and, for a dealer whose ledger a synced company's
--    Tally holds (app.dealer_tally_ledger()):
--    - the outstanding is Tally's: the ledger's closing balance, a debit (negative, as Tally signs
--      it) being what the dealer owes, never below nothing, as of its date;
--    - the oldest unpaid invoice is the older of the oldest of the dealer's Tally sales the
--      balance still covers, newest first (payments settle the oldest invoices first; when the
--      sales do not cover it, as with a balance carried from before the books, the oldest sale),
--      and the oldest Tally sale linked to an order of the dealer that still owes money;
--    - the confirmed orders not yet in the figure are those with no sale linked yet.
--    Any other dealer keeps the figure entered by hand, as 0117.
create or replace function app.dealer_credit_position(p_entity smallint, p_account uuid, p_exclude uuid)
  returns table (credit_limit numeric, credit_days integer, terms_at timestamptz,
                 outstanding numeric, oldest_unpaid_invoice_date date,
                 oldest_unpaid_invoice_no text, as_of date, confirmed_unpaid numeric)
  language plpgsql stable security definer set search_path = '' as $$
declare
  v_as_of date;
  v_entered timestamptz;
  v_ledger record;
  v_owed numeric;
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
revoke execute on function app.dealer_credit_position(smallint, uuid, uuid) from public, readonly_reporter;
--> statement-breakpoint
grant execute on function app.dealer_credit_position(smallint, uuid, uuid) to app_user, app_reader;
