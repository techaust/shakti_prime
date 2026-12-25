// Prepares the database for the journeys, on the host: migrates and seeds, then makes the people
// of `e2e/support/users.ts` idempotently and writes what the specs need to `e2e/.auth/users.json`.
// Run by `pnpm --filter web e2e:seed` (and so by `e2e` and `e2e:snap`) before the Playwright runner.
import {
  AGENT_PRINCIPAL_IDS,
  newId,
  PlaybookWordsAsRead,
  SYSTEM_WORKERS_PRINCIPAL_ID,
} from '@shakti/contracts';
import { closeAuthDb } from '@shakti/db/auth';
import {
  asMigrator,
  closeDb,
  createReadyImportFile,
  createTestMobileDevice,
  prepareDatabase,
  principalFor,
  roleId,
  writeTeamHistory,
} from '@shakti/db/testing';
import {
  addKnowledgeFile,
  approvePlaybookDirective,
  checkPlaybook,
  createAiProvider,
  draftPlaybookDirective,
  createImportJob,
  createLead,
  executeCommand,
  fakeModelTransport,
  fakeReply,
  indexKnowledgeFile,
  memoryKeyValue,
  memoryLogger,
  memoryMailer,
  notifyEvent,
  parseImportFile,
  setEntityChannel,
  setReferralPartner,
  setTarget,
} from '@shakti/domain';
import { createHash } from 'node:crypto';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { createAuth } from '../../src/auth/create-auth';
import { fileStore } from '../../src/files/store';
import { renderMaskedPages } from '../../src/workers/files/pdf-pages';
// The WAV writer alone: the package's index loads the contracts, whose JSON a journey cannot import.
import { writeWav } from '@shakti/voice/recording';
import { readWordText } from '../../src/workers/knowledge/read-word';
import { converterKey, CONVERTER_NAME } from '../converting-fixtures';
import { POP_CALLER_NAME, popCallerKey } from '../screen-pop-fixtures';
import { ACROSS_CALLERS, ACROSS_COMPANIES, ACROSS_LEAD } from '../team-lead-across-fixtures';
import { wordDocument } from '../support/docx';
import { writePrintPages } from './print-pages';
import { ensureConvertingJourneys } from './converting';
import { ensureTeamLeadAcross } from './team-lead-across';
import { ensureConciergeJourneys } from './concierge';
import { ensureCopilotJourneys, ensureTranscriptJourneys } from './copilot';
import { ensureDocumentJourneys } from './documents';
import { ensureDocumentCollectionJourneys } from './document-collection';
import { deliverWaitingEvents } from './deliver-waiting';
import { ensureFinanceJourneys } from './finance';
import { ensureFullLeads } from './full-leads';
import { ensureUnownedLeads } from './unowned-leads';
import { ensureReconciliationJourneys } from './reconciliation';
import { ensureTallyCheckJourneys } from './tally-checks';
import { ensureTeamDayJourney, LONG_AGO } from './team-day';
// HR3 incentives
import { ensureIncentiveJourneys } from './incentives';
// FN3 collections
import { ensureCollectionsJourneys } from './collections';
import { ensureLoanJourneys } from './loans';
import { ensureOrderJourneys } from './orders';
import { ensureDealerCreditJourneys } from './dealer-credit';
import { archiveAddedPartners, resetPipelineStages } from './pipelines';
import { ensureQuoteJourneys } from './quotes';
// U1 vendors and supplier quotes.
import { ensureProcurementJourneys } from './procurement';
// U2 purchase orders.
import { ensurePurchaseOrderJourneys } from './purchase-orders';
// D2 dispatch.
import { ensureDispatchJourneys } from './dispatch';
// R2 returns and the surplus pool.
import { ensureReturnsJourneys } from './returns';
// J8 DCR/ALMM and loan gates on dispatch
import { ensureDispatchGateJourneys } from './dispatch-gates';
import { ensureGoodsAndMoneyJourneys } from './goods-and-money';
import { ensureScreenPopJourneys } from './screen-pop';
import { ensureShadowPackJourney } from './shadow-pack';
// G6 Phase 6 exit pack: the agents' traces and the two Phase 6 shadow reports.
import { ensureAgentTracesJourney } from './agent-traces';
import { ensurePhase6ReportsJourney } from './phase6-reports';
import { ensureStockJourneys } from './stock';
// H3 stock counts
import { ensureStockCountJourneys } from './stock-counts';
// H4 the Inventory home
import { ensureInventoryHomeJourneys } from './inventory-home';
// R3 warranty claims.
import { ensureWarrantyJourneys } from './warranty';
// DP1 privacy rights
import { ensurePrivacyJourneys } from './privacy';
// HR1 people and leave
import { ensureHrJourneys } from './hr';
// VS Home
import { ensureHomeJourney } from './home';
import { ensurePersonLeavesJourney } from './person-leaves';
import { ensureHomeWorkJourney } from './home-work';
// F4 attendance and expense capture.
import { ensureExpenseJourneys } from './expenses';
// FN5 expense approval and reimbursement
import { ensureExpenseApprovalJourneys } from './expense-approval';
// HR2 attendance review
import { ensureAttendanceJourneys } from './attendance';
// HR4 the monthly sheet for the CA
import { ensureSalarySheetJourneys } from './salary-sheet';
import { ensurePlainOrderJourneys } from './orders-without-prices';
import { ensureReservationJourneys } from './reservations';
// J1 projects
import { ensureProjectJourneys } from './projects';
// J4 PM Surya Ghar and subsidy gates
import { ensureSubsidyJourneys } from './subsidy';
// J10 DISCOM packs
import { ensureDiscomPackJourneys } from './discom-packs';
import { ensureQcJourneys } from './qc-costs';
// J11 handover, warranty and the CMC register
import { ensureHandoverJourneys } from './project-handover';
// F3 field jobs in the app
import { ensureFieldJobJourneys } from './field-jobs';
// FN6 job costing
import { ensureJobCostJourneys } from './job-costs';
// J5 scheduling board
import { ensureScheduleJourneys } from './schedule';
// F5 a visit's notice to its engineer
import { ensureFieldNoticeJourneys } from './field-notices';
import { ensureVisitJourneys } from './visits';
// The visits of a PM Surya Ghar project, from the queue to done
import { ensureProjectVisitJourneys } from './project-visits';
// AG2 the Project Orchestrator.
import { ensureOrchestratorJourneys } from './orchestrator';
// VC1 Voice Command mode
import { ensureVoiceCommandJourneys } from './voice-command';
// F1 field app foundation.
import { ensureFieldPhones } from './field';
// Q1 labels
import { ensureLabelJourneys } from './labels';
import { suggestFollowUp } from './stand-in-agent';
import { ensureTriageJourney } from './triage';
// AU1 the sign-off journey.
import { ensureAutonomyJourney } from './autonomy';
// AG3 the morning briefing journey.
import { ensureChiefBriefingJourney } from './chief-briefing';
// AG1 the Sizing & Quote agent's suggested quotes.
import { ensureSizingAgentJourneys } from './sizing-agent';
import { ensureUatJourneys } from './uat';
import { ensureWhatsAppJourneys } from './whatsapp';
import { ensureWhatsAppQuoteJourneys } from './whatsapp-quotes';
import { totpCode } from '../support/totp';
import {
  AUTH_DIR,
  CALLING_NUMBERS,
  FIELD_PHONES,
  fieldPhoneOwnerKey,
  E2E_PASSWORD,
  emailFor,
  HOME_JOURNEY,
  HOME_WORK_JOURNEY,
  INBOX_SUGGESTIONS,
  KILL_SWITCH,
  PERSON_LEAVES_JOURNEY,
  PROJECTS,
  REFERRAL_PARTNER,
  WALK_IN_PIN,
  OTHER_ROLES,
  SIGNED_IN_ROLES,
  SEND_AGAIN_COMPANY,
  SNAPSHOT_COMPANY,
  SNAPSHOT_HELD_BACK_ID,
  SNAPSHOT_IMPORT_FILE,
  SNAPSHOT_LEADS,
  WHATSAPP,
  SNAPSHOT_SUGGESTIONS,
  SNAPSHOT_TEAM,
  TEAM_DAY_JOURNEY,
  SNAPSHOT_PLAYBOOK,
  READER_RECORDING,
  SNAPSHOT_RECORDING,
  SNAPSHOT_VAULT,
  type ProjectName,
  type SeededUsers,
  DOCUMENT_COLLECTION_JOURNEY,
  PROJECT_VISIT_JOURNEY,
} from '../support/users';

type RoleKey = Parameters<typeof roleId>[0];

/** The team of company 1 that the tele-caller and the team lead share. */
const CALLING_TEAM = 'Tele-calling team';

