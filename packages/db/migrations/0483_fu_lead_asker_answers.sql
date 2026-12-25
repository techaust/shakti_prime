ALTER TABLE "privacy_request_items" DROP CONSTRAINT "privacy_request_items_kind_check";--> statement-breakpoint
ALTER TABLE "quotes" ADD COLUMN "message_stopped_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "quotes" ADD COLUMN "message_stopped_for" text;--> statement-breakpoint
ALTER TABLE "privacy_request_items" ADD CONSTRAINT "privacy_request_items_kind_check" CHECK ("privacy_request_items"."kind" in ('customer', 'lead', 'answers', 'site', 'note', 'task', 'document', 'upload', 'chat', 'call', 'enquiry_note', 'quote')) NOT VALID;--> statement-breakpoint
ALTER TABLE "quotes" ADD CONSTRAINT "quotes_message_stopped_check" CHECK (("quotes"."message_stopped_at" is null) = ("quotes"."message_stopped_for" is null)
       and ("quotes"."message_stopped_for" is null or "quotes"."message_stopped_for" in ('person_changed'))) NOT VALID;