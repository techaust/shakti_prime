-- fu-calls-lists: the rows an import leaves out while the rest go in, and an item's own mark of the
-- undo that took it out of sale.
--
-- 1. The import whose undo took an item out of sale, as vendors have it. A later file brings back
--    only such an item; a person who takes it out as well clears it, so the item stays out. app_user
--    may update every column of items, within its policies.
-- 2. A ready row a batch held back, since a customer or vendor it may be came after the check.
ALTER TABLE "import_rows" ADD COLUMN "held_back" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "items" ADD COLUMN "archived_by_import" uuid;--> statement-breakpoint
ALTER TABLE "import_rows" ADD CONSTRAINT "import_rows_held_back_check" CHECK (not "import_rows"."held_back" or "import_rows"."state" = 'valid');--> statement-breakpoint
ALTER TABLE "items" ADD CONSTRAINT "items_archived_by_import_check" CHECK ("items"."archived_by_import" is null or "items"."archived_at" is not null);--> statement-breakpoint
grant update (held_back) on import_rows to app_user;
