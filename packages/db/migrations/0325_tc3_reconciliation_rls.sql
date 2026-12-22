-- TC3 Reconciliation (docs/03-roadmap-appendix/phase5.md §5, §7.1, questions 4 (a) and 5 (a)):
-- the row security of reconciliation_links and payments, the review queue unlinked_vouchers, and
-- the definers through which the platform (system:workers, the platform-only finance.recon.match)
-- and Accounts (finance.recon.write, in person) link a Tally voucher to its order and undo the link.
-- No request role inserts, updates or deletes either table: both are append-only, and a link and
-- each payment it made are undone by new rows. A receipt pays the order's open milestones in order
-- and a credit note from the last; neither ever pays more than a milestone still owes, which the
-- milestones' own checks hold. A sales voucher marks a dispatched order invoiced; an invoiced order
-- with nothing left to pay is closed; each is taken back when its voucher's link is undone.
-- People read both tables with finance.read over the order (app.order_finance_readable()); the
-- review queue is read under the reader's own rights on the Tally mirror, so a purchase voucher
-- shows only with procurement.rate.read.

-- 1. finance.recon.match is platform-only, like the workers' grants: the twenty-eight keys of the
--    AU1 autonomy migration (W2's nineteen, J1's projects.draft, H2's
--    inventory.reservations.process, FN1's finance.milestones.process, U2's
--    procurement.reorder.draft and procurement.po.print, TC2's tally.connector.sync, FN3's
--    finance.reminders.process, D2's inventory.eway.watch and AU1's agents.autonomy.demote),
--    kept, and this one.
create or replace function app.platform_only_permissions() returns text[]
  language sql immutable set search_path = '' as $$
  select array['files.process', 'imports.process', 'crm.score.refresh', 'crm.duplicates.scan',
               'sales.quote.expire', 'notifications.send', 'knowledge.index',
               'crm.handover.run', 'platform.jobs.check', 'crm.retention.run',
               'webhooks.process', 'crm.dnd.record', 'knowledge.playbook.check',
               'calls.process', 'crm.ingest.run', 'messaging.process',
               'voice.session.record', 'sales.quote.accept.remote',
               'messaging.media.expire', 'projects.draft',
               'inventory.reservations.process',
               'finance.milestones.process',
               -- U2 reorder drafts and the purchase order's PDF and mail
               'procurement.reorder.draft', 'procurement.po.print',
               -- TC2 a Tally connector's own calls
               'tally.connector.sync',
               -- FN3 payment reminders
               'finance.reminders.process',
               -- D2 the e-way bill watch
               'inventory.eway.watch',
               -- AU1 the nightly demotion check
               'agents.autonomy.demote',
               -- TC3 reconciling Tally vouchers
               'finance.recon.match']::text[]
$$;
--> statement-breakpoint

-- 2. Row security. Both tables are append-only and written only by the definers below.
create trigger reconciliation_links_append_only before update or delete on reconciliation_links
  for each row execute function app.raise_append_only();
--> statement-breakpoint
create trigger payments_append_only before update or delete on payments
  for each row execute function app.raise_append_only();
--> statement-breakpoint
alter table reconciliation_links enable row level security;
--> statement-breakpoint
alter table reconciliation_links force row level security;
--> statement-breakpoint
create policy reconciliation_links_read on reconciliation_links for select to app_user, app_reader
  using (entity_id = any ((select app.entity_ids())::int[])
         and app.order_finance_readable(sales_order_id));
--> statement-breakpoint
revoke all on reconciliation_links
  from public, app_user, app_reader, readonly_reporter, auth_service, outbox_publisher, webhook_receiver;
--> statement-breakpoint
grant select on reconciliation_links to app_user, app_reader, readonly_reporter;
--> statement-breakpoint
alter table payments enable row level security;
--> statement-breakpoint
alter table payments force row level security;
--> statement-breakpoint
create policy payments_read on payments for select to app_user, app_reader
  using (entity_id = any ((select app.entity_ids())::int[])
         and app.order_finance_readable(sales_order_id));
--> statement-breakpoint
revoke all on payments
  from public, app_user, app_reader, readonly_reporter, auth_service, outbox_publisher, webhook_receiver;
--> statement-breakpoint
grant select on payments to app_user, app_reader, readonly_reporter;
--> statement-breakpoint

-- 3. The review queue: every voucher waiting for Accounts, a sale, receipt or credit note the
--    platform could not match uniquely or a person unlinked, and one gone from Tally whose effects
--    are not yet undone. A view under the reader's own rights (security_invoker), so the Tally
--    mirror's row security applies as it stands: finance.read in the company, and for a purchase or
--    debit note procurement.rate.read as well. The reporting role reads neither table, so no view.
create view unlinked_vouchers with (security_invoker = true) as
  select v.id, v.entity_id, v.tally_company, v.type, v.voucher_no, v.voucher_date, v.party_name,
         v.party_gstin, v.buyer_order_no, v.amount, v.state, v.state_changed_at, v.received_at,
         false as restricted
    from public.tally_vouchers v
   where v.state in ('unlinked', 'tombstoned')
  union all
  select v.id, v.entity_id, v.tally_company, v.type, v.voucher_no, v.voucher_date, v.party_name,
         v.party_gstin, v.buyer_order_no, v.amount, v.state, v.state_changed_at, v.received_at,
         true as restricted
    from public.tally_purchase_vouchers v
   where v.state in ('unlinked', 'tombstoned');
