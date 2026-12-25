ALTER TABLE "composite_supply_rules" ADD COLUMN "planned_to" date;--> statement-breakpoint
ALTER TABLE "tax_rates" ADD COLUMN "planned_to" date;--> statement-breakpoint
CREATE INDEX "po_lines_tax_rate_idx" ON "po_lines" USING btree ("tax_rate_id");--> statement-breakpoint
CREATE INDEX "quote_lines_tax_rate_idx" ON "quote_lines" USING btree ("tax_rate_id");--> statement-breakpoint
CREATE INDEX "quote_lines_composite_rule_idx" ON "quote_lines" USING btree ("composite_rule_id");--> statement-breakpoint
CREATE INDEX "sales_order_lines_tax_rate_idx" ON "sales_order_lines" USING btree ("tax_rate_id");--> statement-breakpoint
CREATE INDEX "sales_order_lines_composite_rule_idx" ON "sales_order_lines" USING btree ("composite_rule_id");--> statement-breakpoint
ALTER TABLE "composite_supply_rules" ADD CONSTRAINT "composite_supply_rules_planned_check" CHECK ("composite_supply_rules"."planned_to" is null or ("composite_supply_rules"."effective_to" is not null and "composite_supply_rules"."effective_to" <= "composite_supply_rules"."planned_to"));--> statement-breakpoint
ALTER TABLE "tax_rates" ADD CONSTRAINT "tax_rates_planned_check" CHECK ("tax_rates"."planned_to" is null or ("tax_rates"."effective_to" is not null and "tax_rates"."effective_to" <= "tax_rates"."planned_to"));