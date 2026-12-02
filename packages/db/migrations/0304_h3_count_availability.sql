-- H3 with H2 (the addendum's re-check, C1): availability for a blinded counter. While a live count
-- covers a bin holding some of an item (app.stock_count_hides()), a caller who holds
-- inventory.count.record without inventory.stock.adjust (the Store Manager, who also sells and
-- reads stock) gets no quantity for a line taking that item: no free quantity on a quote, a draft
-- order or the quote builder's lines (app.free_availability(), which app.preview_availability()
-- calls too), and no reserved, backordered or dispatched quantity on a confirmed order. The
-- line's status and expected date stay. app.stock_count_hides() is false for every other caller,
-- so every other reader is unchanged. Both functions are H2's latest definitions with only that
-- change; their grants are unchanged (create or replace keeps them).
create or replace function app.free_availability(p_entity smallint, p_lines jsonb, p_counts boolean)
  returns table (line_id uuid, line_position integer, status text, expected_on date,
                 qty_free numeric)
  language sql stable security definer set search_path = '' as $$
  with lines as (
    select (e.el ->> 'line_id')::uuid as line_id, (e.el ->> 'position')::integer as position,
           (e.el ->> 'item_id')::uuid as item_id, (e.el ->> 'kit_id')::uuid as kit_id,
           (e.el ->> 'qty')::numeric as qty, e.n
      from pg_catalog.jsonb_array_elements(coalesce(p_lines, '[]'::jsonb)) with ordinality as e(el, n)
     where (e.el ->> 'qty')::numeric > 0),
  parts as (
    select l.n, l.line_id, l.position, false as is_kit, l.item_id as part_id,
           1::numeric as per_unit, l.qty as demand
      from lines l join public.items i on i.id = l.item_id and i.is_stocked
     where l.kit_id is null
    union all
    select l.n, l.line_id, l.position, true, kc.item_id, kc.qty, l.qty * kc.qty
      from lines l
      join public.kit_components kc on kc.kit_id = l.kit_id
      join public.items i on i.id = kc.item_id and i.is_stocked
     where l.kit_id is not null),
  free as (
    select p.part_id, coalesce(sum(greatest(sb.qty_on_hand - sb.qty_reserved, 0)), 0) as qty
      from (select distinct part_id from parts) p
      left join public.stock_balances sb
             on sb.entity_id = p_entity and sb.item_id = p.part_id
            and exists (select 1 from public.bins b
                          join public.warehouses w on w.id = b.warehouse_id
                         where b.id = sb.bin_id and b.kind = 'storage' and b.archived_at is null
                           and w.kind in ('godown', 'factory') and w.archived_at is null)
     group by p.part_id),
  demand as (
    select p.part_id, sum(p.demand) as qty from parts p group by p.part_id),
  per_line as (
    select p.n, p.line_id, p.position, bool_or(p.is_kit) as is_kit,
           bool_and(d.qty <= f.qty) as met,
           min(pg_catalog.floor(f.qty / p.per_unit)) as kits,
           min(f.qty) as item_free,
           bool_or(app.stock_count_hides(p_entity, p.part_id)) as hidden
      from parts p
      join free f on f.part_id = p.part_id
      join demand d on d.part_id = p.part_id
     group by p.n, p.line_id, p.position)
  select pl.line_id, pl.position,
         case when pl.met then 'covered'
              when (case when pl.is_kit then pl.kits else pl.item_free end) > 0 then 'partly_covered'
              else 'short' end,
         null::date,
         case when p_counts and not pl.hidden
              then (case when pl.is_kit then pl.kits else pl.item_free end) end
    from per_line pl
   order by pl.position, pl.n
$$;
--> statement-breakpoint
revoke execute on function app.free_availability(smallint, jsonb, boolean) from public, readonly_reporter, app_user, app_reader;
--> statement-breakpoint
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
    return query
      select l.id, l.position,
             case when l.qty_backordered = 0 then 'covered'
                  when l.qty_backordered >= l.qty then 'short'
                  else 'partly_covered' end,
             null::date,
             null::numeric,
             case when v_counts and not h.hidden then l.qty - l.qty_backordered end,
             case when v_counts and not h.hidden then l.qty_backordered end,
             case when v_counts and not h.hidden then 0::numeric end
        from public.sales_order_lines l
        cross join lateral (
          select coalesce(bool_or(app.stock_count_hides(v_entity, x.item_id)), false) as hidden
            from (select l.item_id where l.item_id is not null
                  union all
                  select kc.item_id from public.kit_components kc where kc.kit_id = l.kit_id) x) h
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
revoke execute on function app.line_availability(text, uuid) from public, readonly_reporter;
--> statement-breakpoint
grant execute on function app.line_availability(text, uuid) to app_user, app_reader;