// The breached-password range service is the one outside call these flows make; the test phrase
// is not in it, and the seed never depends on the network.
// A seed that stops making progress fails with the step it was on, instead of holding a CI job
// until its own time runs out.
const SEED_LIMIT_MS = 5 * 60_000;
const started = Date.now();
let step = 'starting';
const watchdog = setTimeout(() => {
  console.error(`e2e seed: no end after ${String(SEED_LIMIT_MS / 60_000)} minutes, at: ${step}`);
  process.exit(1);
}, SEED_LIMIT_MS);
function progress(next: string): void {
  step = next;
  console.warn(`e2e seed: ${next} (${String(Math.round((Date.now() - started) / 1000))} s)`);
}

const realFetch = globalThis.fetch;
globalThis.fetch = (input, init) => {
  const url = input instanceof Request ? input.url : input.toString();
  if (url.includes('pwnedpasswords')) return Promise.resolve(new Response('', { status: 200 }));
  return realFetch(input, init);
};

const mailer = memoryMailer();
const auth = createAuth(
  {
    keyValue: memoryKeyValue(),
    mailer,
    fetch: globalThis.fetch,
    now: () => new Date(),
    turnstileSecretKey: '',
  },
  { nextCookies: false },
);

/** A company's team of this name, made when missing. */
async function ensureTeam(entityId: number, name: string): Promise<string> {
  return asMigrator(async (m) => {
    const [found] = await m<{ id: string }[]>`
      select id from teams where entity_id = ${entityId} and name = ${name}`;
    if (found !== undefined) return found.id;
    const id = newId();
    await m`insert into teams (id, entity_id, name) values (${id}, ${entityId}, ${name})`;
    return id;
  });
}

/**
 * The person with this email, made when missing; their roles are set to exactly these, each with
 * its team, which they have been in all along: their work counts for the team they were in when they
 * did it, and Home would else say that everybody joined on the day of the seed.
 */
async function ensureUser(
  email: string,
  name: string,
  roleKey: RoleKey,
  entityIds: readonly number[],
  teamIds: Partial<Record<number, string>> = {},
  otherRoles: Partial<Record<number, RoleKey>> = {},
): Promise<string> {
  const rolesHeld = [
    ...entityIds.map((entityId) => [entityId, roleKey] as const),
    ...Object.entries(otherRoles).flatMap(([entityId, role]) =>
      role === undefined ? [] : [[Number(entityId), role] as const],
    ),
  ];
  const userId = await asMigrator((m) =>
    m.begin(async (tx) => {
      const [existing] = await tx<{ id: string }[]>`select id from users where email = ${email}`;
      const id = existing?.id ?? newId();
      if (existing === undefined) {
        await tx`insert into principals (id, kind, display_name) values (${id}, 'user', ${name})`;
        await tx`insert into users (id, name, email, status)
                 values (${id}, ${name}, ${email}, 'invited')`;
      }
      // Every run starts from the default look and name, so the screenshots compare like with like.
      await tx`update users set theme = 'system', contrast = 'standard', name = ${name}
               where id = ${id}`;
      await tx`update principals set display_name = ${name} where id = ${id}`;
      await tx`delete from user_entity_roles where user_id = ${id}`;
      for (const [entityId, role] of rolesHeld) {
        await tx`insert into user_entity_roles (id, user_id, entity_id, role_id, team_id)
                 values (${newId()}, ${id}, ${entityId}, ${roleId(role)},
                         ${teamIds[entityId] ?? null})`;
      }
      return id;
    }),
  );
  for (const entityId of entityIds) {
    const teamId = teamIds[entityId];
    if (teamId !== undefined)
      await writeTeamHistory(userId, entityId, [{ teamId, from: LONG_AGO }]);
  }
  return userId;
}

/** A set-password link for this person, as the invite mail carries it. */
async function setPasswordLink(email: string): Promise<string> {
  await auth.api.requestPasswordReset({ body: { email, redirectTo: '/set-password' } });
  const mail = mailer.sent.findLast((m) => m.to === email);
  const link = /https?:\/\/\S+reset-password\/\S+/.exec(mail?.text ?? '')?.[0];
  if (link === undefined) throw new Error(`no set-password link was sent to ${email}`);
  return link;
}

async function setPassword(email: string): Promise<void> {
  const link = await setPasswordLink(email);
  const token = /reset-password\/([^?\s]+)/.exec(link)?.[1] ?? '';
  await auth.api.resetPassword({ body: { newPassword: E2E_PASSWORD, token } });
}

async function removeAuthenticator(userId: string): Promise<void> {
  await asMigrator(async (m) => {
    await m`delete from user_two_factor where user_id = ${userId}`;
    await m`update users set two_factor_enabled = false where id = ${userId}`;
  });
}

/** Removes any earlier authenticator app and sets up a fresh one; answers its secret. */
async function enrolAuthenticator(userId: string, email: string): Promise<string> {
  await removeAuthenticator(userId);
  const signedIn = await auth.api.signInEmail({
    body: { email, password: E2E_PASSWORD },
    returnHeaders: true,
  });
  const cookie = signedIn.headers
    .getSetCookie()
    .map((c) => c.split(';')[0] ?? '')
    .join('; ');
  const headers = new Headers({ cookie });
  const enrol = await auth.api.enableTwoFactor({
    body: { password: E2E_PASSWORD, method: 'totp' },
    headers,
  });
  if (enrol.method !== 'totp') throw new Error('expected an authenticator app enrolment');
  const secret = new URL(enrol.totpURI).searchParams.get('secret') ?? '';
  await auth.api.verifyTOTP({ body: { code: totpCode(secret) }, headers });
  return secret;
}

/**
 * A lead in one company, made once, for the list and the company switcher journeys. It is found
 * again by what only the seed writes: its owner, a person of `users.ts` whom no other suite ever
 * makes, in that company, with that contact name. A name alone would match a customer another
 * suite made on the same database (the security suite's own "Kamla Devi"), and the lead would
 * never be made.
 */
async function ensureLead(
  owner: { id: string; roleKey: RoleKey; entityIds: readonly number[] },
  entityId: number,
  name: string,
  phone: string,
): Promise<void> {
  const [found] = await asMigrator(
    (m) => m<{ n: number }[]>`
      select count(*)::int as n
        from opportunities o
        join account_contacts ac on ac.account_id = o.account_id
        join contacts c on c.id = ac.contact_id
       where o.owner_id = ${owner.id} and o.entity_id = ${entityId} and c.name = ${name}`,
  );
  if ((found?.n ?? 0) > 0) return;
  const principal = principalFor(owner.roleKey, owner.entityIds, { id: owner.id });
  await executeCommand(principal, {}, createLead, {
    entityId,
    pipelineKey: 'farmer_pumps',
    contact: { name, phone },
    account: { type: 'farm' },
    site: { type: 'borewell', village: 'Kishangarh', pin: '305801' },
    consent: { channel: 'whatsapp', purpose: 'service', source: 'walk_in_form', textVersion: 'v1' },
    sourceCode: 'walk_in',
  });
}

/** The lead the seed made for this owner in this company, by its contact's name. */
async function leadId(ownerId: string, entityId: number, name: string): Promise<string> {
  const [found] = await asMigrator(
    (m) => m<{ id: string }[]>`
      select o.id
        from opportunities o
        join account_contacts ac on ac.account_id = o.account_id
        join contacts c on c.id = ac.contact_id
       where o.owner_id = ${ownerId} and o.entity_id = ${entityId} and c.name = ${name}
       order by o.created_at
       limit 1`,
  );
  if (found === undefined)
    throw new Error(`no seeded lead for ${name} in company ${String(entityId)}`);
  return found.id;
}

/** The team the person belongs to in a company. */
async function teamOf(userId: string, entityId: number): Promise<string> {
  const [found] = await asMigrator(
    (m) => m<{ team_id: string | null }[]>`
      select team_id from user_entity_roles where user_id = ${userId} and entity_id = ${entityId}`,
  );
  if (found?.team_id == null)
    throw new Error(`${userId} is in no team of company ${String(entityId)}`);
  return found.team_id;
}

const IST_OFFSET_MS = 330 * 60_000;
const DAY_MS = 86_400_000;

/** The start of the Indian day `days` after today's (0 is today), as milliseconds since 1970. */
function istDayStart(days: number): number {
  return Math.floor((Date.now() + IST_OFFSET_MS) / DAY_MS) * DAY_MS - IST_OFFSET_MS + days * DAY_MS;
}

