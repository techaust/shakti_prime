CREATE TABLE "incentive_accruals" (
	"id" uuid PRIMARY KEY NOT NULL,
	"entity_id" smallint NOT NULL,
	"accrual_id" uuid,
	"seq" integer NOT NULL,
	"kind" text NOT NULL,
	"state" text NOT NULL,
	"outcome" text,
	"user_id" uuid,
	"partner_id" uuid,
	"commission_accrual_id" uuid,
	"rule_id" uuid,
	"month" date,
	"metric" text,
	"target" numeric(12, 2),
	"actual" numeric(15, 3),
	"slab_pct" numeric(7, 2),
	"rate" numeric(14, 2),
	"measure" numeric(15, 3),
	"sales_order_id" uuid,
	"amount" numeric(14, 2) NOT NULL,
	"released_on_event" uuid,
	"reason" text,
	"created_by" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "incentive_accruals_id_entity_unique" UNIQUE("id","entity_id"),
	CONSTRAINT "incentive_accruals_kind_check" CHECK ("incentive_accruals"."kind" in ('accrue', 'release', 'withdraw', 'cancel')),
	CONSTRAINT "incentive_accruals_state_check" CHECK ("incentive_accruals"."state" in ('accrued', 'released', 'withdrawn', 'cancelled')),
	CONSTRAINT "incentive_accruals_outcome_check" CHECK ("incentive_accruals"."outcome" in ('earned', 'no_target', 'below_slab')),
	CONSTRAINT "incentive_accruals_metric_check" CHECK ("incentive_accruals"."metric" in ('calls', 'qualified', 'orders', 'kw')),
	CONSTRAINT "incentive_accruals_sequence_check" CHECK (("incentive_accruals"."kind" = 'accrue' and "incentive_accruals"."accrual_id" is null and "incentive_accruals"."seq" = 0 and "incentive_accruals"."outcome" is not null
           and "incentive_accruals"."month" is not null)
        or ("incentive_accruals"."kind" <> 'accrue' and "incentive_accruals"."accrual_id" is not null and "incentive_accruals"."seq" > 0 and "incentive_accruals"."outcome" is null)),
	CONSTRAINT "incentive_accruals_kind_state_check" CHECK ("incentive_accruals"."state" = case "incentive_accruals"."kind" when 'accrue' then 'accrued' when 'release' then 'released'
                                       when 'withdraw' then 'withdrawn' else 'cancelled' end),
	CONSTRAINT "incentive_accruals_payee_check" CHECK (("incentive_accruals"."user_id" is not null and "incentive_accruals"."partner_id" is null and "incentive_accruals"."commission_accrual_id" is null
           and ("incentive_accruals"."kind" <> 'accrue' or ("incentive_accruals"."rule_id" is not null and "incentive_accruals"."metric" is not null)))
        or ("incentive_accruals"."user_id" is null and "incentive_accruals"."partner_id" is not null and "incentive_accruals"."commission_accrual_id" is not null
            and "incentive_accruals"."rule_id" is null and "incentive_accruals"."metric" is null)),
	CONSTRAINT "incentive_accruals_order_check" CHECK ("incentive_accruals"."kind" <> 'accrue' or (case when "incentive_accruals"."outcome" = 'earned'
            then ("incentive_accruals"."sales_order_id" is not null) = ("incentive_accruals"."partner_id" is not null or "incentive_accruals"."metric" in ('orders', 'kw'))
            else "incentive_accruals"."sales_order_id" is null and "incentive_accruals"."amount" = 0 end)),
	CONSTRAINT "incentive_accruals_amount_check" CHECK ("incentive_accruals"."amount" >= 0),
	CONSTRAINT "incentive_accruals_event_check" CHECK ("incentive_accruals"."released_on_event" is null or "incentive_accruals"."kind" in ('release', 'withdraw')),
	CONSTRAINT "incentive_accruals_reason_check" CHECK ("incentive_accruals"."reason" is null or ("incentive_accruals"."kind" = 'cancel' and char_length("incentive_accruals"."reason") between 1 and 500)),
	CONSTRAINT "incentive_accruals_month_check" CHECK ("incentive_accruals"."month" is null or extract(day from "incentive_accruals"."month") = 1)
);
--> statement-breakpoint
CREATE TABLE "incentive_closes" (
	"id" uuid PRIMARY KEY NOT NULL,
	"entity_id" smallint NOT NULL,
	"month" date NOT NULL,
	"closed_at" timestamp with time zone DEFAULT now() NOT NULL,
	"closed_by" uuid NOT NULL,
	"confirmed_at" timestamp with time zone,
	"confirmed_by" uuid,
	CONSTRAINT "incentive_closes_entity_month_unique" UNIQUE("entity_id","month"),
	CONSTRAINT "incentive_closes_month_check" CHECK (extract(day from "incentive_closes"."month") = 1),
	CONSTRAINT "incentive_closes_confirmed_check" CHECK (("incentive_closes"."confirmed_at" is null) = ("incentive_closes"."confirmed_by" is null))
);
--> statement-breakpoint
CREATE TABLE "incentive_rule_slabs" (
	"id" uuid PRIMARY KEY NOT NULL,
	"entity_id" smallint NOT NULL,
	"rule_id" uuid NOT NULL,
	"from_pct" numeric(7, 2) NOT NULL,
	"per_unit" numeric(14, 2) NOT NULL,
	CONSTRAINT "incentive_rule_slabs_rule_pct_unique" UNIQUE("rule_id","from_pct"),
	CONSTRAINT "incentive_rule_slabs_pct_check" CHECK ("incentive_rule_slabs"."from_pct" >= 0 and "incentive_rule_slabs"."from_pct" <= 1000),
	CONSTRAINT "incentive_rule_slabs_per_unit_check" CHECK ("incentive_rule_slabs"."per_unit" >= 0)
);
--> statement-breakpoint
CREATE TABLE "incentive_rules" (
	"id" uuid PRIMARY KEY NOT NULL,
	"entity_id" smallint NOT NULL,
	"role_key" text NOT NULL,
	"metric" text NOT NULL,
	"version" integer NOT NULL,
	"effective_from" date NOT NULL,
	"archived" boolean DEFAULT false NOT NULL,
	"mode" text,
	"release_on" text,
	"published_by" uuid NOT NULL,
	"published_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "incentive_rules_id_entity_unique" UNIQUE("id","entity_id"),
	CONSTRAINT "incentive_rules_version_unique" UNIQUE("entity_id","role_key","metric","version"),
	CONSTRAINT "incentive_rules_role_check" CHECK ("incentive_rules"."role_key" in ('executive', 'general_manager', 'sales_team_lead', 'tele_caller_cc', 'tele_caller_lc', 'store_manager', 'inventory_manager', 'project_manager', 'field_engineer', 'accounts', 'hr_admin')),
	CONSTRAINT "incentive_rules_metric_check" CHECK ("incentive_rules"."metric" in ('calls', 'qualified', 'orders', 'kw')),
	CONSTRAINT "incentive_rules_mode_check" CHECK ("incentive_rules"."mode" in ('flat', 'stepped')),
	CONSTRAINT "incentive_rules_release_check" CHECK ("incentive_rules"."release_on" in ('order_paid', 'month_confirmed')),
	CONSTRAINT "incentive_rules_version_check" CHECK ("incentive_rules"."version" >= 1),
	CONSTRAINT "incentive_rules_month_check" CHECK (extract(day from "incentive_rules"."effective_from") = 1),
	CONSTRAINT "incentive_rules_archived_check" CHECK (("incentive_rules"."archived" and "incentive_rules"."mode" is null and "incentive_rules"."release_on" is null)
        or (not "incentive_rules"."archived" and "incentive_rules"."mode" is not null and "incentive_rules"."release_on" is not null)),
	CONSTRAINT "incentive_rules_release_metric_check" CHECK ("incentive_rules"."release_on" is distinct from 'order_paid' or "incentive_rules"."metric" in ('orders', 'kw'))
);
--> statement-breakpoint
ALTER TABLE "incentive_accruals" ADD CONSTRAINT "incentive_accruals_entity_id_entities_id_fk" FOREIGN KEY ("entity_id") REFERENCES "public"."entities"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "incentive_accruals" ADD CONSTRAINT "incentive_accruals_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "incentive_accruals" ADD CONSTRAINT "incentive_accruals_partner_id_referral_partners_account_id_fk" FOREIGN KEY ("partner_id") REFERENCES "public"."referral_partners"("account_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "incentive_accruals" ADD CONSTRAINT "incentive_accruals_created_by_principals_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."principals"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "incentive_accruals" ADD CONSTRAINT "incentive_accruals_accrual_fk" FOREIGN KEY ("accrual_id","entity_id") REFERENCES "public"."incentive_accruals"("id","entity_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "incentive_accruals" ADD CONSTRAINT "incentive_accruals_commission_fk" FOREIGN KEY ("commission_accrual_id") REFERENCES "public"."commission_accruals"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "incentive_accruals" ADD CONSTRAINT "incentive_accruals_rule_entity_fk" FOREIGN KEY ("rule_id","entity_id") REFERENCES "public"."incentive_rules"("id","entity_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "incentive_accruals" ADD CONSTRAINT "incentive_accruals_order_entity_fk" FOREIGN KEY ("sales_order_id","entity_id") REFERENCES "public"."sales_orders"("id","entity_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "incentive_closes" ADD CONSTRAINT "incentive_closes_entity_id_entities_id_fk" FOREIGN KEY ("entity_id") REFERENCES "public"."entities"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "incentive_closes" ADD CONSTRAINT "incentive_closes_closed_by_principals_id_fk" FOREIGN KEY ("closed_by") REFERENCES "public"."principals"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "incentive_closes" ADD CONSTRAINT "incentive_closes_confirmed_by_principals_id_fk" FOREIGN KEY ("confirmed_by") REFERENCES "public"."principals"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "incentive_rule_slabs" ADD CONSTRAINT "incentive_rule_slabs_entity_id_entities_id_fk" FOREIGN KEY ("entity_id") REFERENCES "public"."entities"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "incentive_rule_slabs" ADD CONSTRAINT "incentive_rule_slabs_rule_entity_fk" FOREIGN KEY ("rule_id","entity_id") REFERENCES "public"."incentive_rules"("id","entity_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "incentive_rules" ADD CONSTRAINT "incentive_rules_entity_id_entities_id_fk" FOREIGN KEY ("entity_id") REFERENCES "public"."entities"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "incentive_rules" ADD CONSTRAINT "incentive_rules_published_by_principals_id_fk" FOREIGN KEY ("published_by") REFERENCES "public"."principals"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "incentive_accruals_movement_unique" ON "incentive_accruals" USING btree ("accrual_id","seq") WHERE "incentive_accruals"."accrual_id" is not null;--> statement-breakpoint
CREATE UNIQUE INDEX "incentive_accruals_event_unique" ON "incentive_accruals" USING btree ("accrual_id","released_on_event") WHERE "incentive_accruals"."released_on_event" is not null;--> statement-breakpoint
CREATE UNIQUE INDEX "incentive_accruals_commission_unique" ON "incentive_accruals" USING btree ("commission_accrual_id") WHERE "incentive_accruals"."kind" = 'accrue';--> statement-breakpoint
CREATE UNIQUE INDEX "incentive_accruals_person_month_unique" ON "incentive_accruals" USING btree ("entity_id","month","rule_id","user_id",coalesce("sales_order_id", '00000000-0000-0000-0000-000000000000'::uuid)) WHERE "incentive_accruals"."kind" = 'accrue' and "incentive_accruals"."user_id" is not null;--> statement-breakpoint
CREATE INDEX "incentive_accruals_month_idx" ON "incentive_accruals" USING btree ("entity_id","month","user_id","partner_id") WHERE "incentive_accruals"."kind" = 'accrue';--> statement-breakpoint
CREATE INDEX "incentive_accruals_user_idx" ON "incentive_accruals" USING btree ("user_id","entity_id");--> statement-breakpoint
CREATE INDEX "incentive_accruals_partner_idx" ON "incentive_accruals" USING btree ("partner_id");--> statement-breakpoint
CREATE INDEX "incentive_accruals_order_idx" ON "incentive_accruals" USING btree ("sales_order_id");--> statement-breakpoint
CREATE INDEX "incentive_accruals_rule_idx" ON "incentive_accruals" USING btree ("rule_id");--> statement-breakpoint
CREATE INDEX "incentive_accruals_moved_idx" ON "incentive_accruals" USING btree ("entity_id","created_at") WHERE "incentive_accruals"."kind" in ('release', 'withdraw');--> statement-breakpoint
CREATE INDEX "incentive_closes_closed_by_idx" ON "incentive_closes" USING btree ("closed_by");--> statement-breakpoint
CREATE INDEX "incentive_closes_confirmed_by_idx" ON "incentive_closes" USING btree ("confirmed_by");--> statement-breakpoint
CREATE INDEX "incentive_rules_in_force_idx" ON "incentive_rules" USING btree ("entity_id","role_key","metric","effective_from" DESC NULLS LAST,"version" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "incentive_rules_published_by_idx" ON "incentive_rules" USING btree ("published_by");