// Test helpers shared by the security suite and the domain command tests. Assertions run as
// `app_user` (the application role) so every check is under real RLS; only fixture setup uses
// the migrator connection.
import { newId, type Principal, type RoleKey } from '@shakti/contracts';
import { sql, type SQL } from 'drizzle-orm';
import postgres from 'postgres';
import { ALL_ENTITY_IDS } from '../../seeds/entities';
import { runSeeds } from '../../seeds/index';
import { grantsForRole } from '../../seeds/role-permissions';
import { roleId } from '../../seeds/roles';
import { closeDb as closePools, rawDb } from '../client';
import { withRequestContext, type RequestContext } from '../context';
import { requireEnv } from '../env';
import { runMigrations } from '../migrate';
import { assertLocalDatabase } from './local-database';
import { inLetters, testTag } from './tag';

export { testPhone } from './phone';
export {
  DAY,
  HOUR,
  homeDayClock,
  removeHomeDay,
  seedHomeDay,
  type HomeDayData,
} from './home-day-fixture';
export { removeHomeWork, seedHomeWork, type HomeWorkData } from './home-work-fixture';
export { inLetters, testTag } from './tag';
export { withoutIds } from './without-ids';
// The database's own time, for a test that reads its rows back by their day.
export { databaseNow } from './database-now';
// A test kept clear of a midnight or of a nightly job's minute, and of a month's first day.
export { clearOf, INDIA_MIDNIGHT } from './clear-of';
export { partitionsOfEarlierMonths } from './monthly-partitions';
// Two writers at once: one transaction held open until another waits on it.
export { holding, waitUntilBlockedBy, type Held } from './held-transaction';
export { onFormerNumber, whatsappChannel, whatsappCustomer } from './whatsapp-fixture';
export { ACROSS_ORDER, teamLeadAcross } from './team-lead-fixture';
export type { AcrossCustomer, AcrossRow, TeamLeadAcross } from './team-lead-fixture';
// J8: solar modules picked on a dispatch, for the DCR serial gate's suites.
export { dcrDispatch, removeDcrDispatches } from './dcr-fixture';
export type { DcrDispatchFixture, DcrDispatchSpec, DcrModuleSpec } from './dcr-fixture';
// FN3 collections.
export {
  dueMilestone,
  paymentDueTemplate,
  reminderCustomer,
  type DueMilestone,
  type ReminderCustomer,
} from './reminder-fixture';
export type { WhatsAppChannelFixture, WhatsAppCustomerFixture } from './whatsapp-fixture';
// Phones with chosen last digits and GSTINs, unique in a run.
export { testGstin, testPhoneEnding } from './unique-numbers';
// W2 media retention.
export { whatsappMediaMessage, whatsappMediaState } from './whatsapp-media-fixture';
export type { WhatsAppMediaFixture } from './whatsapp-media-fixture';
// G3: the registry of restricted reads, which the Phase 3 isolation sweep reads.
export * from './restricted-reads';
export { NOT_A_CUSTOMER, RETENTION_CONTACT, type ContactEntry } from './retention-contact';
// DP1b: the privacy coverage fixture (docs/runs/phase7/dp1b-privacy-coverage.md).
export {
  privacyRowKey,
  seedCustomerPair,
  seedPrivacySharedCustomer,
  seedPrivacySubjects,
} from './privacy-subjects';
export type {
  PrivacyCustomer,
  PrivacyEmployee,
  PrivacyFixtureRows,
  PrivacySubjectsFixture,
} from './privacy-subjects';
/** The seed, so a test can prove a re-run keeps what an Executive changed (docs/05-database.md §9). */
export { runSeeds };
export { ALL_ENTITY_IDS } from '../../seeds/entities';
// G4: a phase's isolation sweep, shared with G3's and G5's.
export {
  DEFAULT_ARGUMENT_NAMES,
  OWN_COMPANY,
  OWN_CUSTOMER,
  REFUSED,
  SWEEP_POOLS,
  argumentFor,
  asPrincipalOn,
  asReporter,
  callDefiner,
  definerShapes,
  definersNaming,
  forbiddenFields,
  INDIA_TODAY,
  didNothing,
  isNothing,
  isPersonOwn,
  observeTables,
  ownProject,
  sweepPrincipals,
  withoutContextOn,
  withoutGrants,
  type SweepArgumentNames,
  type SweepDefinerRow,
  type SweepDefinerShape,
  type SweepObserved,
  type SweepOutcome,
  type SweepOwnRule,
  type SweepParam,
  type SweepPool,
  type SweepPrincipal,
  type SweepRecords,
  type SweepTable,
} from './sweep';
// G5: the inventory of Phase 5's objects and the rules the Phase 5 isolation sweep holds them to.
export * from './phase5';
// Who may write a record that more than one company uses.
export {
  SHARED_WRITE_DEFINERS,
  SHARED_WRITE_KEYS,
  SHARED_WRITE_TABLES,
  SHARED_WRITE_TRIGGERS,
  type SharedWrite,
  type SharedWriteRule,
  type SharedWriteTrigger,
} from './shared-writes';
export { judge, type Known, type Verdict } from './policy-logic';
export { sqlTokens, sqlUse, type SqlUse } from './sql-writes';
// The two ways a person's records go, and what each empties.
export * from './two-ways';
export * from './sweep-records';
export * from './file-names';
// Who was in which team: dated changes for tests, and the way out of the record for fixtures.
export { clearTeamChanges, writeTeamHistory, type TeamChange } from './team-history';
export { AGENT_PRINCIPAL_SEED, SYSTEM_PRINCIPAL_SEED } from '../../seeds/principals';
export { ROLE_SEED, roleId } from '../../seeds/roles';
export {
  AGENT_MATRIX,
  STAFF_MATRIX,
  SYSTEM_MATRIX,
  grantsForRole,
} from '../../seeds/role-permissions';
export { PIPELINE_SEED, STAGE_SEED, stageId } from '../../seeds/pipelines';
export { LEAD_SOURCE_SEED } from '../../seeds/lead-sources';
export { PRICE_TIER_SEED, tierId } from '../../seeds/price-tiers';
export {
  catalogueFixture,
  CATALOGUE_FIXTURE_PREFIX,
  identityFixture,
  IDENTITY_FIXTURE_USER_ID,
} from './catalogue-fixture';
export type { CatalogueFixture } from './catalogue-fixture';
export {
  entityMatrixFixture,
  removeEntityMatrixFixture,
  ENTITY_MATRIX_AUDIT_COMMAND,
  ENTITY_MATRIX_FIXTURE_PREFIX,
  GROUP_WIDE_SHARED_TABLES,
  MATRIX_ROW_KEY,
} from './entity-matrix-fixture';
export type {
  EntityMatrixFixture,
  EntityTable,
  GroupWideSharedTable,
  MatrixRow,
  MatrixTable,
} from './entity-matrix-fixture';

