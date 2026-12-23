-- A dealer's own order opens with its amounts to whoever reads the dealer and reads leads.
--
-- An order made from a quote is read with its lead; a dealer's own order has none and was read with
-- the dealer alone. Whoever reads every customer of the company so read every dealer's order with
-- its amounts, the Inventory Manager among them, who reads no lead and opens every other order
-- without its prices. Where the dealer is read only because every customer is
-- (crm.account.read for the company), the order now also needs crm.lead.read, at any scope.
-- Reading the dealer at the team's or one's own scope opens its orders as before. The order's lines
-- are read with the order, and its proformas and payments with finance.read, as they were. No grant
-- changes.

-- 1. The read.
drop policy sales_orders_read on public.sales_orders;
--> statement-breakpoint
create policy sales_orders_read on public.sales_orders for select to app_user, app_reader
  using (
    entity_id = any ((select app.entity_ids())::int[])
    and (
      (opportunity_id is not null
        and exists (select 1 from public.opportunities o where o.id = sales_orders.opportunity_id))
      or (opportunity_id is null
        and exists (
          select 1 from public.account_entities ae
           where ae.account_id = sales_orders.account_id
             and ae.entity_id = sales_orders.entity_id)
        and (not (select app.has_perm('crm.account.read:entity'))
             or (select app.has_perm('crm.lead.read:own'))))
    )
  );
--> statement-breakpoint

-- 2. The search by number, which applies the read's rule itself.
create or replace function app.order_search_ids(p_text text, p_state text, p_limit integer)
  returns setof uuid
  language plpgsql stable security definer set search_path = '' as $$
declare
  v_user uuid := app.user_id();
  v_team uuid := app.team_id();
  v_entities int[] := coalesce(app.entity_ids(), '{}'::int[]);
  v_lead_entity boolean := app.has_perm('crm.lead.read:entity');
  v_lead_team boolean := app.has_perm('crm.lead.read:team');
  v_lead_own boolean := app.has_perm('crm.lead.read:own');
  v_account_entity boolean := app.has_perm('crm.account.read:entity');
  v_account_team boolean := app.has_perm('crm.account.read:team');
  v_account_own boolean := app.has_perm('crm.account.read:own');
  v_person boolean := coalesce(current_setting('app.role', true), '') not like 'agent:%'
    and coalesce(current_setting('app.role', true), '') not like 'system:%'
    and not exists (select 1 from public.principals p
                     where p.id = app.user_id() and p.kind in ('agent', 'system'));
  v_pattern text := '%' || replace(replace(replace(coalesce(p_text, ''),
                      '\', '\\'), '%', '\%'), '_', '\_') || '%';
begin
  if v_user is null or not (v_lead_own or v_account_own) then
    raise exception 'crm.lead.read or crm.account.read is required' using errcode = '42501';
  end if;
  return query
    select so.id
      from public.sales_orders so
      left join public.opportunities o on o.id = so.opportunity_id
      left join public.account_entities ae
        on so.opportunity_id is null
       and ae.account_id = so.account_id
       and ae.entity_id = so.entity_id
     where so.entity_id = any (v_entities)
       and so.so_no ilike v_pattern
       and (p_state is null or so.state = p_state)
       and ((so.opportunity_id is not null
             and (v_lead_entity
                  or (v_lead_team and v_team is not null and o.team_id = v_team)
                  or (v_lead_own and o.owner_id = v_user)))
         or (so.opportunity_id is null
             and ae.account_id is not null
             and (not v_account_entity or v_lead_own)
             and (v_account_entity
                  or (v_account_team and v_team is not null and ae.team_id = v_team)
                  or (v_account_own and ae.owner_id = v_user)
                  or (v_person
                      and exists (
                        select 1 from public.opportunities lo
                         where lo.account_id = ae.account_id
                           and lo.entity_id = ae.entity_id
                           and lo.archived_at is null
                           and (v_lead_entity
                                or (v_lead_team and v_team is not null and lo.team_id = v_team)
                                or (v_lead_own and lo.owner_id = v_user)))))))
     order by lower(so.so_no) = lower(p_text) desc, so.created_at desc, so.id desc
     limit least(greatest(coalesce(p_limit, 0), 0), 200);
end
$$;
--> statement-breakpoint

-- 3. A customer's newest orders for whoever dispatches for the company, whose page of the customer
--    would otherwise say there are none: ids only, which app.orders_without_prices() answers. The
--    caller lists every order of the company already (app.order_page_without_prices()), so how they
--    read the customer (all of them, their own, or through a live lead) is not asked again.
create or replace function app.account_orders_without_prices(
    p_entity smallint, p_account uuid, p_limit integer)
  returns setof uuid
  language plpgsql stable security definer set search_path = '' as $$
declare
  v_entities int[] := app.order_dispatcher_entities();
begin
  return query
    select so.id
      from public.account_entities ae
      join public.sales_orders so
        on so.account_id = ae.account_id and so.entity_id = ae.entity_id
     where ae.account_id = p_account
       and ae.entity_id = p_entity
       and ae.entity_id = any (v_entities)
     order by so.created_at desc, so.id desc
     limit least(greatest(coalesce(p_limit, 0), 0), 50);
end
$$;
--> statement-breakpoint
revoke execute on function app.account_orders_without_prices(smallint, uuid, integer)
  from public, readonly_reporter;
--> statement-breakpoint
grant execute on function app.account_orders_without_prices(smallint, uuid, integer)
  to app_user, app_reader;
--> statement-breakpoint

-- 4. A dealer's credit limit and what they owe, which were read with the dealer, follow the same
--    rule: whoever reads the dealer only because they read every customer needs crm.lead.read too.
--    Accounts, who enter them, read them by sales.credit.write as before.
drop policy dealer_terms_read on public.dealer_terms;
--> statement-breakpoint
create policy dealer_terms_read on public.dealer_terms for select to app_user, app_reader using (
  entity_id = any ((select app.entity_ids())::int[])
  and ((select app.has_perm('sales.credit.write:entity'))
    or (exists (select 1 from public.account_entities ae
                 where ae.account_id = dealer_terms.account_id
                   and ae.entity_id = dealer_terms.entity_id)
        and (not (select app.has_perm('crm.account.read:entity'))
             or (select app.has_perm('crm.lead.read:own'))))));
--> statement-breakpoint
drop policy dealer_outstanding_read on public.dealer_outstanding;
--> statement-breakpoint
create policy dealer_outstanding_read on public.dealer_outstanding for select to app_user, app_reader using (
  entity_id = any ((select app.entity_ids())::int[])
  and ((select app.has_perm('sales.credit.write:entity'))
    or (exists (select 1 from public.account_entities ae
                 where ae.account_id = dealer_outstanding.account_id
                   and ae.entity_id = dealer_outstanding.entity_id)
        and (not (select app.has_perm('crm.account.read:entity'))
             or (select app.has_perm('crm.lead.read:own'))))));
