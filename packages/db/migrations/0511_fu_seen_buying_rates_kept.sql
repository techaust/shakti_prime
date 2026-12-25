-- fu-seen-buying: app.po_lines_replace(order, lines), the lines of a draft purchase order replaced
--    as a set by a person who writes orders and may not read supplier rates
--    (procurement.po.update). Without procurement.rate.read the caller can neither read a rate nor
--    write one, so the lines they delete took every rate of the draft with them. This definer
--    replaces the lines as the caller's own writes would, and carries over the rate of each line
--    whose item stays in the same pack, with who entered it, its amount made again from the new
--    quantity. The order's vendor never changes. A new item has no rate, nor has one bought in
--    another pack since.
--    `p_lines` is [{item_id, qty, purchase_unit, unit_factor, tax_rate_id | null,
--    tax_rate_pct | null}]. The pack is the one the caller was held to: a catalogue that says another
--    by now is refused (purchase_order_pack_moved). The HSN comes from the catalogue.
--    Nothing it answers or refuses depends on a rate. A kept rate whose amount would not fit is left
--    out, since a refusal there would let the caller find the rate by trying quantities.
create function app.po_lines_replace(p_po_id uuid, p_lines jsonb) returns void
  language plpgsql volatile security definer set search_path = '' as $$
declare
  v_actor uuid := app.user_id();
  v_entity smallint;
  v_state text;
  v_rates jsonb;
  v_written integer;
begin
  if v_actor is null
     or not app.request_is_person()
     or not app.has_perm('procurement.po.write:entity') then
    raise exception 'a person with procurement.po.write is required' using errcode = '42501';
  end if;
  select p.entity_id, p.state into v_entity, v_state from public.purchase_orders p
   where p.id = p_po_id and p.entity_id = any (coalesce(app.entity_ids(), '{}'::int[]))
     for update;
  if not found then
    raise exception 'the order is outside the request' using errcode = '42501';
  end if;
  if v_state <> 'draft' then
    raise exception 'only a draft purchase order changes its lines'
      using errcode = 'check_violation', constraint = 'purchase_order_not_draft';
  end if;
  if p_lines is null or pg_catalog.jsonb_typeof(p_lines) <> 'array'
     or pg_catalog.jsonb_array_length(p_lines) not between 1 and 200 then
    raise exception 'an order has 1 to 200 lines'
      using errcode = 'check_violation', constraint = 'po_lines_line_no_check';
  end if;
  select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
           'item_id', l.item_id, 'purchase_unit', l.purchase_unit, 'unit_factor', l.unit_factor,
           'unit_rate', r.unit_rate, 'quote_id', r.quote_id, 'created_by', r.created_by)),
           '[]'::jsonb)
    into v_rates
    from public.po_lines l join public.po_line_rates r on r.po_line_id = l.id
   where l.po_id = p_po_id;
  delete from public.po_lines l where l.po_id = p_po_id;
  insert into public.po_lines (id, po_id, entity_id, line_no, item_id, qty, purchase_unit,
                               unit_factor, hsn, tax_rate_id, tax_rate_pct, created_by)
  select app.uuid_v7(), p_po_id, v_entity, e.n, i.id, (e.line ->> 'qty')::numeric(12, 3),
         coalesce(i.purchase_unit, i.unit), coalesce(i.purchase_unit_factor, 1), i.hsn,
         (e.line ->> 'tax_rate_id')::uuid, (e.line ->> 'tax_rate_pct')::numeric(5, 2), v_actor
    from pg_catalog.jsonb_array_elements(p_lines) with ordinality as e(line, n)
    join public.items i on i.id = (e.line ->> 'item_id')::uuid
                       and i.is_active and i.archived_at is null and i.is_stocked;
  get diagnostics v_written = row_count;
  if v_written <> pg_catalog.jsonb_array_length(p_lines) then
    raise exception 'an item cannot be bought into stock'
      using errcode = 'check_violation', constraint = 'purchase_order_item_unusable';
  end if;
  if exists (select 1 from pg_catalog.jsonb_to_recordset(p_lines)
                             as e(item_id uuid, purchase_unit text, unit_factor numeric)
               join public.po_lines l on l.po_id = p_po_id and l.item_id = e.item_id
              where (l.purchase_unit, l.unit_factor)
                    is distinct from (e.purchase_unit, e.unit_factor)) then
    raise exception 'an item is bought in another pack by now'
      using errcode = 'check_violation', constraint = 'purchase_order_pack_moved';
  end if;
  insert into public.po_line_rates (po_line_id, entity_id, unit_rate, amount, quote_id, created_by)
  select l.id, l.entity_id, k.unit_rate, pg_catalog.round(l.qty * k.unit_rate, 2), k.quote_id,
         k.created_by
    from pg_catalog.jsonb_to_recordset(v_rates)
           as k(item_id uuid, purchase_unit text, unit_factor numeric, unit_rate numeric,
                quote_id uuid, created_by uuid)
    join public.po_lines l on l.po_id = p_po_id and l.item_id = k.item_id
                          and l.purchase_unit = k.purchase_unit and l.unit_factor = k.unit_factor
   -- numeric(14, 2) holds twelve digits before the point.
   where pg_catalog.round(l.qty * k.unit_rate, 2) < 1000000000000;
