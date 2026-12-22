ALTER TABLE "tally_cursors" ADD COLUMN "generation" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "tally_ledgers" ADD COLUMN "generation" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "tally_purchase_vouchers" ADD COLUMN "generation" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "tally_vouchers" ADD COLUMN "generation" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "tally_cursors" ADD CONSTRAINT "tally_cursors_generation_check" CHECK ("tally_cursors"."generation" >= 0);