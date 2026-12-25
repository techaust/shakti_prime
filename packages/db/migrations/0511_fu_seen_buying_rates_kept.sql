-- fu-seen-buying: app.po_lines_replace(order, lines), the lines of a draft purchase order replaced
--    as a set by a person who writes orders and may not read supplier rates
--    (procurement.po.update). Without procurement.rate.read the caller can neither read a rate nor
--    write one, so the lines they delete took every rate of the draft with them. This definer
--    replaces the lines as the caller's own writes would, and carries over the rate of each line
--    whose item stays in the same purchase unit, its amount made again from the new quantity. The
--    order's vendor never changes. A new item has no rate, nor has one bought in another pack since.
--    `p_lines` is [{item_id, qty, tax_rate_id | null, tax_rate_pct | null}], as
--    app.reorder_draft_po() takes them; the purchase unit, factor and HSN come from the catalogue.
--    It answers whether any rate was carried over, for the audit row, never which nor how much.
create function app.po_lines_replace(p_po_id uuid, p_lines jsonb) returns boolean
  language plpgsql volatile security definer set search_path = '' as $$
declare
  v_actor uuid := app.user_id();
  v_entity smallint;
  v_state text;
  v_rates jsonb;
  v_written integer;
  v_kept integer;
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
           'unit_rate', r.unit_rate, 'quote_id', r.quote_id)), '[]'::jsonb)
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
  insert into public.po_line_rates (po_line_id, entity_id, unit_rate, amount, quote_id, created_by)
  select l.id, l.entity_id, k.unit_rate, pg_catalog.round(l.qty * k.unit_rate, 2), k.quote_id, v_actor
    from pg_catalog.jsonb_to_recordset(v_rates)
           as k(item_id uuid, purchase_unit text, unit_factor numeric, unit_rate numeric, quote_id uuid)
    join public.po_lines l on l.po_id = p_po_id and l.item_id = k.item_id
                          and l.purchase_unit = k.purchase_unit and l.unit_factor = k.unit_factor;
  get diagnostics v_kept = row_count;
  return v_kept > 0;
end
$$;
--> statement-breakpoint
revoke execute on function app.po_lines_replace(uuid, jsonb) from public, readonly_reporter, app_reader;
--> statement-breakpoint
grant execute on function app.po_lines_replace(uuid, jsonb) to app_user;
