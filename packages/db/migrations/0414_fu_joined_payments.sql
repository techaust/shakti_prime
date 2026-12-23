ALTER TABLE "payments" DROP CONSTRAINT "payments_order_entity_account_fk";
--> statement-breakpoint
ALTER TABLE "accounts" ADD COLUMN "erasure_reached_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "payments" ADD CONSTRAINT "payments_order_entity_account_fk" FOREIGN KEY ("sales_order_id","entity_id","account_id") REFERENCES "public"."sales_orders"("id","entity_id","account_id") ON DELETE no action ON UPDATE cascade;