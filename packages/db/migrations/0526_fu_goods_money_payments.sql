ALTER TABLE "payment_milestones" DROP CONSTRAINT "payment_milestones_seq_check";--> statement-breakpoint
ALTER TABLE "payment_milestones" ADD COLUMN "split_from" uuid;--> statement-breakpoint
ALTER TABLE "payment_milestones" ADD COLUMN "invoice_link_id" uuid;--> statement-breakpoint
ALTER TABLE "payment_milestones" ADD COLUMN "invoiced_on" date;--> statement-breakpoint
ALTER TABLE "payment_milestones" ADD CONSTRAINT "payment_milestones_split_from_payment_milestones_id_fk" FOREIGN KEY ("split_from") REFERENCES "public"."payment_milestones"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "payment_milestones" ADD CONSTRAINT "payment_milestones_invoice_link_id_reconciliation_links_id_fk" FOREIGN KEY ("invoice_link_id") REFERENCES "public"."reconciliation_links"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "payment_milestones_no_day_idx" ON "payment_milestones" USING btree ("entity_id","sales_order_id") WHERE "payment_milestones"."due_on" is null and "payment_milestones"."state" in ('pending', 'part_paid');--> statement-breakpoint
CREATE INDEX "payment_milestones_invoice_link_idx" ON "payment_milestones" USING btree ("invoice_link_id") WHERE "payment_milestones"."invoice_link_id" is not null;--> statement-breakpoint
ALTER TABLE "payment_milestones" ADD CONSTRAINT "payment_milestones_invoice_check" CHECK (("payment_milestones"."invoice_link_id" is null) = ("payment_milestones"."invoiced_on" is null)
       and ("payment_milestones"."due_rule" = 'days_after_invoice' or ("payment_milestones"."invoice_link_id" is null and "payment_milestones"."split_from" is null)));--> statement-breakpoint
ALTER TABLE "payment_milestones" ADD CONSTRAINT "payment_milestones_seq_check" CHECK ("payment_milestones"."seq" between 1 and 200) NOT VALID;