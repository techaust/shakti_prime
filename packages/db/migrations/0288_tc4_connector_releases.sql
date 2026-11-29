CREATE TABLE "tally_connector_releases" (
	"id" uuid PRIMARY KEY NOT NULL,
	"version" text NOT NULL,
	"download_url" text NOT NULL,
	"sha256" text NOT NULL,
	"signature" text NOT NULL,
	"published_by" uuid NOT NULL,
	"published_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "tally_connector_releases_version_unique" UNIQUE("version"),
	CONSTRAINT "tally_connector_releases_version_check" CHECK ("tally_connector_releases"."version" ~ '^[0-9]{1,4}\.[0-9]{1,4}\.[0-9]{1,6}$'),
	CONSTRAINT "tally_connector_releases_url_check" CHECK ("tally_connector_releases"."download_url" = 'https://github.com/techaust/shakti_prime/releases/download/tally-connector-v'
            || "tally_connector_releases"."version" || '/shakti-tally-connector.exe'),
	CONSTRAINT "tally_connector_releases_sha256_check" CHECK ("tally_connector_releases"."sha256" ~ '^[0-9a-f]{64}$'),
	CONSTRAINT "tally_connector_releases_signature_check" CHECK ("tally_connector_releases"."signature" ~ '^[A-Za-z0-9+/]{86}==$')
);
--> statement-breakpoint
CREATE TABLE "tally_connector_update_reports" (
	"connector_id" uuid PRIMARY KEY NOT NULL,
	"version" text NOT NULL,
	"problem" text NOT NULL,
	"reported_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "tally_connector_update_reports_version_check" CHECK ("tally_connector_update_reports"."version" ~ '^[0-9]{1,4}\.[0-9]{1,4}\.[0-9]{1,6}$'),
	CONSTRAINT "tally_connector_update_reports_problem_check" CHECK ("tally_connector_update_reports"."problem" in ('bad_url', 'bad_signature', 'download_failed', 'too_large', 'wrong_hash',
                           'failed_to_start', 'no_heartbeat', 'rolled_back'))
);
--> statement-breakpoint
ALTER TABLE "tally_connector_releases" ADD CONSTRAINT "tally_connector_releases_published_by_principals_id_fk" FOREIGN KEY ("published_by") REFERENCES "public"."principals"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tally_connector_update_reports" ADD CONSTRAINT "tally_connector_update_reports_connector_id_tally_connectors_id_fk" FOREIGN KEY ("connector_id") REFERENCES "public"."tally_connectors"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "tally_connector_releases_published_by_idx" ON "tally_connector_releases" USING btree ("published_by");