import {
  isDomainError,
  isPlatformOnlyPermission,
  newId,
  type PermissionKey,
  type Principal,
} from '@shakti/contracts';
import {
  asMigrator,
  asPrincipal,
  closeDb,
  createTestMobileDevice,
  createTestUser,
  entityMatrixFixture,
  everyTable,
  principalFor,
  removeEntityMatrixFixture,
  type EntityMatrixFixture,
} from '@shakti/db/testing';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { z } from 'zod';
import { databaseAuditSink as audit } from '../../src/audit/sink';
import type { AnyCommand } from '../../src/command/define-command';
import { executeCommand, type ExecuteOptions } from '../../src/command/execute';
import { commands } from '../../src/command/registry';
import { runCommand } from '../../src/command/run-command';
import { createTag } from '../../src/commands/crm/tags';
import { databaseOutboxSink as outbox } from '../../src/outbox/sink';
import { memoryKeyValue } from '../../src/ports/key-value';
import {
  J2_LOAN_INPUTS,
  PEOPLE_ONLY_INPUTS,
  PLATFORM_INPUTS,
  RESTRICTED_INPUTS,
  VISIT_TOOL_INPUTS,
} from './command-inputs';
import { companiesFromRequest, scanCommandWrites } from './command-writes';

/**
 * Which company a write goes to when the company in view changed after its form was opened
 * (docs/07-security.md §3.1): the company in view is a cookie that every tab of a browser shares.
 * Every command of the registry is sent, on real Postgres, from a form opened for company 1 while
 * company 2 is in view; and every place where a command takes its company from the request, and not
 * from its form or its record, is found in the source and stands here with what keeps it right.
 *
 * And whose name a write goes under when another person signed in after its page was drawn: the
 * sign-in is a cookie of the browser too.
 */

const registry: Readonly<Record<string, AnyCommand>> = commands;

/** A form's input for the commands the refusal suites need none for and no sample passes. */
const FORMS: Record<string, unknown> = {
  'crm.lead.qualification.set': {
    entityId: 1,
    opportunityId: newId(),
    facts: { pumpDepthFt: null },
  },
  'crm.lead.create': {
    entityId: 1,
    pipelineKey: 'pumps',
    contact: { name: 'Two tabs', phone: '9800000001' },
    account: { type: 'farm' },
  },
  'imports.job.map': { entityId: 1, jobId: newId(), templateId: newId() },
  'sales.quote.create': {
    entityId: 1,
    opportunityId: newId(),
    lines: [{ itemId: newId(), qty: '1' }],
  },
  'projects.slot.propose': {
    entityId: 1,
    projectId: newId(),
    subsidyStage: 'survey',
    engineerId: newId(),
    startsAt: '2031-04-01T04:30:00.000Z',
    endsAt: '2031-04-01T06:30:00.000Z',
  },
  'projects.crew.save': (() => {
    const lead = newId();
    return { entityId: 1, name: 'Two tabs crew', leadId: lead, memberIds: [lead] };
  })(),
};

const INPUTS: Record<string, unknown> = {
  ...RESTRICTED_INPUTS,
  ...PEOPLE_ONLY_INPUTS,
  ...PLATFORM_INPUTS,
  ...VISIT_TOOL_INPUTS,
  ...J2_LOAN_INPUTS,
  ...FORMS,
};

/**
 * What a tab in the second company may still save from a page of the first: nothing that belongs to
 * a company. Everything else answers `company_changed`.
 */
const NOT_OF_A_COMPANY: Record<string, string> = {
  'profile.theme.set': "the person's own",
  'profile.contrast.set': "the person's own",
  'profile.session.end': "the person's own",
  'profile.phone.sign_out': "the person's own",
  'profile.view.save': "the person's own",
  'profile.view.delete': "the person's own",
  'notifications.preferences.set': "the person's own",
  'notifications.push.subscribe': "the person's own",
  'notifications.push.unsubscribe': "the person's own",
  'notifications.notice.read': "the person's own, by id: a notice out of view is not marked",
  'realtime.token.issue': 'opens the live updates of the companies in view; writes no record',
  'files.file.recheck': 'starts the check of the files in view again; changes none of them',
  'platform.probe.run': 'a check of the queue; writes no record of a company',
  'webhooks.event.replay': 'a delivery kept for the whole group',
  'procurement.vendor.create': 'the supplier list is one for the group',
  'procurement.vendor.update': 'the supplier list is one for the group',
  'procurement.vendor.archive': 'the supplier list is one for the group',
  'procurement.vendor.contact.set': 'the supplier list is one for the group',
  'procurement.item_vendor.set': 'the supplier list is one for the group',
};

