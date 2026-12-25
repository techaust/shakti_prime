-- Who reads the price lists' new views, and which list prices a tier today.
--
-- The Inventory Manager reads an order without its prices, and a price list beside the order's
-- quantities would give them back. Taking pricing.read from the role is one half; the reads of
-- Prices and items ask this function too, so they answer nobody who reads no order's amounts,
-- whatever grants the role holds.

-- 1. The caller, asked by every one of those reads: a person who reads the selling prices
--    (pricing.read for the company) and the amounts of the orders they see, by a lead
--    (crm.lead.read) or by their own or their team's dealers (crm.account.read, not the whole
--    company's). Raises; it never answers false.
create or replace function app.require_price_reader()
  returns boolean
  language plpgsql stable set search_path = '' as $$
begin
  if app.user_id() is null
     or app.request_is_person() is not true
     or app.has_perm('pricing.read:entity') is not true
     or not (app.has_perm('crm.lead.read:own')
             or (app.has_perm('crm.account.read:own')
                 and not app.has_perm('crm.account.read:entity'))) then
    raise exception 'a person who reads selling prices is required' using errcode = '42501';
  end if;
  return true;
end
$$;
--> statement-breakpoint
revoke execute on function app.require_price_reader() from public, readonly_reporter;
--> statement-breakpoint
grant execute on function app.require_price_reader() to app_user, app_reader;
--> statement-breakpoint

-- 2. The list that prices each tier in use on a day, for a company (its own list where one is in
--    force, else the group's) or, with no company, the group's: the rule livePriceList() makes a
--    quote by. A tier with no list in force has none. Runs as the caller, under the lists' own
--    policy.
create or replace function app.price_lists_in_force(p_entity smallint, p_day date)
  returns table (tier_id uuid, tier_code text, tier_name text, price_list_id uuid,
                 list_entity_id smallint, effective_from date)
  language plpgsql stable set search_path = '' as $$
#variable_conflict use_column
begin
  perform app.require_price_reader();
  if p_entity is not null
     and not (p_entity = any (coalesce(app.entity_ids(), '{}'::int[]))) then
    raise exception 'the company is outside the request' using errcode = '42501';
  end if;
  return query
    select t.id, t.code, t.name, l.id, l.entity_id, l.effective_from
      from public.price_tiers t
      left join lateral (
        select pl.id, pl.entity_id, pl.effective_from
          from public.price_lists pl
         where pl.tier_id = t.id
           and (pl.entity_id is null or pl.entity_id = p_entity)
           and pl.archived_at is null and pl.approved_at is not null
           and pl.effective_from <= p_day
           and (pl.effective_to is null or pl.effective_to > p_day)
         order by pl.entity_id nulls last
         limit 1) l on true
     where t.is_active and t.archived_at is null
     order by t.name, t.id;
end
$$;
--> statement-breakpoint
revoke execute on function app.price_lists_in_force(smallint, date) from public, readonly_reporter;
--> statement-breakpoint
grant execute on function app.price_lists_in_force(smallint, date) to app_user, app_reader;
