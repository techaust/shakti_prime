CREATE TABLE "salary_sheet_lines" (
	"id" uuid PRIMARY KEY NOT NULL,
	"entity_id" smallint NOT NULL,
	"sheet_id" uuid NOT NULL,
	"employee_id" uuid NOT NULL,
	"name" text NOT NULL,
	"office" text,
	"joined_on" date,
	"left_on" date,
	"has_shift" boolean NOT NULL,
	"employed" boolean NOT NULL,
	"scheduled_days" numeric(5, 1),
	"days_present" numeric(5, 1),
	"late_days" numeric(5, 1),
	"half_days" numeric(5, 1),
	"absent_days" numeric(5, 1),
	"paid_leave_days" numeric(5, 1),
	"unpaid_leave_days" numeric(5, 1),
	"holidays" numeric(5, 1),
	"weekly_off_days" numeric(5, 1),
	"undecided_days" numeric(5, 1),
	"day_off_worked_days" numeric(5, 1),
	"extra_minutes" integer,
	"incentive_amount" numeric(14, 2) NOT NULL,
	"claim_count" integer NOT NULL,
	"reimbursed_amount" numeric(14, 2) NOT NULL,
	CONSTRAINT "salary_sheet_lines_person_unique" UNIQUE("sheet_id","employee_id"),
	CONSTRAINT "salary_sheet_lines_days_check" CHECK (case when "salary_sheet_lines"."employed"
            then "salary_sheet_lines"."scheduled_days" is not null and "salary_sheet_lines"."days_present" is not null
                 and "salary_sheet_lines"."late_days" is not null and "salary_sheet_lines"."half_days" is not null
                 and "salary_sheet_lines"."absent_days" is not null and "salary_sheet_lines"."paid_leave_days" is not null
                 and "salary_sheet_lines"."unpaid_leave_days" is not null and "salary_sheet_lines"."holidays" is not null
                 and "salary_sheet_lines"."weekly_off_days" is not null and "salary_sheet_lines"."undecided_days" is not null
                 and "salary_sheet_lines"."day_off_worked_days" is not null and "salary_sheet_lines"."extra_minutes" is not null
            else "salary_sheet_lines"."scheduled_days" is null and "salary_sheet_lines"."days_present" is null
                 and "salary_sheet_lines"."late_days" is null and "salary_sheet_lines"."half_days" is null
                 and "salary_sheet_lines"."absent_days" is null and "salary_sheet_lines"."paid_leave_days" is null
                 and "salary_sheet_lines"."unpaid_leave_days" is null and "salary_sheet_lines"."holidays" is null
                 and "salary_sheet_lines"."weekly_off_days" is null and "salary_sheet_lines"."undecided_days" is null
                 and "salary_sheet_lines"."day_off_worked_days" is null and "salary_sheet_lines"."extra_minutes" is null end),
	CONSTRAINT "salary_sheet_lines_figures_check" CHECK (coalesce("salary_sheet_lines"."scheduled_days", 0) >= 0 and coalesce("salary_sheet_lines"."days_present", 0) >= 0
          and coalesce("salary_sheet_lines"."late_days", 0) >= 0 and coalesce("salary_sheet_lines"."half_days", 0) >= 0
          and coalesce("salary_sheet_lines"."absent_days", 0) >= 0 and coalesce("salary_sheet_lines"."paid_leave_days", 0) >= 0
          and coalesce("salary_sheet_lines"."unpaid_leave_days", 0) >= 0 and coalesce("salary_sheet_lines"."holidays", 0) >= 0
          and coalesce("salary_sheet_lines"."weekly_off_days", 0) >= 0 and coalesce("salary_sheet_lines"."undecided_days", 0) >= 0
          and coalesce("salary_sheet_lines"."day_off_worked_days", 0) >= 0 and coalesce("salary_sheet_lines"."extra_minutes", 0) >= 0
          and "salary_sheet_lines"."claim_count" >= 0 and "salary_sheet_lines"."reimbursed_amount" >= 0),
	CONSTRAINT "salary_sheet_lines_name_check" CHECK (char_length("salary_sheet_lines"."name") between 1 and 120)
);
--> statement-breakpoint
CREATE TABLE "salary_sheet_runs" (
	"id" uuid PRIMARY KEY NOT NULL,
	"entity_id" smallint NOT NULL,
	"month_end" date NOT NULL,
	"reimbursement_id" uuid NOT NULL,
	"sheet_id" uuid NOT NULL,
	CONSTRAINT "salary_sheet_runs_reimbursement_unique" UNIQUE("reimbursement_id"),
	CONSTRAINT "salary_sheet_runs_month_end_check" CHECK (extract(day from "salary_sheet_runs"."month_end" + 1) = 1)
);
--> statement-breakpoint
CREATE TABLE "salary_sheets" (
	"id" uuid PRIMARY KEY NOT NULL,
	"entity_id" smallint NOT NULL,
	"month_end" date NOT NULL,
	"version" integer NOT NULL,
	"reason" text,
	"people_count" integer NOT NULL,
	"file_id" uuid,
	"created_by" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "salary_sheets_id_entity_unique" UNIQUE("id","entity_id"),
	CONSTRAINT "salary_sheets_version_unique" UNIQUE("entity_id","month_end","version"),
	CONSTRAINT "salary_sheets_version_check" CHECK ("salary_sheets"."version" >= 1),
	CONSTRAINT "salary_sheets_month_end_check" CHECK (extract(day from "salary_sheets"."month_end" + 1) = 1),
	CONSTRAINT "salary_sheets_people_check" CHECK ("salary_sheets"."people_count" >= 0),
	CONSTRAINT "salary_sheets_reason_check" CHECK (("salary_sheets"."version" = 1) = ("salary_sheets"."reason" is null)
       and ("salary_sheets"."reason" is null or char_length(btrim("salary_sheets"."reason")) between 3 and 300))
);
--> statement-breakpoint
ALTER TABLE "files" DROP CONSTRAINT "files_purpose_check";--> statement-breakpoint
ALTER TABLE "salary_sheet_lines" ADD CONSTRAINT "salary_sheet_lines_entity_id_entities_id_fk" FOREIGN KEY ("entity_id") REFERENCES "public"."entities"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "salary_sheet_lines" ADD CONSTRAINT "salary_sheet_lines_sheet_fk" FOREIGN KEY ("sheet_id","entity_id") REFERENCES "public"."salary_sheets"("id","entity_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "salary_sheet_lines" ADD CONSTRAINT "salary_sheet_lines_employee_fk" FOREIGN KEY ("employee_id","entity_id") REFERENCES "public"."employees"("id","entity_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "salary_sheet_runs" ADD CONSTRAINT "salary_sheet_runs_entity_id_entities_id_fk" FOREIGN KEY ("entity_id") REFERENCES "public"."entities"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "salary_sheet_runs" ADD CONSTRAINT "salary_sheet_runs_reimbursement_fk" FOREIGN KEY ("reimbursement_id","entity_id") REFERENCES "public"."expense_reimbursements"("id","entity_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "salary_sheet_runs" ADD CONSTRAINT "salary_sheet_runs_sheet_fk" FOREIGN KEY ("sheet_id","entity_id") REFERENCES "public"."salary_sheets"("id","entity_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "salary_sheets" ADD CONSTRAINT "salary_sheets_entity_id_entities_id_fk" FOREIGN KEY ("entity_id") REFERENCES "public"."entities"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "salary_sheets" ADD CONSTRAINT "salary_sheets_created_by_principals_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."principals"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "salary_sheets" ADD CONSTRAINT "salary_sheets_file_fk" FOREIGN KEY ("file_id","entity_id") REFERENCES "public"."files"("id","entity_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "salary_sheet_lines_name_idx" ON "salary_sheet_lines" USING btree ("sheet_id",lower("name"),"id");--> statement-breakpoint
CREATE INDEX "salary_sheet_lines_employee_idx" ON "salary_sheet_lines" USING btree ("employee_id");--> statement-breakpoint
CREATE INDEX "salary_sheet_runs_month_idx" ON "salary_sheet_runs" USING btree ("entity_id","month_end");--> statement-breakpoint
CREATE INDEX "salary_sheet_runs_sheet_idx" ON "salary_sheet_runs" USING btree ("sheet_id");--> statement-breakpoint
CREATE INDEX "salary_sheets_entity_month_idx" ON "salary_sheets" USING btree ("entity_id","month_end" DESC NULLS LAST,"version" DESC NULLS LAST);--> statement-breakpoint
CREATE UNIQUE INDEX "salary_sheets_file_unique" ON "salary_sheets" USING btree ("file_id");--> statement-breakpoint
CREATE INDEX "salary_sheets_created_by_idx" ON "salary_sheets" USING btree ("created_by");--> statement-breakpoint
ALTER TABLE "files" ADD CONSTRAINT "files_purpose_check" CHECK ("files"."purpose" in ('job_photo', 'survey_photo', 'qc_photo', 'receipt', 'signature', 'selfie', 'customer_document', 'import', 'quote_pdf', 'signed_quote', 'entity_logo', 'letterhead', 'print_proof', 'knowledge', 'consent_evidence', 'call_recording', 'whatsapp_media', 'call_transcript', 'vendor_quote', 'label_sheet', 'proforma_pdf', 'purchase_order_pdf', 'arrival_photo', 'challan_pdf', 'attendance_selfie', 'expense_receipt', 'discom_pack_pdf', 'privacy_export', 'role_guide', 'handover_kit_pdf', 'salary_sheet')) NOT VALID;