-- Taking back a GST rate or a split of goods and services that nobody has used
-- (docs/05-database.md §4.1, docs/07-security.md §3.2).
--
-- 1. A row whose end was not the start of the next one had it from somebody: that is its planned end.
update public.tax_rates r set planned_to = r.effective_to
 where r.effective_to is not null
   and not exists (select 1 from public.tax_rates n
                    where n.effective_from = r.effective_to
                      and n.hsn is not distinct from r.hsn
                      and n.item_id is not distinct from r.item_id);
--> statement-breakpoint
update public.composite_supply_rules r set planned_to = r.effective_to
 where r.effective_to is not null
   and not exists (select 1 from public.composite_supply_rules n
                    where n.effective_from = r.effective_to and n.segment = r.segment);
--> statement-breakpoint
-- 2. Removes one rate that no quote, order or purchase order carries: true when it is gone, false
--    when a paper carries it, null when there is no such rate. No request role may delete a rate
--    (0008), and the caller may not read every company's papers, so this looks for them. The rate is
--    held for update first: a line being written with it holds its key, so that paper is finished
--    and then seen, and one begun after waits and is refused by its foreign key. A proforma copies
--    the rate of a line of its order, which stays.
create function app.take_back_tax_rate(p_id uuid) returns boolean
  language plpgsql volatile security definer set search_path = '' as $$
begin
  if app.has_perm('tax.rates.write:entity') is not true
     or app.request_covers_group() is not true then
    raise exception 'tax.rates.write for every company is required' using errcode = '42501';
  end if;
  perform 1 from public.tax_rates r where r.id = p_id for update;
  if not found then
    return null;
  end if;
  if exists (select 1 from public.quote_lines l where l.tax_rate_id = p_id)
     or exists (select 1 from public.sales_order_lines l where l.tax_rate_id = p_id)
     or exists (select 1 from public.po_lines l where l.tax_rate_id = p_id) then
    return false;
  end if;
  delete from public.tax_rates r where r.id = p_id;
  return true;
end
$$;
--> statement-breakpoint
-- 3. The same for a split. A purchase order is never taxed by one.
create function app.take_back_composite_rule(p_id uuid) returns boolean
  language plpgsql volatile security definer set search_path = '' as $$
begin
  if app.has_perm('tax.rates.write:entity') is not true
     or app.request_covers_group() is not true then
    raise exception 'tax.rates.write for every company is required' using errcode = '42501';
  end if;
  perform 1 from public.composite_supply_rules r where r.id = p_id for update;
  if not found then
    return null;
  end if;
  if exists (select 1 from public.quote_lines l where l.composite_rule_id = p_id)
     or exists (select 1 from public.sales_order_lines l where l.composite_rule_id = p_id) then
    return false;
  end if;
  delete from public.composite_supply_rules r where r.id = p_id;
  return true;
end
$$;
--> statement-breakpoint
-- 4. The rates and splits the caller may take back, for the page that offers it: none to anybody who
--    may not change them for every company. Ids alone, so nothing is told of any paper.
create function app.unused_tax_rows() returns setof uuid
  language sql stable security definer set search_path = '' as $$
  select r.id from public.tax_rates r
   where app.has_perm('tax.rates.write:entity') and app.request_covers_group()
     and not exists (select 1 from public.quote_lines l where l.tax_rate_id = r.id)
     and not exists (select 1 from public.sales_order_lines l where l.tax_rate_id = r.id)
     and not exists (select 1 from public.po_lines l where l.tax_rate_id = r.id)
  union all
  select r.id from public.composite_supply_rules r
   where app.has_perm('tax.rates.write:entity') and app.request_covers_group()
     and not exists (select 1 from public.quote_lines l where l.composite_rule_id = r.id)
     and not exists (select 1 from public.sales_order_lines l where l.composite_rule_id = r.id)
$$;
--> statement-breakpoint
revoke execute on function app.take_back_tax_rate(uuid), app.take_back_composite_rule(uuid),
  app.unused_tax_rows() from public, readonly_reporter;
--> statement-breakpoint
grant execute on function app.take_back_tax_rate(uuid), app.take_back_composite_rule(uuid) to app_user;
--> statement-breakpoint
grant execute on function app.unused_tax_rows() to app_user, app_reader;
