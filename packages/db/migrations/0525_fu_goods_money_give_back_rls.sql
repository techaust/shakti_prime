-- Money to give back (docs/runs/phase7/fu-goods-and-money.md, point 4 and the owner's answer of
-- 25-12-2026 to question 4): what was paid on an order that was then cancelled, a receipt that came
-- after it, and what a receipt brought beyond what its order owed. It stands before Accounts until it
-- is settled in their own words, or taken by another open order of the same customer.

-- 1. The settlements: append-only, written by the definers below, read with the order's payments.
create trigger order_money_settlements_append_only before update or delete on order_money_settlements
  for each row execute function app.raise_append_only();
--> statement-breakpoint
alter table order_money_settlements enable row level security;
--> statement-breakpoint
alter table order_money_settlements force row level security;
--> statement-breakpoint
create policy order_money_settlements_read on order_money_settlements for select to app_user, app_reader
  using (entity_id = any ((select app.entity_ids())::int[])
         and exists (select 1 from app.finance_readable_orders r
                      where r.id = order_money_settlements.sales_order_id));
--> statement-breakpoint
revoke all on order_money_settlements
  from public, app_user, app_reader, readonly_reporter, auth_service, outbox_publisher, webhook_receiver;
--> statement-breakpoint
grant select on order_money_settlements to app_user, app_reader;
--> statement-breakpoint

-- 2. order_money_back: what is owed back of each order, and since when. The one place it is worked
--    out: the list, its count, the order's page and the definers all read it. Receipts alone, since a
--    credit note brings no money: what a match left over, less what other orders took of it; every
--    receipt an order had when it was cancelled; less what is settled. An order owed nothing back is
--    not there. Below nought says that more was settled than there is by now, when Tally took a receipt
--    back. Under the reader's own rights (security_invoker).
create view order_money_back with (security_invoker = true) as
  with moves as (
    select l.entity_id, l.sales_order_id, l.over as amount, l.created_at as since
      from public.reconciliation_links l
     where l.over > 0
       and not exists (select 1 from public.reconciliation_links u where u.reverses_id = l.id)
    union all
    select m.entity_id, m.sales_order_id, -r.applied, null
      from public.reconciliation_links r
      join public.reconciliation_links m on m.id = r.part_of_id
     where r.part_of_id is not null
       and not exists (select 1 from public.reconciliation_links u where u.reverses_id = r.id)
    union all
    select p.entity_id, p.sales_order_id, p.amount, greatest(p.created_at, so.state_changed_at)
      from public.payments p
      join public.sales_orders so on so.id = p.sales_order_id and so.entity_id = p.entity_id
     where so.state = 'cancelled' and p.source = 'tally_receipt'
    union all
    select s.entity_id, s.sales_order_id, -s.amount, null
      from public.order_money_settlements s
  )
  select m.entity_id, m.sales_order_id, sum(m.amount)::numeric(14, 2) as owed, min(m.since) as since
    from moves m
   group by m.entity_id, m.sales_order_id
  having sum(m.amount) <> 0;
--> statement-breakpoint
revoke all on order_money_back
  from public, app_user, app_reader, readonly_reporter, auth_service, outbox_publisher, webhook_receiver;
--> statement-breakpoint
grant select on order_money_back to app_user, app_reader;
--> statement-breakpoint

-- 3. A match and its undoing, as 0325, with what it leaves over.
create or replace function app.recon_live_link(p_voucher uuid) returns uuid
  language sql stable security definer set search_path = '' as $$
  select l.id from public.reconciliation_links l
   where l.tally_voucher_id = p_voucher and l.reverses_id is null and l.part_of_id is null
     and not exists (select 1 from public.reconciliation_links u where u.reverses_id = l.id)
$$;
--> statement-breakpoint
revoke execute on function app.recon_live_link(uuid) from public, app_user, readonly_reporter;
--> statement-breakpoint
-- The payments a match made and not yet undone. For the definer below only.
create function app.recon_link_payments(p_link uuid) returns jsonb
  language sql stable security definer set search_path = '' as $$
  select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
                    'id', p.id, 'milestoneId', p.payment_milestone_id,
                    'amount', p.amount::numeric(14, 2)::text) order by p.id), '[]'::jsonb)
    from public.payments p
   where p.reconciliation_link_id = p_link and p.reverses_id is null
     and not exists (select 1 from public.payments r where r.reverses_id = p.id)
$$;
--> statement-breakpoint
revoke execute on function app.recon_link_payments(uuid)
  from public, app_user, app_reader, readonly_reporter;
--> statement-breakpoint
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
                             'over', l.over::numeric(14, 2)::text,
                             'rests', coalesce((
                               select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
                                        'id', r.id, 'orderId', r.sales_order_id,
                                        'applied', r.applied::numeric(14, 2)::text,
                                        'payments', app.recon_link_payments(r.id)) order by r.id)
                                 from public.reconciliation_links r
                                where r.part_of_id = l.id
                                  and not exists (select 1 from public.reconciliation_links u
                                                   where u.reverses_id = r.id)), '[]'::jsonb),
                             'payments', app.recon_link_payments(l.id))
                      from public.reconciliation_links l
                     where l.id = app.recon_live_link(v.id)))
    from public.tally_vouchers v
   where v.id = p_voucher
