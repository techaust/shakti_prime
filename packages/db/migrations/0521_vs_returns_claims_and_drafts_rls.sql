-- Warranty claims and draft returns (vs-returns): a draft holds its serial numbers while it is written,
-- and a claim names its customer to whoever reads the claims of its company.

-- app.stock_return_set_lines(return, lines), as it was, and it locks the serial numbers before it
-- reads them: without the lock a claim ended, or a second return was drafted, on a product that went
-- on a draft return in the same moment. They come after the order and the return, in the order of
-- their ids, as app.stock_move() takes them after the balances, so nobody waits in a ring.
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
  -- The numbers asked for, held in the ledger's own order until this ends: a write-off, another return
  -- and a claim that ends with one of them (app.warranty_product_came()) wait for it, or are seen below.
  perform 1 from public.serials s
   where s.id in (
           select k.id
             from pg_catalog.jsonb_array_elements(p_lines) e
            cross join lateral pg_catalog.jsonb_array_elements_text(
                    case when pg_catalog.jsonb_typeof(e -> 'serial_nos') = 'array'
                         then e -> 'serial_nos' else '[]'::jsonb end) n(serial_no)
             join (select dl.id, dl.item_id from public.dispatch_lines dl
                    where dl.dispatch_id = v_r.dispatch_id
                   union all
                   select gl.id, gl.item_id from public.goods_receipt_lines gl
                    where gl.receipt_id = v_r.goods_receipt_id) l
               on l.id = (e ->> 'source_line_id')::uuid
             join public.serials k on k.item_id = l.item_id
              and pg_catalog.lower(k.serial_no) = pg_catalog.lower(pg_catalog.btrim(n.serial_no))
            where k.entity_id = v_r.entity_id)
   order by s.id
     for no key update;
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

-- app.warranty_claim_customers(claims): the customer of each claim and the village of its site, for a
-- person who may read the claims of the request's companies (the claims' own read policy), as
-- app.dispatch_order_facts() names the customer of a dispatch. A claim need not know its product, nor
-- so a dispatch. Accounts row security keeps customers from a Store Manager, and from whoever is one
-- in one of the companies they asked for together.
create function app.warranty_claim_customers(p_claims uuid[])
  returns table (claim_id uuid, customer_name text, village text)
  language plpgsql stable security definer set search_path = '' as $$
#variable_conflict use_column
begin
  if app.user_id() is null
     or not app.request_is_person()
     or not (app.has_perm('inventory.stock.read:entity')
             or app.has_perm('inventory.warranty.write:entity')) then
    raise exception 'a person with inventory.stock.read or inventory.warranty.write is required' using errcode = '42501';
  end if;
  if pg_catalog.cardinality(p_claims) > 500 then
    raise exception 'warranty_claim_customers: at most 500 claims' using errcode = '22023';
  end if;
  return query
    select c.id, a.name, cs.village
      from public.warranty_claims c
      join public.accounts a on a.id = c.account_id
      left join public.customer_sites cs on cs.id = c.site_id
     where c.id = any (p_claims)
       and c.entity_id = any (coalesce(app.entity_ids(), '{}'::int[]));
end
$$;
--> statement-breakpoint
revoke execute on function app.warranty_claim_customers(uuid[]) from public, readonly_reporter;
--> statement-breakpoint
grant execute on function app.warranty_claim_customers(uuid[]) to app_user, app_reader;
--> statement-breakpoint

-- app.warranty_claims_of_customer(text): the claims of the request's companies whose customer's name
-- holds the text; none under two letters. For whom app.warranty_claim_customers() is, and no more
-- than it names.
create function app.warranty_claims_of_customer(p_text text) returns setof uuid
  language plpgsql stable security definer set search_path = '' as $$
declare
  v_text text := pg_catalog.lower(pg_catalog.btrim(coalesce(p_text, '')));
begin
  if app.user_id() is null
     or not app.request_is_person()
     or not (app.has_perm('inventory.stock.read:entity')
             or app.has_perm('inventory.warranty.write:entity')) then
    raise exception 'a person with inventory.stock.read or inventory.warranty.write is required' using errcode = '42501';
  end if;
  if pg_catalog.char_length(v_text) < 2 then
    return;
  end if;
  return query
    select c.id
      from public.warranty_claims c
      join public.accounts a on a.id = c.account_id
     where c.entity_id = any (coalesce(app.entity_ids(), '{}'::int[]))
       and pg_catalog.strpos(pg_catalog.lower(a.name), v_text) > 0;
end
$$;
--> statement-breakpoint
revoke execute on function app.warranty_claims_of_customer(text) from public, readonly_reporter;
--> statement-breakpoint
grant execute on function app.warranty_claims_of_customer(text) to app_user, app_reader;
