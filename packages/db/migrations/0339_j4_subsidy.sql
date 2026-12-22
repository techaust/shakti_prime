CREATE TABLE "subsidy_applications" (
	"id" uuid PRIMARY KEY NOT NULL,
	"entity_id" smallint NOT NULL,
	"project_id" uuid NOT NULL,
	"state" text DEFAULT 'survey' NOT NULL,
	"state_changed_at" timestamp with time zone DEFAULT now() NOT NULL,
	"load_enhancement_required" boolean DEFAULT false NOT NULL,
	"portal_application_no" text,
	"consumer_no" text,
	"discom" text,
	"sanctioned_load_kw" numeric(8, 2),
	"sanctioned_load_locked_at" timestamp with time zone,
	"registered_on" date,
	"feasibility_approved_on" date,
	"net_meter_installed_on" date,
	"inspected_on" date,
	"subsidy_credited_on" date,
	"cancel_reason" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" uuid NOT NULL,
	"updated_by" uuid,
	CONSTRAINT "subsidy_applications_project_unique" UNIQUE("project_id"),
	CONSTRAINT "subsidy_applications_id_project_entity_unique" UNIQUE("id","project_id","entity_id"),
	CONSTRAINT "subsidy_applications_state_check" CHECK ("subsidy_applications"."state" in ('survey', 'load_enhancement', 'portal_registration', 'feasibility', 'agreement', 'material', 'installation', 'qc', 'net_metering', 'dbt_tracking', 'completed', 'cancelled')),
	CONSTRAINT "subsidy_applications_load_check" CHECK ("subsidy_applications"."sanctioned_load_kw" is null or "subsidy_applications"."sanctioned_load_kw" > 0),
	CONSTRAINT "subsidy_applications_lock_check" CHECK ("subsidy_applications"."sanctioned_load_locked_at" is null or "subsidy_applications"."sanctioned_load_kw" is not null),
	CONSTRAINT "subsidy_applications_cancel_reason_check" CHECK (("subsidy_applications"."state" = 'cancelled') = ("subsidy_applications"."cancel_reason" is not null)),
	CONSTRAINT "subsidy_applications_credited_check" CHECK ("subsidy_applications"."state" <> 'completed' or "subsidy_applications"."subsidy_credited_on" is not null),
	CONSTRAINT "subsidy_applications_portal_no_check" CHECK ("subsidy_applications"."portal_application_no" is null or length("subsidy_applications"."portal_application_no") between 1 and 40),
	CONSTRAINT "subsidy_applications_consumer_no_check" CHECK ("subsidy_applications"."consumer_no" is null or length("subsidy_applications"."consumer_no") between 1 and 30),
	CONSTRAINT "subsidy_applications_discom_check" CHECK ("subsidy_applications"."discom" is null or length("subsidy_applications"."discom") between 1 and 80)
);
--> statement-breakpoint
CREATE TABLE "subsidy_gate_events" (
	"id" uuid PRIMARY KEY NOT NULL,
	"entity_id" smallint NOT NULL,
	"gate_id" uuid NOT NULL,
	"project_id" uuid NOT NULL,
	"event" text NOT NULL,
	"from_state" text NOT NULL,
	"to_state" text NOT NULL,
	"reason" text,
	"actor_id" uuid NOT NULL,
	"at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "subsidy_gate_events_event_check" CHECK ("subsidy_gate_events"."event" in ('submit', 'resubmit', 'approve', 'reject')),
	CONSTRAINT "subsidy_gate_events_from_check" CHECK ("subsidy_gate_events"."from_state" in ('pending', 'submitted', 'rejected')),
	CONSTRAINT "subsidy_gate_events_to_check" CHECK ("subsidy_gate_events"."to_state" in ('submitted', 'approved', 'rejected')),
	CONSTRAINT "subsidy_gate_events_reason_check" CHECK (("subsidy_gate_events"."event" = 'reject') = ("subsidy_gate_events"."reason" is not null))
);
--> statement-breakpoint
CREATE TABLE "subsidy_gates" (
	"id" uuid PRIMARY KEY NOT NULL,
	"entity_id" smallint NOT NULL,
	"application_id" uuid NOT NULL,
	"project_id" uuid NOT NULL,
	"gate" text NOT NULL,
	"position" smallint NOT NULL,
	"state" text DEFAULT 'pending' NOT NULL,
	"state_changed_at" timestamp with time zone DEFAULT now() NOT NULL,
	"submitted_at" timestamp with time zone,
	"submitted_by" uuid,
	"decided_at" timestamp with time zone,
	"decided_by" uuid,
	"rejection_reason" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "subsidy_gates_gate_unique" UNIQUE("application_id","gate"),
	CONSTRAINT "subsidy_gates_id_entity_unique" UNIQUE("id","entity_id"),
	CONSTRAINT "subsidy_gates_gate_check" CHECK ("subsidy_gates"."gate" in ('portal_registration', 'feasibility', 'net_metering')),
	CONSTRAINT "subsidy_gates_state_check" CHECK ("subsidy_gates"."state" in ('pending', 'submitted', 'approved', 'rejected')),
	CONSTRAINT "subsidy_gates_position_check" CHECK ("subsidy_gates"."position" >= 1),
	CONSTRAINT "subsidy_gates_submitted_check" CHECK (("subsidy_gates"."state" = 'pending') = ("subsidy_gates"."submitted_at" is null and "subsidy_gates"."submitted_by" is null)),
	CONSTRAINT "subsidy_gates_decided_check" CHECK (("subsidy_gates"."state" in ('approved', 'rejected')) = ("subsidy_gates"."decided_at" is not null and "subsidy_gates"."decided_by" is not null)),
	CONSTRAINT "subsidy_gates_rejection_check" CHECK (("subsidy_gates"."state" = 'rejected') = ("subsidy_gates"."rejection_reason" is not null)),
	CONSTRAINT "subsidy_gates_approver_check" CHECK ("subsidy_gates"."state" <> 'approved' or "subsidy_gates"."decided_by" <> "subsidy_gates"."submitted_by")
);
--> statement-breakpoint
ALTER TABLE "subsidy_applications" ADD CONSTRAINT "subsidy_applications_entity_id_entities_id_fk" FOREIGN KEY ("entity_id") REFERENCES "public"."entities"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "subsidy_applications" ADD CONSTRAINT "subsidy_applications_created_by_principals_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."principals"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "subsidy_applications" ADD CONSTRAINT "subsidy_applications_updated_by_principals_id_fk" FOREIGN KEY ("updated_by") REFERENCES "public"."principals"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "subsidy_applications" ADD CONSTRAINT "subsidy_applications_project_fk" FOREIGN KEY ("project_id","entity_id") REFERENCES "public"."projects"("id","entity_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "subsidy_gate_events" ADD CONSTRAINT "subsidy_gate_events_entity_id_entities_id_fk" FOREIGN KEY ("entity_id") REFERENCES "public"."entities"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "subsidy_gate_events" ADD CONSTRAINT "subsidy_gate_events_actor_id_principals_id_fk" FOREIGN KEY ("actor_id") REFERENCES "public"."principals"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "subsidy_gate_events" ADD CONSTRAINT "subsidy_gate_events_gate_fk" FOREIGN KEY ("gate_id","entity_id") REFERENCES "public"."subsidy_gates"("id","entity_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "subsidy_gate_events" ADD CONSTRAINT "subsidy_gate_events_project_fk" FOREIGN KEY ("project_id","entity_id") REFERENCES "public"."projects"("id","entity_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "subsidy_gates" ADD CONSTRAINT "subsidy_gates_entity_id_entities_id_fk" FOREIGN KEY ("entity_id") REFERENCES "public"."entities"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "subsidy_gates" ADD CONSTRAINT "subsidy_gates_submitted_by_principals_id_fk" FOREIGN KEY ("submitted_by") REFERENCES "public"."principals"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "subsidy_gates" ADD CONSTRAINT "subsidy_gates_decided_by_principals_id_fk" FOREIGN KEY ("decided_by") REFERENCES "public"."principals"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "subsidy_gates" ADD CONSTRAINT "subsidy_gates_application_fk" FOREIGN KEY ("application_id","project_id","entity_id") REFERENCES "public"."subsidy_applications"("id","project_id","entity_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "subsidy_gates" ADD CONSTRAINT "subsidy_gates_project_fk" FOREIGN KEY ("project_id","entity_id") REFERENCES "public"."projects"("id","entity_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "subsidy_applications_entity_state_idx" ON "subsidy_applications" USING btree ("entity_id","state","state_changed_at");--> statement-breakpoint
CREATE INDEX "subsidy_gate_events_project_idx" ON "subsidy_gate_events" USING btree ("project_id","at");--> statement-breakpoint
CREATE INDEX "subsidy_gate_events_gate_idx" ON "subsidy_gate_events" USING btree ("gate_id");--> statement-breakpoint
CREATE INDEX "subsidy_gates_project_idx" ON "subsidy_gates" USING btree ("project_id");--> statement-breakpoint
CREATE INDEX "subsidy_gates_entity_state_idx" ON "subsidy_gates" USING btree ("entity_id","state","state_changed_at");