/** Migrate and seed. Idempotent, so every suite's globalSetup can call it. */
export async function prepareDatabase(): Promise<void> {
  for (const name of [
    'DATABASE_URL',
    'DATABASE_URL_MIGRATOR',
    'DATABASE_URL_AUTH',
    'DATABASE_URL_OUTBOX',
    'DATABASE_URL_READER',
    'DATABASE_URL_WEBHOOKS',
  ]) {
    const url = process.env[name];
    if (url !== undefined && url !== '') assertLocalDatabase(url);
  }
  await runMigrations();
  await runSeeds();
  // Left pending, the events of an earlier run would age past the readiness limit and turn a
  // later run's readiness check down.
  await settleOutbox();
}

/**
 * Marks every waiting event delivered; a dead letter stays as it is. The suites' commands write
 * events but run no publisher, so each file leaves its events waiting, and a publisher run claims
 * the oldest due events first, a hundred at a time. A test that waits for a run to reach its own
 * event calls this before writing it, so what earlier files left never stands ahead of it.
 */
export async function settleOutbox(): Promise<void> {
  await asMigrator(
    (m) => m`update outbox_events set published_at = now()
              where published_at is null and dead_lettered_at is null`,
  );
}

/** Runs `fn` as `outbox_publisher`, the one role that may read `outbox_events` back. */
export async function asOutboxPublisher<T>(fn: (sql: postgres.Sql) => Promise<T>): Promise<T> {
  const url = requireEnv('DATABASE_URL_OUTBOX');
  assertLocalDatabase(url);
  const publisher = postgres(url, { max: 1, prepare: false });
  try {
    return await fn(publisher);
  } finally {
    await publisher.end();
  }
}

/** Runs `fn` as `webhook_receiver`, the webhook routes' role, which may only store deliveries. */
export async function asWebhookReceiver<T>(fn: (sql: postgres.Sql) => Promise<T>): Promise<T> {
  const url = requireEnv('DATABASE_URL_WEBHOOKS');
  assertLocalDatabase(url);
  const receiver = postgres(url, { max: 1, prepare: false });
  try {
    return await fn(receiver);
  } finally {
    await receiver.end();
  }
}

/** A transaction on the migrator's connection (`asMigrator((m) => m.begin(async (tx) => …))`). */
export type MigratorTx = postgres.TransactionSql;

/** Runs `fn` with a short-lived migrator connection (table owner, bypasses RLS) for fixtures. */
export async function asMigrator<T>(fn: (sql: postgres.Sql) => Promise<T>): Promise<T> {
  const url = requireEnv('DATABASE_URL_MIGRATOR');
  assertLocalDatabase(url);
  const migrator = postgres(url, { max: 1, prepare: false });
  try {
    return await fn(migrator);
  } finally {
    await migrator.end();
  }
}

