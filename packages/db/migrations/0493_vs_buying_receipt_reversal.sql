-- vs-buying: app.goods_receipt_unpost(receipt) as U2 wrote it, with two changes.
-- 1. Of two receipts that lie in one bin with the same item, taking back the first writes a movement
--    out of the bin, which was counted against the second as goods that had moved on, so only one of
--    them could ever be taken back. A reversal takes out the goods of the movement it reverses and
--    no others, so it is counted against no other receipt.
-- 2. A movement that was itself reversed is counted no more: its goods lie where they lay. Goods
--    carried out and back by two movements of their own still are, since neither undoes the other.
-- Every other movement out of the bin still refuses it, and so does a balance too small, or set
-- aside, for the receipt's quantity. The refusal gives the id of the newest movement in the way.
create or replace function app.goods_receipt_unpost(p_receipt_id uuid)
  returns uuid[]
  language plpgsql volatile security definer set search_path = '' as $$
declare
  v_receipt record;
  v_move record;
  v_later uuid;
  v_batch jsonb := '[]'::jsonb;
begin
  if app.user_id() is null or not app.has_perm('procurement.grn.write:entity') then
    raise exception 'procurement.grn.write is required to reverse a goods receipt' using errcode = '42501';
  end if;
  select r.id, r.entity_id, r.state into v_receipt
    from public.goods_receipts r where r.id = p_receipt_id for update;
  if not found or not (v_receipt.entity_id = any (coalesce(app.entity_ids(), '{}'::int[]))) then
    raise exception 'goods receipt % is outside the request', p_receipt_id using errcode = '42501';
  end if;
  if v_receipt.state <> 'posted' then
    raise exception 'the goods receipt is already reversed'
      using errcode = 'check_violation', constraint = 'goods_receipt_reversed';
  end if;
  -- The locks first, in app.stock_move()'s order (hubs, bins, balances, serials), so the checks
  -- below read every movement out of the receipt's bins that committed before them.
  perform 1 from public.warehouses w
   where w.id in (select b.warehouse_id from public.bins b
                   where b.id in (select m.to_bin_id from public.stock_movements m
                                   where m.ref_type = 'goods_receipt' and m.ref_id = p_receipt_id
                                     and m.reason = 'receipt'))
   order by w.id
   for share;
  perform 1 from public.bins b
   where b.id in (select m.to_bin_id from public.stock_movements m
                   where m.ref_type = 'goods_receipt' and m.ref_id = p_receipt_id
                     and m.reason = 'receipt')
   order by b.id
   for share;
  perform 1 from public.stock_balances b
   where (b.entity_id, b.bin_id, b.item_id) in (
           select m.entity_id, m.to_bin_id, m.item_id from public.stock_movements m
            where m.ref_type = 'goods_receipt' and m.ref_id = p_receipt_id and m.reason = 'receipt')
   order by b.entity_id, b.warehouse_id, b.bin_id, b.item_id
   for update;
  perform 1 from public.serials s
   where s.id in (select m.serial_id from public.stock_movements m
                   where m.ref_type = 'goods_receipt' and m.ref_id = p_receipt_id
                     and m.reason = 'receipt' and m.serial_id is not null)
   order by s.id
   for update;
  for v_move in
    select m.id, m.entity_id, m.item_id, m.serial_id, m.to_bin_id, m.qty, m.batch_id
      from public.stock_movements m
     where m.ref_type = 'goods_receipt' and m.ref_id = p_receipt_id and m.reason = 'receipt'
     order by m.id
  loop
    if exists (select 1 from public.stock_movements r where r.reverses_id = v_move.id) then
      raise exception 'the goods receipt is already reversed'
        using errcode = 'check_violation', constraint = 'goods_receipt_reversed';
    end if;
    -- The newest movement since that took the goods away and was not itself reversed; the same
    -- millisecond counts as since. Of a serial any movement does, of the rest one out of the bin.
    v_later := null;
    if v_move.serial_id is not null then
      select x.id into v_later
        from public.stock_movements x
       where x.serial_id = v_move.serial_id and x.id <> v_move.id
         and x.reason <> 'reversal'
         and (x.id > v_move.id
              or pg_catalog.left(x.id::text, 13) = pg_catalog.left(v_move.id::text, 13))
         and not exists (select 1 from public.stock_movements u where u.reverses_id = x.id)
       order by x.id desc
       limit 1;
      if v_later is not null
         or not exists (select 1 from public.serials s
                         where s.id = v_move.serial_id and s.state = 'in_stock'
                           and s.bin_id = v_move.to_bin_id) then
        raise exception 'a serial of the receipt has moved on'
          using errcode = 'check_violation', constraint = 'goods_receipt_moved_on',
                detail = pg_catalog.jsonb_build_object('itemId', v_move.item_id,
                                                       'movementId', v_later)::text;
      end if;
    else
      select x.id into v_later
        from public.stock_movements x
       where x.entity_id = v_move.entity_id and x.item_id = v_move.item_id
         and x.from_bin_id = v_move.to_bin_id and x.batch_id <> v_move.batch_id
         and x.reason <> 'reversal'
         and (x.id > v_move.id
              or pg_catalog.left(x.id::text, 13) = pg_catalog.left(v_move.id::text, 13))
         and not exists (select 1 from public.stock_movements u where u.reverses_id = x.id)
       order by x.id desc
       limit 1;
      if v_later is not null
         or not exists (select 1 from public.stock_balances b
                         where b.entity_id = v_move.entity_id and b.bin_id = v_move.to_bin_id
                           and b.item_id = v_move.item_id
                           and b.qty_on_hand - b.qty_reserved >= v_move.qty) then
        raise exception 'stock of the receipt has moved on'
          using errcode = 'check_violation', constraint = 'goods_receipt_moved_on',
                detail = pg_catalog.jsonb_build_object('itemId', v_move.item_id,
                                                       'movementId', v_later)::text;
      end if;
    end if;
    v_batch := v_batch || pg_catalog.jsonb_build_array(pg_catalog.jsonb_build_object(
      'reason', 'reversal', 'reverses_id', v_move.id,
      'ref_type', 'goods_receipt', 'ref_id', p_receipt_id));
  end loop;
  if pg_catalog.jsonb_array_length(v_batch) = 0 then
    raise exception 'the goods receipt moved no stock'
      using errcode = 'check_violation', constraint = 'goods_receipt_reversed';
  end if;
  return app.stock_move(v_batch);
end
$$;
--> statement-breakpoint
revoke execute on function app.goods_receipt_unpost(uuid) from public, readonly_reporter, app_reader;
--> statement-breakpoint
grant execute on function app.goods_receipt_unpost(uuid) to app_user;