/** The same id for the same label on every run, so a row written again is found, not doubled. */
function stableId(label: string): string {
  const h = createHash('sha1').update(label).digest('hex');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-7${h.slice(13, 16)}-8${h.slice(17, 20)}-${h.slice(20, 32)}`;
}

/**
 * Calls a person logged on one lead "today", written as the table owner so they exist whatever the
 * hour (calling itself is possible only from 9 AM to 9 PM; the journeys' own calls run on a shifted
 * clock, never these). Written for today and for tomorrow of the Indian calendar, at 10 AM: a seed
 * that runs just before midnight and journeys that run just after it each find the same figure
 * "today", and a seed run again the same day writes nothing more (fixed ids per day).
 */
async function seedCalls(
  label: string,
  who: { callerId: string; entityId: number; opportunityId: string; count: number },
): Promise<void> {
  const [outcome] = await asMigrator(
    (m) => m<{ id: string }[]>`
      select id from call_dispositions
       where entity_id is null and segment is null and archived_at is null
       order by position limit 1`,
  );
  if (outcome === undefined) throw new Error('no call outcome seeded');
  for (const day of [0, 1]) {
    const dayStart = istDayStart(day);
    const date = new Date(dayStart + IST_OFFSET_MS).toISOString().slice(0, 10);
    for (let n = 0; n < who.count; n += 1) {
      const startedAt = new Date(dayStart + 10 * 3_600_000 + n * 60_000).toISOString();
      await asMigrator(
        (m) => m`insert into calls (id, entity_id, opportunity_id, caller_id, direction,
                                   number_series, disposition_id, attempt_no, started_at)
                 values (${stableId(`${label}:${date}:${String(n)}`)}, ${who.entityId},
                         ${who.opportunityId}, ${who.callerId}, 'outbound', 'manual',
                         ${outcome.id}, 1, ${startedAt}::timestamptz)
                 on conflict (id) do nothing`,
      );
    }
  }
}

/**
 * The agents' runs the seed made in the snapshot company, dated to the start of tomorrow in India,
 * in the order they were made. The Executive's home adds up "AI spending today" from the start of
 * the Indian day and "this month" from the start of its month, neither with an end, so runs dated
 * tomorrow count in both whether the page opens before or after the midnight (18:30 UTC) that
 * follows the seed. Written as the table owner with the append-only trigger set aside for the one
 * transaction; no journey runs an agent in this company.
 */
async function datePicturedAgentRuns(): Promise<void> {
  const tomorrow = new Date(istDayStart(1)).toISOString();
  await asMigrator((m) =>
    m.begin(async (tx) => {
      await tx`set local session_replication_role = replica`;
      await tx`update agent_runs r
                  set created_at = ${tomorrow}::timestamptz + n.place * interval '1 millisecond'
                 from (select id, row_number() over (order by created_at, id) as place
                         from agent_runs where entity_id = ${SNAPSHOT_COMPANY.entityId}) n
                where r.id = n.id`;
    }),
  );
}

/**
 * An update held back after ten tries, as the publisher leaves one (Integration health). Written
 * as the table owner: no request role writes the outbox's delivery columns. The type is one no
 * worker listens to, so a replay is marked delivered without being sent.
 */
async function holdBackUpdate(id: string, entityId: number, heldAt: string): Promise<void> {
  await asMigrator(
    (m) => m`insert into outbox_events (id, entity_id, type, aggregate_type, aggregate_id,
                                        payload_json, attempts, last_error, dead_lettered_at,
                                        created_at)
             values (${id}, ${entityId}, 'admin.user.reactivated', 'user', ${newId()},
                     '{"v": 1}'::jsonb, 10, 'worker_failed', ${heldAt}::timestamptz,
                     ${heldAt}::timestamptz - interval '4 hours')
             on conflict (id) do nothing`,
  );
}

/**
 * A message from another system that failed after its retries (Integration health › Messages from
 * other systems), as the failure callback leaves one. Written as the table owner: no request role
 * writes `webhook_inbox`. Its payload is one the Lead Ads contract refuses, so Process again
 * handles it and it fails once more (`payload_unreadable`): the list keeps one row per project
 * whichever journeys ran, and the page's screenshot the same rows.
 */
async function failedWebhook(id: string): Promise<void> {
  await asMigrator((m) =>
    m.begin(async (tx) => {
      // A fixed id per project, written afresh each run (a delete is the purge's alone, so this
      // transaction says it is one), so a database the journeys ran on before still lists the
      // same rows and the screenshot stays the same.
      await tx`select set_config('app.webhook_retention', 'purge', true)`;
      await tx`delete from webhook_inbox where id = ${id}`;
      await tx`insert into webhook_inbox (id, provider, provider_event_id, payload_json,
                                          payload_sha256, attempts, failed_at, error_code)
               values (${id}, 'meta_leadgen', ${id}, '{"object": "page", "entry": []}'::jsonb,
                       ${createHash('sha256').update(id).digest('hex')}, 4, now(), 'handler_failed')`;
    }),
  );
}

/**
 * The referral partner of `users.ts`, made once in company 1 by the seed's Executive as a customer
 * of the kind Referral partner, with its code accepted on new leads. Found again by its code.
 */
async function ensureReferralPartner(executiveId: string): Promise<void> {
  const [found] = await asMigrator(
    (m) => m<{ n: number }[]>`select count(*)::int as n from referral_partners
                              where lower(code) = lower(${REFERRAL_PARTNER.code})`,
  );
  if ((found?.n ?? 0) > 0) return;
  const executive = principalFor('executive', [1, 2, 3, 4], { id: executiveId });
  const lead = await executeCommand(executive, { entityIds: [1] }, createLead, {
    entityId: 1,
    pipelineKey: 'farmer_pumps',
    contact: { name: REFERRAL_PARTNER.name, phone: REFERRAL_PARTNER.phone },
    account: { type: 'referral_partner' },
  });
  await executeCommand(executive, {}, setReferralPartner, {
    accountId: lead.account.id,
    opened: null,
    code: REFERRAL_PARTNER.code,
    isActive: true,
  });
}

/**
 * Company 1's sales and service calling numbers (`CALLING_NUMBERS`), synthetic 140-series and
 * 160-series ones, set as an Executive sets them, so the workspaces' call plan names a number
 * (channels.spec.ts). Setting the same number again changes nothing.
 */
async function ensureCallingNumbers(executiveId: string): Promise<void> {
  const executive = principalFor('executive', [1, 2, 3, 4], { id: executiveId });
  for (const [channel, number] of [
    ['call_promo_140', CALLING_NUMBERS.promo],
    ['call_service_160', CALLING_NUMBERS.service],
  ] as const) {
    await executeCommand(executive, { entityIds: [1] }, setEntityChannel, {
      entityId: 1,
      channel,
      number,
      verified: true,
    });
  }
}

/**
 * The post office the walk-in journey's PIN lookup finds (`WALK_IN_PIN`), written once by the table
 * owner: the PIN code list is shared reference data, filled by its import in the hosted
 * environments.
 */
async function ensureWalkInPin(executiveId: string): Promise<void> {
  await asMigrator(
    (
      m,
    ) => m`insert into pin_codes (id, pin, office_name, taluk, district, state_code, created_by, updated_by)
             select ${newId()}, ${WALK_IN_PIN.pin}, ${WALK_IN_PIN.officeName}, ${WALK_IN_PIN.tehsil},
                    ${WALK_IN_PIN.district}, '08', ${executiveId}, ${executiveId}
              where not exists (select 1 from pin_codes where pin = ${WALK_IN_PIN.pin})`,
  );
}

/** One import job in the snapshot company, from a fixed spreadsheet, made once. */
async function ensureSnapshotImport(executiveId: string): Promise<void> {
  // Found again by the seed's Executive, whom no other suite makes, not by the company alone.
  const [found] = await asMigrator(
    (m) => m<{ n: number }[]>`select count(*)::int as n from import_jobs
                              where entity_id = ${SNAPSHOT_COMPANY.entityId}
                                and created_by = ${executiveId}`,
  );
  if ((found?.n ?? 0) > 0) return;
  const store = fileStore();
  if (store === undefined) throw new Error('no local file store for the snapshot import');
  const csv = [
    'Name,Mobile,Village',
    'Sohan Lal Meghwal,98765 40021,Kekri',
    'Laxmi Devi,98765 40022,Sarwar',
  ].join('\n');
  const bytes = new TextEncoder().encode(`${csv}\n`);
  const parsed = await parseImportFile(bytes);
  const sha256 = createHash('sha256').update(bytes).digest('hex');
  // As the pre-signed upload leaves it: the bytes in the store, the file checked and ready.
  const fileId = newId();
  const key = `${String(SNAPSHOT_COMPANY.entityId)}/import/${fileId}.csv`;
  await store.put(key, bytes, 'text/csv');
  await createReadyImportFile(SNAPSHOT_COMPANY.entityId, executiveId, {
    id: fileId,
    name: SNAPSHOT_IMPORT_FILE,
    size: bytes.length,
    sha256,
    bucket: store.bucket,
    key,
  });
  await executeCommand(
    principalFor('executive', [1, 2, 3, 4], { id: executiveId }),
    { entityIds: [SNAPSHOT_COMPANY.entityId] },
    createImportJob,
    {
      entityId: SNAPSHOT_COMPANY.entityId,
      kind: 'leads',
      fileId,
      format: parsed.format,
      columns: parsed.columns,
      rows: parsed.rows,
    },
  );
}

/**
 * One Knowledge Vault file in the snapshot company, made once: a checked Word upload added by the
 * Executive (`knowledge.file.add`) and indexed at once by the index job through the fake
 * transport, as the app does on this machine.
 */
async function ensureSnapshotVault(executiveId: string): Promise<void> {
  const [found] = await asMigrator(
    (m) => m<{ n: number }[]>`select count(*)::int as n from knowledge_files
                              where entity_id = ${SNAPSHOT_COMPANY.entityId}
                                and created_by = ${executiveId}`,
  );
  if ((found?.n ?? 0) > 0) return;
  const store = fileStore();
  if (store === undefined) throw new Error('no local file store for the snapshot vault');
  const bytes = wordDocument(SNAPSHOT_VAULT.paragraphs);
  const fileId = newId();
  const type = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
  const key = `${String(SNAPSHOT_COMPANY.entityId)}/knowledge/${fileId}.docx`;
  await store.put(key, bytes, type);
  await asMigrator(
    (
      m,
    ) => m`insert into files (id, entity_id, purpose, bucket, key, name, content_type, size, sha256, status, created_by)
      values (${fileId}, ${SNAPSHOT_COMPANY.entityId}, 'knowledge', ${store.bucket}, ${key}, 'Solar pump care.docx',
              ${type}, ${bytes.length}, ${createHash('sha256').update(bytes).digest('hex')}, 'ready', ${executiveId})`,
  );
  const added = await executeCommand(
    principalFor('executive', [1, 2, 3, 4], { id: executiveId }),
    { entityIds: [SNAPSHOT_COMPANY.entityId] },
    addKnowledgeFile,
    {
      entityId: SNAPSHOT_COMPANY.entityId,
      fileId,
      title: SNAPSHOT_VAULT.title,
      sensitivity: 'staff_ai_ok',
    },
  );
  const fake = fakeModelTransport();
  await indexKnowledgeFile(
    {
      eventId: newId(),
      knowledgeFileId: added.id,
      entityId: SNAPSHOT_COMPANY.entityId,
      fileEntityId: SNAPSHOT_COMPANY.entityId,
      sensitivity: 'staff_ai_ok',
    },
    {
      principal: principalFor('system:workers', [SNAPSHOT_COMPANY.entityId], {
        id: SYSTEM_WORKERS_PRINCIPAL_ID,
      }),
      store,
      provider: createAiProvider({
        claude: fake,
        voyage: fake,
        keyValue: memoryKeyValue(),
        logger: memoryLogger(),
      }),
      readWord: readWordText,
      pdfPages: renderMaskedPages,
      requestId: newId(),
      hosted: false,
      logger: memoryLogger(),
    },
  );
}

/**
 * A vault recording made once (K3): a checked WAV upload added by the Executive and read at once by
 * the index job, its speech service a stand-in that answers the recording's synthetic transcript,
 * since no speech service runs in the journeys.
 */
async function ensureRecording(
  executiveId: string,
  recording: { title: string; transcript: string },
  entityId: number,
  sensitivity: 'staff_ai_ok' | 'management',
): Promise<string> {
  const [found] = await asMigrator(
    (m) => m<{ id: string }[]>`select id from knowledge_files
                              where entity_id = ${entityId} and title = ${recording.title}
                              order by created_at limit 1`,
  );
  if (found !== undefined) return found.id;
  const store = fileStore();
  if (store === undefined) throw new Error('no local file store for the vault recordings');
  // One second of a quiet tone: enough for the player, never sent anywhere.
  const samples = new Int16Array(16_000);
  for (let i = 0; i < samples.length; i += 1) {
    samples[i] = Math.round(800 * Math.sin((2 * Math.PI * 220 * i) / 16_000));
  }
  const bytes = writeWav({ sampleRate: 16_000, channels: 1, samples });
  const fileId = newId();
  const key = `${String(entityId)}/knowledge/${fileId}.wav`;
  await store.put(key, bytes, 'audio/wav');
  await asMigrator(
    (
      m,
    ) => m`insert into files (id, entity_id, purpose, bucket, key, name, content_type, size, sha256, status, created_by, scan_result)
      values (${fileId}, ${entityId}, 'knowledge', ${store.bucket}, ${key}, ${`${recording.title}.wav`},
              'audio/wav', ${bytes.length}, ${createHash('sha256').update(bytes).digest('hex')}, 'ready',
              ${executiveId}, ${JSON.stringify({ sanitising: 'audio_checked' })}::jsonb)`,
  );
  const added = await executeCommand(
    principalFor('executive', [1, 2, 3, 4], { id: executiveId }),
    { entityIds: [entityId] },
    addKnowledgeFile,
    { entityId, fileId, title: recording.title, sensitivity },
  );
  const fake = fakeModelTransport();
  await indexKnowledgeFile(
    {
      eventId: newId(),
      knowledgeFileId: added.id,
      entityId,
      fileEntityId: entityId,
      sensitivity,
    },
    {
      principal: principalFor('system:workers', [entityId], { id: SYSTEM_WORKERS_PRINCIPAL_ID }),
      store,
      provider: createAiProvider({
        claude: fake,
        voyage: fake,
        keyValue: memoryKeyValue(),
        logger: memoryLogger(),
      }),
      readWord: readWordText,
      pdfPages: renderMaskedPages,
      transcriber: {
        vendor: 'stand-in',
        paisePerHour: 0,
        durationMs: () => 1_000,
        transcribe: () => Promise.resolve(recording.transcript),
      },
      requestId: newId(),
      hosted: false,
      logger: memoryLogger(),
    },
  );
  return added.id;
}

/**
 * The snapshot company's Playbook, made once (SNAPSHOT_PLAYBOOK): an approved rule, and a draft the
 * conflict check compared with it through the stand-in model, which labels the pair an overlap.
 */
async function ensureSnapshotPlaybook(executiveId: string): Promise<void> {
  const company = SNAPSHOT_COMPANY.entityId;
  const [found] = await asMigrator(
    (m) => m<{ n: number }[]>`select count(*)::int as n from playbook_directives
                              where entity_id = ${company} and created_by = ${executiveId}`,
  );
  if ((found?.n ?? 0) > 0) return;
  const executive = principalFor('executive', [1, 2, 3, 4], { id: executiveId });
  const workers = principalFor('system:workers', [company], { id: SYSTEM_WORKERS_PRINCIPAL_ID });
  const check = (directiveId: string, reply: string) => {
    const fake = fakeModelTransport([fakeReply(reply)]);
    return checkPlaybook(
      {
        entityId: company,
        aggregateId: directiveId,
        payload: { v: 1, change: 'drafted', recheck: true },
      },
      {
        principal: workers,
        provider: createAiProvider({
          claude: fake,
          voyage: fake,
          keyValue: memoryKeyValue(),
          logger: memoryLogger(),
        }),
        requestId: newId(),
        hosted: false,
        logger: memoryLogger(),
      },
    );
  };
  const draft = (rule: { title: string; text: string }) =>
    executeCommand(executive, { entityIds: [company] }, draftPlaybookDirective, {
      entityId: company,
      type: 'policy',
      audience: 'customer',
      ...rule,
    });
  const first = await draft(SNAPSHOT_PLAYBOOK.approved);
  await check(first.id, JSON.stringify({ label: 'none', reason: 'Nothing to compare.' }));
  await executeCommand(executive, { entityIds: [company] }, approvePlaybookDirective, {
    entityId: company,
    directiveId: first.id,
    seen: PlaybookWordsAsRead.parse(first),
  });
  const second = await draft(SNAPSHOT_PLAYBOOK.draft);
  await check(second.id, JSON.stringify({ label: 'overlap', reason: SNAPSHOT_PLAYBOOK.reason }));
}

progress('migrating and seeding the database');
await prepareDatabase();

const totpSecrets: Record<string, string> = {};
const ids: Record<string, string> = {};
progress('the calling team and the snapshot company’s team');
// The tele-caller and the team lead share a team in company 1, so the team lead's view of the
// team's queues lists the tele-caller (calling.spec.ts); the snapshot team lead and the tracked
// caller share one in the snapshot company (users.ts, SNAPSHOT_TEAM).
const callingTeam = await ensureTeam(1, CALLING_TEAM);
const snapshotTeam = await ensureTeam(SNAPSHOT_COMPANY.entityId, SNAPSHOT_TEAM.name);
const { entityId: teamDayCompany } = TEAM_DAY_JOURNEY;
const teamDayTeam = await ensureTeam(teamDayCompany, TEAM_DAY_JOURNEY.team);
const TEAMS_OF: Record<string, Partial<Record<number, string>>> = {
  teleCaller: { 1: callingTeam },
  teamLead: { 1: callingTeam },
  converter: { 1: callingTeam },
  snapshotLead: { [SNAPSHOT_COMPANY.entityId]: snapshotTeam },
  snapshotTracker: { [SNAPSHOT_COMPANY.entityId]: snapshotTeam },
  teamDayLead: { [teamDayCompany]: teamDayTeam },
};

const OTHERS: Partial<Record<string, Partial<Record<number, RoleKey>>>> = OTHER_ROLES;

progress('the people of each role');
for (const role of SIGNED_IN_ROLES) {
  const email = emailFor(role.key);
  const id = await ensureUser(
    email,
    role.name,
    role.roleKey,
    role.entityIds,
    TEAMS_OF[role.key],
    OTHERS[role.key],
  );
  await setPassword(email);
  if (role.twoFactor) totpSecrets[role.key] = await enrolAuthenticator(id, email);
  ids[role.key] = id;
}

// A target is set only for an active person, and the seed sets it before anyone signs in.
await asMigrator(
  (m) => m`update users set status = 'active'
            where id in (${ids.snapshotLead ?? ''}, ${ids.snapshotTracker ?? ''})`,
);

progress('the team people joined and left this month');
await ensureTeamDayJourney({
  leadId: ids.teamDayLead ?? '',
  team: teamDayTeam,
  otherTeam: await ensureTeam(teamDayCompany, TEAM_DAY_JOURNEY.otherTeam),
  ensurePerson: (key, name, teamId) =>
    ensureUser(emailFor(`team-day-${key}`), name, 'tele_caller_cc', [teamDayCompany], {
      ...(teamId === null ? {} : { [teamDayCompany]: teamId }),
    }),
  stableId,
});

progress('the lead converter');
// Present and taking every language and business line, so a qualified lead of company 1 goes to
// her (handover.spec.ts); every run starts her present with no cap.
await asMigrator(
  (m) => m`insert into caller_profiles (id, user_id, entity_id, is_converter, presence)
             values (${newId()}, ${ids.converter ?? ''}, 1, true, 'present')
             on conflict (user_id, entity_id) do update
               set is_converter = true, presence = 'present', max_open = null,
                   languages = '{}', segments = '{}'`,
);

const setPasswordLinks = {} as Record<ProjectName, string>;
const enrolEmails = {} as Record<ProjectName, string>;
const verifyUsers = {} as SeededUsers['verifyUsers'];
const profileUsers = {} as SeededUsers['profileUsers'];
// SR1 hardening: the "Where you are signed in" journey's person per project.
const signInsUsers = {} as SeededUsers['signInsUsers'];
progress('the people of each project');
for (const project of PROJECTS) {
  const invited = emailFor(`invited-${project}`);
  const invitedId = await ensureUser(invited, `E2E invited ${project}`, 'tele_caller_cc', [1]);
  // Invited again, so the link opens the first-password screen on every run.
  await asMigrator((m) => m`update users set status = 'invited' where id = ${invitedId}`);
  setPasswordLinks[project] = await setPasswordLink(invited);

  const enrol = emailFor(`enrol-${project}`);
  const enrolId = await ensureUser(enrol, `E2E enrol ${project}`, 'general_manager', [1]);
  await setPassword(enrol);
  await removeAuthenticator(enrolId);
  enrolEmails[project] = enrol;

  const verify = emailFor(`verify-${project}`);
  const verifyId = await ensureUser(verify, `E2E verify ${project}`, 'accounts', [1]);
  await setPassword(verify);
  verifyUsers[project] = { email: verify, secret: await enrolAuthenticator(verifyId, verify) };

  const profile = emailFor(`profile-${project}`);
  const profileId = await ensureUser(profile, `E2E profile ${project}`, 'accounts', [1]);
  await setPassword(profile);
  profileUsers[project] = { email: profile, secret: await enrolAuthenticator(profileId, profile) };

  // SR1 hardening: a field engineer, so no code screen; setting the password again ends the last
  // run's sessions and phones, and one phone is signed in to the field app afresh.
  const signIns = emailFor(`sign-ins-${project}`);
  const signInsId = await ensureUser(signIns, `E2E sign-ins ${project}`, 'field_engineer', [1]);
  await setPassword(signIns);
  await createTestMobileDevice(signInsId);
  signInsUsers[project] = signIns;
}

progress('the team lead of two companies');
// A Sales Team Lead with a team in each of two companies, a caller in each team and their customers
// (team-lead-across.spec.ts).
const acrossLeadId = await ensureUser(
  emailFor(ACROSS_LEAD.key),
  ACROSS_LEAD.name,
  'sales_team_lead',
  [ACROSS_COMPANIES.one.entityId, ACROSS_COMPANIES.two.entityId],
);
await setPassword(emailFor(ACROSS_LEAD.key));
const acrossCaller = (side: keyof typeof ACROSS_CALLERS) =>
  ensureUser(emailFor(ACROSS_CALLERS[side].key), ACROSS_CALLERS[side].name, 'tele_caller_cc', [
    ACROSS_COMPANIES[side].entityId,
  ]);
await ensureTeamLeadAcross({
  lead: acrossLeadId,
  callers: { one: await acrossCaller('one'), two: await acrossCaller('two') },
});

progress('the people whose sign-in the night closed');
const closedAtNight = {} as Record<ProjectName, string>;
for (const project of PROJECTS) {
  closedAtNight[project] = await ensureUser(
    emailFor(`closed-at-night-${project}`),
    PERSON_LEAVES_JOURNEY.closed[project],
    // Not the role whose holders a picture counts (roles.spec.ts).
    'accounts',
    [PERSON_LEAVES_JOURNEY.company.entityId, PERSON_LEAVES_JOURNEY.other.entityId],
  );
}
await ensurePersonLeavesJourney(closedAtNight, ids.executive ?? '');

progress('the leaving callers');
// Per project, a caller with two open leads of their own in company 1, made afresh on every run
// (the Move all leads journey moves them away), so People always has one to move.
// A second caller per project sits in the calling team, so the Sales Team Lead's own move of a
// leaving caller's leads (Lead converters, handover.spec.ts) has two leads of the team to move.
for (const project of PROJECTS) {
  for (const inTeam of [false, true]) {
    const email = emailFor(`${inTeam ? 'team-leaver' : 'leaver'}-${project}`);
    const leaverId = await ensureUser(
      email,
      `${inTeam ? 'E2E team leaver' : 'E2E leaver'} ${project}`,
      'tele_caller_cc',
      [1],
      inTeam ? { 1: callingTeam } : {},
    );
    if (inTeam) {
      await asMigrator((m) => m`update users set status = 'active' where id = ${leaverId}`);
    }
    const principal = principalFor('tele_caller_cc', [1], {
      id: leaverId,
      ...(inTeam ? { teamId: callingTeam } : {}),
    });
    await leaverLeads(principal, inTeam ? `team ${project}` : project);
  }
}

async function leaverLeads(principal: ReturnType<typeof principalFor>, label: string) {
  // Leads an earlier run left with them (a journey that did not run, or failed) are set aside, so
  // every run starts with exactly two to move.
  await asMigrator(
    (m) => m`update opportunities set archived_at = now()
              where owner_id = ${principal.id} and archived_at is null`,
  );
  for (const n of [1, 2]) {
    const digits = `9${String(Math.floor(Math.random() * 1e9)).padStart(9, '0')}`;
    await executeCommand(principal, {}, createLead, {
      entityId: 1,
      pipelineKey: 'farmer_pumps',
      contact: { name: `Leaver customer ${label} ${String(n)}`, phone: digits },
      account: { type: 'farm' },
      site: { type: 'borewell', village: 'Kishangarh', pin: '305801' },
      consent: {
        channel: 'whatsapp',
        purpose: 'service',
        source: 'walk_in_form',
        textVersion: 'v1',
      },
      sourceCode: 'walk_in',
    });
  }
}

progress('the leads');
// A new lead of company 2 on every run, with a number of its own: the lists show the newest leads
// first, so a lead made once would fall past the first page as the journeys add leads, and the
// company switcher journey (access.spec.ts) would no longer find it on a database earlier runs used.
const secondCompanyLead = `Ramesh Choudhary ${String(Date.now()).slice(-6)}`;
const secondCompanyPhone = `9${String(Math.floor(Math.random() * 1e9)).padStart(9, '0')}`;
// The other leads have fixed numbers and are made once: the lists show the same rows on every run.
await ensureLead(
  { id: ids.teleCaller ?? '', roleKey: 'tele_caller_cc', entityIds: [1] },
  1,
  'Kavita Saini',
  '98765 40001',
);
await ensureLead(
  { id: ids.teamLead ?? '', roleKey: 'sales_team_lead', entityIds: [1, 2] },
  1,
  'Pooja Gurjar',
  '98765 40003',
);
await ensureLead(
  { id: ids.executive ?? '', roleKey: 'executive', entityIds: [1, 2, 3, 4] },
  2,
  secondCompanyLead,
  secondCompanyPhone,
);

progress('a full page of leads');
await ensureFullLeads(ids.fullListCaller ?? '');

progress('the leads nobody has');
await ensureUnownedLeads(ids.executive ?? '');

progress('the tele-caller’s calls today');
// Two calls the tele-caller logged today on her lead: the home page's progress counts them
// (targets.spec.ts).
await seedCalls('tele-caller', {
  callerId: ids.teleCaller ?? '',
  entityId: 1,
  opportunityId: await leadId(ids.teleCaller ?? '', 1, 'Kavita Saini'),
  count: 2,
});

progress('the pipelines’ stages');
await resetPipelineStages(ids.executive ?? '');
await archiveAddedPartners();

progress('the referral partner');
await ensureReferralPartner(ids.executive ?? '');
await ensureWalkInPin(ids.executive ?? '');
await ensureCallingNumbers(ids.executive ?? '');

progress('the snapshot company');
// The snapshot company (users.ts): its leads, all the snapshot caller's, and one import.
for (const lead of SNAPSHOT_LEADS) {
  await ensureLead(
    {
      id: ids.snapshotCaller ?? '',
      roleKey: 'tele_caller_cc',
      entityIds: [SNAPSHOT_COMPANY.entityId],
    },
    SNAPSHOT_COMPANY.entityId,
    lead.name,
    lead.phone,
  );
}
await ensureSnapshotImport(ids.executive ?? '');
progress('the snapshot company’s Knowledge Vault file');
await ensureSnapshotVault(ids.executive ?? '');
progress('the vault recordings');
const recordings = {
  snapshot: await ensureRecording(
    ids.executive ?? '',
    SNAPSHOT_RECORDING,
    SNAPSHOT_COMPANY.entityId,
    'management',
  ),
  reader: await ensureRecording(ids.executive ?? '', READER_RECORDING, 1, 'staff_ai_ok'),
};
progress('the snapshot company’s Playbook');
await ensureSnapshotPlaybook(ids.executive ?? '');

progress('the WhatsApp chats');
// The tele-caller's customers who write on WhatsApp, one per project (messages.spec.ts).
for (const project of PROJECTS) {
  const customer = WHATSAPP.customers[project];
  await ensureLead(
    { id: ids.teleCaller ?? '', roleKey: 'tele_caller_cc', entityIds: [1] },
    1,
    customer.name,
    customer.phone,
  );
}
await ensureWhatsAppJourneys(ids.executive ?? '');

progress('the quotes');
const quotes = await ensureQuoteJourneys(ids.executive ?? '');

// U1: the vendors and quotes of the procurement journeys, after the journeys' items.
progress('the vendors and their quotes');
await ensureProcurementJourneys(ids.executive ?? '');

// AG1: the Sizing & Quote agent's suggested quotes, priced from the quote journeys' items.
progress('the sizing agent’s suggested quotes');
await ensureSizingAgentJourneys(ids.executive ?? '', ids.converter ?? '');

progress('the WhatsApp quotes');
const whatsappQuotes = await ensureWhatsAppQuoteJourneys(ids.executive ?? '');

progress('the orders and dealers');
const orders = await ensureOrderJourneys(ids.executive ?? '', ids.storeManager ?? '');
await ensureDealerCreditJourneys(ids.executive ?? '');

// FN1: the finance journeys' confirmed orders, whose payments the platform plans on delivery.
progress('the finance journeys');
const finance = await ensureFinanceJourneys(ids.executive ?? '', ids.converter ?? '');
// TC3: the reconciliation journeys' receipts waiting in the review queue.
progress('the reconciliation journeys');
const reconciliation = await ensureReconciliationJourneys(ids.executive ?? '', ids.converter ?? '');
// TC2: a held Tally check per project for the Executive, on those journeys' connector.
progress('the Tally checks journeys');
await ensureTallyCheckJourneys();
// FN3: the collections journeys' orders, and the reminder job run twice on the seed's clock.
progress('the collections journeys');
const collections = await ensureCollectionsJourneys(
  ids.executive ?? '',
  ids.converter ?? '',
  ids.accounts ?? '',
);
// HR3: the incentive journeys' closed months, one order waiting and one released.
progress('the incentive journeys');
const incentives = await ensureIncentiveJourneys(
  ids.executive ?? '',
  ids.converter ?? '',
  ids.accounts ?? '',
);
// J2 customer loans
progress('the loan journeys');
const loans = await ensureLoanJourneys(ids.executive ?? '');

// H1 stock ledger
progress('the stock journeys');
await ensureStockJourneys(ids.executive ?? '');

// H3 stock counts
progress('the stock count journeys');
await ensureStockCountJourneys(ids.executive ?? '');

// H4 the Inventory home
progress('the Inventory home journeys');
await ensureInventoryHomeJourneys(ids.executive ?? '');

// J3: the customers and documents of the document journeys.
progress('the customer documents');
await ensureDocumentJourneys(ids.fieldEngineer ?? '', ids.projectManager ?? '');

// R3 warranty claims
progress('the warranty journeys');
await ensureWarrantyJourneys(ids.executive ?? '');

// DP1 privacy rights
progress('the privacy journeys');
await ensurePrivacyJourneys(ids.executive ?? '', ids.teleCaller ?? '');

// U2: the purchase orders the journeys receive and the snapshot company's order, after the hubs.
progress('the purchase orders');
await ensurePurchaseOrderJourneys(ids.executive ?? '');

// D2: the orders the dispatch journeys send, with their stock held, after the hubs.
progress('the dispatches');
await ensureDispatchJourneys(ids.executive ?? '');

// R2: the delivered dispatches, the order and the receipt the returns journeys take back from.
progress('the returns');
await ensureReturnsJourneys(ids.executive ?? '');

// HR1 people and leave
progress('the staff and leave journeys');
const hr = await ensureHrJourneys({
  executive: ids.executive ?? '',
  teleCaller: ids.teleCaller ?? '',
  teamLead: ids.teamLead ?? '',
  snapshotLead: ids.snapshotLead ?? '',
  snapshotTracker: ids.snapshotTracker ?? '',
});
// F4: the office person on the staff list, for her own expense claims.
progress('the expense journeys');
await ensureExpenseJourneys({ executive: ids.executive ?? '', accounts: ids.accounts ?? '' });

// H2 reservations, after the stock journeys' hub and bins.
progress('the reservation journeys');
const reservations = await ensureReservationJourneys(ids.executive ?? '', ids.converter ?? '');

// The quotes' orders the Inventory Manager opens without their prices, after the hub and its bins.
progress('the orders without prices');
await ensurePlainOrderJourneys({
  executive: ids.executive ?? '',
  converter: ids.converter ?? '',
});

// J7: the asks for documents and the papers waiting for a person, after the WhatsApp journeys.
progress('the WhatsApp document journeys');
await ensureDocumentCollectionJourneys({
  executive: ids.executive ?? '',
  projectManager: ids.projectManager ?? '',
  engineer: await ensureUser(
    emailFor(DOCUMENT_COLLECTION_JOURNEY.engineer.key),
    DOCUMENT_COLLECTION_JOURNEY.engineer.name,
    'field_engineer',
    [1],
  ),
});
// The engineer signs in to see the papers of their own projects, and no others.
await setPassword(emailFor(DOCUMENT_COLLECTION_JOURNEY.engineer.key));

// J1 projects
progress('the project journeys');
await ensureProjectJourneys({
  executive: ids.executive ?? '',
  projectManager: ids.projectManager ?? '',
  fieldEngineer: ids.fieldEngineer ?? '',
});
// J4 PM Surya Ghar and subsidy gates
progress('the subsidy journeys');
await ensureSubsidyJourneys({
  executive: ids.executive ?? '',
  projectManager: ids.projectManager ?? '',
  gm: ids.gm ?? '',
});
// J8: the loan-gated and DCR-gated orders and the DCR panels to receive, after the stock,
// purchase order and dispatch journeys.
progress('the dispatch gate journeys');
await ensureDispatchGateJourneys({
  executive: ids.executive ?? '',
  projectManager: ids.projectManager ?? '',
  gm: ids.gm ?? '',
});
// Goods that came back, money to give back, a kit in parts
progress('the goods and money journeys');
await ensureGoodsAndMoneyJourneys(ids.executive ?? '');
// J10 DISCOM packs
progress('the DISCOM pack journeys');
await ensureDiscomPackJourneys({
  executive: ids.executive ?? '',
  projectManager: ids.projectManager ?? '',
  gm: ids.gm ?? '',
});
// J6 QC checklists and cost lines
progress('the quality check and cost journeys');
await ensureQcJourneys({
  executive: ids.executive ?? '',
  projectManager: ids.projectManager ?? '',
});
// J11 handover, warranty and the CMC register, after the stock and dispatch journeys.
progress('the handover journeys');
await ensureHandoverJourneys({
  executive: ids.executive ?? '',
  projectManager: ids.projectManager ?? '',
});
// F3 field jobs in the app
progress('the field job journeys');
await ensureFieldJobJourneys({
  executive: ids.executive ?? '',
  projectManager: ids.projectManager ?? '',
  fieldEngineer: ids.fieldEngineer ?? '',
});
// FN6: one job of company 1 with every kind of cost, its budget, revenue and a visit.
progress('the job cost journeys');
await ensureJobCostJourneys({
  executive: ids.executive ?? '',
  projectManager: ids.projectManager ?? '',
  fieldEngineer: ids.fieldEngineer ?? '',
});
// FN5: the claims the approvers decide and the month Accounts pay, after the staff list and
// the projects.
progress('the expense approval journeys');
await ensureExpenseApprovalJourneys({
  executive: ids.executive ?? '',
  teleCaller: ids.teleCaller ?? '',
  teamLead: ids.teamLead ?? '',
});
// HR2: the asker's days to review and correct, after the staff list.
progress('the attendance journeys');
const attendance = await ensureAttendanceJourneys({
  executive: ids.executive ?? '',
  teleCaller: ids.teleCaller ?? '',
  teamLead: ids.teamLead ?? '',
});
// HR4: per project a company's month for its salary sheet, after the HR journeys' staff.
progress('the salary sheet journeys');
await ensureSalarySheetJourneys({ executive: ids.executive ?? '' });
// J5 scheduling board
progress('the scheduling journeys');
await ensureScheduleJourneys({
  executive: ids.executive ?? '',
  projectManager: ids.projectManager ?? '',
  fieldEngineer: ids.fieldEngineer ?? '',
});
// F5: a visit proposed for the Field Engineer, which the journey confirms.
progress('the field notice journeys');
await ensureFieldNoticeJourneys({
  executive: ids.executive ?? '',
  projectManager: ids.projectManager ?? '',
  fieldEngineer: ids.fieldEngineer ?? '',
});
// J9 visit booking, after the WhatsApp chats' numbers.
progress('the visit journeys');
const visits = await ensureVisitJourneys({
  executive: ids.executive ?? '',
  projectManager: ids.projectManager ?? '',
  fieldEngineer: ids.fieldEngineer ?? '',
});
// A PM Surya Ghar project at its survey per journey project, and a crew of one person for it.
progress('the project visit journeys');
await ensureProjectVisitJourneys({
  executive: ids.executive ?? '',
  projectManager: ids.projectManager ?? '',
  crewLeads: {
    'desktop-light': await ensureUser(
      emailFor(PROJECT_VISIT_JOURNEY.crewLeads['desktop-light']),
      'Journey crew lead one',
      'store_manager',
      [1],
    ),
    'desktop-dark': await ensureUser(
      emailFor(PROJECT_VISIT_JOURNEY.crewLeads['desktop-dark']),
      'Journey crew lead two',
      'store_manager',
      [1],
    ),
    phone: await ensureUser(
      emailFor(PROJECT_VISIT_JOURNEY.crewLeads.phone),
      'Journey crew lead three',
      'store_manager',
      [1],
    ),
  },
});
// Each crew's one member signs in to read what they were told of a cancelled visit.
for (const project of PROJECTS) {
  await setPassword(emailFor(PROJECT_VISIT_JOURNEY.crewLeads[project]));
}
// AG2: the Project Orchestrator's suggestions about three projects per journey project.
progress('the orchestrator journeys');
await ensureOrchestratorJourneys({
  executive: ids.executive ?? '',
  projectManager: ids.projectManager ?? '',
  fieldEngineer: ids.fieldEngineer ?? '',
});
// VC1: the Command journeys' spoken requests, filed as the Executive's and the GM's sessions.
progress('the voice command journeys');
const voiceCommands = await ensureVoiceCommandJourneys({
  executive: ids.executive ?? '',
  gm: ids.gm ?? '',
});
// F1: the phones of People, one owner per project in company 1.
progress('the field app phones');
const phoneOwners = {} as Record<ProjectName, string>;
for (const project of PROJECTS) {
  const owner = FIELD_PHONES.owners[project];
  phoneOwners[project] = await ensureUser(
    emailFor(fieldPhoneOwnerKey(project)),
    owner.name,
    'field_engineer',
    [1],
  );
}
await ensureFieldPhones(ids.snapshotCaller ?? '', phoneOwners);

// Q1 labels: a serial per project, in the stock journeys' first bin.
progress('the labels journeys');
await ensureLabelJourneys(ids.executive ?? '');

progress('the Lead Converter workspace');
// One converter of company 2 per project, none of them a handover target, each with three leads
// of their own (converting.spec.ts).
const converterIds: string[] = [];
for (const project of PROJECTS) {
  const email = emailFor(converterKey(project));
  converterIds.push(await ensureUser(email, CONVERTER_NAME, 'tele_caller_lc', [2]));
  await setPassword(email);
}
await ensureConvertingJourneys(converterIds, ids.executive ?? '');

progress('the screen-pop');
// One tele-caller of company 1 per project, each rung by company 1's incoming calls number at her
// own phone, with customers of her own (screen-pop.spec.ts).
const popCallerIds = {} as Record<ProjectName, string>;
for (const project of PROJECTS) {
  const email = emailFor(popCallerKey(project));
  popCallerIds[project] = await ensureUser(email, POP_CALLER_NAME, 'tele_caller_cc', [1]);
  await setPassword(email);
}
await ensureScreenPopJourneys(ids.executive ?? '', popCallerIds);

progress('the snapshot team’s target, calls and notices');
const snapshotPrincipals = {
  lead: principalFor('sales_team_lead', [SNAPSHOT_COMPANY.entityId], {
    id: ids.snapshotLead ?? '',
    teamId: await teamOf(ids.snapshotLead ?? '', SNAPSHOT_COMPANY.entityId),
  }),
};
// The tracked caller's daily call target, set once through the command by her team lead; it holds
// from a fixed day until a newer one is set, and no journey sets one in this company.
const [haveTarget] = await asMigrator(
  (m) => m<{ n: number }[]>`select count(*)::int as n from targets
                            where entity_id = ${SNAPSHOT_COMPANY.entityId}
                              and subject_id = ${ids.snapshotTracker ?? ''}`,
);
if ((haveTarget?.n ?? 0) === 0) {
  await executeCommand(
    snapshotPrincipals.lead,
    { entityIds: [SNAPSHOT_COMPANY.entityId] },
    setTarget,
    {
      entityId: SNAPSHOT_COMPANY.entityId,
      scope: 'caller',
      subjectId: ids.snapshotTracker ?? '',
      metric: 'calls',
      period: 'day',
      startsOn: '2026-01-01',
      value: SNAPSHOT_TEAM.dailyCallTarget,
    },
  );
}
// Her calls today, on the sized lead of the snapshot company (a lead no queue shows).
await seedCalls('snapshot-tracker', {
  callerId: ids.snapshotTracker ?? '',
  entityId: SNAPSHOT_COMPANY.entityId,
  opportunityId: quotes.snapshotLeadId,
  count: SNAPSHOT_TEAM.callsToday,
});
// The snapshot caller's notices: her team lead gave her each of her three leads, as the notify
// worker writes it (fixed event ids, so a notice is made once). Every run leaves them unread.
for (const [n, lead] of SNAPSHOT_LEADS.entries()) {
  await executeCommand(
    principalFor('system:workers', [SNAPSHOT_COMPANY.entityId], {
      id: SYSTEM_WORKERS_PRINCIPAL_ID,
    }),
    { entityIds: [SNAPSHOT_COMPANY.entityId] },
    notifyEvent,
    {
      event: 'crm.opportunity.assigned',
      entityId: SNAPSHOT_COMPANY.entityId,
      eventId: stableId(`snapshot-assigned:${lead.name}`),
      opportunityId: await leadId(ids.snapshotCaller ?? '', SNAPSHOT_COMPANY.entityId, lead.name),
      ownerId: ids.snapshotCaller ?? '',
      assignedById: ids.snapshotLead ?? '',
    },
  );
  progress(`a notice for the snapshot caller (${String(n + 1)})`);
}
await asMigrator(
  (m) => m`update notifications set read_at = null
            where user_id = ${ids.snapshotCaller ?? ''} and read_at is not null`,
);

progress('the held-back updates');
// Integration health: one fixed update held back in the snapshot company, and one per project
// for the Send again journey, which sends one back each run.
await holdBackUpdate(SNAPSHOT_HELD_BACK_ID, SNAPSHOT_COMPANY.entityId, '2026-09-01T04:30:00Z');
for (const project of PROJECTS) {
  await holdBackUpdate(newId(), SEND_AGAIN_COMPANY.entityId, new Date().toISOString());
  progress(`a held-back update for ${project}`);
}

progress('the failed messages from other systems');
// Integration health: one failed message per project for the Process again journey, which
// handles one each run; fixed ids, so each run resets them.
for (const [n, project] of PROJECTS.entries()) {
  await failedWebhook(`01a1a7e2-0000-7000-8000-00000000000${String(n + 1)}`);
  progress(`a failed message for ${project}`);
}

progress('the suggestions of the stand-in agent');
// The Caller Co-pilot may run in the companies of the inbox journeys, with a daily spending
// limit, its suggestions needing approval, and is not stopped anywhere a journey left it stopped.
// Fixed ids, so each run resets them; a setting a test left for one action type goes.
for (const [n, entityId] of [1, 2, 3].entries()) {
  await asMigrator(
    (
      m,
    ) => m`insert into agent_configs (id, agent, action_type, entity_id, autonomy, daily_spend_cap_paise, enabled, created_by)
             values (${`0199e2e0-0000-7000-8000-00000000a00${String(n)}`}, 'agent:copilot', null,
                     ${entityId}, 'needs_approval', 100000, true, ${ids.executive ?? ''})
             on conflict (agent, action_type, entity_id) do update
               set daily_spend_cap_paise = 100000, enabled = true, autonomy = 'needs_approval'`,
  );
}
await asMigrator(
  (m) => m`delete from agent_configs
            where (agent is null or agent = 'agent:copilot')
              and (((entity_id is null or agent is null) and not enabled)
                or (action_type is not null and entity_id in (1, 2, 3)))`,
);
// Earlier runs' open suggestions are taken away, so every inbox starts from this run's.
await asMigrator(
  (m) => m`delete from inbox_items
            where state = 'open' and created_by = ${AGENT_PRINCIPAL_IDS['agent:copilot']}
              and entity_id in (1, 2, 3)`,
);
const inThreeDays = () => new Date(Date.now() + 3 * 24 * 60 * 60 * 1000).toISOString();
const caller = { id: ids.teleCaller ?? '', entity: 1 };
const callerLead = await leadId(caller.id, caller.entity, 'Kavita Saini');
for (const project of PROJECTS) {
  const { approve, edit, leave } = INBOX_SUGGESTIONS[project];
  for (const title of [approve, edit, leave]) {
    await suggestFollowUp({
      entityId: caller.entity,
      opportunityId: callerLead,
      title,
      dueAt: inThreeDays(),
      assigneeId: caller.id,
    });
  }
}
// One suggestion per project for the caller to act on herself: filed under Suggest, set for the
// follow-ups in company 1 while it is filed.
const suggestOnly = '0199e2e0-0000-7000-8000-00000000a010';
await asMigrator(
  (m) => m`insert into agent_configs (id, agent, action_type, entity_id, autonomy, created_by)
             values (${suggestOnly}, 'agent:copilot', 'crm.task.create', ${caller.entity}, 'suggest',
                     ${ids.executive ?? ''})`,
);
for (const project of PROJECTS) {
  await suggestFollowUp({
    entityId: caller.entity,
    opportunityId: callerLead,
    title: INBOX_SUGGESTIONS[project].dismiss,
    dueAt: inThreeDays(),
    assigneeId: caller.id,
  });
}
await asMigrator((m) => m`delete from agent_configs where id = ${suggestOnly}`);
const snapshotLead = await leadId(
  ids.snapshotCaller ?? '',
  SNAPSHOT_COMPANY.entityId,
  SNAPSHOT_LEADS[0].name,
);
for (const suggestion of SNAPSHOT_SUGGESTIONS) {
  await suggestFollowUp({
    entityId: SNAPSHOT_COMPANY.entityId,
    opportunityId: snapshotLead,
    title: suggestion.title,
    dueAt: suggestion.dueAt,
    assigneeId: ids.snapshotCaller ?? '',
  });
}
await suggestFollowUp({
  entityId: KILL_SWITCH.company.entityId,
  opportunityId: await leadId(ids.executive ?? '', KILL_SWITCH.company.entityId, secondCompanyLead),
  title: KILL_SWITCH.title,
  dueAt: inThreeDays(),
  assigneeId: ids.executive ?? '',
});

progress('the Caller Co-pilot journey');
await ensureCopilotJourneys(ids.teleCaller ?? '');
await ensureTranscriptJourneys(ids.converter ?? '');

progress('the WhatsApp Concierge journey');
await ensureConciergeJourneys(ids.teleCaller ?? '');

progress('the Triage agent in shadow');
await ensureTriageJourney(ids.executive ?? '', ids.snapshotCaller ?? '');
// AU1: the promotion record, the sign-off and the last demotion of Admin › Agents.
await ensureAutonomyJourney(ids.executive ?? '');
// AG3: today's morning briefing of the journeys' first company, recorded as the Chief of Staff.
progress('the morning briefing');
await ensureChiefBriefingJourney(ids.executive ?? '');

progress('the UAT journeys');
const uat = await ensureUatJourneys(ids.executive ?? '');

// G2 shadow review pack
progress('the shadow review pack journey');
await ensureShadowPackJourney(ids.executive ?? '');

// G6 Phase 6 exit pack
progress('the agents’ traces and the Phase 6 shadow reports');
await ensureAgentTracesJourney(ids.executive ?? '');
await ensurePhase6ReportsJourney(ids.executive ?? '');

progress('the events the seed left waiting');
// Delivered here, so the first change a journey makes does not carry them (hardening batch 2).
const delivery = await deliverWaitingEvents();
const [waiting] = await asMigrator(
  (m) => m<{ n: number }[]>`select count(*)::int as n from outbox_events
                             where published_at is null and dead_lettered_at is null`,
);
progress(
  `${String(delivery.delivered)} events delivered in ${String(delivery.runs)} runs, ${String(waiting?.n ?? 0)} waiting`,
);
// After the delivery, which can make the agents' last runs.
await datePicturedAgentRuns();

progress('Home’s day');
const homeAt = await ensureHomeJourney({
  caller: ids.homeCaller ?? '',
  converter: ids.homeConverter ?? '',
  lead: ids.homeLead ?? '',
  manager: ids.homeManager ?? '',
  executive: ids.homeExecutive ?? '',
  quiet: ids.homeQuiet ?? '',
  failing: ids.homeFailing ?? '',
  second: await ensureUser(emailFor('home-second'), HOME_JOURNEY.people.second, 'tele_caller_cc', [
    HOME_JOURNEY.entityId,
  ]),
  third: await ensureUser(emailFor('home-third'), HOME_JOURNEY.people.third, 'tele_caller_cc', [
    HOME_JOURNEY.entityId,
  ]),
});

const { engineers } = HOME_WORK_JOURNEY.projects;
await ensureHomeWorkJourney(homeAt, {
  store: ids.homeStore ?? '',
  stores: ids.homeStores ?? '',
  projects: ids.homeProjects ?? '',
  engineer: ids.homeEngineer ?? '',
  accounts: ids.homeAccounts ?? '',
  hr: ids.homeHr ?? '',
  executive: ids.homeExecutive ?? '',
  second: await ensureUser(emailFor('home-engineer-2'), engineers.second, 'field_engineer', [
    HOME_JOURNEY.entityId,
  ]),
  third: await ensureUser(emailFor('home-engineer-3'), engineers.third, 'field_engineer', [
    HOME_JOURNEY.entityId,
  ]),
});

mkdirSync(AUTH_DIR, { recursive: true });
const seeded: SeededUsers = {
  homeAt,
  totpSecrets,
  setPasswordLinks,
  enrolEmails,
  verifyUsers,
  profileUsers,
  signInsUsers,
  secondCompanyLead,
  quotes,
  whatsappQuotes,
  orders,
  finance,
  reconciliation,
  incentives,
  collections,
  uat,
  reservations,
  recordings,
  hr,
  attendance,
  loans,
  visits,
  voiceCommands,
};
writeFileSync(join(AUTH_DIR, 'users.json'), JSON.stringify(seeded, null, 2));
await writePrintPages();
progress(`${String(SIGNED_IN_ROLES.length)} roles and ${String(PROJECTS.length)} projects ready`);

await closeAuthDb();
await closeDb();
clearTimeout(watchdog);
process.exit(0);
