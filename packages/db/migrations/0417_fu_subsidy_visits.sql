ALTER TABLE "schedule_slots" ALTER COLUMN "milestone_id" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "schedule_slots" ADD COLUMN "subsidy_stage" text;--> statement-breakpoint
ALTER TABLE "schedule_slots" ADD CONSTRAINT "schedule_slots_purpose_check" CHECK (("schedule_slots"."milestone_id" is null) <> ("schedule_slots"."subsidy_stage" is null));--> statement-breakpoint
ALTER TABLE "schedule_slots" ADD CONSTRAINT "schedule_slots_subsidy_stage_check" CHECK ("schedule_slots"."subsidy_stage" is null or "schedule_slots"."subsidy_stage" in ('survey', 'installation', 'qc', 'net_metering'));