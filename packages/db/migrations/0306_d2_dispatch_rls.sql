-- D2 dispatch, challans and the e-way bill gate (docs/03-roadmap-appendix/phase3.md §8.1,
-- docs/runs/phase3/d2-dispatch.md; questions 7 (a) and 8 (a)): row security and grants of the
-- dispatch tables, the ledger reasons D2 opens (`pick`, `issue`, and the reversal of a pick), the
-- file purposes of the arrival photo and the challan's PDF, and the definers that make, pick, ready,
-- record the e-way bill of, depart, deliver and cancel a dispatch.
--
-- Every write to the seven tables goes through these definers: no request role may insert, update
-- or delete a row, so the e-way bill gate of app.dispatch_depart() holds on every path, a direct
-- call of the definer included. Each definer checks its grant itself.
--
-- The lock order of every dispatch path: the sales order (for update; a transfer has none), then
-- the dispatch (for update), then H1's order (hubs for share by id, bins for share by id, the
-- balances for update by company, hub, bin and item), then the reservations, as H2's paths take
-- theirs; app.stock_move() takes the same order for what it touches.

-- 1. Timestamps.
create trigger set_updated_at before update on dispatches for each row execute function app.set_updated_at();
--> statement-breakpoint
create trigger set_updated_at before update on dispatch_lines for each row execute function app.set_updated_at();
--> statement-breakpoint
create trigger set_updated_at before update on delivery_challans for each row execute function app.set_updated_at();
--> statement-breakpoint

