CREATE TABLE "discom_packs" (
	"id" uuid PRIMARY KEY NOT NULL,
	"entity_id" smallint NOT NULL,
	"project_id" uuid NOT NULL,
	"gate_id" uuid NOT NULL,
	"gate" text NOT NULL,
	"reason" text NOT NULL,
	"state" text DEFAULT 'preparing' NOT NULL,
	"file_id" uuid,
	"requested_by" uuid NOT NULL,
	"requested_at" timestamp with time zone DEFAULT now() NOT NULL,
	"ready_at" timestamp with time zone,
	CONSTRAINT "discom_packs_gate_check" CHECK ("discom_packs"."gate" in ('portal_registration', 'feasibility', 'net_metering')),
	CONSTRAINT "discom_packs_reason_check" CHECK ("discom_packs"."reason" in ('submitted', 'resubmitted', 'prepared')),
	CONSTRAINT "discom_packs_state_check" CHECK ("discom_packs"."state" in ('preparing', 'ready')),
	CONSTRAINT "discom_packs_ready_check" CHECK (("discom_packs"."state" = 'ready') = ("discom_packs"."file_id" is not null and "discom_packs"."ready_at" is not null))
);
--> statement-breakpoint
ALTER TABLE "files" DROP CONSTRAINT "files_purpose_check";--> statement-breakpoint
ALTER TABLE "subsidy_gates" ADD CONSTRAINT "subsidy_gates_id_project_entity_unique" UNIQUE("id","project_id","entity_id");--> statement-breakpoint
ALTER TABLE "discom_packs" ADD CONSTRAINT "discom_packs_entity_id_entities_id_fk" FOREIGN KEY ("entity_id") REFERENCES "public"."entities"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "discom_packs" ADD CONSTRAINT "discom_packs_requested_by_principals_id_fk" FOREIGN KEY ("requested_by") REFERENCES "public"."principals"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "discom_packs" ADD CONSTRAINT "discom_packs_gate_fk" FOREIGN KEY ("gate_id","project_id","entity_id") REFERENCES "public"."subsidy_gates"("id","project_id","entity_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "discom_packs" ADD CONSTRAINT "discom_packs_project_fk" FOREIGN KEY ("project_id","entity_id") REFERENCES "public"."projects"("id","entity_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "discom_packs" ADD CONSTRAINT "discom_packs_file_fk" FOREIGN KEY ("file_id","entity_id") REFERENCES "public"."files"("id","entity_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "discom_packs_project_gate_idx" ON "discom_packs" USING btree ("project_id","gate_id","requested_at" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "discom_packs_file_idx" ON "discom_packs" USING btree ("file_id");--> statement-breakpoint
ALTER TABLE "files" ADD CONSTRAINT "files_purpose_check" CHECK ("files"."purpose" in ('job_photo', 'survey_photo', 'qc_photo', 'receipt', 'signature', 'selfie', 'customer_document', 'import', 'quote_pdf', 'signed_quote', 'entity_logo', 'letterhead', 'print_proof', 'knowledge', 'consent_evidence', 'call_recording', 'whatsapp_media', 'call_transcript', 'vendor_quote', 'label_sheet', 'proforma_pdf', 'purchase_order_pdf', 'arrival_photo', 'challan_pdf', 'attendance_selfie', 'expense_receipt', 'discom_pack_pdf')) NOT VALID;