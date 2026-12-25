-- Goods that came back, sent again or credited (docs/runs/phase7/fu-goods-and-money.md, point 3; the
-- owner's decision of 25-12-2026): credited goods end that part of the order. It waits for them no
-- longer and holds no stock for them, the order can close, and Accounts are told that a credit note is
-- to be written in Tally, or say that the goods were never invoiced.

-- 1. The returns received before this were all sent again.
update stock_return_lines l set answer = 'again'
  from stock_returns r
 where r.id = l.return_id and r.kind = 'customer' and r.state in ('received', 'closed');
--> statement-breakpoint
-- 2. What came back and was credited: written by the definers below, read with the order's payments.
alter table order_goods_credited enable row level security;
--> statement-breakpoint
alter table order_goods_credited force row level security;
--> statement-breakpoint
create policy order_goods_credited_read on order_goods_credited for select to app_user, app_reader
  using (entity_id = any ((select app.entity_ids())::int[])
         and exists (select 1 from app.finance_readable_orders r
                      where r.id = order_goods_credited.sales_order_id));
--> statement-breakpoint
revoke all on order_goods_credited
  from public, app_user, app_reader, readonly_reporter, auth_service, outbox_publisher, webhook_receiver;
--> statement-breakpoint
grant select on order_goods_credited to app_user, app_reader;
--> statement-breakpoint
-- 3. app.order_line_left(): what of each line is still to be sent, by item: what is needed, less what
--    was delivered, and again what came back, less what ended. The one answer; the arrival, the return,
--    the dispatch and the finished order ask it. For the definers alone.
create function app.order_line_left(p_order uuid)
returns table (sales_order_line_id uuid, item_id uuid, qty_left numeric)
language sql stable security definer set search_path = '' as $$
  select n.sales_order_line_id, n.item_id,
         n.qty_needed - n.qty_ended - coalesce(d.qty_delivered - d.qty_returned, 0)
    from public.reservation_needs n
    left join app.order_line_delivered(p_order) d
      on d.sales_order_line_id = n.sales_order_line_id and d.item_id = n.item_id
   where n.sales_order_id = p_order
$$;
--> statement-breakpoint
revoke all on function app.order_line_left(uuid)
  from public, app_user, app_reader, readonly_reporter, auth_service, outbox_publisher, webhook_receiver;
--> statement-breakpoint
-- 4. app.order_credit_notes_due: the credit notes Accounts are still to write in Tally, since when, and
--    for how much: for each return whose goods were credited, and for the sales a cancelled order still
--    has. An order's credit notes answer the first returns first, one each, or by their sum where one
--    note is written for several. A rupee either way is Tally's rounding. Under the reader's own rights.
create view order_credit_notes_due with (security_invoker = true) as
  with credited as (
    select c.id, c.entity_id, c.sales_order_id, c.return_id, c.amount, c.created_at,
           row_number() over w as place, sum(c.amount) over w as running
      from public.order_goods_credited c
      join public.sales_orders so on so.id = c.sales_order_id and so.state <> 'cancelled'
     where c.never_invoiced_at is null
    window w as (partition by c.sales_order_id order by c.created_at, c.id
                 rows unbounded preceding)
  ), sold as (
    select so.entity_id, so.id as sales_order_id, sum(v.amount) as amount,
           greatest(so.state_changed_at, max(l.created_at)) as since
      from public.sales_orders so
      join public.reconciliation_links l on l.sales_order_id = so.id and l.reverses_id is null
      join public.tally_vouchers v on v.id = l.tally_voucher_id and v.type = 'sales'
     where so.state = 'cancelled'
       and not exists (select 1 from public.reconciliation_links u where u.reverses_id = l.id)
     group by so.id
  )
  select c.entity_id, c.sales_order_id, c.id as credited_id, c.return_id, c.amount, c.created_at as since
    from credited c
   cross join lateral (
     select count(*) as notes, coalesce(sum(v.amount), 0) as total
       from public.reconciliation_links l
       join public.tally_vouchers v on v.id = l.tally_voucher_id and v.type = 'credit_note'
      where l.sales_order_id = c.sales_order_id and l.reverses_id is null
        and not exists (select 1 from public.reconciliation_links u where u.reverses_id = l.id)) n
   where c.place > n.notes and c.running > n.total + 1
  union all
  select s.entity_id, s.sales_order_id, null, null, (s.amount - n.total)::numeric(14, 2), s.since
    from sold s
   cross join lateral (
     select coalesce(sum(v.amount), 0) as total
       from public.reconciliation_links l
       join public.tally_vouchers v on v.id = l.tally_voucher_id and v.type = 'credit_note'
      where l.sales_order_id = s.sales_order_id and l.reverses_id is null
        and not exists (select 1 from public.reconciliation_links u where u.reverses_id = l.id)) n
   where s.amount > n.total + 1;
--> statement-breakpoint
revoke all on order_credit_notes_due
  from public, app_user, app_reader, readonly_reporter, auth_service, outbox_publisher, webhook_receiver;
--> statement-breakpoint
grant select on order_credit_notes_due to app_user, app_reader;
--> statement-breakpoint
-- 5. order_money_back takes in what the customer had paid of goods that were then credited: what a
--    credit note took off beyond what was owed, and what of never invoiced goods was paid. A cancelled
--    order owes back all its receipts already.
create or replace view order_money_back with (security_invoker = true) as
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
    select l.entity_id, l.sales_order_id, l.credit_over, l.created_at
      from public.reconciliation_links l
      join public.sales_orders so on so.id = l.sales_order_id and so.entity_id = l.entity_id
     where l.credit_over > 0 and so.state <> 'cancelled'
       and not exists (select 1 from public.reconciliation_links u where u.reverses_id = l.id)
    union all
    select c.entity_id, c.sales_order_id, c.over, c.never_invoiced_at
      from public.order_goods_credited c
      join public.sales_orders so on so.id = c.sales_order_id and so.entity_id = c.entity_id
     where c.over > 0 and so.state <> 'cancelled'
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
-- 6. What the return definers share, for them alone.
-- What of the order's receipts still pays for goods it has: what they paid, less what credited goods
-- gave back of it.
create function app.order_paid_kept(p_order uuid) returns numeric
language sql stable security definer set search_path = '' as $$
  select greatest(0,
      coalesce((select sum(p.amount) from public.payments p
                 where p.sales_order_id = p_order and p.source = 'tally_receipt'), 0)
    - coalesce((select sum(l.credit_over) from public.reconciliation_links l
                 where l.sales_order_id = p_order and l.credit_over > 0
                   and not exists (select 1 from public.reconciliation_links u
                                    where u.reverses_id = l.id)), 0)
    - coalesce((select sum(c.over) from public.order_goods_credited c
                 where c.sales_order_id = p_order), 0))
$$;
--> statement-breakpoint
revoke all on function app.order_paid_kept(uuid)
  from public, app_user, app_reader, readonly_reporter, auth_service, outbox_publisher, webhook_receiver;
--> statement-breakpoint
-- The most a credit note may be on this order: what it owes; where goods came back and were credited,
-- what is left of its total; of a cancelled order, what is left of its sales.
create function app.order_note_room(p_order uuid) returns numeric
language sql stable security definer set search_path = '' as $$
  select case
           when so.state in ('confirmed', 'partially_dispatched', 'dispatched', 'invoiced') then
             greatest(app.recon_order_balance(so.id), case when g.credited then g.left_of end, 0)
           when so.state = 'closed' and g.credited then greatest(g.left_of, 0)
           when so.state = 'cancelled' then
             greatest(0, coalesce((select sum(s.amount) from app.order_sales(so.id) s), 0) - n.total)
           else 0 end
    from public.sales_orders so
   cross join lateral (
     select coalesce(sum(v.amount), 0) as total
       from public.reconciliation_links l
       join public.tally_vouchers v on v.id = l.tally_voucher_id and v.type = 'credit_note'
      where l.sales_order_id = so.id and l.reverses_id is null
        and not exists (select 1 from public.reconciliation_links u where u.reverses_id = l.id)) n
   cross join lateral (
     select coalesce(bool_or(c.never_invoiced_at is null), false) as credited,
            so.grand_total - n.total
              - coalesce(sum(c.amount) filter (where c.never_invoiced_at is not null), 0) as left_of
       from public.order_goods_credited c where c.sales_order_id = so.id) g
   where so.id = p_order
$$;
--> statement-breakpoint
revoke all on function app.order_note_room(uuid)
  from public, app_user, app_reader, readonly_reporter, auth_service, outbox_publisher, webhook_receiver;
--> statement-breakpoint
-- The same of the orders named, for the page that finds a credit note's order: who may match it.
create function app.order_note_rooms(p_entity smallint, p_orders uuid[])
returns table (order_id uuid, room numeric)
language plpgsql stable security definer set search_path = '' as $$
begin
  perform app.recon_caller(p_entity);
  return query
    select so.id, app.order_note_room(so.id)
      from public.sales_orders so
     where so.id = any (p_orders) and so.entity_id = p_entity;
end
$$;
--> statement-breakpoint
revoke all on function app.order_note_rooms(smallint, uuid[])
  from public, app_user, app_reader, readonly_reporter, auth_service, outbox_publisher, webhook_receiver;
--> statement-breakpoint
grant execute on function app.order_note_rooms(smallint, uuid[]) to app_user, app_reader;
--> statement-breakpoint
-- Whether the order has nothing left to invoice: all its goods came back, were credited and were never
-- invoiced.
create function app.order_goods_gone(p_order uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.order_goods_credited c where c.sales_order_id = p_order)
     and not exists (select 1 from public.order_goods_credited c
                      where c.sales_order_id = p_order and c.never_invoiced_at is null)
     and not exists (select 1 from public.sales_order_lines l
                      where l.sales_order_id = p_order
                        and not exists (select 1 from public.reservation_needs n
                                         where n.sales_order_line_id = l.id))
     and not exists (select 1 from public.reservation_needs n
                      where n.sales_order_id = p_order and n.qty_ended < n.qty_needed)
$$;
--> statement-breakpoint
revoke all on function app.order_goods_gone(uuid)
  from public, app_user, app_reader, readonly_reporter, auth_service, outbox_publisher, webhook_receiver;
--> statement-breakpoint
-- The order's state as its goods now stand: sent whole when nothing is left to send, sent in part while
-- the customer has some of them, else confirmed. An order invoiced or closed keeps its state while
-- nothing is to be sent again. Answers the machine's event, null when it keeps its state.
create function app.order_goods_returned(p_order uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_from text;
  v_to text;
  v_event text;
begin
  select so.state into v_from from public.sales_orders so where so.id = p_order;
  if not exists (select 1 from app.order_line_left(p_order) x where x.qty_left > 0) then
    v_to := 'dispatched';
    v_event := 'return_credited';
  elsif exists (select 1 from app.order_line_delivered(p_order) x
                 where x.qty_delivered - x.qty_returned > 0) then
    v_to := 'partially_dispatched';
    v_event := 'return';
  else
    v_to := 'confirmed';
    v_event := 'return_all';
  end if;
  if v_to = 'dispatched' and v_from in ('invoiced', 'closed') then
    return pg_catalog.jsonb_build_object('event', null, 'from', v_from);
  end if;
  update public.sales_orders
     set state = v_to,
         state_changed_at = case when state = v_to then state_changed_at else pg_catalog.now() end,
         updated_by = app.user_id()
   where id = p_order;
  return pg_catalog.jsonb_build_object('event', v_event, 'from', v_from);
end
$$;
--> statement-breakpoint
revoke all on function app.order_goods_returned(uuid)
  from public, app_user, app_reader, readonly_reporter, auth_service, outbox_publisher, webhook_receiver;
--> statement-breakpoint
-- What a return's credited goods were sold for, GST included, as their dispatch was valued, kept for
-- Accounts; gone when none of them is credited. The pieces of a line are valued by all that was credited
-- of it so far less what was before, so that they add up to the line, and once nothing of the order is
-- left the last return takes what is left of its total, whose rupee was rounded.
create function app.order_goods_credit_keep(p_return uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_order uuid;
  v_entity smallint;
  v_amount numeric(14, 2);
begin
  select d.sales_order_id, r.entity_id into v_order, v_entity
    from public.stock_returns r join public.dispatches d on d.id = r.dispatch_id
   where r.id = p_return;
  select coalesce(sum(pg_catalog.round(dl.value * (b.qty + rl.qty) / dl.qty_picked, 2)
                      - pg_catalog.round(dl.value * b.qty / dl.qty_picked, 2)), 0)
    into v_amount
    from public.stock_return_lines rl
    join public.dispatch_lines dl on dl.id = rl.dispatch_line_id and dl.qty_picked > 0
    cross join lateral (
      select coalesce(sum(o.qty), 0) as qty
        from public.stock_return_lines o
        join public.stock_returns r on r.id = o.return_id
       where o.dispatch_line_id = rl.dispatch_line_id and o.return_id <> p_return
         and o.answer = 'credited' and r.state in ('received', 'closed')) b
   where rl.return_id = p_return and rl.answer = 'credited';
  if v_amount > 0
     and not exists (select 1 from public.reservation_needs n
                      where n.sales_order_id = v_order and n.qty_ended < n.qty_needed)
     and not exists (select 1 from public.sales_order_lines l
                      where l.sales_order_id = v_order
                        and not exists (select 1 from public.reservation_needs n
                                         where n.sales_order_line_id = l.id)) then
    select greatest(0, so.grand_total - coalesce((select sum(c.amount) from public.order_goods_credited c
                                                   where c.sales_order_id = v_order
                                                     and c.return_id <> p_return), 0))
      into v_amount
      from public.sales_orders so where so.id = v_order;
  end if;
  if v_amount > 0 then
    insert into public.order_goods_credited (id, entity_id, sales_order_id, return_id, amount, created_by)
    values (app.uuid_v7(), v_entity, v_order, p_return, v_amount, app.user_id())
    on conflict (return_id) do update
      set amount = excluded.amount, updated_by = app.user_id(), updated_at = pg_catalog.now();
  else
    delete from public.order_goods_credited c where c.return_id = p_return;
  end if;
end
$$;
--> statement-breakpoint
revoke all on function app.order_goods_credit_keep(uuid)
  from public, app_user, app_reader, readonly_reporter, auth_service, outbox_publisher, webhook_receiver;
--> statement-breakpoint
-- 7. A return may be made of an order that is invoiced or closed: that is when credit notes are written.
create or replace function app.stock_return_create(p_id uuid, p_entity smallint, p_kind text, p_source uuid, p_reason text, p_lines jsonb)
 returns integer
 language plpgsql
 security definer
 set search_path = ''
as $$
declare
  v_actor uuid := app.user_id();
  v_hub uuid;
  v_src record;
  v_no integer;
begin
  if p_kind is null or p_kind not in ('customer', 'supplier') then
    raise exception 'stock_return_create: % is not a kind of return', p_kind using errcode = '22023';
  end if;
  if v_actor is null or not app.has_perm(app.stock_return_grant(p_kind)) then
    raise exception '% is required for a % return', app.stock_return_grant(p_kind), p_kind
      using errcode = '42501';
  end if;
  if not (p_entity = any (coalesce(app.entity_ids(), '{}'::int[]))) then
    raise exception 'company % is outside the request', p_entity using errcode = '42501';
  end if;
  if p_kind = 'customer' then
    perform 1 from public.sales_orders so
     where so.id = (select d.sales_order_id from public.dispatches d where d.id = p_source)
       for update;
    select d.entity_id, d.kind, d.state, d.from_warehouse_id, so.state as order_state
      into v_src
      from public.dispatches d join public.sales_orders so on so.id = d.sales_order_id
     where d.id = p_source;
    if not found or v_src.entity_id <> p_entity or v_src.kind not in ('delivery', 'collect')
       or v_src.state <> 'delivered' then
      perform app.stock_refuse('return_dispatch_invalid');
    end if;
    if v_src.order_state not in ('partially_dispatched', 'dispatched', 'invoiced', 'closed') then
      perform app.stock_refuse('return_order_state');
    end if;
    v_hub := v_src.from_warehouse_id;
  else
    perform 1 from public.purchase_orders po
     where po.id = (select g.po_id from public.goods_receipts g where g.id = p_source)
       for update;
    select g.entity_id, g.state, g.warehouse_id, po.state as order_state
      into v_src
      from public.goods_receipts g join public.purchase_orders po on po.id = g.po_id
     where g.id = p_source;
    if not found or v_src.entity_id <> p_entity or v_src.state <> 'posted' then
      perform app.stock_refuse('return_receipt_invalid');
    end if;
    if v_src.order_state in ('closed', 'cancelled') then
      perform app.stock_refuse('return_order_closed');
    end if;
    v_hub := v_src.warehouse_id;
  end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtext('app.stock_return_no'), p_entity);
  select coalesce(max(r.return_no), 0) + 1 into v_no from public.stock_returns r where r.entity_id = p_entity;
  insert into public.stock_returns (id, entity_id, return_no, kind, dispatch_id, goods_receipt_id,
                                    warehouse_id, state, reason, created_by)
  values (p_id, p_entity, v_no, p_kind,
          case when p_kind = 'customer' then p_source end,
          case when p_kind = 'supplier' then p_source end,
          v_hub, 'draft', pg_catalog.btrim(p_reason), v_actor);
  perform app.stock_return_set_lines(p_id, p_lines);
  return v_no;
end
$$;
--> statement-breakpoint
-- 8. The return received, with what becomes of each line.
drop function app.stock_return_receive(uuid);
--> statement-breakpoint
create or replace function app.stock_return_receive(p_id uuid, p_answers jsonb)
 returns jsonb
 language plpgsql
 security definer
 set search_path = ''
as $$
declare
  v_actor uuid := app.user_id();
  v_r public.stock_returns;
  v_order record;
  v_quarantine uuid;
  v_surplus uuid;
  v_line record;
  v_serial record;
  v_issued numeric(12, 3);
  v_back numeric(12, 3);
  v_cost numeric(14, 4);
  v_costed numeric(12, 3);
  v_spare numeric(12, 3);
  v_taken jsonb := '{}'::jsonb;
  v_leftover jsonb := '{}'::jsonb;
  v_leftover_serials uuid[] := '{}';
  v_costed_lines uuid[] := '{}';
  v_moves jsonb := '[]'::jsonb;
  v_ids uuid[];
  v_lines uuid[];
  v_closed boolean;
  v_moved jsonb;
begin
  v_r := app.stock_return_for_change(p_id);
  if v_r.kind <> 'customer' or v_r.state <> 'draft' then
    perform app.stock_refuse('stock_return_transition_not_allowed');
  end if;
  select so.id, so.state into v_order
    from public.dispatches d join public.sales_orders so on so.id = d.sales_order_id
   where d.id = v_r.dispatch_id;
  if v_order.state not in ('partially_dispatched', 'dispatched', 'invoiced', 'closed') then
    perform app.stock_refuse('return_order_state');
  end if;
  -- Each line is answered, once: its goods are sent again, or credited.
  if p_answers is null or pg_catalog.jsonb_typeof(p_answers) <> 'array'
     or pg_catalog.jsonb_array_length(p_answers)
        <> (select count(*) from public.stock_return_lines rl where rl.return_id = p_id)
     or exists (select 1 from public.stock_return_lines rl
                 where rl.return_id = p_id
                   and not exists (select 1 from pg_catalog.jsonb_array_elements(p_answers) a
                                    where (a ->> 'lineId')::uuid = rl.id
                                      and a ->> 'answer' in ('again', 'credited'))) then
    perform app.stock_refuse('return_line_invalid');
  end if;
  update public.stock_return_lines rl
     set answer = a ->> 'answer'
    from pg_catalog.jsonb_array_elements(p_answers) a
   where rl.return_id = p_id and rl.id = (a ->> 'lineId')::uuid;

  for v_line in
    select rl.id, rl.item_id, rl.qty, i.is_serial_tracked as tracked
      from public.stock_return_lines rl join public.items i on i.id = rl.item_id
     where rl.return_id = p_id
     order by rl.position
  loop
    if v_line.tracked then
      for v_serial in
        select rs.serial_id,
               (select pg_catalog.jsonb_build_object('reason', m.reason, 'cost', c.unit_cost)
                  from public.stock_movements m
                  left join public.stock_movement_costs c on c.movement_id = m.id
                 where m.ref_type = 'dispatch' and m.ref_id = v_r.dispatch_id
                   and m.serial_id = rs.serial_id and m.reason in ('issue', 'surplus_out')
                 order by m.id desc limit 1) as left_by
          from public.stock_return_serials rs
         where rs.return_line_id = v_line.id
         order by rs.serial_id
      loop
        if v_serial.left_by ->> 'reason' = 'surplus_out' then
          v_surplus := coalesce(v_surplus, app.surplus_bin(v_r.warehouse_id));
          v_leftover_serials := v_leftover_serials || v_serial.serial_id;
          v_leftover := v_leftover || pg_catalog.jsonb_build_object(v_line.id::text,
            coalesce((v_leftover ->> v_line.id::text)::numeric, 0) + 1);
          v_moves := v_moves || pg_catalog.jsonb_build_object(
            'reason', 'surplus_in', 'entity_id', v_r.entity_id, 'item_id', v_line.item_id,
            'serial_id', v_serial.serial_id, 'to_bin_id', v_surplus, 'qty', 1,
            'ref_type', 'stock_return', 'ref_id', p_id);
        else
          v_quarantine := coalesce(v_quarantine, app.return_quarantine_bin(v_r.warehouse_id));
          v_costed_lines := v_costed_lines || v_line.id;
          v_moves := v_moves || pg_catalog.jsonb_build_object(
            'reason', 'return_customer', 'entity_id', v_r.entity_id, 'item_id', v_line.item_id,
            'serial_id', v_serial.serial_id, 'to_bin_id', v_quarantine, 'qty', 1,
            'unit_cost', coalesce((v_serial.left_by ->> 'cost')::numeric, 0),
            'ref_type', 'stock_return', 'ref_id', p_id);
        end if;
      end loop;
    else
      -- What the dispatch issued at a cost, at what cost, and what earlier returns of it (and this
      -- one's earlier lines) brought back at a cost: the costed part comes back first.
      select coalesce(sum(m.qty), 0),
             pg_catalog.round(sum(m.qty * c.unit_cost) / nullif(sum(m.qty), 0), 4)
        into v_issued, v_cost
        from public.stock_movements m
        join public.stock_movement_costs c on c.movement_id = m.id
       where m.ref_type = 'dispatch' and m.ref_id = v_r.dispatch_id and m.item_id = v_line.item_id
         and m.reason = 'issue';
      select coalesce(sum(m.qty), 0) into v_back
        from public.stock_movements m
       where m.ref_type = 'stock_return' and m.reason = 'return_customer' and m.from_bin_id is null
         and m.item_id = v_line.item_id
         and m.ref_id in (select r.id from public.stock_returns r
                           where r.dispatch_id = v_r.dispatch_id and r.id <> p_id);
      v_back := v_back + coalesce((v_taken ->> v_line.item_id::text)::numeric, 0);
      v_costed := least(v_line.qty, greatest(v_issued - v_back, 0));
      v_spare := v_line.qty - v_costed;
      v_taken := v_taken || pg_catalog.jsonb_build_object(v_line.item_id::text,
        coalesce((v_taken ->> v_line.item_id::text)::numeric, 0) + v_costed);
      if v_costed > 0 then
        v_quarantine := coalesce(v_quarantine, app.return_quarantine_bin(v_r.warehouse_id));
        v_costed_lines := v_costed_lines || v_line.id;
        v_moves := v_moves || pg_catalog.jsonb_build_object(
          'reason', 'return_customer', 'entity_id', v_r.entity_id, 'item_id', v_line.item_id,
          'to_bin_id', v_quarantine, 'qty', v_costed, 'unit_cost', coalesce(v_cost, 0),
          'ref_type', 'stock_return', 'ref_id', p_id);
      end if;
      if v_spare > 0 then
        v_surplus := coalesce(v_surplus, app.surplus_bin(v_r.warehouse_id));
        v_leftover := v_leftover || pg_catalog.jsonb_build_object(v_line.id::text, v_spare);
        v_moves := v_moves || pg_catalog.jsonb_build_object(
          'reason', 'surplus_in', 'entity_id', v_r.entity_id, 'item_id', v_line.item_id,
          'to_bin_id', v_surplus, 'qty', v_spare, 'ref_type', 'stock_return', 'ref_id', p_id);
      end if;
    end if;
  end loop;

  if v_surplus is null then
    v_ids := app.stock_move(v_moves);
  else
    v_ids := app.surplus_post(v_moves);
    insert into public.surplus_pool (id, entity_id, item_id, serial_id, warehouse_id, bin_id, qty,
                                     source_kind, source_id, state, movement_id, created_by)
    select app.uuid_v7(), v_r.entity_id, m.item_id, m.serial_id, v_r.warehouse_id, m.to_bin_id,
           m.qty, 'return', p_id, 'available', m.id, v_actor
      from public.stock_movements m
     where m.id = any (v_ids) and m.reason = 'surplus_in'
     order by m.id;
  end if;
  update public.stock_return_lines rl
     set bin_id = case when rl.id = any (v_costed_lines) then v_quarantine else v_surplus end,
         qty_to_surplus = coalesce((v_leftover ->> rl.id::text)::numeric, 0),
         updated_by = v_actor
   where rl.return_id = p_id;
  update public.stock_return_serials rs
     set bin_id = case when rs.serial_id = any (v_leftover_serials) then v_surplus else v_quarantine end,
         decision = case when rs.serial_id = any (v_leftover_serials) then 'surplus' end,
         decided_at = case when rs.serial_id = any (v_leftover_serials) then pg_catalog.now() end,
         updated_by = v_actor
   where rs.return_id = p_id;
  -- A serial back as leftover stock loses its customer, site and warranty dates, as a leftover
  -- logged does (the movements and the return keep them).
  if pg_catalog.cardinality(v_leftover_serials) > 0 then
    update public.serials
       set account_id = null, site_id = null, delivered_at = null, warranty_until = null,
           updated_by = v_actor
     where id = any (v_leftover_serials);
  end if;
  v_closed := not exists (select 1 from public.stock_return_lines rl
                           where rl.return_id = p_id
                             and rl.qty_to_storage + rl.qty_to_surplus + rl.qty_scrapped < rl.qty);
  update public.stock_returns
     set state = case when v_closed then 'closed' else 'received' end,
         state_changed_at = pg_catalog.now(), received_at = pg_catalog.now(),
         closed_at = case when v_closed then pg_catalog.now() end,
         updated_by = v_actor
   where id = p_id;

  -- What is sent again is back on order, queued now; what is credited is ended, and waits for nothing.
  with back as (
    select dl.sales_order_line_id, rl.item_id,
           coalesce(sum(rl.qty) filter (where rl.answer = 'again'), 0) as again,
           coalesce(sum(rl.qty) filter (where rl.answer = 'credited'), 0) as credited
      from public.stock_return_lines rl
      join public.dispatch_lines dl on dl.id = rl.dispatch_line_id
     where rl.return_id = p_id
     group by dl.sales_order_line_id, rl.item_id
  ), owed as (
    update public.reservation_needs n
       set qty_backordered = least(n.qty_needed - n.qty_ended - b.credited, n.qty_backordered + b.again),
           qty_ended = n.qty_ended + b.credited,
           queued_at = case when b.again > 0 then pg_catalog.now() else n.queued_at end,
           requeued_at = case when b.again > 0 then pg_catalog.now() else n.requeued_at end
      from back b
     where n.sales_order_line_id = b.sales_order_line_id and n.item_id = b.item_id
    returning n.sales_order_line_id
  )
  select pg_catalog.array_agg(distinct o.sales_order_line_id) into v_lines from owed o;
  if v_lines is not null then
    perform app.sync_line_backorders(v_lines);
  end if;
  perform app.order_goods_credit_keep(p_id);
  v_moved := app.order_goods_returned(v_order.id);
  return pg_catalog.jsonb_build_object(
    'movementIds', pg_catalog.to_jsonb(v_ids),
    'leftoverQty', (select coalesce(sum(rl.qty_to_surplus), 0)::numeric(12, 3)::text
                      from public.stock_return_lines rl where rl.return_id = p_id),
    'closed', v_closed,
    'orderId', v_order.id,
    'orderEvent', v_moved ->> 'event',
    'orderFrom', v_order.state);
end
$$;
--> statement-breakpoint
revoke all on function app.stock_return_receive(uuid, jsonb)
  from public, app_user, app_reader, readonly_reporter, auth_service, outbox_publisher, webhook_receiver;
--> statement-breakpoint
grant execute on function app.stock_return_receive(uuid, jsonb) to app_user;
--> statement-breakpoint
-- 9. app.stock_return_answer(): the answer of a received line put right, while nothing rests on it: goods
--    to be sent again are credited after all while no dispatch has picked them, credited ones are sent
--    again while no credit note is written for them and nobody said that they were never invoiced. The
--    order is locked first, as every dispatch of it does.
create function app.stock_return_answer(p_id uuid, p_line uuid, p_answer text) returns jsonb
language plpgsql security definer set search_path = '' as $$
#variable_conflict use_column
declare
  v_actor uuid := app.user_id();
  v_r public.stock_returns;
  v_order uuid;
  v_line record;
  v_need public.reservation_needs;
  v_held numeric(12, 3);
  v_left numeric(12, 3);
  v_take numeric(12, 3);
  v_res record;
  v_part uuid;
  v_release uuid[] := '{}';
  v_moved jsonb;
begin
  v_r := app.stock_return_for_change(p_id);
  if v_r.kind <> 'customer' or v_r.state not in ('received', 'closed') then
    perform app.stock_refuse('stock_return_transition_not_allowed');
  end if;
  select d.sales_order_id into v_order from public.dispatches d where d.id = v_r.dispatch_id;
  if not exists (select 1 from public.sales_orders so
                  where so.id = v_order
                    and so.state in ('confirmed', 'partially_dispatched', 'dispatched', 'invoiced', 'closed')) then
    perform app.stock_refuse('return_order_state');
  end if;
  select rl.id, rl.item_id, rl.qty, rl.answer, dl.sales_order_line_id
    into v_line
    from public.stock_return_lines rl
    join public.dispatch_lines dl on dl.id = rl.dispatch_line_id
   where rl.id = p_line and rl.return_id = p_id
     for update of rl;
  if not found or p_answer is null or p_answer not in ('again', 'credited') or v_line.answer = p_answer then
    perform app.stock_refuse('return_line_invalid');
  end if;
  select * into v_need from public.reservation_needs n
   where n.sales_order_line_id = v_line.sales_order_line_id and n.item_id = v_line.item_id;

  if p_answer = 'credited' then
    select coalesce(sum(r.qty), 0) into v_held
      from public.reservations r
     where r.sales_order_line_id = v_line.sales_order_line_id and r.item_id = v_line.item_id
       and r.state = 'active';
    if v_need.qty_backordered + v_held < v_line.qty then
      perform app.stock_refuse('return_answer_dispatched');
    end if;
    -- What still waits first, then what is held, the newest first; a hold larger than is left to end is
    -- parted. The ledger's own locks before any of it (app.stock_unreserve()).
    v_left := v_line.qty - least(v_line.qty, v_need.qty_backordered);
    if v_left > 0 then
      perform 1 from public.warehouses w
       where w.id in (select r.warehouse_id from public.reservations r
                       where r.sales_order_line_id = v_line.sales_order_line_id
                         and r.item_id = v_line.item_id and r.state = 'active')
       order by w.id for share;
      perform 1 from public.bins b
       where b.id in (select r.bin_id from public.reservations r
                       where r.sales_order_line_id = v_line.sales_order_line_id
                         and r.item_id = v_line.item_id and r.state = 'active')
       order by b.id for share;
      perform 1 from public.stock_balances sb
       where (sb.entity_id, sb.warehouse_id, sb.bin_id, sb.item_id) in (
               select r.entity_id, r.warehouse_id, r.bin_id, r.item_id from public.reservations r
                where r.sales_order_line_id = v_line.sales_order_line_id
                  and r.item_id = v_line.item_id and r.state = 'active')
       order by sb.entity_id, sb.warehouse_id, sb.bin_id, sb.item_id for update;
      for v_res in
        select r.id, r.qty from public.reservations r
         where r.sales_order_line_id = v_line.sales_order_line_id and r.item_id = v_line.item_id
           and r.state = 'active'
         order by r.created_at desc, r.id desc
           for update
      loop
        exit when v_left <= 0;
        v_take := least(v_left, v_res.qty);
        if v_take = v_res.qty then
          v_release := v_release || v_res.id;
        else
          v_part := app.uuid_v7();
          update public.reservations set qty = qty - v_take, updated_by = v_actor where id = v_res.id;
          insert into public.reservations (id, entity_id, sales_order_id, sales_order_line_id, item_id,
                                           warehouse_id, bin_id, qty, state, expires_at, from_arrivals,
                                           created_by)
          select v_part, r.entity_id, r.sales_order_id, r.sales_order_line_id, r.item_id,
                 r.warehouse_id, r.bin_id, v_take, 'active', r.expires_at, r.from_arrivals, v_actor
            from public.reservations r where r.id = v_res.id;
          v_release := v_release || v_part;
        end if;
        v_left := v_left - v_take;
      end loop;
      if v_left > 0 then
        perform app.stock_refuse('return_answer_dispatched');
      end if;
      perform 1 from app.stock_unreserve(v_release, 'released', 'moved', null);
    end if;
    update public.reservation_needs n
       set qty_backordered = n.qty_backordered - v_line.qty, qty_ended = n.qty_ended + v_line.qty
     where n.id = v_need.id;
  else
    if exists (select 1 from public.order_goods_credited c where c.return_id = p_id)
       and not exists (select 1 from public.order_credit_notes_due x
                         join public.order_goods_credited c on c.id = x.credited_id
                        where c.return_id = p_id) then
      perform app.stock_refuse('return_answer_noted');
    end if;
    -- It waits from now, for any free stock: the piece itself may stand on its shelf already.
    update public.reservation_needs n
       set qty_ended = n.qty_ended - v_line.qty, qty_backordered = n.qty_backordered + v_line.qty,
           queued_at = pg_catalog.now(), requeued_at = null
     where n.id = v_need.id;
  end if;
  perform app.sync_line_backorders(array[v_line.sales_order_line_id]);
  update public.stock_return_lines set answer = p_answer, updated_by = v_actor where id = p_line;
  update public.stock_returns set updated_by = v_actor, updated_at = pg_catalog.now() where id = p_id;
  perform app.order_goods_credit_keep(p_id);
  v_moved := app.order_goods_returned(v_order);
  return pg_catalog.jsonb_build_object(
    'orderId', v_order, 'orderEvent', v_moved ->> 'event', 'orderFrom', v_moved ->> 'from',
    'itemId', v_line.item_id, 'qty', v_line.qty::text);
end
$$;
--> statement-breakpoint
revoke all on function app.stock_return_answer(uuid, uuid, text)
  from public, app_user, app_reader, readonly_reporter, auth_service, outbox_publisher, webhook_receiver;
--> statement-breakpoint
grant execute on function app.stock_return_answer(uuid, uuid, text) to app_user;
--> statement-breakpoint
-- 10. A dispatch completes its order when nothing is left to send.
create or replace function app.dispatch_deliver_apply(p_d dispatches, p_photo uuid, p_actor uuid)
 returns jsonb
 language plpgsql
 security definer
 set search_path = ''
as $$
declare
  v_order record;
  v_receiving uuid;
  v_moves jsonb;
  v_ids uuid[] := '{}';
  v_complete boolean;
  v_event text;
  v_today date := (pg_catalog.timezone('Asia/Kolkata', pg_catalog.now()))::date;
begin
  update public.dispatches
     set state = 'delivered', state_changed_at = pg_catalog.now(), delivered_at = pg_catalog.now(),
         arrival_photo_file_id = p_photo, updated_by = p_actor
   where id = p_d.id;

  if p_d.kind = 'transfer' then
    v_receiving := app.dispatch_hub_bin(p_d.to_warehouse_id, 'receiving', 'dispatch_receiving_bin_missing');
    select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
             'reason', 'transfer', 'entity_id', p_d.entity_id, 'item_id', x.item_id,
             'serial_id', x.serial_id, 'from_bin_id', x.to_bin_id, 'to_bin_id', v_receiving,
             'qty', x.qty, 'ref_type', 'dispatch', 'ref_id', p_d.id)
             order by x.item_id, x.serial_id)
      into v_moves
      from (select m.item_id, m.serial_id, m.to_bin_id, sum(m.qty) as qty
              from public.stock_movements m
             where m.ref_type = 'dispatch' and m.ref_id = p_d.id and m.reason = 'issue'
             group by m.item_id, m.serial_id, m.to_bin_id) x;
    v_ids := app.stock_move(v_moves);
    return pg_catalog.jsonb_build_object('movementIds', pg_catalog.to_jsonb(v_ids), 'orderEvent', null,
                                         'orderFrom', null);
  end if;

  select so.id, so.account_id, so.site_id, so.state into v_order
    from public.sales_orders so where so.id = p_d.sales_order_id;
  update public.serials s
     set state = 'with_customer', bin_id = null, state_changed_at = pg_catalog.now(),
         account_id = v_order.account_id, site_id = v_order.site_id,
         delivered_at = pg_catalog.now(),
         warranty_until = case when i.warranty_months is null then null
                               else (v_today + pg_catalog.make_interval(months => i.warranty_months))::date end,
         updated_by = p_actor
    from public.dispatch_serials ds, public.items i
   where ds.dispatch_id = p_d.id and s.id = ds.serial_id and i.id = s.item_id
     and s.state = 'in_transit';
  v_complete := not exists (select 1 from app.order_line_left(p_d.sales_order_id) x
                             where x.qty_left > 0);
  if v_order.state in ('confirmed', 'partially_dispatched') then
    v_event := case when v_complete then 'dispatch.complete' else 'dispatch.partial' end;
    update public.sales_orders
       set state = case when v_complete then 'dispatched' else 'partially_dispatched' end,
           state_changed_at = case when state = case when v_complete then 'dispatched'
                                                     else 'partially_dispatched' end
                                   then state_changed_at else pg_catalog.now() end,
           updated_by = p_actor
     where id = p_d.sales_order_id;
  end if;
  return pg_catalog.jsonb_build_object('movementIds', pg_catalog.to_jsonb(v_ids), 'orderEvent', v_event,
                                       'orderFrom', v_order.state);
end
$$;
--> statement-breakpoint
-- 11. What stands of each line says what ended too: it is neither held nor waited for.
drop function app.line_availability(text, uuid);
--> statement-breakpoint
create or replace function app.line_availability(p_kind text, p_id uuid)
 returns TABLE(line_id uuid, line_position integer, status text, expected_on date, qty_free numeric, qty_reserved numeric, qty_backordered numeric, qty_dispatched numeric, qty_ended numeric)
 language plpgsql
 stable SECURITY DEFINER
 set search_path = ''
as $$
#variable_conflict use_column
declare
  v_entity smallint;
  v_state text;
  v_allowed boolean := false;
  v_counts boolean;
begin
  if app.user_id() is null then
    raise exception 'availability needs a request context' using errcode = '42501';
  end if;
  v_counts := app.has_perm('inventory.stock.read:entity');
  if p_kind = 'quote' then
    select q.entity_id, null::text,
           v_counts or (app.has_perm('sales.quote.create:own')
                        and app.scope_ok('crm.lead.read', o.owner_id, o.team_id))
      into v_entity, v_state, v_allowed
      from public.quotes q join public.opportunities o on o.id = q.opportunity_id
     where q.id = p_id;
  elsif p_kind = 'order' then
    select so.entity_id, so.state,
           v_counts or (app.has_perm('sales.quote.create:own')
                        and case when so.opportunity_id is not null
                                 then app.scope_ok('crm.lead.read', o.owner_id, o.team_id)
                                 else ae.account_id is not null
                                      and app.scope_ok('crm.account.read', ae.owner_id, ae.team_id) end)
      into v_entity, v_state, v_allowed
      from public.sales_orders so
      left join public.opportunities o on o.id = so.opportunity_id
      left join public.account_entities ae on so.opportunity_id is null
                                          and ae.account_id = so.account_id
                                          and ae.entity_id = so.entity_id
     where so.id = p_id;
  else
    raise exception 'availability is for a quote or an order' using errcode = '22023';
  end if;
  if v_entity is null or not (v_entity = any (coalesce(app.entity_ids(), '{}'::int[])))
     or not coalesce(v_allowed, false) then
    raise exception 'the document is not readable here' using errcode = '42501';
  end if;
  if v_state = 'cancelled' then
    return;
  end if;

  if p_kind = 'order' and v_state <> 'draft' then
    -- Dispatched is what left the hub and has not come back: what was delivered less what was
    -- returned (app.order_line_delivered()), and what is on the road (the picked quantity of the
    -- order's dispatches in transit, leftovers included); a kit line's, the whole kits its
    -- components make. Ended is what came back and was credited. Held is what is neither waiting,
    -- dispatched nor ended: goods picked or ready to leave are still in the hub.
    return query
      with dv as (
        select g.sales_order_line_id, g.item_id, sum(g.qty) as gone
          from (select d.sales_order_line_id, d.item_id, d.qty_delivered - d.qty_returned as qty
                  from app.order_line_delivered(p_id) d
                union all
                select dl.sales_order_line_id, dl.item_id, dl.qty_picked
                  from public.dispatches t
                  join public.dispatch_lines dl on dl.dispatch_id = t.id
                 where t.sales_order_id = p_id and t.state = 'in_transit'
                   and dl.sales_order_line_id is not null) g
         group by g.sales_order_line_id, g.item_id)
      select l.id, l.position,
             case when l.qty_backordered = 0 then 'covered'
                  when l.qty_backordered >= l.qty then 'short'
                  else 'partly_covered' end,
             null::date,
             null::numeric,
             case when v_counts and not h.hidden
                  then greatest(0, l.qty - l.qty_backordered - coalesce(k.done, 0)) end,
             case when v_counts and not h.hidden then l.qty_backordered end,
             case when v_counts and not h.hidden then coalesce(k.gone, 0) end,
             case when v_counts and not h.hidden then coalesce(k.done, 0) - coalesce(k.gone, 0) end
        from public.sales_order_lines l
        cross join lateral (
          select coalesce(bool_or(app.stock_count_hides(v_entity, x.item_id)), false) as hidden
            from (select l.item_id where l.item_id is not null
                  union all
                  select kc.item_id from public.kit_components kc where kc.kit_id = l.kit_id) x) h
        cross join lateral (
          select min(case when l.kit_id is null then coalesce(dv.gone, 0)
                          else pg_catalog.floor(coalesce(dv.gone, 0) * l.qty / n.qty_needed) end) as gone,
                 min(case when l.kit_id is null then coalesce(dv.gone, 0) + n.qty_ended
                          else pg_catalog.floor((coalesce(dv.gone, 0) + n.qty_ended) * l.qty
                                                / n.qty_needed) end) as done
            from public.reservation_needs n
            left join dv on dv.sales_order_line_id = n.sales_order_line_id and dv.item_id = n.item_id
           where n.sales_order_line_id = l.id) k
       where l.sales_order_id = p_id
         and exists (select 1 from public.reservation_needs n where n.sales_order_line_id = l.id)
       order by l.position;
    return;
  end if;

  return query
    select a.line_id, a.line_position, a.status, a.expected_on, a.qty_free,
           null::numeric, null::numeric, null::numeric, null::numeric
      from app.free_availability(
             v_entity,
             (select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
                        'line_id', x.id, 'position', x.position, 'item_id', x.item_id,
                        'kit_id', x.kit_id, 'qty', x.qty)), '[]'::jsonb)
                from (select ql.id, ql.position, ql.item_id, ql.kit_id, ql.qty
                        from public.quote_lines ql where p_kind = 'quote' and ql.quote_id = p_id
                      union all
                      select sl.id, sl.position, sl.item_id, sl.kit_id, sl.qty
                        from public.sales_order_lines sl
                       where p_kind = 'order' and sl.sales_order_id = p_id) x),
             v_counts) a;
