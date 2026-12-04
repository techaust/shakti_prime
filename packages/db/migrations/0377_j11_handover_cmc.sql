CREATE TABLE "cmc_register" (
	"id" uuid PRIMARY KEY NOT NULL,
	"entity_id" smallint NOT NULL,
	"project_id" uuid NOT NULL,
	"starts_on" date NOT NULL,
	"ends_on" date NOT NULL,
	"term_years" smallint NOT NULL,
	"state" text DEFAULT 'active' NOT NULL,
	"state_changed_at" timestamp with time zone DEFAULT now() NOT NULL,
	"renewed_from_id" uuid,
	"reminded_year" smallint DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" uuid NOT NULL,
	"updated_by" uuid,
	CONSTRAINT "cmc_register_id_entity_unique" UNIQUE("id","entity_id"),
	CONSTRAINT "cmc_register_renewed_from_unique" UNIQUE("renewed_from_id"),
	CONSTRAINT "cmc_register_state_check" CHECK ("cmc_register"."state" in ('active', 'due', 'expired', 'renewed')),
	CONSTRAINT "cmc_register_term_years_check" CHECK ("cmc_register"."term_years" between 1 and 10),
	CONSTRAINT "cmc_register_dates_check" CHECK ("cmc_register"."ends_on" >= "cmc_register"."starts_on"),
	CONSTRAINT "cmc_register_reminded_year_check" CHECK ("cmc_register"."reminded_year" between 0 and "cmc_register"."term_years")
);
--> statement-breakpoint
CREATE TABLE "project_handovers" (
	"id" uuid PRIMARY KEY NOT NULL,
	"entity_id" smallint NOT NULL,
	"project_id" uuid NOT NULL,
	"handed_over_at" timestamp with time zone NOT NULL,
	"handed_over_by" uuid NOT NULL,
	"warranty_basis" text NOT NULL,
	"serials_registered" integer NOT NULL,
	"kit_requested_at" timestamp with time zone NOT NULL,
	"kit_file_id" uuid,
	"kit_ready_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "project_handovers_project_unique" UNIQUE("project_id"),
	CONSTRAINT "project_handovers_id_entity_unique" UNIQUE("id","entity_id"),
	CONSTRAINT "project_handovers_warranty_basis_check" CHECK ("project_handovers"."warranty_basis" in ('handover', 'delivery')),
	CONSTRAINT "project_handovers_serials_registered_check" CHECK ("project_handovers"."serials_registered" >= 0),
	CONSTRAINT "project_handovers_kit_check" CHECK (("project_handovers"."kit_file_id" is null) = ("project_handovers"."kit_ready_at" is null))
);
--> statement-breakpoint
ALTER TABLE "files" DROP CONSTRAINT "files_purpose_check";--> statement-breakpoint
ALTER TABLE "serials" ADD COLUMN "warranty_starts_on" date;--> statement-breakpoint
ALTER TABLE "cmc_register" ADD CONSTRAINT "cmc_register_entity_id_entities_id_fk" FOREIGN KEY ("entity_id") REFERENCES "public"."entities"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cmc_register" ADD CONSTRAINT "cmc_register_created_by_principals_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."principals"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cmc_register" ADD CONSTRAINT "cmc_register_updated_by_principals_id_fk" FOREIGN KEY ("updated_by") REFERENCES "public"."principals"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cmc_register" ADD CONSTRAINT "cmc_register_project_fk" FOREIGN KEY ("project_id","entity_id") REFERENCES "public"."projects"("id","entity_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cmc_register" ADD CONSTRAINT "cmc_register_renewed_from_fk" FOREIGN KEY ("renewed_from_id","entity_id") REFERENCES "public"."cmc_register"("id","entity_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "project_handovers" ADD CONSTRAINT "project_handovers_entity_id_entities_id_fk" FOREIGN KEY ("entity_id") REFERENCES "public"."entities"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "project_handovers" ADD CONSTRAINT "project_handovers_handed_over_by_principals_id_fk" FOREIGN KEY ("handed_over_by") REFERENCES "public"."principals"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "project_handovers" ADD CONSTRAINT "project_handovers_project_fk" FOREIGN KEY ("project_id","entity_id") REFERENCES "public"."projects"("id","entity_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "project_handovers" ADD CONSTRAINT "project_handovers_kit_file_fk" FOREIGN KEY ("kit_file_id","entity_id") REFERENCES "public"."files"("id","entity_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "cmc_register_project_live_unique" ON "cmc_register" USING btree ("project_id") WHERE "cmc_register"."state" in ('active', 'due');--> statement-breakpoint
CREATE INDEX "cmc_register_entity_state_ends_idx" ON "cmc_register" USING btree ("entity_id","state","ends_on","id");--> statement-breakpoint
CREATE INDEX "cmc_register_project_idx" ON "cmc_register" USING btree ("project_id");--> statement-breakpoint
CREATE INDEX "project_handovers_kit_file_idx" ON "project_handovers" USING btree ("kit_file_id") WHERE "project_handovers"."kit_file_id" is not null;--> statement-breakpoint
CREATE INDEX "project_handovers_handed_over_by_idx" ON "project_handovers" USING btree ("handed_over_by");--> statement-breakpoint
ALTER TABLE "files" ADD CONSTRAINT "files_purpose_check" CHECK ("files"."purpose" in ('job_photo', 'survey_photo', 'qc_photo', 'receipt', 'signature', 'selfie', 'customer_document', 'import', 'quote_pdf', 'signed_quote', 'entity_logo', 'letterhead', 'print_proof', 'knowledge', 'consent_evidence', 'call_recording', 'whatsapp_media', 'call_transcript', 'vendor_quote', 'label_sheet', 'proforma_pdf', 'purchase_order_pdf', 'arrival_photo', 'challan_pdf', 'attendance_selfie', 'expense_receipt', 'discom_pack_pdf', 'privacy_export', 'role_guide', 'handover_kit_pdf')) NOT VALID;--> statement-breakpoint
ALTER TABLE "serials" ADD CONSTRAINT "serials_warranty_dates_check" CHECK ("serials"."warranty_starts_on" is null or "serials"."warranty_until" is null or "serials"."warranty_starts_on" <= "serials"."warranty_until") NOT VALID;