/**
 * The commands that act on whatever companies the request names. What sends them runs them in the
 * companies its page was drawn for (`openedCompanies()`, `asOpenedFor()` in apps/web, tested in
 * apps/web/tests/two-tabs.test.ts).
 */
const VIEW_COMMANDS: Record<string, string> = {
  'notifications.notice.read_all': 'marks the notices of these companies read',
  'admin.user.role.set': "replaces the person's roles in these companies",
  'voice.session.start': 'the companies the talk may read',
  'knowledge.ask.record': 'the companies the question was asked of',
};

/**
 * Every place in the source that takes a company from the request, and why it puts no record into a
 * company its caller did not mean.
 */
const FROM_THE_REQUEST: Record<string, string> = {
  'commands/notifications/own.ts: ctx.entityIds': 'VIEW_COMMANDS',
  'commands/admin/set-user-roles.ts: ctx.entityIds': 'VIEW_COMMANDS',
  'commands/voice/sessions.ts: ctx.entityIds': 'VIEW_COMMANDS',
  'commands/knowledge/ask.ts: ctx.entityIds': 'VIEW_COMMANDS',
  'commands/crm/create-lead.ts: ctx.activity names no company':
    'leadCreatedActivity() names the company of the lead',
  'imports/commit-leads.ts: ctx.activeEntityId':
    'leadCreatedActivity() names the company of the lead',
  'imports/commit-accounts.ts: ctx.entityIds': "the importer's team, in the row's own company",
  'queries/crm/list-lead-assignees.ts: ctx.entityIds': "the caller's team, in the company named",
  'commands/imports/preview-job.ts: ctx.entityIds':
    'the companies a row of the file may name; a row that names none is of the job',
  'commands/crm/customer.ts: ctx.entityIds': 'locks a new number in each; writes the contact only',
  'commands/crm/referrals.ts: ctx.entityIds':
    "the company of the audit row, from the customer's own companies",
  'commands/crm/score-rules.ts: ctx.entityIds': 'scores each lead by the rules of its own company',
  'commands/crm/score-rules.ts: loadScoreRules(ctx, ctx.entityIds)':
    'scores each lead by the rules of its own company',
  'queries/crm/search-leads.ts: ctx.entityIds': 'reads only',
  'queries/finance/job-costs.ts: ctx.entityIds': 'reads only, and only when no company is named',
  'queries/knowledge/vault-upload.ts: ctx.entityIds': 'reads only',
  'queries/tally/connector.ts: ctx.entityIds':
    'reads only: counts what confirming a check would do; the check is of the company named, which its command asks first',
  'commands/catalogue/shared.ts: ctx.activeEntityId':
    'files the event of a record the whole group shares',
  'commands/catalogue/shared.ts: ctx.entityIds[0]':
    'files the event of a record the whole group shares',
  'commands/pricing/set-price.ts: ctx.entityIds[0]':
    'files the event of a price list the whole group shares',
  'commands/admin/shared.ts: ctx.entityIds':
    "reads and checks a person's roles in these companies, for VIEW_COMMANDS and the invitation",
  'commands/admin/teams.ts: ctx.entityIds':
    "a new team is of the company named; another change is of the team's own company",
  'commands/admin/set-role-permissions.ts: ctx.entityIds':
    'files the event of a role the whole group shares',
  'commands/admin/revoke-session.ts: ctx.entityIds[0]':
    'files the event of a sign-in, which is of no company',
  'commands/platform/run-probe.ts: ctx.activeEntityId': 'files the event of a check of the queue',
  'commands/platform/run-probe.ts: ctx.entityIds': 'files the event of a check of the queue',
  'commands/realtime/issue-token.ts: ctx.entityIds': 'opens live updates; writes no record',
  'commands/files/sweep-uploads.ts: ctx.entityIds': "the platform's own, never a page's",
  'commands/privacy/erased-files.ts: ctx.entityIds': "the platform's own, never a page's",
  'commands/privacy/erased-files.ts: ctx.entityIds[0]': "the platform's own, never a page's",
  'commands/privacy/export.ts: ctx.entityIds': "the platform's own, never a page's",
  'commands/privacy/export.ts: ctx.entityIds[0]': "the platform's own, never a page's",
};

