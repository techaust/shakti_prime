ALTER TABLE "files" ADD COLUMN "bytes_pending" boolean DEFAULT false NOT NULL;--> statement-breakpoint
CREATE INDEX "files_bytes_pending_idx" ON "files" USING btree ("entity_id","created_at") WHERE "files"."bytes_pending";--> statement-breakpoint
ALTER TABLE "files" ADD CONSTRAINT "files_bytes_pending_check" CHECK (not "files"."bytes_pending" or "files"."deleted_at" is not null);