DROP INDEX "notifications_unread_idx";--> statement-breakpoint
ALTER TABLE "notifications" ADD COLUMN "ended_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "notifications" ADD COLUMN "happened_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "notifications" ADD COLUMN "part_of" uuid;--> statement-breakpoint
CREATE INDEX "notifications_waiting_idx" ON "notifications" USING btree ("entity_id","user_id") WHERE "notifications"."read_at" is null and "notifications"."ended_at" is null;--> statement-breakpoint
CREATE INDEX "notifications_subject_idx" ON "notifications" USING btree ("subject_id") WHERE "notifications"."ended_at" is null;--> statement-breakpoint
CREATE INDEX "notifications_part_of_idx" ON "notifications" USING btree ("part_of") WHERE "notifications"."part_of" is not null;