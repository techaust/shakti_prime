CREATE TABLE "stock_valuation_checks" (
	"id" uuid PRIMARY KEY NOT NULL,
	"entity_id" smallint NOT NULL,
	"month_end" date NOT NULL,
	"version" integer NOT NULL,
	"bos_value" numeric(14, 2) NOT NULL,
	"tally_value" numeric(14, 2) NOT NULL,
	"tally_source" text NOT NULL,
	"difference" numeric(14, 2) GENERATED ALWAYS AS (bos_value - tally_value) STORED NOT NULL,
	"note" text,
	"revise_reason" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" uuid NOT NULL,
	CONSTRAINT "stock_valuation_checks_version_unique" UNIQUE("entity_id","month_end","version"),
	CONSTRAINT "stock_valuation_checks_version_check" CHECK ("stock_valuation_checks"."version" >= 1),
	CONSTRAINT "stock_valuation_checks_month_end_check" CHECK (extract(day from "stock_valuation_checks"."month_end" + 1) = 1),
	CONSTRAINT "stock_valuation_checks_values_check" CHECK ("stock_valuation_checks"."bos_value" >= 0 and "stock_valuation_checks"."tally_value" >= 0),
	CONSTRAINT "stock_valuation_checks_tally_source_check" CHECK ("stock_valuation_checks"."tally_source" in ('entered', 'connector')),
	CONSTRAINT "stock_valuation_checks_note_check" CHECK ("stock_valuation_checks"."note" is null or length(btrim("stock_valuation_checks"."note")) between 1 and 500),
	CONSTRAINT "stock_valuation_checks_reason_check" CHECK (("stock_valuation_checks"."version" = 1) = ("stock_valuation_checks"."revise_reason" is null)
       and ("stock_valuation_checks"."revise_reason" is null or length(btrim("stock_valuation_checks"."revise_reason")) between 1 and 300))
);
--> statement-breakpoint
ALTER TABLE "stock_valuation_checks" ADD CONSTRAINT "stock_valuation_checks_entity_id_entities_id_fk" FOREIGN KEY ("entity_id") REFERENCES "public"."entities"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "stock_valuation_checks" ADD CONSTRAINT "stock_valuation_checks_created_by_fk" FOREIGN KEY ("created_by") REFERENCES "public"."principals"("id") ON DELETE no action ON UPDATE no action;