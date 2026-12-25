CREATE TABLE "team_membership_changes" (
	"id" uuid PRIMARY KEY NOT NULL,
	"entity_id" smallint NOT NULL,
	"user_id" uuid NOT NULL,
	"team_id" uuid,
	"from_at" timestamp with time zone NOT NULL,
	"changed_by" uuid,
	CONSTRAINT "team_membership_changes_person_key" UNIQUE("entity_id","user_id","from_at")
);
--> statement-breakpoint
ALTER TABLE "team_membership_changes" ADD CONSTRAINT "team_membership_changes_entity_id_entities_id_fk" FOREIGN KEY ("entity_id") REFERENCES "public"."entities"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "team_membership_changes" ADD CONSTRAINT "team_membership_changes_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "team_membership_changes" ADD CONSTRAINT "team_membership_changes_team_id_teams_id_fk" FOREIGN KEY ("team_id") REFERENCES "public"."teams"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "team_membership_changes" ADD CONSTRAINT "team_membership_changes_changed_by_principals_id_fk" FOREIGN KEY ("changed_by") REFERENCES "public"."principals"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "team_membership_changes_team_idx" ON "team_membership_changes" USING btree ("entity_id","team_id","from_at");--> statement-breakpoint
CREATE INDEX "team_membership_changes_user_idx" ON "team_membership_changes" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "team_membership_changes_changed_by_idx" ON "team_membership_changes" USING btree ("changed_by");