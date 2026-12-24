/**
 * Every statement that makes a lead (docs/runs/phase7/fu-lead-asker.md, point 3). Each names the
 * person of the customer who asked (`opportunities.contact_id`), or leaves it empty where nothing
 * says who it was, so an erasure, a copy and a caller know whose the lead is.
 *
 * `packages/db/tests/security/lead-makers.test.ts` reads the database's catalogue and the source
 * and fails on a way that is not here, and on one here that says nothing of the person;
 * `packages/domain/tests/commands/lead-makers.test.ts` runs each of them.
 */
export interface LeadMaker {
  /** A source file from the repository's root, or a database function by its schema and name. */
  readonly where: string;
  readonly kind: 'source' | 'function';
  /** Who comes through it. */
  readonly through: string;
}

export const LEAD_MAKERS: readonly LeadMaker[] = [
  {
    kind: 'source',
    where: 'packages/domain/src/commands/crm/create-lead.ts',
    through: 'New lead, a walk-in, and an import row that goes alone',
  },
  {
    kind: 'source',
    where: 'packages/domain/src/imports/commit-leads.ts',
    through: 'an import batch',
  },
  {
    kind: 'function',
    where: 'app.ingest_lead_write',
    through: 'a website, Meta and Google forms, a first WhatsApp message and a missed call',
  },
];

/** The roles that may write a lead's row past no function: only the app's own, under the policies. */
export const LEAD_INSERT_ROLES: readonly string[] = ['app_user'];
