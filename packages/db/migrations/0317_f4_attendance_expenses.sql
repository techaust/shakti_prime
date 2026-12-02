CREATE TABLE "attendance_events" (
	"id" uuid PRIMARY KEY NOT NULL,
	"entity_id" smallint NOT NULL,
	"employee_id" uuid NOT NULL,
	"type" text NOT NULL,
	"occurred_at" timestamp with time zone NOT NULL,
	"lat" numeric(9, 6) NOT NULL,
	"lng" numeric(9, 6) NOT NULL,
	"accuracy_m" integer NOT NULL,
	"attendance_site_id" uuid,
	"project_id" uuid,
	"customer_site_id" uuid,
	"distance_m" integer,
	"within_geofence" boolean NOT NULL,
	"needs_review" boolean NOT NULL,
	"selfie_file_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" uuid NOT NULL,
	CONSTRAINT "attendance_events_type_check" CHECK ("attendance_events"."type" in ('office_in', 'office_out', 'site_in', 'site_out')),
	CONSTRAINT "attendance_events_lat_check" CHECK ("attendance_events"."lat" between -90 and 90),
	CONSTRAINT "attendance_events_lng_check" CHECK ("attendance_events"."lng" between -180 and 180),
	CONSTRAINT "attendance_events_accuracy_check" CHECK ("attendance_events"."accuracy_m" between 0 and 10000),
	CONSTRAINT "attendance_events_distance_check" CHECK ("attendance_events"."distance_m" is null or "attendance_events"."distance_m" >= 0),
	CONSTRAINT "attendance_events_place_check" CHECK (case when "attendance_events"."type" in ('site_in', 'site_out')
               then "attendance_events"."project_id" is not null and "attendance_events"."customer_site_id" is not null
                    and "attendance_events"."attendance_site_id" is null
               else "attendance_events"."project_id" is null and "attendance_events"."customer_site_id" is null end),
	CONSTRAINT "attendance_events_review_check" CHECK ((not "attendance_events"."within_geofence" or "attendance_events"."distance_m" is not null)
          and ("attendance_events"."within_geofence" or "attendance_events"."needs_review"))
);
--> statement-breakpoint
CREATE TABLE "attendance_sites" (
	"id" uuid PRIMARY KEY NOT NULL,
	"entity_id" smallint NOT NULL,
	"name" text NOT NULL,
	"kind" text NOT NULL,
	"lat" numeric(9, 6) NOT NULL,
	"lng" numeric(9, 6) NOT NULL,
	"radius_m" integer NOT NULL,
	"archived_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" uuid NOT NULL,
	"updated_by" uuid,
	CONSTRAINT "attendance_sites_id_entity_unique" UNIQUE("id","entity_id"),
	CONSTRAINT "attendance_sites_name_check" CHECK (char_length("attendance_sites"."name") between 1 and 120),
	CONSTRAINT "attendance_sites_kind_check" CHECK ("attendance_sites"."kind" in ('office', 'hub')),
	CONSTRAINT "attendance_sites_lat_check" CHECK ("attendance_sites"."lat" between -90 and 90),
	CONSTRAINT "attendance_sites_lng_check" CHECK ("attendance_sites"."lng" between -180 and 180),
	CONSTRAINT "attendance_sites_radius_check" CHECK ("attendance_sites"."radius_m" between 10 and 5000)
);
--> statement-breakpoint
CREATE TABLE "expense_claims" (
	"id" uuid PRIMARY KEY NOT NULL,
	"entity_id" smallint NOT NULL,
	"employee_id" uuid NOT NULL,
	"state" text DEFAULT 'draft' NOT NULL,
	"total" numeric(14, 2) DEFAULT '0' NOT NULL,
	"submitted_at" timestamp with time zone,
	"manager_approved_by" uuid,
	"approved_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" uuid NOT NULL,
	"updated_by" uuid,
	CONSTRAINT "expense_claims_id_entity_unique" UNIQUE("id","entity_id"),
	CONSTRAINT "expense_claims_state_check" CHECK ("expense_claims"."state" in ('draft', 'submitted', 'manager_approved', 'approved', 'rejected', 'reimbursed')),
	CONSTRAINT "expense_claims_total_check" CHECK ("expense_claims"."total" >= 0),
	CONSTRAINT "expense_claims_submitted_check" CHECK (("expense_claims"."state" = 'draft') = ("expense_claims"."submitted_at" is null))
);
--> statement-breakpoint
CREATE TABLE "expense_lines" (
	"id" uuid PRIMARY KEY NOT NULL,
	"entity_id" smallint NOT NULL,
	"claim_id" uuid NOT NULL,
	"category" text NOT NULL,
	"spent_on" date NOT NULL,
	"amount" numeric(14, 2) NOT NULL,
	"description" text NOT NULL,
	"receipt_file_id" uuid,
	"project_id" uuid,
	"over_limit" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" uuid NOT NULL,
	"updated_by" uuid,
	CONSTRAINT "expense_lines_category_check" CHECK ("expense_lines"."category" in ('travel', 'fuel', 'food', 'site_purchase')),
	CONSTRAINT "expense_lines_amount_check" CHECK ("expense_lines"."amount" > 0),
	CONSTRAINT "expense_lines_description_check" CHECK (char_length("expense_lines"."description") between 2 and 200)
);
--> statement-breakpoint
ALTER TABLE "files" DROP CONSTRAINT "files_purpose_check";--> statement-breakpoint
ALTER TABLE "attendance_events" ADD CONSTRAINT "attendance_events_entity_id_entities_id_fk" FOREIGN KEY ("entity_id") REFERENCES "public"."entities"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "attendance_events" ADD CONSTRAINT "attendance_events_customer_site_id_customer_sites_id_fk" FOREIGN KEY ("customer_site_id") REFERENCES "public"."customer_sites"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "attendance_events" ADD CONSTRAINT "attendance_events_created_by_principals_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."principals"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "attendance_events" ADD CONSTRAINT "attendance_events_employee_fk" FOREIGN KEY ("employee_id","entity_id") REFERENCES "public"."employees"("id","entity_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "attendance_events" ADD CONSTRAINT "attendance_events_site_fk" FOREIGN KEY ("attendance_site_id","entity_id") REFERENCES "public"."attendance_sites"("id","entity_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "attendance_events" ADD CONSTRAINT "attendance_events_project_fk" FOREIGN KEY ("project_id","entity_id") REFERENCES "public"."projects"("id","entity_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "attendance_events" ADD CONSTRAINT "attendance_events_selfie_fk" FOREIGN KEY ("selfie_file_id","entity_id") REFERENCES "public"."files"("id","entity_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "attendance_sites" ADD CONSTRAINT "attendance_sites_entity_id_entities_id_fk" FOREIGN KEY ("entity_id") REFERENCES "public"."entities"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "attendance_sites" ADD CONSTRAINT "attendance_sites_created_by_principals_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."principals"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "attendance_sites" ADD CONSTRAINT "attendance_sites_updated_by_principals_id_fk" FOREIGN KEY ("updated_by") REFERENCES "public"."principals"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "expense_claims" ADD CONSTRAINT "expense_claims_entity_id_entities_id_fk" FOREIGN KEY ("entity_id") REFERENCES "public"."entities"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "expense_claims" ADD CONSTRAINT "expense_claims_manager_approved_by_principals_id_fk" FOREIGN KEY ("manager_approved_by") REFERENCES "public"."principals"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "expense_claims" ADD CONSTRAINT "expense_claims_approved_by_principals_id_fk" FOREIGN KEY ("approved_by") REFERENCES "public"."principals"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "expense_claims" ADD CONSTRAINT "expense_claims_created_by_principals_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."principals"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "expense_claims" ADD CONSTRAINT "expense_claims_updated_by_principals_id_fk" FOREIGN KEY ("updated_by") REFERENCES "public"."principals"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "expense_claims" ADD CONSTRAINT "expense_claims_employee_fk" FOREIGN KEY ("employee_id","entity_id") REFERENCES "public"."employees"("id","entity_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "expense_lines" ADD CONSTRAINT "expense_lines_entity_id_entities_id_fk" FOREIGN KEY ("entity_id") REFERENCES "public"."entities"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "expense_lines" ADD CONSTRAINT "expense_lines_created_by_principals_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."principals"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "expense_lines" ADD CONSTRAINT "expense_lines_updated_by_principals_id_fk" FOREIGN KEY ("updated_by") REFERENCES "public"."principals"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "expense_lines" ADD CONSTRAINT "expense_lines_claim_fk" FOREIGN KEY ("claim_id","entity_id") REFERENCES "public"."expense_claims"("id","entity_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "expense_lines" ADD CONSTRAINT "expense_lines_receipt_fk" FOREIGN KEY ("receipt_file_id","entity_id") REFERENCES "public"."files"("id","entity_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "expense_lines" ADD CONSTRAINT "expense_lines_project_fk" FOREIGN KEY ("project_id","entity_id") REFERENCES "public"."projects"("id","entity_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "attendance_events_selfie_unique" ON "attendance_events" USING btree ("selfie_file_id");--> statement-breakpoint
CREATE INDEX "attendance_events_employee_idx" ON "attendance_events" USING btree ("employee_id","occurred_at" DESC NULLS LAST,"id");--> statement-breakpoint
CREATE INDEX "attendance_events_site_idx" ON "attendance_events" USING btree ("attendance_site_id");--> statement-breakpoint
CREATE INDEX "attendance_events_project_idx" ON "attendance_events" USING btree ("project_id");--> statement-breakpoint
CREATE INDEX "attendance_events_customer_site_idx" ON "attendance_events" USING btree ("customer_site_id");--> statement-breakpoint
CREATE UNIQUE INDEX "attendance_sites_entity_name_unique" ON "attendance_sites" USING btree ("entity_id",lower("name")) WHERE "attendance_sites"."archived_at" is null;--> statement-breakpoint
CREATE INDEX "expense_claims_employee_idx" ON "expense_claims" USING btree ("employee_id","created_at" DESC NULLS LAST,"id");--> statement-breakpoint
CREATE INDEX "expense_claims_manager_idx" ON "expense_claims" USING btree ("manager_approved_by");--> statement-breakpoint
CREATE INDEX "expense_claims_approver_idx" ON "expense_claims" USING btree ("approved_by");--> statement-breakpoint
CREATE UNIQUE INDEX "expense_lines_receipt_unique" ON "expense_lines" USING btree ("receipt_file_id");--> statement-breakpoint
CREATE INDEX "expense_lines_claim_idx" ON "expense_lines" USING btree ("claim_id","spent_on","id");--> statement-breakpoint
CREATE INDEX "expense_lines_project_idx" ON "expense_lines" USING btree ("project_id");--> statement-breakpoint
CREATE INDEX "files_attendance_selfie_kept_idx" ON "files" USING btree ("created_at") WHERE "files"."purpose" = 'attendance_selfie' and "files"."deleted_at" is null;--> statement-breakpoint
ALTER TABLE "files" ADD CONSTRAINT "files_purpose_check" CHECK ("files"."purpose" in ('job_photo', 'survey_photo', 'qc_photo', 'receipt', 'signature', 'selfie', 'customer_document', 'import', 'quote_pdf', 'signed_quote', 'entity_logo', 'letterhead', 'print_proof', 'knowledge', 'consent_evidence', 'call_recording', 'whatsapp_media', 'call_transcript', 'vendor_quote', 'label_sheet', 'proforma_pdf', 'purchase_order_pdf', 'arrival_photo', 'challan_pdf', 'attendance_selfie', 'expense_receipt')) NOT VALID;