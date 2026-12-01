ALTER TABLE "visit_offers" ADD COLUMN "action_id" uuid;--> statement-breakpoint
ALTER TABLE "visit_offers" ADD CONSTRAINT "visit_offers_action_id_agent_actions_id_fk" FOREIGN KEY ("action_id") REFERENCES "public"."agent_actions"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "visit_offers_action_idx" ON "visit_offers" USING btree ("action_id");--> statement-breakpoint
CREATE UNIQUE INDEX "visit_offers_batch_chosen_unique" ON "visit_offers" USING btree ("batch_id") WHERE "visit_offers"."chosen_at" is not null;