/** A principal of the given role with the seeded grants, scoped to the given entities. */
export function principalFor(
  roleKey: RoleKey,
  entityIds: readonly number[] = ALL_ENTITY_IDS,
  overrides: Partial<Principal> = {},
): Principal {
  return {
    id: newId(),
    kind: roleKey.startsWith('agent:')
      ? 'agent'
      : roleKey.startsWith('system:')
        ? 'system'
        : 'user',
    roleKey,
    entityIds: [...entityIds],
    permissions: grantsForRole(roleKey),
    ...overrides,
  };
}

/**
 * A team row for team-scope tests, written with the migrator connection. A tag follows the name,
 * since two live teams of a company never share one and a local database keeps the last run's.
 */
export async function createTestTeam(entityId: number | null, name = 'team'): Promise<string> {
  const id = newId();
  await asMigrator(
    (m) =>
      m`insert into teams (id, entity_id, name) values (${id}, ${entityId}, ${`${name} ${testTag(8)}`})`,
  );
  return id;
}

/**
 * A principal that also exists as a `principals` row, for commands that stamp `created_by` and
 * `updated_by`, without the `users` row and sign-in of a real person (`createTestUser` makes
 * those). The row is written with the migrator connection.
 */
export async function createTestPrincipal(
  roleKey: RoleKey,
  entityIds: readonly number[] = ALL_ENTITY_IDS,
  overrides: Partial<Principal> = {},
): Promise<Principal> {
  const principal = principalFor(roleKey, entityIds, overrides);
  await asMigrator(
    (m) => m`
      insert into principals (id, kind, display_name)
      values (${principal.id}, ${principal.kind}, ${`test ${roleKey}`})
      on conflict (id) do nothing
    `,
  );
  return principal;
}

/**
 * A voice session's principal (docs/07-security.md §3.4) for a person of the given role: the
 * person's own `principals` row and the session's (kind `voice_session`), with no
 * `voice_sessions` row, for the guard and audit tests of commands a session may not run. A test
 * of a live session opens one through `voice.session.start` instead.
 */
export async function createTestVoicePrincipal(
  roleKey: RoleKey,
  entityIds: readonly number[] = ALL_ENTITY_IDS,
  overrides: Partial<Principal> = {},
): Promise<Principal> {
  const person = await createTestPrincipal(roleKey, entityIds, overrides);
  const voiceSessionId = newId();
  await asMigrator(
    (m) => m`
      insert into principals (id, kind, display_name, created_by)
      values (${voiceSessionId}, 'voice_session', ${`test voice ${roleKey}`}, ${person.id})
    `,
  );
  return { ...person, kind: 'voice_session', voiceSessionId };
}

/** The people `createTestUser()` made in this file, until `closeDb()`. */
const testUsers: string[] = [];

/**
 * Closes the pools at the end of a file. The file's people leave their companies first, and their
 * phones are signed out as when a person's roles are taken away; they themselves stay, since the
 * audit trail names them. They used to keep their roles, some nine hundred a round of the suites,
 * and a list that shows a company's first 200 people soon held none of the next run's.
 */
export async function closeDb(): Promise<void> {
  const ids = testUsers.splice(0);
  if (ids.length > 0) {
    await asMigrator((m) =>
      m.begin(async (tx) => {
        await tx`delete from user_entity_roles where user_id = any(${ids}::uuid[])`;
        await tx`update mobile_devices set revoked_at = now(), revoked_reason = 'role_changed'
                  where user_id = any(${ids}::uuid[]) and revoked_at is null`;
      }),
    );
  }
  await closePools();
}

/** A staff user for identity tests: principal, `users` row and one role per entity. */
export interface TestUser {
  id: string;
  email: string;
  entityRoles: { entityId: number; roleKey: RoleKey; teamId?: string }[];
}

export async function createTestUser(
  entityRoles: TestUser['entityRoles'],
  options: {
    status?: string;
    twoFactorEnabled?: boolean;
    name?: string;
    /** Whether the person has set a password, as anybody who ever signed in has. */
    password?: boolean;
  } = {},
): Promise<TestUser> {
  const id = newId();
  const email = `user-${inLetters(id.slice(-12))}@shakti.test`;
  await asMigrator((m) =>
    m.begin(async (tx) => {
      await tx`insert into principals (id, kind, display_name) values (${id}, 'user', ${options.name ?? 'test user'})`;
      await tx`insert into users (id, name, email, status, two_factor_enabled)
        values (${id}, ${options.name ?? 'test user'}, ${email}, ${options.status ?? 'active'}, ${options.twoFactorEnabled ?? false})`;
      for (const r of entityRoles) {
        await tx`insert into user_entity_roles (id, user_id, entity_id, role_id, team_id)
          values (${newId()}, ${id}, ${r.entityId}, ${roleId(r.roleKey)}, ${r.teamId ?? null})`;
      }
      if (options.password === true) {
        await tx`insert into auth_accounts (id, user_id, account_id, provider_id, password)
          values (${newId()}, ${id}, ${id}, 'credential', 'no password opens this')`;
      }
    }),
  );
  testUsers.push(id);
  return { id, email, entityRoles };
}

