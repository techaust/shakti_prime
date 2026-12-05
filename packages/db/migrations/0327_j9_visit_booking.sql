CREATE TABLE "visit_offers" (
	"id" uuid PRIMARY KEY NOT NULL,
	"entity_id" smallint NOT NULL,
	"thread_id" uuid NOT NULL,
	"project_id" uuid NOT NULL,
	"milestone_id" uuid NOT NULL,
	"batch_id" uuid NOT NULL,
	"position" smallint NOT NULL,
	"engineer_id" uuid NOT NULL,
	"starts_at" timestamp with time zone NOT NULL,
	"ends_at" timestamp with time zone NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"chosen_at" timestamp with time zone,
	"slot_id" uuid,
	"created_by" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "visit_offers_batch_position_unique" UNIQUE("batch_id","position"),
	CONSTRAINT "visit_offers_position_check" CHECK ("visit_offers"."position" between 1 and 3),
	CONSTRAINT "visit_offers_time_check" CHECK ("visit_offers"."ends_at" > "visit_offers"."starts_at"),
	CONSTRAINT "visit_offers_expiry_check" CHECK ("visit_offers"."expires_at" > "visit_offers"."created_at"),
	CONSTRAINT "visit_offers_chosen_check" CHECK (("visit_offers"."chosen_at" is null) = ("visit_offers"."slot_id" is null))
);
--> statement-breakpoint
ALTER TABLE "whatsapp_milestone_sends" DROP CONSTRAINT "whatsapp_milestone_sends_subject_unique";--> statement-breakpoint
ALTER TABLE "whatsapp_milestone_sends" DROP CONSTRAINT "whatsapp_milestone_sends_subject_kind_check";--> statement-breakpoint
ALTER TABLE "whatsapp_milestone_sends" ADD COLUMN "occasion" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "visit_offers" ADD CONSTRAINT "visit_offers_entity_id_entities_id_fk" FOREIGN KEY ("entity_id") REFERENCES "public"."entities"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "visit_offers" ADD CONSTRAINT "visit_offers_milestone_id_project_milestones_id_fk" FOREIGN KEY ("milestone_id") REFERENCES "public"."project_milestones"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "visit_offers" ADD CONSTRAINT "visit_offers_engineer_id_principals_id_fk" FOREIGN KEY ("engineer_id") REFERENCES "public"."principals"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "visit_offers" ADD CONSTRAINT "visit_offers_slot_id_schedule_slots_id_fk" FOREIGN KEY ("slot_id") REFERENCES "public"."schedule_slots"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "visit_offers" ADD CONSTRAINT "visit_offers_created_by_principals_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."principals"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "visit_offers" ADD CONSTRAINT "visit_offers_thread_fk" FOREIGN KEY ("thread_id","entity_id") REFERENCES "public"."whatsapp_threads"("id","entity_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "visit_offers" ADD CONSTRAINT "visit_offers_project_fk" FOREIGN KEY ("project_id","entity_id") REFERENCES "public"."projects"("id","entity_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "visit_offers_thread_created_idx" ON "visit_offers" USING btree ("thread_id","created_at");--> statement-breakpoint
CREATE INDEX "visit_offers_project_idx" ON "visit_offers" USING btree ("project_id");--> statement-breakpoint
CREATE INDEX "visit_offers_milestone_idx" ON "visit_offers" USING btree ("milestone_id");--> statement-breakpoint
CREATE INDEX "visit_offers_engineer_idx" ON "visit_offers" USING btree ("engineer_id");--> statement-breakpoint
CREATE INDEX "visit_offers_slot_idx" ON "visit_offers" USING btree ("slot_id");--> statement-breakpoint
ALTER TABLE "whatsapp_milestone_sends" ADD CONSTRAINT "whatsapp_milestone_sends_subject_unique" UNIQUE("milestone","subject_kind","subject_id","occasion");--> statement-breakpoint
ALTER TABLE "whatsapp_milestone_sends" ADD CONSTRAINT "whatsapp_milestone_sends_subject_kind_check" CHECK ("whatsapp_milestone_sends"."subject_kind" in ('quote', 'sales_order', 'dispatch', 'project')) NOT VALID;