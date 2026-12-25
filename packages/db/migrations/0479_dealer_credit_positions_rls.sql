-- How many dealers stand at once: the figures of app.dealer_credit_position() for every dealer of
-- the companies asked for, or for those named, in one statement.
--
-- The dealers' list and Accounts' home judge every dealer before they can order, filter or count
-- them. Asked one dealer at a time, each dealer read the company's Tally vouchers again, so two
-- thousand dealers took longer than a request may. Each step below is the one-dealer function's
-- own, over all the dealers together; app.dealer_credit_position() stays as it is and a test holds
-- the two to the same answer, dealer by dealer.

-- The caller is checked as the one-dealer function checks who asks without an order: the companies
-- are of the request, and sales.credit.write is held for the company. No order is left out.
-- `p_accounts` null means every dealer. from_tally says whose figure is Tally's, as
-- app.dealer_outstanding_from_tally() answers.
create or replace function app.dealer_credit_positions(p_entities int[], p_accounts uuid[])
  returns table (entity_id smallint, account_id uuid, credit_limit numeric, credit_days integer,
                 terms_at timestamptz, outstanding numeric, oldest_unpaid_invoice_date date,
                 oldest_unpaid_invoice_no text, as_of date, confirmed_unpaid numeric,
                 from_tally boolean)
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
             v.voucher_date, v.voucher_no
        from ledger l
        join public.sales_orders so on so.entity_id = l.entity_id and so.account_id = l.id
        join public.reconciliation_links r on r.sales_order_id = so.id and r.reverses_id is null
        join public.tally_vouchers v on v.id = r.tally_voucher_id and v.type = 'sales'
       where not exists (select 1 from public.reconciliation_links u where u.reverses_id = r.id)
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
      -- The confirmed orders not yet in that figure: with no sale of Tally's linked to them, or
      -- confirmed after the figure was entered or its day.
      select f.entity_id, f.id, sum(so.grand_total) as total
        from figure f
        join public.sales_orders so on so.entity_id = f.entity_id and so.account_id = f.id
       where so.state in ('confirmed', 'partially_dispatched', 'dispatched', 'invoiced')
         and case when f.from_tally
                  then not exists (select 1 from linked k where k.order_id = so.id)
                  else f.as_of is null
                       or so.confirmed_at > f.entered_at
                       or (so.confirmed_at at time zone 'Asia/Kolkata')::date > f.as_of end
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
--> statement-breakpoint
revoke execute on function app.dealer_credit_positions(int[], uuid[]) from public, readonly_reporter;
--> statement-breakpoint
grant execute on function app.dealer_credit_positions(int[], uuid[]) to app_user, app_reader;