--> statement-breakpoint
revoke all on unlinked_vouchers
  from public, app_user, app_reader, readonly_reporter, auth_service, outbox_publisher, webhook_receiver;
--> statement-breakpoint
grant select on unlinked_vouchers to app_user, app_reader;
--> statement-breakpoint

-- 4. Two indexes the matcher reads by. A party's GSTIN finds its customer: question 5's second
--    step, on every voucher the platform matches; only customers with one.
create index accounts_gstin_idx on accounts (gstin) where gstin is not null;
--> statement-breakpoint
-- The platform's work list in a company: the vouchers waiting to be matched or undone, oldest
-- first (app.recon_waiting()), a small part of a company's vouchers once it has years of them.
create index tally_vouchers_waiting_idx on tally_vouchers (entity_id, received_at, id)
  where state in ('received', 'tombstoned');
--> statement-breakpoint

-- 5. Who reconciles in a company of the request: the platform (finance.recon.match, held only by
--    system:workers) or a person with finance.recon.write there. Anyone else is refused. This and
--    the three helpers below are called only by the TC3 definers: no request role may execute them
--    (the schema's default privileges give app_user every app function, so it is revoked too).
create or replace function app.recon_caller(p_entity smallint) returns text
  language plpgsql stable security definer set search_path = '' as $$
begin
  if app.user_id() is null or p_entity is null
     or not (p_entity = any (coalesce(app.entity_ids(), '{}'::int[]))) then
    raise exception 'the company is outside the request' using errcode = '42501';
  end if;
  if app.has_perm('finance.recon.match:all') then
    return 'platform';
  end if;
  if app.request_is_person() and app.has_perm('finance.recon.write:entity') then
    return 'person';
  end if;
  raise exception 'finance.recon.match or finance.recon.write is required' using errcode = '42501';
end
$$;
--> statement-breakpoint
revoke execute on function app.recon_caller(smallint) from public, app_user, readonly_reporter;
--> statement-breakpoint

-- 6. Whether a voucher has a live link: one no later row undoes. For the definers only.
create or replace function app.recon_live_link(p_voucher uuid) returns uuid
  language sql stable security definer set search_path = '' as $$
  select l.id from public.reconciliation_links l
   where l.tally_voucher_id = p_voucher and l.reverses_id is null
     and not exists (select 1 from public.reconciliation_links u where u.reverses_id = l.id)
$$;
--> statement-breakpoint
revoke execute on function app.recon_live_link(uuid) from public, app_user, readonly_reporter;
--> statement-breakpoint

-- 7. What reconciling needs of a stored sale, receipt or credit note: its matching fields, its
--    state and its live link with the payments that link made and not yet undone. For the
--    definers below only.
create or replace function app.recon_voucher_facts(p_voucher uuid) returns jsonb
  language sql stable security definer set search_path = '' as $$
  select pg_catalog.jsonb_build_object(
           'id', v.id, 'entityId', v.entity_id, 'type', v.type, 'state', v.state,
           'alterId', v.alter_id, 'voucherDate', v.voucher_date::text,
           'buyerOrderNo', v.buyer_order_no, 'partyGstin', v.party_gstin,
           'amount', v.amount::numeric(14, 2)::text,
           'usable', not v.is_cancelled and not v.is_optional and v.refused_at is null,
           'link', (select pg_catalog.jsonb_build_object(
                             'id', l.id, 'orderId', l.sales_order_id, 'refType', l.ref_type,
                             'refId', l.ref_id, 'method', l.method,
                             'applied', l.applied::numeric(14, 2)::text,
                             'payments', coalesce((
                               select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
                                        'id', p.id, 'milestoneId', p.payment_milestone_id,
                                        'amount', p.amount::numeric(14, 2)::text)
                                        order by p.id)
                                 from public.payments p
                                where p.reconciliation_link_id = l.id
                                  and p.reverses_id is null
                                  and not exists (select 1 from public.payments r
                                                   where r.reverses_id = p.id)), '[]'::jsonb))
                      from public.reconciliation_links l
                     where l.id = app.recon_live_link(v.id)))
    from public.tally_vouchers v
   where v.id = p_voucher
$$;
--> statement-breakpoint
revoke execute on function app.recon_voucher_facts(uuid) from public, app_user, readonly_reporter;
--> statement-breakpoint

-- 8. The platform's work in a company: up to p_limit sales, receipts and credit notes to match
--    (received, and not a reading the connector refused since) or to undo (gone from Tally), each
--    locked for this call and skipped by another one running beside it, and the purchases and
--    debit notes gone from Tally, by id only: the platform reads no supplier rate.
create or replace function app.recon_waiting(p_entity smallint, p_limit integer) returns jsonb
  language plpgsql volatile security definer set search_path = '' as $$
declare
  v_vouchers jsonb;
  v_purchases jsonb;
