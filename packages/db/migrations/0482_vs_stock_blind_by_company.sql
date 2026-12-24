-- The blind count, company by company (vs-stock). A request over several companies carries only the
-- rights the person's role holds in every one of them, so a counter of one company whose role in
-- the next does not count stock (a General Manager, a Project Manager, Accounts) came without
-- inventory.count.record, and read under "All companies" what the live counts of the first hide
-- from them. That right is the one that hides as well as opens, so it now hides in every company
-- where the person's role holds it, whatever the request carries. Who may correct stock in every
-- company of the request, and who counts in none of them, read as before.

-- app.stock_counted_by_role(company): whether the caller's own role in the company counts stock and
-- may not correct it. For the three functions below alone; no role may execute it.
create function app.stock_counted_by_role(p_entity integer) returns boolean
  language plpgsql stable security definer set search_path = '' as $$
begin
  -- In plpgsql, which keeps its plan: a function in SQL plans these joins again for every row.
  return exists (
      select 1
        from public.user_entity_roles uer
        join public.roles r on r.id = uer.role_id and r.archived_at is null
        join public.role_permissions c
          on c.role_id = r.id and c.permission_key = 'inventory.count.record'
       where uer.user_id = app.user_id() and uer.entity_id = p_entity
         and not exists (
           select 1 from public.role_permissions a
            where a.role_id = r.id and a.permission_key = 'inventory.stock.adjust'
              and a.scope in ('entity', 'all')));
end
$$;
--> statement-breakpoint
revoke execute on function app.stock_counted_by_role(integer)
  from public, readonly_reporter, app_user, app_reader;
--> statement-breakpoint
-- app.stock_count_blind(): the companies of the request in which the counts are blind to the
-- caller; asked once a statement by the policies, and by the lists that say so.
create function app.stock_count_blind() returns integer[]
  language sql stable security definer set search_path = '' as $$
  select case
           when app.has_perm('inventory.stock.adjust:entity') then '{}'::int[]
           when app.has_perm('inventory.count.record:own') then coalesce(app.entity_ids(), '{}'::int[])
           else array(select e.id from unnest(coalesce(app.entity_ids(), '{}'::int[])) as e(id)
                       where app.stock_counted_by_role(e.id))
         end
$$;
--> statement-breakpoint
revoke execute on function app.stock_count_blind() from public, readonly_reporter;
--> statement-breakpoint
grant execute on function app.stock_count_blind() to app_user, app_reader;
--> statement-breakpoint
-- The two functions as they were, with the company's own role beside the request's right, asked
-- last: only of what a live count covers. The first, asked of row after row, keeps its plan too.
create or replace function app.stock_count_hidden(p_entity smallint, p_bin uuid, p_item uuid)
  returns boolean
  language plpgsql stable security definer set search_path = '' as $$
begin
  return p_bin is not null
     and not app.has_perm('inventory.stock.adjust:entity')
     and p_entity = any (coalesce(app.entity_ids(), '{}'::int[]))
     and exists (
       select 1
         from public.bins b
         join public.stock_counts c on c.entity_id = p_entity and c.warehouse_id = b.warehouse_id
        where b.id = p_bin
          and c.state in ('open', 'counting', 'review')
          and (c.scope_bin_ids is null or p_bin = any (c.scope_bin_ids))
          and (c.scope_item_ids is null or p_item = any (c.scope_item_ids)))
     and (app.has_perm('inventory.count.record:own') or app.stock_counted_by_role(p_entity));
end
$$;
--> statement-breakpoint
create or replace function app.stock_count_hides(p_entity smallint, p_item uuid)
  returns boolean
  language sql stable security definer set search_path = '' as $$
  select not app.has_perm('inventory.stock.adjust:entity')
     and p_entity = any (coalesce(app.entity_ids(), '{}'::int[]))
     and exists (
       select 1
         from public.stock_counts c
        where c.entity_id = p_entity
          and c.state in ('open', 'counting', 'review')
          and (p_item is null or c.scope_item_ids is null or p_item = any (c.scope_item_ids))
          and (p_item is null or exists (
                select 1 from public.stock_balances b
                 where b.entity_id = p_entity and b.item_id = p_item
                   and b.warehouse_id = c.warehouse_id
                   and (c.scope_bin_ids is null or b.bin_id = any (c.scope_bin_ids))
                   and (b.qty_on_hand > 0 or b.qty_reserved > 0))))
     and (app.has_perm('inventory.count.record:own') or app.stock_counted_by_role(p_entity))
$$;
--> statement-breakpoint
-- The policies call the function for the rows of a company in which the counts are blind, and no
-- others: which those are is worked out once a statement.
alter policy stock_balances_count_blind on stock_balances
  using (not (select cardinality(app.stock_count_blind()) > 0)
         or entity_id <> all ((select app.stock_count_blind())::int[])
         or not app.stock_count_hidden(entity_id, bin_id, item_id));
--> statement-breakpoint
alter policy stock_movements_count_blind on stock_movements
  using (not (select cardinality(app.stock_count_blind()) > 0)
         or entity_id <> all ((select app.stock_count_blind())::int[])
         or not (app.stock_count_hidden(entity_id, from_bin_id, item_id)
                 or app.stock_count_hidden(entity_id, to_bin_id, item_id)));
--> statement-breakpoint
alter policy serials_count_blind on serials
  using (not (select cardinality(app.stock_count_blind()) > 0)
         or entity_id <> all ((select app.stock_count_blind())::int[])
         or not app.stock_count_hidden(entity_id, bin_id, item_id));
--> statement-breakpoint
alter policy reservations_count_blind on reservations
  using (not (select cardinality(app.stock_count_blind()) > 0)
         or entity_id <> all ((select app.stock_count_blind())::int[])
         or not app.stock_count_hidden(entity_id, bin_id, item_id));