end
$$;
--> statement-breakpoint
revoke all on function app.line_availability(text, uuid)
  from public, app_user, app_reader, readonly_reporter, auth_service, outbox_publisher, webhook_receiver;
--> statement-breakpoint
grant execute on function app.line_availability(text, uuid) to app_user, app_reader;
--> statement-breakpoint
-- 12. The material of a job falls by what came back, at the cost it had left with.
create or replace function app.job_cost_from_movement()
 returns trigger
 language plpgsql
 security definer
 set search_path = ''
as $$
declare
  v_move record;
begin
  select m.id, m.entity_id, case when m.reason = 'issue' then m.qty else -m.qty end as qty,
         m.moved_at, m.moved_by, d.sales_order_id
    into v_move
    from public.stock_movements m
    left join public.stock_returns r on m.ref_type = 'stock_return' and r.id = m.ref_id
    join public.dispatches d on d.entity_id = m.entity_id
                            and d.id = case m.ref_type when 'dispatch' then m.ref_id else r.dispatch_id end
   where m.id = new.movement_id and d.sales_order_id is not null
     and (m.reason = 'issue' and m.ref_type = 'dispatch'
          or m.reason = 'return_customer' and m.ref_type = 'stock_return' and m.from_bin_id is null);
  if found then
    perform app.job_cost_entry_add(
      v_move.entity_id, null, v_move.sales_order_id, 'material',
      pg_catalog.round(v_move.qty * new.unit_cost, 2),
      (pg_catalog.timezone('Asia/Kolkata', v_move.moved_at))::date,
      'stock_movement', v_move.id, v_move.moved_by);
  end if;
  return null;
