ALTER TABLE "dispatches" DROP CONSTRAINT "dispatches_value_check";--> statement-breakpoint
ALTER TABLE "dispatches" ADD CONSTRAINT "dispatches_value_check" CHECK (("dispatches"."state" = 'cancelled'
           or ("dispatches"."state" in ('ready', 'in_transit', 'delivered')) = ("dispatches"."consignment_value" is not null))
          and ("dispatches"."consignment_value" is null or "dispatches"."consignment_value" >= 0)) NOT VALID;