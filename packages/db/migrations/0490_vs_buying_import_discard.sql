-- An import thrown away before anything was added (`discarded`) is a state of its own, and always a
-- purged one: the function that clears its rows is the only thing that may write `purged_at`. NOT
-- VALID: the check that widens refuses no row already there, and no row is discarded yet.
ALTER TABLE "import_jobs" DROP CONSTRAINT "import_jobs_state_check";--> statement-breakpoint
ALTER TABLE "import_jobs" ADD CONSTRAINT "import_jobs_discarded_purged_check" CHECK ("import_jobs"."state" <> 'discarded' or "import_jobs"."purged_at" is not null) NOT VALID;--> statement-breakpoint
ALTER TABLE "import_jobs" ADD CONSTRAINT "import_jobs_state_check" CHECK ("import_jobs"."state" in ('uploaded', 'mapped', 'previewed', 'committing', 'committed', 'rolled_back', 'failed', 'discarded')) NOT VALID;