-- 2. Row security. A dispatch is read in its company with inventory.stock.read or
--    inventory.dispatch.write for the company, or with its order by whoever reads the order (the
--    order's own rules); a transfer, which has no order, only by the first two. Its lines, picks,
--    serials, packages, challan and e-way bills are read with it. No cost is in any of them but a
--    transfer's consignment value, which the DTOs show only with finance.cost.read.
alter table dispatches enable row level security;
--> statement-breakpoint
alter table dispatches force row level security;
--> statement-breakpoint
alter table dispatch_lines enable row level security;
--> statement-breakpoint
alter table dispatch_lines force row level security;
--> statement-breakpoint
alter table dispatch_picks enable row level security;
--> statement-breakpoint
alter table dispatch_picks force row level security;
--> statement-breakpoint
alter table dispatch_serials enable row level security;
--> statement-breakpoint
alter table dispatch_serials force row level security;
--> statement-breakpoint
alter table dispatch_packages enable row level security;
--> statement-breakpoint
alter table dispatch_packages force row level security;
--> statement-breakpoint
alter table delivery_challans enable row level security;
--> statement-breakpoint
alter table delivery_challans force row level security;
--> statement-breakpoint
alter table eway_bills enable row level security;
--> statement-breakpoint
alter table eway_bills force row level security;
--> statement-breakpoint
create policy dispatches_read on dispatches for select to app_user, app_reader using (
  entity_id = any ((select app.entity_ids())::int[])
  and ((select app.has_perm('inventory.stock.read:entity'))
       or (select app.has_perm('inventory.dispatch.write:entity'))
       or (sales_order_id is not null
           and exists (select 1 from sales_orders so where so.id = dispatches.sales_order_id))));
--> statement-breakpoint
create policy dispatch_lines_read on dispatch_lines for select to app_user, app_reader using (
  entity_id = any ((select app.entity_ids())::int[])
  and exists (select 1 from dispatches d where d.id = dispatch_lines.dispatch_id));
--> statement-breakpoint
create policy dispatch_picks_read on dispatch_picks for select to app_user, app_reader using (
  entity_id = any ((select app.entity_ids())::int[])
  and exists (select 1 from dispatches d where d.id = dispatch_picks.dispatch_id));
--> statement-breakpoint
create policy dispatch_serials_read on dispatch_serials for select to app_user, app_reader using (
  entity_id = any ((select app.entity_ids())::int[])
  and exists (select 1 from dispatches d where d.id = dispatch_serials.dispatch_id));
--> statement-breakpoint
create policy dispatch_packages_read on dispatch_packages for select to app_user, app_reader using (
  entity_id = any ((select app.entity_ids())::int[])
  and exists (select 1 from dispatches d where d.id = dispatch_packages.dispatch_id));
--> statement-breakpoint
create policy delivery_challans_read on delivery_challans for select to app_user, app_reader using (
  entity_id = any ((select app.entity_ids())::int[])
  and exists (select 1 from dispatches d where d.id = delivery_challans.dispatch_id));
--> statement-breakpoint
create policy eway_bills_read on eway_bills for select to app_user, app_reader using (
  entity_id = any ((select app.entity_ids())::int[])
  and exists (select 1 from dispatches d where d.id = eway_bills.dispatch_id));
--> statement-breakpoint
revoke all on dispatches, dispatch_lines, dispatch_picks, dispatch_serials, dispatch_packages,
  delivery_challans, eway_bills
  from public, app_user, app_reader, readonly_reporter, auth_service, outbox_publisher, webhook_receiver;
--> statement-breakpoint
grant select on dispatches, dispatch_lines, dispatch_picks, dispatch_serials, dispatch_packages,
  delivery_challans, eway_bills to app_user, app_reader;
--> statement-breakpoint

-- 3. E-way bills are append-only (an extension is a new row), and so are a dispatch's picks but
--    for the reversal that puts one back, its serials and its packages, whatever role writes.
create or replace function app.dispatch_append_only() returns trigger
  language plpgsql set search_path = '' as $$
declare
  v_kept public.dispatch_picks;
begin
  if tg_op = 'UPDATE' and tg_table_name = 'dispatch_picks' then
    v_kept := new;
    v_kept.put_back_movement_id := old.put_back_movement_id;
    if v_kept is not distinct from old and old.put_back_movement_id is null then
      return new;
    end if;
  end if;
  raise exception '% is append-only', tg_table_name using errcode = 'insufficient_privilege';
end
$$;
--> statement-breakpoint
revoke execute on function app.dispatch_append_only() from public, readonly_reporter;
--> statement-breakpoint
create trigger eway_bills_append_only before update or delete on eway_bills
  for each row execute function app.dispatch_append_only();
--> statement-breakpoint
create trigger dispatch_picks_append_only before update or delete on dispatch_picks
  for each row execute function app.dispatch_append_only();
--> statement-breakpoint
create trigger dispatch_serials_append_only before update or delete on dispatch_serials
  for each row execute function app.dispatch_append_only();
--> statement-breakpoint
create trigger dispatch_packages_append_only before update or delete on dispatch_packages
  for each row execute function app.dispatch_append_only();
--> statement-breakpoint

-- 4. The ledger reasons D2 opens (X4's registry; app.stock_move() is not redefined). A pick takes
--    stock from a storage bin to the hub's dispatch bin and its serial to `picked`; it is
--    reversible, and its reversal (a cancelled dispatch putting it back) needs the pick's own grant
--    and takes the serial back to `in_stock`. An issue takes the picked stock out of the company on
--    a delivery's departure (the serial `in_transit`, in no bin) or, on a transfer's, into the
--    transit hub's bin for the pair (the serial `in_stock` there, as H1's transfer then moves it on
--    to the receiving hub's bin). Both need inventory.dispatch.write for the company, and only the
--    dispatch definers post them (section 5).
insert into app.stock_reason_grants (reason, permission, reversible, opened_by) values
  ('pick', 'inventory.dispatch.write:entity', true, 'd2-dispatch'),
  ('issue', 'inventory.dispatch.write:entity', false, 'd2-dispatch')
  on conflict (reason) do nothing;
--> statement-breakpoint
insert into app.stock_reason_moves (reason, direction, from_states, creates, to_state, opened_by) values
  ('pick', 'transfer', '{in_stock,reserved}', false, 'picked', 'd2-dispatch'),
  ('issue', 'out', '{picked}', false, 'in_transit', 'd2-dispatch'),
  ('issue', 'transfer', '{picked}', false, 'in_stock', 'd2-dispatch')
  on conflict (reason, direction, reverses_reason) do nothing;
--> statement-breakpoint
insert into app.stock_reason_moves
    (reason, reverses_reason, direction, from_states, creates, to_state, opened_by)
  values ('reversal', 'pick', 'transfer', '{picked}', false, 'in_stock', 'd2-dispatch')
  on conflict (reason, direction, reverses_reason) do nothing;
--> statement-breakpoint

-- 5. Only a dispatch posts its picks and issues and puts a pick back. A movement of reason `pick`
--    or `issue`, or the reversal of one, names its dispatch (ref_type `dispatch`), is posted while
--    a dispatch definer holds that dispatch, and finds the dispatch in the state the definer just
--    left it in: a pick in `draft` into its hub's dispatch bin, an issue in `in_transit` departed
--    in this transaction out of that bin, a reversal of a pick in `cancelled` in this transaction.
--    The hold is a row of app.dispatch_posting_scope for this transaction and dispatch, written
--    and removed by app.dispatch_post() alone: no request role reads or writes the table, so no
--    session can claim it, as it could a setting. Refused otherwise (stock_dispatch_only), so
--    neither a direct call of app.stock_move() nor any command but the dispatch's moves stock out
--    of a hub past the e-way bill gate.
create table app.dispatch_posting_scope (
  tx xid8 not null,
  dispatch_id uuid not null
);
--> statement-breakpoint
revoke all on app.dispatch_posting_scope from public;
--> statement-breakpoint
create index dispatch_posting_scope_tx_dispatch_idx on app.dispatch_posting_scope (tx, dispatch_id);
--> statement-breakpoint
create or replace function app.dispatch_movement_check() returns trigger
  language plpgsql security definer set search_path = '' as $$
declare
  v_reversed text;
begin
  if new.reason = 'reversal' then
    select m.reason into v_reversed from public.stock_movements m where m.id = new.reverses_id;
    if v_reversed is distinct from 'pick' and v_reversed is distinct from 'issue' then
      return new;
    end if;
  elsif new.reason not in ('pick', 'issue') then
    return new;
  end if;
  if new.ref_type is distinct from 'dispatch'
     or not exists (select 1 from app.dispatch_posting_scope s
                     where s.tx = pg_catalog.pg_current_xact_id() and s.dispatch_id = new.ref_id)
     or not exists (
       select 1 from public.dispatches d
        where d.id = new.ref_id and d.entity_id = new.entity_id
          and ((new.reason = 'pick' and d.state = 'draft'
                and exists (select 1 from public.bins b
                             where b.id = new.to_bin_id and b.kind = 'dispatch'
                               and b.warehouse_id = d.from_warehouse_id))
               or (new.reason = 'issue' and d.state = 'in_transit'
                   and d.departed_at = pg_catalog.now()
                   and exists (select 1 from public.bins b
                                where b.id = new.from_bin_id and b.kind = 'dispatch'
                                  and b.warehouse_id = d.from_warehouse_id))
               or (new.reason = 'reversal' and v_reversed = 'pick' and d.state = 'cancelled'
                   and d.state_changed_at = pg_catalog.now()))) then
    perform app.stock_refuse('stock_dispatch_only');
  end if;
  return new;
end
$$;
--> statement-breakpoint
revoke execute on function app.dispatch_movement_check() from public, readonly_reporter, app_user, app_reader;
--> statement-breakpoint
create trigger stock_movements_dispatch_check before insert on stock_movements
  for each row execute function app.dispatch_movement_check();
--> statement-breakpoint

-- 6. The file purposes, as J3's latest definition (Q1's `label_sheet`, FN1's `proforma_pdf`, U2's
--    `purchase_order_pdf`, J3's `customer_document` write, whose read is J3's own policy) with
--    D2's two added: the arrival photo, uploaded by whoever records a
--    dispatch's arrival (inventory.dispatch.write for the company) and read with the stock
--    (inventory.stock.read); the challan's PDF, stored only by the render worker and read with
--    the stock. packages/domain/src/files/purposes.ts mirrors it and a test compares the two.
create or replace function app.file_purpose_grant(p_purpose text, p_access text) returns text
language sql immutable parallel safe set search_path = '' as $$
  select case p_access
    when 'write' then case p_purpose
      when 'import' then 'imports.write:entity'
      when 'quote_pdf' then 'files.process:entity'
      when 'signed_quote' then 'sales.quote.send:own'
      when 'entity_logo' then 'admin.entities.write:all'
      when 'letterhead' then 'admin.entities.write:all'
      when 'print_proof' then 'files.process:entity'
      when 'knowledge' then 'knowledge.vault.write:all'
      when 'consent_evidence' then 'crm.account.write:own'
      when 'vendor_quote' then 'procurement.rate.read:entity'
      when 'label_sheet' then 'files.process:entity'
      when 'proforma_pdf' then 'files.process:entity'
      when 'purchase_order_pdf' then 'files.process:entity'
      when 'customer_document' then 'documents.write:own'
      when 'arrival_photo' then 'inventory.dispatch.write:entity'
      when 'challan_pdf' then 'files.process:entity'
    end
    when 'read' then case p_purpose
      when 'import' then 'imports.write'
      when 'quote_pdf' then 'crm.lead.read'
      when 'signed_quote' then 'crm.lead.read'
      when 'entity_logo' then 'company'
      when 'letterhead' then 'company'
      when 'print_proof' then 'admin.entities.write'
      when 'consent_evidence' then 'crm.account.write'
      when 'vendor_quote' then 'procurement.rate.read'
      when 'label_sheet' then 'inventory.stock.move'
      when 'proforma_pdf' then 'finance.read'
      when 'purchase_order_pdf' then 'procurement.rate.read'
      when 'arrival_photo' then 'inventory.stock.read'
      when 'challan_pdf' then 'inventory.stock.read'
    end
  end
$$;
--> statement-breakpoint

-- 7. The e-way bill threshold the gate reads: WORKSHOP_DEFAULTS.dispatch.ewayBillThresholdPaise
--    in rupees (₹50,000, STOCK-3). A consignment above it needs an e-way bill. A test holds the two
--    equal, so the client's answer changes both in one slice.
create or replace function app.dispatch_eway_threshold() returns numeric
  language sql immutable parallel safe set search_path = '' as $$
  select 50000.00::numeric(14, 2)
$$;
--> statement-breakpoint
revoke execute on function app.dispatch_eway_threshold() from public, readonly_reporter;
--> statement-breakpoint
grant execute on function app.dispatch_eway_threshold() to app_user, app_reader;
--> statement-breakpoint

-- 8. app.dispatch_for_change(dispatch): a dispatch of a company of the request, its order locked
--    for update first (a transfer has none), then the dispatch; dispatch_missing else. Called by
--    the definers below only.
create or replace function app.dispatch_for_change(p_id uuid) returns public.dispatches
  language plpgsql volatile security definer set search_path = '' as $$
declare
  v_order uuid;
  v_entity smallint;
  v_row public.dispatches;
begin
  select d.sales_order_id, d.entity_id into v_order, v_entity
    from public.dispatches d where d.id = p_id;
  if not found or not (v_entity = any (coalesce(app.entity_ids(), '{}'::int[]))) then
    perform app.stock_refuse('dispatch_missing');
  end if;
  if v_order is not null then
    perform 1 from public.sales_orders so where so.id = v_order for update;
  end if;
  select * into v_row from public.dispatches d where d.id = p_id for update;
  return v_row;
end
$$;
--> statement-breakpoint
revoke execute on function app.dispatch_for_change(uuid) from public, readonly_reporter, app_user, app_reader;
--> statement-breakpoint

--    app.dispatch_hub_bin(hub, kind, reason): the hub's bin of a kind in use (its dispatch or
--    receiving bin), in a godown or factory in use; refused with the reason given else.
create or replace function app.dispatch_hub_bin(p_hub uuid, p_kind text, p_reason text) returns uuid
  language plpgsql stable security definer set search_path = '' as $$