end
$$;
--> statement-breakpoint
create or replace function app.job_costs_backfill(p_orders uuid[])
 returns void
 language plpgsql
 security definer
 set search_path = ''
as $$
begin
  perform app.job_cost_entry_add(
            m.entity_id, null, d.sales_order_id, 'material', pg_catalog.round(m.qty * k.unit_cost, 2),
            (pg_catalog.timezone('Asia/Kolkata', m.moved_at))::date, 'stock_movement', m.id,
            m.moved_by)
     from public.stock_movements m
     join public.stock_movement_costs k on k.movement_id = m.id
     join public.dispatches d on d.id = m.ref_id and d.entity_id = m.entity_id
    where m.reason = 'issue' and m.ref_type = 'dispatch' and d.sales_order_id is not null
      and (p_orders is null or d.sales_order_id = any (p_orders));
  perform app.job_cost_entry_add(
            m.entity_id, null, d.sales_order_id, 'material',
            -pg_catalog.round(m.qty * k.unit_cost, 2),
            (pg_catalog.timezone('Asia/Kolkata', m.moved_at))::date, 'stock_movement', m.id,
            m.moved_by)
     from public.stock_movements m
     join public.stock_movement_costs k on k.movement_id = m.id
     join public.stock_returns r on r.id = m.ref_id and r.entity_id = m.entity_id
     join public.dispatches d on d.id = r.dispatch_id and d.entity_id = r.entity_id
    where m.reason = 'return_customer' and m.ref_type = 'stock_return' and m.from_bin_id is null
      and d.sales_order_id is not null
      and (p_orders is null or d.sales_order_id = any (p_orders));
  perform app.job_cost_entry_add(
            l.entity_id, l.project_id, null,
            case when l.kind = 'other_direct' then 'other' else 'labour' end, l.amount,
            (pg_catalog.timezone('Asia/Kolkata', l.created_at))::date, 'project_cost_line', l.id,
            l.created_by)
     from public.project_cost_lines l
     join public.projects pr on pr.id = l.project_id and pr.entity_id = l.entity_id
    where p_orders is null or pr.sales_order_id = any (p_orders);
  perform app.job_cost_entry_add(
            w.entity_id, null, o.order_id, 'warranty', w.replacement_cost,
            (pg_catalog.timezone('Asia/Kolkata', coalesce(r.moved_at, w.updated_at)))::date,
            'warranty_replacement', w.claim_id, c.updated_by)
     from public.warranty_claim_costs w
     join public.warranty_claims c on c.id = w.claim_id
    cross join lateral (select app.warranty_claim_order(w.claim_id) as order_id) o
     left join lateral (select m.moved_at from public.stock_movements m
                         where m.ref_type = 'warranty_claim' and m.ref_id = w.claim_id
                           and m.reason = 'warranty_replacement'
                         order by m.moved_at desc limit 1) r on true
    where w.replacement_cost is not null and o.order_id is not null
      and (p_orders is null or o.order_id = any (p_orders));
  perform app.job_cost_entry_add(
            w.entity_id, null, o.order_id, 'warranty', -w.supplier_credit_amount,
            (pg_catalog.timezone('Asia/Kolkata', w.updated_at))::date, 'warranty_credit',
            w.claim_id, c.updated_by)
     from public.warranty_claim_costs w
     join public.warranty_claims c on c.id = w.claim_id
    cross join lateral (select app.warranty_claim_order(w.claim_id) as order_id) o
    where w.supplier_credit_amount is not null and o.order_id is not null
      and (p_orders is null or o.order_id = any (p_orders));
  perform app.job_budget_take(so.id)
     from public.sales_orders so
    where so.confirmed_at is not null and (p_orders is null or so.id = any (p_orders));