interface Json {
  [key: string]: unknown;
  properties?: Record<string, Json>;
  required?: string[];
  items?: Json;
}

/** The smallest input a contract asks for, from its own schema. */
function sample(schema: Json, name = ''): unknown {
  if (schema.const !== undefined) return schema.const;
  if (Array.isArray(schema.enum)) return schema.enum[0];
  const options = (schema.oneOf ?? schema.anyOf ?? schema.allOf) as Json[] | undefined;
  const option = options?.find((o) => o.type !== 'null') ?? options?.[0];
  if (option !== undefined) return sample(option, name);
  switch (schema.type) {
    case 'object':
      return Object.fromEntries(
        Object.entries(schema.properties ?? {})
          .filter(([key]) => schema.required?.includes(key))
          .map(([key, value]) => [key, sample(value, key)]),
      );
    case 'array':
      return schema.minItems === undefined ? [] : [sample(schema.items ?? {}, name)];
    case 'integer':
    case 'number':
      return schema.minimum ?? 1;
    case 'boolean':
      return true;
    case 'null':
      return null;
    default:
      if (schema.format === 'uuid') return newId();
      if (schema.format === 'date') return '2031-04-01';
      if (schema.format === 'date-time') return '2031-04-01T06:00:00.000Z';
      if (/sha/i.test(name)) return 'ab'.repeat(32);
      if (typeof schema.pattern === 'string' && schema.pattern.includes('\\.')) return '100.00';
      return 'x'.repeat(Math.max(Number(schema.minLength ?? 1), 3));
  }
}

/** The table a field of an input names a record of, so the form carries a real one of company 1. */
const RECORDS: [field: RegExp, table: string][] = [
  [/^(lead|opportunity)Ids?$/, 'opportunities'],
  [/^(account|customer)Ids?$/, 'accounts'],
  [/^contactId$/, 'contacts'],
  [/^siteId$/, 'customer_sites'],
  [/^threadId$/, 'whatsapp_threads'],
  [/^quoteId$/, 'quotes'],
  [/^purchaseOrderId$/, 'purchase_orders'],
  [/^orderId$/, 'sales_orders'],
  [/^dispatchId$/, 'dispatches'],
  [/^projectId$/, 'projects'],
  [/^taskId$/, 'tasks'],
  [/^tagId$/, 'tags'],
  [/^countId$/, 'stock_counts'],
  [/^receiptId$/, 'goods_receipts'],
  [/^ruleId$/, 'reorder_rules'],
  [/^employeeId$/, 'employees'],
  [/^jobId$/, 'import_jobs'],
  [/^returnId$/, 'stock_returns'],
  [/^loanId$/, 'customer_loans'],
  [/^slotId$/, 'schedule_slots'],
  [/^proformaId$/, 'proformas'],
  [/^priceListId$/, 'price_lists'],
  [/^pipelineId$/, 'pipelines'],
  [/^stageIds?$/, 'pipeline_stages'],
  [/^knowledgeFileId$/, 'knowledge_files'],
  [/^directiveId$/, 'playbook_directives'],
  [/^conversationId$/, 'ask_conversations'],
  [/^reservationId$/, 'reservations'],
  [/^sheetId$/, 'salary_sheets'],
  [/^documentId$/, 'documents'],
  [/^fileIds?$/, 'files'],
  [/^callId$/, 'calls'],
  [/^(commandId|groupId)$/, 'voice_commands'],
  [/^eventIds$/, 'attendance_events'],
  [/^leaveTypeId$/, 'leave_types'],
];
/** And where the field is only `id`. */
const RECORDS_BY_COMMAND: [command: RegExp, table: string][] = [
  [/^hr\.employee\./, 'employees'],
  [/^hr\.leave\./, 'leave_requests'],
  [/^hr\.regularisation\./, 'regularisations'],
  [/^finance\.expense\./, 'expense_claims'],
];
const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;