declare
  v_bin uuid;
begin
  select b.id into v_bin
    from public.bins b
    join public.warehouses w on w.id = b.warehouse_id
   where b.warehouse_id = p_hub and b.kind = p_kind and b.archived_at is null
     and w.archived_at is null and w.kind in ('godown', 'factory');
  if v_bin is null then
    perform app.stock_refuse(p_reason);
  end if;
  return v_bin;
end
$$;
--> statement-breakpoint
revoke execute on function app.dispatch_hub_bin(uuid, text, text) from public, readonly_reporter, app_user, app_reader;
--> statement-breakpoint

--    app.dispatch_transit_bin(hub, hub): the transit hub's bin for the pair, in use;
--    dispatch_transit_bin_missing else.
create or replace function app.dispatch_transit_bin(p_a uuid, p_b uuid) returns uuid
  language plpgsql stable security definer set search_path = '' as $$
declare
  v_bin uuid;
begin
  select b.id into v_bin
    from public.bins b
    join public.warehouses w on w.id = b.warehouse_id
   where b.kind = 'transit' and b.archived_at is null and w.archived_at is null
     and b.pair_a_warehouse_id = least(p_a, p_b) and b.pair_b_warehouse_id = greatest(p_a, p_b);
  if v_bin is null then
    perform app.stock_refuse('dispatch_transit_bin_missing');
  end if;
  return v_bin;
end
$$;
--> statement-breakpoint
revoke execute on function app.dispatch_transit_bin(uuid, uuid) from public, readonly_reporter, app_user, app_reader;
--> statement-breakpoint

--    app.dispatch_post(dispatch, lines): the batch posted through app.stock_move() while the
--    dispatch is held (section 5), answering its movement ids.
create or replace function app.dispatch_post(p_id uuid, p_lines jsonb) returns uuid[]
  language plpgsql volatile security definer set search_path = '' as $$
declare
  v_ids uuid[];
begin
  insert into app.dispatch_posting_scope (tx, dispatch_id) values (pg_catalog.pg_current_xact_id(), p_id);
  v_ids := app.stock_move(p_lines);
  delete from app.dispatch_posting_scope
   where tx = pg_catalog.pg_current_xact_id() and dispatch_id = p_id;
  return v_ids;
end
$$;
--> statement-breakpoint
revoke execute on function app.dispatch_post(uuid, jsonb) from public, readonly_reporter, app_user, app_reader;
--> statement-breakpoint

-- 9. app.dispatch_create(id, company, kind, order, hub, to_hub, lines): a dispatch in `draft`.
--    A delivery or a collection is made from a confirmed or partly dispatched order's active
--    reservations in one hub, a line per order line and item with the quantity reserved there;
--    none reserved there refuses it (dispatch_nothing_reserved), and so does another dispatch of
--    the order from the hub not yet gone (dispatch_already_open). A transfer moves the items and
--    quantities given from one hub to another, through the transit hub's bin for the pair into
--    the receiving hub's receiving bin; it needs inventory.stock.move for the company too, which
--    its arrival posts as H1's transfer. Numbered in its company from 1, with no gaps. Answers the
--    dispatch's number.
create type app.dispatch_take as (
  reservation_id uuid,
  bin_id uuid,
  qty numeric(12, 3),
  serial_id uuid
);
--> statement-breakpoint
create or replace function app.dispatch_create(p_id uuid, p_entity smallint, p_kind text,
                                               p_order uuid, p_hub uuid, p_to_hub uuid,
                                               p_lines jsonb)
  returns integer
  language plpgsql volatile security definer set search_path = '' as $$