end
$$;
--> statement-breakpoint
revoke execute on function app.po_lines_replace(uuid, jsonb) from public, readonly_reporter, app_reader;
--> statement-breakpoint
grant execute on function app.po_lines_replace(uuid, jsonb) to app_user;
--> statement-breakpoint
-- app.reorder_draft_po() as it stands, but that a line may name the pack its quantity was worked out
--    in (app.reorder_shortfalls() answers it): the job reads and writes in two statements, and an
--    item given another pack between them would be drafted with the old pack's number.
create or replace function app.reorder_draft_po(
  p_entity_id smallint, p_po_id uuid, p_po_no text, p_vendor_id uuid, p_warehouse_id uuid,
  p_lines jsonb
) returns void
  language plpgsql volatile security definer set search_path = '' as $$
declare
  v_actor uuid := app.user_id();
  v_vendor_state text;
  v_hub_state text;
  v_el jsonb;
  v_n smallint := 0;
begin
  if v_actor is null or not app.has_perm('procurement.reorder.draft:all') then
    raise exception 'procurement.reorder.draft is required' using errcode = '42501';
  end if;
  if not (p_entity_id = any (coalesce(app.entity_ids(), '{}'::int[]))) then
    raise exception 'company % is outside the request', p_entity_id using errcode = '42501';
  end if;
  select v.state_code into v_vendor_state from public.vendors v
   where v.id = p_vendor_id and v.is_active;
  if not found then
    raise exception 'the vendor is not active'
      using errcode = 'check_violation', constraint = 'purchase_order_vendor_inactive';
  end if;
  select w.state_code into v_hub_state from public.warehouses w
   where w.id = p_warehouse_id and w.archived_at is null and w.kind <> 'transit';
  if not found then
    raise exception 'the hub is not in use'
      using errcode = 'check_violation', constraint = 'purchase_order_hub_unusable';
  end if;
  if p_lines is null or pg_catalog.jsonb_typeof(p_lines) <> 'array'
     or pg_catalog.jsonb_array_length(p_lines) not between 1 and 200 then
    raise exception 'a reorder draft has 1 to 200 lines'
      using errcode = 'check_violation', constraint = 'po_lines_line_no_check';
  end if;
  insert into public.purchase_orders (id, entity_id, po_no, vendor_id, deliver_to_warehouse_id,
                                      state, source, drafted_by, vendor_state_code,
                                      place_of_supply_state_code, created_by)
  values (p_po_id, p_entity_id, p_po_no, p_vendor_id, p_warehouse_id, 'draft', 'reorder', v_actor,
          v_vendor_state, v_hub_state, v_actor);
  for v_el in select e from pg_catalog.jsonb_array_elements(p_lines) e loop
    v_n := v_n + 1;
    insert into public.po_lines (id, po_id, entity_id, line_no, item_id, qty, purchase_unit,
                                 unit_factor, hsn, tax_rate_id, tax_rate_pct, created_by)
    select app.uuid_v7(), p_po_id, p_entity_id, v_n, i.id, (v_el ->> 'qty')::numeric(12, 3),
           coalesce(v_el ->> 'purchase_unit', i.purchase_unit, i.unit),
           coalesce((v_el ->> 'unit_factor')::numeric(12, 3), i.purchase_unit_factor, 1), i.hsn,
           (v_el ->> 'tax_rate_id')::uuid, (v_el ->> 'tax_rate_pct')::numeric(5, 2), v_actor
      from public.items i
     where i.id = (v_el ->> 'item_id')::uuid and i.is_active and i.archived_at is null;
    if not found then
      raise exception 'the item is not in the catalogue'
        using errcode = 'check_violation', constraint = 'purchase_order_item_unusable';
    end if;
  end loop;
end
$$;
