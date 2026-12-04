CREATE TABLE "chief_briefings" (
	"id" uuid PRIMARY KEY NOT NULL,
	"entity_id" smallint NOT NULL,
	"briefing_date" date NOT NULL,
	"narrative" text NOT NULL,
	"facts_json" jsonb NOT NULL,
	"agent_run_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" uuid NOT NULL,
	CONSTRAINT "chief_briefings_entity_date_unique" UNIQUE("entity_id","briefing_date"),
	CONSTRAINT "chief_briefings_run_unique" UNIQUE("agent_run_id","entity_id"),
	CONSTRAINT "chief_briefings_narrative_check" CHECK (char_length("chief_briefings"."narrative") between 1 and 600),
	CONSTRAINT "chief_briefings_facts_check" CHECK (jsonb_typeof("chief_briefings"."facts_json") = 'object' and pg_column_size("chief_briefings"."facts_json") <= 2000)
);
--> statement-breakpoint
ALTER TABLE "agent_runs" DROP CONSTRAINT "agent_runs_filter_reason_check";--> statement-breakpoint
ALTER TABLE "notification_preferences" DROP CONSTRAINT "notification_preferences_type_check";--> statement-breakpoint
ALTER TABLE "notifications" DROP CONSTRAINT "notifications_type_check";--> statement-breakpoint
ALTER TABLE "notifications" DROP CONSTRAINT "notifications_subject_type_check";--> statement-breakpoint
ALTER TABLE "chief_briefings" ADD CONSTRAINT "chief_briefings_entity_id_entities_id_fk" FOREIGN KEY ("entity_id") REFERENCES "public"."entities"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "chief_briefings" ADD CONSTRAINT "chief_briefings_created_by_principals_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."principals"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "chief_briefings" ADD CONSTRAINT "chief_briefings_run_fk" FOREIGN KEY ("agent_run_id","entity_id") REFERENCES "public"."agent_runs"("id","entity_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "chief_briefings_created_idx" ON "chief_briefings" USING btree ("created_at");--> statement-breakpoint
ALTER TABLE "agent_runs" ADD CONSTRAINT "agent_runs_filter_reason_check" CHECK ("agent_runs"."filter_reason" in ('unreadable_answer', 'unknown_pipeline', 'score_out_of_bounds', 'unknown_candidate', 'unknown_person', 'text_has_phone', 'text_has_identity_number', 'text_has_instruction', 'text_too_long', 'fact_out_of_bounds', 'task_outside_hours', 'template_not_allowed', 'unknown_outcome', 'reply_too_long', 'link_not_allowed', 'fact_not_grounded', 'text_has_promise', 'unknown_directive', 'reply_not_fixed_form', 'callback_outside_hours', 'choice_not_offered', 'quantity_out_of_bounds', 'line_out_of_sizing_bounds', 'amount_in_answer', 'cost_in_answer', 'quote_not_possible', 'unknown_slot', 'text_has_other_script')) NOT VALID;--> statement-breakpoint
ALTER TABLE "notification_preferences" ADD CONSTRAINT "notification_preferences_type_check" CHECK ("notification_preferences"."type" is null or "notification_preferences"."type" in ('lead_assigned', 'duplicate_found', 'call_due', 'quote_expiring', 'first_call_late', 'enquiry_routed', 'order_credit_held', 'whatsapp_reply_waiting', 'quote_accepted', 'whatsapp_quote_expired', 'whatsapp_quote_not_sent', 'missed_call', 'enquiry_attached', 'loan_rejected', 'project_order_cancelled', 'reservation_expiring', 'payments_not_planned', 'reorder_drafted', 'po_mail_not_sent', 'eway_bill_lapsing', 'eway_bill_lapsed', 'agent_acted', 'agent_demoted', 'feedback_received', 'cmc_year_due', 'cmc_ending', 'project_step_late', 'visit_assigned', 'visit_cancelled', 'qc_rejected', 'material_dispatched', 'chief_briefing')) NOT VALID;--> statement-breakpoint
ALTER TABLE "notifications" ADD CONSTRAINT "notifications_type_check" CHECK ("notifications"."type" in ('lead_assigned', 'duplicate_found', 'call_due', 'quote_expiring', 'first_call_late', 'enquiry_routed', 'order_credit_held', 'whatsapp_reply_waiting', 'quote_accepted', 'whatsapp_quote_expired', 'whatsapp_quote_not_sent', 'missed_call', 'enquiry_attached', 'loan_rejected', 'project_order_cancelled', 'reservation_expiring', 'payments_not_planned', 'reorder_drafted', 'po_mail_not_sent', 'eway_bill_lapsing', 'eway_bill_lapsed', 'agent_acted', 'agent_demoted', 'feedback_received', 'cmc_year_due', 'cmc_ending', 'project_step_late', 'visit_assigned', 'visit_cancelled', 'qc_rejected', 'material_dispatched', 'chief_briefing')) NOT VALID;--> statement-breakpoint
ALTER TABLE "notifications" ADD CONSTRAINT "notifications_subject_type_check" CHECK ("notifications"."subject_type" in ('opportunity', 'duplicate_candidate', 'task', 'quote', 'inbox_item', 'sales_order', 'whatsapp_thread', 'project', 'purchase_order', 'dispatch', 'agent_config', 'feedback', 'project_sla_alert', 'chief_briefing')) NOT VALID;