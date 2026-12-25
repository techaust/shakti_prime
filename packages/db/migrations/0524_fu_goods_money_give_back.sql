CREATE TABLE "order_money_settlements" (
	"id" uuid PRIMARY KEY NOT NULL,
	"entity_id" smallint NOT NULL,
	"sales_order_id" uuid NOT NULL,
	"amount" numeric(14, 2) NOT NULL,
	"note" text NOT NULL,
	"reverses_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" uuid NOT NULL,
	CONSTRAINT "order_money_settlements_reverses_unique" UNIQUE("reverses_id"),
	CONSTRAINT "order_money_settlements_amount_check" CHECK ("order_money_settlements"."amount" <> 0 and ("order_money_settlements"."reverses_id" is null) = ("order_money_settlements"."amount" > 0)),
	CONSTRAINT "order_money_settlements_note_check" CHECK (length(btrim("order_money_settlements"."note")) between 3 and 300)
);
--> statement-breakpoint
ALTER TABLE "reconciliation_links" ADD COLUMN "over" numeric(14, 2) DEFAULT '0' NOT NULL;--> statement-breakpoint
ALTER TABLE "reconciliation_links" ADD COLUMN "part_of_id" uuid;--> statement-breakpoint
ALTER TABLE "order_money_settlements" ADD CONSTRAINT "order_money_settlements_entity_id_entities_id_fk" FOREIGN KEY ("entity_id") REFERENCES "public"."entities"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "order_money_settlements" ADD CONSTRAINT "order_money_settlements_reverses_fk" FOREIGN KEY ("reverses_id") REFERENCES "public"."order_money_settlements"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "order_money_settlements" ADD CONSTRAINT "order_money_settlements_created_by_principals_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."principals"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "order_money_settlements" ADD CONSTRAINT "order_money_settlements_order_entity_fk" FOREIGN KEY ("sales_order_id","entity_id") REFERENCES "public"."sales_orders"("id","entity_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "order_money_settlements_order_idx" ON "order_money_settlements" USING btree ("sales_order_id","created_at");--> statement-breakpoint
ALTER TABLE "reconciliation_links" ADD CONSTRAINT "reconciliation_links_part_of_id_reconciliation_links_id_fk" FOREIGN KEY ("part_of_id") REFERENCES "public"."reconciliation_links"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "reconciliation_links_over_idx" ON "reconciliation_links" USING btree ("entity_id","sales_order_id") WHERE "reconciliation_links"."over" > 0;--> statement-breakpoint
CREATE INDEX "reconciliation_links_part_of_idx" ON "reconciliation_links" USING btree ("part_of_id") WHERE "reconciliation_links"."part_of_id" is not null;--> statement-breakpoint
ALTER TABLE "reconciliation_links" ADD CONSTRAINT "reconciliation_links_over_check" CHECK ("reconciliation_links"."over" >= 0
       and ("reconciliation_links"."over" = 0 or ("reconciliation_links"."reverses_id" is null and "reconciliation_links"."part_of_id" is null))
       and ("reconciliation_links"."part_of_id" is null or ("reconciliation_links"."reverses_id" is null and "reconciliation_links"."applied" > 0)));