let fixture: EntityMatrixFixture;
/** What the fixture has no row of: a colleague of each company with a sign-in and a phone, and an event. */
const colleague = () => ({ userId: '', sessionId: newId(), deviceId: '', eventId: newId() });
const inCompany = { 1: colleague(), 2: colleague() };
type Company = keyof typeof inCompany;
beforeAll(async () => {
  fixture = await entityMatrixFixture();
  for (const entityId of [1, 2] as const) {
    const own = inCompany[entityId];
    own.userId = (await createTestUser([{ entityId, roleKey: 'tele_caller_cc' }])).id;
    own.deviceId = await createTestMobileDevice(own.userId);
    await asMigrator(async (m) => {
      await m`insert into sessions (id, user_id, token, expires_at)
        values (${own.sessionId}, ${own.userId}, ${`two-tabs-${own.sessionId}`},
                now() + interval '1 hour')`;
      await m`insert into outbox_events (id, entity_id, type, aggregate_type, aggregate_id,
                                         payload_json, attempts, last_error, dead_lettered_at)
        values (${own.eventId}, ${entityId}, 'admin.user.reactivated', 'user', ${own.userId},
                '{"v": 1}'::jsonb, 10, 'http_404', now())`;
    });
  }
});
afterAll(async () => {
  await removeEntityMatrixFixture();
  await closeDb();
});

/** The input as a form of this company sends it: the company, and records of it where one exists. */
function opened(value: unknown, command: string, company: Company, field = ''): unknown {
  if (Array.isArray(value)) return value.map((v) => opened(v, command, company, field));
  if (typeof value === 'object' && value !== null) {
    return Object.fromEntries(
      Object.entries(value).map(([key, v]) => [
        key,
        key === 'entityId' && typeof v === 'number' ? company : opened(v, command, company, key),
      ]),
    );
  }
  // A crew's `leadId` is a person, not a lead.
  if (typeof value !== 'string' || !UUID.test(value) || command === 'projects.crew.save') {
    return value;
  }
  if (field === 'userId' || field === 'sessionId' || field === 'eventId') {
    return inCompany[company][field];
  }
  if (field === 'teamId') return fixture.teamIds[company] ?? value;
  if (command === 'field.device.revoke') return inCompany[company].deviceId;
  const table =
    (command === 'procurement.quote.withdraw' ? 'vendor_quotes' : undefined) ??
    (field === 'id' ? RECORDS_BY_COMMAND.find(([c]) => c.test(command)) : undefined)?.[1] ??
    RECORDS.find(([f]) => f.test(field))?.[1];
  const rows = table === undefined ? [] : fixture.rows[table as keyof typeof fixture.rows];
  return rows.find((r) => r.entities?.length === 1 && r.entities[0] === company)?.key ?? value;
}

const permissionsOf = (command: AnyCommand): PermissionKey[] => [
  ...(typeof command.permission === 'string' ? [command.permission] : command.permission.keys),
  ...(command.alsoRequires ?? []).map((also) => also.permission),
  ...(command.alsoRequiresByInput?.keys ?? []),
];

/** One person of both companies, who may run the command in each, with `inView` in view. */
function viewing(entityId: number, command: AnyCommand, inView = [entityId]): Principal {
  const keys = [...new Set(permissionsOf(command))];
  const others = principalFor('executive').permissions.filter((g) => !keys.includes(g.key));
  return principalFor('executive', inView, {
    id: fixture.ownerId,
    ...(fixture.teamIds[entityId] === undefined ? {} : { teamId: fixture.teamIds[entityId] }),
    permissions: [...others, ...keys.map((key) => ({ key, scope: 'all' as const }))],
  });
}

