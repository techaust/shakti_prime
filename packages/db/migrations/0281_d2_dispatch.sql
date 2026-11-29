CREATE TABLE "delivery_challans" (
	"id" uuid PRIMARY KEY NOT NULL,
	"entity_id" smallint NOT NULL,
	"dispatch_id" uuid NOT NULL,
	"challan_no" text NOT NULL,
	"fy" text NOT NULL,
	"seq" integer NOT NULL,
	"pdf_file_id" uuid,
	"created_by" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "delivery_challans_dispatch_unique" UNIQUE("dispatch_id"),
	CONSTRAINT "delivery_challans_entity_no_unique" UNIQUE("entity_id","challan_no"),
	CONSTRAINT "delivery_challans_series_unique" UNIQUE("entity_id","fy","seq"),
	CONSTRAINT "delivery_challans_seq_check" CHECK ("delivery_challans"."seq" >= 1),
	CONSTRAINT "delivery_challans_fy_check" CHECK ("delivery_challans"."fy" ~ '^[0-9]{4}-[0-9]{2}$'),
	CONSTRAINT "delivery_challans_no_check" CHECK (char_length("delivery_challans"."challan_no") between 1 and 60)
);
--> statement-breakpoint
CREATE TABLE "dispatch_lines" (
	"id" uuid PRIMARY KEY NOT NULL,
	"entity_id" smallint NOT NULL,
	"dispatch_id" uuid NOT NULL,
	"position" integer NOT NULL,
	"sales_order_line_id" uuid,
	"item_id" uuid NOT NULL,
	"qty" numeric(12, 3) NOT NULL,
	"qty_picked" numeric(12, 3) DEFAULT '0' NOT NULL,
	"value" numeric(14, 2),
	"created_by" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "dispatch_lines_id_dispatch_unique" UNIQUE("id","dispatch_id"),
	CONSTRAINT "dispatch_lines_position_unique" UNIQUE("dispatch_id","position"),
	CONSTRAINT "dispatch_lines_item_unique" UNIQUE NULLS NOT DISTINCT("dispatch_id","sales_order_line_id","item_id"),
	CONSTRAINT "dispatch_lines_position_check" CHECK ("dispatch_lines"."position" >= 1),
	CONSTRAINT "dispatch_lines_qty_check" CHECK ("dispatch_lines"."qty" > 0 and "dispatch_lines"."qty_picked" >= 0 and "dispatch_lines"."qty_picked" <= "dispatch_lines"."qty"),
	CONSTRAINT "dispatch_lines_value_check" CHECK ("dispatch_lines"."value" is null or "dispatch_lines"."value" >= 0)
);
--> statement-breakpoint
CREATE TABLE "dispatch_packages" (
	"id" uuid PRIMARY KEY NOT NULL,
	"entity_id" smallint NOT NULL,
	"dispatch_id" uuid NOT NULL,
	"package_no" integer NOT NULL,
	"weight_kg" numeric(9, 2),
	"lines" jsonb NOT NULL,
	"created_by" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "dispatch_packages_no_unique" UNIQUE("dispatch_id","package_no"),
	CONSTRAINT "dispatch_packages_no_check" CHECK ("dispatch_packages"."package_no" between 1 and 999),
	CONSTRAINT "dispatch_packages_weight_check" CHECK ("dispatch_packages"."weight_kg" is null or "dispatch_packages"."weight_kg" > 0),
	CONSTRAINT "dispatch_packages_lines_check" CHECK (jsonb_typeof("dispatch_packages"."lines") = 'array' and jsonb_array_length("dispatch_packages"."lines") >= 1)
);
--> statement-breakpoint
CREATE TABLE "dispatch_picks" (
	"id" uuid PRIMARY KEY NOT NULL,
	"entity_id" smallint NOT NULL,
	"dispatch_id" uuid NOT NULL,
	"dispatch_line_id" uuid NOT NULL,
	"reservation_id" uuid,
	"item_id" uuid NOT NULL,
	"from_bin_id" uuid NOT NULL,
	"serial_id" uuid,
	"qty" numeric(12, 3) NOT NULL,
	"movement_id" uuid NOT NULL,
	"put_back_movement_id" uuid,
	"created_by" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "dispatch_picks_movement_unique" UNIQUE("movement_id"),
	CONSTRAINT "dispatch_picks_qty_check" CHECK ("dispatch_picks"."qty" > 0 and ("dispatch_picks"."serial_id" is null or "dispatch_picks"."qty" = 1))
);
--> statement-breakpoint
CREATE TABLE "dispatch_serials" (
	"id" uuid PRIMARY KEY NOT NULL,
	"entity_id" smallint NOT NULL,
	"dispatch_id" uuid NOT NULL,
	"dispatch_line_id" uuid NOT NULL,
	"serial_id" uuid NOT NULL,
	"created_by" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "dispatch_serials_serial_unique" UNIQUE("dispatch_id","serial_id")
);
--> statement-breakpoint
CREATE TABLE "dispatches" (
	"id" uuid PRIMARY KEY NOT NULL,
	"entity_id" smallint NOT NULL,
	"dispatch_no" integer NOT NULL,
	"kind" text NOT NULL,
	"sales_order_id" uuid,
	"from_warehouse_id" uuid NOT NULL,
	"to_warehouse_id" uuid,
	"state" text DEFAULT 'draft' NOT NULL,
	"state_changed_at" timestamp with time zone DEFAULT now() NOT NULL,
	"vehicle_no" text,
	"driver_name" text,
	"driver_phone" text,
	"consignment_value" numeric(14, 2),
	"departed_at" timestamp with time zone,
	"delivered_at" timestamp with time zone,
	"arrival_photo_file_id" uuid,
	"cancel_reason" text,
	"eway_alert_bill_id" uuid,
	"eway_alert_stage" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" uuid NOT NULL,
	"updated_by" uuid,
	CONSTRAINT "dispatches_entity_no_unique" UNIQUE("entity_id","dispatch_no"),
	CONSTRAINT "dispatches_id_entity_unique" UNIQUE("id","entity_id"),
	CONSTRAINT "dispatches_no_check" CHECK ("dispatches"."dispatch_no" >= 1),
	CONSTRAINT "dispatches_kind_check" CHECK ("dispatches"."kind" in ('delivery', 'collect', 'transfer')),
	CONSTRAINT "dispatches_state_check" CHECK ("dispatches"."state" in ('draft', 'ready', 'in_transit', 'delivered', 'cancelled')),
	CONSTRAINT "dispatches_transfer_check" CHECK (("dispatches"."kind" = 'transfer') = ("dispatches"."sales_order_id" is null)
          and ("dispatches"."kind" = 'transfer') = ("dispatches"."to_warehouse_id" is not null)
          and "dispatches"."to_warehouse_id" is distinct from "dispatches"."from_warehouse_id"),
	CONSTRAINT "dispatches_value_check" CHECK (("dispatches"."state" in ('ready', 'in_transit', 'delivered')) = ("dispatches"."consignment_value" is not null)
          and ("dispatches"."consignment_value" is null or "dispatches"."consignment_value" >= 0)),
	CONSTRAINT "dispatches_departed_check" CHECK (("dispatches"."state" in ('in_transit', 'delivered')) = ("dispatches"."departed_at" is not null)),
	CONSTRAINT "dispatches_delivered_check" CHECK (("dispatches"."state" = 'delivered') = ("dispatches"."delivered_at" is not null)
          and ("dispatches"."state" = 'delivered') = ("dispatches"."arrival_photo_file_id" is not null)),
	CONSTRAINT "dispatches_cancel_check" CHECK (("dispatches"."state" = 'cancelled') = ("dispatches"."cancel_reason" is not null)
          and ("dispatches"."cancel_reason" is null or char_length(btrim("dispatches"."cancel_reason")) between 3 and 300)),
	CONSTRAINT "dispatches_vehicle_check" CHECK (("dispatches"."vehicle_no" is null or "dispatches"."vehicle_no" ~ '^[A-Z0-9]{4,12}$')
          and ("dispatches"."driver_name" is null or char_length(btrim("dispatches"."driver_name")) between 1 and 120)
          and ("dispatches"."driver_phone" is null or "dispatches"."driver_phone" ~ '^\+91[6-9][0-9]{9}$')),
	CONSTRAINT "dispatches_eway_alert_check" CHECK (("dispatches"."eway_alert_stage" is null or "dispatches"."eway_alert_stage" in ('lapsing', 'lapsed'))
          and ("dispatches"."eway_alert_stage" is null) = ("dispatches"."eway_alert_bill_id" is null))
);
--> statement-breakpoint
CREATE TABLE "eway_bills" (
	"id" uuid PRIMARY KEY NOT NULL,
	"entity_id" smallint NOT NULL,
	"dispatch_id" uuid NOT NULL,
	"ewb_no" text NOT NULL,
	"valid_from" timestamp with time zone NOT NULL,
	"valid_until" timestamp with time zone NOT NULL,
	"vehicle_no" text,
	"linked_ref_type" text NOT NULL,
	"linked_ref" text NOT NULL,
	"recorded_by" uuid NOT NULL,
	"recorded_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "eway_bills_no_check" CHECK ("eway_bills"."ewb_no" ~ '^[0-9]{12}$'),
	CONSTRAINT "eway_bills_validity_check" CHECK ("eway_bills"."valid_until" > "eway_bills"."valid_from"),
	CONSTRAINT "eway_bills_vehicle_check" CHECK ("eway_bills"."vehicle_no" is null or "eway_bills"."vehicle_no" ~ '^[A-Z0-9]{4,12}$'),
	CONSTRAINT "eway_bills_ref_type_check" CHECK ("eway_bills"."linked_ref_type" in ('invoice', 'challan')),
	CONSTRAINT "eway_bills_ref_check" CHECK (char_length(btrim("eway_bills"."linked_ref")) between 1 and 60)
);
--> statement-breakpoint
ALTER TABLE "files" DROP CONSTRAINT "files_purpose_check";--> statement-breakpoint
ALTER TABLE "delivery_challans" ADD CONSTRAINT "delivery_challans_entity_id_entities_id_fk" FOREIGN KEY ("entity_id") REFERENCES "public"."entities"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "delivery_challans" ADD CONSTRAINT "delivery_challans_created_by_principals_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."principals"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "delivery_challans" ADD CONSTRAINT "delivery_challans_dispatch_fk" FOREIGN KEY ("dispatch_id","entity_id") REFERENCES "public"."dispatches"("id","entity_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "delivery_challans" ADD CONSTRAINT "delivery_challans_pdf_fk" FOREIGN KEY ("pdf_file_id","entity_id") REFERENCES "public"."files"("id","entity_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "dispatch_lines" ADD CONSTRAINT "dispatch_lines_entity_id_entities_id_fk" FOREIGN KEY ("entity_id") REFERENCES "public"."entities"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "dispatch_lines" ADD CONSTRAINT "dispatch_lines_sales_order_line_id_sales_order_lines_id_fk" FOREIGN KEY ("sales_order_line_id") REFERENCES "public"."sales_order_lines"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "dispatch_lines" ADD CONSTRAINT "dispatch_lines_item_id_items_id_fk" FOREIGN KEY ("item_id") REFERENCES "public"."items"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "dispatch_lines" ADD CONSTRAINT "dispatch_lines_created_by_principals_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."principals"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "dispatch_lines" ADD CONSTRAINT "dispatch_lines_dispatch_fk" FOREIGN KEY ("dispatch_id","entity_id") REFERENCES "public"."dispatches"("id","entity_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "dispatch_packages" ADD CONSTRAINT "dispatch_packages_entity_id_entities_id_fk" FOREIGN KEY ("entity_id") REFERENCES "public"."entities"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "dispatch_packages" ADD CONSTRAINT "dispatch_packages_created_by_principals_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."principals"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "dispatch_packages" ADD CONSTRAINT "dispatch_packages_dispatch_fk" FOREIGN KEY ("dispatch_id","entity_id") REFERENCES "public"."dispatches"("id","entity_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "dispatch_picks" ADD CONSTRAINT "dispatch_picks_entity_id_entities_id_fk" FOREIGN KEY ("entity_id") REFERENCES "public"."entities"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "dispatch_picks" ADD CONSTRAINT "dispatch_picks_reservation_id_reservations_id_fk" FOREIGN KEY ("reservation_id") REFERENCES "public"."reservations"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "dispatch_picks" ADD CONSTRAINT "dispatch_picks_item_id_items_id_fk" FOREIGN KEY ("item_id") REFERENCES "public"."items"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "dispatch_picks" ADD CONSTRAINT "dispatch_picks_from_bin_id_bins_id_fk" FOREIGN KEY ("from_bin_id") REFERENCES "public"."bins"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "dispatch_picks" ADD CONSTRAINT "dispatch_picks_serial_id_serials_id_fk" FOREIGN KEY ("serial_id") REFERENCES "public"."serials"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "dispatch_picks" ADD CONSTRAINT "dispatch_picks_movement_id_stock_movements_id_fk" FOREIGN KEY ("movement_id") REFERENCES "public"."stock_movements"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "dispatch_picks" ADD CONSTRAINT "dispatch_picks_put_back_movement_id_stock_movements_id_fk" FOREIGN KEY ("put_back_movement_id") REFERENCES "public"."stock_movements"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "dispatch_picks" ADD CONSTRAINT "dispatch_picks_created_by_principals_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."principals"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "dispatch_picks" ADD CONSTRAINT "dispatch_picks_dispatch_fk" FOREIGN KEY ("dispatch_id","entity_id") REFERENCES "public"."dispatches"("id","entity_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "dispatch_picks" ADD CONSTRAINT "dispatch_picks_line_fk" FOREIGN KEY ("dispatch_line_id","dispatch_id") REFERENCES "public"."dispatch_lines"("id","dispatch_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "dispatch_serials" ADD CONSTRAINT "dispatch_serials_entity_id_entities_id_fk" FOREIGN KEY ("entity_id") REFERENCES "public"."entities"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "dispatch_serials" ADD CONSTRAINT "dispatch_serials_serial_id_serials_id_fk" FOREIGN KEY ("serial_id") REFERENCES "public"."serials"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "dispatch_serials" ADD CONSTRAINT "dispatch_serials_created_by_principals_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."principals"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "dispatch_serials" ADD CONSTRAINT "dispatch_serials_dispatch_fk" FOREIGN KEY ("dispatch_id","entity_id") REFERENCES "public"."dispatches"("id","entity_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "dispatch_serials" ADD CONSTRAINT "dispatch_serials_line_fk" FOREIGN KEY ("dispatch_line_id","dispatch_id") REFERENCES "public"."dispatch_lines"("id","dispatch_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "dispatches" ADD CONSTRAINT "dispatches_entity_id_entities_id_fk" FOREIGN KEY ("entity_id") REFERENCES "public"."entities"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "dispatches" ADD CONSTRAINT "dispatches_from_warehouse_id_warehouses_id_fk" FOREIGN KEY ("from_warehouse_id") REFERENCES "public"."warehouses"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "dispatches" ADD CONSTRAINT "dispatches_to_warehouse_id_warehouses_id_fk" FOREIGN KEY ("to_warehouse_id") REFERENCES "public"."warehouses"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "dispatches" ADD CONSTRAINT "dispatches_created_by_principals_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."principals"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "dispatches" ADD CONSTRAINT "dispatches_updated_by_principals_id_fk" FOREIGN KEY ("updated_by") REFERENCES "public"."principals"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "dispatches" ADD CONSTRAINT "dispatches_order_fk" FOREIGN KEY ("sales_order_id","entity_id") REFERENCES "public"."sales_orders"("id","entity_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "dispatches" ADD CONSTRAINT "dispatches_arrival_photo_fk" FOREIGN KEY ("arrival_photo_file_id","entity_id") REFERENCES "public"."files"("id","entity_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "eway_bills" ADD CONSTRAINT "eway_bills_entity_id_entities_id_fk" FOREIGN KEY ("entity_id") REFERENCES "public"."entities"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "eway_bills" ADD CONSTRAINT "eway_bills_recorded_by_principals_id_fk" FOREIGN KEY ("recorded_by") REFERENCES "public"."principals"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "eway_bills" ADD CONSTRAINT "eway_bills_dispatch_fk" FOREIGN KEY ("dispatch_id","entity_id") REFERENCES "public"."dispatches"("id","entity_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "delivery_challans_pdf_idx" ON "delivery_challans" USING btree ("pdf_file_id");--> statement-breakpoint
CREATE INDEX "dispatch_lines_order_line_idx" ON "dispatch_lines" USING btree ("sales_order_line_id");--> statement-breakpoint
CREATE INDEX "dispatch_lines_item_idx" ON "dispatch_lines" USING btree ("item_id");--> statement-breakpoint
CREATE INDEX "dispatch_picks_dispatch_idx" ON "dispatch_picks" USING btree ("dispatch_id");--> statement-breakpoint
CREATE INDEX "dispatch_picks_line_idx" ON "dispatch_picks" USING btree ("dispatch_line_id");--> statement-breakpoint
CREATE INDEX "dispatch_picks_reservation_idx" ON "dispatch_picks" USING btree ("reservation_id");--> statement-breakpoint
CREATE INDEX "dispatch_picks_serial_idx" ON "dispatch_picks" USING btree ("serial_id");--> statement-breakpoint
CREATE INDEX "dispatch_picks_from_bin_idx" ON "dispatch_picks" USING btree ("from_bin_id");--> statement-breakpoint
CREATE INDEX "dispatch_picks_item_idx" ON "dispatch_picks" USING btree ("item_id");--> statement-breakpoint
CREATE INDEX "dispatch_picks_put_back_idx" ON "dispatch_picks" USING btree ("put_back_movement_id");--> statement-breakpoint
CREATE INDEX "dispatch_serials_line_idx" ON "dispatch_serials" USING btree ("dispatch_line_id");--> statement-breakpoint
CREATE INDEX "dispatch_serials_serial_idx" ON "dispatch_serials" USING btree ("serial_id");--> statement-breakpoint
CREATE INDEX "dispatches_entity_state_idx" ON "dispatches" USING btree ("entity_id","state","created_at" DESC NULLS LAST,"id");--> statement-breakpoint
CREATE INDEX "dispatches_order_idx" ON "dispatches" USING btree ("sales_order_id");--> statement-breakpoint
CREATE INDEX "dispatches_from_hub_idx" ON "dispatches" USING btree ("from_warehouse_id");--> statement-breakpoint
CREATE INDEX "dispatches_to_hub_idx" ON "dispatches" USING btree ("to_warehouse_id");--> statement-breakpoint
CREATE INDEX "dispatches_arrival_photo_idx" ON "dispatches" USING btree ("arrival_photo_file_id");--> statement-breakpoint
CREATE INDEX "dispatches_in_transit_idx" ON "dispatches" USING btree ("entity_id","departed_at") WHERE "dispatches"."state" = 'in_transit';--> statement-breakpoint
CREATE INDEX "eway_bills_dispatch_idx" ON "eway_bills" USING btree ("dispatch_id","recorded_at" DESC NULLS LAST,"id" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "eway_bills_recorded_by_idx" ON "eway_bills" USING btree ("recorded_by");--> statement-breakpoint
ALTER TABLE "files" ADD CONSTRAINT "files_purpose_check" CHECK ("files"."purpose" in ('job_photo', 'survey_photo', 'qc_photo', 'receipt', 'signature', 'selfie', 'customer_document', 'import', 'quote_pdf', 'signed_quote', 'entity_logo', 'letterhead', 'print_proof', 'knowledge', 'consent_evidence', 'call_recording', 'whatsapp_media', 'call_transcript', 'vendor_quote', 'label_sheet', 'proforma_pdf', 'purchase_order_pdf', 'arrival_photo', 'challan_pdf')) NOT VALID;