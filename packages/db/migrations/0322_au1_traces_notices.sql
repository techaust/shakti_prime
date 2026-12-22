CREATE TABLE "agent_run_traces" (
	"id" uuid PRIMARY KEY NOT NULL,
	"entity_id" smallint NOT NULL,
	"run_id" uuid NOT NULL,
	"agent" text NOT NULL,
	"subject_type" text,
	"subject_id" uuid,
	"thread_id" uuid,
	"calls_json" jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "agent_run_traces_run_unique" UNIQUE("run_id","entity_id"),
	CONSTRAINT "agent_run_traces_agent_check" CHECK ("agent_run_traces"."agent" like 'agent:%'),
	CONSTRAINT "agent_run_traces_subject_type_check" CHECK ("agent_run_traces"."subject_type" in ('opportunity', 'account')),
	CONSTRAINT "agent_run_traces_subject_check" CHECK (("agent_run_traces"."subject_type" is null) = ("agent_run_traces"."subject_id" is null)),
	CONSTRAINT "agent_run_traces_calls_check" CHECK (jsonb_typeof("agent_run_traces"."calls_json") = 'array' and jsonb_array_length("agent_run_traces"."calls_json") between 1 and 8 and pg_column_size("agent_run_traces"."calls_json") <= 1000000)
);
--> statement-breakpoint
ALTER TABLE "notification_preferences" DROP CONSTRAINT "notification_preferences_type_check";--> statement-breakpoint
ALTER TABLE "notifications" DROP CONSTRAINT "notifications_type_check";--> statement-breakpoint
ALTER TABLE "notifications" DROP CONSTRAINT "notifications_subject_type_check";--> statement-breakpoint
ALTER TABLE "agent_run_traces" ADD CONSTRAINT "agent_run_traces_entity_id_entities_id_fk" FOREIGN KEY ("entity_id") REFERENCES "public"."entities"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "agent_run_traces" ADD CONSTRAINT "agent_run_traces_run_fk" FOREIGN KEY ("run_id","entity_id") REFERENCES "public"."agent_runs"("id","entity_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "agent_run_traces_entity_created_idx" ON "agent_run_traces" USING btree ("entity_id","created_at");--> statement-breakpoint
CREATE INDEX "agent_run_traces_subject_idx" ON "agent_run_traces" USING btree ("subject_id") WHERE "agent_run_traces"."subject_id" is not null;--> statement-breakpoint
CREATE INDEX "agent_run_traces_thread_idx" ON "agent_run_traces" USING btree ("thread_id") WHERE "agent_run_traces"."thread_id" is not null;--> statement-breakpoint
ALTER TABLE "notification_preferences" ADD CONSTRAINT "notification_preferences_type_check" CHECK ("notification_preferences"."type" is null or "notification_preferences"."type" in ('lead_assigned', 'duplicate_found', 'call_due', 'quote_expiring', 'first_call_late', 'enquiry_routed', 'order_credit_held', 'whatsapp_reply_waiting', 'quote_accepted', 'whatsapp_quote_expired', 'whatsapp_quote_not_sent', 'missed_call', 'enquiry_attached', 'loan_rejected', 'project_order_cancelled', 'reservation_expiring', 'payments_not_planned', 'reorder_drafted', 'po_mail_not_sent', 'eway_bill_lapsing', 'eway_bill_lapsed', 'agent_acted', 'agent_demoted')) NOT VALID;--> statement-breakpoint
ALTER TABLE "notifications" ADD CONSTRAINT "notifications_type_check" CHECK ("notifications"."type" in ('lead_assigned', 'duplicate_found', 'call_due', 'quote_expiring', 'first_call_late', 'enquiry_routed', 'order_credit_held', 'whatsapp_reply_waiting', 'quote_accepted', 'whatsapp_quote_expired', 'whatsapp_quote_not_sent', 'missed_call', 'enquiry_attached', 'loan_rejected', 'project_order_cancelled', 'reservation_expiring', 'payments_not_planned', 'reorder_drafted', 'po_mail_not_sent', 'eway_bill_lapsing', 'eway_bill_lapsed', 'agent_acted', 'agent_demoted')) NOT VALID;--> statement-breakpoint
ALTER TABLE "notifications" ADD CONSTRAINT "notifications_subject_type_check" CHECK ("notifications"."subject_type" in ('opportunity', 'duplicate_candidate', 'task', 'quote', 'inbox_item', 'sales_order', 'whatsapp_thread', 'project', 'purchase_order', 'dispatch', 'agent_config')) NOT VALID;