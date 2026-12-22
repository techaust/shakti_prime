ALTER TABLE "attendance_events" ALTER COLUMN "lat" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "attendance_events" ALTER COLUMN "lng" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "attendance_events" ALTER COLUMN "accuracy_m" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "attendance_events" ADD CONSTRAINT "attendance_events_geo_check" CHECK (num_nonnulls("attendance_events"."lat", "attendance_events"."lng", "attendance_events"."accuracy_m") in (0, 3)
          and ("attendance_events"."lat" is not null or ("attendance_events"."distance_m" is null and "attendance_events"."attendance_site_id" is null))) NOT VALID;