declare
  v_actor uuid := app.user_id();
  v_order record;
  v_no integer;
  v_count integer;
begin
  if v_actor is null or not app.has_perm('inventory.dispatch.write:entity') then
    raise exception 'inventory.dispatch.write is required' using errcode = '42501';
  end if;
  if not (p_entity = any (coalesce(app.entity_ids(), '{}'::int[]))) then
    raise exception 'company % is outside the request', p_entity using errcode = '42501';
  end if;
  if p_kind is null or p_kind not in ('delivery', 'collect', 'transfer') then
    raise exception 'dispatch_create: % is not a kind of dispatch', p_kind using errcode = '22023';
  end if;
  if p_kind = 'transfer' then
    if not app.has_perm('inventory.stock.move:entity') then
      raise exception 'inventory.stock.move is required for a transfer' using errcode = '42501';
    end if;
    if p_order is not null or p_to_hub is null then
      raise exception 'dispatch_create: a transfer names a hub and no order' using errcode = '22023';
    end if;
    if p_to_hub = p_hub then
      perform app.stock_refuse('dispatch_transfer_same_hub');
    end if;
  elsif p_order is null or p_to_hub is not null then
    raise exception 'dispatch_create: a delivery names an order and no hub to go to' using errcode = '22023';
  end if;

  if p_kind <> 'transfer' then
    select so.id, so.entity_id, so.state into v_order
      from public.sales_orders so where so.id = p_order
       for update;
    if not found or v_order.entity_id <> p_entity then
      perform app.stock_refuse('dispatch_order_missing');
    end if;
    if v_order.state not in ('confirmed', 'partially_dispatched') then
      perform app.stock_refuse('dispatch_order_not_open');
    end if;
  end if;
  perform app.dispatch_hub_bin(p_hub, 'dispatch', 'dispatch_hub_missing');
  if p_kind = 'transfer' then
    perform app.dispatch_hub_bin(p_to_hub, 'receiving', 'dispatch_receiving_bin_missing');
    perform app.dispatch_transit_bin(p_hub, p_to_hub);
  end if;
  if p_kind <> 'transfer'
     and exists (select 1 from public.dispatches d
                  where d.sales_order_id = p_order and d.from_warehouse_id = p_hub
                    and d.state in ('draft', 'ready')) then
    perform app.stock_refuse('dispatch_already_open');
  end if;

  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtext('app.dispatch_no'), p_entity);
  select coalesce(max(d.dispatch_no), 0) + 1 into v_no from public.dispatches d where d.entity_id = p_entity;
  insert into public.dispatches (id, entity_id, dispatch_no, kind, sales_order_id, from_warehouse_id,
                                 to_warehouse_id, state, created_by)
  values (p_id, p_entity, v_no, p_kind, p_order, p_hub, p_to_hub, 'draft', v_actor);

  if p_kind <> 'transfer' then
    insert into public.dispatch_lines (id, entity_id, dispatch_id, position, sales_order_line_id,
                                       item_id, qty, created_by)
    select app.uuid_v7(), p_entity, p_id,
           row_number() over (order by l.position, i.sku, r.item_id), r.sales_order_line_id,
           r.item_id, sum(r.qty), v_actor
      from public.reservations r
      join public.sales_order_lines l on l.id = r.sales_order_line_id
      join public.items i on i.id = r.item_id
     where r.sales_order_id = p_order and r.warehouse_id = p_hub and r.state = 'active'
     group by r.sales_order_line_id, r.item_id, l.position, i.sku;
    get diagnostics v_count = row_count;
    if v_count = 0 then
      perform app.stock_refuse('dispatch_nothing_reserved');
    end if;
  else
    if p_lines is null or pg_catalog.jsonb_typeof(p_lines) <> 'array'
       or pg_catalog.jsonb_array_length(p_lines) not between 1 and 200 then
      perform app.stock_refuse('dispatch_line_invalid');
    end if;
    if exists (select 1 from pg_catalog.jsonb_array_elements(p_lines) e
                left join public.items i on i.id = (e ->> 'item_id')::uuid
               where i.id is null or not i.is_active or i.archived_at is not null or not i.is_stocked
                  or (e ->> 'qty')::numeric(12, 3) is null or (e ->> 'qty')::numeric(12, 3) <= 0
                  or (i.is_serial_tracked
                      and (e ->> 'qty')::numeric <> pg_catalog.trunc((e ->> 'qty')::numeric)))
       or (select count(distinct e ->> 'item_id') from pg_catalog.jsonb_array_elements(p_lines) e)
          <> pg_catalog.jsonb_array_length(p_lines) then
      perform app.stock_refuse('dispatch_line_invalid');
    end if;
    insert into public.dispatch_lines (id, entity_id, dispatch_id, position, sales_order_line_id,
                                       item_id, qty, created_by)
    select app.uuid_v7(), p_entity, p_id, e.n, null, (e.v ->> 'item_id')::uuid,
           (e.v ->> 'qty')::numeric(12, 3), v_actor
      from pg_catalog.jsonb_array_elements(p_lines) with ordinality as e(v, n);
  end if;
  return v_no;
end
$$;
--> statement-breakpoint
revoke execute on function app.dispatch_create(uuid, smallint, text, uuid, uuid, uuid, jsonb) from public, readonly_reporter, app_reader;
--> statement-breakpoint
grant execute on function app.dispatch_create(uuid, smallint, text, uuid, uuid, uuid, jsonb) to app_user;
--> statement-breakpoint

-- 10. app.dispatch_pick(dispatch, line, qty, serials): picks part or all of a draft dispatch's
--     line into the hub's dispatch bin. An untracked item takes a quantity, a tracked one its
--     serial numbers (one each). A delivery's pick comes from the line's active reservations in
--     the hub, oldest first; a tracked serial must lie in the bin of one of them, free of the
--     reservations already taken, and in stock (dispatch_serial_not_reserved else). Each
--     reservation taken whole becomes `picked`; one taken in part keeps the rest active and the
--     part taken becomes a new `picked` reservation; either way the quantity leaves its bin's
--     qty_reserved before the pick moves it (H2's rule: no outbound line goes below what a bin
--     holds for orders). A transfer's pick comes from the hub's free stock in its storage bins,
--     the bin with the most free first. More than the line has open refuses it
--     (dispatch_pick_exceeds); less reserved than asked, dispatch_pick_unreserved. Answers the pick
--     movements' ids.
create or replace function app.dispatch_pick(p_id uuid, p_line uuid, p_qty numeric, p_serials text[])
  returns uuid[]
  language plpgsql volatile security definer set search_path = '' as $$