begin
  if app.recon_caller(p_entity) <> 'platform' then
    raise exception 'finance.recon.match is required' using errcode = '42501';
  end if;
  if p_limit is null or p_limit not between 1 and 200 then
    raise exception 'between 1 and 200 vouchers' using errcode = 'check_violation';
  end if;
  -- One matcher at a time per company: a batch's and a snapshot's deliveries arriving together
  -- would otherwise lock the same orders in opposite orders.
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtext('tc3.recon_waiting'), p_entity);
  with picked as (
    select v.id, v.received_at
      from public.tally_vouchers v
     where v.entity_id = p_entity
       and ((v.state = 'received' and v.refused_at is null) or v.state = 'tombstoned')
     order by v.received_at, v.id
     limit p_limit
       for update skip locked
  )
  select coalesce(pg_catalog.jsonb_agg(app.recon_voucher_facts(p.id) order by p.received_at, p.id),
                  '[]'::jsonb)
    into v_vouchers
    from picked p;
  with picked as (
    select v.id
      from public.tally_purchase_vouchers v
     where v.entity_id = p_entity and v.state = 'tombstoned'
     order by v.received_at, v.id
     limit p_limit
       for update skip locked
  )
  select coalesce(pg_catalog.jsonb_agg(p.id order by p.id), '[]'::jsonb) into v_purchases
    from picked p;
  return pg_catalog.jsonb_build_object('vouchers', v_vouchers, 'purchases', v_purchases);
end
$$;
--> statement-breakpoint
revoke execute on function app.recon_waiting(smallint, integer) from public, readonly_reporter;
--> statement-breakpoint
grant execute on function app.recon_waiting(smallint, integer) to app_user;
--> statement-breakpoint

-- 9. One sale, receipt or credit note of a company of the request, locked, with its live link:
--    for a person linking or unlinking it, and for the platform. Null for one outside the request.
create or replace function app.recon_voucher(p_voucher uuid) returns jsonb
  language plpgsql volatile security definer set search_path = '' as $$
declare
  v_entity smallint;
begin
  select v.entity_id into v_entity from public.tally_vouchers v
   where v.id = p_voucher and v.entity_id = any (coalesce(app.entity_ids(), '{}'::int[]))
     for update;
  if not found then
    return null;
  end if;
  perform app.recon_caller(v_entity);
  return app.recon_voucher_facts(p_voucher);
end
$$;
--> statement-breakpoint
revoke execute on function app.recon_voucher(uuid) from public, readonly_reporter;
--> statement-breakpoint
grant execute on function app.recon_voucher(uuid) to app_user;
--> statement-breakpoint

-- 10. What an order still owes: its open milestones' remainders, or its whole total while none is
--     planned. For the definers only.
create or replace function app.recon_order_balance(p_order uuid) returns numeric
  language sql stable security definer set search_path = '' as $$
  select case when exists (select 1 from public.payment_milestones m where m.sales_order_id = p_order)
              then (select coalesce(sum(m.amount - m.paid_amount), 0)
                      from public.payment_milestones m
                     where m.sales_order_id = p_order and m.state in ('pending', 'due', 'part_paid'))
              else (select so.grand_total from public.sales_orders so where so.id = p_order) end
$$;
--> statement-breakpoint
revoke execute on function app.recon_order_balance(uuid) from public, app_user, readonly_reporter;
--> statement-breakpoint

-- 11. What a voucher could belong to in a company (question 5 (a)): the orders and proformas whose
--     number is its Buyer Order No. (trimmed, in capitals), and the open orders of the company's
--     customers with its party's GSTIN, each with its order's state and what it still owes. The
--     caller picks the unique match; the review queue shows them all.
create or replace function app.recon_candidates(p_entity smallint, p_buyer_order_no text,
                                                p_gstin text)
  returns jsonb
  language plpgsql stable security definer set search_path = '' as $$
declare
  v_no text := pg_catalog.upper(pg_catalog.btrim(coalesce(p_buyer_order_no, '')));
  v_result jsonb;
begin
  perform app.recon_caller(p_entity);
  with found as (
    select so.id as order_id, 'sales_order'::text as ref_type, so.id as ref_id,
           'buyer_order_no'::text as method, so.so_no as number
      from public.sales_orders so
     where v_no <> '' and so.entity_id = p_entity and so.so_no = v_no
    union all
    select p.sales_order_id, 'proforma', p.id, 'buyer_order_no', p.proforma_no
      from public.proformas p
     where v_no <> '' and p.entity_id = p_entity and p.proforma_no = v_no
    union all
    select so.id, 'sales_order', so.id, 'gstin', so.so_no
      from public.accounts a
      join public.sales_orders so on so.account_id = a.id and so.entity_id = p_entity
     where p_gstin is not null and a.gstin = p_gstin
       and so.state in ('confirmed', 'partially_dispatched', 'dispatched', 'invoiced')
  )
  select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
           'orderId', f.order_id, 'refType', f.ref_type, 'refId', f.ref_id, 'method', f.method,
           'number', f.number, 'soNo', so.so_no, 'state', so.state, 'accountId', so.account_id,
           'grandTotal', so.grand_total::numeric(14, 2)::text,
           'planned', exists (select 1 from public.payment_milestones m
                               where m.sales_order_id = so.id),
           'owed', app.recon_order_balance(so.id)::numeric(14, 2)::text)
           order by f.method, so.so_no, f.ref_type), '[]'::jsonb)
    into v_result
    from found f
    join public.sales_orders so on so.id = f.order_id;
  return v_result;
end
$$;
--> statement-breakpoint
revoke execute on function app.recon_candidates(smallint, text, text) from public, readonly_reporter;
--> statement-breakpoint
grant execute on function app.recon_candidates(smallint, text, text) to app_user, app_reader;
--> statement-breakpoint

-- 11a. The order a person's link names, in a company of the request: the order itself, its
--      proforma's order or its project's order. Null when none of that company.
create or replace function app.recon_ref_order(p_entity smallint, p_ref_type text, p_ref uuid)
  returns uuid
  language plpgsql stable security definer set search_path = '' as $$