/**
 * An Executive with a sign-in of their own: a `users` row, a password and the role in each company,
 * which a command that closes or opens a sign-in, or changes a role, reads again under its lock
 * (`app.still_manages_people()`). `createTestPrincipal('executive')` has the grants alone.
 */
export async function createTestExecutive(
  entityIds: readonly number[] = ALL_ENTITY_IDS,
  options: { name?: string } = {},
): Promise<Principal> {
  const user = await createTestUser(
    entityIds.map((entityId) => ({ entityId, roleKey: 'executive' as const })),
    { name: options.name ?? 'test executive', password: true },
  );
  return principalFor('executive', entityIds, { id: user.id });
}

/**
 * A phone signed in to the field app for the person (`mobile_devices`), as the auth module writes
 * it, with a random token hash; answers the row's id.
 */
export async function createTestMobileDevice(userId: string): Promise<string> {
  const id = newId();
  const hash = Array.from({ length: 64 }, () => Math.floor(Math.random() * 16).toString(16)).join(
    '',
  );
  await asMigrator(
    (m) => m`insert into mobile_devices (id, user_id, device_id, name, app_version,
               refresh_token_hash, refresh_family_id, refresh_expires_at, signed_in_at)
             values (${id}, ${userId}, ${newId()}, 'Galaxy M14', '1.0.0', ${hash}, ${newId()},
                     now() + interval '30 days', now())`,
  );
  return id;
}

/** What the question to empty a phone was asked of (`field.device.empty`): its sign-in as it is now. */
export async function testPhoneAsRead(id: string): Promise<{ signedInAt: string }> {
  const [phone] = await asMigrator(
    (m) => m<{ at: Date }[]>`select signed_in_at as at from mobile_devices where id = ${id}`,
  );
  return { signedInAt: (phone?.at ?? new Date()).toISOString() };
}

/**
 * An import file that came through the pre-signed upload and passed its checks (`ready`), as
 * `imports.job.create` takes it, written with the migrator connection. The bytes themselves are
 * not stored (a caller that needs them puts them in a store under `key` itself): the command reads
 * only the record. Its checksum is random unless given, so tests
 * that import the same rows do not meet the refusal of a file imported before.
 */
export async function createReadyImportFile(
  entityId: number,
  createdBy: string,
  options: {
    id?: string;
    name?: string;
    size?: number;
    sha256?: string;
    status?: string;
    bucket?: string;
    key?: string;
    contentType?: string;
  } = {},
): Promise<string> {
  const id = options.id ?? newId();
  const sha256 =
    options.sha256 ??
    Array.from({ length: 64 }, () => Math.floor(Math.random() * 16).toString(16)).join('');
  await asMigrator(
    (m) => m`
      insert into files (id, entity_id, purpose, bucket, key, name, content_type, size, sha256,
                         status, created_by)
      values (${id}, ${entityId}, 'import', ${options.bucket ?? 'memory'},
              ${options.key ?? `${String(entityId)}/import/${id}.csv`}, ${options.name ?? 'leads.csv'},
              ${options.contentType ?? 'text/csv'}, ${options.size ?? 100}, ${sha256},
              ${options.status ?? 'ready'}, ${createdBy})
    `,
  );
  return id;
}

/** Run inside a request context. */
export function asPrincipal<T>(
  principal: Principal,
  fn: (ctx: RequestContext) => Promise<T>,
): Promise<T> {
  return withRequestContext(principal, {}, fn);
}

/** Run a statement with no context at all: the path every policy must fail closed on. */
export async function withoutContext<T = Record<string, unknown>>(query: SQL): Promise<T[]> {
  const result = await rawDb().execute(query);
  return result as unknown as T[];
}

/**
 * Tables readable with a context (shared reference data), hidden without one. Price tables need
 * `pricing.read`, which every seller role and the sizing agent hold.
 */
export const SHARED_TABLES = [
  'principals',
  'roles',
  'permissions',
  'role_permissions',
  'pipelines',
  'pipeline_stages',
  'lead_sources',
  'items',
  'pump_curves',
  'kits',
  'kit_components',
  'price_tiers',
  'price_lists',
  'price_list_items',
  'price_change_log',
  'tax_rates',
  'composite_supply_rules',
  // The PIN code master: read by every request, written only by the PIN code import (0102).
  'pin_codes',
  'users',
  // the group's call outcomes are seeded, so every caller with a context reads some
  'call_dispositions',
] as const;