declare
  v_actor uuid := app.user_id();
  v_d public.dispatches;
  v_line record;
  v_dispatch_bin uuid;
  v_want numeric(12, 3);
  v_left numeric(12, 3);
  v_take numeric(12, 3);
  v_takes app.dispatch_take[] := '{}';
  v_t app.dispatch_take;
  v_src record;
  v_serial record;
  v_sno text;
  v_res uuid;
  v_picked uuid;
  v_map jsonb := '{}'::jsonb;
  v_moves jsonb := '[]'::jsonb;
  v_ids uuid[];
  v_i integer := 0;
begin
  if v_actor is null or not app.has_perm('inventory.dispatch.write:entity') then
    raise exception 'inventory.dispatch.write is required' using errcode = '42501';
  end if;
  v_d := app.dispatch_for_change(p_id);
  if v_d.state <> 'draft' then
    perform app.stock_refuse('dispatch_transition_not_allowed');
  end if;
  select l.id, l.item_id, l.sales_order_line_id, l.qty - l.qty_picked as open,
         i.is_serial_tracked as tracked, i.sku
    into v_line
    from public.dispatch_lines l
    join public.items i on i.id = l.item_id
   where l.id = p_line and l.dispatch_id = p_id
     for update of l;
  if not found then
    perform app.stock_refuse('dispatch_line_missing');
  end if;
  if v_line.tracked then
    if p_qty is not null or coalesce(pg_catalog.cardinality(p_serials), 0) = 0
       or pg_catalog.cardinality(p_serials) > 200 then
      perform app.stock_refuse('dispatch_pick_shape',
        pg_catalog.jsonb_build_object('itemId', v_line.item_id, 'sku', v_line.sku));
    end if;
    if (select count(distinct pg_catalog.lower(pg_catalog.btrim(s))) from pg_catalog.unnest(p_serials) s)
       <> pg_catalog.cardinality(p_serials) then
      perform app.stock_refuse('dispatch_serial_repeated');
    end if;
    v_want := pg_catalog.cardinality(p_serials);
  else
    if p_serials is not null or p_qty is null or p_qty <= 0 then
      perform app.stock_refuse('dispatch_pick_shape',
        pg_catalog.jsonb_build_object('itemId', v_line.item_id, 'sku', v_line.sku));
    end if;
    v_want := p_qty;
  end if;
  if v_want > v_line.open then
    perform app.stock_refuse('dispatch_pick_exceeds',
      pg_catalog.jsonb_build_object('itemId', v_line.item_id, 'sku', v_line.sku));
  end if;
  v_dispatch_bin := app.dispatch_hub_bin(v_d.from_warehouse_id, 'dispatch', 'dispatch_hub_missing');

  -- H1's order over the hub, its storage bins and its dispatch bin, and the item's balances there.
  perform 1 from public.warehouses w where w.id = v_d.from_warehouse_id for share;
  perform 1 from public.bins b
   where b.warehouse_id = v_d.from_warehouse_id and (b.kind = 'storage' or b.id = v_dispatch_bin)
   order by b.id
   for share;
  perform app.stock_free_rows(v_d.entity_id, array[v_line.item_id], array[v_d.from_warehouse_id]);
  perform 1 from public.stock_balances sb
   where sb.entity_id = v_d.entity_id and sb.warehouse_id = v_d.from_warehouse_id
     and sb.item_id = v_line.item_id
   order by sb.entity_id, sb.warehouse_id, sb.bin_id, sb.item_id
   for update;

  if v_d.kind <> 'transfer' then
    -- The line's active reservations in the hub, locked by id after the balances.
    perform 1 from public.reservations r
     where r.sales_order_line_id = v_line.sales_order_line_id and r.item_id = v_line.item_id
       and r.warehouse_id = v_d.from_warehouse_id and r.state = 'active'
     order by r.id
     for update;
    if v_line.tracked then
      foreach v_sno in array p_serials loop
        v_res := null;
        select s.id, s.bin_id, s.state into v_serial
          from public.serials s
         where s.entity_id = v_d.entity_id and s.item_id = v_line.item_id
           and pg_catalog.lower(s.serial_no) = pg_catalog.lower(pg_catalog.btrim(v_sno));
        if found and v_serial.state in ('in_stock', 'reserved') then
          select r.id into v_res
            from public.reservations r
           where r.sales_order_line_id = v_line.sales_order_line_id and r.item_id = v_line.item_id
             and r.warehouse_id = v_d.from_warehouse_id and r.bin_id = v_serial.bin_id
             and r.state = 'active'
             and r.qty > coalesce((select sum(t.qty) from pg_catalog.unnest(v_takes) t
                                    where t.reservation_id = r.id), 0)
           order by r.created_at, r.id
           limit 1;
        end if;
        if v_res is null then
          perform app.stock_refuse('dispatch_serial_not_reserved',
            pg_catalog.jsonb_build_object('serialNo', pg_catalog.btrim(v_sno), 'sku', v_line.sku));
        end if;
        v_takes := v_takes || row(v_res, v_serial.bin_id, 1, v_serial.id)::app.dispatch_take;
      end loop;
    else
      v_left := v_want;
      for v_src in
        select r.id, r.bin_id, r.qty from public.reservations r
         where r.sales_order_line_id = v_line.sales_order_line_id and r.item_id = v_line.item_id
           and r.warehouse_id = v_d.from_warehouse_id and r.state = 'active'
         order by r.created_at, r.id
      loop
        exit when v_left <= 0;
        v_take := least(v_left, v_src.qty);
        v_takes := v_takes || row(v_src.id, v_src.bin_id, v_take, null)::app.dispatch_take;
        v_left := v_left - v_take;
      end loop;
      if v_left > 0 then
        perform app.stock_refuse('dispatch_pick_unreserved',
          pg_catalog.jsonb_build_object('itemId', v_line.item_id, 'sku', v_line.sku));
      end if;
    end if;

    -- Each reservation taken: whole, it is picked; in part, the part becomes a picked reservation.
    -- Either way its quantity leaves the bin's reserved quantity before the pick moves it.
    for v_src in
      select t.reservation_id, sum(t.qty) as qty, r.qty as held, r.bin_id
        from pg_catalog.unnest(v_takes) t
        join public.reservations r on r.id = t.reservation_id
       group by t.reservation_id, r.qty, r.bin_id
       order by t.reservation_id
    loop
      if v_src.qty = v_src.held then
        update public.reservations
           set state = 'picked', state_changed_at = pg_catalog.now(), updated_by = v_actor
         where id = v_src.reservation_id;
        v_picked := v_src.reservation_id;
      else
        v_picked := app.uuid_v7();
        update public.reservations
           set qty = qty - v_src.qty, updated_by = v_actor
         where id = v_src.reservation_id;
        insert into public.reservations (id, entity_id, sales_order_id, sales_order_line_id, item_id,
                                         warehouse_id, bin_id, qty, state, expires_at, from_arrivals,
                                         created_by)
        select v_picked, r.entity_id, r.sales_order_id, r.sales_order_line_id, r.item_id,
               r.warehouse_id, r.bin_id, v_src.qty, 'picked', r.expires_at, r.from_arrivals, v_actor
          from public.reservations r where r.id = v_src.reservation_id;
      end if;
      update public.stock_balances
         set qty_reserved = qty_reserved - v_src.qty
       where entity_id = v_d.entity_id and bin_id = v_src.bin_id and item_id = v_line.item_id;
      v_map := v_map || pg_catalog.jsonb_build_object(v_src.reservation_id::text, v_picked);
    end loop;
  else
    -- A transfer takes the hub's free stock (on hand less reserved) in its storage bins.
    if v_line.tracked then
      foreach v_sno in array p_serials loop
        select s.id, s.bin_id into v_serial
          from public.serials s
          join public.bins b on b.id = s.bin_id
         where s.entity_id = v_d.entity_id and s.item_id = v_line.item_id
           and pg_catalog.lower(s.serial_no) = pg_catalog.lower(pg_catalog.btrim(v_sno))
           and s.state = 'in_stock' and b.warehouse_id = v_d.from_warehouse_id
           and b.kind = 'storage' and b.archived_at is null;
        if not found then
          perform app.stock_refuse('dispatch_serial_not_in_hub',
            pg_catalog.jsonb_build_object('serialNo', pg_catalog.btrim(v_sno), 'sku', v_line.sku));
        end if;
        v_takes := v_takes || row(null, v_serial.bin_id, 1, v_serial.id)::app.dispatch_take;
      end loop;
    else
      v_left := v_want;
      for v_src in
        select sb.bin_id, sb.qty_on_hand - sb.qty_reserved as free
          from public.stock_balances sb
          join public.bins b on b.id = sb.bin_id
         where sb.entity_id = v_d.entity_id and sb.warehouse_id = v_d.from_warehouse_id
           and sb.item_id = v_line.item_id and b.kind = 'storage' and b.archived_at is null
           and sb.qty_on_hand > sb.qty_reserved
         order by sb.qty_on_hand - sb.qty_reserved desc, pg_catalog.lower(b.code), b.id
      loop
        exit when v_left <= 0;
        v_take := least(v_left, v_src.free);
        v_takes := v_takes || row(null, v_src.bin_id, v_take, null)::app.dispatch_take;
        v_left := v_left - v_take;
      end loop;
      if v_left > 0 then
        perform app.stock_refuse('stock_insufficient',
          pg_catalog.jsonb_build_object('itemId', v_line.item_id, 'sku', v_line.sku));
      end if;
    end if;
  end if;

  -- The picks, posted together; each movement is recorded with its reservation and serial.
  foreach v_t in array v_takes loop
    v_moves := v_moves || pg_catalog.jsonb_build_object(
      'reason', 'pick', 'entity_id', v_d.entity_id, 'item_id', v_line.item_id,
      'serial_id', v_t.serial_id, 'from_bin_id', v_t.bin_id, 'to_bin_id', v_dispatch_bin,
      'qty', v_t.qty, 'ref_type', 'dispatch', 'ref_id', p_id);
  end loop;
  v_ids := app.dispatch_post(p_id, v_moves);
  foreach v_t in array v_takes loop
    v_i := v_i + 1;
    insert into public.dispatch_picks (id, entity_id, dispatch_id, dispatch_line_id, reservation_id,
                                       item_id, from_bin_id, serial_id, qty, movement_id, created_by)
    values (app.uuid_v7(), v_d.entity_id, p_id, p_line,
            case when v_t.reservation_id is null then null
                 else (v_map ->> v_t.reservation_id::text)::uuid end,
            v_line.item_id, v_t.bin_id, v_t.serial_id, v_t.qty, v_ids[v_i], v_actor);
    if v_t.serial_id is not null then
      insert into public.dispatch_serials (id, entity_id, dispatch_id, dispatch_line_id, serial_id, created_by)
      values (app.uuid_v7(), v_d.entity_id, p_id, p_line, v_t.serial_id, v_actor);
    end if;
  end loop;
  update public.dispatch_lines set qty_picked = qty_picked + v_want where id = p_line;
  return v_ids;
