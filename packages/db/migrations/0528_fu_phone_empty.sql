ALTER TABLE "mobile_devices" ADD COLUMN "empty_asked_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "mobile_devices" ADD COLUMN "empty_asked_by" uuid;--> statement-breakpoint
ALTER TABLE "mobile_devices" ADD COLUMN "empty_told_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "mobile_devices" ADD COLUMN "emptied_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "mobile_devices" ADD COLUMN "emptied_changes" integer;--> statement-breakpoint
ALTER TABLE "mobile_devices" ADD COLUMN "emptied_photos" integer;--> statement-breakpoint
ALTER TABLE "mobile_devices" ADD CONSTRAINT "mobile_devices_empty_asked_by_principals_id_fk" FOREIGN KEY ("empty_asked_by") REFERENCES "public"."principals"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "mobile_devices_empty_asked_by_idx" ON "mobile_devices" USING btree ("empty_asked_by") WHERE "mobile_devices"."empty_asked_by" is not null;--> statement-breakpoint
CREATE INDEX "mobile_devices_device_idx" ON "mobile_devices" USING btree ("device_id");--> statement-breakpoint
ALTER TABLE "mobile_devices" ADD CONSTRAINT "mobile_devices_empty_asked_check" CHECK (("mobile_devices"."empty_asked_at" is null) = ("mobile_devices"."empty_asked_by" is null)
          and ("mobile_devices"."empty_asked_at" is null or "mobile_devices"."revoked_at" is not null)) NOT VALID;--> statement-breakpoint
ALTER TABLE "mobile_devices" ADD CONSTRAINT "mobile_devices_empty_told_check" CHECK (("mobile_devices"."empty_told_at" is null or "mobile_devices"."empty_asked_at" is not null)
          and ("mobile_devices"."emptied_at" is null or "mobile_devices"."empty_told_at" is not null)) NOT VALID;--> statement-breakpoint
ALTER TABLE "mobile_devices" ADD CONSTRAINT "mobile_devices_emptied_check" CHECK (("mobile_devices"."emptied_at" is not null or "mobile_devices"."emptied_changes" is null)
          and ("mobile_devices"."emptied_changes" is null) = ("mobile_devices"."emptied_photos" is null)
          and ("mobile_devices"."emptied_changes" is null or "mobile_devices"."emptied_changes" >= 0)
          and ("mobile_devices"."emptied_photos" is null or "mobile_devices"."emptied_photos" >= 0)) NOT VALID;