$$;
--> statement-breakpoint
revoke execute on function app.recon_voucher_facts(uuid) from public, app_user, readonly_reporter;
--> statement-breakpoint
-- A receipt may leave something over (`over`), once its order owes nothing: with `applied` it is the
-- receipt. One that names an order cancelled or closed pays nothing and is all left over. What is left
-- over may pay other orders of the same customer (`partOfId`), by a person's own match.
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
  v_over numeric(14, 2) := coalesce((p_link ->> 'over')::numeric(14, 2), 0);
  v_part_of uuid := (p_link ->> 'partOfId')::uuid;
  v_first public.reconciliation_links;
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
  if v_part_of is not null then
    -- What another match left over: only a person takes it to one more order, and it stays that match's.
    if v_caller <> 'person' or v_method <> 'manual' or v.type <> 'receipt' or v.state <> 'linked'
       or app.recon_live_link(v.id) is distinct from v_part_of then
      raise exception 'a person takes what a live match left over'
        using errcode = '40001', constraint = 'reconciliation_voucher_not_waiting';
    end if;
  elsif v_method = 'manual' then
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
  if v_part_of is null and app.recon_live_link(v.id) is not null then
    raise exception 'the voucher is linked already'
      using errcode = '40001', constraint = 'reconciliation_voucher_not_waiting';
  end if;
  select * into v_order from public.sales_orders so
   where so.id = (p_link ->> 'orderId')::uuid and so.entity_id = v.entity_id
     for update;
  if not found then
    raise exception 'the order is not of the voucher''s company' using errcode = '42501';
  end if;
  -- A receipt that names an order cancelled or closed before it came pays nothing: all of it is owed
  -- back.
  if v_order.state not in ('confirmed', 'partially_dispatched', 'dispatched', 'invoiced')
     and not (v_order.state in ('cancelled', 'closed') and v.type = 'receipt' and v_part_of is null
              and v_method = 'buyer_order_no' and v_applied = 0) then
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
    if v_applied <> 0 or v_over <> 0 or pg_catalog.jsonb_array_length(v_rows) <> 0
       or pg_catalog.jsonb_array_length(v_states) <> 0 then
      raise exception 'a sales voucher pays nothing' using errcode = 'check_violation';
    end if;
  elsif v_part_of is not null then
    select * into v_first from public.reconciliation_links l where l.id = v_part_of;
    -- Both orders are locked by the caller, in the order of their ids.
    perform 1 from public.sales_orders so where so.id = v_first.sales_order_id for update;
    if not exists (select 1 from public.sales_orders so
                    where so.id = v_first.sales_order_id and so.account_id = v_order.account_id) then
      raise exception 'what is left over goes to an order of the same customer'
        using errcode = 'check_violation', constraint = 'reconciliation_other_customer';
    end if;
    if v_applied <= 0 or v_over <> 0
       or v_applied > v_first.over - (select coalesce(sum(r.applied), 0)
                                        from public.reconciliation_links r
                                       where r.part_of_id = v_part_of
                                         and not exists (select 1 from public.reconciliation_links u
                                                          where u.reverses_id = r.id))
       or v_applied > coalesce((select b.owed from public.order_money_back b
                                 where b.sales_order_id = v_first.sales_order_id), 0)
       or (select coalesce(sum((r ->> 'amount')::numeric(14, 2)), 0)
             from pg_catalog.jsonb_array_elements(v_rows) r) <> v_applied then
      raise exception 'no more is taken than is left over'
        using errcode = 'check_violation', constraint = 'reconciliation_amount_mismatch';
    end if;
  elsif v_applied + v_over <> v.amount or (v_over > 0 and v.type <> 'receipt')
        or (select coalesce(sum((r ->> 'amount')::numeric(14, 2)), 0)
              from pg_catalog.jsonb_array_elements(v_rows) r) <> v_applied then
    raise exception 'a receipt or credit note pays its amount'
      using errcode = 'check_violation', constraint = 'reconciliation_amount_mismatch';
  end if;
  insert into public.reconciliation_links
    (id, entity_id, tally_voucher_id, voucher_alter_id, sales_order_id, ref_type, ref_id, method,
     applied, over, part_of_id, created_by)
  values (v_link, v.entity_id, v.id, v.alter_id, v_order.id, v_ref_type, v_ref, v_method,
          v_applied, v_over, v_part_of, app.user_id());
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
  -- Something is left over only of a receipt that leaves its order owing nothing. A cancelled order's
  -- payments may still stand open until the platform has cleared them.
  if v_over > 0 and v_order.state <> 'cancelled' and app.recon_order_balance(v_order.id) <> 0 then
    raise exception 'a receipt pays what its order owes before anything is left over'
      using errcode = 'check_violation', constraint = 'reconciliation_amount_mismatch';
  end if;
  update public.tally_vouchers t
     set state = 'linked', state_changed_at = pg_catalog.now(), updated_at = pg_catalog.now()
   where t.id = v.id;
  if v.type = 'receipt' and v_applied > 0 and v_order.state <> 'cancelled'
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
  if l.reverses_id is not null
     or exists (select 1 from public.reconciliation_links u where u.reverses_id = l.id)
     or (l.part_of_id is null and app.recon_live_link(v.id) is distinct from l.id)
     -- What it left over is taken back from the orders that took it first.
     or exists (select 1 from public.reconciliation_links r
                 where r.part_of_id = l.id
                   and not exists (select 1 from public.reconciliation_links u
                                    where u.reverses_id = r.id)) then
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
  -- A person cannot take back money Accounts have settled: they take the settlement back first. The
  -- platform follows Tally all the same, and what was settled too much stands on the list.
  if v_caller = 'person'
     and coalesce((select b.owed from public.order_money_back b
                    where b.sales_order_id = l.sales_order_id), 0) < 0 then
    raise exception 'the money of this match is settled'
      using errcode = 'check_violation', constraint = 'reconciliation_money_settled';
  end if;
  if v_reason = 'unlinked' and l.part_of_id is null then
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