begin
  perform app.recon_caller(p_entity);
  return case p_ref_type
    when 'sales_order' then (select so.id from public.sales_orders so
                              where so.id = p_ref and so.entity_id = p_entity)
    when 'proforma' then (select p.sales_order_id from public.proformas p
                           where p.id = p_ref and p.entity_id = p_entity)
    when 'project' then (select j.sales_order_id from public.projects j
                          where j.id = p_ref and j.entity_id = p_entity)
    end;
end
$$;
--> statement-breakpoint
revoke execute on function app.recon_ref_order(smallint, text, uuid) from public, readonly_reporter;
--> statement-breakpoint
grant execute on function app.recon_ref_order(smallint, text, uuid) to app_user;
--> statement-breakpoint

-- 12. What linking or undoing does to an order: its state, total and milestones, whether a sales
--     voucher is linked to it now, and its referral partner's commission. Locked when asked, so two
--     vouchers of one order are applied one after the other. Null outside the request.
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
             -- The date of its oldest Tally sale linked now: a days-after-invoice payment's start.
             'invoicedOn', (select min(v.voucher_date)::text
                              from public.reconciliation_links l
                              join public.tally_vouchers v on v.id = l.tally_voucher_id
                             where l.sales_order_id = so.id and v.type = 'sales'
                               and l.id = app.recon_live_link(v.id)),
             'milestones', coalesce((
               select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
                        'id', m.id, 'seq', m.seq, 'amount', m.amount::numeric(14, 2)::text,
                        'paidAmount', m.paid_amount::numeric(14, 2)::text, 'state', m.state,
                        'dueOn', m.due_on::text, 'dueRule', m.due_rule, 'dueDays', m.due_days,
                        'loanGate', m.loan_gate) order by m.seq)
                 from public.payment_milestones m where m.sales_order_id = so.id), '[]'::jsonb),
             'salesLinked', exists (
               select 1 from public.reconciliation_links l
                 join public.tally_vouchers v on v.id = l.tally_voucher_id
                where l.sales_order_id = so.id and v.type = 'sales'
                  and l.id = app.recon_live_link(v.id)),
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

-- 12a. Waiting payments of an order brought due by what its vouchers say (p_rows [{id, dueOn}]),
--      after a link or its undoing: an on-confirmation one of a confirmed order, a before-dispatch
--      one of an order dispatched, a days-after-invoice one whose days from the order's oldest
--      linked sale have passed; never on installation, which this slice does not know of. Only a
--      pending milestone of the order moves, on a day no later than today in India; the caller
--      has checked its loan gate (app.order_loan_gate()). Answers how many moved.
create or replace function app.recon_milestones_fall_due(p_order uuid, p_rows jsonb)
  returns integer
  language plpgsql volatile security definer set search_path = '' as $$
declare
  so public.sales_orders;
  v_today date := (pg_catalog.now() at time zone 'Asia/Kolkata')::date;
  v_invoiced date;
  v_n integer;
begin
  select * into so from public.sales_orders x
   where x.id = p_order and x.entity_id = any (coalesce(app.entity_ids(), '{}'::int[]))
     for update;
  if not found then
    raise exception 'the order is not one of the request' using errcode = '42501';
  end if;
  perform app.recon_caller(so.entity_id);
  select min(v.voucher_date) into v_invoiced
    from public.reconciliation_links l
    join public.tally_vouchers v on v.id = l.tally_voucher_id
   where l.sales_order_id = p_order and v.type = 'sales' and l.id = app.recon_live_link(v.id);
  if exists (
       select 1 from pg_catalog.jsonb_array_elements(coalesce(p_rows, '[]'::jsonb)) r
         left join public.payment_milestones m
           on m.id = (r ->> 'id')::uuid and m.sales_order_id = p_order and m.state = 'pending'
        where m.id is null
           or (r ->> 'dueOn')::date > v_today
           or not case m.due_rule
                    when 'on_confirmation' then so.confirmed_at is not null
                    when 'before_dispatch' then so.state in ('partially_dispatched', 'dispatched',
                                                             'invoiced', 'closed')
                    when 'days_after_invoice' then v_invoiced is not null
                         and v_invoiced + m.due_days <= (r ->> 'dueOn')::date
                    else false end) then
    raise exception 'a payment does not fall due that way' using errcode = 'check_violation';
  end if;
  update public.payment_milestones m
     set state = 'due', due_on = (r ->> 'dueOn')::date, updated_by = app.user_id()
    from pg_catalog.jsonb_array_elements(coalesce(p_rows, '[]'::jsonb)) r
   where m.id = (r ->> 'id')::uuid and m.sales_order_id = p_order and m.state = 'pending';
  get diagnostics v_n = row_count;
  return v_n;
end
$$;
--> statement-breakpoint
revoke execute on function app.recon_milestones_fall_due(uuid, jsonb) from public, readonly_reporter;
--> statement-breakpoint
grant execute on function app.recon_milestones_fall_due(uuid, jsonb) to app_user;
--> statement-breakpoint

