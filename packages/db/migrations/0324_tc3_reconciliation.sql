CREATE TABLE "payments" (
	"id" uuid PRIMARY KEY NOT NULL,
	"entity_id" smallint NOT NULL,
	"account_id" uuid NOT NULL,
	"sales_order_id" uuid NOT NULL,
	"payment_milestone_id" uuid NOT NULL,
	"tally_voucher_id" uuid NOT NULL,
	"reconciliation_link_id" uuid NOT NULL,
	"source" text NOT NULL,
	"amount" numeric(14, 2) NOT NULL,
	"paid_on" date NOT NULL,
	"reverses_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" uuid NOT NULL,
	CONSTRAINT "payments_reverses_unique" UNIQUE("reverses_id"),
	CONSTRAINT "payments_source_check" CHECK ("payments"."source" in ('tally_receipt', 'tally_credit_note')),
	CONSTRAINT "payments_amount_check" CHECK ("payments"."amount" <> 0 and ("payments"."reverses_id" is null) = ("payments"."amount" > 0))
);
--> statement-breakpoint
CREATE TABLE "reconciliation_links" (
	"id" uuid PRIMARY KEY NOT NULL,
	"entity_id" smallint NOT NULL,
	"tally_voucher_id" uuid NOT NULL,
	"voucher_alter_id" bigint NOT NULL,
	"sales_order_id" uuid NOT NULL,
	"ref_type" text NOT NULL,
	"ref_id" uuid NOT NULL,
	"method" text,
	"applied" numeric(14, 2) NOT NULL,
	"reverses_id" uuid,
	"undo_reason" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" uuid NOT NULL,
	CONSTRAINT "reconciliation_links_ref_type_check" CHECK ("reconciliation_links"."ref_type" in ('sales_order', 'proforma', 'project')),
	CONSTRAINT "reconciliation_links_method_check" CHECK ("reconciliation_links"."method" is null or "reconciliation_links"."method" in ('buyer_order_no', 'gstin', 'phone', 'manual')),
	CONSTRAINT "reconciliation_links_undo_reason_check" CHECK ("reconciliation_links"."undo_reason" is null or "reconciliation_links"."undo_reason" in ('unlinked', 'altered', 'tombstoned')),
	CONSTRAINT "reconciliation_links_kind_check" CHECK (("reconciliation_links"."reverses_id" is null) = ("reconciliation_links"."method" is not null)
       and ("reconciliation_links"."reverses_id" is null) = ("reconciliation_links"."undo_reason" is null)),
	CONSTRAINT "reconciliation_links_applied_check" CHECK ("reconciliation_links"."applied" >= 0),
	CONSTRAINT "reconciliation_links_alter_id_check" CHECK ("reconciliation_links"."voucher_alter_id" >= 0)
);
--> statement-breakpoint
ALTER TABLE "payments" ADD CONSTRAINT "payments_entity_id_entities_id_fk" FOREIGN KEY ("entity_id") REFERENCES "public"."entities"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "payments" ADD CONSTRAINT "payments_account_id_accounts_id_fk" FOREIGN KEY ("account_id") REFERENCES "public"."accounts"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "payments" ADD CONSTRAINT "payments_payment_milestone_id_payment_milestones_id_fk" FOREIGN KEY ("payment_milestone_id") REFERENCES "public"."payment_milestones"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "payments" ADD CONSTRAINT "payments_tally_voucher_id_tally_vouchers_id_fk" FOREIGN KEY ("tally_voucher_id") REFERENCES "public"."tally_vouchers"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "payments" ADD CONSTRAINT "payments_reconciliation_link_id_reconciliation_links_id_fk" FOREIGN KEY ("reconciliation_link_id") REFERENCES "public"."reconciliation_links"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "payments" ADD CONSTRAINT "payments_reverses_id_payments_id_fk" FOREIGN KEY ("reverses_id") REFERENCES "public"."payments"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "payments" ADD CONSTRAINT "payments_created_by_principals_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."principals"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "payments" ADD CONSTRAINT "payments_order_entity_account_fk" FOREIGN KEY ("sales_order_id","entity_id","account_id") REFERENCES "public"."sales_orders"("id","entity_id","account_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "reconciliation_links" ADD CONSTRAINT "reconciliation_links_entity_id_entities_id_fk" FOREIGN KEY ("entity_id") REFERENCES "public"."entities"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "reconciliation_links" ADD CONSTRAINT "reconciliation_links_tally_voucher_id_tally_vouchers_id_fk" FOREIGN KEY ("tally_voucher_id") REFERENCES "public"."tally_vouchers"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "reconciliation_links" ADD CONSTRAINT "reconciliation_links_reverses_id_reconciliation_links_id_fk" FOREIGN KEY ("reverses_id") REFERENCES "public"."reconciliation_links"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "reconciliation_links" ADD CONSTRAINT "reconciliation_links_created_by_principals_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."principals"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "reconciliation_links" ADD CONSTRAINT "reconciliation_links_order_entity_fk" FOREIGN KEY ("sales_order_id","entity_id") REFERENCES "public"."sales_orders"("id","entity_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "payments_link_milestone_unique" ON "payments" USING btree ("reconciliation_link_id","payment_milestone_id") WHERE "payments"."reverses_id" is null;--> statement-breakpoint
CREATE INDEX "payments_order_idx" ON "payments" USING btree ("sales_order_id","created_at");--> statement-breakpoint
CREATE INDEX "payments_milestone_idx" ON "payments" USING btree ("payment_milestone_id");--> statement-breakpoint
CREATE INDEX "payments_voucher_idx" ON "payments" USING btree ("tally_voucher_id");--> statement-breakpoint
CREATE INDEX "payments_link_idx" ON "payments" USING btree ("reconciliation_link_id");--> statement-breakpoint
CREATE INDEX "payments_account_idx" ON "payments" USING btree ("account_id","entity_id");--> statement-breakpoint
CREATE INDEX "payments_entity_paid_idx" ON "payments" USING btree ("entity_id","paid_on" DESC NULLS LAST);--> statement-breakpoint
CREATE UNIQUE INDEX "reconciliation_links_reverses_unique" ON "reconciliation_links" USING btree ("reverses_id");--> statement-breakpoint
CREATE INDEX "reconciliation_links_voucher_idx" ON "reconciliation_links" USING btree ("tally_voucher_id","created_at");--> statement-breakpoint
CREATE INDEX "reconciliation_links_order_idx" ON "reconciliation_links" USING btree ("sales_order_id","created_at");--> statement-breakpoint
CREATE INDEX "reconciliation_links_entity_created_idx" ON "reconciliation_links" USING btree ("entity_id","created_at" DESC NULLS LAST);