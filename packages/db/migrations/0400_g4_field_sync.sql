ALTER TABLE "mobile_devices" ADD COLUMN "last_synced_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "mobile_devices" ADD COLUMN "sync_failures" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "mobile_devices" ADD COLUMN "sync_failing_since" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "mobile_devices" ADD COLUMN "photos_waiting" integer;--> statement-breakpoint
ALTER TABLE "mobile_devices" ADD COLUMN "oldest_photo_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "mobile_devices" ADD COLUMN "commands_waiting" integer;--> statement-breakpoint
ALTER TABLE "mobile_devices" ADD COLUMN "status_reported_at" timestamp with time zone;--> statement-breakpoint
CREATE INDEX "files_field_checking_idx" ON "files" USING btree ("created_at") WHERE "files"."purpose" in ('survey_photo', 'qc_photo', 'arrival_photo', 'signature', 'attendance_selfie', 'expense_receipt') and "files"."status" in ('pending', 'scanning', 'scanned', 'not_scanned', 'masked');--> statement-breakpoint
CREATE INDEX "files_field_refused_idx" ON "files" USING btree ("updated_at") WHERE "files"."purpose" in ('survey_photo', 'qc_photo', 'arrival_photo', 'signature', 'attendance_selfie', 'expense_receipt') and "files"."status" = 'rejected';--> statement-breakpoint
ALTER TABLE "mobile_devices" ADD CONSTRAINT "mobile_devices_sync_failures_check" CHECK ("mobile_devices"."sync_failures" >= 0 and ("mobile_devices"."sync_failures" = 0) = ("mobile_devices"."sync_failing_since" is null));--> statement-breakpoint
ALTER TABLE "mobile_devices" ADD CONSTRAINT "mobile_devices_field_status_check" CHECK (("mobile_devices"."status_reported_at" is null) = ("mobile_devices"."photos_waiting" is null)
          and ("mobile_devices"."status_reported_at" is null) = ("mobile_devices"."commands_waiting" is null)
          and ("mobile_devices"."photos_waiting" is null or "mobile_devices"."photos_waiting" >= 0)
          and ("mobile_devices"."commands_waiting" is null or "mobile_devices"."commands_waiting" >= 0)
          and ("mobile_devices"."oldest_photo_at" is null or coalesce("mobile_devices"."photos_waiting", 0) > 0));