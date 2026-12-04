CREATE TABLE "project_signatures" (
	"id" uuid PRIMARY KEY NOT NULL,
	"entity_id" smallint NOT NULL,
	"project_id" uuid NOT NULL,
	"milestone_id" uuid NOT NULL,
	"file_id" uuid NOT NULL,
	"signer_name" text NOT NULL,
	"recorded_by" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "project_signatures_file_unique" UNIQUE("file_id"),
	CONSTRAINT "project_signatures_signer_check" CHECK (char_length("project_signatures"."signer_name") between 1 and 120)
);
--> statement-breakpoint
CREATE TABLE "survey_photos" (
	"id" uuid PRIMARY KEY NOT NULL,
	"entity_id" smallint NOT NULL,
	"survey_id" uuid NOT NULL,
	"project_id" uuid NOT NULL,
	"file_id" uuid NOT NULL,
	"requirement_code" text,
	"added_by" uuid NOT NULL,
	"added_at" timestamp with time zone DEFAULT now() NOT NULL,
	"removed_at" timestamp with time zone,
	"removed_by" uuid,
	CONSTRAINT "survey_photos_file_unique" UNIQUE("file_id"),
	CONSTRAINT "survey_photos_requirement_check" CHECK ("survey_photos"."requirement_code" is null or "survey_photos"."requirement_code" = 'site_photos'),
	CONSTRAINT "survey_photos_removed_check" CHECK (("survey_photos"."removed_at" is null) = ("survey_photos"."removed_by" is null))
);
--> statement-breakpoint
CREATE TABLE "surveys" (
	"id" uuid PRIMARY KEY NOT NULL,
	"entity_id" smallint NOT NULL,
	"project_id" uuid NOT NULL,
	"kind" text NOT NULL,
	"engineer_id" uuid NOT NULL,
	"answers_json" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"field_changed_at" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"state" text DEFAULT 'open' NOT NULL,
	"state_changed_at" timestamp with time zone DEFAULT now() NOT NULL,
	"submitted_at" timestamp with time zone,
	"submitted_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" uuid NOT NULL,
	"updated_by" uuid,
	CONSTRAINT "surveys_project_unique" UNIQUE("project_id"),
	CONSTRAINT "surveys_id_entity_unique" UNIQUE("id","entity_id"),
	CONSTRAINT "surveys_kind_check" CHECK ("surveys"."kind" in ('pump', 'rooftop')),
	CONSTRAINT "surveys_state_check" CHECK ("surveys"."state" in ('open', 'submitted')),
	CONSTRAINT "surveys_answers_check" CHECK (jsonb_typeof("surveys"."answers_json") = 'object'),
	CONSTRAINT "surveys_stamps_check" CHECK (jsonb_typeof("surveys"."field_changed_at") = 'object'),
	CONSTRAINT "surveys_submitted_check" CHECK (("surveys"."state" = 'submitted') = ("surveys"."submitted_at" is not null and "surveys"."submitted_by" is not null))
);
--> statement-breakpoint
ALTER TABLE "files" ADD COLUMN "captured_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "files" ADD COLUMN "captured_lat" numeric(9, 6);--> statement-breakpoint
ALTER TABLE "files" ADD COLUMN "captured_lng" numeric(9, 6);--> statement-breakpoint
ALTER TABLE "files" ADD COLUMN "captured_accuracy_m" integer;--> statement-breakpoint
ALTER TABLE "project_signatures" ADD CONSTRAINT "project_signatures_entity_id_entities_id_fk" FOREIGN KEY ("entity_id") REFERENCES "public"."entities"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "project_signatures" ADD CONSTRAINT "project_signatures_milestone_id_project_milestones_id_fk" FOREIGN KEY ("milestone_id") REFERENCES "public"."project_milestones"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "project_signatures" ADD CONSTRAINT "project_signatures_recorded_by_principals_id_fk" FOREIGN KEY ("recorded_by") REFERENCES "public"."principals"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "project_signatures" ADD CONSTRAINT "project_signatures_project_fk" FOREIGN KEY ("project_id","entity_id") REFERENCES "public"."projects"("id","entity_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "project_signatures" ADD CONSTRAINT "project_signatures_file_fk" FOREIGN KEY ("file_id","entity_id") REFERENCES "public"."files"("id","entity_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "survey_photos" ADD CONSTRAINT "survey_photos_entity_id_entities_id_fk" FOREIGN KEY ("entity_id") REFERENCES "public"."entities"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "survey_photos" ADD CONSTRAINT "survey_photos_added_by_principals_id_fk" FOREIGN KEY ("added_by") REFERENCES "public"."principals"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "survey_photos" ADD CONSTRAINT "survey_photos_removed_by_principals_id_fk" FOREIGN KEY ("removed_by") REFERENCES "public"."principals"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "survey_photos" ADD CONSTRAINT "survey_photos_survey_fk" FOREIGN KEY ("survey_id","entity_id") REFERENCES "public"."surveys"("id","entity_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "survey_photos" ADD CONSTRAINT "survey_photos_project_fk" FOREIGN KEY ("project_id","entity_id") REFERENCES "public"."projects"("id","entity_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "survey_photos" ADD CONSTRAINT "survey_photos_file_fk" FOREIGN KEY ("file_id","entity_id") REFERENCES "public"."files"("id","entity_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "surveys" ADD CONSTRAINT "surveys_entity_id_entities_id_fk" FOREIGN KEY ("entity_id") REFERENCES "public"."entities"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "surveys" ADD CONSTRAINT "surveys_engineer_id_principals_id_fk" FOREIGN KEY ("engineer_id") REFERENCES "public"."principals"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "surveys" ADD CONSTRAINT "surveys_submitted_by_principals_id_fk" FOREIGN KEY ("submitted_by") REFERENCES "public"."principals"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "surveys" ADD CONSTRAINT "surveys_created_by_principals_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."principals"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "surveys" ADD CONSTRAINT "surveys_updated_by_principals_id_fk" FOREIGN KEY ("updated_by") REFERENCES "public"."principals"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "surveys" ADD CONSTRAINT "surveys_project_fk" FOREIGN KEY ("project_id","entity_id") REFERENCES "public"."projects"("id","entity_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "project_signatures_project_idx" ON "project_signatures" USING btree ("project_id","created_at");--> statement-breakpoint
CREATE INDEX "project_signatures_milestone_idx" ON "project_signatures" USING btree ("milestone_id");--> statement-breakpoint
CREATE INDEX "survey_photos_survey_idx" ON "survey_photos" USING btree ("survey_id","added_at");--> statement-breakpoint
CREATE INDEX "survey_photos_project_idx" ON "survey_photos" USING btree ("project_id");--> statement-breakpoint
CREATE INDEX "surveys_engineer_idx" ON "surveys" USING btree ("engineer_id");--> statement-breakpoint
ALTER TABLE "files" ADD CONSTRAINT "files_captured_check" CHECK (("files"."captured_at" is null or "files"."purpose" in ('survey_photo', 'qc_photo', 'arrival_photo', 'signature'))
          and ("files"."captured_lat" is null) = ("files"."captured_lng" is null)
          and ("files"."captured_lat" is null or "files"."captured_at" is not null)
          and ("files"."captured_accuracy_m" is null or "files"."captured_lat" is not null)
          and ("files"."captured_lat" is null or "files"."captured_lat" between -90 and 90)
          and ("files"."captured_lng" is null or "files"."captured_lng" between -180 and 180)
          and ("files"."captured_accuracy_m" is null or "files"."captured_accuracy_m" between 0 and 100000)) NOT VALID;