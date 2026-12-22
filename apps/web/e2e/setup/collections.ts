// FN3's journeys (`e2e/collections.spec.ts`, docs/03-roadmap-appendix/phase5.md §7.2), written by
// the seed on the host after company 1's WhatsApp number (whatsapp.ts). Company 1's `payment_due`
// update is mapped to a plain template (no QR code: the company's UPI id is left as it is, so the
// proforma pictures do not change), approved as Meta's event approves it. Per project, a customer
// with a chat and a consent, held by the journeys' Lead Converter, and one order of theirs she
// confirmed, whose payments Accounts plans by hand so its advance is due today. Then the reminder
// job runs twice on the seed's clock, as the daily schedule would: the first run queues one
// reminder of the advance, the second none; the seed records both counts for the journey. Every
// name, phone and figure here is a test value for the journeys alone.
import { newId, SYSTEM_WORKERS_PRINCIPAL_ID } from '@shakti/contracts';
import { asMigrator, principalFor } from '@shakti/db/testing';
import {
  executeCommand,
  planMilestonesByHand,
  recordInboundWhatsApp,
  recordWhatsAppTemplateStatus,
  registerWhatsAppTemplate,
  setWhatsAppMilestone,
} from '@shakti/domain';
import { runPaymentReminders } from '../../src/workers/payment-reminders';
import {
  COLLECTIONS_CUSTOMERS,
  PROJECTS,
  WHATSAPP,
  type CollectionsJourneySeed,
} from '../support/users';
import { ensureConfirmedOrder } from './finance';

const COMPANY = 1;
const scope = { entityIds: [COMPANY] };
const workers = principalFor('system:workers', [COMPANY], { id: SYSTEM_WORKERS_PRINCIPAL_ID });
const TEMPLATE = { name: 'payment_due_journey', label: 'Payment due' };

/** The customer, their phone, the converter's relationship and their WhatsApp consent, made once. */
async function ensureCustomer(converterId: string, name: string, phone: string): Promise<string> {
  const e164 = `+91${phone}`;
  const [found] = await asMigrator(
    (m) => m<{ id: string }[]>`
      select a.id from accounts a
        join account_entities ae on ae.account_id = a.id and ae.entity_id = ${COMPANY}
       where a.name = ${name} and a.archived_at is null
       limit 1`,
  );
  if (found) return found.id;
  const accountId = newId();
  const contactId = newId();
  await asMigrator((m) =>
    m.begin(async (tx) => {
      await tx`insert into accounts (id, type, name, created_by)
               values (${accountId}, 'farm', ${name}, ${converterId})`;
      await tx`insert into account_entities (id, account_id, entity_id, owner_id, created_by)
               values (${newId()}, ${accountId}, ${COMPANY}, ${converterId}, ${converterId})`;
      await tx`insert into contacts (id, name, created_by) values (${contactId}, ${name}, ${converterId})`;
      await tx`insert into contact_phones (id, contact_id, e164, is_primary, is_whatsapp, created_by)
               values (${newId()}, ${contactId}, ${e164}, true, true, ${converterId})`;
      await tx`insert into account_contacts (account_id, contact_id, role, created_by)
               values (${accountId}, ${contactId}, 'owner', ${converterId})`;
      await tx`insert into consents (id, contact_id, channel, purpose, source, text_version, given_at, created_by)
               values (${newId()}, ${contactId}, 'whatsapp', 'service', 'whatsapp_opt_in', 'e2e',
                       now() - interval '1 day', ${converterId})`;
    }),
  );
  return accountId;
}

/** The customer's chat on company 1's number, opened by their message. */
async function ensureChat(phone: string): Promise<void> {
  await executeCommand(workers, scope, recordInboundWhatsApp, {
    phoneNumberId: WHATSAPP.numbers[COMPANY].phoneNumberId,
    waId: `91${phone}`,
    providerMessageId: `wamid.e2e.${newId()}`,
    kind: 'text',
    body: 'When is my next payment due?',
    buttonPayload: null,
    sentAt: new Date().toISOString(),
    handledBy: 'people',
  });
}

/** Company 1's plain `payment_due` template, approved and mapped as an Executive maps it. */
async function ensurePaymentDueTemplate(executiveId: string): Promise<void> {
  const executive = principalFor('executive', [1, 2, 3, 4], { id: executiveId });
  const template = await executeCommand(executive, scope, registerWhatsAppTemplate, {
    entityId: COMPANY,
    name: TEMPLATE.name,
    label: TEMPLATE.label,
    category: 'utility',
    params: ['Order number', 'Payment', 'Amount due', 'Due on'],
  });
  await executeCommand(workers, scope, recordWhatsAppTemplateStatus, {
    name: TEMPLATE.name,
    language: 'en',
    status: 'approved',
  });
  await executeCommand(executive, scope, setWhatsAppMilestone, {
    entityId: COMPANY,
    milestone: 'payment_due',
    templateId: template.id,
  });
}

/** How many reminders of the order's payments there are. */
async function remindersOf(orderId: string): Promise<number> {
  const [row] = await asMigrator(
    (m) => m<{ n: number }[]>`select count(*)::int as n from payment_reminders
                               where sales_order_id = ${orderId}`,
  );
  return row?.n ?? 0;
}

/** Makes the collections journeys' orders, runs the reminder job twice, and answers both runs. */
export async function ensureCollectionsJourneys(
  executiveId: string,
  converterId: string,
  accountsId: string,
): Promise<CollectionsJourneySeed> {
  await ensurePaymentDueTemplate(executiveId);
  const accounts = principalFor('accounts', [COMPANY], { id: accountsId });
  const made: { project: (typeof PROJECTS)[number]; orderId: string }[] = [];
  for (const project of PROJECTS) {
    const customer = COLLECTIONS_CUSTOMERS[project];
    const accountId = await ensureCustomer(converterId, customer.name, customer.phone);
    await ensureChat(customer.phone);
    const orderId = await ensureConfirmedOrder(converterId, accountId, customer.soNo);
    const [planned] = await asMigrator(
      (m) => m<{ n: number }[]>`select count(*)::int as n from payment_milestones
                                 where sales_order_id = ${orderId}`,
    );
    if ((planned?.n ?? 0) === 0) {
      await executeCommand(accounts, scope, planMilestonesByHand, {
        entityId: COMPANY,
        orderId,
      });
    }
    // An earlier run's reminders are removed, so each run's job reminds the advance afresh; its
    // messages stay on the chat, as sent messages do.
    await asMigrator((m) =>
      m.begin(async (tx) => {
        await tx`set local session_replication_role = replica`;
        await tx`delete from payment_reminders where sales_order_id = ${orderId}`;
      }),
    );
    made.push({ project, orderId });
  }
  const clock = Date.now();
  await runPaymentReminders({}, { now: () => clock });
  const first = await Promise.all(made.map(({ orderId }) => remindersOf(orderId)));
  await runPaymentReminders({}, { now: () => clock });
  const second = await Promise.all(made.map(({ orderId }) => remindersOf(orderId)));
  const orders = {} as CollectionsJourneySeed['orders'];
  made.forEach(({ project, orderId }, i) => {
    orders[project] = {
      orderId,
      soNo: COLLECTIONS_CUSTOMERS[project].soNo,
      firstRun: first[i] ?? 0,
      secondRun: (second[i] ?? 0) - (first[i] ?? 0),
    };
  });
  return { entityId: COMPANY, orders };
}