end
$$;
--> statement-breakpoint
revoke execute on function app.dispatch_pick(uuid, uuid, numeric, text[]) from public, readonly_reporter, app_reader;
--> statement-breakpoint
grant execute on function app.dispatch_pick(uuid, uuid, numeric, text[]) to app_user;
--> statement-breakpoint

-- 11. app.dispatch_ready(dispatch, fy, seq, challan_no, packages, vehicle, driver, phone): a draft
--     dispatch with something picked (dispatch_nothing_picked else) is packed and ready, its
--     challan numbered. The number is the one app.next_document_no() drew in this transaction
--     from the company's `challan` series (the series' next number is the one after it), so a
--     rollback returns it and the series keeps no gaps. Its value is set: a delivery's line, the
--     picked share of its order line's total with GST (a kit's total split evenly between its
--     components); a transfer's, what was picked at the company's moving average, stored as the
--     consignment value only; a transfer of an item with no moving average in the company is
--     refused (dispatch_transfer_uncosted), so the gate never counts an uncosted item as ₹0. The packages are numbered from 1, each with its weight and the
--     dispatch lines and quantities in it, never more of a line than was picked
--     (dispatch_package_lines). The vehicle and driver are kept when given. Answers the challan.
create or replace function app.dispatch_ready(p_id uuid, p_fy text, p_seq integer, p_challan_no text,
                                              p_packages jsonb, p_vehicle text, p_driver text,
                                              p_phone text)
  returns uuid
  language plpgsql volatile security definer set search_path = '' as $$
declare
  v_actor uuid := app.user_id();
  v_d public.dispatches;
  v_value numeric(14, 2);
  v_challan uuid := app.uuid_v7();