end
$$;
--> statement-breakpoint
-- What came back before this.
do $$ begin
  perform app.job_cost_entry_add(
            m.entity_id, null, d.sales_order_id, 'material',
            -pg_catalog.round(m.qty * k.unit_cost, 2),
            (pg_catalog.timezone('Asia/Kolkata', m.moved_at))::date, 'stock_movement', m.id,
            m.moved_by)
     from public.stock_movements m
     join public.stock_movement_costs k on k.movement_id = m.id
     join public.stock_returns r on r.id = m.ref_id and r.entity_id = m.entity_id
     join public.dispatches d on d.id = r.dispatch_id and d.entity_id = r.entity_id
    where m.reason = 'return_customer' and m.ref_type = 'stock_return' and m.from_bin_id is null
      and d.sales_order_id is not null;
end $$;
--> statement-breakpoint
-- 13. Tally's match: a credit note may be more than the order owes where its goods were credited, and
--     may come after the order closed or was cancelled.
create or replace function app.recon_order(p_order uuid, p_lock boolean)
 returns jsonb
 language plpgsql
 security definer
 set search_path = ''
as $$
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
             'noteRoom', app.order_note_room(so.id)::numeric(14, 2)::text,
             'paidKept', app.order_paid_kept(so.id)::numeric(14, 2)::text,
             'goodsGone', app.order_goods_gone(so.id),
             'neverInvoiced', (select coalesce(sum(c.amount), 0)::numeric(14, 2)::text
                                 from public.order_goods_credited c
                                where c.sales_order_id = so.id and c.never_invoiced_at is not null),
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
create or replace function app.recon_candidates(p_entity smallint, p_buyer_order_no text, p_gstin text)
 returns jsonb
 language plpgsql
 stable SECURITY DEFINER
 set search_path = ''
