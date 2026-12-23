DROP INDEX "expense_lines_receipt_unique";--> statement-breakpoint
ALTER TABLE "expense_lines" ADD COLUMN "receipt_released" boolean DEFAULT false NOT NULL;--> statement-breakpoint
CREATE INDEX "expense_lines_receipt_idx" ON "expense_lines" USING btree ("receipt_file_id");--> statement-breakpoint
CREATE UNIQUE INDEX "expense_lines_receipt_unique" ON "expense_lines" USING btree ("receipt_file_id") WHERE not "expense_lines"."receipt_released";