/** Tables scoped by `app.entity_ids` (and, for CRM roots and children, by ownership). */
export const ENTITY_TABLES = [
  'entities',
  'teams',
  'contacts',
  'contact_phones',
  'accounts',
  'account_entities',
  'account_contacts',
  'customer_sites',
  'opportunities',
  'sizings',
  // children of the lead, read with it (docs/03-roadmap-appendix/phase1.md §7.3)
  'quotes',
  'quote_lines',
  'quote_versions',
  // an order of a quote is a child of its lead; a dealer's order is read with the dealer (S2)
  'sales_orders',
  'sales_order_lines',
  // a dealer's credit entries, read by Accounts and with the dealer (S2)
  'dealer_terms',
  'dealer_outstanding',
  // a commission on an order, read as the commission rules are (S2)
  'commission_accruals',
  'consents',
  'item_costs',
  'document_sequences',
  'audit_logs',
  'files',
  'import_mapping_templates',
  'import_jobs',
  'import_rows',
  // read in the request's companies or as the caller's own rows (0049)
  'user_entity_roles',
  // who was in which team and since when, read by whoever changes the teams
  'team_membership_changes',
  // a child of the customer, read with it (ADR 0008)
  'referral_partners',
  'activities',
  'tasks',
  // tags allow entity_id null for the whole group, as teams do
  'tags',
  'opportunity_tags',
  // a child of the lead, read with it (docs/03-roadmap-appendix/phase1.md §7.2)
  'calls',
  // read when both customers, or both leads of the company, are readable (D1)
  'duplicate_candidates',
  // read with the kept customer (D1)
  'customer_merges',
  // agent settings allow entity_id null for the whole group, as tags do
  'agent_configs',
  'agent_runs',
  'agent_actions',
  'inbox_items',
  // AU1: a run's masked prompts and answers, read only with audit.read in the company.
  'agent_run_traces',
  // vault files and their chunks allow entity_id null for the whole group, and are read by
  // sensitivity as well (docs/03-roadmap-appendix/phase1.md §8.4)
  'knowledge_files',
  'knowledge_chunks',
  // Playbook directives allow entity_id null for the whole group and are read by audience, and
  // a draft only by the playbook grants; the conflict check's pairs are read with their draft
  // (docs/03-roadmap-appendix/phase2.md §5.4)
  'playbook_directives',
  'playbook_conflict_checks',
  // a person's own notices in the request's companies (docs/03-roadmap-appendix/phase1.md §8.1)
  'notifications',
  // a person's own Ask the Business conversations and their messages, read in a request covering
  // every company the conversation covers (docs/03-roadmap-appendix/phase2.md §6.5)
  'ask_conversations',
  'ask_messages',
  // a caller's or a team's targets: the subject, their team lead, the GM and the Executive read
  // them (docs/03-roadmap-appendix/phase1.md §9)
  'targets',
  // a person's own profile, and others' to whoever manages them (docs/03-roadmap-appendix/phase1.md §8.2)
  'caller_profiles',
  // a company's numbers, read by every principal acting in it (docs/03-roadmap-appendix/phase2.md §5.2)
  'entity_channels',
  // WhatsApp threads and their messages, read under the customer's read rule; a company's
  // templates, read by every principal acting in it (docs/03-roadmap-appendix/phase2.md §6.1)
  'whatsapp_threads',
  'whatsapp_messages',
  'whatsapp_templates',
  // a company's map of each customer milestone to its template, read by every principal acting
  // in it (docs/03-roadmap-appendix/phase2.md §7.1)
  'whatsapp_milestones',
  // a company's connected forms and sites, and its website keys: read and written by an Executive
  // (crm.sources.write); a lead's qualification facts, read with the lead
  // (docs/03-roadmap-appendix/phase2.md §6.2)
  'ingest_sources',
  'ingest_keys',
  'lead_qualifications',
  // a provider's call, a child of the lead, read with it (docs/03-roadmap-appendix/phase2.md §6.3)
  'provider_calls',
  // the Caller Co-pilot's briefs and call summaries, a child of the lead, read with it
  // (docs/03-roadmap-appendix/phase2.md §7.3)
  'copilot_notes',
  // AG3: the Chief of Staff's morning briefing, read with every grant it was made from
  // (docs/runs/phase6/ag3-chief-of-staff.md point 7)
  'chief_briefings',
  // a person's own Talk to Shakti sessions, and everyone's to the Executive, read in a request
  // covering every company the session covers (docs/03-roadmap-appendix/phase2.md §7.5)
  'voice_sessions',
  // VC1: a spoken request's proposals, read only by their own person in a request covering the
  // proposal's company (docs/03-roadmap-appendix/phase6.md §5)
  'voice_commands',
  // U1: the group's vendor master, read acting in any company with inventory.stock.read or
  // procurement.po.write; supplier quotes, of the group or of one company, read only with
  // procurement.rate.read (docs/03-roadmap-appendix/phase3.md §6.3)
  'vendors',
  'vendor_contacts',
  'item_vendors',
  'vendor_quotes',
  // H1: a company's serials, stock movements and balances, read with inventory.stock.read for the
  // company; each movement's cost with finance.cost.read (docs/03-roadmap-appendix/phase3.md §5)
  'serials',
  'stock_movements',
  'stock_movement_costs',
  'stock_balances',
  // H3: a company's stock counts, read with inventory.stock.read or .move for the company; their
  // lines only with inventory.stock.adjust, and never the expected quantity, which no request
  // role selects (docs/03-roadmap-appendix/phase3.md §7.3)
  'stock_counts',
  'stock_count_lines',
  // J3: a company's document requirements, read by every principal acting in it; a customer's
  // documents, read by documents.read per scope and a sensitive one only with
  // documents.sensitive.read; an identity document's last four digits, read with its document
  // and only with documents.sensitive.read (docs/03-roadmap-appendix/phase4.md §6.3)
  'document_requirements',
  'documents',
  'identity_documents',
  // J7: a project's asks for documents and the documents its customer sent on WhatsApp, read with
  // the project (projects.read per scope); written by a person who writes the project, and by the
  // platform's definers (docs/03-roadmap-appendix/phase4.md §7.5)
  'document_requests',
  'document_intakes',
  // AG2: the alert that a project's step ran past its days, read with the project (projects.read
  // per scope) or by the person it was raised to; written only by its definer and dismissed once
  // by a person (docs/03-roadmap-appendix/phase6.md §5)
  'project_sla_alerts',
  // R3: a company's warranty claims, read with inventory.stock.read or inventory.warranty.write for
  // the company; their costs with finance.cost.read (docs/03-roadmap-appendix/phase3.md §7.5)
  'warranty_claims',
  'warranty_claim_costs',
  // TC2: a company's Tally mirror, read with finance.read for the company (purchase vouchers with
  // procurement.rate.read as well) and written only by the connector's definers; the companies
  // mapped to a connector and their cursors, read by an Executive too
  // (docs/03-roadmap-appendix/phase5.md §6.3)
  'tally_connector_companies',
  'tally_cursors',
  'tally_vouchers',
  'tally_purchase_vouchers',
  'tally_ledgers',
  'tally_snapshots',
  'tally_voucher_tombstones',
  'tally_refused_rows',
  // U2: a company's reorder rules, purchase orders and goods receipts, read with
  // inventory.stock.read or procurement.po.write (receipts also with procurement.grn.write); the
  // rates of their lines only with procurement.rate.read (docs/03-roadmap-appendix/phase3.md §7.2)
  'reorder_rules',
  'purchase_orders',
  'po_lines',
  'po_line_rates',
  'goods_receipts',
  'goods_receipt_lines',
  'goods_receipt_line_rates',
  // HR1: a company's people, read by themselves, by HR, and by the approvers of their leave in
  // scope; their leave requests and balance movements, read with them; shifts, holidays and leave
  // types of a company or of the group, read acting in any company (docs/03-roadmap-appendix/phase5.md §5)
  'employees',
  'leave_requests',
  'leave_balances',
  'shifts',
  'holidays',
  'leave_types',
  // F4: a company's offices and hubs, read acting in it; a person's check-ins and expense claims
  // with their lines, read by the person, and by HR (check-ins) or the Executive (claims)
  // (docs/03-roadmap-appendix/phase4.md §8.5)
  'attendance_sites',
  'attendance_events',
  'expense_claims',
  'expense_lines',
  // FN5: a company's job costs, read only with finance.cost.read; its monthly reimbursements,
  // read with finance.payment.write (docs/03-roadmap-appendix/phase5.md §8.1)
  'job_cost_entries',
  'expense_reimbursements',
  // FN6: an order's budget at cost, read only with finance.cost.read (docs/03-roadmap-appendix/
  // phase5.md §8.2)
  'job_budgets',
  // HR2: requests to correct a day and the decisions on check-ins under review, read by the
  // person, by hr.attendance.read for the company or for the people the caller manages, and by HR
  // (docs/03-roadmap-appendix/phase5.md §7.4)
  'regularisations',
  'attendance_event_reviews',
  // FN1: an order's proformas, their lines and its payment milestones, read with finance.read over
  // the order; a company's payment terms, read with finance.read (docs/03-roadmap-appendix/
  // phase5.md §6.1)
  'proformas',
  'proforma_lines',
  'payment_milestone_templates',
  'payment_milestones',
  // TC3: a voucher's links to its order and the payments they made, append-only, read with
  // finance.read over the order and written only by the reconciliation definers
  // (docs/03-roadmap-appendix/phase5.md §7.1)
  'reconciliation_links',
  'payments',
  // FN3: a milestone's payment reminders, read with finance.read over the order
  // (docs/03-roadmap-appendix/phase5.md §7.2)
  'payment_reminders',
  // H2: a company's order needs and reservations, read with inventory.stock.read for the company
  // (docs/03-roadmap-appendix/phase3.md §7.1)
  'reservation_needs',
  'reservations',
  // D2: a company's dispatches, read with inventory.stock.read or inventory.dispatch.write for the
  // company, or with their order; their lines, picks, serials, packages, challan and e-way bills
  // read with them (docs/03-roadmap-appendix/phase3.md §8.1)
  'dispatches',
  'dispatch_lines',
  'dispatch_picks',
  'dispatch_serials',
  'dispatch_packages',
  'delivery_challans',
  'eway_bills',
  // D2: a transfer's value, a cost: read only with finance.cost.read for the company
  'dispatch_costs',
  // R2: a company's returns, read with inventory.stock.read for the company (a supplier return
  // also with procurement.grn.write), their lines and serials with them; its leftover stock with
  // inventory.stock.read (docs/03-roadmap-appendix/phase3.md §9.1)
  'stock_returns',
  'stock_return_lines',
  'stock_return_serials',
  'surplus_pool',
  // J1: a company's projects, read with projects.read for the company or at `own` scope when the
  // caller is on one; their steps and people read with them; the company's checklists read by any
  // holder of projects.read (docs/03-roadmap-appendix/phase4.md §5)
  'projects',
  'project_assignments',
  'project_milestones',
  'project_flow_templates',
  // J2: a company's lenders, read by every principal acting in it; a customer's loan, read with
  // the customer's relationship in the loan's company (docs/03-roadmap-appendix/phase4.md §6.2)
  'lenders',
  'customer_loans',
  // J6: a company's checklists, read by any holder of projects.read; a project's inspections, read
  // with it; its cost lines, read only with finance.cost.read for the company
  // (docs/03-roadmap-appendix/phase4.md §7.3)
  'checklists',
  'qc_inspections',
  'project_cost_lines',
  // F3: a project's survey, its photos and the customer's signature at handover, read with the
  // project (docs/03-roadmap-appendix/phase4.md §8.4)
  'surveys',
  'survey_photos',
  'project_signatures',
  // FN4: a company's monthly stock valuation checks, read only with finance.cost.read for the
  // company (docs/03-roadmap-appendix/phase5.md §7.3)
  'stock_valuation_checks',
  // J5: a company's crews, read by any holder of projects.read there; its visits, read with
  // projects.read for the company, by its schedulers, or by the person on one; time away, read by
  // the schedulers and the person (docs/03-roadmap-appendix/phase4.md §7.2)
  'crews',
  'crew_members',
  'schedule_slots',
  'unavailability',
  // HP1: the feedback people send from the help panel, read with help.feedback.read for the
  // company (docs/03-roadmap-appendix/phase7.md §4)
  'help_feedback',
  // DP1: a company's privacy requests, incidents and grievance contact, read with privacy.read for
  // the company (docs/runs/phase7/dp1-privacy-rights.md)
  'privacy_requests',
  'privacy_incidents',
  'privacy_contacts',
  // fu-erase-own: what an erasure request asked about or waits for, read with the request
  'privacy_request_items',
  // J4: a PM Surya Ghar project's application, its gates and their history, read with the project
  // (projects.read for the company, or at `own` scope by a person on it)
  // (docs/03-roadmap-appendix/phase4.md §7.1)
  'subsidy_applications',
  'subsidy_gates',
  'subsidy_gate_events',
  // J10: a gate's DISCOM packs, read with the project (projects.read for the company, or at `own`
  // scope by a person on it) (docs/03-roadmap-appendix/phase4.md §8.3)
  'discom_packs',
  // J9: the times the Concierge offered a chat's customer for a visit, read by whoever reads the
  // chat and by the company's schedulers and project readers (docs/03-roadmap-appendix/phase4.md
  // §8.2)
  'visit_offers',
  // J11: a project's handover and its CMC terms, read with the project (projects.read for the
  // company, or at `own` scope by a person on it); written only by their definers
  // (docs/03-roadmap-appendix/phase4.md §9.1)
  'project_handovers',
  'cmc_register',
  // HR3: a company's incentive rules and slabs, read with hr.incentive.manage; its closed months,
  // read by any reader of a statement; the incentive ledger, append-only, read by its person and by
  // HR and the Executive (docs/03-roadmap-appendix/phase5.md §8.3)
  'incentive_rules',
  'incentive_rule_slabs',
  'incentive_closes',
  'incentive_accruals',
  // HR4: a company's sheets of salary inputs for the CA, their frozen lines and the reimbursement
  // runs each took, append-only, read with hr.export alone (docs/03-roadmap-appendix/phase5.md §9.1)
  'salary_sheets',
  'salary_sheet_lines',
  'salary_sheet_runs',
] as const;

