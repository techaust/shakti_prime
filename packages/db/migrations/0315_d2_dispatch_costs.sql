CREATE TABLE "dispatch_costs" (
	"dispatch_id" uuid PRIMARY KEY NOT NULL,
	"entity_id" smallint NOT NULL,
	"consignment_value" numeric(14, 2) NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "dispatch_costs_value_check" CHECK ("dispatch_costs"."consignment_value" > 0)
);
--> statement-breakpoint
ALTER TABLE "dispatches" DROP CONSTRAINT "dispatches_value_check";--> statement-breakpoint
ALTER TABLE "dispatch_costs" ADD CONSTRAINT "dispatch_costs_entity_id_entities_id_fk" FOREIGN KEY ("entity_id") REFERENCES "public"."entities"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "dispatch_costs" ADD CONSTRAINT "dispatch_costs_dispatch_fk" FOREIGN KEY ("dispatch_id","entity_id") REFERENCES "public"."dispatches"("id","entity_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
-- D2 fix round 2 (review finding 7): a transfer's value is a cost and moves to dispatch_costs,
-- which only a holder of finance.cost.read reads; dispatches keeps a sale's value only.
INSERT INTO "dispatch_costs" ("dispatch_id", "entity_id", "consignment_value", "created_at")
SELECT "id", "entity_id", "consignment_value", "updated_at" FROM "dispatches"
 WHERE "kind" = 'transfer' AND "consignment_value" > 0;--> statement-breakpoint
UPDATE "dispatches" SET "consignment_value" = NULL
 WHERE "kind" = 'transfer' AND "consignment_value" IS NOT NULL;--> statement-breakpoint
ALTER TABLE "dispatches" ADD CONSTRAINT "dispatches_value_check" CHECK (("dispatches"."kind" = 'transfer' and "dispatches"."consignment_value" is null)
          or ("dispatches"."kind" <> 'transfer'
              and ("dispatches"."state" = 'cancelled'
                   or ("dispatches"."state" in ('ready', 'in_transit', 'delivered')) = ("dispatches"."consignment_value" is not null))
              and ("dispatches"."consignment_value" is null or "dispatches"."consignment_value" >= 0))) NOT VALID;--> statement-breakpoint
-- Added NOT VALID, then validated: the validation takes only a SHARE UPDATE EXCLUSIVE lock, so
-- reads and writes of dispatches go on while it scans (audit 2026-10, DATA-5).
ALTER TABLE "dispatches" VALIDATE CONSTRAINT "dispatches_value_check";