/**
 * Refused in the command's own words, which already name the way: "This person also works in a
 * company you are not viewing. Switch to all companies and try again."
 */
const OF_A_PERSON = new Set([
  'admin.user.suspend',
  'admin.user.reactivate',
  'admin.session.revoke',
  'admin.user.two_factor.reset',
  'admin.user.lock.clear',
]);

const answerOf = (error: unknown): string =>
  isDomainError(error)
    ? `${error.code}:${typeof error.details?.reason === 'string' ? error.details.reason : ''}`
    : String(error);

/** Sent by no page: the two a live talk runs with its own token, and an agent's record of its run. */
const NO_PAGE = ['voice.session.token', 'voice.command.propose', 'agents.run.record'];
/** The commands a page sends for a company, the platform's own left out. */
const SENT = Object.entries(registry).filter(
  ([name, command]) =>
    !permissionsOf(command).some(isPlatformOnlyPermission) &&
    !NO_PAGE.includes(name) &&
    !Object.hasOwn(NOT_OF_A_COMPANY, name),
);

/** The input as the refusal suites or the contract's own schema give it, of no company yet. */
function inputOf(name: string, command: AnyCommand): unknown {
  const schema = () => z.toJSONSchema(command.input, { io: 'input', unrepresentable: 'any' });
  return INPUTS[name] ?? sample(schema() as Json);
}
const formOf = (name: string, command: AnyCommand, company: Company = 1): unknown =>
  opened(inputOf(name, command), name, company);

/** How the audit trail filed a call. */
const filedAs = (requestId: string) =>
  asMigrator(async (m) =>
    (
      await m<{ outcome: string }[]>`select outcome from audit_logs where request_id = ${requestId}`
    ).map((row) => row.outcome),
  );

describe('a form opened for company 1, sent while company 2 is in view', () => {
  it('has an input for every command', () => {
    const without = SENT.filter(
      ([name, command]) => !command.input.safeParse(formOf(name, command)).success,
    ).map(([name]) => name);
    expect(without, 'give the command an input in FORMS').toEqual([]);
  });

  it.each(SENT)('%s saves nothing into company 2', { timeout: 20_000 }, async (name, command) => {
    const input = formOf(name, command);
    const requestId = newId();
    const events: unknown[] = [];
    // Those that act on the companies in view are run by their actions in the form's own.
    const scope = Object.hasOwn(VIEW_COMMANDS, name)
      ? { requestId, entityIds: [1] }
      : { requestId };
    const send = () =>
      executeCommand(viewing(2, command), scope, command, input, {
        drawnFor: undefined,
        openedFor: [1],
        onCommitted: (stored) => {
          events.push(...stored);
        },
      }).then(
        () => 'saved',
        (error: unknown) => answerOf(error),
      );
    expect(await send()).toBe(
      OF_A_PERSON.has(name) ? 'conflict:user_roles_outside_scope' : 'forbidden:company_changed',
    );
    expect(events).toEqual([]);
    expect(await filedAs(requestId)).toEqual([expect.stringMatching(/^(denied|failed)$/)]);
    // The company alone was the reason: with company 1 in view the same form is not refused for it.
    const own = await asPrincipal(viewing(1, command), async (context) => {
      await runCommand(command, { context, audit, outbox }, input);
      throw new Error('undone');
    }).catch((error: unknown) => (error instanceof Error ? answerOf(error) : ''));
    expect(own).not.toBe('forbidden:');
    // And a form that names only its record named a real one, so that row security was asked.
    if (!Object.hasOwn(input as object, 'entityId')) {
      expect(own, 'give it a record of company 1').not.toMatch(/^not_found/);
    }
  });
});

/** What a form drawn again for company 2 may still do there, and why nothing typed for company 1 is saved. */
const NOT_HELD: Record<string, string> = {
  ...Object.fromEntries(
    [...OF_A_PERSON].map((name) => [name, "a person's account is of no company"]),
  ),
  'field.device.revoke': "a person's phone is of no company",
  'admin.user.invite': 'the person chooses each company in the form itself',
  'integrations.dlq.replay': 'sends one event again as it was; carries nothing typed',
  'procurement.po.pdf.request': 'prints the order again as it is; carries nothing typed',
  'crm.stage.reorder': 'the one stage here stays in its place; a stage that moves is audited',
};

