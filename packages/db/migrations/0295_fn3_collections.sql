CREATE TABLE "payment_reminders" (
	"id" uuid PRIMARY KEY NOT NULL,
	"entity_id" smallint NOT NULL,
	"payment_milestone_id" uuid NOT NULL,
	"sales_order_id" uuid NOT NULL,
	"account_id" uuid NOT NULL,
	"days_after_due" smallint NOT NULL,
	"reminded_on" date NOT NULL,
	"amount_due" numeric(14, 2) NOT NULL,
	"with_upi" boolean NOT NULL,
	"thread_id" uuid NOT NULL,
	"message_id" uuid NOT NULL,
	"created_by" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "payment_reminders_milestone_step_unique" UNIQUE("payment_milestone_id","days_after_due"),
	CONSTRAINT "payment_reminders_milestone_day_unique" UNIQUE("payment_milestone_id","reminded_on"),
	CONSTRAINT "payment_reminders_account_day_unique" UNIQUE("account_id","reminded_on"),
	CONSTRAINT "payment_reminders_days_check" CHECK ("payment_reminders"."days_after_due" between 0 and 365),
	CONSTRAINT "payment_reminders_amount_check" CHECK ("payment_reminders"."amount_due" > 0)
);
--> statement-breakpoint
ALTER TABLE "whatsapp_templates" DROP CONSTRAINT "whatsapp_templates_header_check";--> statement-breakpoint
ALTER TABLE "payment_reminders" ADD CONSTRAINT "payment_reminders_entity_id_entities_id_fk" FOREIGN KEY ("entity_id") REFERENCES "public"."entities"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "payment_reminders" ADD CONSTRAINT "payment_reminders_payment_milestone_id_payment_milestones_id_fk" FOREIGN KEY ("payment_milestone_id") REFERENCES "public"."payment_milestones"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "payment_reminders" ADD CONSTRAINT "payment_reminders_account_id_accounts_id_fk" FOREIGN KEY ("account_id") REFERENCES "public"."accounts"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "payment_reminders" ADD CONSTRAINT "payment_reminders_created_by_principals_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."principals"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "payment_reminders" ADD CONSTRAINT "payment_reminders_order_entity_fk" FOREIGN KEY ("sales_order_id","entity_id") REFERENCES "public"."sales_orders"("id","entity_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "payment_reminders" ADD CONSTRAINT "payment_reminders_thread_fk" FOREIGN KEY ("thread_id","entity_id") REFERENCES "public"."whatsapp_threads"("id","entity_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "payment_reminders_order_idx" ON "payment_reminders" USING btree ("sales_order_id");--> statement-breakpoint
CREATE INDEX "payment_reminders_thread_idx" ON "payment_reminders" USING btree ("thread_id");--> statement-breakpoint
CREATE INDEX "payment_reminders_message_idx" ON "payment_reminders" USING btree ("message_id");--> statement-breakpoint
CREATE INDEX "payment_milestones_open_due_idx" ON "payment_milestones" USING btree ("entity_id","due_on") WHERE "payment_milestones"."state" in ('due', 'part_paid');--> statement-breakpoint
ALTER TABLE "entities" ADD CONSTRAINT "entities_upi_id_check" CHECK ("entities"."upi_id" is null or "entities"."upi_id" ~ '^[A-Za-z0-9][A-Za-z0-9._-]{1,255}@[A-Za-z]{2,64}$') NOT VALID;--> statement-breakpoint
ALTER TABLE "whatsapp_templates" ADD CONSTRAINT "whatsapp_templates_header_check" CHECK ("whatsapp_templates"."header" in ('none', 'document', 'image')) NOT VALID;