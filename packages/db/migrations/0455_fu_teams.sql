ALTER TABLE "tasks" ADD COLUMN "routed_reason" text;--> statement-breakpoint
CREATE UNIQUE INDEX "teams_live_name_unique" ON "teams" USING btree ("entity_id",lower(btrim("name"))) WHERE "teams"."archived_at" is null;--> statement-breakpoint
ALTER TABLE "tasks" ADD CONSTRAINT "tasks_routed_reason_check" CHECK ("tasks"."routed_reason" in ('no_team_lead'));