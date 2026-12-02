ALTER TABLE "agent_actions" ADD COLUMN "result_id" uuid;--> statement-breakpoint
ALTER TABLE "agent_actions" ADD COLUMN "refusal_reason" text;--> statement-breakpoint
ALTER TABLE "agent_actions" ADD COLUMN "reversed_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "agent_actions" ADD COLUMN "reversed_by" uuid;--> statement-breakpoint
ALTER TABLE "agent_configs" ADD COLUMN "demoted_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "agent_configs" ADD COLUMN "demotion_cause" text;--> statement-breakpoint
ALTER TABLE "agent_actions" ADD CONSTRAINT "agent_actions_reversed_by_principals_id_fk" FOREIGN KEY ("reversed_by") REFERENCES "public"."principals"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "agent_actions_result_idx" ON "agent_actions" USING btree ("result_id") WHERE "agent_actions"."result_id" is not null;--> statement-breakpoint
CREATE INDEX "agent_actions_executed_idx" ON "agent_actions" USING btree ("entity_id","agent","action_type","created_at") WHERE "agent_actions"."state" = 'executed';--> statement-breakpoint
ALTER TABLE "agent_actions" ADD CONSTRAINT "agent_actions_result_check" CHECK ("agent_actions"."result_id" is null or ("agent_actions"."state" <> 'proposed' and "agent_actions"."state" <> 'shadowed' and "agent_actions"."state" <> 'approved' and "agent_actions"."state" <> 'rejected' and "agent_actions"."state" <> 'dismissed'));--> statement-breakpoint
ALTER TABLE "agent_actions" ADD CONSTRAINT "agent_actions_reversed_check" CHECK (("agent_actions"."reversed_at" is null) = ("agent_actions"."reversed_by" is null) and ("agent_actions"."reversed_at" is null or "agent_actions"."result_id" is not null));--> statement-breakpoint
ALTER TABLE "agent_actions" ADD CONSTRAINT "agent_actions_refusal_check" CHECK ("agent_actions"."refusal_reason" is null or ("agent_actions"."autonomy" <> 'shadow' and "agent_actions"."autonomy" <> 'suggest' and "agent_actions"."autonomy" <> 'automatic' and "agent_actions"."refusal_reason" ~ '^[a-z_]{1,64}$'));--> statement-breakpoint
ALTER TABLE "agent_configs" ADD CONSTRAINT "agent_configs_demotion_cause_check" CHECK ("agent_configs"."demotion_cause" in ('unedited_share_low', 'reversed'));--> statement-breakpoint
ALTER TABLE "agent_configs" ADD CONSTRAINT "agent_configs_demoted_check" CHECK (("agent_configs"."demoted_at" is null) = ("agent_configs"."demotion_cause" is null));