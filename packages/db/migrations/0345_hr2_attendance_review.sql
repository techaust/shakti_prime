-- HR2: a review names its check-in with the company, so the unique key comes before the reviews' foreign key.
ALTER TABLE "attendance_events" ADD CONSTRAINT "attendance_events_id_entity_unique" UNIQUE("id","entity_id");--> statement-breakpoint
CREATE TABLE "attendance_event_reviews" (
	"id" uuid PRIMARY KEY NOT NULL,
	"entity_id" smallint NOT NULL,
	"event_id" uuid NOT NULL,
	"decision" text NOT NULL,
	"note" text,
	"decided_by" uuid NOT NULL,
	"decided_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "attendance_event_reviews_decision_check" CHECK ("attendance_event_reviews"."decision" in ('accepted', 'rejected')),
	CONSTRAINT "attendance_event_reviews_note_check" CHECK ("attendance_event_reviews"."note" is null or char_length("attendance_event_reviews"."note") between 3 and 300),
	CONSTRAINT "attendance_event_reviews_rejected_check" CHECK ("attendance_event_reviews"."decision" <> 'rejected' or "attendance_event_reviews"."note" is not null)
);
--> statement-breakpoint
CREATE TABLE "regularisations" (
	"id" uuid PRIMARY KEY NOT NULL,
	"entity_id" smallint NOT NULL,
	"employee_id" uuid NOT NULL,
	"on_date" date NOT NULL,
	"check_in_at" timestamp with time zone,
	"check_out_at" timestamp with time zone,
	"reason" text NOT NULL,
	"state" text DEFAULT 'requested' NOT NULL,
	"requested_by" uuid NOT NULL,
	"decided_by" uuid,
	"decided_at" timestamp with time zone,
	"decision_note" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_by" uuid,
	CONSTRAINT "regularisations_id_entity_unique" UNIQUE("id","entity_id"),
	CONSTRAINT "regularisations_state_check" CHECK ("regularisations"."state" in ('requested', 'approved', 'rejected', 'cancelled')),
	CONSTRAINT "regularisations_decided_check" CHECK (("regularisations"."state" = 'requested') = ("regularisations"."decided_by" is null and "regularisations"."decided_at" is null)),
	CONSTRAINT "regularisations_rejected_check" CHECK (("regularisations"."state" = 'rejected') = ("regularisations"."decision_note" is not null)),
	CONSTRAINT "regularisations_times_check" CHECK ("regularisations"."check_in_at" is not null or "regularisations"."check_out_at" is not null),
	CONSTRAINT "regularisations_order_check" CHECK ("regularisations"."check_in_at" is null or "regularisations"."check_out_at" is null or "regularisations"."check_in_at" < "regularisations"."check_out_at"),
	CONSTRAINT "regularisations_reason_check" CHECK (char_length("regularisations"."reason") between 3 and 300),
	CONSTRAINT "regularisations_decision_note_check" CHECK ("regularisations"."decision_note" is null or char_length("regularisations"."decision_note") between 3 and 300)
);
--> statement-breakpoint
ALTER TABLE "attendance_event_reviews" ADD CONSTRAINT "attendance_event_reviews_entity_id_entities_id_fk" FOREIGN KEY ("entity_id") REFERENCES "public"."entities"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "attendance_event_reviews" ADD CONSTRAINT "attendance_event_reviews_decided_by_principals_id_fk" FOREIGN KEY ("decided_by") REFERENCES "public"."principals"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "attendance_event_reviews" ADD CONSTRAINT "attendance_event_reviews_event_fk" FOREIGN KEY ("event_id","entity_id") REFERENCES "public"."attendance_events"("id","entity_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "regularisations" ADD CONSTRAINT "regularisations_entity_id_entities_id_fk" FOREIGN KEY ("entity_id") REFERENCES "public"."entities"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "regularisations" ADD CONSTRAINT "regularisations_requested_by_principals_id_fk" FOREIGN KEY ("requested_by") REFERENCES "public"."principals"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "regularisations" ADD CONSTRAINT "regularisations_decided_by_principals_id_fk" FOREIGN KEY ("decided_by") REFERENCES "public"."principals"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "regularisations" ADD CONSTRAINT "regularisations_updated_by_principals_id_fk" FOREIGN KEY ("updated_by") REFERENCES "public"."principals"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "regularisations" ADD CONSTRAINT "regularisations_employee_fk" FOREIGN KEY ("employee_id","entity_id") REFERENCES "public"."employees"("id","entity_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "attendance_event_reviews_event_unique" ON "attendance_event_reviews" USING btree ("event_id");--> statement-breakpoint
CREATE INDEX "regularisations_waiting_idx" ON "regularisations" USING btree ("entity_id","state","on_date","id");--> statement-breakpoint
CREATE INDEX "regularisations_employee_idx" ON "regularisations" USING btree ("employee_id","on_date");--> statement-breakpoint
CREATE UNIQUE INDEX "regularisations_one_waiting" ON "regularisations" USING btree ("employee_id","on_date") WHERE "regularisations"."state" = 'requested';--> statement-breakpoint
CREATE INDEX "attendance_events_review_queue_idx" ON "attendance_events" USING btree ("entity_id","occurred_at","id") WHERE "attendance_events"."needs_review";