-- 13. A link, with what it pays (p_link: id, voucherId, orderId, refType, refId, method, applied,
--     payments [{id, milestoneId, amount}], milestones [{id, state}]). The platform links a received
--     voucher by a match; a person links one waiting in the review queue by hand. The voucher is
--     usable (not cancelled, not optional, not a reading refused since) and has no live link; the
--     order is open and of its company; what the link names is that order, its proforma or its
--     project. A sale pays nothing. A receipt or credit note pays exactly its amount over open
--     milestones of the order, each now part paid or paid, and never more than a milestone still
--     owes (payment_milestones_amounts_check). A receipt that leaves the order owing nothing, with a
--     milestone paid, releases its referral partner's accrual (question 8 (a), HR3's engine takes
--     accruals over); a credit note never does, even when it is what leaves nothing owed (the
--     owner's decision of 01-12-2026). Answers 'released' when it released one, else null.
create or replace function app.recon_link(p_link jsonb) returns text
  language plpgsql volatile security definer set search_path = '' as $$
declare
  v public.tally_vouchers;
  v_caller text;
  v_method text := p_link ->> 'method';
  v_order public.sales_orders;
  v_ref_type text := p_link ->> 'refType';
  v_ref uuid := (p_link ->> 'refId')::uuid;
  v_link uuid := (p_link ->> 'id')::uuid;
  v_applied numeric(14, 2) := (p_link ->> 'applied')::numeric(14, 2);
  v_rows jsonb := coalesce(p_link -> 'payments', '[]'::jsonb);
  v_states jsonb := coalesce(p_link -> 'milestones', '[]'::jsonb);
  v_n integer;
begin
  select * into v from public.tally_vouchers t
   where t.id = (p_link ->> 'voucherId')::uuid
     and t.entity_id = any (coalesce(app.entity_ids(), '{}'::int[]))
     for update;
  if not found then
    raise exception 'the voucher is not one of the request' using errcode = '42501';
  end if;
  v_caller := app.recon_caller(v.entity_id);
  if v_method = 'manual' then
    if v_caller <> 'person' or v.state <> 'unlinked' then
      raise exception 'a person links a voucher waiting in the review queue'
        using errcode = '40001', constraint = 'reconciliation_voucher_not_waiting';
    end if;
  elsif v_method in ('buyer_order_no', 'gstin', 'phone') then
    if v_caller <> 'platform' or v.state <> 'received' then
      raise exception 'the platform links a voucher it received'
        using errcode = '40001', constraint = 'reconciliation_voucher_not_waiting';
    end if;
  else
    raise exception 'no such method' using errcode = 'check_violation';
  end if;
  if v.is_cancelled or v.is_optional or v.refused_at is not null then
    raise exception 'the voucher does not count in Tally'
      using errcode = 'check_violation', constraint = 'reconciliation_voucher_unusable';
  end if;
  if app.recon_live_link(v.id) is not null then
    raise exception 'the voucher is linked already'
      using errcode = '40001', constraint = 'reconciliation_voucher_not_waiting';
  end if;
  select * into v_order from public.sales_orders so
   where so.id = (p_link ->> 'orderId')::uuid and so.entity_id = v.entity_id
     for update;
  if not found then
    raise exception 'the order is not of the voucher''s company' using errcode = '42501';
  end if;
  if v_order.state not in ('confirmed', 'partially_dispatched', 'dispatched', 'invoiced') then
    raise exception 'the order is not open'
      using errcode = 'check_violation', constraint = 'reconciliation_order_not_open';
  end if;
  if not (case v_ref_type
           when 'sales_order' then v_ref = v_order.id
           when 'proforma' then exists (select 1 from public.proformas p
                                         where p.id = v_ref and p.sales_order_id = v_order.id
                                           and p.entity_id = v_order.entity_id)
           when 'project' then exists (select 1 from public.projects j
                                        where j.id = v_ref and j.sales_order_id = v_order.id
                                          and j.entity_id = v_order.entity_id)
           else false end) then
    raise exception 'the link names another order' using errcode = 'check_violation';
  end if;
  if v.type = 'sales' then
    if v_applied <> 0 or pg_catalog.jsonb_array_length(v_rows) <> 0
       or pg_catalog.jsonb_array_length(v_states) <> 0 then
      raise exception 'a sales voucher pays nothing' using errcode = 'check_violation';
    end if;
  elsif v_applied <> v.amount
        or (select coalesce(sum((r ->> 'amount')::numeric(14, 2)), 0)
              from pg_catalog.jsonb_array_elements(v_rows) r) <> v.amount then
    raise exception 'a receipt or credit note pays its amount'
      using errcode = 'check_violation', constraint = 'reconciliation_amount_mismatch';
  end if;
  insert into public.reconciliation_links
    (id, entity_id, tally_voucher_id, voucher_alter_id, sales_order_id, ref_type, ref_id, method,
     applied, created_by)
  values (v_link, v.entity_id, v.id, v.alter_id, v_order.id, v_ref_type, v_ref, v_method,
          v_applied, app.user_id());
  if v.type <> 'sales' then
    -- Each row pays one open milestone of the order, once, by a positive amount; each milestone
    -- paid is given its new state, part paid or paid, and no other milestone is.
    if exists (select 1 from pg_catalog.jsonb_array_elements(v_rows) r
                where (r ->> 'amount')::numeric(14, 2) <= 0
                   or not exists (select 1 from public.payment_milestones m
                                   where m.id = (r ->> 'milestoneId')::uuid
                                     and m.sales_order_id = v_order.id
                                     and m.state in ('pending', 'due', 'part_paid')))
       or (select count(distinct r ->> 'milestoneId')
             from pg_catalog.jsonb_array_elements(v_rows) r)
          <> pg_catalog.jsonb_array_length(v_rows)
       or pg_catalog.jsonb_array_length(v_states) <> pg_catalog.jsonb_array_length(v_rows)
       or exists (select 1 from pg_catalog.jsonb_array_elements(v_rows) r
                   where not exists (select 1 from pg_catalog.jsonb_array_elements(v_states) s
                                      where s ->> 'id' = r ->> 'milestoneId'
                                        and s ->> 'state' in ('part_paid', 'paid'))) then
      raise exception 'a payment is applied to an open milestone of its order, once'
        using errcode = 'check_violation';
    end if;
    insert into public.payments
      (id, entity_id, account_id, sales_order_id, payment_milestone_id, tally_voucher_id,
       reconciliation_link_id, source, amount, paid_on, created_by)
    select (r ->> 'id')::uuid, v.entity_id, v_order.account_id, v_order.id,
           (r ->> 'milestoneId')::uuid, v.id, v_link,
           case v.type when 'receipt' then 'tally_receipt' else 'tally_credit_note' end,
           (r ->> 'amount')::numeric(14, 2), v.voucher_date, app.user_id()
      from pg_catalog.jsonb_array_elements(v_rows) r;
    update public.payment_milestones m
       set paid_amount = m.paid_amount + (r ->> 'amount')::numeric(14, 2),
           state = s ->> 'state', updated_by = app.user_id()
      from pg_catalog.jsonb_array_elements(v_rows) r
      join pg_catalog.jsonb_array_elements(v_states) s on s ->> 'id' = r ->> 'milestoneId'
     where m.id = (r ->> 'milestoneId')::uuid
       and m.state in ('pending', 'due', 'part_paid');
    get diagnostics v_n = row_count;
    if v_n <> pg_catalog.jsonb_array_length(v_rows) then
      raise exception 'a milestone changed while it was paid' using errcode = '40001';
    end if;
  end if;
  update public.tally_vouchers t
     set state = 'linked', state_changed_at = pg_catalog.now(), updated_at = pg_catalog.now()
   where t.id = v.id;
  if v.type = 'receipt'
     and exists (select 1 from public.payment_milestones m
                  where m.sales_order_id = v_order.id and m.state = 'paid')
     and app.recon_order_balance(v_order.id) = 0 then
    update public.commission_accruals c
       set released_at = pg_catalog.now()
     where c.sales_order_id = v_order.id and c.entity_id = v_order.entity_id
       and c.state = 'accrued' and c.released_at is null;
    get diagnostics v_n = row_count;
    if v_n > 0 then
      return 'released';
    end if;
  end if;
  return null;
end
$$;
--> statement-breakpoint
revoke execute on function app.recon_link(jsonb) from public, readonly_reporter;
--> statement-breakpoint
grant execute on function app.recon_link(jsonb) to app_user;
--> statement-breakpoint

-- 14. A voucher's live link undone (p_undo: linkId, undoId, reason, payments [{id, reverses}],
--     milestones [{id, state}]): a person unlinks a linked voucher (`unlinked`, which then waits in
--     the review queue); the platform undoes the link of a voucher Tally changed (`altered`, the
--     voucher received again) or removed (`tombstoned`). A row naming the link, and a row of the
--     opposite amount for every payment it made still standing, each milestone given back what it
--     paid and its new state: part paid, due (it had fallen due) or pending (it had not); one
--     waived or cancelled since keeps its state.
create or replace function app.recon_undo(p_undo jsonb) returns void
  language plpgsql volatile security definer set search_path = '' as $$