/** The commands whose form names a record and no company: the record's own row says which it is of. */
const BY_RECORD = SENT.filter(
  ([name, command]) =>
    !Object.hasOwn(VIEW_COMMANDS, name) &&
    !Object.hasOwn(NOT_HELD, name) &&
    !Object.hasOwn(inputOf(name, command) as object, 'entityId'),
);

describe('a form opened for company 1, whose page was drawn again with a record of company 2', () => {
  it.each(BY_RECORD)('%s saves nothing there', { timeout: 20_000 }, async (name, command) => {
    const input = formOf(name, command, 2);
    // What the record itself answers, undone: some are not in a state the command takes.
    const itself = await asPrincipal(viewing(2, command), async (context) => {
      await runCommand(command, { context, audit, outbox }, input);
      throw new Error('undone');
    }).catch((error: unknown) => (error instanceof Error ? answerOf(error) : ''));
    for (const inView of [viewing(2, command), viewing(2, command, [1, 2])]) {
      const requestId = newId();
      const answer = await executeCommand(inView, { requestId }, command, input, {
        drawnFor: undefined,
        openedFor: [1],
      }).then(
        () => 'saved',
        (error: unknown) => answerOf(error),
      );
      expect(answer).not.toBe('saved');
      if (itself === 'Error: undone') expect(answer).toBe('forbidden:company_changed');
      expect(await filedAs(requestId)).toEqual([expect.stringMatching(/^(denied|failed)$/)]);
    }
  });
});

/** Every command a page of the BOS sends: the reads the trail keeps, and what is of no company too. */
const FROM_A_PAGE = Object.entries(registry).filter(
  ([name, command]) =>
    !permissionsOf(command).some(isPlatformOnlyPermission) && !NO_PAGE.includes(name),
);

describe('a page drawn for one person, sent while another one is signed in', () => {
  // The second person signed in in another tab of the same browser and may do all of it. The page
  // still stands under the name of the first.
  const drawnFor = newId();
  const send = (command: AnyCommand, input: unknown, options: ExecuteOptions) =>
    executeCommand(viewing(1, command), {}, command, input, { openedFor: [1], ...options }).then(
      () => 'saved',
      (error: unknown) => answerOf(error),
    );

  it('writes nothing in any table, whatever it sends', { timeout: 120_000 }, async () => {
    const before = await everyTable();
    const read = Object.keys(before).join(' ');
    for (const table of ['audit_logs', 'idempotency_keys', 'outbox_events', 'tags', 'sessions']) {
      expect(read).toContain(table);
    }
    const events: unknown[] = [];
    const answers = new Map<string, string[]>();
    for (const [name, command] of FROM_A_PAGE) {
      const answer = await send(command, formOf(name, command), {
        drawnFor,
        idempotencyKey: newId(),
        onCommitted: (stored) => {
          events.push(...stored);
        },
      });
      answers.set(answer, [...(answers.get(answer) ?? []), name]);
    }
    expect(Object.fromEntries(answers)).toEqual({
      'forbidden:person_changed': FROM_A_PAGE.map(([name]) => name),
    });
    expect(events).toEqual([]);
    // Neither the record, nor the key, nor a line of the trail that says the second one tried.
    expect(await everyTable()).toEqual(before);
  });

  it('is refused when it does not say whose it is, or names somebody made up', async () => {
    const before = await everyTable();
    const input = { entityId: 1, name: `Whose ${newId().slice(-6)}` };
    for (const said of [null, '', 'nobody', '00000000-0000-0000-0000-000000000000', newId()]) {
      expect(await send(createTag, input, { drawnFor: said })).toBe('forbidden:person_changed');
    }
    expect(await everyTable()).toEqual(before);
  });

  it('leaves the key to the first person, whose press then acts once', async () => {
    const command = createTag;
    const input = { entityId: 1, name: `Whose ${newId().slice(-6)}` };
    const idempotencyKey = newId();
    const first = viewing(1, command);
    const second: Principal = { ...first, id: (await createTestUser([])).id };
    const form = { openedFor: [1], drawnFor: first.id, idempotencyKey };
    const press = (signedIn: Principal) => executeCommand(signedIn, {}, command, input, form);
    const holders = () =>
      asMigrator(async (m) =>
        (
          await m<{ principal_id: string }[]>`select principal_id from idempotency_keys
              where key = ${idempotencyKey}`
        ).map((row) => row.principal_id),
      );
    await expect(press(second)).rejects.toMatchObject({ details: { reason: 'person_changed' } });
    expect(await holders()).toEqual([]);
    const saved = await press(first);
    expect(await press(first)).toEqual(saved);
    expect(await holders()).toEqual([first.id]);
  });

  it('is not answered from what the second person did under the same key', async () => {
    const command = createTag;
    const input = { entityId: 1, name: `Whose ${newId().slice(-6)}` };
    const front = {
      drawnFor: undefined,
      idempotencyFront: memoryKeyValue(),
      idempotencyKey: newId(),
    };
    const own = viewing(1, command).id;
    // What no page sends says nothing, and is not asked.
    expect(await send(command, input, front)).toBe('saved');
    expect(await send(command, input, { ...front, drawnFor: own })).toBe('saved');
    expect(await send(command, input, { ...front, drawnFor })).toBe('forbidden:person_changed');
  });
});

