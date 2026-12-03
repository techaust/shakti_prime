-- R2 returns and the surplus pool (docs/03-roadmap-appendix/phase3.md §9.1,
-- docs/runs/phase3/r2-returns-surplus.md): row security and grants of stock_returns, their lines and
-- serials and surplus_pool; the ledger reasons R2 opens in X4's registry; the cost rule of
-- app.stock_move() that keeps leftover stock at zero value (the lead, 01-12-2026, point 12 (a));
-- the surplus bin rule of app.bins_guard(); the helper the order's delivered quantity is read from;
-- the dispatch definers that deliver, depart and cancel with leftover lots; and the definers that
-- make, receive, send, decide and cancel a return and log, reuse, unhold and write off leftovers.
--
-- Every write to the four tables goes through these definers: no request role may insert, update
-- or delete a row. Each definer checks its grant itself.
--
-- The lock order of every R2 path is D2's: the sales order or the purchase order (for update),
-- then the dispatch or the return (for update), then H1's order (hubs for share by id, bins for
-- share by id, balances for update by company, hub, bin and item), then the reservations, then the
-- leftover lots (by id). app.stock_move() takes H1's order for what it touches.

-- 1. Timestamps.
create trigger set_updated_at before update on stock_returns for each row execute function app.set_updated_at();
--> statement-breakpoint
create trigger set_updated_at before update on stock_return_lines for each row execute function app.set_updated_at();
--> statement-breakpoint
create trigger set_updated_at before update on stock_return_serials for each row execute function app.set_updated_at();
--> statement-breakpoint
create trigger set_updated_at before update on surplus_pool for each row execute function app.set_updated_at();
--> statement-breakpoint

-- 2. Row security. A return is read in its company with inventory.stock.read, a supplier return
--    also with procurement.grn.write (who sends it); its lines and serials with it. Leftover stock
--    is read in its company with inventory.stock.read. None of them holds a cost or a rate.
alter table stock_returns enable row level security;
--> statement-breakpoint
alter table stock_returns force row level security;
--> statement-breakpoint
alter table stock_return_lines enable row level security;
--> statement-breakpoint
alter table stock_return_lines force row level security;
--> statement-breakpoint
alter table stock_return_serials enable row level security;
--> statement-breakpoint
alter table stock_return_serials force row level security;
--> statement-breakpoint
alter table surplus_pool enable row level security;
--> statement-breakpoint
alter table surplus_pool force row level security;
--> statement-breakpoint
create policy stock_returns_read on stock_returns for select to app_user, app_reader using (
  entity_id = any ((select app.entity_ids())::int[])
  and ((select app.has_perm('inventory.stock.read:entity'))
       or (kind = 'supplier' and (select app.has_perm('procurement.grn.write:entity')))));
--> statement-breakpoint
create policy stock_return_lines_read on stock_return_lines for select to app_user, app_reader using (
  entity_id = any ((select app.entity_ids())::int[])
  and exists (select 1 from stock_returns r where r.id = stock_return_lines.return_id));
--> statement-breakpoint
create policy stock_return_serials_read on stock_return_serials for select to app_user, app_reader using (
  entity_id = any ((select app.entity_ids())::int[])
  and exists (select 1 from stock_returns r where r.id = stock_return_serials.return_id));
--> statement-breakpoint
create policy surplus_pool_read on surplus_pool for select to app_user, app_reader using (
  entity_id = any ((select app.entity_ids())::int[])
  and (select app.has_perm('inventory.stock.read:entity')));
--> statement-breakpoint
revoke all on stock_returns, stock_return_lines, stock_return_serials, surplus_pool
  from public, app_user, app_reader, readonly_reporter, auth_service, outbox_publisher, webhook_receiver;
--> statement-breakpoint
grant select on stock_returns, stock_return_lines, stock_return_serials, surplus_pool to app_user, app_reader;
--> statement-breakpoint