declare
  l public.reconciliation_links;
  v public.tally_vouchers;
  v_caller text;
  v_reason text := p_undo ->> 'reason';
  v_undo uuid := (p_undo ->> 'undoId')::uuid;
  v_rows jsonb := coalesce(p_undo -> 'payments', '[]'::jsonb);
  v_states jsonb := coalesce(p_undo -> 'milestones', '[]'::jsonb);
  v_live integer;
  v_n integer;
begin
  select * into l from public.reconciliation_links x
   where x.id = (p_undo ->> 'linkId')::uuid
     and x.entity_id = any (coalesce(app.entity_ids(), '{}'::int[]));
  if not found then
    raise exception 'the link is not one of the request' using errcode = '42501';
  end if;
  v_caller := app.recon_caller(l.entity_id);
  select * into v from public.tally_vouchers t where t.id = l.tally_voucher_id for update;
  if l.reverses_id is not null or app.recon_live_link(v.id) is distinct from l.id then
    raise exception 'the link is undone already'
      using errcode = '40001', constraint = 'reconciliation_voucher_not_waiting';
  end if;
  if not (case v_reason
           when 'unlinked' then v_caller = 'person' and v.state = 'linked'
           when 'altered' then v_caller = 'platform' and v.state = 'received'
           when 'tombstoned' then v_caller = 'platform' and v.state = 'tombstoned'
           else false end) then
    raise exception 'the link is not undone that way'
      using errcode = '40001', constraint = 'reconciliation_voucher_not_waiting';
  end if;
  perform 1 from public.sales_orders so where so.id = l.sales_order_id for update;
  insert into public.reconciliation_links
    (id, entity_id, tally_voucher_id, voucher_alter_id, sales_order_id, ref_type, ref_id, applied,
     reverses_id, undo_reason, created_by)
  values (v_undo, l.entity_id, l.tally_voucher_id, v.alter_id, l.sales_order_id, l.ref_type,
          l.ref_id, l.applied, l.id, v_reason, app.user_id());
  -- Every payment of the link still standing is undone, each once, and nothing else; each
  -- milestone it paid is given its new state, and only those.
  select count(*) into v_live from public.payments p
   where p.reconciliation_link_id = l.id and p.reverses_id is null
     and not exists (select 1 from public.payments r where r.reverses_id = p.id);
  if v_live <> pg_catalog.jsonb_array_length(v_rows)
     or exists (select 1 from pg_catalog.jsonb_array_elements(v_rows) r
                 where not exists (select 1 from public.payments p
                                    where p.id = (r ->> 'reverses')::uuid
                                      and p.reconciliation_link_id = l.id
                                      and p.reverses_id is null))
     or pg_catalog.jsonb_array_length(v_states) <> pg_catalog.jsonb_array_length(v_rows)
     or exists (select 1 from pg_catalog.jsonb_array_elements(v_rows) r
                  join public.payments p on p.id = (r ->> 'reverses')::uuid
                  join public.payment_milestones m on m.id = p.payment_milestone_id
                 where not exists (select 1 from pg_catalog.jsonb_array_elements(v_states) s
                                    where s ->> 'id' = m.id::text
                                      and (s ->> 'state' in ('pending', 'due', 'part_paid')
                                           or (m.state in ('waived', 'cancelled')
                                               and s ->> 'state' = m.state)))) then
    raise exception 'every payment of the link is undone, once' using errcode = 'check_violation';
  end if;
  insert into public.payments
    (id, entity_id, account_id, sales_order_id, payment_milestone_id, tally_voucher_id,
     reconciliation_link_id, source, amount, paid_on, reverses_id, created_by)
  select (r ->> 'id')::uuid, p.entity_id, p.account_id, p.sales_order_id, p.payment_milestone_id,
         p.tally_voucher_id, v_undo, p.source, -p.amount, p.paid_on, p.id, app.user_id()
    from pg_catalog.jsonb_array_elements(v_rows) r
    join public.payments p on p.id = (r ->> 'reverses')::uuid;
  update public.payment_milestones m
     set paid_amount = m.paid_amount - p.amount, state = s ->> 'state', updated_by = app.user_id()
    from pg_catalog.jsonb_array_elements(v_rows) r
    join public.payments p on p.id = (r ->> 'reverses')::uuid
    join pg_catalog.jsonb_array_elements(v_states) s on s ->> 'id' = p.payment_milestone_id::text
   where m.id = p.payment_milestone_id
     and m.state in ('part_paid', 'paid', 'waived', 'cancelled');
  get diagnostics v_n = row_count;
  if v_n <> pg_catalog.jsonb_array_length(v_rows) then
    raise exception 'a milestone changed while its payment was undone' using errcode = '40001';
  end if;
  -- A milestone given back all it was paid is due again only if it had fallen due.
  if exists (select 1 from public.payment_milestones m
               join pg_catalog.jsonb_array_elements(v_states) s on s ->> 'id' = m.id::text
              where m.paid_amount = 0 and m.state in ('pending', 'due')
                and (m.state = 'due') <> (m.due_on is not null)) then
    raise exception 'a milestone waits again until it falls due' using errcode = 'check_violation';
  end if;
  if v_reason = 'unlinked' then
    update public.tally_vouchers t
       set state = 'unlinked', state_changed_at = pg_catalog.now(), updated_at = pg_catalog.now()
     where t.id = v.id;
  end if;
