ALTER TABLE "attendance_events" ALTER COLUMN "lat" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "attendance_events" ALTER COLUMN "lng" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "attendance_events" ALTER COLUMN "accuracy_m" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "attendance_events" ADD CONSTRAINT "attendance_events_geo_check" CHECK (("attendance_events"."lat" is not null and "attendance_events"."lng" is not null and "attendance_events"."accuracy_m" is not null)
          or ("attendance_events"."lat" is null and "attendance_events"."lng" is null and "attendance_events"."accuracy_m" is null
              and "attendance_events"."distance_m" is null and "attendance_events"."attendance_site_id" is null)) NOT VALID;