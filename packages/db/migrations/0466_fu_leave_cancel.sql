ALTER TABLE "leave_balances" DROP CONSTRAINT "leave_balances_kind_check";--> statement-breakpoint
ALTER TABLE "leave_balances" DROP CONSTRAINT "leave_balances_days_check";--> statement-breakpoint
ALTER TABLE "leave_balances" DROP CONSTRAINT "leave_balances_source_check";--> statement-breakpoint
ALTER TABLE "leave_requests" ADD COLUMN "withdrawn_by" uuid;--> statement-breakpoint
ALTER TABLE "leave_requests" ADD COLUMN "withdrawn_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "leave_requests" ADD COLUMN "withdraw_reason" text;--> statement-breakpoint
ALTER TABLE "leave_requests" ADD COLUMN "approved_to_date" date;--> statement-breakpoint
ALTER TABLE "leave_requests" ADD CONSTRAINT "leave_requests_withdrawn_by_principals_id_fk" FOREIGN KEY ("withdrawn_by") REFERENCES "public"."principals"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "leave_balances_request_idx" ON "leave_balances" USING btree ("leave_request_id") WHERE "leave_balances"."leave_request_id" is not null;--> statement-breakpoint
ALTER TABLE "leave_balances" ADD CONSTRAINT "leave_balances_kind_check" CHECK ("leave_balances"."kind" in ('grant', 'use', 'return', 'adjust')) NOT VALID;--> statement-breakpoint
ALTER TABLE "leave_balances" ADD CONSTRAINT "leave_balances_days_check" CHECK ("leave_balances"."days" <> 0 and abs("leave_balances"."days") <= 366 and "leave_balances"."days" * 2 = trunc("leave_balances"."days" * 2)
          and ("leave_balances"."kind" not in ('grant', 'return') or "leave_balances"."days" > 0)
          and ("leave_balances"."kind" <> 'use' or "leave_balances"."days" < 0)) NOT VALID;--> statement-breakpoint
ALTER TABLE "leave_balances" ADD CONSTRAINT "leave_balances_source_check" CHECK (("leave_balances"."kind" in ('use', 'return')) = ("leave_balances"."leave_request_id" is not null)
          and ("leave_balances"."kind" = 'use' or "leave_balances"."reason" is not null)) NOT VALID;--> statement-breakpoint
ALTER TABLE "leave_requests" ADD CONSTRAINT "leave_requests_withdrawn_check" CHECK (("leave_requests"."withdrawn_by" is null and "leave_requests"."withdrawn_at" is null and "leave_requests"."withdraw_reason" is null
           and "leave_requests"."approved_to_date" is null)
          or ("leave_requests"."withdrawn_by" is not null and "leave_requests"."withdrawn_at" is not null
              and "leave_requests"."withdraw_reason" is not null and "leave_requests"."approved_to_date" is not null
              and (("leave_requests"."state" = 'cancelled' and "leave_requests"."to_date" <= "leave_requests"."approved_to_date")
                   or ("leave_requests"."state" = 'approved' and "leave_requests"."to_date" < "leave_requests"."approved_to_date"))));--> statement-breakpoint
ALTER TABLE "leave_requests" ADD CONSTRAINT "leave_requests_withdraw_reason_check" CHECK ("leave_requests"."withdraw_reason" is null or char_length(btrim("leave_requests"."withdraw_reason")) between 1 and 300);