begin
  if v_actor is null or not app.has_perm('inventory.dispatch.write:entity') then
    raise exception 'inventory.dispatch.write is required' using errcode = '42501';
  end if;
  v_d := app.dispatch_for_change(p_id);
  if v_d.state <> 'draft' then
    perform app.stock_refuse('dispatch_transition_not_allowed');
  end if;
  if not exists (select 1 from public.dispatch_lines l where l.dispatch_id = p_id and l.qty_picked > 0) then
    perform app.stock_refuse('dispatch_nothing_picked');
  end if;
  if not exists (select 1 from public.document_sequences s
                  where s.entity_id = v_d.entity_id and s.doc_type = 'challan' and s.fy = p_fy
                    and s.next_no = p_seq + 1) then
    raise exception 'dispatch_ready: challan % is not the number just drawn', p_seq using errcode = '22023';
  end if;

  if v_d.kind = 'transfer' then
    if exists (select 1 from public.dispatch_lines l
                 left join public.item_costs c on c.entity_id = l.entity_id and c.item_id = l.item_id
                where l.dispatch_id = p_id and l.qty_picked > 0 and c.moving_avg_cost is null) then
      perform app.stock_refuse('dispatch_transfer_uncosted');
    end if;
    select coalesce(pg_catalog.round(sum(l.qty_picked * c.moving_avg_cost), 2), 0)
      into v_value
      from public.dispatch_lines l
      join public.item_costs c on c.entity_id = l.entity_id and c.item_id = l.item_id
     where l.dispatch_id = p_id;
  else
    update public.dispatch_lines l
       set value = case when l.qty_picked = 0 then 0
                        else pg_catalog.round(sol.line_total * l.qty_picked / rn.qty_needed / n.needs, 2) end
      from public.sales_order_lines sol
      join public.reservation_needs rn on rn.sales_order_line_id = sol.id
      cross join lateral (select count(*) as needs from public.reservation_needs x
                           where x.sales_order_line_id = sol.id) n
     where l.dispatch_id = p_id and sol.id = l.sales_order_line_id and rn.item_id = l.item_id;
    select coalesce(sum(l.value), 0) into v_value from public.dispatch_lines l where l.dispatch_id = p_id;
  end if;

  if p_packages is not null and pg_catalog.jsonb_typeof(p_packages) = 'array'
     and pg_catalog.jsonb_array_length(p_packages) > 0 then
    if pg_catalog.jsonb_array_length(p_packages) > 999
       or exists (
         select 1
           from pg_catalog.jsonb_array_elements(p_packages) p(v)
          where pg_catalog.jsonb_typeof(p.v -> 'lines') is distinct from 'array'
             or pg_catalog.jsonb_array_length(p.v -> 'lines') = 0
             or ((p.v ->> 'weight_kg') is not null and (p.v ->> 'weight_kg')::numeric <= 0))
       or exists (
         select 1
           from pg_catalog.jsonb_array_elements(p_packages) p(v)
           cross join lateral pg_catalog.jsonb_array_elements(p.v -> 'lines') pl(v)
           left join public.dispatch_lines l
             on l.id = (pl.v ->> 'line_id')::uuid and l.dispatch_id = p_id
          group by (pl.v ->> 'line_id'), l.qty_picked, l.id
         having l.id is null or bool_or((pl.v ->> 'qty')::numeric(12, 3) <= 0)
             or sum((pl.v ->> 'qty')::numeric(12, 3)) > l.qty_picked) then
      perform app.stock_refuse('dispatch_package_lines');
    end if;
    insert into public.dispatch_packages (id, entity_id, dispatch_id, package_no, weight_kg, lines, created_by)
    select app.uuid_v7(), v_d.entity_id, p_id, p.n, (p.v ->> 'weight_kg')::numeric(9, 2),
           (select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
                     'lineId', pl.v ->> 'line_id', 'qty', (pl.v ->> 'qty')::numeric(12, 3)::text))
              from pg_catalog.jsonb_array_elements(p.v -> 'lines') pl(v)),
           v_actor
      from pg_catalog.jsonb_array_elements(p_packages) with ordinality as p(v, n);
  end if;

  insert into public.delivery_challans (id, entity_id, dispatch_id, challan_no, fy, seq, created_by)
  values (v_challan, v_d.entity_id, p_id, p_challan_no, p_fy, p_seq, v_actor);
  update public.dispatches
     set state = 'ready', state_changed_at = pg_catalog.now(), consignment_value = v_value,
         vehicle_no = coalesce(p_vehicle, vehicle_no), driver_name = coalesce(p_driver, driver_name),
         driver_phone = coalesce(p_phone, driver_phone), updated_by = v_actor
   where id = p_id;
  return v_challan;
end
$$;
--> statement-breakpoint
revoke execute on function app.dispatch_ready(uuid, text, integer, text, jsonb, text, text, text) from public, readonly_reporter, app_reader;
--> statement-breakpoint
grant execute on function app.dispatch_ready(uuid, text, integer, text, jsonb, text, text, text) to app_user;
--> statement-breakpoint

-- 12. app.dispatch_record_eway(dispatch, number, from, until, vehicle, ref_type, ref): an e-way
--     bill recorded on a dispatch not yet delivered or cancelled, by Accounts or the Inventory
--     Manager (inventory.eway.write for the company); a new row for an extension, which the
--     dispatch reads as its latest. The bill's vehicle, when it names one, becomes the dispatch's,
--     and the watch's alerts start again for the new bill. An e-way bill covers one consignment:
--     a number already recorded on another dispatch of the company is refused (eway_bill_taken),
--     under a lock on the number so two dispatches cannot take it at once. Answers the bill.
create or replace function app.dispatch_record_eway(p_id uuid, p_ewb text, p_from timestamptz,
                                                    p_until timestamptz, p_vehicle text,
                                                    p_ref_type text, p_ref text)
  returns uuid
  language plpgsql volatile security definer set search_path = '' as $$
declare
  v_actor uuid := app.user_id();
  v_d public.dispatches;
  v_bill uuid := app.uuid_v7();
begin
  if v_actor is null or not app.has_perm('inventory.eway.write:entity') then
    raise exception 'inventory.eway.write is required' using errcode = '42501';
  end if;
  v_d := app.dispatch_for_change(p_id);
  if v_d.state not in ('draft', 'ready', 'in_transit') then
    perform app.stock_refuse('dispatch_transition_not_allowed');
  end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtext('app.eway_bill_no'),
                                           pg_catalog.hashtext(p_ewb));
  if exists (select 1 from public.eway_bills b
              where b.entity_id = v_d.entity_id and b.ewb_no = p_ewb and b.dispatch_id <> p_id) then
    perform app.stock_refuse('eway_bill_taken');
  end if;
  insert into public.eway_bills (id, entity_id, dispatch_id, ewb_no, valid_from, valid_until,
                                 vehicle_no, linked_ref_type, linked_ref, recorded_by)
  values (v_bill, v_d.entity_id, p_id, p_ewb, p_from, p_until, p_vehicle, p_ref_type,
          pg_catalog.btrim(p_ref), v_actor);
  update public.dispatches
     set vehicle_no = coalesce(p_vehicle, vehicle_no), eway_alert_bill_id = null,
         eway_alert_stage = null, updated_by = v_actor
   where id = p_id;
  return v_bill;
