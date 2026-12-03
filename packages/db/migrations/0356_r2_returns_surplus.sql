CREATE TABLE "stock_return_lines" (
	"id" uuid PRIMARY KEY NOT NULL,
	"entity_id" smallint NOT NULL,
	"return_id" uuid NOT NULL,
	"position" integer NOT NULL,
	"dispatch_line_id" uuid,
	"goods_receipt_line_id" uuid,
	"item_id" uuid NOT NULL,
	"qty" numeric(12, 3) NOT NULL,
	"bin_id" uuid,
	"qty_to_storage" numeric(12, 3) DEFAULT '0' NOT NULL,
	"qty_to_surplus" numeric(12, 3) DEFAULT '0' NOT NULL,
	"qty_scrapped" numeric(12, 3) DEFAULT '0' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" uuid NOT NULL,
	"updated_by" uuid,
	CONSTRAINT "stock_return_lines_id_return_unique" UNIQUE("id","return_id"),
	CONSTRAINT "stock_return_lines_position_unique" UNIQUE("return_id","position"),
	CONSTRAINT "stock_return_lines_source_unique" UNIQUE NULLS NOT DISTINCT("return_id","dispatch_line_id","goods_receipt_line_id"),
	CONSTRAINT "stock_return_lines_position_check" CHECK ("stock_return_lines"."position" >= 1),
	CONSTRAINT "stock_return_lines_source_check" CHECK (("stock_return_lines"."dispatch_line_id" is null) <> ("stock_return_lines"."goods_receipt_line_id" is null)),
	CONSTRAINT "stock_return_lines_qty_check" CHECK ("stock_return_lines"."qty" > 0 and "stock_return_lines"."qty_to_storage" >= 0 and "stock_return_lines"."qty_to_surplus" >= 0 and "stock_return_lines"."qty_scrapped" >= 0
          and "stock_return_lines"."qty_to_storage" + "stock_return_lines"."qty_to_surplus" + "stock_return_lines"."qty_scrapped" <= "stock_return_lines"."qty"
          and ("stock_return_lines"."dispatch_line_id" is not null
               or "stock_return_lines"."qty_to_storage" + "stock_return_lines"."qty_to_surplus" + "stock_return_lines"."qty_scrapped" = 0))
);
--> statement-breakpoint
CREATE TABLE "stock_return_serials" (
	"id" uuid PRIMARY KEY NOT NULL,
	"entity_id" smallint NOT NULL,
	"return_id" uuid NOT NULL,
	"return_line_id" uuid NOT NULL,
	"serial_id" uuid NOT NULL,
	"bin_id" uuid,
	"decision" text,
	"decided_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" uuid NOT NULL,
	"updated_by" uuid,
	CONSTRAINT "stock_return_serials_serial_unique" UNIQUE("return_id","serial_id"),
	CONSTRAINT "stock_return_serials_decision_check" CHECK (("stock_return_serials"."decision" is null or "stock_return_serials"."decision" in ('storage', 'surplus', 'scrapped'))
          and ("stock_return_serials"."decision" is null) = ("stock_return_serials"."decided_at" is null))
);
--> statement-breakpoint
CREATE TABLE "stock_returns" (
	"id" uuid PRIMARY KEY NOT NULL,
	"entity_id" smallint NOT NULL,
	"return_no" integer NOT NULL,
	"kind" text NOT NULL,
	"dispatch_id" uuid,
	"goods_receipt_id" uuid,
	"warehouse_id" uuid NOT NULL,
	"state" text DEFAULT 'draft' NOT NULL,
	"state_changed_at" timestamp with time zone DEFAULT now() NOT NULL,
	"reason" text NOT NULL,
	"vehicle_no" text,
	"ewb_no" text,
	"ewb_valid_until" timestamp with time zone,
	"received_at" timestamp with time zone,
	"closed_at" timestamp with time zone,
	"sent_at" timestamp with time zone,
	"cancelled_at" timestamp with time zone,
	"cancel_reason" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" uuid NOT NULL,
	"updated_by" uuid,
	CONSTRAINT "stock_returns_entity_no_unique" UNIQUE("entity_id","return_no"),
	CONSTRAINT "stock_returns_id_entity_unique" UNIQUE("id","entity_id"),
	CONSTRAINT "stock_returns_no_check" CHECK ("stock_returns"."return_no" >= 1),
	CONSTRAINT "stock_returns_kind_check" CHECK ("stock_returns"."kind" in ('customer', 'supplier')),
	CONSTRAINT "stock_returns_state_check" CHECK ("stock_returns"."state" in ('draft', 'received', 'closed', 'sent', 'cancelled')),
	CONSTRAINT "stock_returns_source_check" CHECK (("stock_returns"."kind" = 'customer') = ("stock_returns"."dispatch_id" is not null)
          and ("stock_returns"."kind" = 'supplier') = ("stock_returns"."goods_receipt_id" is not null)
          and ("stock_returns"."kind" = 'customer' or "stock_returns"."state" in ('draft', 'sent', 'cancelled'))
          and ("stock_returns"."kind" = 'supplier' or "stock_returns"."state" in ('draft', 'received', 'closed', 'cancelled'))),
	CONSTRAINT "stock_returns_reason_check" CHECK (char_length(btrim("stock_returns"."reason")) between 3 and 300),
	CONSTRAINT "stock_returns_stamps_check" CHECK (("stock_returns"."state" in ('received', 'closed')) = ("stock_returns"."received_at" is not null)
          and ("stock_returns"."state" = 'closed') = ("stock_returns"."closed_at" is not null)
          and ("stock_returns"."state" = 'sent') = ("stock_returns"."sent_at" is not null)
          and ("stock_returns"."state" = 'cancelled') = ("stock_returns"."cancelled_at" is not null)
          and ("stock_returns"."state" = 'cancelled') = ("stock_returns"."cancel_reason" is not null)
          and ("stock_returns"."cancel_reason" is null or char_length(btrim("stock_returns"."cancel_reason")) between 3 and 300)),
	CONSTRAINT "stock_returns_eway_kind_check" CHECK ("stock_returns"."kind" = 'supplier' or ("stock_returns"."vehicle_no" is null and "stock_returns"."ewb_no" is null)),
	CONSTRAINT "stock_returns_eway_check" CHECK (("stock_returns"."vehicle_no" is null or "stock_returns"."vehicle_no" ~ '^[A-Z0-9]{4,12}$')
          and ("stock_returns"."ewb_no" is null or "stock_returns"."ewb_no" ~ '^[0-9]{12}$')
          and ("stock_returns"."ewb_no" is null) = ("stock_returns"."ewb_valid_until" is null))
);
--> statement-breakpoint
CREATE TABLE "surplus_pool" (
	"id" uuid PRIMARY KEY NOT NULL,
	"entity_id" smallint NOT NULL,
	"item_id" uuid NOT NULL,
	"serial_id" uuid,
	"warehouse_id" uuid NOT NULL,
	"bin_id" uuid NOT NULL,
	"qty" numeric(12, 3) NOT NULL,
	"source_kind" text NOT NULL,
	"source_id" uuid,
	"state" text DEFAULT 'available' NOT NULL,
	"state_changed_at" timestamp with time zone DEFAULT now() NOT NULL,
	"dispatch_line_id" uuid,
	"project_id" uuid,
	"parent_id" uuid,
	"movement_id" uuid,
	"out_movement_id" uuid,
	"note" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" uuid NOT NULL,
	"updated_by" uuid,
	CONSTRAINT "surplus_pool_qty_check" CHECK ("surplus_pool"."qty" > 0 and ("surplus_pool"."serial_id" is null or "surplus_pool"."qty" = 1)),
	CONSTRAINT "surplus_pool_source_check" CHECK ("surplus_pool"."source_kind" in ('dispatch', 'order', 'return', 'count', 'adjustment')
          and ("surplus_pool"."source_kind" in ('count', 'adjustment') or "surplus_pool"."source_id" is not null)),
	CONSTRAINT "surplus_pool_state_check" CHECK ("surplus_pool"."state" in ('available', 'held', 'reused', 'scrapped')
          and ("surplus_pool"."state" in ('held', 'reused')) = ("surplus_pool"."dispatch_line_id" is not null)
          and ("surplus_pool"."state" in ('reused', 'scrapped')) = ("surplus_pool"."out_movement_id" is not null)),
	CONSTRAINT "surplus_pool_note_check" CHECK ("surplus_pool"."note" is null or char_length("surplus_pool"."note") between 1 and 300)
);
--> statement-breakpoint
ALTER TABLE "stock_return_lines" ADD CONSTRAINT "stock_return_lines_entity_id_entities_id_fk" FOREIGN KEY ("entity_id") REFERENCES "public"."entities"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "stock_return_lines" ADD CONSTRAINT "stock_return_lines_dispatch_line_id_dispatch_lines_id_fk" FOREIGN KEY ("dispatch_line_id") REFERENCES "public"."dispatch_lines"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "stock_return_lines" ADD CONSTRAINT "stock_return_lines_item_id_items_id_fk" FOREIGN KEY ("item_id") REFERENCES "public"."items"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "stock_return_lines" ADD CONSTRAINT "stock_return_lines_bin_id_bins_id_fk" FOREIGN KEY ("bin_id") REFERENCES "public"."bins"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "stock_return_lines" ADD CONSTRAINT "stock_return_lines_created_by_principals_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."principals"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "stock_return_lines" ADD CONSTRAINT "stock_return_lines_updated_by_principals_id_fk" FOREIGN KEY ("updated_by") REFERENCES "public"."principals"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "stock_return_lines" ADD CONSTRAINT "stock_return_lines_return_fk" FOREIGN KEY ("return_id","entity_id") REFERENCES "public"."stock_returns"("id","entity_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "stock_return_lines" ADD CONSTRAINT "stock_return_lines_receipt_line_fk" FOREIGN KEY ("goods_receipt_line_id") REFERENCES "public"."goods_receipt_lines"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "stock_return_serials" ADD CONSTRAINT "stock_return_serials_entity_id_entities_id_fk" FOREIGN KEY ("entity_id") REFERENCES "public"."entities"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "stock_return_serials" ADD CONSTRAINT "stock_return_serials_serial_id_serials_id_fk" FOREIGN KEY ("serial_id") REFERENCES "public"."serials"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "stock_return_serials" ADD CONSTRAINT "stock_return_serials_bin_id_bins_id_fk" FOREIGN KEY ("bin_id") REFERENCES "public"."bins"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "stock_return_serials" ADD CONSTRAINT "stock_return_serials_created_by_principals_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."principals"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "stock_return_serials" ADD CONSTRAINT "stock_return_serials_updated_by_principals_id_fk" FOREIGN KEY ("updated_by") REFERENCES "public"."principals"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "stock_return_serials" ADD CONSTRAINT "stock_return_serials_return_fk" FOREIGN KEY ("return_id","entity_id") REFERENCES "public"."stock_returns"("id","entity_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "stock_return_serials" ADD CONSTRAINT "stock_return_serials_line_fk" FOREIGN KEY ("return_line_id","return_id") REFERENCES "public"."stock_return_lines"("id","return_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "stock_returns" ADD CONSTRAINT "stock_returns_entity_id_entities_id_fk" FOREIGN KEY ("entity_id") REFERENCES "public"."entities"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "stock_returns" ADD CONSTRAINT "stock_returns_warehouse_id_warehouses_id_fk" FOREIGN KEY ("warehouse_id") REFERENCES "public"."warehouses"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "stock_returns" ADD CONSTRAINT "stock_returns_created_by_principals_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."principals"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "stock_returns" ADD CONSTRAINT "stock_returns_updated_by_principals_id_fk" FOREIGN KEY ("updated_by") REFERENCES "public"."principals"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "stock_returns" ADD CONSTRAINT "stock_returns_dispatch_fk" FOREIGN KEY ("dispatch_id","entity_id") REFERENCES "public"."dispatches"("id","entity_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "stock_returns" ADD CONSTRAINT "stock_returns_receipt_fk" FOREIGN KEY ("goods_receipt_id","entity_id") REFERENCES "public"."goods_receipts"("id","entity_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "surplus_pool" ADD CONSTRAINT "surplus_pool_entity_id_entities_id_fk" FOREIGN KEY ("entity_id") REFERENCES "public"."entities"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "surplus_pool" ADD CONSTRAINT "surplus_pool_item_id_items_id_fk" FOREIGN KEY ("item_id") REFERENCES "public"."items"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "surplus_pool" ADD CONSTRAINT "surplus_pool_serial_id_serials_id_fk" FOREIGN KEY ("serial_id") REFERENCES "public"."serials"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "surplus_pool" ADD CONSTRAINT "surplus_pool_warehouse_id_warehouses_id_fk" FOREIGN KEY ("warehouse_id") REFERENCES "public"."warehouses"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "surplus_pool" ADD CONSTRAINT "surplus_pool_dispatch_line_id_dispatch_lines_id_fk" FOREIGN KEY ("dispatch_line_id") REFERENCES "public"."dispatch_lines"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "surplus_pool" ADD CONSTRAINT "surplus_pool_parent_id_surplus_pool_id_fk" FOREIGN KEY ("parent_id") REFERENCES "public"."surplus_pool"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "surplus_pool" ADD CONSTRAINT "surplus_pool_movement_id_stock_movements_id_fk" FOREIGN KEY ("movement_id") REFERENCES "public"."stock_movements"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "surplus_pool" ADD CONSTRAINT "surplus_pool_out_movement_id_stock_movements_id_fk" FOREIGN KEY ("out_movement_id") REFERENCES "public"."stock_movements"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "surplus_pool" ADD CONSTRAINT "surplus_pool_created_by_principals_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."principals"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "surplus_pool" ADD CONSTRAINT "surplus_pool_updated_by_principals_id_fk" FOREIGN KEY ("updated_by") REFERENCES "public"."principals"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "surplus_pool" ADD CONSTRAINT "surplus_pool_bin_fk" FOREIGN KEY ("bin_id","warehouse_id") REFERENCES "public"."bins"("id","warehouse_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "surplus_pool" ADD CONSTRAINT "surplus_pool_project_fk" FOREIGN KEY ("project_id","entity_id") REFERENCES "public"."projects"("id","entity_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "stock_return_lines_dispatch_line_idx" ON "stock_return_lines" USING btree ("dispatch_line_id");--> statement-breakpoint
CREATE INDEX "stock_return_lines_receipt_line_idx" ON "stock_return_lines" USING btree ("goods_receipt_line_id");--> statement-breakpoint
CREATE INDEX "stock_return_lines_item_idx" ON "stock_return_lines" USING btree ("item_id");--> statement-breakpoint
CREATE INDEX "stock_return_lines_bin_idx" ON "stock_return_lines" USING btree ("bin_id");--> statement-breakpoint
CREATE INDEX "stock_return_serials_line_idx" ON "stock_return_serials" USING btree ("return_line_id");--> statement-breakpoint
CREATE INDEX "stock_return_serials_serial_idx" ON "stock_return_serials" USING btree ("serial_id");--> statement-breakpoint
CREATE INDEX "stock_return_serials_bin_idx" ON "stock_return_serials" USING btree ("bin_id");--> statement-breakpoint
CREATE INDEX "stock_returns_entity_created_idx" ON "stock_returns" USING btree ("entity_id","created_at" DESC NULLS LAST,"id");--> statement-breakpoint
CREATE INDEX "stock_returns_entity_kind_state_idx" ON "stock_returns" USING btree ("entity_id","kind","state","created_at" DESC NULLS LAST,"id");--> statement-breakpoint
CREATE INDEX "stock_returns_dispatch_idx" ON "stock_returns" USING btree ("dispatch_id");--> statement-breakpoint
CREATE INDEX "stock_returns_receipt_idx" ON "stock_returns" USING btree ("goods_receipt_id");--> statement-breakpoint
CREATE INDEX "stock_returns_warehouse_idx" ON "stock_returns" USING btree ("warehouse_id");--> statement-breakpoint
CREATE INDEX "surplus_pool_entity_state_idx" ON "surplus_pool" USING btree ("entity_id","state","created_at","id");--> statement-breakpoint
CREATE INDEX "surplus_pool_hub_item_idx" ON "surplus_pool" USING btree ("entity_id","warehouse_id","item_id","state","created_at","id");--> statement-breakpoint
CREATE INDEX "surplus_pool_suggest_idx" ON "surplus_pool" USING btree ("entity_id","item_id","state");--> statement-breakpoint
CREATE INDEX "surplus_pool_bin_item_idx" ON "surplus_pool" USING btree ("bin_id","item_id","created_at","id") WHERE "surplus_pool"."state" = 'available';--> statement-breakpoint
CREATE INDEX "surplus_pool_serial_idx" ON "surplus_pool" USING btree ("serial_id");--> statement-breakpoint
CREATE INDEX "surplus_pool_dispatch_line_idx" ON "surplus_pool" USING btree ("dispatch_line_id");--> statement-breakpoint
CREATE INDEX "surplus_pool_source_idx" ON "surplus_pool" USING btree ("source_kind","source_id");--> statement-breakpoint
CREATE INDEX "surplus_pool_parent_idx" ON "surplus_pool" USING btree ("parent_id");--> statement-breakpoint
CREATE INDEX "surplus_pool_project_idx" ON "surplus_pool" USING btree ("project_id");--> statement-breakpoint
CREATE INDEX "surplus_pool_movement_idx" ON "surplus_pool" USING btree ("movement_id");--> statement-breakpoint
CREATE INDEX "surplus_pool_out_movement_idx" ON "surplus_pool" USING btree ("out_movement_id");