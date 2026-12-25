-- fu-seen-buying: the pack a supplier's quote is for. Its rate and its smallest order were for
--    whatever the item is bought in, read from the catalogue each time, so an item given another
--    pack changed what every quote of it said. A quote keeps the pack it was recorded for; those
--    recorded before take the catalogue's of today, which is what each of them says until now.
ALTER TABLE "vendor_quotes" ADD COLUMN "purchase_unit" text;--> statement-breakpoint
ALTER TABLE "vendor_quotes" ADD COLUMN "unit_factor" numeric(12, 3);--> statement-breakpoint
-- The owner fills the columns past the policies, which it is otherwise held to (FORCE); nobody
-- changed these quotes, so when they were last changed stays.
ALTER TABLE "vendor_quotes" NO FORCE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "items" NO FORCE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "vendor_quotes" DISABLE TRIGGER "set_updated_at";--> statement-breakpoint
UPDATE "vendor_quotes" q SET "purchase_unit" = coalesce(i."purchase_unit", i."unit"), "unit_factor" = coalesce(i."purchase_unit_factor", 1) FROM "items" i WHERE i."id" = q."item_id";--> statement-breakpoint
ALTER TABLE "vendor_quotes" ENABLE TRIGGER "set_updated_at";--> statement-breakpoint
ALTER TABLE "items" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "vendor_quotes" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "vendor_quotes" ALTER COLUMN "purchase_unit" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "vendor_quotes" ALTER COLUMN "unit_factor" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "vendor_quotes" ADD CONSTRAINT "vendor_quotes_factor_check" CHECK ("vendor_quotes"."unit_factor" >= 1);
