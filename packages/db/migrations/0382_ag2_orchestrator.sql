CREATE TABLE "project_sla_alerts" (
	"id" uuid PRIMARY KEY NOT NULL,
	"entity_id" smallint NOT NULL,
	"project_id" uuid NOT NULL,
	"milestone_id" uuid NOT NULL,
	"recipient_id" uuid,
	"days_late" smallint NOT NULL,
	"dismissed_at" timestamp with time zone,
	"dismissed_by" uuid,
	"dismiss_reason" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" uuid NOT NULL,
	"updated_by" uuid,
	CONSTRAINT "project_sla_alerts_days_late_check" CHECK ("project_sla_alerts"."days_late" between 1 and 3650),
	CONSTRAINT "project_sla_alerts_dismiss_reason_check" CHECK ("project_sla_alerts"."dismiss_reason" is null or "project_sla_alerts"."dismiss_reason" in ('not_late', 'in_hand')),
	CONSTRAINT "project_sla_alerts_dismissed_check" CHECK (("project_sla_alerts"."dismissed_at" is null) = ("project_sla_alerts"."dismissed_by" is null)
      and ("project_sla_alerts"."dismissed_at" is null) = ("project_sla_alerts"."dismiss_reason" is null))
);
--> statement-breakpoint
ALTER TABLE "agent_run_traces" DROP CONSTRAINT "agent_run_traces_subject_type_check";--> statement-breakpoint
ALTER TABLE "agent_runs" DROP CONSTRAINT "agent_runs_filter_reason_check";--> statement-breakpoint
ALTER TABLE "inbox_items" DROP CONSTRAINT "inbox_items_subject_type_check";--> statement-breakpoint
ALTER TABLE "notification_preferences" DROP CONSTRAINT "notification_preferences_type_check";--> statement-breakpoint
ALTER TABLE "notifications" DROP CONSTRAINT "notifications_type_check";--> statement-breakpoint
ALTER TABLE "notifications" DROP CONSTRAINT "notifications_subject_type_check";--> statement-breakpoint
ALTER TABLE "project_sla_alerts" ADD CONSTRAINT "project_sla_alerts_entity_id_entities_id_fk" FOREIGN KEY ("entity_id") REFERENCES "public"."entities"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "project_sla_alerts" ADD CONSTRAINT "project_sla_alerts_milestone_id_project_milestones_id_fk" FOREIGN KEY ("milestone_id") REFERENCES "public"."project_milestones"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "project_sla_alerts" ADD CONSTRAINT "project_sla_alerts_recipient_id_principals_id_fk" FOREIGN KEY ("recipient_id") REFERENCES "public"."principals"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "project_sla_alerts" ADD CONSTRAINT "project_sla_alerts_dismissed_by_principals_id_fk" FOREIGN KEY ("dismissed_by") REFERENCES "public"."principals"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "project_sla_alerts" ADD CONSTRAINT "project_sla_alerts_created_by_principals_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."principals"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "project_sla_alerts" ADD CONSTRAINT "project_sla_alerts_updated_by_principals_id_fk" FOREIGN KEY ("updated_by") REFERENCES "public"."principals"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "project_sla_alerts" ADD CONSTRAINT "project_sla_alerts_project_fk" FOREIGN KEY ("project_id","entity_id") REFERENCES "public"."projects"("id","entity_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "project_sla_alerts_milestone_created_idx" ON "project_sla_alerts" USING btree ("milestone_id","created_at" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "project_sla_alerts_project_idx" ON "project_sla_alerts" USING btree ("project_id");--> statement-breakpoint
CREATE INDEX "project_sla_alerts_entity_created_idx" ON "project_sla_alerts" USING btree ("entity_id","created_at" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "project_sla_alerts_recipient_idx" ON "project_sla_alerts" USING btree ("recipient_id") WHERE "project_sla_alerts"."recipient_id" is not null;--> statement-breakpoint
CREATE INDEX "agent_actions_project_open_idx" ON "agent_actions" USING btree (("input_json" ->> 'projectId')) WHERE "agent_actions"."state" in ('proposed', 'rejected', 'dismissed');--> statement-breakpoint
ALTER TABLE "agent_run_traces" ADD CONSTRAINT "agent_run_traces_subject_type_check" CHECK ("agent_run_traces"."subject_type" in ('opportunity', 'account', 'project')) NOT VALID;--> statement-breakpoint
ALTER TABLE "agent_runs" ADD CONSTRAINT "agent_runs_filter_reason_check" CHECK ("agent_runs"."filter_reason" in ('unreadable_answer', 'unknown_pipeline', 'score_out_of_bounds', 'unknown_candidate', 'unknown_person', 'text_has_phone', 'text_has_identity_number', 'text_has_instruction', 'text_too_long', 'fact_out_of_bounds', 'task_outside_hours', 'template_not_allowed', 'unknown_outcome', 'reply_too_long', 'link_not_allowed', 'fact_not_grounded', 'text_has_promise', 'unknown_directive', 'reply_not_fixed_form', 'callback_outside_hours', 'choice_not_offered', 'quantity_out_of_bounds', 'line_out_of_sizing_bounds', 'amount_in_answer', 'cost_in_answer', 'quote_not_possible', 'unknown_slot')) NOT VALID;--> statement-breakpoint
ALTER TABLE "inbox_items" ADD CONSTRAINT "inbox_items_subject_type_check" CHECK ("inbox_items"."subject_type" in ('opportunity', 'account', 'project')) NOT VALID;--> statement-breakpoint
ALTER TABLE "notification_preferences" ADD CONSTRAINT "notification_preferences_type_check" CHECK ("notification_preferences"."type" is null or "notification_preferences"."type" in ('lead_assigned', 'duplicate_found', 'call_due', 'quote_expiring', 'first_call_late', 'enquiry_routed', 'order_credit_held', 'whatsapp_reply_waiting', 'quote_accepted', 'whatsapp_quote_expired', 'whatsapp_quote_not_sent', 'missed_call', 'enquiry_attached', 'loan_rejected', 'project_order_cancelled', 'reservation_expiring', 'payments_not_planned', 'reorder_drafted', 'po_mail_not_sent', 'eway_bill_lapsing', 'eway_bill_lapsed', 'agent_acted', 'agent_demoted', 'feedback_received', 'cmc_year_due', 'cmc_ending', 'project_step_late')) NOT VALID;--> statement-breakpoint
ALTER TABLE "notifications" ADD CONSTRAINT "notifications_type_check" CHECK ("notifications"."type" in ('lead_assigned', 'duplicate_found', 'call_due', 'quote_expiring', 'first_call_late', 'enquiry_routed', 'order_credit_held', 'whatsapp_reply_waiting', 'quote_accepted', 'whatsapp_quote_expired', 'whatsapp_quote_not_sent', 'missed_call', 'enquiry_attached', 'loan_rejected', 'project_order_cancelled', 'reservation_expiring', 'payments_not_planned', 'reorder_drafted', 'po_mail_not_sent', 'eway_bill_lapsing', 'eway_bill_lapsed', 'agent_acted', 'agent_demoted', 'feedback_received', 'cmc_year_due', 'cmc_ending', 'project_step_late')) NOT VALID;--> statement-breakpoint
ALTER TABLE "notifications" ADD CONSTRAINT "notifications_subject_type_check" CHECK ("notifications"."subject_type" in ('opportunity', 'duplicate_candidate', 'task', 'quote', 'inbox_item', 'sales_order', 'whatsapp_thread', 'project', 'purchase_order', 'dispatch', 'agent_config', 'feedback', 'project_sla_alert')) NOT VALID;