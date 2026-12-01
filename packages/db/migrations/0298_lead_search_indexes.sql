-- ⌘K search at volume (docs/04-architecture-appendix/lists.md, "Search at volume"). drizzle-kit
-- writes a change of an index's storage parameter as a drop and a new build; these three trigram
-- indexes are changed in place instead, so they are never missing and never rebuilt under a lock.
--
-- Without the pending list (fastupdate) every insert merges its trigrams into the index at once,
-- and a search no longer reads every row an import has added since the list was last merged: at
-- 60,000 leads a 10,000-row import doubled the search's 95th percentile while it committed. Turning
-- it off leaves the list's rows where they are, so they are merged here: first under the light
-- lock of the merge, then again, briefly, after the change, whose ACCESS EXCLUSIVE lock on each
-- index (not its table) holds every query that plans on the table until the migration commits.
SELECT gin_clean_pending_list('accounts_name_trgm_idx'::regclass);--> statement-breakpoint
SELECT gin_clean_pending_list('contacts_name_trgm_idx'::regclass);--> statement-breakpoint
SELECT gin_clean_pending_list('customer_sites_village_trgm_idx'::regclass);--> statement-breakpoint
ALTER INDEX "accounts_name_trgm_idx" SET (fastupdate = false);--> statement-breakpoint
ALTER INDEX "contacts_name_trgm_idx" SET (fastupdate = false);--> statement-breakpoint
ALTER INDEX "customer_sites_village_trgm_idx" SET (fastupdate = false);--> statement-breakpoint
SELECT gin_clean_pending_list('accounts_name_trgm_idx'::regclass);--> statement-breakpoint
SELECT gin_clean_pending_list('contacts_name_trgm_idx'::regclass);--> statement-breakpoint
SELECT gin_clean_pending_list('customer_sites_village_trgm_idx'::regclass);--> statement-breakpoint
-- The names and villages that start with the typed text, whatever their case, for the search's
-- narrow passes (app.lead_search_ids()). Built by hand with `create index concurrently` on a
-- hosted database before its migration (docs/runbooks/deploy.md §3), which then finds them.
CREATE INDEX IF NOT EXISTS "accounts_name_lower_idx" ON "accounts" USING btree (lower("name") text_pattern_ops);--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "contacts_name_lower_idx" ON "contacts" USING btree (lower("name") text_pattern_ops);--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "customer_sites_village_lower_idx" ON "customer_sites" USING btree (lower("village") text_pattern_ops);
