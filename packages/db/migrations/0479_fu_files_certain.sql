ALTER TABLE "files" ADD COLUMN "delete_refused_since" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "retention_runs" ADD COLUMN "bucket" text;--> statement-breakpoint
ALTER TABLE "retention_runs" ADD COLUMN "counts_json" jsonb;--> statement-breakpoint
CREATE INDEX "files_delete_refused_idx" ON "files" USING btree ("entity_id","delete_refused_since") WHERE "files"."delete_refused_since" is not null;--> statement-breakpoint
ALTER TABLE "retention_runs" ADD CONSTRAINT "retention_runs_counts_check" CHECK ("retention_runs"."counts_json" is null or jsonb_typeof("retention_runs"."counts_json") = 'object');