it('a form that names a company it was not opened for is refused before anything is looked up', async () => {
  // Both companies are in view, so nothing else than what the form was opened for stands in the way;
  // without the comparison the answer would be that there is no such lead there.
  const name = 'crm.lead.qualification.set';
  const command = registry[name];
  if (command === undefined) throw new Error(`no command ${name}`);
  const send = (openedFor: number[]) =>
    executeCommand(
      viewing(2, command, [1, 2]),
      { requestId: newId() },
      command,
      { ...(FORMS[name] as object), entityId: 2 },
      { drawnFor: undefined, openedFor },
    ).catch(answerOf);
  expect(await send([1])).toBe('forbidden:company_changed');
  expect(await send([1, 2])).toMatch(/^not_found:/);
});

describe('a command that takes its company from the request', () => {
  it('stands here with what keeps it right', () => {
    const places = [...scanCommandWrites().commands.values()].flatMap((w) => [...w.companies]);
    expect(
      [...new Set(places)].sort(),
      'let the form or the record name the company, or run the command in openedCompanies() (docs/07-security.md §3.1), and list the place',
    ).toEqual(Object.keys(FROM_THE_REQUEST).sort());
  });

  it.each([
    ['const first = ctx.entityIds[0];', 'ctx.entityIds[0]'],
    ['const { entityIds } = ctx;', '{ entityIds } taken apart'],
    ['const { activeEntityId: company } = context;', '{ activeEntityId } taken apart'],
    ['const { principal: { entityIds: [first] } } = ctx;', '{ entityIds } taken apart'],
    ['defineCommand({ async handler({ tx, entityIds }, input) {} });', '{ entityIds } taken apart'],
    ['function own({ entityIds }: CommandContext) {}', '{ entityIds } taken apart'],
  ])('is seen in `%s`', (source, place) => {
    expect(companiesFromRequest(source)).toEqual([place]);
  });

  it.each([
    'if (!ctx.entityIds.includes(input.entityId)) throw refused;',
    'const { entityIds } = input;',
    'defineCommand({ async handler(ctx, { entityIds }) {} });',
    'function of({ entityIds }: SaveInput) {}',
  ])('is not seen in `%s`', (source) => {
    expect(companiesFromRequest(source)).toEqual([]);
  });

  it('is a command of the registry', () => {
    const listed = [NOT_OF_A_COMPANY, VIEW_COMMANDS, NOT_HELD].flatMap((list) => Object.keys(list));
    expect([...listed, ...NO_PAGE].filter((name) => !Object.hasOwn(registry, name))).toEqual([]);
  });
});
