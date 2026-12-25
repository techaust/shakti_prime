-- Who counted an item in a bin before (vs-stock): a yes or a no, for the counter who saves it again.

-- app.stock_count_by_another(count, bin, item): whether somebody other than the caller had counted
-- the item in the bin, in the round it is in (the recount once one is asked for). For whom
-- app.stock_count_record() is, a person with inventory.count.record for the count's company, and
-- it tells neither the figure nor the person: a counter counts blind.
create function app.stock_count_by_another(p_count uuid, p_bin uuid, p_item uuid) returns boolean
  language plpgsql stable security definer set search_path = '' as $$
begin
  perform 1 from app.stock_count_of(p_count, 'inventory.count.record:entity');
  return exists (
    select 1 from public.stock_count_lines l
     where l.count_id = p_count and l.bin_id = p_bin and l.item_id = p_item
       and (case when l.recount_requested_at is not null then l.recounted_by else l.counted_by end)
           <> app.user_id());
end
$$;
--> statement-breakpoint
revoke execute on function app.stock_count_by_another(uuid, uuid, uuid)
  from public, readonly_reporter, app_reader;
--> statement-breakpoint
grant execute on function app.stock_count_by_another(uuid, uuid, uuid) to app_user;
