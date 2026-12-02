-- FN6 job costing and project profit (docs/03-roadmap-appendix/phase5.md §8.2, PRD FIN-05): the
-- budget's row security, the writers of job_cost_entries and the backfill.
--
-- A job is a sales order with its projects. Each source writes its job cost entry in its own
-- transaction, through a trigger on the source's table, once per source (FN5's unique
-- (ref_type, ref_id), `on conflict do nothing`), at its signed amount, never zero, dated the
-- source's day in India and made by the source's own actor:
--   material  a dispatch's `issue` movement of an order, quantity × its unit cost, on the order
--             (after insert on stock_movement_costs, which app.stock_move() writes beside it);
--   labour    a J6 `labour` or `contractor` charge, and its reversal, on its project;
--   other     a J6 `other_direct` charge, and its reversal, on its project;
--   warranty  an R3 replacement's cost, and less the supplier's credit, on the order whose
--             delivered dispatch carried the failed serial (none for a serial no dispatch
--             delivered);
--   expense   FN5's app.expense_claim_cost_entries(), unchanged.
-- No request role writes either table. app.stock_move(), D2's, R3's, J6's, TC3's and FN5's definers
-- and app.platform_only_permissions() are not redefined. FN5's checks needed no widening: its
-- ref_type check is a pattern every FN6 value meets, and it had no check on the amount's sign
-- (the generated migration adds `amount <> 0`).

-- 1. job_budgets: restricted, as job_cost_entries is. Read in the company with finance.cost.read,
--    on both pools; written by no request role; never changed or removed.
alter table job_budgets enable row level security;
--> statement-breakpoint
alter table job_budgets force row level security;
--> statement-breakpoint
create policy job_budgets_read on job_budgets for select to app_user, app_reader using (
  entity_id = any ((select app.entity_ids())::int[])
  and (select app.has_perm('finance.cost.read:entity')));
--> statement-breakpoint
create trigger job_budgets_append_only before update or delete on job_budgets
  for each row execute function app.raise_append_only();
--> statement-breakpoint
revoke all on job_budgets
  from public, app_user, app_reader, readonly_reporter, auth_service, outbox_publisher, webhook_receiver;
--> statement-breakpoint
grant select on job_budgets to app_user, app_reader;
--> statement-breakpoint

-- 2. One job cost entry, for the writers below alone (no role may execute it): nothing when the
--    amount is zero, and each source once.
create or replace function app.job_cost_entry_add(
  p_entity smallint, p_project uuid, p_order uuid, p_type text, p_amount numeric,
  p_incurred_on date, p_ref_type text, p_ref_id uuid, p_actor uuid)
  returns void
  language plpgsql volatile security definer set search_path = '' as $$
begin
  if p_amount is null or p_amount = 0 then
    return;
  end if;
  insert into public.job_cost_entries (id, entity_id, project_id, so_id, type, amount, incurred_on,
                                       ref_type, ref_id, created_by)
  values (app.uuid_v7(), p_entity, p_project, p_order, p_type, p_amount, p_incurred_on,
          p_ref_type, p_ref_id, p_actor)
  on conflict (ref_type, ref_id) do nothing;
end
$$;
--> statement-breakpoint
revoke execute on function app.job_cost_entry_add(smallint, uuid, uuid, text, numeric, date, text, uuid, uuid)
  from public, readonly_reporter, app_user, app_reader;
--> statement-breakpoint

-- 3. Material: a dispatch's issue of an order's goods, at the unit cost app.stock_move() kept
--    beside the movement (the moving average it left stock at). A transfer's issue carries no
--    order and writes nothing; so does every other reason (a warranty replacement is costed on
--    its claim, below).
create or replace function app.job_cost_from_movement() returns trigger
  language plpgsql security definer set search_path = '' as $$
declare
  v_move record;
begin
  select m.id, m.entity_id, m.qty, m.moved_at, m.moved_by, d.sales_order_id
    into v_move
    from public.stock_movements m
    join public.dispatches d on d.id = m.ref_id and d.entity_id = m.entity_id
   where m.id = new.movement_id and m.reason = 'issue' and m.ref_type = 'dispatch'
     and d.sales_order_id is not null;
  if found then
    perform app.job_cost_entry_add(
      v_move.entity_id, null, v_move.sales_order_id, 'material',
      pg_catalog.round(v_move.qty * new.unit_cost, 2),
      (pg_catalog.timezone('Asia/Kolkata', v_move.moved_at))::date,
      'stock_movement', v_move.id, v_move.moved_by);
  end if;
  return null;
end
$$;
--> statement-breakpoint
revoke execute on function app.job_cost_from_movement()
  from public, readonly_reporter, app_user, app_reader;
--> statement-breakpoint
create trigger stock_movement_costs_job_cost after insert on stock_movement_costs
  for each row execute function app.job_cost_from_movement();
