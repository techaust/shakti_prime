CREATE TABLE "order_goods_credited" (
	"id" uuid PRIMARY KEY NOT NULL,
	"entity_id" smallint NOT NULL,
	"sales_order_id" uuid NOT NULL,
	"return_id" uuid NOT NULL,
	"amount" numeric(14, 2) NOT NULL,
	"never_invoiced_at" timestamp with time zone,
	"never_invoiced_by" uuid,
	"note" text,
	"over" numeric(14, 2) DEFAULT '0' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" uuid NOT NULL,
	"updated_by" uuid,
	CONSTRAINT "order_goods_credited_return_unique" UNIQUE("return_id"),
	CONSTRAINT "order_goods_credited_amount_check" CHECK ("order_goods_credited"."amount" >= 0),
	CONSTRAINT "order_goods_credited_over_check" CHECK ("order_goods_credited"."over" >= 0 and "order_goods_credited"."over" <= "order_goods_credited"."amount"
       and ("order_goods_credited"."over" = 0 or "order_goods_credited"."never_invoiced_at" is not null)),
	CONSTRAINT "order_goods_credited_never_invoiced_check" CHECK (("order_goods_credited"."never_invoiced_at" is null) = ("order_goods_credited"."never_invoiced_by" is null)
       and ("order_goods_credited"."never_invoiced_at" is null) = ("order_goods_credited"."note" is null)
       and ("order_goods_credited"."note" is null or length(btrim("order_goods_credited"."note")) between 3 and 300))
);
--> statement-breakpoint
ALTER TABLE "reconciliation_links" ADD COLUMN "credit_over" numeric(14, 2) DEFAULT '0' NOT NULL;--> statement-breakpoint
ALTER TABLE "reservation_needs" ADD COLUMN "qty_ended" numeric(12, 3) DEFAULT '0' NOT NULL;--> statement-breakpoint
ALTER TABLE "stock_return_lines" ADD COLUMN "answer" text;--> statement-breakpoint
ALTER TABLE "order_goods_credited" ADD CONSTRAINT "order_goods_credited_entity_id_entities_id_fk" FOREIGN KEY ("entity_id") REFERENCES "public"."entities"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "order_goods_credited" ADD CONSTRAINT "order_goods_credited_never_invoiced_by_principals_id_fk" FOREIGN KEY ("never_invoiced_by") REFERENCES "public"."principals"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "order_goods_credited" ADD CONSTRAINT "order_goods_credited_created_by_principals_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."principals"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "order_goods_credited" ADD CONSTRAINT "order_goods_credited_updated_by_principals_id_fk" FOREIGN KEY ("updated_by") REFERENCES "public"."principals"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "order_goods_credited" ADD CONSTRAINT "order_goods_credited_order_entity_fk" FOREIGN KEY ("sales_order_id","entity_id") REFERENCES "public"."sales_orders"("id","entity_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "order_goods_credited" ADD CONSTRAINT "order_goods_credited_return_entity_fk" FOREIGN KEY ("return_id","entity_id") REFERENCES "public"."stock_returns"("id","entity_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "order_goods_credited_order_idx" ON "order_goods_credited" USING btree ("sales_order_id","created_at");--> statement-breakpoint
CREATE INDEX "order_goods_credited_waiting_idx" ON "order_goods_credited" USING btree ("entity_id","created_at") WHERE "order_goods_credited"."never_invoiced_at" is null;--> statement-breakpoint
CREATE INDEX "reconciliation_links_credit_over_idx" ON "reconciliation_links" USING btree ("entity_id","sales_order_id") WHERE "reconciliation_links"."credit_over" > 0;--> statement-breakpoint
ALTER TABLE "reconciliation_links" ADD CONSTRAINT "reconciliation_links_credit_over_check" CHECK ("reconciliation_links"."credit_over" >= 0
       and ("reconciliation_links"."credit_over" = 0 or ("reconciliation_links"."over" = 0 and "reconciliation_links"."reverses_id" is null and "reconciliation_links"."part_of_id" is null)));--> statement-breakpoint
ALTER TABLE "reservation_needs" ADD CONSTRAINT "reservation_needs_ended_check" CHECK ("reservation_needs"."qty_ended" >= 0 and "reservation_needs"."qty_ended" + "reservation_needs"."qty_backordered" <= "reservation_needs"."qty_needed");--> statement-breakpoint
ALTER TABLE "stock_return_lines" ADD CONSTRAINT "stock_return_lines_answer_check" CHECK ("stock_return_lines"."answer" is null or ("stock_return_lines"."answer" in ('again', 'credited') and "stock_return_lines"."dispatch_line_id" is not null));