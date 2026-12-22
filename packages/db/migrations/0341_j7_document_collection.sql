CREATE TABLE "document_intakes" (
	"id" uuid PRIMARY KEY NOT NULL,
	"entity_id" smallint NOT NULL,
	"request_id" uuid NOT NULL,
	"project_id" uuid NOT NULL,
	"account_id" uuid NOT NULL,
	"thread_id" uuid NOT NULL,
	"message_id" uuid NOT NULL,
	"source_file_id" uuid NOT NULL,
	"state" text DEFAULT 'pending' NOT NULL,
	"state_changed_at" timestamp with time zone DEFAULT now() NOT NULL,
	"sender_is_customer" boolean NOT NULL,
	"scan_clean" boolean,
	"masked_file_id" uuid,
	"sensitive" boolean DEFAULT false NOT NULL,
	"suggested_kind" text,
	"confidence" numeric(4, 3),
	"classified_at" timestamp with time zone,
	"review_reason" text,
	"document_id" uuid,
	"reject_reason" text,
	"decided_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" uuid NOT NULL,
	"updated_by" uuid,
	CONSTRAINT "document_intakes_source_file_unique" UNIQUE("source_file_id"),
	CONSTRAINT "document_intakes_masked_file_unique" UNIQUE("masked_file_id"),
	CONSTRAINT "document_intakes_state_check" CHECK ("document_intakes"."state" in ('pending', 'scanning', 'masked', 'ready', 'rejected')),
	CONSTRAINT "document_intakes_suggested_kind_check" CHECK ("document_intakes"."suggested_kind" is null or "document_intakes"."suggested_kind" in ('electricity_bill', 'identity_proof', 'property_papers', 'site_photo', 'sanctioned_load_letter', 'agreement', 'commissioning_report', 'net_meter_certificate', 'bank_proof')),
	CONSTRAINT "document_intakes_confidence_check" CHECK ("document_intakes"."confidence" is null or "document_intakes"."confidence" between 0 and 1),
	CONSTRAINT "document_intakes_suggestion_check" CHECK (("document_intakes"."suggested_kind" is null) = ("document_intakes"."confidence" is null)),
	CONSTRAINT "document_intakes_review_reason_check" CHECK ("document_intakes"."review_reason" is null or "document_intakes"."review_reason" in ('trial', 'sender_not_customer', 'not_sure', 'low_confidence', 'kind_not_requested', 'identity_paper')),
	CONSTRAINT "document_intakes_masked_check" CHECK ("document_intakes"."state" not in ('masked', 'ready') or "document_intakes"."masked_file_id" is not null),
	CONSTRAINT "document_intakes_filed_check" CHECK (("document_intakes"."state" = 'ready') = ("document_intakes"."document_id" is not null)),
	CONSTRAINT "document_intakes_rejected_check" CHECK (("document_intakes"."state" = 'rejected') = ("document_intakes"."reject_reason" is not null)
          and ("document_intakes"."reject_reason" is null or length(btrim("document_intakes"."reject_reason")) between 3 and 300))
);
--> statement-breakpoint
CREATE TABLE "document_requests" (
	"id" uuid PRIMARY KEY NOT NULL,
	"entity_id" smallint NOT NULL,
	"project_id" uuid NOT NULL,
	"account_id" uuid NOT NULL,
	"step_key" text NOT NULL,
	"requirement_keys" text[] NOT NULL,
	"requested_on" date NOT NULL,
	"requested_at" timestamp with time zone DEFAULT now() NOT NULL,
	"requested_by" uuid NOT NULL,
	"send_outcome" text,
	"thread_id" uuid,
	"message_id" uuid,
	"sent_at" timestamp with time zone,
	"closed_at" timestamp with time zone,
	"close_reason" text,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "document_requests_id_entity_unique" UNIQUE("id","entity_id"),
	CONSTRAINT "document_requests_daily_unique" UNIQUE("project_id","step_key","requested_on"),
	CONSTRAINT "document_requests_step_key_check" CHECK ("document_requests"."step_key" ~ '^[a-z][a-z0-9_]{1,39}$'),
	CONSTRAINT "document_requests_requirement_keys_check" CHECK (cardinality("document_requests"."requirement_keys") between 1 and 9
          and "document_requests"."requirement_keys" <@ array['electricity_bill', 'identity_proof', 'property_papers', 'site_photos', 'sanctioned_load_letter', 'agreement', 'commissioning_report', 'net_meter_certificate', 'bank_proof']::text[]),
	CONSTRAINT "document_requests_send_outcome_check" CHECK ("document_requests"."send_outcome" is null or "document_requests"."send_outcome" in ('queued', 'no_template', 'template_not_approved', 'no_chat', 'opted_out', 'no_consent')),
	CONSTRAINT "document_requests_sent_check" CHECK (("document_requests"."send_outcome" = 'queued') = ("document_requests"."message_id" is not null)
          and ("document_requests"."send_outcome" = 'queued') = ("document_requests"."thread_id" is not null)
          and ("document_requests"."send_outcome" is null) = ("document_requests"."sent_at" is null)),
	CONSTRAINT "document_requests_close_reason_check" CHECK ("document_requests"."close_reason" is null or "document_requests"."close_reason" in ('replaced', 'fulfilled')),
	CONSTRAINT "document_requests_closed_check" CHECK (("document_requests"."closed_at" is null) = ("document_requests"."close_reason" is null))
);
--> statement-breakpoint
CREATE TABLE "document_settings" (
	"entity_id" smallint PRIMARY KEY NOT NULL,
	"trial" boolean DEFAULT true NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_by" uuid NOT NULL
);
--> statement-breakpoint
ALTER TABLE "whatsapp_templates" DROP CONSTRAINT "whatsapp_templates_purpose_check";--> statement-breakpoint
ALTER TABLE "document_intakes" ADD CONSTRAINT "document_intakes_entity_id_entities_id_fk" FOREIGN KEY ("entity_id") REFERENCES "public"."entities"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "document_intakes" ADD CONSTRAINT "document_intakes_account_id_accounts_id_fk" FOREIGN KEY ("account_id") REFERENCES "public"."accounts"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "document_intakes" ADD CONSTRAINT "document_intakes_decided_by_principals_id_fk" FOREIGN KEY ("decided_by") REFERENCES "public"."principals"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "document_intakes" ADD CONSTRAINT "document_intakes_created_by_principals_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."principals"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "document_intakes" ADD CONSTRAINT "document_intakes_updated_by_principals_id_fk" FOREIGN KEY ("updated_by") REFERENCES "public"."principals"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "document_intakes" ADD CONSTRAINT "document_intakes_request_fk" FOREIGN KEY ("request_id","entity_id") REFERENCES "public"."document_requests"("id","entity_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "document_intakes" ADD CONSTRAINT "document_intakes_project_fk" FOREIGN KEY ("project_id","entity_id") REFERENCES "public"."projects"("id","entity_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "document_intakes" ADD CONSTRAINT "document_intakes_thread_fk" FOREIGN KEY ("thread_id","entity_id") REFERENCES "public"."whatsapp_threads"("id","entity_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "document_intakes" ADD CONSTRAINT "document_intakes_source_file_fk" FOREIGN KEY ("source_file_id","entity_id") REFERENCES "public"."files"("id","entity_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "document_intakes" ADD CONSTRAINT "document_intakes_masked_file_fk" FOREIGN KEY ("masked_file_id","entity_id") REFERENCES "public"."files"("id","entity_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "document_intakes" ADD CONSTRAINT "document_intakes_document_fk" FOREIGN KEY ("document_id","entity_id") REFERENCES "public"."documents"("id","entity_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "document_requests" ADD CONSTRAINT "document_requests_entity_id_entities_id_fk" FOREIGN KEY ("entity_id") REFERENCES "public"."entities"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "document_requests" ADD CONSTRAINT "document_requests_account_id_accounts_id_fk" FOREIGN KEY ("account_id") REFERENCES "public"."accounts"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "document_requests" ADD CONSTRAINT "document_requests_requested_by_principals_id_fk" FOREIGN KEY ("requested_by") REFERENCES "public"."principals"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "document_requests" ADD CONSTRAINT "document_requests_project_fk" FOREIGN KEY ("project_id","entity_id") REFERENCES "public"."projects"("id","entity_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "document_requests" ADD CONSTRAINT "document_requests_thread_fk" FOREIGN KEY ("thread_id","entity_id") REFERENCES "public"."whatsapp_threads"("id","entity_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "document_settings" ADD CONSTRAINT "document_settings_entity_id_entities_id_fk" FOREIGN KEY ("entity_id") REFERENCES "public"."entities"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "document_settings" ADD CONSTRAINT "document_settings_updated_by_principals_id_fk" FOREIGN KEY ("updated_by") REFERENCES "public"."principals"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "document_intakes_waiting_idx" ON "document_intakes" USING btree ("entity_id","created_at","id") WHERE "document_intakes"."state" = 'masked' and "document_intakes"."classified_at" is not null;--> statement-breakpoint
CREATE INDEX "document_intakes_request_idx" ON "document_intakes" USING btree ("request_id");--> statement-breakpoint
CREATE INDEX "document_intakes_project_idx" ON "document_intakes" USING btree ("project_id");--> statement-breakpoint
CREATE INDEX "document_intakes_account_idx" ON "document_intakes" USING btree ("account_id");--> statement-breakpoint
CREATE INDEX "document_intakes_thread_idx" ON "document_intakes" USING btree ("thread_id");--> statement-breakpoint
CREATE INDEX "document_intakes_document_idx" ON "document_intakes" USING btree ("document_id");--> statement-breakpoint
CREATE INDEX "document_requests_open_idx" ON "document_requests" USING btree ("entity_id","account_id","requested_at" DESC NULLS LAST) WHERE "document_requests"."closed_at" is null;--> statement-breakpoint
CREATE INDEX "document_requests_project_idx" ON "document_requests" USING btree ("project_id","requested_at" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "document_requests_account_idx" ON "document_requests" USING btree ("account_id");--> statement-breakpoint
CREATE INDEX "document_requests_thread_idx" ON "document_requests" USING btree ("thread_id");--> statement-breakpoint
ALTER TABLE "whatsapp_templates" ADD CONSTRAINT "whatsapp_templates_purpose_check" CHECK ("whatsapp_templates"."purpose" is null or "whatsapp_templates"."purpose" in ('welcome', 'opt_out_confirmation', 'acceptance_code', 'quote_expired', 'documents_requested')) NOT VALID;