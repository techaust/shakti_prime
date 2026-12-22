CREATE TABLE "expense_reimbursements" (
	"id" uuid PRIMARY KEY NOT NULL,
	"entity_id" smallint NOT NULL,
	"month_end" date NOT NULL,
	"claim_count" integer NOT NULL,
	"total" numeric(14, 2) NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" uuid NOT NULL,
	CONSTRAINT "expense_reimbursements_id_entity_unique" UNIQUE("id","entity_id"),
	CONSTRAINT "expense_reimbursements_entity_month_unique" UNIQUE("entity_id","month_end"),
	CONSTRAINT "expense_reimbursements_month_end_check" CHECK ("expense_reimbursements"."month_end" = (date_trunc('month', "expense_reimbursements"."month_end") + interval '1 month' - interval '1 day')::date),
	CONSTRAINT "expense_reimbursements_count_check" CHECK ("expense_reimbursements"."claim_count" > 0),
	CONSTRAINT "expense_reimbursements_total_check" CHECK ("expense_reimbursements"."total" >= 0)
);
--> statement-breakpoint
CREATE TABLE "job_cost_entries" (
	"id" uuid PRIMARY KEY NOT NULL,
	"entity_id" smallint NOT NULL,
	"project_id" uuid,
	"so_id" uuid,
	"type" text NOT NULL,
	"amount" numeric(14, 2) NOT NULL,
	"incurred_on" date NOT NULL,
	"ref_type" text NOT NULL,
	"ref_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" uuid NOT NULL,
	CONSTRAINT "job_cost_entries_ref_unique" UNIQUE("ref_type","ref_id"),
	CONSTRAINT "job_cost_entries_type_check" CHECK ("job_cost_entries"."type" in ('material', 'labour', 'expense', 'warranty', 'other')),
	CONSTRAINT "job_cost_entries_target_check" CHECK (num_nonnulls("job_cost_entries"."project_id", "job_cost_entries"."so_id") = 1),
	CONSTRAINT "job_cost_entries_ref_type_check" CHECK ("job_cost_entries"."ref_type" ~ '^[a-z][a-z_]{0,39}$')
);
--> statement-breakpoint
ALTER TABLE "expense_claims" ADD COLUMN "manager_approved_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "expense_claims" ADD COLUMN "approved_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "expense_claims" ADD COLUMN "rejected_by" uuid;--> statement-breakpoint
ALTER TABLE "expense_claims" ADD COLUMN "rejected_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "expense_claims" ADD COLUMN "rejection_reason" text;--> statement-breakpoint
ALTER TABLE "expense_claims" ADD COLUMN "reimbursed_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "expense_claims" ADD COLUMN "reimbursement_id" uuid;--> statement-breakpoint
ALTER TABLE "expense_lines" ADD COLUMN "policy_limit" numeric(14, 2);--> statement-breakpoint
ALTER TABLE "expense_reimbursements" ADD CONSTRAINT "expense_reimbursements_entity_id_entities_id_fk" FOREIGN KEY ("entity_id") REFERENCES "public"."entities"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "expense_reimbursements" ADD CONSTRAINT "expense_reimbursements_created_by_principals_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."principals"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "job_cost_entries" ADD CONSTRAINT "job_cost_entries_entity_id_entities_id_fk" FOREIGN KEY ("entity_id") REFERENCES "public"."entities"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "job_cost_entries" ADD CONSTRAINT "job_cost_entries_created_by_principals_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."principals"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "job_cost_entries" ADD CONSTRAINT "job_cost_entries_project_fk" FOREIGN KEY ("project_id","entity_id") REFERENCES "public"."projects"("id","entity_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "job_cost_entries" ADD CONSTRAINT "job_cost_entries_so_fk" FOREIGN KEY ("so_id","entity_id") REFERENCES "public"."sales_orders"("id","entity_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "job_cost_entries_project_idx" ON "job_cost_entries" USING btree ("project_id","incurred_on");--> statement-breakpoint
CREATE INDEX "job_cost_entries_so_idx" ON "job_cost_entries" USING btree ("so_id","incurred_on");--> statement-breakpoint
ALTER TABLE "expense_claims" ADD CONSTRAINT "expense_claims_rejected_by_principals_id_fk" FOREIGN KEY ("rejected_by") REFERENCES "public"."principals"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "expense_claims" ADD CONSTRAINT "expense_claims_reimbursement_fk" FOREIGN KEY ("reimbursement_id","entity_id") REFERENCES "public"."expense_reimbursements"("id","entity_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "expense_claims_state_idx" ON "expense_claims" USING btree ("entity_id","state","submitted_at","id");--> statement-breakpoint
CREATE INDEX "expense_claims_reimbursement_idx" ON "expense_claims" USING btree ("reimbursement_id");--> statement-breakpoint
CREATE INDEX "expense_claims_rejected_by_idx" ON "expense_claims" USING btree ("rejected_by");--> statement-breakpoint
ALTER TABLE "expense_claims" ADD CONSTRAINT "expense_claims_manager_step_check" CHECK (("expense_claims"."manager_approved_by" is null) = ("expense_claims"."manager_approved_at" is null)
          and ("expense_claims"."state" not in ('manager_approved', 'approved', 'reimbursed')
               or "expense_claims"."manager_approved_at" is not null)
          and ("expense_claims"."state" not in ('draft', 'submitted') or "expense_claims"."manager_approved_at" is null));--> statement-breakpoint
ALTER TABLE "expense_claims" ADD CONSTRAINT "expense_claims_approved_check" CHECK (("expense_claims"."approved_by" is null) = ("expense_claims"."approved_at" is null)
          and ("expense_claims"."state" in ('approved', 'reimbursed')) = ("expense_claims"."approved_at" is not null));--> statement-breakpoint
ALTER TABLE "expense_claims" ADD CONSTRAINT "expense_claims_rejected_check" CHECK (("expense_claims"."state" = 'rejected') = ("expense_claims"."rejected_by" is not null)
          and ("expense_claims"."rejected_by" is null) = ("expense_claims"."rejected_at" is null)
          and ("expense_claims"."rejected_by" is null) = ("expense_claims"."rejection_reason" is null)
          and ("expense_claims"."rejection_reason" is null or char_length(btrim("expense_claims"."rejection_reason")) between 3 and 300));--> statement-breakpoint
ALTER TABLE "expense_claims" ADD CONSTRAINT "expense_claims_reimbursed_check" CHECK (("expense_claims"."state" = 'reimbursed') = ("expense_claims"."reimbursed_at" is not null)
          and ("expense_claims"."reimbursed_at" is null) = ("expense_claims"."reimbursement_id" is null));--> statement-breakpoint
ALTER TABLE "expense_lines" ADD CONSTRAINT "expense_lines_over_limit_check" CHECK ("expense_lines"."over_limit" = coalesce("expense_lines"."amount" > "expense_lines"."policy_limit", false));--> statement-breakpoint
ALTER TABLE "expense_lines" ADD CONSTRAINT "expense_lines_policy_limit_check" CHECK ("expense_lines"."policy_limit" is null or "expense_lines"."policy_limit" >= 0);