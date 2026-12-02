CREATE TABLE "voice_commands" (
	"id" uuid PRIMARY KEY NOT NULL,
	"entity_id" smallint NOT NULL,
	"session_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"group_id" uuid NOT NULL,
	"action_type" text NOT NULL,
	"input_json" jsonb NOT NULL,
	"state" text DEFAULT 'proposed' NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"decided_at" timestamp with time zone,
	"result_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "voice_commands_action_type_check" CHECK ("voice_commands"."action_type" in ('crm.task.create', 'crm.opportunity.assign')),
	CONSTRAINT "voice_commands_state_check" CHECK ("voice_commands"."state" in ('proposed', 'confirmed', 'discarded')),
	CONSTRAINT "voice_commands_input_check" CHECK (jsonb_typeof("voice_commands"."input_json") = 'object' and pg_column_size("voice_commands"."input_json") <= 4000
      and "voice_commands"."input_json" ->> 'opportunityId' is not null),
	CONSTRAINT "voice_commands_expires_check" CHECK ("voice_commands"."expires_at" > "voice_commands"."created_at"),
	CONSTRAINT "voice_commands_decided_check" CHECK (("voice_commands"."state" = 'proposed') = ("voice_commands"."decided_at" is null)
      and ("voice_commands"."state" = 'confirmed') = ("voice_commands"."result_id" is not null))
);
--> statement-breakpoint
ALTER TABLE "voice_sessions" DROP CONSTRAINT "voice_sessions_mode_check";--> statement-breakpoint
ALTER TABLE "voice_commands" ADD CONSTRAINT "voice_commands_entity_id_entities_id_fk" FOREIGN KEY ("entity_id") REFERENCES "public"."entities"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "voice_commands" ADD CONSTRAINT "voice_commands_session_id_voice_sessions_id_fk" FOREIGN KEY ("session_id") REFERENCES "public"."voice_sessions"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "voice_commands" ADD CONSTRAINT "voice_commands_user_id_principals_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."principals"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "voice_commands_user_state_created_idx" ON "voice_commands" USING btree ("user_id","state","created_at" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "voice_commands_group_idx" ON "voice_commands" USING btree ("group_id");--> statement-breakpoint
CREATE INDEX "voice_commands_session_idx" ON "voice_commands" USING btree ("session_id");--> statement-breakpoint
CREATE INDEX "voice_commands_opportunity_idx" ON "voice_commands" USING btree (("input_json" ->> 'opportunityId'));--> statement-breakpoint
ALTER TABLE "voice_sessions" ADD CONSTRAINT "voice_sessions_mode_check" CHECK ("voice_sessions"."mode" in ('teach', 'ask', 'command')) NOT VALID;