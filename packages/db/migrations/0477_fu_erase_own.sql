CREATE TABLE "privacy_request_items" (
	"id" uuid PRIMARY KEY NOT NULL,
	"entity_id" smallint NOT NULL,
	"request_id" uuid NOT NULL,
	"kind" text NOT NULL,
	"record_id" uuid NOT NULL,
	"choice" text,
	"said" text,
	"order_id" uuid,
	"done_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" uuid NOT NULL,
	"updated_by" uuid,
	CONSTRAINT "privacy_request_items_record_unique" UNIQUE("request_id","kind","record_id"),
	CONSTRAINT "privacy_request_items_kind_check" CHECK ("privacy_request_items"."kind" in ('customer', 'lead', 'site', 'note', 'task', 'document', 'upload', 'chat', 'call', 'enquiry_note', 'quote')),
	CONSTRAINT "privacy_request_items_choice_check" CHECK ("privacy_request_items"."choice" in ('erase', 'keep')),
	CONSTRAINT "privacy_request_items_why_check" CHECK (("privacy_request_items"."choice" is not null or "privacy_request_items"."order_id" is not null)
          and ("privacy_request_items"."done_at" is null or "privacy_request_items"."order_id" is not null))
);
--> statement-breakpoint
ALTER TABLE "notification_preferences" DROP CONSTRAINT "notification_preferences_type_check";--> statement-breakpoint
ALTER TABLE "notifications" DROP CONSTRAINT "notifications_type_check";--> statement-breakpoint
ALTER TABLE "notifications" DROP CONSTRAINT "notifications_subject_type_check";--> statement-breakpoint
ALTER TABLE "privacy_requests" DROP CONSTRAINT "privacy_requests_erasure_check";--> statement-breakpoint
ALTER TABLE "privacy_requests" ADD COLUMN "ready_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "privacy_request_items" ADD CONSTRAINT "privacy_request_items_entity_id_entities_id_fk" FOREIGN KEY ("entity_id") REFERENCES "public"."entities"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "privacy_request_items" ADD CONSTRAINT "privacy_request_items_order_id_sales_orders_id_fk" FOREIGN KEY ("order_id") REFERENCES "public"."sales_orders"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "privacy_request_items" ADD CONSTRAINT "privacy_request_items_created_by_principals_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."principals"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "privacy_request_items" ADD CONSTRAINT "privacy_request_items_updated_by_principals_id_fk" FOREIGN KEY ("updated_by") REFERENCES "public"."principals"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "privacy_request_items" ADD CONSTRAINT "privacy_request_items_request_fk" FOREIGN KEY ("request_id","entity_id") REFERENCES "public"."privacy_requests"("id","entity_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "privacy_request_items_order_idx" ON "privacy_request_items" USING btree ("order_id") WHERE "privacy_request_items"."order_id" is not null;--> statement-breakpoint
ALTER TABLE "notification_preferences" ADD CONSTRAINT "notification_preferences_type_check" CHECK ("notification_preferences"."type" is null or "notification_preferences"."type" in ('lead_assigned', 'duplicate_found', 'call_due', 'quote_expiring', 'first_call_late', 'enquiry_routed', 'order_credit_held', 'whatsapp_reply_waiting', 'quote_accepted', 'whatsapp_quote_expired', 'whatsapp_quote_not_sent', 'missed_call', 'enquiry_attached', 'loan_rejected', 'project_order_cancelled', 'reservation_expiring', 'payments_not_planned', 'reorder_drafted', 'po_mail_not_sent', 'eway_bill_lapsing', 'eway_bill_lapsed', 'agent_acted', 'agent_demoted', 'feedback_received', 'cmc_year_due', 'cmc_ending', 'project_step_late', 'visit_assigned', 'visit_cancelled', 'qc_rejected', 'material_dispatched', 'chief_briefing', 'visit_cancel_not_told', 'erasure_ready'));--> statement-breakpoint
ALTER TABLE "notifications" ADD CONSTRAINT "notifications_type_check" CHECK ("notifications"."type" in ('lead_assigned', 'duplicate_found', 'call_due', 'quote_expiring', 'first_call_late', 'enquiry_routed', 'order_credit_held', 'whatsapp_reply_waiting', 'quote_accepted', 'whatsapp_quote_expired', 'whatsapp_quote_not_sent', 'missed_call', 'enquiry_attached', 'loan_rejected', 'project_order_cancelled', 'reservation_expiring', 'payments_not_planned', 'reorder_drafted', 'po_mail_not_sent', 'eway_bill_lapsing', 'eway_bill_lapsed', 'agent_acted', 'agent_demoted', 'feedback_received', 'cmc_year_due', 'cmc_ending', 'project_step_late', 'visit_assigned', 'visit_cancelled', 'qc_rejected', 'material_dispatched', 'chief_briefing', 'visit_cancel_not_told', 'erasure_ready'));--> statement-breakpoint
ALTER TABLE "notifications" ADD CONSTRAINT "notifications_subject_type_check" CHECK ("notifications"."subject_type" in ('opportunity', 'duplicate_candidate', 'task', 'quote', 'inbox_item', 'sales_order', 'whatsapp_thread', 'project', 'purchase_order', 'dispatch', 'agent_config', 'feedback', 'project_sla_alert', 'chief_briefing', 'privacy_request'));--> statement-breakpoint
ALTER TABLE "privacy_requests" ADD CONSTRAINT "privacy_requests_erasure_check" CHECK (("privacy_requests"."kind" = 'erasure' or "privacy_requests"."erased_at" is null)
          and (("privacy_requests"."erased_at" is null) = ("privacy_requests"."erasure_json" is null))
          and ("privacy_requests"."ready_at" is null or "privacy_requests"."erased_at" is not null));