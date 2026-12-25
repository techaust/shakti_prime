-- A count's review in half the time (vs-stock). app.stock_count_review() as it was, with one change:
-- what moved into and out of a line's bin since it was counted is asked in the review's own query,
-- word for word as app.stock_count_moved() asks it, and no longer by a call of that function for
-- each line. A function with a search path of its own is not opened into the query that calls it, so
-- each of a count's 2,500 lines paid for the call beside the two index probes. Its answers are the
-- same.
create or replace function app.stock_count_review(p_count uuid)
  returns table (line_id uuid, bin_id uuid, item_id uuid, serial_id uuid, serial_no text,
                 expected_qty numeric, counted_qty numeric, recount_qty numeric, recount_open boolean,
                 final_qty numeric, counted_at timestamptz, expected_at_count numeric,
                 serial_moved_since boolean, serial_state text, serial_bin_id uuid)
  language plpgsql stable security definer set search_path = '' as $$
begin
  perform 1 from app.stock_count_of(p_count, 'inventory.stock.adjust:entity');
  return query
    with l as (
      select x.*,
             case when x.recount_requested_at is not null then x.recounted_at else x.counted_at end as t
        from public.stock_count_lines x
       where x.count_id = p_count)
    select l.id, l.bin_id, l.item_id, l.serial_id, s.serial_no, l.expected_qty, l.counted_qty,
           l.recount_qty, (l.recount_requested_at is not null and l.recounted_at is null),
           case when l.recount_requested_at is not null then l.recount_qty else l.counted_qty end,
           l.t,
           case
             when l.serial_id is null then
               coalesce((select b.qty_on_hand from public.stock_balances b
                          where b.entity_id = l.entity_id and b.bin_id = l.bin_id
                            and b.item_id = l.item_id), 0)
               - coalesce((select sum(m.qty) from public.stock_movements m
                            where m.to_bin_id = l.bin_id and m.entity_id = l.entity_id
                              and m.item_id = l.item_id
                              and m.moved_at > coalesce(l.t, 'infinity'::timestamptz)), 0)
               + coalesce((select sum(m.qty) from public.stock_movements m
                            where m.from_bin_id = l.bin_id and m.entity_id = l.entity_id
                              and m.item_id = l.item_id
                              and m.moved_at > coalesce(l.t, 'infinity'::timestamptz)), 0)
             -- Never less than none or more than the one: a movement whose transaction began before
             -- the count and waited to be written after a later one carries the earlier time.
             else greatest(0, least(1, (case when s.bin_id = l.bin_id then 1 else 0 end) - f.net))
           end,
           l.serial_id is not null and exists (
             select 1 from public.stock_movements m
              where m.serial_id = l.serial_id and m.moved_at > coalesce(l.t, 'infinity'::timestamptz)
                and (m.ref_type is distinct from 'stock_count' or m.ref_id is distinct from p_count)),
           s.state, s.bin_id
      from l
      join public.bins bn on bn.id = l.bin_id
      join public.items it on it.id = l.item_id
      left join public.serials s on s.id = l.serial_id
      left join lateral (
        select (count(*) filter (where m.to_bin_id = l.bin_id)
                - count(*) filter (where m.from_bin_id = l.bin_id))::numeric as net
          from public.stock_movements m
         where l.serial_id is not null and m.serial_id = l.serial_id
           and m.moved_at > coalesce(l.t, 'infinity'::timestamptz)) f on true
     -- By what a person reads (bin code, item code, serial number), the line last for a stable tie.
     order by bn.code, it.sku, s.serial_no nulls first, l.id;
end
$$;
--> statement-breakpoint
revoke execute on function app.stock_count_review(uuid) from public, readonly_reporter;
--> statement-breakpoint
grant execute on function app.stock_count_review(uuid) to app_user, app_reader;