as $$
declare
  v_no text := pg_catalog.upper(pg_catalog.btrim(coalesce(p_buyer_order_no, '')));
  v_result jsonb;
begin
  perform app.recon_caller(p_entity);
  with recursive up(named, id) as (
    select a.id, a.id from public.accounts a where p_gstin is not null and a.gstin = p_gstin
    union
    select u.named, cm.kept_account_id from public.customer_merges cm
      join up u on u.id = cm.merged_account_id
     where cm.undone_at is null),
  -- The customer kept now, with the customers of the GSTIN that were joined into it.
  joined(kept, named) as (
    select u.id, pg_catalog.array_agg(u.named) from up u
     where u.id <> u.named
       and not exists (select 1 from public.customer_merges cm
                        where cm.merged_account_id = u.id and cm.undone_at is null)
     group by u.id),
  found as (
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
    union all
    -- A customer joined into another: the orders it brought carry its own GSTIN in the accounts
    -- still, and so may the later ones when the customer kept has no GSTIN of its own.
    select so.id, 'sales_order', so.id, 'gstin', so.so_no
      from joined j
      join public.accounts k on k.id = j.kept
      join public.sales_orders so on so.account_id = k.id and so.entity_id = p_entity
     where so.state in ('confirmed', 'partially_dispatched', 'dispatched', 'invoiced')
       and (k.gstin is null
            or (k.gstin <> p_gstin
                and app.customer_of_record(k.id, 'allOrders', so.id) = any (j.named)))
  )
  select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
           'orderId', f.order_id, 'refType', f.ref_type, 'refId', f.ref_id, 'method', f.method,
           'number', f.number, 'soNo', so.so_no, 'state', so.state, 'accountId', so.account_id,
           'grandTotal', so.grand_total::numeric(14, 2)::text,
           'planned', exists (select 1 from public.payment_milestones m
                               where m.sales_order_id = so.id),
           'owed', app.recon_order_balance(so.id)::numeric(14, 2)::text,
           'noteRoom', app.order_note_room(so.id)::numeric(14, 2)::text)
           order by f.method, so.so_no, f.ref_type), '[]'::jsonb)
    into v_result
    from found f
    join public.sales_orders so on so.id = f.order_id;
  return v_result;