/**
 * Tables owned by the auth module (docs/05-database.md §3): `auth_service` has full access, `app_user`
 * has column-level access to `sessions` and none to the rest. They sit outside the generic loops
 * and are asserted in identity-scope.test.ts.
 */
export const AUTH_TABLES = [
  'sessions',
  'auth_accounts',
  'auth_verifications',
  'user_two_factor',
  // F1: the field app's phones; app_user reads their columns without a secret and signs one out
  // (mobile-devices.test.ts).
  'mobile_devices',
] as const;

/**
 * Platform tables the application may only insert into (docs/05-database.md §5): `app_user` cannot
 * read them back, so the select-based loops do not apply. The outbox publisher reads and marks
 * deliveries; asserted in outbox.test.ts.
 */
export const OUTBOX_TABLES = ['outbox_events'] as const;

/**
 * Tables scoped to the calling principal rather than an entity: each caller reads and writes its
 * own rows only, so a context with an empty entity scope still sees its own. Asserted in
 * idempotency-keys.test.ts, saved-views.test.ts and notifications.test.ts.
 */
export const PRINCIPAL_TABLES = [
  'idempotency_keys',
  'saved_views',
  'notification_preferences',
  'push_subscriptions',
] as const;

/**
 * Platform tables of no company that only a database job writes and only a permission at scope
 * `all` reads (docs/05-database.md §7): no request role inserts, updates or deletes them, and most
 * callers with a context read nothing, so neither the shared loops (readable by any caller) nor
 * the entity loops (scoped by company) apply. Asserted in retention.test.ts, agents.test.ts and
 * webhooks.test.ts (`webhook_inbox`, which no request role reads at all), whatsapp.test.ts
 * (`whatsapp_message_keys`, Meta's message ids, read and written only by the WhatsApp definers)
 * and whatsapp-quotes.test.ts (`whatsapp_milestone_sends`, each milestone once per subject,
 * read and written only by the milestone definers).
 */
