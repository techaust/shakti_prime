-- vs-returns: a claim settled by the product its supplier sent, and leftover stock under a count.

-- app.warranty_product_came(): the product named by a settlement came from the claim's supplier, by
-- a goods receipt that stands, after the faulty one was sent (the time the claim went to its
-- supplier). The serial is the claim's own company's and item (warranty_claims_supplier_serial_fk)
-- and answers one claim (warranty_claims_supplier_serial_unique). It is ours and free: in stock in
-- a bin of a hub, on no draft return, picked for no dispatch and held as leftover stock for none;
-- one written off, sent back or given to a customer ends no claim. Its row is locked first, as
-- app.goods_receipt_unpost() and every movement of stock lock it, so what happened meanwhile is
-- seen. The step and its grant are app.warranty_claims_guard()'s, which runs first.
create function app.warranty_product_came() returns trigger
language plpgsql security definer
set search_path = ''
as $$
begin
  perform 1 from public.serials s where s.id = new.supplier_serial_id for share;
  if not exists (
       select 1
         from public.serials s
         join public.goods_receipt_lines l on l.id = s.receipt_line_id and l.entity_id = s.entity_id
         join public.goods_receipts r on r.id = l.receipt_id
         join public.purchase_orders p on p.id = r.po_id
        where s.id = new.supplier_serial_id and s.entity_id = new.entity_id
          and r.state = 'posted' and p.vendor_id = new.vendor_id
          and r.received_at > old.state_changed_at) then
    raise exception 'the product did not come from the supplier of claim % after it was sent', new.id
      using errcode = 'check_violation', constraint = 'warranty_supplier_serial_not_received';
  end if;
  if not exists (
       select 1
         from public.serials s
         join public.bins b on b.id = s.bin_id
         join public.warehouses w on w.id = b.warehouse_id
        where s.id = new.supplier_serial_id and s.state = 'in_stock'
          and w.kind <> 'transit' and b.kind not in ('dispatch', 'transit'))
     or exists (
       select 1
         from public.stock_return_serials rs
         join public.stock_returns r on r.id = rs.return_id
        where rs.serial_id = new.supplier_serial_id and r.state = 'draft')
     or exists (
       select 1
         from public.dispatch_picks k
         join public.dispatches d on d.id = k.dispatch_id
        where k.serial_id = new.supplier_serial_id and k.put_back_movement_id is null
          and d.state in ('draft', 'ready', 'in_transit'))
     or exists (
       select 1 from public.surplus_pool p
        where p.serial_id = new.supplier_serial_id and p.state = 'held') then
    raise exception 'the product for claim % is not free in our stock', new.id
      using errcode = 'check_violation', constraint = 'warranty_supplier_serial_not_free';
  end if;
  return new;
end
$$;
--> statement-breakpoint
revoke execute on function app.warranty_product_came() from public, readonly_reporter, app_user, app_reader;
--> statement-breakpoint
create trigger warranty_product_came before update of supplier_serial_id on warranty_claims
  for each row
  when (new.supplier_serial_id is not null and new.supplier_serial_id is distinct from old.supplier_serial_id)
  execute function app.warranty_product_came();
--> statement-breakpoint

-- app.goods_receipt_answers_claim(): a receipt whose product a claim ended with is not taken back;
-- the claim would name a product that never came. app.goods_receipt_unpost() has locked the serials.
create function app.goods_receipt_answers_claim() returns trigger
language plpgsql security definer
set search_path = ''
as $$
begin
  if exists (
       select 1
         from public.goods_receipt_lines l
         join public.serials s on s.receipt_line_id = l.id
         join public.warranty_claims c on c.supplier_serial_id = s.id
        where l.receipt_id = new.id) then
    raise exception 'a product of the goods receipt % ended a warranty claim', new.id
      using errcode = 'check_violation', constraint = 'goods_receipt_moved_on';
  end if;
  return new;
end
$$;
--> statement-breakpoint
revoke execute on function app.goods_receipt_answers_claim() from public, readonly_reporter, app_user, app_reader;
--> statement-breakpoint
create trigger goods_receipt_answers_claim before update of state on goods_receipts
  for each row when (new.state = 'reversed' and old.state <> 'reversed')
  execute function app.goods_receipt_answers_claim();
--> statement-breakpoint

-- Blind counting (H3, owner, question B) for leftover stock: while a live count covers a lot's bin
-- and item, a person who counts and may not correct stock reads no lot of it, as they read no
-- balance of the bin. The definers that hold, write off and issue lots still see them all.
create policy surplus_pool_count_blind on surplus_pool as restrictive for select to app_user, app_reader
  using (not (select app.has_perm('inventory.count.record:own')
                     and not app.has_perm('inventory.stock.adjust:entity'))
         or not app.stock_count_hidden(entity_id, bin_id, item_id));