end
$$;
--> statement-breakpoint
revoke execute on function app.recon_undo(jsonb) from public, readonly_reporter;
--> statement-breakpoint
grant execute on function app.recon_undo(jsonb) to app_user;
--> statement-breakpoint

-- 15. The platform moves a voucher with no live link on: a received one it could not match
--     uniquely to the review queue (`unlinked`), or one gone from Tally whose effects are undone to
--     `reversed`, its tombstone marked reversed. A purchase or debit note gone from Tally had no
--     effect here and is marked the same way, by id.
create or replace function app.recon_voucher_state(p_voucher uuid, p_to text) returns void
  language plpgsql volatile security definer set search_path = '' as $$
declare
  v_entity smallint;
  v_guid text;
  v_state text;
  v_purchase boolean := false;
begin
  select t.entity_id, t.guid, t.state into v_entity, v_guid, v_state from public.tally_vouchers t
   where t.id = p_voucher and t.entity_id = any (coalesce(app.entity_ids(), '{}'::int[]))
     for update;
  if not found then
    select t.entity_id, t.guid, t.state into v_entity, v_guid, v_state
      from public.tally_purchase_vouchers t
     where t.id = p_voucher and t.entity_id = any (coalesce(app.entity_ids(), '{}'::int[]))
       for update;
    if not found then
      raise exception 'the voucher is not one of the request' using errcode = '42501';
    end if;
    v_purchase := true;
  end if;
  if app.recon_caller(v_entity) <> 'platform' then
    raise exception 'finance.recon.match is required' using errcode = '42501';
  end if;
  if not v_purchase and app.recon_live_link(p_voucher) is not null then
    raise exception 'the voucher is still linked'
      using errcode = '40001', constraint = 'reconciliation_voucher_not_waiting';
  end if;
  if not ((v_state = 'received' and p_to = 'unlinked' and not v_purchase)
          or (v_state = 'tombstoned' and p_to = 'reversed')) then
    raise exception 'the voucher does not move that way'
      using errcode = '40001', constraint = 'reconciliation_voucher_not_waiting';
  end if;
  if v_purchase then
    update public.tally_purchase_vouchers t
       set state = p_to, state_changed_at = pg_catalog.now(), updated_at = pg_catalog.now()
     where t.id = p_voucher;
  else
    update public.tally_vouchers t
       set state = p_to, state_changed_at = pg_catalog.now(), updated_at = pg_catalog.now()
     where t.id = p_voucher;
  end if;
  if p_to = 'reversed' then
    update public.tally_voucher_tombstones b
       set reversal_applied_at = pg_catalog.now()
     where b.entity_id = v_entity and b.voucher_guid = v_guid and b.reversal_applied_at is null;
  end if;
