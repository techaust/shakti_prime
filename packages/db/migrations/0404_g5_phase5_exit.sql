-- G5's Phase 5 isolation sweep (docs/runs/phase5/g5-phase5-exit.md point 5): the holes it found,
-- each closed from main's latest text and changing only the hole. A Tally connector's principal
-- (role `system:tally_connector`, holding only `tally.connector.sync`) reads no table and executes
-- only its routes' definers (docs/03-roadmap-appendix/phase5.md §4, SECURITY §3.3), but the
-- company set-up every principal acting in a company reads, and two yes-or-no definers of the
-- company's screens, answered it too. Grants stay as they were (`alter policy` and
-- `create or replace` keep them).
--
-- 1. HR1's shifts, holidays and leave types (0270) and F4's offices (0318): read by any principal
--    acting in the company, now never by a connector's.
alter policy shifts_read on shifts
  using ((cardinality((select app.entity_ids())) > 0)
         and (entity_id is null or entity_id = any ((select app.entity_ids())::int[]))
         -- G5: a Tally connector reads no table.
         and (select coalesce(pg_catalog.current_setting('app.role', true), ''))
             <> 'system:tally_connector');
--> statement-breakpoint
alter policy holidays_read on holidays
  using ((cardinality((select app.entity_ids())) > 0)
         and (entity_id is null or entity_id = any ((select app.entity_ids())::int[]))
         -- G5: a Tally connector reads no table.
         and (select coalesce(pg_catalog.current_setting('app.role', true), ''))
             <> 'system:tally_connector');
--> statement-breakpoint
alter policy leave_types_read on leave_types
  using ((cardinality((select app.entity_ids())) > 0)
         and (entity_id is null or entity_id = any ((select app.entity_ids())::int[]))
         -- G5: a Tally connector reads no table.
         and (select coalesce(pg_catalog.current_setting('app.role', true), ''))
             <> 'system:tally_connector');
--> statement-breakpoint
alter policy attendance_sites_read on attendance_sites
  using (entity_id = any ((select app.entity_ids())::int[])
         -- G5: a Tally connector reads no table.
         and (select coalesce(pg_catalog.current_setting('app.role', true), ''))
             <> 'system:tally_connector');
--> statement-breakpoint

-- 2. TC3's app.tally_company_synced() and app.dealer_outstanding_from_tally() (0326): a yes or no
--    for the company's screens, to anyone acting in it; no connector route calls either, so a
--    connector's principal now gets no.
create or replace function app.tally_company_synced(p_entity smallint) returns boolean
  language sql stable security definer set search_path = '' as $$
  select app.user_id() is not null
     and p_entity = any (coalesce(app.entity_ids(), '{}'::int[]))
     -- G5: a Tally connector executes only its routes' definers.
     and coalesce(pg_catalog.current_setting('app.role', true), '') <> 'system:tally_connector'
     and exists (select 1 from public.tally_cursors c
                  where c.entity_id = p_entity and c.last_alter_id > 0)
$$;
--> statement-breakpoint
create or replace function app.dealer_outstanding_from_tally(p_entity smallint, p_account uuid)
  returns boolean
  language sql stable security definer set search_path = '' as $$
  select app.user_id() is not null
     and p_entity = any (coalesce(app.entity_ids(), '{}'::int[]))
     -- G5: a Tally connector executes only its routes' definers.
     and coalesce(pg_catalog.current_setting('app.role', true), '') <> 'system:tally_connector'
     and exists (select 1 from app.dealer_tally_ledger(p_entity, p_account))
$$;