-- 4. Accounts settle it. app.order_money_owed(): what is owed back of an order now, the order locked,
--    so a match, its undoing and a cancellation wait; for a person with finance.payment.write in its
--    company. Null for an order outside the request.
create function app.order_money_owed(p_order uuid) returns numeric
  language plpgsql volatile security definer set search_path = '' as $$
begin
  if app.request_is_person() is not true or not app.has_perm('finance.payment.write:entity') then
    raise exception 'a person with finance.payment.write is required' using errcode = '42501';
  end if;
  perform 1 from public.sales_orders so
   where so.id = p_order and so.entity_id = any (coalesce(app.entity_ids(), '{}'::int[]))
     for update;
  if not found then
    return null;
  end if;
  return coalesce((select b.owed from public.order_money_back b where b.sales_order_id = p_order), 0);
end
$$;
--> statement-breakpoint
revoke execute on function app.order_money_owed(uuid) from public, readonly_reporter;
--> statement-breakpoint
grant execute on function app.order_money_owed(uuid) to app_user;
--> statement-breakpoint
-- Never more than is owed back. Answers what is still owed.
create function app.order_money_settle(p_order uuid, p_id uuid, p_amount numeric, p_note text)
  returns numeric
  language plpgsql volatile security definer set search_path = '' as $$
declare
  v_owed numeric := app.order_money_owed(p_order);
begin
  if v_owed is null then
    raise exception 'the order is not one of the request' using errcode = '42501';
  end if;
  if p_amount is null or p_amount <= 0 or p_amount > v_owed then
    raise exception 'no more is settled than is owed back'
      using errcode = 'check_violation', constraint = 'order_money_over_owed';
  end if;
  insert into public.order_money_settlements (id, entity_id, sales_order_id, amount, note, created_by)
  select p_id, so.entity_id, so.id, p_amount, pg_catalog.btrim(p_note), app.user_id()
    from public.sales_orders so where so.id = p_order;
  return v_owed - p_amount;
end
$$;
--> statement-breakpoint
revoke execute on function app.order_money_settle(uuid, uuid, numeric, text)
  from public, readonly_reporter;
--> statement-breakpoint
grant execute on function app.order_money_settle(uuid, uuid, numeric, text) to app_user;
--> statement-breakpoint
-- One settled by mistake is taken back whole, once, by a row that names it. Answers what is owed.
create function app.order_money_unsettle(p_settlement uuid, p_id uuid, p_note text) returns numeric
  language plpgsql volatile security definer set search_path = '' as $$
declare
  s public.order_money_settlements;
  v_owed numeric;
begin
  select * into s from public.order_money_settlements x
   where x.id = p_settlement and x.entity_id = any (coalesce(app.entity_ids(), '{}'::int[]));
  -- The order's own lock, and the check of who asks, before anything is said of it.
  v_owed := app.order_money_owed(s.sales_order_id);
  if s.id is null or v_owed is null then
    raise exception 'the settlement is not one of the request' using errcode = '42501';
  end if;
  if s.reverses_id is not null
     or exists (select 1 from public.order_money_settlements r where r.reverses_id = s.id) then
    raise exception 'the settlement is taken back already'
      using errcode = '40001', constraint = 'order_money_settlements_reverses_unique';
  end if;
  insert into public.order_money_settlements
    (id, entity_id, sales_order_id, amount, note, reverses_id, created_by)
  values (p_id, s.entity_id, s.sales_order_id, -s.amount, pg_catalog.btrim(p_note), s.id, app.user_id());
  return v_owed + s.amount;
end
$$;
--> statement-breakpoint
revoke execute on function app.order_money_unsettle(uuid, uuid, text) from public, readonly_reporter;
--> statement-breakpoint
grant execute on function app.order_money_unsettle(uuid, uuid, text) to app_user;