end
$$;
--> statement-breakpoint
revoke execute on function app.recon_voucher_state(uuid, text) from public, readonly_reporter;
--> statement-breakpoint
grant execute on function app.recon_voucher_state(uuid, text) to app_user;
--> statement-breakpoint

-- 16. An order moved by its vouchers (the sales-order machine's invoice, close, uninvoice and
--     reopen), each move checked again here against the order as it stands: invoiced once
--     dispatched with a sales voucher linked; closed once invoiced with nothing left to pay;
--     back to dispatched when no sales voucher is linked any more; reopened when a payment or the
--     sales voucher it was closed on was undone.
create or replace function app.recon_order_state(p_order uuid, p_from text, p_to text)
  returns void
  language plpgsql volatile security definer set search_path = '' as $$
declare
  so public.sales_orders;
  v_linked boolean;
  v_owed numeric;
begin
  select * into so from public.sales_orders x
   where x.id = p_order and x.entity_id = any (coalesce(app.entity_ids(), '{}'::int[]))
     for update;
  if not found then
    raise exception 'the order is not one of the request' using errcode = '42501';
  end if;
  perform app.recon_caller(so.entity_id);
  if so.state <> p_from then
    raise exception 'the order moved meanwhile' using errcode = '40001';
  end if;
  v_linked := exists (
    select 1 from public.reconciliation_links l
      join public.tally_vouchers v on v.id = l.tally_voucher_id
     where l.sales_order_id = p_order and v.type = 'sales' and l.id = app.recon_live_link(v.id));
  v_owed := app.recon_order_balance(p_order);
  if not (case
           when p_from = 'dispatched' and p_to = 'invoiced' then v_linked
           when p_from = 'invoiced' and p_to = 'closed' then v_owed = 0
           when p_from = 'invoiced' and p_to = 'dispatched' then not v_linked
           when p_from = 'closed' and p_to = 'invoiced' then v_owed <> 0 or not v_linked
           else false end) then
    raise exception 'the order does not move that way' using errcode = 'check_violation';
  end if;
  update public.sales_orders x
     set state = p_to, state_changed_at = pg_catalog.now(), updated_by = app.user_id()
   where x.id = p_order;
end
$$;
--> statement-breakpoint
revoke execute on function app.recon_order_state(uuid, text, text) from public, readonly_reporter;
--> statement-breakpoint
grant execute on function app.recon_order_state(uuid, text, text) to app_user;
--> statement-breakpoint

-- 17. A referral partner's released commission withdrawn when the order owes again, after a link
--     is undone (its release is app.recon_link()'s, by the receipt that leaves the order owing
--     nothing). Answers 'withdrawn' when it withdrew one, else null.
create or replace function app.recon_commission(p_order uuid) returns text
  language plpgsql volatile security definer set search_path = '' as $$
declare
  v_entity smallint;
  v_n integer;
begin
  select so.entity_id into v_entity from public.sales_orders so
   where so.id = p_order and so.entity_id = any (coalesce(app.entity_ids(), '{}'::int[]));
  if not found then
    raise exception 'the order is not one of the request' using errcode = '42501';
  end if;
  perform app.recon_caller(v_entity);
  if exists (select 1 from public.payment_milestones m
              where m.sales_order_id = p_order and m.state = 'paid')
     and app.recon_order_balance(p_order) = 0 then
    return null;
  end if;
  update public.commission_accruals c
     set released_at = null
   where c.sales_order_id = p_order and c.entity_id = v_entity
     and c.state = 'accrued' and c.released_at is not null;
  get diagnostics v_n = row_count;
  return case when v_n = 0 then null else 'withdrawn' end;
end
$$;
--> statement-breakpoint
revoke execute on function app.recon_commission(uuid) from public, readonly_reporter;
--> statement-breakpoint
grant execute on function app.recon_commission(uuid) to app_user;
--> statement-breakpoint

-- 18. A commission accrual changes by its cancel (as 0117), or, while accrued, by its release when
--     a receipt leaves the order owing nothing and the release withdrawn (TC3, through
--     app.recon_link() and app.recon_commission() alone: no request role may update the table).
create or replace function app.guard_commission_accrual() returns trigger
  language plpgsql set search_path = '' as $$
begin
  if tg_op = 'DELETE' then
    raise exception 'commission_accruals is append-only' using errcode = '42501';
  end if;
  if old.state <> 'accrued'
     or not ((new.state = 'cancelled'
              and (pg_catalog.to_jsonb(new) - array['state', 'cancelled_at', 'cancelled_by'])
                  is not distinct from
                  (pg_catalog.to_jsonb(old) - array['state', 'cancelled_at', 'cancelled_by']))
             or (new.state = 'accrued'
                 and (pg_catalog.to_jsonb(new) - 'released_at')
                     is not distinct from (pg_catalog.to_jsonb(old) - 'released_at'))) then
    raise exception 'an accrual changes only by its cancel or its release' using errcode = '42501';
  end if;
  return new;
end
$$;
--> statement-breakpoint
revoke execute on function app.guard_commission_accrual() from public, readonly_reporter;