end
$$;
--> statement-breakpoint
revoke execute on function app.dispatch_record_eway(uuid, text, timestamptz, timestamptz, text, text, text) from public, readonly_reporter, app_reader;
--> statement-breakpoint
grant execute on function app.dispatch_record_eway(uuid, text, timestamptz, timestamptz, text, text, text) to app_user;
--> statement-breakpoint

-- 13. app.dispatch_gate(dispatch): the departure's gate (NFR-07, INV-05), as the dispatch machine's
--     guard has it: above app.dispatch_eway_threshold(), the latest e-way bill recorded
--     (eway_bill_required), naming the vehicle the dispatch leaves in (vehicle_required), with a
--     validity begun (eway_bill_not_yet_valid) and not yet passed (eway_bill_expired); and, for a delivery or a collection, FN1's
--     payment gate (payment_milestone_open while a before-dispatch milestone is unpaid). J8 adds
--     the loan and DCR guards; until then they pass, and app.order_loan_gate() is not read here.
--     Raises the first refusal; called by app.dispatch_depart() only.
create or replace function app.dispatch_gate(p_d public.dispatches) returns void
  language plpgsql stable security definer set search_path = '' as $$
declare
  v_bill record;
begin
  if p_d.consignment_value > app.dispatch_eway_threshold() then
    select b.ewb_no, b.valid_from, b.valid_until, b.vehicle_no into v_bill
      from public.eway_bills b
     where b.dispatch_id = p_d.id
     order by b.recorded_at desc, b.id desc
     limit 1;
    if not found then
      perform app.stock_refuse('eway_bill_required');
    end if;
    if v_bill.vehicle_no is null or p_d.vehicle_no is distinct from v_bill.vehicle_no then
      perform app.stock_refuse('vehicle_required');
    end if;
    if v_bill.valid_from > pg_catalog.now() then
      perform app.stock_refuse('eway_bill_not_yet_valid');
    end if;
    if v_bill.valid_until <= pg_catalog.now() then
      perform app.stock_refuse('eway_bill_expired');
    end if;
  end if;
  if p_d.sales_order_id is not null
     and app.order_dispatch_payment_gate(p_d.sales_order_id) = 'open' then
    perform app.stock_refuse('payment_milestone_open');
  end if;
end
$$;
--> statement-breakpoint
revoke execute on function app.dispatch_gate(public.dispatches) from public, readonly_reporter, app_user, app_reader;
--> statement-breakpoint

-- 14. app.dispatch_depart(dispatch, vehicle, driver, phone): a ready dispatch leaves through the
--     gate (section 13), the vehicle and driver kept when given first. Its picked stock is issued
--     from the dispatch bin: out of the company for a delivery or a collection (serials
--     `in_transit`), into the transit hub's bin for the pair for a transfer. Answers the issue
--     movements' ids.
create or replace function app.dispatch_depart(p_id uuid, p_vehicle text, p_driver text, p_phone text)
  returns uuid[]
  language plpgsql volatile security definer set search_path = '' as $$
declare
  v_actor uuid := app.user_id();
  v_d public.dispatches;
  v_transit uuid;
  v_moves jsonb;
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
  return app.dispatch_post(p_id, v_moves);
end
$$;
--> statement-breakpoint
revoke execute on function app.dispatch_depart(uuid, text, text, text) from public, readonly_reporter, app_reader;
--> statement-breakpoint
grant execute on function app.dispatch_depart(uuid, text, text, text) to app_user;
--> statement-breakpoint

-- 15. app.dispatch_deliver(dispatch, photo): a dispatch in transit arrives, with the photo of the
--     material at the site (question 7 (a)): a ready `arrival_photo` file of the dispatch's company
--     the caller uploaded (arrival_photo_missing else). A delivery's or a collection's serials go
--     to the customer: `with_customer`, the order's customer and site, delivered now, under warranty
--     for the item's months from today in IST (C5; none when the item has none). Its order then
--     takes `dispatch.complete` when every need of the order is delivered in full by its delivered
--     dispatches, `dispatch.partial` otherwise. A transfer's stock moves from the transit hub's bin
--     into the receiving hub's receiving bin (H1's transfer, so inventory.stock.move is needed).
--     Answers the movements' ids and the order's event.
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
    return pg_catalog.jsonb_build_object('movementIds', pg_catalog.to_jsonb(v_ids), 'orderEvent', null);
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
  select coalesce(bool_and(coalesce(d.delivered, 0) >= rn.qty_needed), true) into v_complete
    from public.reservation_needs rn
    left join lateral (
      select sum(dl.qty_picked) as delivered
        from public.dispatch_lines dl
        join public.dispatches dd on dd.id = dl.dispatch_id
       where dd.sales_order_id = rn.sales_order_id and dd.state = 'delivered'
         and dl.sales_order_line_id = rn.sales_order_line_id and dl.item_id = rn.item_id) d on true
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
  return pg_catalog.jsonb_build_object('movementIds', pg_catalog.to_jsonb(v_ids), 'orderEvent', v_event);
end
$$;
--> statement-breakpoint
revoke execute on function app.dispatch_deliver(uuid, uuid) from public, readonly_reporter, app_reader;
--> statement-breakpoint
grant execute on function app.dispatch_deliver(uuid, uuid) to app_user;
--> statement-breakpoint

-- 16. app.dispatch_cancel(dispatch, reason): a draft or ready dispatch is cancelled with a reason.
--     Each pick is put back to the bin it came from (the pick's reversal), and its reservation is
--     active again and back in the bin's reserved quantity; if the order was cancelled meanwhile,
--     the reservation is released with the order's cancellation and the dispatch's reason instead
--     (app.stock_unreserve()). Answers the put-back movements' ids.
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
revoke execute on function app.dispatch_cancel(uuid, text) from public, readonly_reporter, app_reader;
--> statement-breakpoint
grant execute on function app.dispatch_cancel(uuid, text) to app_user;
