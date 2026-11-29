-- FN4 Stock valuation reconciliation (docs/03-roadmap-appendix/phase5.md §7.3, §14): the row
-- security and grants of stock_valuation_checks. A company's checks are read only with
-- finance.cost.read for the company, and written only with finance.recon.write and
-- finance.cost.read for it, in the writer's own name, for a month already over. A check is never
-- changed or removed: a correction is the next version, with its reason and the first version's
-- BOS value, so the BOS value stays as it was when the check was first recorded. Tally's figure
-- is entered by a person (tally_source 'entered'); the connector's stock summary will arrive
-- through a definer of its own. No agent holds either grant, and readonly_reporter reads no cost.

-- 1. A check is never changed or removed, by any role, the table owner included: a row trigger
--    for update and delete, and a statement trigger for truncate, which a row trigger never sees.
create trigger stock_valuation_checks_append_only
  before update or delete on stock_valuation_checks
  for each row execute function app.raise_append_only();
--> statement-breakpoint
create trigger stock_valuation_checks_no_truncate
  before truncate on stock_valuation_checks
  for each statement execute function app.raise_append_only();
--> statement-breakpoint

-- 2. Whether a check is the next version of a company's month the caller reads, with the BOS
--    value of the version before it. A definer, since a policy may not read its own table; it
--    answers only that, and only for a holder of finance.cost.read in a company of the request.
create or replace function app.stock_valuation_check_follows(
  p_entity smallint, p_month_end date, p_version integer, p_bos_value numeric
) returns boolean
  language sql stable security definer set search_path = '' as $$
  select app.has_perm('finance.cost.read:entity')
     and p_entity = any (coalesce(app.entity_ids(), '{}'::int[]))
     and exists (select 1 from public.stock_valuation_checks p
                  where p.entity_id = p_entity
                    and p.month_end = p_month_end
                    and p.version = p_version - 1
                    and p.bos_value = p_bos_value)
$$;
--> statement-breakpoint
revoke execute on function app.stock_valuation_check_follows(smallint, date, integer, numeric)
  from public, readonly_reporter;
--> statement-breakpoint
grant execute on function app.stock_valuation_check_follows(smallint, date, integer, numeric)
  to app_user;
--> statement-breakpoint

-- 3. Row security.
alter table stock_valuation_checks enable row level security;
--> statement-breakpoint
alter table stock_valuation_checks force row level security;
--> statement-breakpoint
create policy stock_valuation_checks_read on stock_valuation_checks
  for select to app_user, app_reader using (
  entity_id = any ((select app.entity_ids())::int[])
  and (select app.has_perm('finance.cost.read:entity')));
--> statement-breakpoint
-- The first version of a month already over (in India), or the next version of one the caller
-- reads, carrying its BOS value.
create policy stock_valuation_checks_insert on stock_valuation_checks
  for insert to app_user with check (
  entity_id = any ((select app.entity_ids())::int[])
  and (select app.has_perm('finance.recon.write:entity'))
  and (select app.has_perm('finance.cost.read:entity'))
  and created_by = (select app.user_id())
  and tally_source = 'entered'
  and month_end < (now() at time zone 'Asia/Kolkata')::date
  and (version = 1
       or app.stock_valuation_check_follows(entity_id, month_end, version, bos_value)));
--> statement-breakpoint

-- 4. Grants: request roles select and insert; the reader selects; nobody else.
revoke all on stock_valuation_checks
  from public, app_user, app_reader, readonly_reporter, auth_service, outbox_publisher, webhook_receiver;
--> statement-breakpoint
grant select, insert on stock_valuation_checks to app_user;
--> statement-breakpoint
grant select on stock_valuation_checks to app_reader;
