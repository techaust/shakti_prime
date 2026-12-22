CREATE TABLE "privacy_contacts" (
	"entity_id" smallint PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"email" text NOT NULL,
	"phone" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" uuid NOT NULL,
	"updated_by" uuid,
	CONSTRAINT "privacy_contacts_name_check" CHECK (char_length(btrim("privacy_contacts"."name")) between 2 and 120),
	CONSTRAINT "privacy_contacts_email_check" CHECK (char_length("privacy_contacts"."email") between 3 and 254 and "privacy_contacts"."email" ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
	CONSTRAINT "privacy_contacts_phone_check" CHECK ("privacy_contacts"."phone" ~ '^\+[1-9][0-9]{6,14}$')
);
--> statement-breakpoint
CREATE TABLE "privacy_incidents" (
	"id" uuid PRIMARY KEY NOT NULL,
	"entity_id" smallint NOT NULL,
	"detected_at" timestamp with time zone NOT NULL,
	"nature" text NOT NULL,
	"records_affected" integer NOT NULL,
	"board_due_at" timestamp with time zone NOT NULL,
	"people_due_at" timestamp with time zone NOT NULL,
	"board_notified_at" timestamp with time zone,
	"people_notified_at" timestamp with time zone,
	"steps_json" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"closed_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" uuid NOT NULL,
	"updated_by" uuid,
	CONSTRAINT "privacy_incidents_nature_check" CHECK (char_length(btrim("privacy_incidents"."nature")) between 3 and 2000),
	CONSTRAINT "privacy_incidents_records_check" CHECK ("privacy_incidents"."records_affected" between 0 and 1000000),
	CONSTRAINT "privacy_incidents_due_check" CHECK ("privacy_incidents"."board_due_at" >= "privacy_incidents"."detected_at" and "privacy_incidents"."people_due_at" >= "privacy_incidents"."detected_at"),
	CONSTRAINT "privacy_incidents_notified_check" CHECK (("privacy_incidents"."board_notified_at" is null or "privacy_incidents"."board_notified_at" >= "privacy_incidents"."detected_at")
          and ("privacy_incidents"."people_notified_at" is null or "privacy_incidents"."people_notified_at" >= "privacy_incidents"."detected_at")),
	CONSTRAINT "privacy_incidents_steps_check" CHECK (jsonb_typeof("privacy_incidents"."steps_json") = 'array' and jsonb_array_length("privacy_incidents"."steps_json") <= 200)
);
--> statement-breakpoint
CREATE TABLE "privacy_requests" (
	"id" uuid PRIMARY KEY NOT NULL,
	"entity_id" smallint NOT NULL,
	"kind" text NOT NULL,
	"subject_kind" text NOT NULL,
	"opportunity_id" uuid,
	"contact_id" uuid,
	"employee_id" uuid,
	"details" text NOT NULL,
	"received_on" date NOT NULL,
	"due_on" date NOT NULL,
	"state" text NOT NULL,
	"state_changed_at" timestamp with time zone DEFAULT now() NOT NULL,
	"handled_by" uuid,
	"answer" text,
	"refused_reason" text,
	"closed_at" timestamp with time zone,
	"export_requested_at" timestamp with time zone,
	"export_requested_file_id" uuid,
	"export_file_id" uuid,
	"export_expires_at" timestamp with time zone,
	"export_counts" jsonb,
	"erased_at" timestamp with time zone,
	"erasure_json" jsonb,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" uuid NOT NULL,
	"updated_by" uuid,
	CONSTRAINT "privacy_requests_id_entity_unique" UNIQUE("id","entity_id"),
	CONSTRAINT "privacy_requests_kind_check" CHECK ("privacy_requests"."kind" in ('access', 'correction', 'erasure', 'grievance', 'consent_withdrawal')),
	CONSTRAINT "privacy_requests_subject_kind_check" CHECK ("privacy_requests"."subject_kind" in ('lead', 'contact', 'employee')),
	CONSTRAINT "privacy_requests_subject_check" CHECK (("privacy_requests"."subject_kind" = 'lead') = ("privacy_requests"."opportunity_id" is not null)
          and ("privacy_requests"."subject_kind" = 'contact') = ("privacy_requests"."contact_id" is not null)
          and ("privacy_requests"."subject_kind" = 'employee') = ("privacy_requests"."employee_id" is not null)),
	CONSTRAINT "privacy_requests_state_check" CHECK ("privacy_requests"."state" in ('received', 'in_progress', 'answered', 'refused')),
	CONSTRAINT "privacy_requests_details_check" CHECK (char_length(btrim("privacy_requests"."details")) between 3 and 2000),
	CONSTRAINT "privacy_requests_due_check" CHECK ("privacy_requests"."due_on" >= "privacy_requests"."received_on"),
	CONSTRAINT "privacy_requests_answer_check" CHECK ("privacy_requests"."answer" is null or char_length(btrim("privacy_requests"."answer")) between 3 and 2000),
	CONSTRAINT "privacy_requests_refused_reason_check" CHECK ("privacy_requests"."refused_reason" is null or char_length(btrim("privacy_requests"."refused_reason")) between 3 and 500),
	CONSTRAINT "privacy_requests_steps_check" CHECK (("privacy_requests"."state" = 'received' or "privacy_requests"."handled_by" is not null)
          and (("privacy_requests"."state" = 'answered') = ("privacy_requests"."answer" is not null))
          and (("privacy_requests"."state" = 'refused') = ("privacy_requests"."refused_reason" is not null))
          and (("privacy_requests"."state" in ('answered', 'refused')) = ("privacy_requests"."closed_at" is not null))),
	CONSTRAINT "privacy_requests_export_check" CHECK (("privacy_requests"."kind" = 'access' or ("privacy_requests"."export_requested_at" is null and "privacy_requests"."export_file_id" is null))
          and (("privacy_requests"."export_requested_at" is null) = ("privacy_requests"."export_requested_file_id" is null))
          and (("privacy_requests"."export_file_id" is null) = ("privacy_requests"."export_expires_at" is null))
          and (("privacy_requests"."export_file_id" is null) = ("privacy_requests"."export_counts" is null))
          and ("privacy_requests"."export_file_id" is null or "privacy_requests"."export_requested_at" is not null)),
	CONSTRAINT "privacy_requests_erasure_check" CHECK (("privacy_requests"."kind" = 'erasure' or "privacy_requests"."erased_at" is null)
          and (("privacy_requests"."erased_at" is null) = ("privacy_requests"."erasure_json" is null)))
);
--> statement-breakpoint
ALTER TABLE "files" DROP CONSTRAINT "files_purpose_check";--> statement-breakpoint
ALTER TABLE "privacy_contacts" ADD CONSTRAINT "privacy_contacts_entity_id_entities_id_fk" FOREIGN KEY ("entity_id") REFERENCES "public"."entities"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "privacy_contacts" ADD CONSTRAINT "privacy_contacts_created_by_principals_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."principals"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "privacy_contacts" ADD CONSTRAINT "privacy_contacts_updated_by_principals_id_fk" FOREIGN KEY ("updated_by") REFERENCES "public"."principals"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "privacy_incidents" ADD CONSTRAINT "privacy_incidents_entity_id_entities_id_fk" FOREIGN KEY ("entity_id") REFERENCES "public"."entities"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "privacy_incidents" ADD CONSTRAINT "privacy_incidents_created_by_principals_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."principals"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "privacy_incidents" ADD CONSTRAINT "privacy_incidents_updated_by_principals_id_fk" FOREIGN KEY ("updated_by") REFERENCES "public"."principals"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "privacy_requests" ADD CONSTRAINT "privacy_requests_entity_id_entities_id_fk" FOREIGN KEY ("entity_id") REFERENCES "public"."entities"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "privacy_requests" ADD CONSTRAINT "privacy_requests_contact_id_contacts_id_fk" FOREIGN KEY ("contact_id") REFERENCES "public"."contacts"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "privacy_requests" ADD CONSTRAINT "privacy_requests_handled_by_principals_id_fk" FOREIGN KEY ("handled_by") REFERENCES "public"."principals"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "privacy_requests" ADD CONSTRAINT "privacy_requests_created_by_principals_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."principals"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "privacy_requests" ADD CONSTRAINT "privacy_requests_updated_by_principals_id_fk" FOREIGN KEY ("updated_by") REFERENCES "public"."principals"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "privacy_requests" ADD CONSTRAINT "privacy_requests_opportunity_fk" FOREIGN KEY ("opportunity_id","entity_id") REFERENCES "public"."opportunities"("id","entity_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "privacy_requests" ADD CONSTRAINT "privacy_requests_employee_fk" FOREIGN KEY ("employee_id","entity_id") REFERENCES "public"."employees"("id","entity_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "privacy_requests" ADD CONSTRAINT "privacy_requests_export_file_fk" FOREIGN KEY ("export_file_id","entity_id") REFERENCES "public"."files"("id","entity_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "privacy_incidents_entity_detected_idx" ON "privacy_incidents" USING btree ("entity_id","detected_at" DESC NULLS LAST,"id" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "privacy_requests_list_idx" ON "privacy_requests" USING btree ("entity_id","state","due_on","id");--> statement-breakpoint
CREATE INDEX "privacy_requests_entity_received_idx" ON "privacy_requests" USING btree ("entity_id","received_on" DESC NULLS LAST,"id" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "privacy_requests_opportunity_idx" ON "privacy_requests" USING btree ("opportunity_id") WHERE "privacy_requests"."opportunity_id" is not null;--> statement-breakpoint
CREATE INDEX "privacy_requests_contact_idx" ON "privacy_requests" USING btree ("contact_id") WHERE "privacy_requests"."contact_id" is not null;--> statement-breakpoint
CREATE INDEX "privacy_requests_employee_idx" ON "privacy_requests" USING btree ("employee_id") WHERE "privacy_requests"."employee_id" is not null;--> statement-breakpoint
CREATE INDEX "privacy_requests_export_file_idx" ON "privacy_requests" USING btree ("export_file_id") WHERE "privacy_requests"."export_file_id" is not null;--> statement-breakpoint
CREATE INDEX "privacy_requests_handled_by_idx" ON "privacy_requests" USING btree ("handled_by") WHERE "privacy_requests"."handled_by" is not null;--> statement-breakpoint
ALTER TABLE "files" ADD CONSTRAINT "files_purpose_check" CHECK ("files"."purpose" in ('job_photo', 'survey_photo', 'qc_photo', 'receipt', 'signature', 'selfie', 'customer_document', 'import', 'quote_pdf', 'signed_quote', 'entity_logo', 'letterhead', 'print_proof', 'knowledge', 'consent_evidence', 'call_recording', 'whatsapp_media', 'call_transcript', 'vendor_quote', 'label_sheet', 'proforma_pdf', 'purchase_order_pdf', 'arrival_photo', 'challan_pdf', 'attendance_selfie', 'expense_receipt', 'discom_pack_pdf', 'privacy_export')) NOT VALID;