end
$$;
--> statement-breakpoint
create or replace function app.recon_order_state(p_order uuid, p_from text, p_to text)
 returns void
 language plpgsql
 security definer
 set search_path = ''
as $$
declare
  so public.sales_orders;
  v_linked boolean;
  v_gone boolean;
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
  v_gone := not v_linked and app.order_goods_gone(p_order);
  v_owed := app.recon_order_balance(p_order);
  if not (case
           when p_from = 'dispatched' and p_to = 'invoiced' then v_linked
           when p_from = 'invoiced' and p_to = 'closed' then v_owed = 0
           when p_from = 'invoiced' and p_to = 'dispatched' then not v_linked
           -- Every piece came back, was credited and was never invoiced: no sale is to come.
           when p_from = 'dispatched' and p_to = 'closed' then v_gone and v_owed = 0
           when p_from = 'closed' and p_to = 'invoiced' then v_owed <> 0 or not (v_linked or v_gone)
           else false end) then
    raise exception 'the order does not move that way' using errcode = 'check_violation';
  end if;
  update public.sales_orders x
     set state = p_to, state_changed_at = pg_catalog.now(), updated_by = app.user_id()
   where x.id = p_order;
end
$$;
--> statement-breakpoint
create or replace function app.recon_link(p_link jsonb)
 returns text
 language plpgsql
 security definer
 set search_path = ''