--> statement-breakpoint

-- 4. Labour and other direct costs: J6's charges on their project, a reversal its own negative
--    entry.
create or replace function app.job_cost_from_charge() returns trigger
  language plpgsql security definer set search_path = '' as $$
begin
  perform app.job_cost_entry_add(
    new.entity_id, new.project_id, null,
    case when new.kind = 'other_direct' then 'other' else 'labour' end,
    new.amount, (pg_catalog.timezone('Asia/Kolkata', new.created_at))::date,
    'project_cost_line', new.id, new.created_by);
  return null;
end
$$;
--> statement-breakpoint
revoke execute on function app.job_cost_from_charge()
  from public, readonly_reporter, app_user, app_reader;
--> statement-breakpoint
create trigger project_cost_lines_job_cost after insert on project_cost_lines
  for each row execute function app.job_cost_from_charge();
--> statement-breakpoint

-- 5. The order a warranty claim's failed serial left with: its latest delivered dispatch of an
--    order (D2's dispatch_serials). A serial of the installed-base import, or delivered before
--    D2, has none. For the writers below alone.
create or replace function app.warranty_claim_order(p_claim uuid) returns uuid
  language sql stable security definer set search_path = '' as $$
  select d.sales_order_id
    from public.warranty_claims c
    join public.dispatch_serials ds on ds.serial_id = c.serial_id and ds.entity_id = c.entity_id
    join public.dispatches d on d.id = ds.dispatch_id and d.entity_id = ds.entity_id
   where c.id = p_claim and d.state = 'delivered' and d.sales_order_id is not null
   order by d.delivered_at desc, d.id desc
   limit 1
$$;
--> statement-breakpoint
revoke execute on function app.warranty_claim_order(uuid)
  from public, readonly_reporter, app_user, app_reader;
--> statement-breakpoint

-- 6. Warranty: a claim's replacement cost once set, and the supplier's credit once set as its
--    negative, on the order that delivered the failed serial (the lead, 01-12-2026, point 14 (c)).
--    The replacement is dated by its movement, the credit by its recording.
create or replace function app.job_cost_from_warranty() returns trigger
  language plpgsql security definer set search_path = '' as $$
declare
  v_order uuid;
  v_actor uuid;
  v_moved_at timestamptz;
begin
  if new.replacement_cost is null and new.supplier_credit_amount is null then
    return null;
  end if;
  v_order := app.warranty_claim_order(new.claim_id);
  if v_order is null then
    return null;
  end if;
  select coalesce(app.user_id(), c.updated_by) into v_actor
    from public.warranty_claims c where c.id = new.claim_id;
  if new.replacement_cost is not null then
    select m.moved_at into v_moved_at
      from public.stock_movements m
     where m.ref_type = 'warranty_claim' and m.ref_id = new.claim_id
       and m.reason = 'warranty_replacement'
     order by m.moved_at desc
     limit 1;
    perform app.job_cost_entry_add(
      new.entity_id, null, v_order, 'warranty', new.replacement_cost,
      (pg_catalog.timezone('Asia/Kolkata', coalesce(v_moved_at, pg_catalog.now())))::date,
      'warranty_replacement', new.claim_id, v_actor);
  end if;
  if new.supplier_credit_amount is not null then
    perform app.job_cost_entry_add(
      new.entity_id, null, v_order, 'warranty', -new.supplier_credit_amount,
      (pg_catalog.timezone('Asia/Kolkata', new.updated_at))::date,
      'warranty_credit', new.claim_id, v_actor);
  end if;
  return null;
end
$$;
--> statement-breakpoint
revoke execute on function app.job_cost_from_warranty()
  from public, readonly_reporter, app_user, app_reader;
--> statement-breakpoint
create trigger warranty_claim_costs_job_cost after insert or update on warranty_claim_costs
  for each row execute function app.job_cost_from_warranty();
--> statement-breakpoint

-- 7. An order's budget, taken once (the lead, 01-12-2026, point 14 (b)): its lines' stocked items,
--    a kit line's components as they stand, each at the company's moving average, else its last
--    average above zero; an item with neither counts in uncosted_items. For the trigger and the
--    backfill alone.
create or replace function app.job_budget_take(p_order uuid) returns void
  language plpgsql volatile security definer set search_path = '' as $$
begin
  insert into public.job_budgets (sales_order_id, entity_id, amount, uncosted_items, taken_at)
  select so.id, so.entity_id,
         coalesce(pg_catalog.round(sum(x.qty * x.cost), 2), 0),
         (count(distinct x.item_id) filter (where x.cost is null))::integer,
         pg_catalog.now()
    from public.sales_orders so
    left join lateral (
      select p.item_id, p.qty,
             coalesce(nullif(c.moving_avg_cost, 0),
                      nullif(c.last_positive_avg_cost, 0)) as cost
        from (select l.item_id, l.qty
                from public.sales_order_lines l
               where l.sales_order_id = so.id and l.item_id is not null
              union all
              select k.item_id, l.qty * k.qty
                from public.sales_order_lines l
                join public.kit_components k on k.kit_id = l.kit_id
               where l.sales_order_id = so.id and l.kit_id is not null) p
        join public.items i on i.id = p.item_id and i.is_stocked
        left join public.item_costs c on c.item_id = p.item_id and c.entity_id = so.entity_id
    ) x on true
   where so.id = p_order
   group by so.id, so.entity_id
  on conflict (sales_order_id) do nothing;
end
$$;
--> statement-breakpoint
revoke execute on function app.job_budget_take(uuid)
  from public, readonly_reporter, app_user, app_reader;
--> statement-breakpoint
create or replace function app.job_budget_on_confirm() returns trigger
  language plpgsql security definer set search_path = '' as $$
begin
  perform app.job_budget_take(new.id);
  return null;
end
$$;
--> statement-breakpoint
revoke execute on function app.job_budget_on_confirm()
  from public, readonly_reporter, app_user, app_reader;
--> statement-breakpoint
-- The first confirmation only: TC3's reopen and R2's return to `confirmed` find the budget there.
create trigger sales_orders_job_budget after update of state on sales_orders
  for each row when (new.state = 'confirmed' and old.state is distinct from 'confirmed')
  execute function app.job_budget_on_confirm();
--> statement-breakpoint

-- 8. The sources made before FN6, by the same rules, and the budgets of the orders confirmed
--    before it, at the averages of the day it runs, which taken_at shows; a rerun writes nothing
--    twice. Every order when p_orders is null (this migration), else those orders' sources alone
--    (the suite's rerun). For this migration and the suite alone: no role may execute it.
create or replace function app.job_costs_backfill(p_orders uuid[]) returns void
  language plpgsql volatile security definer set search_path = '' as $$
begin
  perform app.job_cost_entry_add(
            m.entity_id, null, d.sales_order_id, 'material', pg_catalog.round(m.qty * k.unit_cost, 2),
            (pg_catalog.timezone('Asia/Kolkata', m.moved_at))::date, 'stock_movement', m.id,
            m.moved_by)
     from public.stock_movements m
     join public.stock_movement_costs k on k.movement_id = m.id
     join public.dispatches d on d.id = m.ref_id and d.entity_id = m.entity_id
    where m.reason = 'issue' and m.ref_type = 'dispatch' and d.sales_order_id is not null
      and (p_orders is null or d.sales_order_id = any (p_orders));
  perform app.job_cost_entry_add(
            l.entity_id, l.project_id, null,
            case when l.kind = 'other_direct' then 'other' else 'labour' end, l.amount,
            (pg_catalog.timezone('Asia/Kolkata', l.created_at))::date, 'project_cost_line', l.id,
            l.created_by)
     from public.project_cost_lines l
     join public.projects pr on pr.id = l.project_id and pr.entity_id = l.entity_id
    where p_orders is null or pr.sales_order_id = any (p_orders);
  perform app.job_cost_entry_add(
            w.entity_id, null, o.order_id, 'warranty', w.replacement_cost,
            (pg_catalog.timezone('Asia/Kolkata', coalesce(r.moved_at, w.updated_at)))::date,
            'warranty_replacement', w.claim_id, c.updated_by)
     from public.warranty_claim_costs w
     join public.warranty_claims c on c.id = w.claim_id
    cross join lateral (select app.warranty_claim_order(w.claim_id) as order_id) o
     left join lateral (select m.moved_at from public.stock_movements m
                         where m.ref_type = 'warranty_claim' and m.ref_id = w.claim_id
                           and m.reason = 'warranty_replacement'
                         order by m.moved_at desc limit 1) r on true
    where w.replacement_cost is not null and o.order_id is not null
      and (p_orders is null or o.order_id = any (p_orders));
  perform app.job_cost_entry_add(
            w.entity_id, null, o.order_id, 'warranty', -w.supplier_credit_amount,
            (pg_catalog.timezone('Asia/Kolkata', w.updated_at))::date, 'warranty_credit',
            w.claim_id, c.updated_by)
     from public.warranty_claim_costs w
     join public.warranty_claims c on c.id = w.claim_id
    cross join lateral (select app.warranty_claim_order(w.claim_id) as order_id) o
    where w.supplier_credit_amount is not null and o.order_id is not null
      and (p_orders is null or o.order_id = any (p_orders));
  perform app.job_budget_take(so.id)
     from public.sales_orders so
    where so.confirmed_at is not null and (p_orders is null or so.id = any (p_orders));
end
$$;
--> statement-breakpoint
revoke execute on function app.job_costs_backfill(uuid[])
  from public, readonly_reporter, app_user, app_reader;
--> statement-breakpoint
select app.job_costs_backfill(null);
