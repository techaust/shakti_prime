import { sql } from 'drizzle-orm';
import { check, index, pgTable, text, timestamp, unique, uuid } from 'drizzle-orm/pg-core';
import { principals } from './principals';
import { tallyConnectors } from './tally';

/**
 * TC4 the connector's self-update (docs/03-roadmap-appendix/phase5.md §9.2). A release CI built and
 * signed on a `tally-connector-v*` tag, published by an Executive from its GitHub release page
 * through `app.tally_release_publish()`; append-only. The BOS only says where the latest release is:
 * a connector installs it only when its signature verifies with the release key the connector was
 * built with. Read by an Executive (`admin.integrations.write`); a connector reads the latest through
 * `app.tally_release_latest()` only.
 */
export const tallyConnectorReleases = pgTable(
  'tally_connector_releases',
  {
    id: uuid('id').primaryKey(),
    version: text('version').notNull(),
    downloadUrl: text('download_url').notNull(),
    sha256: text('sha256').notNull(),
    signature: text('signature').notNull(),
    publishedBy: uuid('published_by')
      .notNull()
      .references(() => principals.id),
    publishedAt: timestamp('published_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    unique('tally_connector_releases_version_unique').on(t.version),
    index('tally_connector_releases_published_by_idx').on(t.publishedBy),
    check(
      'tally_connector_releases_version_check',
      sql`${t.version} ~ '^[0-9]{1,4}\\.[0-9]{1,4}\\.[0-9]{1,6}$'`,
    ),
    // The address the contracts' tallyConnectorReleaseUrl() names exactly; the database holds the
    // host and the release path, so nothing but a GitHub release of the repository is stored.
    check(
      'tally_connector_releases_url_check',
      sql`${t.downloadUrl} = 'https://github.com/techaust/shakti_prime/releases/download/tally-connector-v'
            || ${t.version} || '/shakti-tally-connector.exe'`,
    ),
    check('tally_connector_releases_sha256_check', sql`${t.sha256} ~ '^[0-9a-f]{64}$'`),
    check(
      'tally_connector_releases_signature_check',
      sql`${t.signature} ~ '^[A-Za-z0-9+/]{86}==$'`,
    ),
  ],
);

/**
 * A connector's last self-update that failed, as its heartbeat reports it (one row a connector,
 * gone once a heartbeat reports none): the version it tried, why it kept the one it runs, and when
 * the BOS first heard of it. Written by the connector through `app.tally_update_report_write()`;
 * read by an Executive (`admin.integrations.write`) on Integration health.
 */
export const tallyConnectorUpdateReports = pgTable(
  'tally_connector_update_reports',
  {
    connectorId: uuid('connector_id')
      .primaryKey()
      .references(() => tallyConnectors.id),
    version: text('version').notNull(),
    problem: text('problem').notNull(),
    reportedAt: timestamp('reported_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    check(
      'tally_connector_update_reports_version_check',
      sql`${t.version} ~ '^[0-9]{1,4}\\.[0-9]{1,4}\\.[0-9]{1,6}$'`,
    ),
    check(
      'tally_connector_update_reports_problem_check',
      sql`${t.problem} in ('bad_url', 'bad_signature', 'download_failed', 'too_large', 'wrong_hash',
                           'folder_unsafe', 'failed_to_start', 'no_heartbeat', 'rolled_back')`,
    ),
  ],
);