as $$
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
  v_credit_over numeric(14, 2) := coalesce((p_link ->> 'creditOver')::numeric(14, 2), 0);
  v_owed numeric;
  v_room numeric;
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
  -- back. A credit note is taken by a closed order whose goods were credited, and by a cancelled one that
  -- still has a sale.
  if v.type = 'credit_note' then
    v_room := app.order_note_room(v_order.id);
    v_owed := case when v_order.state = 'cancelled' then 0
                   else app.recon_order_balance(v_order.id) end;
  end if;
  if v_order.state not in ('confirmed', 'partially_dispatched', 'dispatched', 'invoiced')
     and not (v_order.state in ('cancelled', 'closed') and v.type = 'receipt' and v_part_of is null
              and v_method = 'buyer_order_no' and v_applied = 0)
     and not (v_order.state in ('cancelled', 'closed') and v.type = 'credit_note' and v_room > 0) then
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
    if v_applied <> 0 or v_over <> 0 or v_credit_over <> 0 or pg_catalog.jsonb_array_length(v_rows) <> 0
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
    if v_applied <= 0 or v_over <> 0 or v_credit_over <> 0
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
  elsif v.type = 'credit_note' then
    -- It pays what is owed; what is more was paid for the goods it credits, and is owed back.
    if v.amount > v_room or v_over <> 0 or v_applied <> least(v.amount, v_owed)
       or v_credit_over <> (case when v_order.state = 'cancelled' then 0
                                 else least(v.amount - v_applied, app.order_paid_kept(v_order.id)) end)
       or (select coalesce(sum((r ->> 'amount')::numeric(14, 2)), 0)
             from pg_catalog.jsonb_array_elements(v_rows) r) <> v_applied then
      raise exception 'a credit note is no more than its order has room for'
        using errcode = 'check_violation', constraint = 'reconciliation_amount_mismatch';
    end if;
  elsif v_applied + v_over <> v.amount or v_credit_over <> 0
        or (select coalesce(sum((r ->> 'amount')::numeric(14, 2)), 0)
              from pg_catalog.jsonb_array_elements(v_rows) r) <> v_applied then
    raise exception 'a receipt pays its amount'
      using errcode = 'check_violation', constraint = 'reconciliation_amount_mismatch';
  end if;
  insert into public.reconciliation_links
    (id, entity_id, tally_voucher_id, voucher_alter_id, sales_order_id, ref_type, ref_id, method,
     applied, over, credit_over, part_of_id, created_by)
  values (v_link, v.entity_id, v.id, v.alter_id, v_order.id, v_ref_type, v_ref, v_method,
          v_applied, v_over, v_credit_over, v_part_of, app.user_id());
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
-- 14. app.order_goods_never_invoiced(): Accounts say of a return's credited goods that they were never
--     invoiced, so no credit note is to come: their value is taken off what the order still pays, and
--     what of it the customer had paid is owed back. The domain says which payments are lowered; this holds
--     them to the value.
create function app.order_goods_never_invoiced(p_id uuid, p_note text, p_rows jsonb, p_over numeric)
returns void
language plpgsql security definer set search_path = '' as $$
declare
  c public.order_goods_credited;
  v_rows jsonb := coalesce(p_rows, '[]'::jsonb);
  v_owed numeric;
  v_off numeric;
  v_n integer;