export const PLATFORM_TABLES = [
  'retention_runs',
  'agent_evals',
  'webhook_inbox',
  'whatsapp_message_keys',
  'whatsapp_milestone_sends',
] as const;

/**
 * CRM set-up tables that start empty until the workshop answers (docs/03-roadmap-appendix/phase1.md §11), so
 * the shared loops, which expect rows for any caller, do not apply: lead score rules (read like
 * call outcomes, and in the role × company matrix through GROUP_WIDE_SHARED_TABLES) and
 * commission rules (read only with `crm.config.write:all` or `finance.payment.write`; the person
 * confirming an order reaches a rule only through the definers of 0117, which check
 * `sales.order.confirm` over the order). Asserted in crm-config.test.ts.
 */
export const CONFIG_TABLES = [
  'lead_score_rules',
  'commission_rules',
  // F1: feature flags start empty; read with any context, written with admin.flags.write
  // (feature-flags.test.ts).
  'feature_flags',
  // J7: a company's document settings start empty (in the trial); read with any context in the
  // company, written by an Executive (document-collection.test.ts).
  'document_settings',
] as const;

/**
 * Tables of no company read only by a holder of a permission, in a request with a company, so
 * neither the shared loops (readable with any context) nor the entity loops (scoped by company)
 * apply: H1's hubs and bins, read with inventory.stock.read and written with
 * inventory.stock.adjust for every company. Asserted in stock-ledger.test.ts.
 */
export const PERMISSION_SHARED_TABLES = ['warehouses', 'bins'] as const;

/**
 * TC2: the Tally connectors, of no company (one serves several), read only by an Executive
 * (`admin.integrations.write`) in a request with a company, column by column so their sealed keys
 * stay unread, and written only by the admin definers. Asserted in tally.test.ts.
 */
export const CONNECTOR_TABLES = [
  'tally_connectors',
  // TC4: the connector's releases and update reports, read the same way and written only by their
  // definers (tally-releases.test.ts).
  'tally_connector_releases',
  'tally_connector_update_reports',
] as const;

/** Every table under RLS. A new business table is added here and to one of the lists above. */
export const RLS_TABLES = [...SHARED_TABLES, ...ENTITY_TABLES] as const;

export type RlsTable = (typeof RLS_TABLES)[number];

export function countRows(table: RlsTable): SQL {
  return sql`select count(*)::int as n from ${sql.identifier(table)}`;
}

/** Row count of `table` as seen by `principal`. */
export async function countAs(principal: Principal, table: RlsTable): Promise<number> {
  return asPrincipal(principal, async ({ tx }) => {
    const rows = (await tx.execute(countRows(table))) as unknown as { n: number }[];
    return rows[0]?.n ?? 0;
  });
}
