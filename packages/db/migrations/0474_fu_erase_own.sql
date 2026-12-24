CREATE TABLE "privacy_request_items" (
	"id" uuid PRIMARY KEY NOT NULL,
	"entity_id" smallint NOT NULL,
	"request_id" uuid NOT NULL,
	"kind" text NOT NULL,
	"record_id" uuid NOT NULL,
	"choice" text,
	"said" text,
	"order_id" uuid,
	"done_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" uuid NOT NULL,
	"updated_by" uuid,
	CONSTRAINT "privacy_request_items_record_unique" UNIQUE("request_id","kind","record_id"),
	CONSTRAINT "privacy_request_items_kind_check" CHECK ("privacy_request_items"."kind" in ('customer', 'lead', 'site', 'note', 'task', 'document', 'upload', 'chat', 'call', 'enquiry_note', 'quote')),
	CONSTRAINT "privacy_request_items_choice_check" CHECK ("privacy_request_items"."choice" in ('erase', 'keep')),
	CONSTRAINT "privacy_request_items_why_check" CHECK (("privacy_request_items"."choice" is not null or "privacy_request_items"."order_id" is not null)
          and ("privacy_request_items"."done_at" is null or "privacy_request_items"."order_id" is not null))
);
--> statement-breakpoint
ALTER TABLE "privacy_request_items" ADD CONSTRAINT "privacy_request_items_entity_id_entities_id_fk" FOREIGN KEY ("entity_id") REFERENCES "public"."entities"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "privacy_request_items" ADD CONSTRAINT "privacy_request_items_order_id_sales_orders_id_fk" FOREIGN KEY ("order_id") REFERENCES "public"."sales_orders"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "privacy_request_items" ADD CONSTRAINT "privacy_request_items_created_by_principals_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."principals"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "privacy_request_items" ADD CONSTRAINT "privacy_request_items_updated_by_principals_id_fk" FOREIGN KEY ("updated_by") REFERENCES "public"."principals"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "privacy_request_items" ADD CONSTRAINT "privacy_request_items_request_fk" FOREIGN KEY ("request_id","entity_id") REFERENCES "public"."privacy_requests"("id","entity_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "privacy_request_items_order_idx" ON "privacy_request_items" USING btree ("order_id") WHERE "privacy_request_items"."order_id" is not null;