begin
  if app.request_is_person() is not true or not app.has_perm('finance.payment.write:entity') then
    raise exception 'a person with finance.payment.write is required' using errcode = '42501';
  end if;
  select * into c from public.order_goods_credited x
   where x.id = p_id and x.entity_id = any (coalesce(app.entity_ids(), '{}'::int[]));
  if not found then
    raise exception 'the goods are not of the request' using errcode = '42501';
  end if;
  perform 1 from public.sales_orders so where so.id = c.sales_order_id for update;
  if not exists (select 1 from public.order_credit_notes_due x where x.credited_id = p_id) then
    raise exception 'no credit note waits for these goods'
      using errcode = '40001', constraint = 'order_goods_credited_answered';
  end if;
  v_owed := app.recon_order_balance(c.sales_order_id);
  select coalesce(sum(case when r ->> 'state' = 'cancelled' then m.amount
                           else m.amount - (r ->> 'amount')::numeric(14, 2) end), 0)
    into v_off
    from pg_catalog.jsonb_array_elements(v_rows) r
    join public.payment_milestones m on m.id = (r ->> 'id')::uuid and m.sales_order_id = c.sales_order_id;
  if exists (select 1 from pg_catalog.jsonb_array_elements(v_rows) r
               left join public.payment_milestones m
                 on m.id = (r ->> 'id')::uuid and m.sales_order_id = c.sales_order_id
              where m.id is null or m.state not in ('pending', 'due', 'part_paid')
                 or case r ->> 'state'
                      when 'cancelled' then m.paid_amount <> 0
                      when 'paid' then m.paid_amount = 0
                                       or (r ->> 'amount')::numeric(14, 2) <> m.paid_amount
                      else r ->> 'state' <> m.state or (r ->> 'amount')::numeric(14, 2) <= m.paid_amount
                           or (r ->> 'amount')::numeric(14, 2) >= m.amount end)
     or (select count(distinct r ->> 'id') from pg_catalog.jsonb_array_elements(v_rows) r)
        <> pg_catalog.jsonb_array_length(v_rows)
     or v_off <> least(c.amount, v_owed)
     or p_over is distinct from least(c.amount - v_off, app.order_paid_kept(c.sales_order_id)) then
    raise exception 'the value of the goods is taken off the order, no more and no less'
      using errcode = '40001', constraint = 'order_goods_credited_answered';
  end if;
  update public.payment_milestones m
     set amount = case when r ->> 'state' = 'cancelled' then m.amount
                       else (r ->> 'amount')::numeric(14, 2) end,
         state = r ->> 'state', updated_by = app.user_id()
    from pg_catalog.jsonb_array_elements(v_rows) r
   where m.id = (r ->> 'id')::uuid and m.sales_order_id = c.sales_order_id;
  get diagnostics v_n = row_count;
  if v_n <> pg_catalog.jsonb_array_length(v_rows) then
    raise exception 'a payment changed while the goods were taken off' using errcode = '40001';
  end if;
  update public.order_goods_credited
     set never_invoiced_at = pg_catalog.now(), never_invoiced_by = app.user_id(),
         note = pg_catalog.btrim(p_note), over = p_over, updated_by = app.user_id(),
         updated_at = pg_catalog.now()
   where id = p_id;
end
$$;
--> statement-breakpoint
revoke all on function app.order_goods_never_invoiced(uuid, text, jsonb, numeric)
  from public, app_user, app_reader, readonly_reporter, auth_service, outbox_publisher, webhook_receiver;
--> statement-breakpoint
grant execute on function app.order_goods_never_invoiced(uuid, text, jsonb, numeric) to app_user;
--> statement-breakpoint
-- 15. A dealer's room for credit counts nothing of goods that came back and were never invoiced.
create or replace function app.dealer_credit_figures(p_entity smallint, p_account uuid, p_exclude uuid)
 returns TABLE(credit_limit numeric, credit_days integer, terms_at timestamp with time zone, outstanding numeric, oldest_unpaid_invoice_date date, oldest_unpaid_invoice_no text, as_of date, confirmed_unpaid numeric)
 language plpgsql
 stable
 set search_path = ''
as $$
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
             (select coalesce(sum(so.grand_total
                       - coalesce((select sum(c.amount) from public.order_goods_credited c
                                where c.sales_order_id = so.id and c.never_invoiced_at is not null), 0)), 0::numeric)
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
           (select coalesce(sum(greatest(so.grand_total - coalesce(s.invoiced, 0)
                     - coalesce((select sum(c.amount) from public.order_goods_credited c
                                where c.sales_order_id = so.id and c.never_invoiced_at is not null), 0), 0)), 0::numeric)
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
 language plpgsql
 stable SECURITY DEFINER
 set search_path = ''
as $$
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
    ), never as materialized (
      -- What came back and was never invoiced.
      select c.sales_order_id as order_id, sum(c.amount) as total
        from public.order_goods_credited c
       where c.entity_id = any (p_entities) and c.never_invoiced_at is not null
       group by c.sales_order_id
    ), confirmed as (
      -- What of the confirmed orders is not yet in that figure: beside Tally's balance the part not
      -- invoiced, else those confirmed after the figure was entered or its day.
      select f.entity_id, f.id,
             sum(case when f.from_tally
                      then greatest(so.grand_total - coalesce(n.total, 0) - coalesce(w.total, 0), 0)
                      else so.grand_total - coalesce(w.total, 0) end) as total
        from figure f
        join public.sales_orders so on so.entity_id = f.entity_id and so.account_id = f.id
        left join invoiced n on n.order_id = so.id
        left join never w on w.order_id = so.id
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
