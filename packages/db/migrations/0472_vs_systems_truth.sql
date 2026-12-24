ALTER TABLE "agent_configs" ADD COLUMN "stopped_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "agent_configs" ADD COLUMN "stopped_by" uuid;--> statement-breakpoint
ALTER TABLE "tally_connector_companies" ADD COLUMN "unreachable_since" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "agent_configs" ADD CONSTRAINT "agent_configs_stopped_by_principals_id_fk" FOREIGN KEY ("stopped_by") REFERENCES "public"."principals"("id") ON DELETE no action ON UPDATE no action;