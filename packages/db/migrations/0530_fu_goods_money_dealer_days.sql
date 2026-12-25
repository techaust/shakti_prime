ALTER TABLE "payment_milestones" DROP CONSTRAINT "payment_milestones_due_days_check";--> statement-breakpoint
ALTER TABLE "sales_orders" DROP CONSTRAINT "sales_orders_payment_plan_failure_check";--> statement-breakpoint
ALTER TABLE "payment_milestones" ADD COLUMN "let_go_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "payment_milestones" ADD COLUMN "let_go_by" uuid;--> statement-breakpoint
ALTER TABLE "payment_milestones" ADD COLUMN "let_go_reason" text;--> statement-breakpoint
ALTER TABLE "payment_milestones" ADD CONSTRAINT "payment_milestones_let_go_by_principals_id_fk" FOREIGN KEY ("let_go_by") REFERENCES "public"."principals"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "payment_milestones" ADD CONSTRAINT "payment_milestones_let_go_check" CHECK (("payment_milestones"."let_go_at" is null) = ("payment_milestones"."let_go_by" is null)
       and ("payment_milestones"."let_go_at" is null) = ("payment_milestones"."let_go_reason" is null)
       and ("payment_milestones"."let_go_reason" is null or length(btrim("payment_milestones"."let_go_reason")) between 1 and 300)
       and ("payment_milestones"."let_go_at" is null or ("payment_milestones"."due_rule" = 'before_dispatch' and "payment_milestones"."due_on" is not null)));--> statement-breakpoint
ALTER TABLE "payment_milestones" ADD CONSTRAINT "payment_milestones_due_days_check" CHECK (("payment_milestones"."due_rule" = 'days_after_invoice') = ("payment_milestones"."due_days" is not null)
       and ("payment_milestones"."due_days" is null or "payment_milestones"."due_days" between 0 and 365)) NOT VALID;--> statement-breakpoint
ALTER TABLE "sales_orders" ADD CONSTRAINT "sales_orders_payment_plan_failure_check" CHECK (("sales_orders"."payment_plan_failure" is null) = ("sales_orders"."payment_plan_failed_at" is null)
       and ("sales_orders"."payment_plan_failure" is null or "sales_orders"."payment_plan_failure" in ('milestone_amounts_exceed_total', 'forbidden', 'dealer_days_missing'))) NOT VALID;