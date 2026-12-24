DROP INDEX "stock_balances_entity_item_idx";--> statement-breakpoint
CREATE INDEX "dispatches_delivered_idx" ON "dispatches" USING btree ("entity_id","delivered_at","id") WHERE "dispatches"."state" = 'delivered';--> statement-breakpoint
CREATE INDEX "items_name_id_idx" ON "items" USING btree ("name","id");--> statement-breakpoint
CREATE INDEX "stock_balances_entity_item_idx" ON "stock_balances" USING btree ("entity_id","item_id","warehouse_id");