-- 3. The ledger rows R2 opens in X4's registry, by inserts as X4's migration says (R3's and H1's
--    rows untouched):
--    surplus_in       in, with_customer or scrapped -> in_stock   inventory.stock.adjust:entity
--                     (a delivered serial back as a leftover, or a returned one written off and kept)
--    surplus_out      out, in_stock -> in_transit                 inventory.dispatch.write:entity
--                     (leftovers leaving with a dispatch, past its e-way bill gate)
--    return_customer  transfer, faulty -> in_stock                (R3's grant, inventory.warranty.write)
--                     (found sound: quarantine to storage)
--                     out, faulty -> scrapped                     (written off from quarantine)
--    return_supplier  transfer, in_stock -> faulty                (R3's grant, procurement.po.write)
--                     (set aside into the hub's quarantine bin, from where R3's `out` row sends it)
--    None is reversible: a return or a reuse is undone by its own document, never a reversal.
insert into app.stock_reason_grants (reason, permission, reversible, opened_by) values
  ('surplus_in', 'inventory.stock.adjust:entity', false, 'r2-returns-surplus'),
  ('surplus_out', 'inventory.dispatch.write:entity', false, 'r2-returns-surplus')
on conflict (reason) do nothing;
--> statement-breakpoint
insert into app.stock_reason_moves (reason, direction, from_states, creates, to_state, opened_by) values
  ('surplus_in', 'in', '{with_customer,scrapped}', false, 'in_stock', 'r2-returns-surplus'),
  ('surplus_out', 'out', '{in_stock}', false, 'in_transit', 'r2-returns-surplus'),
  ('return_customer', 'transfer', '{faulty}', false, 'in_stock', 'r2-returns-surplus'),
  ('return_customer', 'out', '{faulty}', false, 'scrapped', 'r2-returns-surplus'),
  ('return_supplier', 'transfer', '{in_stock}', false, 'faulty', 'r2-returns-surplus')
on conflict (reason, direction, reverses_reason) do nothing;
--> statement-breakpoint
--    R3's `return_supplier` `out` row also takes a serial `in_stock`, so a serial received into a
--    quarantine bin of the hub (goods dead on arrival) goes back to its supplier from where it is:
--    no transfer can set it aside into the bin it is already in. The one change to another slice's
--    row, the lead's call on R2's review (fix 3, 03-12-2026); app.stock_return_send() still sets
--    aside every serial outside a quarantine bin first, and R3's warranty paths send only `faulty`.
update app.stock_reason_moves set from_states = '{faulty,in_stock}'
 where reason = 'return_supplier' and direction = 'out' and reverses_reason = '';
--> statement-breakpoint

-- 4. A batch line also says whether it touches a surplus bin.
alter type app.stock_line add attribute surplus boolean;
--> statement-breakpoint

-- 5. app.stock_move(): H2's definer (the reservations migration, main's latest), with the cost
--    rule of R2 and nothing else (the lead, 01-12-2026, point 12 (a): a cost rule, as H2's change
--    was a reservation rule; X4's registry still opens every reason):
--    a. a line into or out of a `surplus` bin is costed at zero (its stock_movement_costs row 0)
--       and changes neither moving_avg_cost nor last_positive_avg_cost;
--    b. the on-hand quantity the average is weighed by leaves the surplus bins out;
--    c. a line touching a surplus bin is refused (stock_surplus_bin) unless it is a surplus_in or
--       an adjust_gain into it, a surplus_out, damage or an adjust_loss out of it, or a count
--       either way; a surplus_in into any other bin and a surplus_out out of any other are refused
--       alike, so no transfer or reversal moves stock between a surplus bin and a costed one.
create or replace function app.stock_move(p_movements jsonb)
  returns uuid[]
  language plpgsql volatile security definer set search_path = '' as $$
declare
  v_actor uuid := app.user_id();
  v_entities int[] := coalesce(app.entity_ids(), '{}'::int[]);
  v_batch uuid := app.uuid_v7();
  v_request text := nullif(pg_catalog.current_setting('app.request_id', true), '');
  v_has_stocked boolean;
  v_lines app.stock_line[] := '{}';
  v_line app.stock_line;
  v_el jsonb;
  v_ord integer := 0;
  v_ids uuid[] := '{}';
  v_reason text;
  v_perm text;
  v_reverses text;
  v_keyed boolean;
  v_rev_perm text;
  v_rev_ok boolean;
  v_item_active boolean;
  v_item_tracked boolean;
  v_stocked boolean;
  v_from_kind text;
  v_from_pair_a uuid;
  v_from_pair_b uuid;
  v_to_kind text;
  v_to_pair_a uuid;
  v_to_pair_b uuid;
  v_from_surplus boolean;
  v_to_surplus boolean;
  v_orig record;
  v_serial record;
  v_serial_ids uuid[] := '{}';
  v_entity int;
  v_ref uuid;
  v_have numeric(12, 3);
  v_reserved numeric(12, 3);
  v_onhand numeric(14, 3);
  v_avg numeric(14, 4);
  v_last numeric(14, 4);
  v_cost numeric(14, 4);
  v_new_avg numeric(14, 4);
  v_movement uuid;
  v_sku text;
  v_bin_code text;
begin
  if v_actor is null then
    raise exception 'a stock movement needs a request context' using errcode = '42501';
  end if;
  if p_movements is null or pg_catalog.jsonb_typeof(p_movements) <> 'array'
     or pg_catalog.jsonb_array_length(p_movements) = 0 then
    perform app.stock_refuse('stock_batch_empty');
  end if;
  if pg_catalog.jsonb_array_length(p_movements) > 10000 then
    perform app.stock_refuse('stock_batch_too_large');
  end if;
  -- items.is_stocked arrives with C5: read where present, else every item is stocked.
  select exists (select 1 from pg_catalog.pg_attribute a
                  where a.attrelid = 'public.items'::pg_catalog.regclass
                    and a.attname = 'is_stocked' and not a.attisdropped)
    into v_has_stocked;

  -- Pass 1: shape, grant, company, bins, item and serial, before any lock.
  for v_el in select e from pg_catalog.jsonb_array_elements(p_movements) as e loop
    v_ord := v_ord + 1;
    v_line := null;
    v_line.ord := v_ord;
    v_reason := v_el ->> 'reason';
    v_line.reason := v_reason;
    v_reverses := '';
    select g.permission into v_perm
      from app.stock_reason_grants g where g.reason = v_reason;
    if v_perm is null then
      perform app.stock_refuse('stock_reason_not_open', pg_catalog.jsonb_build_object('line', v_ord));
    end if;
    -- A reversal's grant waits for its move row, below.
    if v_reason <> 'reversal' and not app.has_perm(v_perm) then
      raise exception '% is required for a % movement', v_perm, v_reason using errcode = '42501';
    end if;
    v_line.ref_type := nullif(pg_catalog.btrim(v_el ->> 'ref_type'), '');
    v_line.note := nullif(pg_catalog.btrim(v_el ->> 'note'), '');
    v_line.ref_id := (v_el ->> 'ref_id')::uuid;
    v_line.account_id := (v_el ->> 'account_id')::uuid;
    v_line.site_id := (v_el ->> 'site_id')::uuid;
    v_line.delivered_at := (v_el ->> 'delivered_at')::timestamptz;
    v_line.warranty_until := (v_el ->> 'warranty_until')::date;
    if (v_line.ref_type is null) <> (v_line.ref_id is null)
       or pg_catalog.char_length(coalesce(v_line.ref_type, '')) > 40
       or pg_catalog.char_length(coalesce(v_line.note, '')) > 300 then
      perform app.stock_refuse('stock_movement_shape', pg_catalog.jsonb_build_object('line', v_ord));
    end if;

    if v_reason = 'reversal' then
      -- Everything but the reference comes from the movement reversed.
      v_line.reverses_id := (v_el ->> 'reverses_id')::uuid;
      select m.entity_id, m.item_id, m.serial_id, m.from_bin_id, m.to_bin_id, m.qty, m.reason,
             c.unit_cost,
             exists (select 1 from public.stock_movements r where r.reverses_id = m.id) as reversed
        into v_orig
        from public.stock_movements m
        left join public.stock_movement_costs c on c.movement_id = m.id
       where m.id = v_line.reverses_id;
      if not found or not (v_orig.entity_id = any (v_entities)) then
        perform app.stock_refuse('stock_movement_missing', pg_catalog.jsonb_build_object('line', v_ord));
      end if;
      v_reverses := v_orig.reason;
      v_line.entity_id := v_orig.entity_id;
      v_line.item_id := v_orig.item_id;
      v_line.serial_id := v_orig.serial_id;
      v_line.from_bin := v_orig.to_bin_id;
      v_line.to_bin := v_orig.from_bin_id;
      v_line.qty := v_orig.qty;
      v_line.unit_cost := v_orig.unit_cost;
    else
      if v_el ? 'reverses_id' and v_el ->> 'reverses_id' is not null then
        perform app.stock_refuse('stock_movement_shape', pg_catalog.jsonb_build_object('line', v_ord));
      end if;
      v_line.entity_id := (v_el ->> 'entity_id')::smallint;
      v_line.item_id := (v_el ->> 'item_id')::uuid;
      v_line.serial_id := (v_el ->> 'serial_id')::uuid;
      v_line.serial_no := nullif(pg_catalog.btrim(v_el ->> 'serial_no'), '');
      v_line.from_bin := (v_el ->> 'from_bin_id')::uuid;
      v_line.to_bin := (v_el ->> 'to_bin_id')::uuid;
      v_line.qty := (v_el ->> 'qty')::numeric(12, 3);
      v_line.unit_cost := (v_el ->> 'unit_cost')::numeric(14, 4);
      if v_line.entity_id is null or v_line.item_id is null or v_line.qty is null or v_line.qty <= 0
         or (v_line.from_bin is null and v_line.to_bin is null)
         or v_line.from_bin is not distinct from v_line.to_bin
         or (v_line.serial_id is not null and v_line.serial_no is not null)
         or (v_line.unit_cost is not null and (v_line.from_bin is not null or v_line.unit_cost < 0)) then
        perform app.stock_refuse('stock_movement_shape', pg_catalog.jsonb_build_object('line', v_ord));
      end if;
    end if;

    -- The line's direction (into a bin, out of a bin, or between two) and its serial's move: the
    -- reason's row for it, a reversal's keyed by the reason it reverses before H1's for any reason.
    select m.from_states, m.creates, m.to_state, m.reverses_reason <> ''
      into v_line.move_from, v_line.move_creates, v_line.move_to, v_keyed
      from app.stock_reason_moves m
     where m.reason = v_reason
       and m.direction = case when v_line.from_bin is null then 'in'
                              when v_line.to_bin is null then 'out' else 'transfer' end
       and m.reverses_reason in ('', v_reverses)
     order by m.reverses_reason desc
     limit 1;
    if not found then
      perform app.stock_refuse('stock_movement_shape', pg_catalog.jsonb_build_object('line', v_ord));
    end if;
    if v_reason = 'reversal' then
      -- The reversed reason's grant when its own row moves the line, else the reversal row's.
      select g.permission, g.reversible into v_rev_perm, v_rev_ok
        from app.stock_reason_grants g where g.reason = v_reverses;
      if v_keyed and v_rev_perm is not null then
        v_perm := v_rev_perm;
      end if;
      if not app.has_perm(v_perm) then
        raise exception '% is required for a % movement', v_perm, v_reason using errcode = '42501';
      end if;
      if not coalesce(v_rev_ok, false) then
        perform app.stock_refuse('stock_reversal_not_allowed', pg_catalog.jsonb_build_object('line', v_ord));
      end if;
      if v_orig.reversed then
        perform app.stock_refuse('stock_already_reversed', pg_catalog.jsonb_build_object('line', v_ord));
      end if;
    end if;

    if not (v_line.entity_id = any (v_entities)) then
      raise exception 'company % is outside the request', v_line.entity_id using errcode = '42501';
    end if;

    -- The bins: present, in use, and a transit bin only with a hub of its pair.
    v_from_kind := null;
    v_to_kind := null;
    if v_line.from_bin is not null then
      select b.warehouse_id, b.kind, b.pair_a, b.pair_b
        into v_line.from_hub, v_from_kind, v_from_pair_a, v_from_pair_b
        from app.stock_bin(v_line.from_bin) b;
    end if;
    if v_line.to_bin is not null then
      select b.warehouse_id, b.kind, b.pair_a, b.pair_b
        into v_line.to_hub, v_to_kind, v_to_pair_a, v_to_pair_b
        from app.stock_bin(v_line.to_bin) b;
    end if;
    if v_from_kind is not null and v_to_kind is not null
       and ((v_from_kind = 'transit' and v_to_kind = 'transit')
            or (v_from_kind = 'transit' and v_line.to_hub is distinct from v_from_pair_a
                and v_line.to_hub is distinct from v_from_pair_b)
            or (v_to_kind = 'transit' and v_line.from_hub is distinct from v_to_pair_a
                and v_line.from_hub is distinct from v_to_pair_b)) then
      perform app.stock_refuse('stock_transit_pair', pg_catalog.jsonb_build_object('line', v_ord));
    end if;

    -- R2: a surplus bin holds leftover stock at zero value, apart from the costed stock. Only a
    -- surplus_in or an adjust_gain enters one, only a surplus_out, damage or an adjust_loss leaves
    -- one, and a count either way; a surplus_in or a surplus_out touches no other bin. So no
    -- transfer or reversal moves stock between a surplus bin and a costed one.
    v_from_surplus := coalesce(v_from_kind = 'surplus', false);
    v_to_surplus := coalesce(v_to_kind = 'surplus', false);
    v_line.surplus := v_from_surplus or v_to_surplus;
    if (v_line.surplus or v_reason in ('surplus_in', 'surplus_out'))
       and not ((v_to_surplus and v_line.from_bin is null
                 and v_reason in ('surplus_in', 'adjust_gain', 'count'))
                or (v_from_surplus and v_line.to_bin is null
                    and v_reason in ('surplus_out', 'damage', 'adjust_loss', 'count'))) then
      perform app.stock_refuse('stock_surplus_bin', pg_catalog.jsonb_build_object('line', v_ord));
    end if;

    -- The item: in the catalogue, active and stocked.
    select i.is_active and i.archived_at is null, i.is_serial_tracked, i.sku
      into v_item_active, v_item_tracked, v_sku
      from public.items i where i.id = v_line.item_id;
    if not found then
      perform app.stock_refuse('stock_item_missing', pg_catalog.jsonb_build_object('line', v_ord));
    end if;
    if not v_item_active then
      perform app.stock_refuse('stock_item_inactive',
        pg_catalog.jsonb_build_object('line', v_ord, 'itemId', v_line.item_id, 'sku', v_sku));
    end if;
    if v_has_stocked then
      execute 'select is_stocked from public.items where id = $1' into v_stocked using v_line.item_id;
      if not coalesce(v_stocked, true) then
        perform app.stock_refuse('stock_item_not_stocked',
          pg_catalog.jsonb_build_object('line', v_ord, 'itemId', v_line.item_id, 'sku', v_sku));
      end if;
    end if;
    v_line.tracked := v_item_tracked;

    -- The serial: one per movement of a tracked item, none for an untracked one.
    if not v_item_tracked then
      if v_line.serial_id is not null or v_line.serial_no is not null then
        perform app.stock_refuse('stock_serial_untracked',
          pg_catalog.jsonb_build_object('line', v_ord, 'itemId', v_line.item_id, 'sku', v_sku));
      end if;
    else
      if v_line.qty <> 1 then
        perform app.stock_refuse('stock_serial_qty',
          pg_catalog.jsonb_build_object('line', v_ord, 'itemId', v_line.item_id, 'sku', v_sku));
      end if;
      if v_line.serial_id is null and v_line.serial_no is null then
        perform app.stock_refuse('stock_serial_required',
          pg_catalog.jsonb_build_object('line', v_ord, 'itemId', v_line.item_id, 'sku', v_sku));
      end if;
      if v_line.serial_id is null then
        select s.id, s.entity_id into v_serial from public.serials s
         where s.item_id = v_line.item_id and pg_catalog.lower(s.serial_no) = pg_catalog.lower(v_line.serial_no);
        if found then
          if v_serial.entity_id <> v_line.entity_id then
            -- Another company's serial is never named to this one: its number is taken for a new
            -- serial, and unknown to a movement of one.
            perform app.stock_refuse(case when v_line.move_creates
                                          then 'stock_serial_exists' else 'stock_serial_unknown' end,
              pg_catalog.jsonb_build_object('line', v_ord, 'serialNo', v_line.serial_no));
          end if;
          v_line.serial_id := v_serial.id;
        elsif not v_line.move_creates then
          perform app.stock_refuse('stock_serial_unknown',
            pg_catalog.jsonb_build_object('line', v_ord, 'serialNo', v_line.serial_no));
        end if;
      else
        if not exists (select 1 from public.serials s
                        where s.id = v_line.serial_id and s.entity_id = v_line.entity_id
                          and s.item_id = v_line.item_id) then
          perform app.stock_refuse('stock_serial_unknown', pg_catalog.jsonb_build_object('line', v_ord));
        end if;
      end if;
      if v_line.serial_id is not null then
        v_serial_ids := v_serial_ids || v_line.serial_id;
      end if;
    end if;

    -- A delivery's customer: only on a line whose serial goes to a customer, and one the line's
    -- company knows, with a site of that customer.
    if v_line.account_id is not null or v_line.site_id is not null
       or v_line.delivered_at is not null or v_line.warranty_until is not null then
      if not v_line.tracked or v_line.move_to is distinct from 'with_customer'
         or (v_line.site_id is not null and v_line.account_id is null) then
        perform app.stock_refuse('stock_movement_shape', pg_catalog.jsonb_build_object('line', v_ord));
      end if;
      if (v_line.account_id is not null
          and not exists (select 1 from public.account_entities ae
                           where ae.account_id = v_line.account_id and ae.entity_id = v_line.entity_id))
         or (v_line.site_id is not null
             and not exists (select 1 from public.customer_sites s
                              where s.id = v_line.site_id and s.account_id = v_line.account_id)) then
        perform app.stock_refuse('stock_customer_missing', pg_catalog.jsonb_build_object('line', v_ord));
      end if;
    end if;
    v_lines := v_lines || v_line;
  end loop;

  -- Opening stock once per company, unless the earlier one is reversed whole: an opening batch is
  -- the movements of one reference (an import job posts its rows batch by batch under its own
  -- id), so a company's unreversed opening movement of another reference, or of none, refuses it,
  -- and so does a batch whose opening lines name two references (or one and none) for a company.
  for v_entity in select l.entity_id from pg_catalog.unnest(v_lines) l
                   where l.reason = 'opening' group by l.entity_id
                  having count(distinct coalesce(l.ref_id::text, '')) > 1 loop
    perform app.stock_refuse('opening_stock_posted', pg_catalog.jsonb_build_object('entityId', v_entity));
  end loop;
  for v_entity, v_ref in select distinct l.entity_id, l.ref_id from pg_catalog.unnest(v_lines) l
                          where l.reason = 'opening' order by 1, 2 loop
    perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtext('app.stock_move.opening'), v_entity);
    if exists (select 1 from public.stock_movements m
                where m.entity_id = v_entity and m.reason = 'opening'
                  and (v_ref is null or m.ref_id is distinct from v_ref)
                  and not exists (select 1 from public.stock_movements r where r.reverses_id = m.id)) then
      perform app.stock_refuse('opening_stock_posted', pg_catalog.jsonb_build_object('entityId', v_entity));
    end if;
  end loop;

  -- Locks, in the one order every stock path takes: hubs, bins, balances, item costs, serials.
  perform 1 from public.warehouses w
   where w.id in (select l.from_hub from pg_catalog.unnest(v_lines) l where l.from_hub is not null
                  union
                  select l.to_hub from pg_catalog.unnest(v_lines) l where l.to_hub is not null)
   order by w.id
   for share;
  perform 1 from public.bins b
   where b.id in (select l.from_bin from pg_catalog.unnest(v_lines) l where l.from_bin is not null
                  union
                  select l.to_bin from pg_catalog.unnest(v_lines) l where l.to_bin is not null)
   order by b.id
   for share;
  -- A bin or hub archived while this batch waited for its lock: refused, never stock in it.
  select l.ord into v_ord
    from pg_catalog.unnest(v_lines) l
    cross join lateral (values (l.from_bin), (l.to_bin)) as x(bin_id)
    join public.bins b on b.id = x.bin_id
    join public.warehouses w on w.id = b.warehouse_id
   where b.archived_at is not null or w.archived_at is not null
   order by l.ord
   limit 1;
  if found then
    perform app.stock_refuse('stock_bin_archived', pg_catalog.jsonb_build_object('line', v_ord));
  end if;
  insert into public.stock_balances (id, entity_id, warehouse_id, bin_id, item_id)
  select app.uuid_v7(), k.entity_id, k.hub, k.bin, k.item_id
    from (select l.entity_id, l.from_hub as hub, l.from_bin as bin, l.item_id
            from pg_catalog.unnest(v_lines) l where l.from_bin is not null
          union
          select l.entity_id, l.to_hub, l.to_bin, l.item_id
            from pg_catalog.unnest(v_lines) l where l.to_bin is not null) k
   order by k.entity_id, k.hub, k.bin, k.item_id
  on conflict (entity_id, warehouse_id, bin_id, item_id) do nothing;
  perform 1 from public.stock_balances b
   where (b.entity_id, b.warehouse_id, b.bin_id, b.item_id) in (
           select l.entity_id, l.from_hub, l.from_bin, l.item_id
             from pg_catalog.unnest(v_lines) l where l.from_bin is not null
           union
           select l.entity_id, l.to_hub, l.to_bin, l.item_id
             from pg_catalog.unnest(v_lines) l where l.to_bin is not null)
   order by b.entity_id, b.warehouse_id, b.bin_id, b.item_id
   for update;
  insert into public.item_costs (id, item_id, entity_id)
  select app.uuid_v7(), k.item_id, k.entity_id
    from (select distinct l.entity_id, l.item_id from pg_catalog.unnest(v_lines) l) k
   order by k.entity_id, k.item_id
  on conflict (item_id, entity_id) do nothing;
  perform 1 from public.item_costs c
   where (c.entity_id, c.item_id) in (select l.entity_id, l.item_id from pg_catalog.unnest(v_lines) l)
   order by c.entity_id, c.item_id
   for update;
  perform 1 from public.serials s where s.id = any (v_serial_ids) order by s.id for update;

  -- Pass 2: in the order given, with what is held now.
  foreach v_line in array v_lines loop
    -- The serial follows its movement.
    if v_line.tracked then
      if v_line.serial_id is null then
        -- A new serial (a move row that creates); a race on its number meets the unique index.
        insert into public.serials (id, entity_id, item_id, serial_no, state, bin_id, created_by)
        values (app.uuid_v7(), v_line.entity_id, v_line.item_id, v_line.serial_no, v_line.move_to,
                v_line.to_bin, v_actor)
        returning id into v_line.serial_id;
      else
        select s.state, s.bin_id, s.serial_no into v_serial from public.serials s where s.id = v_line.serial_id;
        if v_line.from_bin is null then
          -- Into a bin: a serial comes back only from the move row's states.
          if not (v_serial.state = any (v_line.move_from)) then
            perform app.stock_refuse(case when v_line.reason = 'reversal' then 'stock_serial_not_in_bin'
                                          when v_line.move_creates or v_serial.bin_id is not null
                                            then 'stock_serial_exists'
                                          else 'stock_serial_state' end,
              pg_catalog.jsonb_build_object('line', v_line.ord, 'serialNo', v_serial.serial_no));
          end if;
        else
          if v_serial.bin_id is distinct from v_line.from_bin then
            perform app.stock_refuse('stock_serial_not_in_bin',
              pg_catalog.jsonb_build_object('line', v_line.ord, 'serialNo', v_serial.serial_no,
                                            'binId', v_line.from_bin));
          end if;
          if not (v_serial.state = any (v_line.move_from)) then
            perform app.stock_refuse('stock_serial_state',
              pg_catalog.jsonb_build_object('line', v_line.ord, 'serialNo', v_serial.serial_no,
                                            'binId', v_line.from_bin));
          end if;
        end if;
        -- To the move row's state; its bin as serials_bin_check has it, and a delivery's customer.
        update public.serials
           set state = v_line.move_to,
               bin_id = case when v_line.move_to in ('with_customer', 'with_supplier', 'scrapped')
                             then null else v_line.to_bin end,
               state_changed_at = case when state = v_line.move_to then state_changed_at
                                       else pg_catalog.now() end,
               account_id = case when v_line.move_to = 'with_customer' then v_line.account_id else account_id end,
               site_id = case when v_line.move_to = 'with_customer' then v_line.site_id else site_id end,
               delivered_at = case when v_line.move_to = 'with_customer' then v_line.delivered_at
                                   else delivered_at end,
               warranty_until = case when v_line.move_to = 'with_customer' then v_line.warranty_until
                                     else warranty_until end,
               updated_by = v_actor
         where id = v_line.serial_id;
      end if;
    end if;

    -- The bin it leaves never goes below zero, nor below what it holds for orders (H2): an
    -- outbound line (a loss, damage, a count's loss, a transfer out, a reversal out) leaves at
    -- least the bin's reserved quantity; a reservation is released, lapsed or moved first.
    if v_line.from_bin is not null then
      select b.qty_on_hand, b.qty_reserved into v_have, v_reserved from public.stock_balances b
       where b.entity_id = v_line.entity_id and b.bin_id = v_line.from_bin and b.item_id = v_line.item_id;
      if v_have < v_line.qty then
        select i.sku into v_sku from public.items i where i.id = v_line.item_id;
        select b.code into v_bin_code from public.bins b where b.id = v_line.from_bin;
        perform app.stock_refuse('stock_insufficient',
          pg_catalog.jsonb_build_object('line', v_line.ord, 'itemId', v_line.item_id, 'sku', v_sku,
                                        'binId', v_line.from_bin, 'binCode', v_bin_code));
      end if;
      if v_have - v_line.qty < v_reserved then
        select i.sku into v_sku from public.items i where i.id = v_line.item_id;
        select b.code into v_bin_code from public.bins b where b.id = v_line.from_bin;
        perform app.stock_refuse('stock_reserved_insufficient',
          pg_catalog.jsonb_build_object('line', v_line.ord, 'itemId', v_line.item_id, 'sku', v_sku,
                                        'binId', v_line.from_bin, 'binCode', v_bin_code));
      end if;
    end if;

    -- The cost, and the average it leaves.
    select c.moving_avg_cost, c.last_positive_avg_cost into v_avg, v_last
      from public.item_costs c where c.entity_id = v_line.entity_id and c.item_id = v_line.item_id;
    -- R2: the average is weighed by the costed stock only, never by what the surplus bins hold.
    select coalesce(sum(b.qty_on_hand), 0) into v_onhand from public.stock_balances b
     where b.entity_id = v_line.entity_id and b.item_id = v_line.item_id
       and not exists (select 1 from public.bins k where k.id = b.bin_id and k.kind = 'surplus');
    v_new_avg := v_avg;
    if v_line.surplus then
      -- R2: leftover stock moves at zero and leaves the average as it was.
      v_cost := 0;
    elsif v_line.from_bin is null then
      v_cost := case
        when v_line.unit_cost is not null then v_line.unit_cost
        when v_onhand > 0 and v_avg is not null then v_avg
        else coalesce(v_last, v_avg, 0) end;
      v_new_avg := case when v_onhand > 0
        then pg_catalog.round((v_onhand * coalesce(v_avg, 0) + v_line.qty * v_cost) / (v_onhand + v_line.qty), 4)
        else v_cost end;
    elsif v_line.to_bin is null then
      v_cost := coalesce(case when v_line.reason = 'reversal' then v_line.unit_cost end, v_avg, 0);
      if v_line.reason = 'reversal' and v_onhand - v_line.qty > 0 then
        v_new_avg := greatest(0, pg_catalog.round(
          (v_onhand * coalesce(v_avg, 0) - v_line.qty * v_cost) / (v_onhand - v_line.qty), 4));
      end if;
    else
      v_cost := coalesce(case when v_line.reason = 'reversal' then v_line.unit_cost end, v_avg, 0);
    end if;

    v_movement := app.uuid_v7();
    insert into public.stock_movements (id, entity_id, item_id, serial_id, from_bin_id, to_bin_id,
                                        qty, reason, ref_type, ref_id, reverses_id, note, batch_id,
                                        moved_by, request_id)
    values (v_movement, v_line.entity_id, v_line.item_id, v_line.serial_id, v_line.from_bin,
            v_line.to_bin, v_line.qty, v_line.reason, v_line.ref_type, v_line.ref_id,
            v_line.reverses_id, v_line.note, v_batch, v_actor, v_request);
    insert into public.stock_movement_costs (movement_id, entity_id, unit_cost)
    values (v_movement, v_line.entity_id, v_cost);

    if v_line.from_bin is not null then
      update public.stock_balances
         set qty_on_hand = qty_on_hand - v_line.qty, last_moved_at = pg_catalog.now()
       where entity_id = v_line.entity_id and bin_id = v_line.from_bin and item_id = v_line.item_id;
    end if;
    if v_line.to_bin is not null then
      update public.stock_balances
         set qty_on_hand = qty_on_hand + v_line.qty, last_moved_at = pg_catalog.now()
       where entity_id = v_line.entity_id and bin_id = v_line.to_bin and item_id = v_line.item_id;
    end if;

    if v_line.surplus then
      -- R2: neither the average nor the last positive average moves for leftover stock.
      null;
    elsif v_new_avg is distinct from v_avg then
      update public.item_costs
         set moving_avg_cost = v_new_avg,
             last_positive_avg_cost = case when v_new_avg > 0 then v_new_avg else last_positive_avg_cost end,
             as_of = pg_catalog.now(), updated_by = v_actor
       where entity_id = v_line.entity_id and item_id = v_line.item_id;
    elsif v_new_avg > 0 and v_last is distinct from v_new_avg then
      update public.item_costs set last_positive_avg_cost = v_new_avg, as_of = pg_catalog.now()
       where entity_id = v_line.entity_id and item_id = v_line.item_id;
    end if;
    v_ids := v_ids || v_movement;
  end loop;
  return v_ids;
end
$$;
--> statement-breakpoint
revoke execute on function app.stock_move(jsonb) from public, readonly_reporter, app_reader;
--> statement-breakpoint
grant execute on function app.stock_move(jsonb) to app_user;
--> statement-breakpoint

-- 6. app.bins_guard(): H1's guard (the stock ledger's migration), with one rule more: a bin becomes
--    or stops being `surplus` only while it holds nothing of any company (bin_holds_stock), so no
--    stock changes value without a movement. Everything else is as H1 wrote it.
create or replace function app.bins_guard() returns trigger
  language plpgsql security definer set search_path = '' as $$
declare
  v_hub_kind text;
begin
  if tg_op = 'UPDATE' then
    if new.warehouse_id is distinct from old.warehouse_id
       or new.pair_a_warehouse_id is distinct from old.pair_a_warehouse_id
       or new.pair_b_warehouse_id is distinct from old.pair_b_warehouse_id
       or (new.kind is distinct from old.kind
           and not (old.kind in ('storage', 'quarantine', 'surplus')
                    and new.kind in ('storage', 'quarantine', 'surplus'))) then
      raise exception 'a bin keeps its hub, pair and kind' using errcode = 'check_violation', constraint = 'bin_fixed';
    end if;
    -- R2: a bin becomes or stops being a surplus bin only while it holds nothing of any company,
    -- so no stock changes value without a movement.
    if new.kind is distinct from old.kind and 'surplus' in (old.kind, new.kind)
       and exists (select 1 from public.stock_balances b
                    where b.bin_id = new.id and (b.qty_on_hand > 0 or b.qty_reserved > 0)) then
      raise exception 'the bin holds stock' using errcode = 'check_violation', constraint = 'bin_holds_stock';
    end if;
    if new.archived_at is not null and old.archived_at is null
       and exists (select 1 from public.stock_balances b
                    where b.bin_id = new.id and (b.qty_on_hand > 0 or b.qty_reserved > 0)) then
      raise exception 'the bin holds stock' using errcode = 'check_violation', constraint = 'bin_holds_stock';
    end if;
    return new;
  end if;
  select w.kind into v_hub_kind from public.warehouses w where w.id = new.warehouse_id;
  if (new.kind = 'transit') <> (v_hub_kind = 'transit') then
    raise exception 'a transit bin belongs to the transit hub' using errcode = 'check_violation', constraint = 'bin_kind_hub';
  end if;
  if new.kind = 'transit' and exists (
       select 1 from public.warehouses w
        where w.id in (new.pair_a_warehouse_id, new.pair_b_warehouse_id) and w.kind = 'transit') then
    raise exception 'a transit bin pairs two hubs' using errcode = 'check_violation', constraint = 'bin_kind_hub';
  end if;
  return new;
end
$$;
--> statement-breakpoint

-- 7. Leftover stock and the surplus bins stay equal. R2's definers post their surplus_in,
--    surplus_out and damage lines through app.surplus_post(), under a hold for the transaction (a
--    row of app.surplus_posting_scope only that function and the departure write), and keep the
--    lots themselves. Every other movement into or out of a surplus bin (a count's gain or loss,
--    H1's adjustments) is mirrored on the pool by the trigger app.surplus_pool_mirror() after its
--    insert: a gain adds an available lot (source `count` or `adjustment`), a loss takes the item's
--    oldest available lots in the bin (a serial's own lot), splitting the last; a loss that would
--    take a held lot is refused (surplus_lot_held). A surplus_in or surplus_out without the hold is
--    refused (stock_surplus_only), so only R2's paths log or reuse leftovers.
create table app.surplus_posting_scope (
  tx xid8 not null
);
--> statement-breakpoint
revoke all on app.surplus_posting_scope from public;
--> statement-breakpoint
create index surplus_posting_scope_tx_idx on app.surplus_posting_scope (tx);
--> statement-breakpoint

--    app.surplus_take(lot, qty, state, line, movement, note): `qty` of an available lot takes the
--    state given (held for a dispatch line, or scrapped by a movement): the whole lot when it is
--    all of it, else the lot keeps the rest and the part taken is a new row naming it. Answers the
--    row that took the state. The caller holds the bin's balance and the lot. Called by the
--    definers below only.
create or replace function app.surplus_take(p_lot uuid, p_qty numeric, p_state text, p_line uuid,
                                            p_movement uuid, p_note text)
  returns uuid
  language plpgsql volatile security definer set search_path = '' as $$
declare
  v_lot public.surplus_pool;
  v_id uuid;
begin
  select * into v_lot from public.surplus_pool p where p.id = p_lot;
  if not found or v_lot.state <> 'available' then
    perform app.stock_refuse('surplus_lot_not_available');
  end if;
  if p_qty is null or p_qty <= 0 or p_qty > v_lot.qty then
    perform app.stock_refuse('surplus_exceeds_lot');
  end if;
  if p_qty = v_lot.qty then
    update public.surplus_pool
       set state = p_state, state_changed_at = pg_catalog.now(), dispatch_line_id = p_line,
           out_movement_id = p_movement, note = coalesce(p_note, note), updated_by = app.user_id()
     where id = p_lot;
    return p_lot;
  end if;
  update public.surplus_pool set qty = qty - p_qty, updated_by = app.user_id() where id = p_lot;
  v_id := app.uuid_v7();
  insert into public.surplus_pool (id, entity_id, item_id, serial_id, warehouse_id, bin_id, qty,
                                   source_kind, source_id, state, dispatch_line_id, project_id,
                                   parent_id, movement_id, out_movement_id, note, created_by)
  values (v_id, v_lot.entity_id, v_lot.item_id, v_lot.serial_id, v_lot.warehouse_id, v_lot.bin_id,
          p_qty, v_lot.source_kind, v_lot.source_id, p_state, p_line, v_lot.project_id, v_lot.id,
          v_lot.movement_id, p_movement, coalesce(p_note, v_lot.note), app.user_id());
  return v_id;
end
$$;
--> statement-breakpoint
revoke execute on function app.surplus_take(uuid, numeric, text, uuid, uuid, text) from public, readonly_reporter, app_user, app_reader;
--> statement-breakpoint

--    app.surplus_post(lines): a batch with leftover lines, posted through app.stock_move() under
--    the hold, answering its movement ids. Called by the definers below only.
create or replace function app.surplus_post(p_lines jsonb) returns uuid[]
  language plpgsql volatile security definer set search_path = '' as $$
declare
  v_ids uuid[];
begin
  insert into app.surplus_posting_scope (tx) values (pg_catalog.pg_current_xact_id());
  v_ids := app.stock_move(p_lines);
  delete from app.surplus_posting_scope where tx = pg_catalog.pg_current_xact_id();
  return v_ids;
end
$$;
--> statement-breakpoint
revoke execute on function app.surplus_post(jsonb) from public, readonly_reporter, app_user, app_reader;
--> statement-breakpoint

create or replace function app.surplus_pool_mirror() returns trigger
  language plpgsql security definer set search_path = '' as $$
declare
  v_to_hub uuid;
  v_from_surplus boolean;
  v_left numeric(12, 3);
  v_take numeric(12, 3);
  v_lot record;
begin
  select b.warehouse_id into v_to_hub from public.bins b
   where b.id = new.to_bin_id and b.kind = 'surplus';
  v_from_surplus := exists (select 1 from public.bins b where b.id = new.from_bin_id and b.kind = 'surplus');
  if v_to_hub is null and not v_from_surplus then
    return null;
  end if;
  if exists (select 1 from app.surplus_posting_scope s where s.tx = pg_catalog.pg_current_xact_id()) then
    return null;
  end if;
  if new.reason in ('surplus_in', 'surplus_out') then
    perform app.stock_refuse('stock_surplus_only');
  end if;
  if v_to_hub is not null then
    insert into public.surplus_pool (id, entity_id, item_id, serial_id, warehouse_id, bin_id, qty,
                                     source_kind, source_id, state, movement_id, created_by)
    values (app.uuid_v7(), new.entity_id, new.item_id, new.serial_id, v_to_hub, new.to_bin_id,
            new.qty, case when new.reason = 'count' then 'count' else 'adjustment' end,
            case when new.reason = 'count' then new.ref_id end, 'available', new.id, new.moved_by);
    return null;
  end if;
  -- A loss out of a surplus bin: the serial's own lot, or the item's oldest available lots.
  v_left := new.qty;
  for v_lot in
    select p.id, p.qty from public.surplus_pool p
     where p.bin_id = new.from_bin_id and p.entity_id = new.entity_id and p.item_id = new.item_id
       and p.state = 'available' and p.serial_id is not distinct from new.serial_id
     order by p.created_at, p.id
       for update
  loop
    exit when v_left <= 0;
    v_take := least(v_left, v_lot.qty);
    perform app.surplus_take(v_lot.id, v_take, 'scrapped', null, new.id, new.note);
    v_left := v_left - v_take;
  end loop;
  if v_left > 0 then
    perform app.stock_refuse('surplus_lot_held');
  end if;
  return null;
end
$$;
--> statement-breakpoint
revoke execute on function app.surplus_pool_mirror() from public, readonly_reporter, app_user, app_reader;
--> statement-breakpoint
create trigger stock_movements_surplus_mirror after insert on stock_movements
  for each row execute function app.surplus_pool_mirror();
--> statement-breakpoint

--    app.surplus_bin(hub): the hub's surplus bin in use (the first by code), in a godown or factory
--    in use; surplus_bin_missing else. app.return_quarantine_bin(hub): its quarantine bin, the
--    same way; return_quarantine_bin_missing else.
create or replace function app.surplus_bin(p_hub uuid) returns uuid
  language plpgsql stable security definer set search_path = '' as $$
declare
  v_bin uuid;
begin
  select b.id into v_bin
    from public.bins b join public.warehouses w on w.id = b.warehouse_id
   where b.warehouse_id = p_hub and b.kind = 'surplus' and b.archived_at is null
     and w.archived_at is null and w.kind in ('godown', 'factory')
   order by pg_catalog.lower(b.code), b.id
   limit 1;
  if v_bin is null then
    perform app.stock_refuse('surplus_bin_missing');
  end if;
  return v_bin;
end
$$;
--> statement-breakpoint
revoke execute on function app.surplus_bin(uuid) from public, readonly_reporter, app_user, app_reader;
--> statement-breakpoint
create or replace function app.return_quarantine_bin(p_hub uuid) returns uuid
  language plpgsql stable security definer set search_path = '' as $$
declare
  v_bin uuid;
begin
  select b.id into v_bin
    from public.bins b join public.warehouses w on w.id = b.warehouse_id
   where b.warehouse_id = p_hub and b.kind = 'quarantine' and b.archived_at is null
     and w.archived_at is null and w.kind in ('godown', 'factory')
   order by pg_catalog.lower(b.code), b.id
   limit 1;
  if v_bin is null then
    perform app.stock_refuse('return_quarantine_bin_missing');
  end if;
  return v_bin;
end
$$;
--> statement-breakpoint
revoke execute on function app.return_quarantine_bin(uuid) from public, readonly_reporter, app_user, app_reader;
--> statement-breakpoint

-- 8. The order's delivered quantity, delivered less returned, from one helper:
--    app.order_line_delivered(order) answers, per order line and item, what its delivered
--    dispatches carried (their lines' picked quantity, leftovers reused included) and what came
--    back on its received or closed customer returns. Read by app.dispatch_deliver() for
--    completeness, app.line_availability()'s dispatched column and the order's cancel guard
--    (app.order_dispatch_active()). Called by definers only.
create or replace function app.order_line_delivered(p_order uuid)
  returns table (sales_order_line_id uuid, item_id uuid, qty_delivered numeric, qty_returned numeric)
  language sql stable security definer set search_path = '' as $$
  select x.line_id, x.item_id, sum(x.delivered), sum(x.returned)
    from (select dl.sales_order_line_id as line_id, dl.item_id, dl.qty_picked as delivered,
                 0::numeric as returned
            from public.dispatches d
            join public.dispatch_lines dl on dl.dispatch_id = d.id
           where d.sales_order_id = p_order and d.state = 'delivered'
          union all
          select dl.sales_order_line_id, dl.item_id, 0::numeric, rl.qty
            from public.dispatches d
            join public.stock_returns r on r.dispatch_id = d.id
            join public.stock_return_lines rl on rl.return_id = r.id
            join public.dispatch_lines dl on dl.id = rl.dispatch_line_id
           where d.sales_order_id = p_order and r.state in ('received', 'closed')) x
   where x.line_id is not null
   group by x.line_id, x.item_id
$$;
--> statement-breakpoint
revoke execute on function app.order_line_delivered(uuid) from public, readonly_reporter, app_user, app_reader;
--> statement-breakpoint

--    app.order_dispatch_active(order): the cancel guard of `sales.order.cancel` (BLUEPRINT §16,
--    cancellation after dispatch), in place of D2's "a dispatch other than a cancelled one": true
--    while a dispatch of the order is in draft, ready or in transit, or anything delivered stays
--    with the customer. For a person or agent of the order's company; answers nothing more.
create or replace function app.order_dispatch_active(p_order uuid) returns boolean
  language plpgsql stable security definer set search_path = '' as $$
declare
  v_entity smallint;
begin
  if app.user_id() is null then
    raise exception 'the order needs a request context' using errcode = '42501';
  end if;
  select so.entity_id into v_entity from public.sales_orders so where so.id = p_order;
  if v_entity is null or not (v_entity = any (coalesce(app.entity_ids(), '{}'::int[]))) then
    raise exception 'the order is not readable here' using errcode = '42501';
  end if;
  return exists (select 1 from public.dispatches d
                  where d.sales_order_id = p_order and d.state in ('draft', 'ready', 'in_transit'))
      or exists (select 1 from app.order_line_delivered(p_order) x
                  where x.qty_delivered - x.qty_returned > 0);
end
$$;
--> statement-breakpoint
revoke execute on function app.order_dispatch_active(uuid) from public, readonly_reporter;
--> statement-breakpoint
grant execute on function app.order_dispatch_active(uuid) to app_user, app_reader;
--> statement-breakpoint

--    app.customer_item_left(order, dispatch, item): what of an item stays with the customer, the
--    one bound of everything that comes back from a customer (a return and a leftover logged alike,
--    so neither can take back what the other did). For the order: what its delivered dispatches
--    carried, less every customer return of them not cancelled (drafts included) and every leftover
--    logged from the order or one of its dispatches. Given a dispatch (its order is then the
--    dispatch's), the least of that and the same for the dispatch alone (its returns and the
--    leftovers logged from it). A return's own lines count once they are written, so its caller
--    refuses below zero; a leftover's caller refuses above it. Leftover lots whose source is a
--    return, a count or an adjustment are not counted: they are a return's goods or the hub's own.
--    Quantities only; for a person or definer of the document's company holding
--    inventory.stock.read or inventory.stock.adjust (the return source's screen reads it too).
create or replace function app.customer_item_left(p_order uuid, p_dispatch uuid, p_item uuid)
  returns numeric
  language plpgsql stable security definer set search_path = '' as $$
declare
  v_order uuid := p_order;
  v_entity smallint;
  v_order_left numeric;
  v_dispatch_left numeric;
begin
  if p_dispatch is not null then
    select d.sales_order_id, d.entity_id into v_order, v_entity
      from public.dispatches d where d.id = p_dispatch;
  else
    select so.entity_id into v_entity from public.sales_orders so where so.id = p_order;
  end if;
  if app.user_id() is null or v_entity is null
     or not (v_entity = any (coalesce(app.entity_ids(), '{}'::int[])))
     or not (app.has_perm('inventory.stock.read:entity') or app.has_perm('inventory.stock.adjust:entity')) then
    raise exception 'the document is not readable here' using errcode = '42501';
  end if;
  if p_dispatch is not null and p_order is not null and p_order is distinct from v_order then
    raise exception 'customer_item_left: the dispatch is not of the order' using errcode = '22023';
  end if;
  v_order_left :=
      coalesce((select sum(dl.qty_picked) from public.dispatches d
                  join public.dispatch_lines dl on dl.dispatch_id = d.id
                 where d.sales_order_id = v_order and d.state = 'delivered'
                   and dl.item_id = p_item), 0)
    - coalesce((select sum(rl.qty) from public.dispatches d
                  join public.stock_returns r on r.dispatch_id = d.id
                  join public.stock_return_lines rl on rl.return_id = r.id
                 where d.sales_order_id = v_order and r.state <> 'cancelled'
                   and rl.item_id = p_item), 0)
    - coalesce((select sum(p.qty) from public.surplus_pool p
                 where p.item_id = p_item
                   and ((p.source_kind = 'order' and p.source_id = v_order)
                        or (p.source_kind = 'dispatch'
                            and p.source_id in (select d.id from public.dispatches d
                                                 where d.sales_order_id = v_order)))), 0);
  if p_dispatch is null then
    return v_order_left;
  end if;
  v_dispatch_left :=
      coalesce((select sum(dl.qty_picked) from public.dispatches d
                  join public.dispatch_lines dl on dl.dispatch_id = d.id
                 where d.id = p_dispatch and d.state = 'delivered' and dl.item_id = p_item), 0)
    - coalesce((select sum(rl.qty) from public.stock_returns r
                  join public.stock_return_lines rl on rl.return_id = r.id
                 where r.dispatch_id = p_dispatch and r.state <> 'cancelled'
                   and rl.item_id = p_item), 0)
    - coalesce((select sum(p.qty) from public.surplus_pool p
                 where p.source_kind = 'dispatch' and p.source_id = p_dispatch
                   and p.item_id = p_item), 0);
  return least(v_order_left, v_dispatch_left);
end
$$;
--> statement-breakpoint
revoke execute on function app.customer_item_left(uuid, uuid, uuid) from public, readonly_reporter;
--> statement-breakpoint
grant execute on function app.customer_item_left(uuid, uuid, uuid) to app_user, app_reader;
--> statement-breakpoint

-- 9. The readers and dispatch definers that read the order's delivered quantity or carry leftover
--    lots, each from its latest body on main with only R2's change.
--    a. app.line_availability() (H3's, the count availability migration): a confirmed order's
--       dispatched column is the line's delivered less returned quantity
--       (app.order_line_delivered()), where H2 answered 0; a kit line's, the whole kits it makes.
create or replace function app.line_availability(p_kind text, p_id uuid)
  returns table (line_id uuid, line_position integer, status text, expected_on date,
                 qty_free numeric, qty_reserved numeric, qty_backordered numeric,
                 qty_dispatched numeric)
  language plpgsql stable security definer set search_path = '' as $$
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
    -- R2: the dispatched quantity is what was delivered less what came back
    -- (app.order_line_delivered()); a kit line's, the whole kits its components make.
    return query
      with dv as (
        select d.sales_order_line_id, d.item_id, d.qty_delivered - d.qty_returned as kept
          from app.order_line_delivered(p_id) d)
      select l.id, l.position,
             case when l.qty_backordered = 0 then 'covered'
                  when l.qty_backordered >= l.qty then 'short'
                  else 'partly_covered' end,
             null::date,
             null::numeric,
             case when v_counts and not h.hidden then l.qty - l.qty_backordered end,
             case when v_counts and not h.hidden then l.qty_backordered end,
             case when v_counts and not h.hidden then coalesce(k.kept, 0) end
        from public.sales_order_lines l
        cross join lateral (
          select coalesce(bool_or(app.stock_count_hides(v_entity, x.item_id)), false) as hidden
            from (select l.item_id where l.item_id is not null
                  union all
                  select kc.item_id from public.kit_components kc where kc.kit_id = l.kit_id) x) h
        cross join lateral (
          select min(case when l.kit_id is null then coalesce(dv.kept, 0)
                          else pg_catalog.floor(coalesce(dv.kept, 0) * l.qty / n.qty_needed) end) as kept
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
           null::numeric, null::numeric, null::numeric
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

--    b. app.dispatch_deliver() (D2's, the delivery's order step migration): an order is wholly
--       dispatched when every need is delivered in full less what came back
--       (app.order_line_delivered()), so an order with a return is complete only once the returned
--       quantity is delivered again.
create or replace function app.dispatch_deliver(p_id uuid, p_photo uuid)
  returns jsonb
  language plpgsql volatile security definer set search_path = '' as $$
declare
  v_actor uuid := app.user_id();
  v_d public.dispatches;
  v_order record;
  v_receiving uuid;
  v_moves jsonb;
  v_ids uuid[] := '{}';
  v_complete boolean;
  v_event text;
  v_today date := (pg_catalog.timezone('Asia/Kolkata', pg_catalog.now()))::date;
begin
  if v_actor is null or not app.has_perm('inventory.dispatch.write:entity') then
    raise exception 'inventory.dispatch.write is required' using errcode = '42501';
  end if;
  v_d := app.dispatch_for_change(p_id);
  if v_d.state <> 'in_transit' then
    perform app.stock_refuse('dispatch_transition_not_allowed');
  end if;
  if p_photo is null
     or not exists (select 1 from public.files f
                     where f.id = p_photo and f.entity_id = v_d.entity_id
                       and f.purpose = 'arrival_photo' and f.status = 'ready'
                       and f.deleted_at is null and f.created_by = v_actor) then
    perform app.stock_refuse('arrival_photo_missing');
  end if;
  update public.dispatches
     set state = 'delivered', state_changed_at = pg_catalog.now(), delivered_at = pg_catalog.now(),
         arrival_photo_file_id = p_photo, updated_by = v_actor
   where id = p_id;

  if v_d.kind = 'transfer' then
    v_receiving := app.dispatch_hub_bin(v_d.to_warehouse_id, 'receiving', 'dispatch_receiving_bin_missing');
    select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
             'reason', 'transfer', 'entity_id', v_d.entity_id, 'item_id', x.item_id,
             'serial_id', x.serial_id, 'from_bin_id', x.to_bin_id, 'to_bin_id', v_receiving,
             'qty', x.qty, 'ref_type', 'dispatch', 'ref_id', p_id)
             order by x.item_id, x.serial_id)
      into v_moves
      from (select m.item_id, m.serial_id, m.to_bin_id, sum(m.qty) as qty
              from public.stock_movements m
             where m.ref_type = 'dispatch' and m.ref_id = p_id and m.reason = 'issue'
             group by m.item_id, m.serial_id, m.to_bin_id) x;
    v_ids := app.stock_move(v_moves);
    return pg_catalog.jsonb_build_object('movementIds', pg_catalog.to_jsonb(v_ids), 'orderEvent', null,
                                         'orderFrom', null);
  end if;

  select so.id, so.account_id, so.site_id, so.state into v_order
    from public.sales_orders so where so.id = v_d.sales_order_id;
  update public.serials s
     set state = 'with_customer', bin_id = null, state_changed_at = pg_catalog.now(),
         account_id = v_order.account_id, site_id = v_order.site_id,
         delivered_at = pg_catalog.now(),
         warranty_until = case when i.warranty_months is null then null
                               else (v_today + pg_catalog.make_interval(months => i.warranty_months))::date end,
         updated_by = v_actor
    from public.dispatch_serials ds, public.items i
   where ds.dispatch_id = p_id and s.id = ds.serial_id and i.id = s.item_id
     and s.state = 'in_transit';
  -- R2: delivered less returned (app.order_line_delivered()), so a returned quantity is owed again.
  select coalesce(bool_and(coalesce(d.qty_delivered - d.qty_returned, 0) >= rn.qty_needed), true)
    into v_complete
    from public.reservation_needs rn
    left join app.order_line_delivered(v_d.sales_order_id) d
      on d.sales_order_line_id = rn.sales_order_line_id and d.item_id = rn.item_id
   where rn.sales_order_id = v_d.sales_order_id;
  if v_order.state in ('confirmed', 'partially_dispatched') then
    v_event := case when v_complete then 'dispatch.complete' else 'dispatch.partial' end;
    update public.sales_orders
       set state = case when v_complete then 'dispatched' else 'partially_dispatched' end,
           state_changed_at = case when state = case when v_complete then 'dispatched'
                                                     else 'partially_dispatched' end
                                   then state_changed_at else pg_catalog.now() end,
           updated_by = v_actor
     where id = v_d.sales_order_id;
  end if;
  return pg_catalog.jsonb_build_object('movementIds', pg_catalog.to_jsonb(v_ids), 'orderEvent', v_event,
                                       'orderFrom', v_order.state);
end
$$;
--> statement-breakpoint

--    c. app.dispatch_depart() (J8's, the DCR and loan gates migration, D2's with J8's stamp): the
--       leftover lots held for the dispatch's lines (app.surplus_reuse()) leave in the departure's
--       batch by `surplus_out` at zero, straight out of the hub's surplus bin, past the same gate
--       (J8's DCR check and stamp read them too, section e), and are `reused`.
create or replace function app.dispatch_depart(p_id uuid, p_vehicle text, p_driver text, p_phone text)
  returns uuid[]
  language plpgsql volatile security definer set search_path = '' as $$
declare
  v_actor uuid := app.user_id();
  v_d public.dispatches;
  v_transit uuid;
  v_moves jsonb;
  v_lots uuid[];
  v_ids uuid[];
  v_issues integer;
begin
  if v_actor is null or not app.has_perm('inventory.dispatch.write:entity') then
    raise exception 'inventory.dispatch.write is required' using errcode = '42501';
  end if;
  v_d := app.dispatch_for_change(p_id);
  if v_d.state <> 'ready' then
    perform app.stock_refuse('dispatch_transition_not_allowed');
  end if;
  update public.dispatches
     set vehicle_no = coalesce(p_vehicle, vehicle_no), driver_name = coalesce(p_driver, driver_name),
         driver_phone = coalesce(p_phone, driver_phone)
   where id = p_id
  returning * into v_d;
  perform app.dispatch_gate(v_d);
  -- J8: each solar module serial a DCR-required dispatch takes out records when the gate passed it.
  perform app.dcr_dispatch_stamp(v_d);
  if v_d.kind = 'transfer' then
    v_transit := app.dispatch_transit_bin(v_d.from_warehouse_id, v_d.to_warehouse_id);
  end if;
  update public.dispatches
     set state = 'in_transit', state_changed_at = pg_catalog.now(), departed_at = pg_catalog.now(),
         updated_by = v_actor
   where id = p_id;
  select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
           'reason', 'issue', 'entity_id', v_d.entity_id, 'item_id', x.item_id,
           'serial_id', x.serial_id, 'from_bin_id', x.bin_id, 'to_bin_id', v_transit,
           'qty', x.qty, 'ref_type', 'dispatch', 'ref_id', p_id)
           order by x.item_id, x.serial_id)
    into v_moves
    from (select p.item_id, p.serial_id, m.to_bin_id as bin_id, sum(p.qty) as qty
            from public.dispatch_picks p
            join public.stock_movements m on m.id = p.movement_id
           where p.dispatch_id = p_id and p.put_back_movement_id is null
           group by p.item_id, p.serial_id, m.to_bin_id) x;
  -- R2: the leftover lots held for the dispatch's lines leave with it, straight out of the hub's
  -- surplus bin at zero (`surplus_out`, serials `in_transit`), in the same batch, and are reused.
  v_moves := coalesce(v_moves, '[]'::jsonb);
  v_issues := pg_catalog.jsonb_array_length(v_moves);
  select pg_catalog.array_agg(p.id order by p.id) into v_lots
    from public.surplus_pool p
    join public.dispatch_lines dl on dl.id = p.dispatch_line_id
   where dl.dispatch_id = p_id and p.state = 'held';
  if v_lots is null then
    return app.dispatch_post(p_id, v_moves);
  end if;
  v_moves := v_moves || (
    select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
             'reason', 'surplus_out', 'entity_id', v_d.entity_id, 'item_id', p.item_id,
             'serial_id', p.serial_id, 'from_bin_id', p.bin_id, 'qty', p.qty,
             'ref_type', 'dispatch', 'ref_id', p_id) order by p.id)
      from public.surplus_pool p where p.id = any (v_lots));
  insert into app.surplus_posting_scope (tx) values (pg_catalog.pg_current_xact_id());
  v_ids := app.dispatch_post(p_id, v_moves);
  delete from app.surplus_posting_scope where tx = pg_catalog.pg_current_xact_id();
  update public.surplus_pool p
     set state = 'reused', state_changed_at = pg_catalog.now(), out_movement_id = x.movement_id,
         updated_by = v_actor
    from (select l.id, v_ids[v_issues + l.n::integer] as movement_id
            from pg_catalog.unnest(v_lots) with ordinality as l(id, n)) x
   where p.id = x.id;
  return v_ids;
end
$$;
--> statement-breakpoint

--    d. app.dispatch_cancel() (D2's, the dispatch migration): the leftover lots held for the
--       dispatch's lines are available again and the need they covered is back on order.
create or replace function app.dispatch_cancel(p_id uuid, p_reason text)
  returns uuid[]
  language plpgsql volatile security definer set search_path = '' as $$
declare
  v_actor uuid := app.user_id();
  v_d public.dispatches;
  v_order_cancelled boolean := false;
  v_pick record;
  v_moves jsonb := '[]'::jsonb;
  v_picks uuid[] := '{}';
  v_ids uuid[] := '{}';
  v_back uuid[];
  v_i integer := 0;
  v_lines uuid[];
begin
  if v_actor is null or not app.has_perm('inventory.dispatch.write:entity') then
    raise exception 'inventory.dispatch.write is required' using errcode = '42501';
  end if;
  v_d := app.dispatch_for_change(p_id);
  if v_d.state not in ('draft', 'ready') then
    perform app.stock_refuse('dispatch_transition_not_allowed');
  end if;
  if v_d.sales_order_id is not null then
    select so.state = 'cancelled' into v_order_cancelled
      from public.sales_orders so where so.id = v_d.sales_order_id;
  end if;
  update public.dispatches
     set state = 'cancelled', state_changed_at = pg_catalog.now(),
         cancel_reason = pg_catalog.btrim(p_reason), updated_by = v_actor
   where id = p_id;
  -- R2: leftover lots held for the dispatch's lines are available again, and the need they covered
  -- is back on order (none when the order was cancelled meanwhile). No stock moved for them.
  with freed as (
    update public.surplus_pool p
       set state = 'available', state_changed_at = pg_catalog.now(), dispatch_line_id = null,
           updated_by = v_actor
      from public.dispatch_lines dl
     where dl.id = p.dispatch_line_id and dl.dispatch_id = p_id and p.state = 'held'
    returning dl.sales_order_line_id, p.item_id, p.qty
  ), owed as (
    update public.reservation_needs n
       set qty_backordered = least(n.qty_needed, n.qty_backordered + x.qty)
      from (select f.sales_order_line_id, f.item_id, sum(f.qty) as qty
              from freed f group by f.sales_order_line_id, f.item_id) x
     where not v_order_cancelled
       and n.sales_order_line_id = x.sales_order_line_id and n.item_id = x.item_id
    returning n.sales_order_line_id
  )
  select pg_catalog.array_agg(distinct o.sales_order_line_id) into v_lines from owed o;
  if v_lines is not null then
    perform app.sync_line_backorders(v_lines);
  end if;
  for v_pick in
    select p.id, p.movement_id from public.dispatch_picks p
     where p.dispatch_id = p_id and p.put_back_movement_id is null
     order by p.id
  loop
    v_picks := v_picks || v_pick.id;
    v_moves := v_moves || pg_catalog.jsonb_build_object(
      'reason', 'reversal', 'reverses_id', v_pick.movement_id, 'ref_type', 'dispatch', 'ref_id', p_id);
  end loop;
  if pg_catalog.cardinality(v_picks) = 0 then
    return v_ids;
  end if;
  -- The put-backs first (they lock the bins and balances in H1's order), then the reservations.
  v_ids := app.dispatch_post(p_id, v_moves);
  for v_i in 1 .. pg_catalog.cardinality(v_picks) loop
    update public.dispatch_picks set put_back_movement_id = v_ids[v_i] where id = v_picks[v_i];
  end loop;
  perform 1 from public.reservations r
   where r.id in (select p.reservation_id from public.dispatch_picks p where p.id = any (v_picks))
   order by r.id
   for update;
  with revived as (
    update public.reservations r
       set state = 'active', state_changed_at = pg_catalog.now(), updated_by = v_actor
     where r.state = 'picked'
       and r.id in (select p.reservation_id from public.dispatch_picks p where p.id = any (v_picks))
    returning r.entity_id, r.bin_id, r.item_id, r.qty
  )
  update public.stock_balances sb
     set qty_reserved = sb.qty_reserved + x.qty
    from (select v.entity_id, v.bin_id, v.item_id, sum(v.qty) as qty
            from revived v group by v.entity_id, v.bin_id, v.item_id) x
   where sb.entity_id = x.entity_id and sb.bin_id = x.bin_id and sb.item_id = x.item_id;
  if v_order_cancelled then
    v_back := array(select distinct p.reservation_id from public.dispatch_picks p
                     where p.id = any (v_picks) and p.reservation_id is not null);
    perform 1 from app.stock_unreserve(v_back, 'released', 'order_cancelled', pg_catalog.btrim(p_reason));
  end if;
  return v_ids;
end
$$;
--> statement-breakpoint

--    e. J8's DCR check and stamp (the DCR and loan gates migration) also read the leftover lots
--       held for or reused on a dispatch's lines, so a leftover solar module leaving on a dispatch
--       meets the one rule every picked serial meets: app.dcr_pick_lines() (the dispatch's gate,
--       its sheet and a project's `material.delivered` check) lists them beside the picks not put
--       back, and app.dcr_dispatch_stamp() stamps their serials as it stamps the picked ones.
create or replace function app.dcr_pick_lines(p_dispatches uuid[]) returns jsonb
  language sql stable set search_path = '' as $$
  select coalesce(pg_catalog.jsonb_agg(
           pg_catalog.jsonb_build_object('itemId', i.id, 'category', i.category, 'isDcr', i.is_dcr,
                                         'almmRef', i.almm_ref, 'serialTracked', i.is_serial_tracked,
                                         'serials', x.serials)
           order by i.id), '[]'::jsonb)
    from (select p.item_id,
                 coalesce(pg_catalog.jsonb_agg(
                            pg_catalog.jsonb_build_object('serialId', s.id, 'serialNo', s.serial_no,
                                                          'certificateNo', s.dcr_certificate_no)
                            order by s.serial_no, s.id) filter (where s.id is not null),
                          '[]'::jsonb) as serials
            -- R2: the picks not put back, and the leftover lots held for or reused on the
            -- dispatches' lines (app.surplus_reuse(), app.dispatch_depart()).
            from (select k.item_id, k.serial_id
                    from public.dispatch_picks k
                   where k.dispatch_id = any (p_dispatches) and k.put_back_movement_id is null
                  union all
                  select l.item_id, l.serial_id
                    from public.surplus_pool l
                    join public.dispatch_lines dl on dl.id = l.dispatch_line_id
                   where dl.dispatch_id = any (p_dispatches) and l.state in ('held', 'reused')) p
            join public.items m on m.id = p.item_id and m.category = 'solar_module'
            left join public.serials s on s.id = p.serial_id
           group by p.item_id) as x
    join public.items i on i.id = x.item_id
$$;
--> statement-breakpoint
create or replace function app.dcr_dispatch_stamp(p_d public.dispatches) returns void
  language plpgsql volatile set search_path = '' as $$
begin
  if not (app.dcr_dispatch_scheme(p_d) = any (app.dcr_schemes())) then
    return;
  end if;
  update public.serials s
     set dcr_validated_at = pg_catalog.now(), updated_by = app.user_id()
    from public.dispatch_picks p
    join public.items i on i.id = p.item_id and i.category = 'solar_module'
   where p.dispatch_id = p_d.id and p.put_back_movement_id is null and s.id = p.serial_id;
  -- R2: and each leftover solar module serial held for the dispatch's lines, leaving with it.
  update public.serials s
     set dcr_validated_at = pg_catalog.now(), updated_by = app.user_id()
    from public.surplus_pool l
    join public.dispatch_lines dl on dl.id = l.dispatch_line_id
    join public.items i on i.id = l.item_id and i.category = 'solar_module'
   where dl.dispatch_id = p_d.id and l.state in ('held', 'reused') and s.id = l.serial_id;
end
$$;
--> statement-breakpoint

-- 10. Returns. A customer return needs inventory.stock.adjust for the company (its receipt into
--     quarantine is R3's `return_customer`, so the ledger also asks inventory.warranty.write); a
--     supplier return procurement.grn.write (its send is `return_supplier`, so the ledger also asks
--     procurement.po.write).
create or replace function app.stock_return_grant(p_kind text) returns text
  language sql immutable parallel safe set search_path = '' as $$
  select case p_kind when 'customer' then 'inventory.stock.adjust:entity'
                     when 'supplier' then 'procurement.grn.write:entity' end
$$;
--> statement-breakpoint
revoke execute on function app.stock_return_grant(text) from public, readonly_reporter, app_user, app_reader;
--> statement-breakpoint

--     app.stock_return_for_change(return): a return of a company of the request whose grant the
--     caller holds, its order locked for update first (a customer return's sales order, a supplier
--     return's purchase order), then the return; return_missing else.
create or replace function app.stock_return_for_change(p_id uuid) returns public.stock_returns
  language plpgsql volatile security definer set search_path = '' as $$
declare
  v_row public.stock_returns;
begin
  select * into v_row from public.stock_returns r where r.id = p_id;
  if not found or not (v_row.entity_id = any (coalesce(app.entity_ids(), '{}'::int[]))) then
    perform app.stock_refuse('return_missing');
  end if;
  if app.user_id() is null or not app.has_perm(app.stock_return_grant(v_row.kind)) then
    raise exception '% is required for a % return', app.stock_return_grant(v_row.kind), v_row.kind
      using errcode = '42501';
  end if;
  if v_row.kind = 'customer' then
    perform 1 from public.sales_orders so
     where so.id = (select d.sales_order_id from public.dispatches d where d.id = v_row.dispatch_id)
       for update;
  else
    perform 1 from public.purchase_orders po
     where po.id = (select g.po_id from public.goods_receipts g where g.id = v_row.goods_receipt_id)
       for update;
  end if;
  select * into v_row from public.stock_returns r where r.id = p_id for update;
  return v_row;
end
$$;
--> statement-breakpoint
revoke execute on function app.stock_return_for_change(uuid) from public, readonly_reporter, app_user, app_reader;
--> statement-breakpoint

--     app.stock_return_set_lines(return, lines): a draft return's lines and serials, replaced by
--     those given ({source_line_id, qty, serial_nos, bin_id}, at most 200, one per source line). A
--     customer line takes a line of the return's dispatch, for up to its delivered quantity less
--     what other returns (not cancelled) took, and the dispatch's item, for up to what stays with
--     the customer of the dispatch and its order (app.customer_item_left(), leftovers logged
--     included); its serials only the dispatch line's, still with the order's customer. A supplier line takes a line of the return's receipt, for up to its stock
--     quantity less what other supplier returns (not cancelled) took; its serials only the receipt
--     line's, in stock in a bin of the hub; an untracked line's bin is the one given or the receipt
--     line's, a storage, receiving or quarantine bin of the hub in use. A serial on another draft
--     return is refused. Called by the definers below only.
create or replace function app.stock_return_set_lines(p_return uuid, p_lines jsonb) returns void
  language plpgsql volatile security definer set search_path = '' as $$
declare
  v_actor uuid := app.user_id();
  v_r public.stock_returns;
  v_account uuid;
  v_el jsonb;
  v_n integer := 0;
  v_src record;
  v_qty numeric(12, 3);
  v_serials text[];
  v_sno text;
  v_serial record;
  v_line uuid;
  v_bin uuid;
  v_item uuid;
begin
  select * into v_r from public.stock_returns r where r.id = p_return;
  if p_lines is null or pg_catalog.jsonb_typeof(p_lines) <> 'array'
     or pg_catalog.jsonb_array_length(p_lines) not between 1 and 200
     or (select count(distinct e ->> 'source_line_id') from pg_catalog.jsonb_array_elements(p_lines) e)
        <> pg_catalog.jsonb_array_length(p_lines) then
    perform app.stock_refuse('return_line_invalid');
  end if;
  delete from public.stock_return_serials where return_id = p_return;
  delete from public.stock_return_lines where return_id = p_return;
  if v_r.kind = 'customer' then
    select so.account_id into v_account
      from public.dispatches d join public.sales_orders so on so.id = d.sales_order_id
     where d.id = v_r.dispatch_id;
  end if;

  for v_el in select e from pg_catalog.jsonb_array_elements(p_lines) e loop
    v_n := v_n + 1;
    v_qty := (v_el ->> 'qty')::numeric(12, 3);
    v_serials := case when pg_catalog.jsonb_typeof(v_el -> 'serial_nos') = 'array'
                      then array(select pg_catalog.btrim(x)
                                   from pg_catalog.jsonb_array_elements_text(v_el -> 'serial_nos') x)
                 end;
    if v_r.kind = 'customer' then
      select dl.id, dl.item_id, dl.qty_picked as moved, i.is_serial_tracked as tracked, i.sku,
             null::uuid as bin_id
        into v_src
        from public.dispatch_lines dl join public.items i on i.id = dl.item_id
       where dl.id = (v_el ->> 'source_line_id')::uuid and dl.dispatch_id = v_r.dispatch_id;
    else
      select gl.id, gl.item_id, gl.stock_qty as moved, i.is_serial_tracked as tracked, i.sku,
             gl.bin_id
        into v_src
        from public.goods_receipt_lines gl join public.items i on i.id = gl.item_id
       where gl.id = (v_el ->> 'source_line_id')::uuid and gl.receipt_id = v_r.goods_receipt_id;
    end if;
    if not found then
      perform app.stock_refuse('return_line_invalid');
    end if;
    if v_src.tracked then
      if coalesce(pg_catalog.cardinality(v_serials), 0) = 0 or pg_catalog.cardinality(v_serials) > 200
         or (v_qty is not null and v_qty <> pg_catalog.cardinality(v_serials))
         or (select count(distinct pg_catalog.lower(s)) from pg_catalog.unnest(v_serials) s)
            <> pg_catalog.cardinality(v_serials) then
        perform app.stock_refuse('return_line_invalid',
          pg_catalog.jsonb_build_object('itemId', v_src.item_id, 'sku', v_src.sku));
      end if;
      v_qty := pg_catalog.cardinality(v_serials);
    elsif coalesce(pg_catalog.cardinality(v_serials), 0) > 0 or v_qty is null or v_qty <= 0 then
      perform app.stock_refuse('return_line_invalid',
        pg_catalog.jsonb_build_object('itemId', v_src.item_id, 'sku', v_src.sku));
    end if;
    if v_qty > v_src.moved - coalesce((
         select sum(rl.qty) from public.stock_return_lines rl
           join public.stock_returns r on r.id = rl.return_id
          where r.state <> 'cancelled' and r.id <> p_return
            and (rl.dispatch_line_id = v_src.id or rl.goods_receipt_line_id = v_src.id)), 0) then
      perform app.stock_refuse(case v_r.kind when 'customer' then 'return_exceeds_delivered'
                                             else 'return_exceeds_received' end,
        pg_catalog.jsonb_build_object('itemId', v_src.item_id, 'sku', v_src.sku));
    end if;

    v_bin := null;
    if v_r.kind = 'supplier' and not v_src.tracked then
      v_bin := coalesce((v_el ->> 'bin_id')::uuid, v_src.bin_id);
      if not exists (select 1 from public.bins b join public.warehouses w on w.id = b.warehouse_id
                      where b.id = v_bin and b.warehouse_id = v_r.warehouse_id
                        and b.kind in ('storage', 'receiving', 'quarantine')
                        and b.archived_at is null and w.archived_at is null) then
        perform app.stock_refuse('return_bin_invalid',
          pg_catalog.jsonb_build_object('itemId', v_src.item_id, 'sku', v_src.sku));
      end if;
    end if;
    v_line := app.uuid_v7();
    insert into public.stock_return_lines (id, entity_id, return_id, position, dispatch_line_id,
                                           goods_receipt_line_id, item_id, qty, bin_id, created_by)
    values (v_line, v_r.entity_id, p_return, v_n,
            case when v_r.kind = 'customer' then v_src.id end,
            case when v_r.kind = 'supplier' then v_src.id end,
            v_src.item_id, v_qty, v_bin, v_actor);

    if v_src.tracked then
      foreach v_sno in array v_serials loop
        if v_r.kind = 'customer' then
          select s.id, s.state, s.account_id into v_serial
            from public.serials s
            join public.dispatch_serials ds on ds.serial_id = s.id
           where ds.dispatch_id = v_r.dispatch_id and ds.dispatch_line_id = v_src.id
             and s.entity_id = v_r.entity_id and s.item_id = v_src.item_id
             and pg_catalog.lower(s.serial_no) = pg_catalog.lower(v_sno);
          if not found or v_serial.state <> 'with_customer'
             or v_serial.account_id is distinct from v_account then
            perform app.stock_refuse('return_serial_invalid',
              pg_catalog.jsonb_build_object('serialNo', v_sno, 'sku', v_src.sku));
          end if;
        else
          select s.id into v_serial
            from public.serials s
            join public.bins b on b.id = s.bin_id
           where s.entity_id = v_r.entity_id and s.item_id = v_src.item_id
             and pg_catalog.lower(s.serial_no) = pg_catalog.lower(v_sno)
             and s.receipt_line_id = v_src.id and s.state = 'in_stock'
             and b.warehouse_id = v_r.warehouse_id and b.kind <> 'surplus';
          if not found then
            perform app.stock_refuse('return_serial_invalid',
              pg_catalog.jsonb_build_object('serialNo', v_sno, 'sku', v_src.sku));
          end if;
        end if;
        if exists (select 1 from public.stock_return_serials rs
                     join public.stock_returns r on r.id = rs.return_id
                    where rs.serial_id = v_serial.id and r.state = 'draft' and r.id <> p_return) then
          perform app.stock_refuse('return_serial_invalid',
            pg_catalog.jsonb_build_object('serialNo', v_sno, 'sku', v_src.sku));
        end if;
        insert into public.stock_return_serials (id, entity_id, return_id, return_line_id, serial_id,
                                                 created_by)
        values (app.uuid_v7(), v_r.entity_id, p_return, v_line, v_serial.id, v_actor);
      end loop;
    end if;
  end loop;

  -- A customer return takes back no more of an item than stays with the customer, of the dispatch
  -- and of its order, once every return not cancelled and every leftover logged is counted.
  if v_r.kind = 'customer' then
    for v_item in select distinct rl.item_id from public.stock_return_lines rl where rl.return_id = p_return loop
      if app.customer_item_left(null, v_r.dispatch_id, v_item) < 0 then
        perform app.stock_refuse('return_exceeds_delivered',
          pg_catalog.jsonb_build_object('itemId', v_item));
      end if;
    end loop;
  end if;
end
$$;
--> statement-breakpoint
revoke execute on function app.stock_return_set_lines(uuid, jsonb) from public, readonly_reporter, app_user, app_reader;
--> statement-breakpoint

--     app.stock_return_create(id, company, kind, source, reason, lines): a return in `draft`. A
--     customer return from a delivered delivery or collection of the company whose order is partly
--     or wholly dispatched (return_dispatch_invalid, return_order_state; an invoiced or closed order,
--     return_order_invoiced, needs Tally's credit note first: the client's open point); a supplier return from a
--     posted receipt of the company whose purchase order is not closed or cancelled (a fault found
--     after the order is closed is R3's claim: return_receipt_invalid, return_order_closed). The
--     hub is the dispatch's or the receipt's. Numbered in its company from 1 with no gaps, under
--     an advisory lock. Answers the return's number.
create or replace function app.stock_return_create(p_id uuid, p_entity smallint, p_kind text,
                                                   p_source uuid, p_reason text, p_lines jsonb)
  returns integer
  language plpgsql volatile security definer set search_path = '' as $$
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
    if v_src.order_state in ('invoiced', 'closed') then
      perform app.stock_refuse('return_order_invoiced');
    end if;
    if v_src.order_state not in ('partially_dispatched', 'dispatched') then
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
revoke execute on function app.stock_return_create(uuid, smallint, text, uuid, text, jsonb) from public, readonly_reporter, app_reader;
--> statement-breakpoint
grant execute on function app.stock_return_create(uuid, smallint, text, uuid, text, jsonb) to app_user;
--> statement-breakpoint

--     app.stock_return_update(return, reason, lines): a draft return's reason and lines.
create or replace function app.stock_return_update(p_id uuid, p_reason text, p_lines jsonb)
  returns void
  language plpgsql volatile security definer set search_path = '' as $$
declare
  v_r public.stock_returns;
begin
  v_r := app.stock_return_for_change(p_id);
  if v_r.state <> 'draft' then
    perform app.stock_refuse('stock_return_transition_not_allowed');
  end if;
  update public.stock_returns
     set reason = coalesce(pg_catalog.btrim(p_reason), reason), updated_by = app.user_id()
   where id = p_id;
  if p_lines is not null then
    perform app.stock_return_set_lines(p_id, p_lines);
  end if;
end
$$;
--> statement-breakpoint
revoke execute on function app.stock_return_update(uuid, text, jsonb) from public, readonly_reporter, app_reader;
--> statement-breakpoint
grant execute on function app.stock_return_update(uuid, text, jsonb) to app_user;
--> statement-breakpoint

--     app.stock_return_cancel(return, reason): a draft return is cancelled with a reason.
create or replace function app.stock_return_cancel(p_id uuid, p_reason text) returns void
  language plpgsql volatile security definer set search_path = '' as $$
declare
  v_r public.stock_returns;
begin
  v_r := app.stock_return_for_change(p_id);
  if v_r.state <> 'draft' then
    perform app.stock_refuse('stock_return_transition_not_allowed');
  end if;
  update public.stock_returns
     set state = 'cancelled', state_changed_at = pg_catalog.now(), cancelled_at = pg_catalog.now(),
         cancel_reason = pg_catalog.btrim(p_reason), updated_by = app.user_id()
   where id = p_id;
end
$$;
--> statement-breakpoint
revoke execute on function app.stock_return_cancel(uuid, text) from public, readonly_reporter, app_reader;
--> statement-breakpoint
grant execute on function app.stock_return_cancel(uuid, text) to app_user;
--> statement-breakpoint

-- 11. app.stock_return_receive(return): a draft customer return comes back, each part at the cost
--     rule it left the hub under, read here and never answered:
--     - what left at a cost (the dispatch's `issue`) comes into the hub's quarantine bin
--       (return_quarantine_bin_missing when it has none) on R3's `return_customer` `in` row, so each
--       serial is `faulty` there until it is decided: a serial at its own issue's cost, an untracked
--       item at the quantity-weighted cost of the dispatch's issues of it;
--     - what left as leftover stock (the dispatch's `surplus_out`, at zero) comes back as leftover
--       stock, by `surplus_in` at zero into the hub's surplus bin (surplus_bin_missing), a lot whose
--       source is the return, decided to leftover stock at once; never into costed stock at zero.
--     A serial is known by its own departure; an untracked item's returns take back the costed
--     part first (what the dispatch issued at a cost less what earlier returns of it brought back
--     at a cost), the rest leftover stock. The order's delivered quantity falls by what came back
--     (app.order_line_delivered()); each returned quantity is back on order, queued now (H2's
--     requeued_at), and the order moves to `partially_dispatched`, or to `confirmed` when nothing
--     delivered stays with the customer. No reservation is restored. A return that came back
--     wholly as leftover stock has nothing to decide and closes. Answers the movements' ids, the
--     quantity back as leftover stock, whether the return closed, the order's event (`return` or
--     `return_all`) and its state before.
create or replace function app.stock_return_receive(p_id uuid) returns jsonb
  language plpgsql volatile security definer set search_path = '' as $$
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
  v_kept boolean;
  v_closed boolean;
  v_to text;
begin
  v_r := app.stock_return_for_change(p_id);
  if v_r.kind <> 'customer' or v_r.state <> 'draft' then
    perform app.stock_refuse('stock_return_transition_not_allowed');
  end if;
  select so.id, so.state into v_order
    from public.dispatches d join public.sales_orders so on so.id = d.sales_order_id
   where d.id = v_r.dispatch_id;
  if v_order.state in ('invoiced', 'closed') then
    perform app.stock_refuse('return_order_invoiced');
  end if;
  if v_order.state not in ('partially_dispatched', 'dispatched') then
    perform app.stock_refuse('return_order_state');
  end if;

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

  -- Back on order, queued now: what came back is owed to the customer again.
  with back as (
    select dl.sales_order_line_id, rl.item_id, sum(rl.qty) as qty
      from public.stock_return_lines rl
      join public.dispatch_lines dl on dl.id = rl.dispatch_line_id
     where rl.return_id = p_id
     group by dl.sales_order_line_id, rl.item_id
  ), owed as (
    update public.reservation_needs n
       set qty_backordered = least(n.qty_needed, n.qty_backordered + b.qty),
           queued_at = pg_catalog.now(), requeued_at = pg_catalog.now()
      from back b
     where n.sales_order_line_id = b.sales_order_line_id and n.item_id = b.item_id
    returning n.sales_order_line_id
  )
  select pg_catalog.array_agg(distinct o.sales_order_line_id) into v_lines from owed o;
  if v_lines is not null then
    perform app.sync_line_backorders(v_lines);
  end if;

  v_kept := exists (select 1 from app.order_line_delivered(v_order.id) x
                     where x.qty_delivered - x.qty_returned > 0);
  v_to := case when v_kept then 'partially_dispatched' else 'confirmed' end;
  update public.sales_orders
     set state = v_to,
         state_changed_at = case when state = v_to then state_changed_at else pg_catalog.now() end,
         updated_by = v_actor
   where id = v_order.id;
  return pg_catalog.jsonb_build_object(
    'movementIds', pg_catalog.to_jsonb(v_ids),
    'leftoverQty', (select coalesce(sum(rl.qty_to_surplus), 0)::numeric(12, 3)::text
                      from public.stock_return_lines rl where rl.return_id = p_id),
    'closed', v_closed,
    'orderId', v_order.id,
    'orderEvent', case when v_kept then 'return' else 'return_all' end,
    'orderFrom', v_order.state);
end
$$;
--> statement-breakpoint
revoke execute on function app.stock_return_receive(uuid) from public, readonly_reporter, app_reader;
--> statement-breakpoint
grant execute on function app.stock_return_receive(uuid) to app_user;
--> statement-breakpoint

-- 12. app.stock_return_dispose(return, line, to, qty, serials, bin, note): part or all of a
--     received customer return's line is decided (return_dispose_exceeds beyond what is still
--     undecided): `storage`, into a storage bin of the hub in use (return_bin_invalid else), by
--     `return_customer` between the two bins, free stock again for H2's fill; `surplus`, written
--     off out of quarantine and into the hub's surplus bin (surplus_bin_missing) at zero in one
--     batch, a leftover lot whose source is the return; `scrapped`, written off out of quarantine
--     with the note as its reason. A serial taken to storage or the pool loses its customer, site
--     and warranty dates (the movements and the return keep them). The return closes when every
--     line is decided. Answers the movements' ids and whether it closed.
create or replace function app.stock_return_dispose(p_id uuid, p_line uuid, p_to text, p_qty numeric,
                                                    p_serials text[], p_bin uuid, p_note text)
  returns jsonb
  language plpgsql volatile security definer set search_path = '' as $$
declare
  v_actor uuid := app.user_id();
  v_r public.stock_returns;
  v_line record;
  v_serials uuid[] := '{}';
  v_qty numeric(12, 3);
  v_surplus uuid;
  v_moves jsonb := '[]'::jsonb;
  v_ids uuid[];
  v_closed boolean;
  v_sno text;
  v_sid uuid;
  v_i integer := 0;
begin
  if p_to is null or p_to not in ('storage', 'surplus', 'scrapped') then
    raise exception 'stock_return_dispose: % is not a decision', p_to using errcode = '22023';
  end if;
  v_r := app.stock_return_for_change(p_id);
  if v_r.kind <> 'customer' or v_r.state <> 'received' then
    perform app.stock_refuse('stock_return_transition_not_allowed');
  end if;
  select rl.id, rl.item_id, rl.bin_id, rl.qty - rl.qty_to_storage - rl.qty_to_surplus - rl.qty_scrapped as open,
         i.is_serial_tracked as tracked, i.sku
    into v_line
    from public.stock_return_lines rl join public.items i on i.id = rl.item_id
   where rl.id = p_line and rl.return_id = p_id
     for update of rl;
  if not found then
    perform app.stock_refuse('return_line_invalid');
  end if;
  if v_line.tracked then
    if p_qty is not null or coalesce(pg_catalog.cardinality(p_serials), 0) = 0 then
      perform app.stock_refuse('return_line_invalid',
        pg_catalog.jsonb_build_object('itemId', v_line.item_id, 'sku', v_line.sku));
    end if;
    foreach v_sno in array p_serials loop
      select rs.serial_id into v_sid
        from public.stock_return_serials rs join public.serials s on s.id = rs.serial_id
       where rs.return_line_id = p_line and rs.decision is null
         and pg_catalog.lower(s.serial_no) = pg_catalog.lower(pg_catalog.btrim(v_sno));
      if v_sid is null or v_sid = any (v_serials) then
        perform app.stock_refuse('return_serial_invalid',
          pg_catalog.jsonb_build_object('serialNo', pg_catalog.btrim(v_sno), 'sku', v_line.sku));
      end if;
      v_serials := v_serials || v_sid;
      v_sid := null;
    end loop;
    v_qty := pg_catalog.cardinality(v_serials);
  else
    if p_serials is not null or p_qty is null or p_qty <= 0 then
      perform app.stock_refuse('return_line_invalid',
        pg_catalog.jsonb_build_object('itemId', v_line.item_id, 'sku', v_line.sku));
    end if;
    v_qty := p_qty;
  end if;
  if v_qty > v_line.open then
    perform app.stock_refuse('return_dispose_exceeds',
      pg_catalog.jsonb_build_object('itemId', v_line.item_id, 'sku', v_line.sku));
  end if;
  if p_to = 'storage' then
    if not exists (select 1 from public.bins b join public.warehouses w on w.id = b.warehouse_id
                    where b.id = p_bin and b.warehouse_id = v_r.warehouse_id and b.kind = 'storage'
                      and b.archived_at is null and w.archived_at is null) then
      perform app.stock_refuse('return_bin_invalid');
    end if;
  elsif p_to = 'surplus' then
    v_surplus := app.surplus_bin(v_r.warehouse_id);
  elsif p_note is null or pg_catalog.char_length(pg_catalog.btrim(p_note)) not between 3 and 300 then
    perform app.stock_refuse('return_note_required');
  end if;

  -- One line per serial (or one for the quantity); to leftover stock, a write-off and a surplus_in.
  for v_sid, v_i in
    select s.id, s.n from pg_catalog.unnest(case when v_line.tracked then v_serials
                                                 else array[null::uuid] end) with ordinality as s(id, n)
  loop
    v_moves := v_moves || pg_catalog.jsonb_build_object(
      'reason', 'return_customer', 'entity_id', v_r.entity_id, 'item_id', v_line.item_id,
      'serial_id', v_sid, 'from_bin_id', v_line.bin_id,
      'to_bin_id', case when p_to = 'storage' then p_bin end,
      'qty', case when v_sid is null then v_qty else 1 end,
      'note', case when p_to = 'scrapped' then pg_catalog.btrim(p_note) end,
      'ref_type', 'stock_return', 'ref_id', p_id);
    if p_to = 'surplus' then
      v_moves := v_moves || pg_catalog.jsonb_build_object(
        'reason', 'surplus_in', 'entity_id', v_r.entity_id, 'item_id', v_line.item_id,
        'serial_id', v_sid, 'to_bin_id', v_surplus,
        'qty', case when v_sid is null then v_qty else 1 end,
        'ref_type', 'stock_return', 'ref_id', p_id);
    end if;
  end loop;
  if p_to = 'surplus' then
    v_ids := app.surplus_post(v_moves);
    insert into public.surplus_pool (id, entity_id, item_id, serial_id, warehouse_id, bin_id, qty,
                                     source_kind, source_id, state, movement_id, created_by)
    select app.uuid_v7(), v_r.entity_id, m.item_id, m.serial_id, v_r.warehouse_id, m.to_bin_id,
           m.qty, 'return', p_id, 'available', m.id, v_actor
      from public.stock_movements m
     where m.id = any (v_ids) and m.reason = 'surplus_in'
     order by m.id;
  else
    v_ids := app.stock_move(v_moves);
  end if;
  if p_to in ('storage', 'surplus') and pg_catalog.cardinality(v_serials) > 0 then
    update public.serials
       set account_id = null, site_id = null, delivered_at = null, warranty_until = null,
           updated_by = v_actor
     where id = any (v_serials);
  end if;
  update public.stock_return_serials
     set decision = p_to, decided_at = pg_catalog.now(), updated_by = v_actor
   where return_line_id = p_line and serial_id = any (v_serials);
  update public.stock_return_lines
     set qty_to_storage = qty_to_storage + case when p_to = 'storage' then v_qty else 0 end,
         qty_to_surplus = qty_to_surplus + case when p_to = 'surplus' then v_qty else 0 end,
         qty_scrapped = qty_scrapped + case when p_to = 'scrapped' then v_qty else 0 end,
         updated_by = v_actor
   where id = p_line;
  v_closed := not exists (select 1 from public.stock_return_lines rl
                           where rl.return_id = p_id
                             and rl.qty_to_storage + rl.qty_to_surplus + rl.qty_scrapped < rl.qty);
  if v_closed then
    update public.stock_returns
       set state = 'closed', state_changed_at = pg_catalog.now(), closed_at = pg_catalog.now(),
           updated_by = v_actor
     where id = p_id;
  end if;
  return pg_catalog.jsonb_build_object('movementIds', pg_catalog.to_jsonb(v_ids), 'closed', v_closed);
end
$$;
--> statement-breakpoint
revoke execute on function app.stock_return_dispose(uuid, uuid, text, numeric, text[], uuid, text) from public, readonly_reporter, app_reader;
--> statement-breakpoint
grant execute on function app.stock_return_dispose(uuid, uuid, text, numeric, text[], uuid, text) to app_user;
--> statement-breakpoint

-- 13. app.stock_return_send(return, vehicle, ewb, valid_until): a draft supplier return leaves for
--     the supplier while its receipt stands and its purchase order is open. Above the e-way bill
--     threshold (D2's app.dispatch_eway_threshold(); the return's value at the receipt's rate with
--     the line's GST, read here and never answered) it needs its e-way bill (eway_bill_required),
--     the vehicle (vehicle_required) and a validity not passed (eway_bill_expired); goods returned
--     to a supplier travel by road (the lead, 01-12-2026, point 12 (b)). One batch: each serial set
--     aside into the hub's quarantine bin and sent from there (`return_supplier`, transfer then
--     out, `with_supplier`), a serial already in a quarantine bin of the hub (received there as
--     faulty) sent from where it is, an untracked line straight out of its bin, at the moving average,
--     which the return leaves as it was; H2's reserved stock and the serials' bins are the
--     ledger's to refuse. Each purchase order line's received quantity falls by what went back in
--     purchase units (the stock quantity divided by the line's unit_factor), never below zero
--     (return_exceeds_received), and a received order is partly received again. Answers the
--     movements' ids and the order's state before.
create or replace function app.stock_return_send(p_id uuid, p_vehicle text, p_ewb text,
                                                 p_ewb_until timestamptz)
  returns jsonb
  language plpgsql volatile security definer set search_path = '' as $$
declare
  v_actor uuid := app.user_id();
  v_r public.stock_returns;
  v_receipt record;
  v_value numeric(14, 2);
  v_bin uuid;
  v_moves jsonb := '[]'::jsonb;
  v_ids uuid[];
  v_x record;
begin
  v_r := app.stock_return_for_change(p_id);
  if v_r.kind <> 'supplier' or v_r.state <> 'draft' then
    perform app.stock_refuse('stock_return_transition_not_allowed');
  end if;
  select g.id, g.state, po.id as po_id, po.state as po_state into v_receipt
    from public.goods_receipts g join public.purchase_orders po on po.id = g.po_id
   where g.id = v_r.goods_receipt_id;
  if v_receipt.state <> 'posted' then
    perform app.stock_refuse('return_receipt_invalid');
  end if;
  if v_receipt.po_state not in ('partially_received', 'received') then
    perform app.stock_refuse('return_order_closed');
  end if;
  select coalesce(pg_catalog.round(sum(rl.qty / pl.unit_factor * coalesce(rr.unit_rate, 0)
                                       * (1 + coalesce(pl.tax_rate_pct, 0) / 100)), 2), 0)
    into v_value
    from public.stock_return_lines rl
    join public.goods_receipt_lines gl on gl.id = rl.goods_receipt_line_id
    join public.po_lines pl on pl.id = gl.po_line_id
    left join public.goods_receipt_line_rates rr on rr.receipt_line_id = gl.id
   where rl.return_id = p_id;
  if v_value > app.dispatch_eway_threshold() then
    if p_ewb is null then
      perform app.stock_refuse('eway_bill_required');
    end if;
    if p_vehicle is null then
      perform app.stock_refuse('vehicle_required');
    end if;
    if p_ewb_until is null or p_ewb_until <= pg_catalog.now() then
      perform app.stock_refuse('eway_bill_expired');
    end if;
  end if;
  update public.stock_return_serials rs
     set bin_id = s.bin_id, updated_by = v_actor
    from public.serials s
   where rs.return_id = p_id and s.id = rs.serial_id;
  -- A serial outside the hub's quarantine bins is set aside into its quarantine bin first.
  if exists (select 1 from public.stock_return_serials rs
               left join public.bins b on b.id = rs.bin_id
              where rs.return_id = p_id
                and not (b.kind is not distinct from 'quarantine' and b.warehouse_id = v_r.warehouse_id)) then
    v_bin := app.return_quarantine_bin(v_r.warehouse_id);
  end if;
  for v_x in
    select rl.position, rl.item_id, rl.qty, rl.bin_id, rs.serial_id, rs.bin_id as serial_bin,
           coalesce(sb.kind = 'quarantine' and sb.warehouse_id = v_r.warehouse_id, false) as set_aside
      from public.stock_return_lines rl
      left join public.stock_return_serials rs on rs.return_line_id = rl.id
      left join public.bins sb on sb.id = rs.bin_id
     where rl.return_id = p_id
     order by rl.position, rs.serial_id
  loop
    if v_x.serial_id is not null and v_x.set_aside then
      -- Already in a quarantine bin of the hub (received there as faulty): sent from where it is.
      v_moves := v_moves || pg_catalog.jsonb_build_object(
        'reason', 'return_supplier', 'entity_id', v_r.entity_id, 'item_id', v_x.item_id,
        'serial_id', v_x.serial_id, 'from_bin_id', v_x.serial_bin,
        'qty', 1, 'ref_type', 'stock_return', 'ref_id', p_id);
    elsif v_x.serial_id is not null then
      v_moves := v_moves
        || pg_catalog.jsonb_build_object(
             'reason', 'return_supplier', 'entity_id', v_r.entity_id, 'item_id', v_x.item_id,
             'serial_id', v_x.serial_id, 'from_bin_id', v_x.serial_bin, 'to_bin_id', v_bin,
             'qty', 1, 'ref_type', 'stock_return', 'ref_id', p_id)
        || pg_catalog.jsonb_build_object(
             'reason', 'return_supplier', 'entity_id', v_r.entity_id, 'item_id', v_x.item_id,
             'serial_id', v_x.serial_id, 'from_bin_id', v_bin,
             'qty', 1, 'ref_type', 'stock_return', 'ref_id', p_id);
    else
      v_moves := v_moves || pg_catalog.jsonb_build_object(
        'reason', 'return_supplier', 'entity_id', v_r.entity_id, 'item_id', v_x.item_id,
        'from_bin_id', v_x.bin_id, 'qty', v_x.qty, 'ref_type', 'stock_return', 'ref_id', p_id);
    end if;
  end loop;
  v_ids := app.stock_move(v_moves);

  -- The order lines' received quantity, in purchase units.
  for v_x in
    select pl.id, pl.qty_received,
           pg_catalog.round(sum(rl.qty / pl.unit_factor), 3) as back
      from public.stock_return_lines rl
      join public.goods_receipt_lines gl on gl.id = rl.goods_receipt_line_id
      join public.po_lines pl on pl.id = gl.po_line_id
     where rl.return_id = p_id
     group by pl.id, pl.qty_received
     order by pl.id
  loop
    if v_x.back > v_x.qty_received then
      perform app.stock_refuse('return_exceeds_received');
    end if;
    update public.po_lines set qty_received = qty_received - v_x.back, updated_by = v_actor
     where id = v_x.id;
  end loop;
  if v_receipt.po_state = 'received' then
    update public.purchase_orders
       set state = 'partially_received', state_changed_at = pg_catalog.now(), updated_by = v_actor
     where id = v_receipt.po_id;
  end if;
  update public.stock_returns
     set state = 'sent', state_changed_at = pg_catalog.now(), sent_at = pg_catalog.now(),
         vehicle_no = p_vehicle, ewb_no = p_ewb, ewb_valid_until = case when p_ewb is not null then p_ewb_until end,
         updated_by = v_actor
   where id = p_id;
  return pg_catalog.jsonb_build_object('movementIds', pg_catalog.to_jsonb(v_ids),
                                       'poId', v_receipt.po_id, 'poFrom', v_receipt.po_state);
end
$$;
--> statement-breakpoint
revoke execute on function app.stock_return_send(uuid, text, text, timestamptz) from public, readonly_reporter, app_reader;
--> statement-breakpoint
grant execute on function app.stock_return_send(uuid, text, text, timestamptz) to app_user;
--> statement-breakpoint

-- 14. Leftover stock (question 11 (a)).
--     app.surplus_log(company, kind, source, hub, lines, note): leftovers back from a delivered
--     delivery or collection of the company (its items; its serials still with the order's
--     customer), or from an order of the company past its draft and not cancelled (the items its
--     delivered dispatches carried; serials with the order's customer from one of them), each for
--     up to what stays with the customer of the source (app.customer_item_left(): what was
--     delivered less every return not cancelled, drafts included, and every leftover logged from
--     the order or its dispatches; for a dispatch also its own), into the hub's surplus bin
--     (surplus_bin_missing) by `surplus_in` at zero; an order's leftovers name the hub they are
--     brought to. The order's delivered quantity does not change: a leftover is material the job
--     did not use, not a return. A serial logged loses its customer, site and warranty dates; one
--     on an open (draft) customer return is refused (surplus_serial_on_return), so a return's
--     serials stay with the customer until it is received or cancelled (a serial logged is no
--     longer with the customer, so no return takes it after). Lines {item_id, qty | serial_nos},
--     one per item, at most 200. Answers the movements' ids.
create or replace function app.surplus_log(p_entity smallint, p_kind text, p_source uuid, p_hub uuid,
                                           p_lines jsonb, p_note text)
  returns uuid[]
  language plpgsql volatile security definer set search_path = '' as $$
declare
  v_actor uuid := app.user_id();
  v_order record;
  v_hub uuid;
  v_bin uuid;
  v_el jsonb;
  v_item record;
  v_qty numeric(12, 3);
  v_serials text[];
  v_sno text;
  v_sid uuid;
  v_sids uuid[] := '{}';
  v_moves jsonb := '[]'::jsonb;
  v_ids uuid[];
  v_left numeric;
begin
  if v_actor is null or not app.has_perm('inventory.stock.adjust:entity') then
    raise exception 'inventory.stock.adjust is required' using errcode = '42501';
  end if;
  if not (p_entity = any (coalesce(app.entity_ids(), '{}'::int[]))) then
    raise exception 'company % is outside the request', p_entity using errcode = '42501';
  end if;
  if p_kind is null or p_kind not in ('dispatch', 'order') then
    raise exception 'surplus_log: % is not a source of leftovers', p_kind using errcode = '22023';
  end if;
  if p_kind = 'dispatch' then
    perform 1 from public.sales_orders so
     where so.id = (select d.sales_order_id from public.dispatches d where d.id = p_source)
       for update;
    select so.id, so.account_id, d.from_warehouse_id as hub into v_order
      from public.dispatches d join public.sales_orders so on so.id = d.sales_order_id
     where d.id = p_source and d.entity_id = p_entity and d.kind in ('delivery', 'collect')
       and d.state = 'delivered';
    if not found or p_hub is not null then
      perform app.stock_refuse('surplus_source_invalid');
    end if;
    v_hub := v_order.hub;
  else
    select so.id, so.account_id into v_order
      from public.sales_orders so where so.id = p_source and so.entity_id = p_entity
       for update;
    if not found or (select so.state from public.sales_orders so where so.id = p_source)
                    in ('draft', 'cancelled')
       or not exists (select 1 from public.warehouses w
                       where w.id = p_hub and w.kind in ('godown', 'factory') and w.archived_at is null) then
      perform app.stock_refuse('surplus_source_invalid');
    end if;
    v_hub := p_hub;
  end if;
  v_bin := app.surplus_bin(v_hub);
  if p_lines is null or pg_catalog.jsonb_typeof(p_lines) <> 'array'
     or pg_catalog.jsonb_array_length(p_lines) not between 1 and 200
     or (select count(distinct e ->> 'item_id') from pg_catalog.jsonb_array_elements(p_lines) e)
        <> pg_catalog.jsonb_array_length(p_lines) then
    perform app.stock_refuse('surplus_line_invalid');
  end if;

  for v_el in select e from pg_catalog.jsonb_array_elements(p_lines) e loop
    select i.id, i.is_serial_tracked as tracked, i.sku into v_item
      from public.items i where i.id = (v_el ->> 'item_id')::uuid;
    if not found then
      perform app.stock_refuse('surplus_line_invalid');
    end if;
    v_qty := (v_el ->> 'qty')::numeric(12, 3);
    v_serials := case when pg_catalog.jsonb_typeof(v_el -> 'serial_nos') = 'array'
                      then array(select pg_catalog.btrim(x)
                                   from pg_catalog.jsonb_array_elements_text(v_el -> 'serial_nos') x)
                 end;
    if v_item.tracked then
      if coalesce(pg_catalog.cardinality(v_serials), 0) = 0 or pg_catalog.cardinality(v_serials) > 200
         or (v_qty is not null and v_qty <> pg_catalog.cardinality(v_serials))
         or (select count(distinct pg_catalog.lower(s)) from pg_catalog.unnest(v_serials) s)
            <> pg_catalog.cardinality(v_serials) then
        perform app.stock_refuse('surplus_line_invalid',
          pg_catalog.jsonb_build_object('itemId', v_item.id, 'sku', v_item.sku));
      end if;
      v_qty := pg_catalog.cardinality(v_serials);
    elsif coalesce(pg_catalog.cardinality(v_serials), 0) > 0 or v_qty is null or v_qty <= 0 then
      perform app.stock_refuse('surplus_line_invalid',
        pg_catalog.jsonb_build_object('itemId', v_item.id, 'sku', v_item.sku));
    end if;
    -- What stays with the customer of the source, returns and leftovers already counted.
    v_left := case p_kind when 'dispatch' then app.customer_item_left(null, p_source, v_item.id)
                          else app.customer_item_left(p_source, null, v_item.id) end;
    if v_qty > v_left then
      perform app.stock_refuse('surplus_exceeds_delivered',
        pg_catalog.jsonb_build_object('itemId', v_item.id, 'sku', v_item.sku));
    end if;
    if v_item.tracked then
      foreach v_sno in array v_serials loop
        select s.id into v_sid
          from public.serials s
         where s.entity_id = p_entity and s.item_id = v_item.id
           and pg_catalog.lower(s.serial_no) = pg_catalog.lower(v_sno)
           and s.state = 'with_customer' and s.account_id is not distinct from v_order.account_id
           and exists (select 1 from public.dispatch_serials ds
                         join public.dispatches d on d.id = ds.dispatch_id
                        where ds.serial_id = s.id and d.state = 'delivered'
                          and ((p_kind = 'dispatch' and d.id = p_source)
                               or (p_kind = 'order' and d.sales_order_id = p_source)));
        if v_sid is null then
          perform app.stock_refuse('surplus_serial_invalid',
            pg_catalog.jsonb_build_object('serialNo', v_sno, 'sku', v_item.sku));
        end if;
        if exists (select 1 from public.stock_return_serials rs
                     join public.stock_returns r on r.id = rs.return_id
                    where rs.serial_id = v_sid and r.state = 'draft') then
          perform app.stock_refuse('surplus_serial_on_return',
            pg_catalog.jsonb_build_object('serialNo', v_sno, 'sku', v_item.sku));
        end if;
        v_sids := v_sids || v_sid;
        v_moves := v_moves || pg_catalog.jsonb_build_object(
          'reason', 'surplus_in', 'entity_id', p_entity, 'item_id', v_item.id, 'serial_id', v_sid,
          'to_bin_id', v_bin, 'qty', 1, 'note', p_note,
          'ref_type', case p_kind when 'order' then 'sales_order' else 'dispatch' end,
          'ref_id', p_source);
        v_sid := null;
      end loop;
    else
      v_moves := v_moves || pg_catalog.jsonb_build_object(
        'reason', 'surplus_in', 'entity_id', p_entity, 'item_id', v_item.id, 'to_bin_id', v_bin,
        'qty', v_qty, 'note', p_note,
        'ref_type', case p_kind when 'order' then 'sales_order' else 'dispatch' end,
        'ref_id', p_source);
    end if;
  end loop;

  v_ids := app.surplus_post(v_moves);
  insert into public.surplus_pool (id, entity_id, item_id, serial_id, warehouse_id, bin_id, qty,
                                   source_kind, source_id, state, movement_id, note, created_by)
  select app.uuid_v7(), p_entity, m.item_id, m.serial_id, v_hub, v_bin, m.qty, p_kind, p_source,
         'available', m.id, m.note, v_actor
    from public.stock_movements m where m.id = any (v_ids)
   order by m.id;
  if pg_catalog.cardinality(v_sids) > 0 then
    update public.serials
       set account_id = null, site_id = null, delivered_at = null, warranty_until = null,
           updated_by = v_actor
     where id = any (v_sids);
  end if;
  return v_ids;
end
$$;
--> statement-breakpoint
revoke execute on function app.surplus_log(smallint, text, uuid, uuid, jsonb, text) from public, readonly_reporter, app_reader;
--> statement-breakpoint
grant execute on function app.surplus_log(smallint, text, uuid, uuid, jsonb, text) to app_user;
--> statement-breakpoint

--     app.surplus_lock(company, hub, bin, item): H1's lock order over one surplus bin's balance (the
--     hub and the bin for share, the balance row for update), taken before any lot is locked, as
--     app.stock_move() takes it before the mirror locks lots. Called by the definers below only.
create or replace function app.surplus_lock(p_entity smallint, p_hub uuid, p_bins uuid[], p_item uuid)
  returns void
  language plpgsql volatile security definer set search_path = '' as $$
begin
  perform 1 from public.warehouses w where w.id = p_hub for share;
  perform 1 from public.bins b where b.id = any (p_bins) order by b.id for share;
  perform 1 from public.stock_balances sb
   where sb.entity_id = p_entity and sb.warehouse_id = p_hub and sb.bin_id = any (p_bins)
     and sb.item_id = p_item
   order by sb.entity_id, sb.warehouse_id, sb.bin_id, sb.item_id
   for update;
end
$$;
--> statement-breakpoint
revoke execute on function app.surplus_lock(smallint, uuid, uuid[], uuid) from public, readonly_reporter, app_user, app_reader;
--> statement-breakpoint

--     app.surplus_scrap(lot, qty, reason): part or all of an available lot written off by `damage`
--     out of its surplus bin, at zero, with the reason as its note; the part written off is the
--     lot, or a new row naming it. Answers the movement's id.
create or replace function app.surplus_scrap(p_lot uuid, p_qty numeric, p_reason text) returns uuid
  language plpgsql volatile security definer set search_path = '' as $$
declare
  v_lot public.surplus_pool;
  v_ids uuid[];
begin
  if app.user_id() is null or not app.has_perm('inventory.stock.adjust:entity') then
    raise exception 'inventory.stock.adjust is required' using errcode = '42501';
  end if;
  select * into v_lot from public.surplus_pool p where p.id = p_lot;
  if not found or not (v_lot.entity_id = any (coalesce(app.entity_ids(), '{}'::int[]))) then
    perform app.stock_refuse('surplus_lot_missing');
  end if;
  if p_reason is null or pg_catalog.char_length(pg_catalog.btrim(p_reason)) not between 3 and 300 then
    perform app.stock_refuse('return_note_required');
  end if;
  perform app.surplus_lock(v_lot.entity_id, v_lot.warehouse_id, array[v_lot.bin_id], v_lot.item_id);
  select * into v_lot from public.surplus_pool p where p.id = p_lot for update;
  if v_lot.state <> 'available' then
    perform app.stock_refuse('surplus_lot_not_available');
  end if;
  if p_qty is null or p_qty <= 0 or p_qty > v_lot.qty then
    perform app.stock_refuse('surplus_exceeds_lot');
  end if;
  v_ids := app.surplus_post(pg_catalog.jsonb_build_array(pg_catalog.jsonb_build_object(
    'reason', 'damage', 'entity_id', v_lot.entity_id, 'item_id', v_lot.item_id,
    'serial_id', v_lot.serial_id, 'from_bin_id', v_lot.bin_id, 'qty', p_qty,
    'note', pg_catalog.btrim(p_reason), 'ref_type', 'surplus_lot', 'ref_id', p_lot)));
  perform app.surplus_take(p_lot, p_qty, 'scrapped', null, v_ids[1], pg_catalog.btrim(p_reason));
  return v_ids[1];
end
$$;
--> statement-breakpoint
revoke execute on function app.surplus_scrap(uuid, numeric, text) from public, readonly_reporter, app_reader;
--> statement-breakpoint
grant execute on function app.surplus_scrap(uuid, numeric, text) to app_user;
--> statement-breakpoint

--     app.surplus_reuse(dispatch, line, lots): on a draft delivery or collection, a line takes
--     available lots of its item in the dispatch's hub ({lot_id, qty}, at most 200): the lots (or
--     the parts taken, each a new row naming its lot) become `held` for the line and no stock
--     moves; the line's picked quantity grows by them (surplus_reuse_exceeds beyond what is still
--     open), a serial joins the dispatch's serials, and the same quantity of the line's active
--     reservations in the hub is released (newest first, a reservation taken in part keeps the
--     rest, through H2's app.stock_unreserve() as `moved`), so the freed stock fills other
--     backorders, while what the leftovers cover stays counted on the order line's need and H2
--     never fills it again. app.dispatch_depart() issues the held lots; app.dispatch_cancel() puts
--     them back. Answers the quantity held and the reservations released.
create or replace function app.surplus_reuse(p_dispatch uuid, p_line uuid, p_lots jsonb) returns jsonb
  language plpgsql volatile security definer set search_path = '' as $$
#variable_conflict use_column
declare
  v_actor uuid := app.user_id();
  v_d public.dispatches;
  v_line record;
  v_total numeric(12, 3);
  v_left numeric(12, 3);
  v_take numeric(12, 3);
  v_res record;
  v_part uuid;
  v_release uuid[] := '{}';
  v_released jsonb;
  v_el jsonb;
  v_lot public.surplus_pool;
  v_bins uuid[];
begin
  if v_actor is null or not app.has_perm('inventory.dispatch.write:entity') then
    raise exception 'inventory.dispatch.write is required' using errcode = '42501';
  end if;
  v_d := app.dispatch_for_change(p_dispatch);
  if v_d.state <> 'draft' or v_d.kind not in ('delivery', 'collect') then
    perform app.stock_refuse('surplus_dispatch_invalid');
  end if;
  select l.id, l.item_id, l.sales_order_line_id, l.qty - l.qty_picked as open
    into v_line
    from public.dispatch_lines l where l.id = p_line and l.dispatch_id = p_dispatch
     for update;
  if not found then
    perform app.stock_refuse('surplus_dispatch_invalid');
  end if;
  if p_lots is null or pg_catalog.jsonb_typeof(p_lots) <> 'array'
     or pg_catalog.jsonb_array_length(p_lots) not between 1 and 200
     or (select count(distinct e ->> 'lot_id') from pg_catalog.jsonb_array_elements(p_lots) e)
        <> pg_catalog.jsonb_array_length(p_lots)
     or exists (select 1 from pg_catalog.jsonb_array_elements(p_lots) e
                 left join public.surplus_pool p on p.id = (e ->> 'lot_id')::uuid
                where p.id is null or p.entity_id <> v_d.entity_id or p.item_id <> v_line.item_id
                   or p.warehouse_id <> v_d.from_warehouse_id) then
    perform app.stock_refuse('surplus_lot_missing');
  end if;
  select coalesce(sum((e ->> 'qty')::numeric(12, 3)), 0) into v_total
    from pg_catalog.jsonb_array_elements(p_lots) e;
  if v_total > v_line.open
     or v_total > coalesce((select sum(r.qty) from public.reservations r
                             where r.sales_order_line_id = v_line.sales_order_line_id
                               and r.item_id = v_line.item_id
                               and r.warehouse_id = v_d.from_warehouse_id
                               and r.state = 'active'), 0) then
    perform app.stock_refuse('surplus_reuse_exceeds');
  end if;

  -- H1's order: the hub, the lots' bins and the reservations' bins, their balances; then the
  -- reservations, then the lots.
  select pg_catalog.array_agg(distinct b) into v_bins
    from (select p.bin_id as b from public.surplus_pool p
           where p.id in (select (e ->> 'lot_id')::uuid from pg_catalog.jsonb_array_elements(p_lots) e)
          union
          select r.bin_id from public.reservations r
           where r.sales_order_line_id = v_line.sales_order_line_id and r.item_id = v_line.item_id
             and r.warehouse_id = v_d.from_warehouse_id and r.state = 'active') x;
  perform app.surplus_lock(v_d.entity_id, v_d.from_warehouse_id, v_bins, v_line.item_id);
  perform 1 from public.reservations r
   where r.sales_order_line_id = v_line.sales_order_line_id and r.item_id = v_line.item_id
     and r.warehouse_id = v_d.from_warehouse_id and r.state = 'active'
   order by r.id
   for update;
  perform 1 from public.surplus_pool p
   where p.id in (select (e ->> 'lot_id')::uuid from pg_catalog.jsonb_array_elements(p_lots) e)
   order by p.id
   for update;

  -- The lots held for the line.
  for v_el in select e from pg_catalog.jsonb_array_elements(p_lots) e order by e ->> 'lot_id' loop
    select * into v_lot from public.surplus_pool p where p.id = (v_el ->> 'lot_id')::uuid;
    if v_lot.state <> 'available' then
      perform app.stock_refuse('surplus_lot_not_available');
    end if;
    if v_lot.serial_id is not null and (v_el ->> 'qty')::numeric <> 1 then
      perform app.stock_refuse('surplus_exceeds_lot');
    end if;
    perform app.surplus_take(v_lot.id, (v_el ->> 'qty')::numeric(12, 3), 'held', p_line, null, null);
    if v_lot.serial_id is not null then
      insert into public.dispatch_serials (id, entity_id, dispatch_id, dispatch_line_id, serial_id, created_by)
      values (app.uuid_v7(), v_d.entity_id, p_dispatch, p_line, v_lot.serial_id, v_actor);
    end if;
  end loop;
  update public.dispatch_lines set qty_picked = qty_picked + v_total where id = p_line;

  -- The same quantity of the line's reservations released, newest first.
  v_left := v_total;
  for v_res in
    select r.id, r.qty from public.reservations r
     where r.sales_order_line_id = v_line.sales_order_line_id and r.item_id = v_line.item_id
       and r.warehouse_id = v_d.from_warehouse_id and r.state = 'active'
     order by r.created_at desc, r.id desc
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
    perform app.stock_refuse('surplus_reuse_exceeds');
  end if;
  select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
           'reservationId', u.reservation_id, 'salesOrderId', u.sales_order_id, 'itemId', u.item_id)),
         '[]'::jsonb)
    into v_released
    from app.stock_unreserve(v_release, 'released', 'moved', null) u;
  -- What the leftovers cover stays counted on the need: the release put it back on order.
  update public.reservation_needs n
     set qty_backordered = greatest(0, n.qty_backordered - v_total)
   where n.sales_order_line_id = v_line.sales_order_line_id and n.item_id = v_line.item_id;
  perform app.sync_line_backorders(array[v_line.sales_order_line_id]);
  return pg_catalog.jsonb_build_object('qty', v_total, 'released', v_released);
end
$$;
--> statement-breakpoint
revoke execute on function app.surplus_reuse(uuid, uuid, jsonb) from public, readonly_reporter, app_reader;
--> statement-breakpoint
grant execute on function app.surplus_reuse(uuid, uuid, jsonb) to app_user;
--> statement-breakpoint

--     app.surplus_unhold(dispatch, line): the lots held for a draft dispatch's line (every line's,
--     with none named) are available again, the line's picked quantity falls by them, and the
--     need they covered is back on order. A held serial is on the dispatch's serials, which are
--     append-only (D2), so it comes off only with the dispatch's cancellation
--     (surplus_serial_on_dispatch). Answers the quantity freed.
create or replace function app.surplus_unhold(p_dispatch uuid, p_line uuid) returns numeric
  language plpgsql volatile security definer set search_path = '' as $$
declare
  v_actor uuid := app.user_id();
  v_d public.dispatches;
  v_total numeric(12, 3);
  v_lines uuid[];
begin
  if v_actor is null or not app.has_perm('inventory.dispatch.write:entity') then
    raise exception 'inventory.dispatch.write is required' using errcode = '42501';
  end if;
  v_d := app.dispatch_for_change(p_dispatch);
  if v_d.state <> 'draft' then
    perform app.stock_refuse('surplus_dispatch_invalid');
  end if;
  perform 1 from public.surplus_pool p
    join public.dispatch_lines dl on dl.id = p.dispatch_line_id
   where dl.dispatch_id = p_dispatch and (p_line is null or dl.id = p_line) and p.state = 'held'
   order by p.id
     for update of p;
  if exists (select 1 from public.surplus_pool p
               join public.dispatch_lines dl on dl.id = p.dispatch_line_id
              where dl.dispatch_id = p_dispatch and (p_line is null or dl.id = p_line)
                and p.state = 'held' and p.serial_id is not null) then
    perform app.stock_refuse('surplus_serial_on_dispatch');
  end if;
  with freed as (
    update public.surplus_pool p
       set state = 'available', state_changed_at = pg_catalog.now(), dispatch_line_id = null,
           updated_by = v_actor
      from public.dispatch_lines dl
     where dl.id = p.dispatch_line_id and dl.dispatch_id = p_dispatch
       and (p_line is null or dl.id = p_line) and p.state = 'held'
    returning dl.id as line_id, dl.sales_order_line_id, p.item_id, p.qty
  ), picked as (
    update public.dispatch_lines l
       set qty_picked = l.qty_picked - x.qty
      from (select f.line_id, sum(f.qty) as qty from freed f group by f.line_id) x
     where l.id = x.line_id
    returning l.id
  ), owed as (
    update public.reservation_needs n
       set qty_backordered = least(n.qty_needed, n.qty_backordered + x.qty)
      from (select f.sales_order_line_id, f.item_id, sum(f.qty) as qty
              from freed f group by f.sales_order_line_id, f.item_id) x
     where n.sales_order_line_id = x.sales_order_line_id and n.item_id = x.item_id
    returning n.sales_order_line_id
  )
  select (select coalesce(sum(f.qty), 0) from freed f),
         (select pg_catalog.array_agg(distinct o.sales_order_line_id) from owed o)
    into v_total, v_lines;
  if v_lines is not null then
    perform app.sync_line_backorders(v_lines);
  end if;
  return v_total;
end
$$;
--> statement-breakpoint
revoke execute on function app.surplus_unhold(uuid, uuid) from public, readonly_reporter, app_reader;
--> statement-breakpoint
grant execute on function app.surplus_unhold(uuid, uuid) to app_user;
