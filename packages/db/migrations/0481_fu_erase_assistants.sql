ALTER TABLE "agent_runs" ADD COLUMN "thread_id" uuid;--> statement-breakpoint
ALTER TABLE "agent_runs" ADD COLUMN "provider_call_id" uuid;--> statement-breakpoint
ALTER TABLE "provider_calls" ADD COLUMN "erased_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "whatsapp_threads" ADD COLUMN "stopped_digest" text;--> statement-breakpoint
ALTER TABLE "privacy_request_items" DROP CONSTRAINT "privacy_request_items_choice_check";--> statement-breakpoint
ALTER TABLE "privacy_request_items" ADD CONSTRAINT "privacy_request_items_choice_check" CHECK ("privacy_request_items"."choice" in ('erase', 'keep', 'theirs', 'not_theirs'));--> statement-breakpoint
CREATE INDEX "agent_runs_thread_idx" ON "agent_runs" USING btree ("thread_id") WHERE "agent_runs"."thread_id" is not null;--> statement-breakpoint
CREATE INDEX "agent_runs_provider_call_idx" ON "agent_runs" USING btree ("provider_call_id") WHERE "agent_runs"."provider_call_id" is not null;--> statement-breakpoint
CREATE INDEX "whatsapp_threads_stopped_idx" ON "whatsapp_threads" USING btree ("stopped_digest") WHERE "whatsapp_threads"."stopped_digest" is not null;--> statement-breakpoint
ALTER TABLE "whatsapp_threads" ADD CONSTRAINT "whatsapp_threads_stopped_digest_check" CHECK ("whatsapp_threads"."stopped_digest" is null or ("whatsapp_threads"."wa_id" is null and "whatsapp_threads"."opted_out_at" is not null));