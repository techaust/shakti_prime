CREATE TABLE "job_budgets" (
	"sales_order_id" uuid PRIMARY KEY NOT NULL,
	"entity_id" smallint NOT NULL,
	"amount" numeric(14, 2) NOT NULL,
	"uncosted_items" integer NOT NULL,
	"taken_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "job_budgets_amount_check" CHECK ("job_budgets"."amount" >= 0),
	CONSTRAINT "job_budgets_uncosted_check" CHECK ("job_budgets"."uncosted_items" >= 0)
);
--> statement-breakpoint
ALTER TABLE "job_budgets" ADD CONSTRAINT "job_budgets_entity_id_entities_id_fk" FOREIGN KEY ("entity_id") REFERENCES "public"."entities"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "job_budgets" ADD CONSTRAINT "job_budgets_order_fk" FOREIGN KEY ("sales_order_id","entity_id") REFERENCES "public"."sales_orders"("id","entity_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "sales_orders_entity_confirmed_idx" ON "sales_orders" USING btree ("entity_id","confirmed_at","id") WHERE "sales_orders"."confirmed_at" is not null;--> statement-breakpoint
ALTER TABLE "job_cost_entries" ADD CONSTRAINT "job_cost_entries_amount_check" CHECK ("job_cost_entries"."amount" <> 0);