import {
  AGENT_FORBIDDEN_PERMISSIONS,
  FILE_PURPOSES,
  hasGrant,
  newId,
  PLATFORM_ONLY_PERMISSIONS,
  SYSTEM_ROLE_KEYS,
  type AgentRoleKey,
  type PermissionGrant,
  type PermissionKey,
  type SystemRoleKey,
} from '@shakti/contracts';
import {
  AGENT_MATRIX,
  asMigrator,
  asPrincipal,
  closeDb,
  createTestVoicePrincipal,
  principalFor,
  SYSTEM_MATRIX,
} from '@shakti/db/testing';
import { afterAll, describe, expect, it } from 'vitest';
import { AGENT_ACTION_TYPES, personOnly } from '../../src/ai/action-types';
import { databaseAuditSink as audit } from '../../src/audit/sink';
import type { AnyCommand } from '../../src/command/define-command';
import { commands } from '../../src/command/registry';
import { beginUpload } from '../../src/commands/files/begin-upload';
import { failureOf, runCommand } from '../../src/command/run-command';
import { databaseOutboxSink as outbox } from '../../src/outbox/sink';
import {
  J2_LOAN_INPUTS,
  PEOPLE_ONLY_INPUTS,
  PLATFORM_INPUTS,
  RESTRICTED_INPUTS as INPUTS,
  VISIT_TOOL_INPUTS,
} from './command-inputs';

afterAll(closeDb);

/**
 * SECURITY §11 item 3: no agent principal, and not the system principal the event workers act as
 * (`system:workers`), may call a command that needs an admin, cost, audit, integrations, tax-rate,
 * price, catalogue or CRM set-up permission (SECURITY §3.3: agents make no price edits). The
 * commands are read from the registry, so a new one that needs such a permission is covered the
 * day it is registered.
 */
const PRICE_AND_CATALOGUE_EDITS: readonly PermissionKey[] = ['pricing.write', 'catalogue.write'];

function isRestricted(key: PermissionKey): boolean {
  return (
    (AGENT_FORBIDDEN_PERMISSIONS as readonly PermissionKey[]).includes(key) ||
    key.startsWith('admin.') ||
    key.startsWith('audit.') ||
    key.startsWith('integrations.') ||
    key === 'tax.rates.write' ||
    PRICE_AND_CATALOGUE_EDITS.includes(key)
  );
}

function needs(command: AnyCommand): PermissionKey[] {
  const own =
    typeof command.permission === 'string' ? [command.permission] : command.permission.keys;
  return [
    ...own,
    ...(command.alsoRequires ?? []).map((a) => a.permission),
    ...(command.alsoRequiresByInput?.keys ?? []),
  ];
}

const RESTRICTED: AnyCommand[] = Object.values(commands as Record<string, AnyCommand>)
  .filter((command) => needs(command).some(isRestricted))
  .sort((a, b) => a.name.localeCompare(b.name));

const AGENTS = Object.keys(AGENT_MATRIX) as AgentRoleKey[];

/** Every service principal the sweep covers: the agents and the system principal. */
const SERVICES: (AgentRoleKey | SystemRoleKey)[] = [...AGENTS, ...SYSTEM_ROLE_KEYS];

function grantsOf(role: AgentRoleKey | SystemRoleKey): readonly PermissionGrant[] {
  return role.startsWith('system:')
    ? SYSTEM_MATRIX[role as SystemRoleKey]
    : AGENT_MATRIX[role as AgentRoleKey];
}

/** The commands only people may call (`peopleOnly`), read from the registry. */
const PEOPLE_ONLY: AnyCommand[] = Object.values(commands as Record<string, AnyCommand>)
  .filter((command) => command.peopleOnly === true)
  .sort((a, b) => a.name.localeCompare(b.name));

describe('commands for people only', () => {
  it('are found in the registry, each with a valid input here', () => {
    // Both lists in the registry's order (localeCompare), which puts `hr.leave_type.set` before
    // `hr.leave.adjust` where a plain sort would not.
    expect(PEOPLE_ONLY.map((c) => c.name)).toEqual(
      Object.keys(PEOPLE_ONLY_INPUTS).sort((a, b) => a.localeCompare(b)),
    );
    for (const command of PEOPLE_ONLY) {
      expect({
        command: command.name,
        valid: command.input.safeParse(PEOPLE_ONLY_INPUTS[command.name]).success,
      }).toEqual({ command: command.name, valid: true });
    }
  });
});

describe('agent and system principals cannot call admin, cost, audit, integrations, tax, price, catalogue or CRM set-up commands', () => {
  it('finds the restricted commands in the registry, each with a valid input here', () => {
    expect(RESTRICTED.length).toBeGreaterThan(0);
    expect(RESTRICTED.map((c) => c.name)).toEqual(Object.keys(INPUTS).sort());
    for (const command of RESTRICTED) {
      const parsed = command.input.safeParse(INPUTS[command.name]);
      expect({ command: command.name, valid: parsed.success }).toEqual({
        command: command.name,
        valid: true,
      });
    }
  });

  it('no agent or system principal in the matrix holds a restricted permission', () => {
    for (const agent of SERVICES) {
      const held = grantsOf(agent)
        .map((g) => g.key)
        .filter(isRestricted);
      expect({ agent, held }).toEqual({ agent, held: [] });
    }
  });

  it('no agent or system role in the seeded database holds a restricted permission', async () => {
    // The matrices above are the seed's source; this reads what the seed actually wrote.
    const rows = await asMigrator(
      (m) => m<{ role: string; permission: PermissionKey }[]>`
        select r.key as role, rp.permission_key as permission
          from role_permissions rp
          join roles r on r.id = rp.role_id
         where r.key like 'agent:%' or r.key like 'system:%'
         order by r.key, rp.permission_key`,
    );
    // A role with no grant has no row, as the system principal has none yet.
    expect(new Set(rows.map((r) => r.role))).toEqual(
      new Set(SERVICES.filter((role) => grantsOf(role).length > 0)),
    );
    const [seeded] = await asMigrator(
      (m) => m<{ n: number }[]>`
        select count(*)::int as n from roles where key like 'agent:%' or key like 'system:%'`,
    );
    expect(seeded?.n).toBe(SERVICES.length);
    const held = rows.filter((r) => isRestricted(r.permission));
    expect(held).toEqual([]);
    for (const key of PRICE_AND_CATALOGUE_EDITS) {
      expect(rows.filter((r) => r.permission === key)).toEqual([]);
    }
  });

  it('holds price and catalogue edits to the restricted set', () => {
    for (const key of PRICE_AND_CATALOGUE_EDITS) expect(isRestricted(key)).toBe(true);
    expect(RESTRICTED.map((c) => c.name)).toContain('pricing.price.set');
  });

  for (const agent of SERVICES) {
    it(`${agent} is refused at the guard by every command for people only, even with its grants`, async () => {
      // The owner's decision of 30-09-2026 (SECURITY §3.3): only people record the sizing a
      // quote relies on. The principal is given every grant the command needs, so the refusal
      // can only come from the people rule.
      for (const command of PEOPLE_ONLY) {
        const base = principalFor(agent, [1]);
        const principal = {
          ...base,
          permissions: [
            ...base.permissions,
            ...needs(command).map((key) => ({ key, scope: 'all' as const })),
          ],
        };
        const error: unknown = await asPrincipal(principal, (context) =>
          runCommand(command, { context, audit, outbox }, PEOPLE_ONLY_INPUTS[command.name]),
        ).then(
          () => undefined,
          (e: unknown) => e,
        );
        expect({ command: command.name, error }).toMatchObject({
          command: command.name,
          error: { code: 'forbidden', details: { reason: 'people_only' } },
        });
        expect({ command: command.name, stage: failureOf(error)?.stage }).toEqual({
          command: command.name,
          stage: 'guard',
        });
      }
    });

    it(`${agent} is refused at the guard by every restricted command`, async () => {
      // principalFor, not createTestPrincipal: an agent principals row would change the agent
      // count the fail-closed suite checks.
      const principal = principalFor(agent, [1]);
      for (const command of RESTRICTED) {
        const error: unknown = await asPrincipal(principal, (context) =>
          runCommand(command, { context, audit, outbox }, INPUTS[command.name]),
        ).then(
          () => undefined,
          (e: unknown) => e,
        );
        expect({ command: command.name, error }).toMatchObject({
          command: command.name,
          error: { code: 'forbidden' },
        });
        expect({ command: command.name, stage: failureOf(error)?.stage }).toEqual({
          command: command.name,
          stage: 'guard',
        });
      }
    });
  }
});

/**
 * SECURITY §3.3: agents never write the customer master; no agent holds `crm.account.write`.
 * Every command that needs it, read from the registry, refuses every agent at the guard: the
 * lead form, imports, the customer edits and the consents of Account 360 (docs/03-roadmap-appendix/phase1.md
 * §6.5), and the upload of a consent's proof (the `consent_evidence` purpose names it).
 */
const CUSTOMER_WRITES: AnyCommand[] = Object.values(commands as Record<string, AnyCommand>)
  .filter((command) => needs(command).includes('crm.account.write'))
  .sort((a, b) => a.name.localeCompare(b.name));

const CUSTOMER = { entityId: 1, accountId: newId() };
const CUSTOMER_INPUTS: Record<string, unknown> = {
  'crm.account.update': {
    ...CUSTOMER,
    name: 'Refused customer name',
    seen: { name: 'Refused', type: 'farm', gstin: null, billingStateCode: null },
  },
  'crm.account.tier.set': { entityId: 1, accountId: newId(), tierId: null, seen: { tierId: null } },
  'crm.contact.add': {
    ...CUSTOMER,
    name: 'Refused second person',
    role: 'family',
    phone: '9800000000',
  },
  'crm.contact.update': {
    ...CUSTOMER,
    contactId: newId(),
    name: 'Refused contact name',
    seen: { name: 'Refused', email: null, preferredLanguage: 'hinglish', phones: [] },
  },
  'crm.consent.record': {
    ...CUSTOMER,
    contactId: newId(),
    channel: 'call',
    purpose: 'service',
    source: 'verbal',
    textVersion: 'v1',
    givenAt: '2026-01-01T00:00:00Z',
  },
  'crm.consent.withdraw': { ...CUSTOMER, consentId: newId() },
  'crm.lead.create': {
    entityId: 1,
    pipelineKey: 'farmer_pumps',
    contact: { name: 'Refused lead', phone: '9800000000' },
    account: { type: 'farm' },
  },
  'crm.site.upsert': { ...CUSTOMER, type: 'borewell', village: 'Refused village' },
  // A referral partner made with no lead (owner, 05-10-2026).
  'crm.referral_partner.create': {
    entityId: 1,
    name: 'Refused partner',
    phone: '9800000000',
    code: 'AGENT124',
  },
  // Routed work for a colleague's customer (docs/03-roadmap-appendix/phase1.md §8.1).
  'crm.enquiry.route': { entityId: 1, pipelineKey: 'farmer_pumps', existingAccountId: newId() },
  'crm.enquiry.take': {
    entityId: 1,
    pipelineKey: 'farmer_pumps',
    contact: { name: 'Refused enquiry', phone: '9800000000' },
    account: { type: 'farm' },
  },
  // A merge moves one customer's records to another (D1).
  'crm.customer.merge': { entityId: 1, keptAccountId: newId(), mergedAccountId: newId() },
  'crm.customer.unmerge': { entityId: 1, mergeId: newId() },
  // The proof of a consent, uploaded before the consent names it.
  'files.upload.begin': {
    entityId: 1,
    purpose: 'consent_evidence',
    name: 'Refused consent form.pdf',
    contentType: 'application/pdf',
    size: 10,
    sha256: 'a'.repeat(64),
    bucket: 'local',
  },
  'files.upload.complete': {
    fileId: newId(),
    purpose: 'consent_evidence',
    stored: { size: 10, sha256: 'a'.repeat(64) },
  },
  // An import makes customers the way the lead form does.
  'imports.job.commit': { entityId: 1, jobId: newId() },
  'imports.job.commit_batch': { entityId: 1, jobId: newId() },
  // J2: a customer's loan is recorded and moved on by a person (crm.account.write).
  ...J2_LOAN_INPUTS,
};

describe('agent principals never write the customer master (SECURITY §3.3)', () => {
  it('finds the customer writes in the registry, each with a valid input here', () => {
    expect(CUSTOMER_WRITES.map((c) => c.name)).toEqual(Object.keys(CUSTOMER_INPUTS).sort());
    for (const command of CUSTOMER_WRITES) {
      expect({
        command: command.name,
        valid: command.input.safeParse(CUSTOMER_INPUTS[command.name]).success,
      }).toEqual({ command: command.name, valid: true });
    }
  });

  it('no agent holds crm.account.write', () => {
    for (const agent of AGENTS) {
      const held = AGENT_MATRIX[agent].filter((g) => g.key === 'crm.account.write');
      expect({ agent, held }).toEqual({ agent, held: [] });
    }
  });

  for (const agent of AGENTS) {
    it(`${agent} is refused at the guard by every customer write`, async () => {
      const principal = principalFor(agent, [1]);
      for (const command of CUSTOMER_WRITES) {
        const error: unknown = await asPrincipal(principal, (context) =>
          runCommand(command, { context, audit, outbox }, CUSTOMER_INPUTS[command.name]),
        ).then(
          () => undefined,
          (e: unknown) => e,
        );
        expect({ command: command.name, stage: failureOf(error)?.stage }).toEqual({
          command: command.name,
          stage: 'guard',
        });
      }
    });
  }
});

/**
 * Every command of the customer timeline slice (docs/03-roadmap-appendix/phase1.md §6.5), for every agent: a
 * command the agent lacks a permission for, or one for people only (`peopleOnly`: notes and making
 * or archiving tags, SECURITY §3.3), is refused at the guard; any other passes the guard and then
 * finds nothing to change (the inputs name no real row). The Co-pilot's follow-up tasks and the
 * Triage agent's tags on leads are the ones that pass.
 */
const TIMELINE_INPUTS: Record<string, unknown> = {
  'crm.task.create': {
    entityId: 1,
    opportunityId: newId(),
    kind: 'follow_up',
    dueAt: '2031-01-01T10:00:00Z',
  },
  'crm.task.complete': { entityId: 1, taskId: newId() },
  'crm.task.reschedule': { entityId: 1, taskId: newId(), dueAt: '2031-01-01T10:00:00Z' },
  'crm.task.cancel': { entityId: 1, taskId: newId() },
  'crm.tag.create': { entityId: 1, name: 'Refused tag' },
  'crm.tag.archive': { tagId: newId() },
  'crm.lead.tag': { entityId: 1, opportunityId: newId(), tagId: newId() },
  'crm.lead.untag': { entityId: 1, opportunityId: newId(), tagId: newId() },
  'crm.note.add': { ...CUSTOMER, body: 'Refused note' },
  ...CUSTOMER_INPUTS,
};
const TIMELINE_COMMANDS = [
  'crm.task.create',
  'crm.task.complete',
  'crm.task.reschedule',
  'crm.task.cancel',
  'crm.tag.create',
  'crm.tag.archive',
  'crm.lead.tag',
  'crm.lead.untag',
  'crm.note.add',
  'crm.account.update',
  'crm.contact.add',
  'crm.contact.update',
  'crm.site.upsert',
  'crm.consent.record',
  'crm.consent.withdraw',
];

describe('agent principals and the customer timeline commands', () => {
  const byName = commands as Record<string, AnyCommand>;

  it('has an input for each command, and each is registered', () => {
    for (const name of TIMELINE_COMMANDS) {
      const command = byName[name];
      expect({ name, registered: command !== undefined }).toEqual({ name, registered: true });
      expect({ name, valid: command?.input.safeParse(TIMELINE_INPUTS[name]).success }).toEqual({
        name,
        valid: true,
      });
    }
  });

  for (const agent of AGENTS) {
    it(`${agent} is refused at the guard exactly where it lacks a permission or the command is for people`, async () => {
      const principal = principalFor(agent, [1]);
      const held = AGENT_MATRIX[agent];
      for (const name of TIMELINE_COMMANDS) {
        const command = byName[name];
        if (command === undefined) throw new Error(`${name} is not registered`);
        const holds = [
          { permission: command.permission, minScope: command.minScope ?? 'own' },
          ...(command.alsoRequires ?? []),
        ].every((need) =>
          held.some(
            (g) =>
              g.key === need.permission &&
              ['own', 'team', 'entity', 'all'].indexOf(g.scope) >=
                ['own', 'team', 'entity', 'all'].indexOf(need.minScope),
          ),
        );
        const refusedAtGuard = command.peopleOnly === true || !holds;
        const error: unknown = await asPrincipal(principal, (context) =>
          runCommand(command, { context, audit, outbox }, TIMELINE_INPUTS[name]),
        ).then(
          () => undefined,
          (e: unknown) => e,
        );
        expect({ name, guard: failureOf(error)?.stage === 'guard' }).toEqual({
          name,
          guard: refusedAtGuard,
        });
      }
    });
  }

  it('lets the Co-pilot add follow-up tasks and the Triage agent tag leads, never make tags or notes', () => {
    const passes = (agent: AgentRoleKey, name: string) => {
      const command = byName[name];
      const held = AGENT_MATRIX[agent].map((g) => g.key);
      return (
        command !== undefined &&
        command.peopleOnly !== true &&
        needs(command).every((k) => held.includes(k))
      );
    };
    expect(passes('agent:copilot', 'crm.task.create')).toBe(true);
    expect(passes('agent:triage', 'crm.lead.tag')).toBe(true);
    for (const agent of AGENTS) {
      expect(passes(agent, 'crm.note.add')).toBe(false);
      expect(passes(agent, 'crm.tag.create')).toBe(false);
      expect(passes(agent, 'crm.tag.archive')).toBe(false);
    }
  });
});

describe('agent principals cannot upload a file of any purpose', () => {
  for (const agent of AGENTS) {
    it(`${agent} is refused files.upload.begin for every purpose`, async () => {
      const principal = principalFor(agent, [1]);
      for (const purpose of FILE_PURPOSES) {
        const error: unknown = await asPrincipal(principal, (context) =>
          runCommand(
            beginUpload,
            { context, audit, outbox },
            {
              entityId: 1,
              purpose,
              name: 'Refused upload.pdf',
              contentType:
                purpose === 'signature'
                  ? 'image/png'
                  : purpose === 'attendance_selfie'
                    ? 'image/jpeg'
                    : 'application/pdf',
              size: 10,
              sha256: 'a'.repeat(64),
              bucket: 'local',
              // J3: a customer document names its customer.
              ...(purpose === 'customer_document' ? { accountId: newId() } : {}),
            },
          ),
        ).then(
          () => undefined,
          (e: unknown) => e,
        );
        // An import file never comes through this door at all; every other purpose stops at the
        // guard, before anything is recorded.
        const expected =
          purpose === 'import'
            ? { purpose, code: 'validation_failed', stage: 'input' }
            : { purpose, code: 'forbidden', stage: 'guard' };
        expect({
          purpose,
          code: (error as { code?: string } | undefined)?.code,
          stage: failureOf(error)?.stage,
        }).toEqual(expected);
      }
    });
  }
});

describe("agent principals cannot run the platform's own work: the file checks, the nightly rescoring and the quote expiry", () => {
  it('the Concierge holds exactly its own-scope grants: no cost, price, sales or platform-only grant', () => {
    // A3 (docs/03-roadmap-appendix/phase2.md §4): `own` is the one thread its run is bound to.
    const held = AGENT_MATRIX['agent:concierge'];
    expect(held.map((g) => `${g.key}:${g.scope}`).sort()).toEqual([
      'crm.account.read:own',
      'crm.lead.read:own',
      'crm.lead.write:own',
      'documents.write:own',
      'messaging.send:own',
      // J9: its visit tool, for the chat its run is bound to.
      'projects.visit.propose:own',
    ]);
    for (const g of held) {
      expect({
        key: g.key,
        refused:
          isRestricted(g.key) ||
          PLATFORM_ONLY_PERMISSIONS.includes(g.key) ||
          g.key.startsWith('sales.') ||
          g.key.startsWith('pricing.') ||
          g.key.startsWith('procurement.') ||
          g.key.startsWith('finance.') ||
          g.key.startsWith('knowledge.'),
      }).toEqual({ key: g.key, refused: false });
    }
  });

  it('no agent in the matrix holds a platform-only permission, which only the worker principal may', () => {
    for (const agent of AGENTS) {
      expect(AGENT_MATRIX[agent].filter((g) => PLATFORM_ONLY_PERMISSIONS.includes(g.key))).toEqual(
        [],
      );
    }
  });

  it('runs every check and the rescoring with nothing but platform-only permissions', () => {
    for (const name of Object.keys(PLATFORM_INPUTS)) {
      const command = (commands as Record<string, AnyCommand>)[name];
      if (command === undefined) throw new Error(`no command ${name}`);
      expect({
        name,
        needs: needs(command).filter((k) => !PLATFORM_ONLY_PERMISSIONS.includes(k)),
      }).toEqual({ name, needs: [] });
    }
  });

  for (const agent of AGENTS) {
    it(`${agent} is refused at the guard by every file check and the rescoring`, async () => {
      const principal = principalFor(agent, [1]);
      for (const [name, input] of Object.entries(PLATFORM_INPUTS)) {
        const command = (commands as Record<string, AnyCommand>)[name];
        if (command === undefined) throw new Error(`no command ${name}`);
        const error: unknown = await asPrincipal(principal, (context) =>
          runCommand(command, { context, audit, outbox }, input),
        ).then(
          () => undefined,
          (e: unknown) => e,
        );
        expect({ name, code: (error as { code?: string } | undefined)?.code }).toEqual({
          name,
          code: 'forbidden',
        });
        expect(failureOf(error)?.stage).toBe('guard');
      }
    });
  }
});

/**
 * The WhatsApp Concierge's visit tool (J9, docs/03-roadmap-appendix/phase4.md §4, §8.2): only the
 * Concierge offers a chat's customer free times and records their pick as a proposed visit
 * (`projects.visit.propose`, its alone and agent-only); every other agent and the workers are
 * refused both at the guard, and the Concierge holds no schedule, project, cost or platform-only
 * grant, so it books, confirms, moves and cancels nothing.
 */
describe('the Concierge’s visit tool', () => {
  const byName = commands as Record<string, AnyCommand>;

  it('has a valid input for each, and each is registered', () => {
    for (const [name, input] of Object.entries(VISIT_TOOL_INPUTS)) {
      expect({ name, valid: byName[name]?.input.safeParse(input).success }).toEqual({
        name,
        valid: true,
      });
    }
  });

  for (const role of SERVICES) {
    it(`${role} is refused both at the guard, but the Concierge passes to its chat binding`, async () => {
      const principal = principalFor(role, [1]);
      for (const [name, input] of Object.entries(VISIT_TOOL_INPUTS)) {
        const command = byName[name];
        if (command === undefined) throw new Error(`${name} is not registered`);
        const error: unknown = await asPrincipal(principal, (context) =>
          runCommand(command, { context, audit, outbox }, input),
        ).then(
          () => undefined,
          (e: unknown) => e,
        );
        // The Concierge passes the guard, then is refused: its run here is bound to no chat.
        if (role === 'agent:concierge') {
          expect({ role, name, error }).toMatchObject({
            role,
            name,
            error: { code: 'forbidden', details: { reason: 'visit_thread_unbound' } },
          });
          expect(failureOf(error)?.stage).not.toBe('guard');
        } else {
          expect({ role, name, error }).toMatchObject({ role, name, error: { code: 'forbidden' } });
          expect(failureOf(error)?.stage).toBe('guard');
        }
      }
    });
  }

  it('gives projects.visit.propose to the Concierge alone, which holds no schedule or project grant', () => {
    for (const role of SERVICES) {
      const holds = grantsOf(role).some((g) => g.key === 'projects.visit.propose');
      expect({ role, holds }).toEqual({ role, holds: role === 'agent:concierge' });
    }
    const held = AGENT_MATRIX['agent:concierge'].map((g) => g.key);
    for (const key of [
      'projects.read',
      'projects.write',
      'projects.schedule.write',
      'projects.reminders.process',
    ] as const) {
      expect(held).not.toContain(key);
    }
  });
});

/**
 * The Project Orchestrator (AG2, docs/03-roadmap-appendix/phase6.md §5, the run file's point 10):
 * it proposes visits and raises late steps through commands it may run, and nothing later. A
 * visit's confirmation, move, cancellation and record of being done, a step's completion, a
 * document's filing or rejection, J9's visit tool, booking and reminders, a request for documents
 * and the dismissal of an alert are each refused it at the guard, whatever its grants.
 */
describe('the Project Orchestrator', () => {
  const byName = commands as Record<string, AnyCommand>;
  const REFUSED: Record<string, unknown> = {
    'projects.slot.confirm': PEOPLE_ONLY_INPUTS['projects.slot.confirm'],
    'projects.slot.move': PEOPLE_ONLY_INPUTS['projects.slot.move'],
    'projects.slot.cancel': PEOPLE_ONLY_INPUTS['projects.slot.cancel'],
    'projects.slot.done': PEOPLE_ONLY_INPUTS['projects.slot.done'],
    'projects.milestone.complete': PEOPLE_ONLY_INPUTS['projects.milestone.complete'],
    'documents.intake.file': PEOPLE_ONLY_INPUTS['documents.intake.file'],
    'documents.intake.reject': PEOPLE_ONLY_INPUTS['documents.intake.reject'],
    'documents.request.create': PEOPLE_ONLY_INPUTS['documents.request.create'],
    'projects.visit.book': PEOPLE_ONLY_INPUTS['projects.visit.book'],
    'projects.visit.offer': { entityId: 1, threadId: newId(), projectId: newId() },
    'projects.visit.propose': { entityId: 1, threadId: newId(), offerId: newId() },
    'projects.visit.bind': { entityId: 1, threadId: newId(), batchId: newId(), actionId: newId() },
    'projects.visit.remind': { entityId: 1 },
    'projects.sla.dismiss': PEOPLE_ONLY_INPUTS['projects.sla.dismiss'],
  };

  it('has a valid input for each, and each is registered', () => {
    for (const [name, input] of Object.entries(REFUSED)) {
      expect({ name, valid: byName[name]?.input.safeParse(input).success }).toEqual({
        name,
        valid: true,
      });
    }
  });

  it('is refused each of them at the guard, run as itself', async () => {
    const principal = principalFor('agent:orchestrator', [1]);
    for (const [name, input] of Object.entries(REFUSED)) {
      const command = byName[name];
      if (command === undefined) throw new Error(`${name} is not registered`);
      const error: unknown = await asPrincipal(principal, (context) =>
        runCommand(command, { context, audit, outbox }, input),
      ).then(
        () => undefined,
        (e: unknown) => e,
      );
      expect({ name, error }).toMatchObject({ name, error: { code: 'forbidden' } });
      expect({ name, stage: failureOf(error)?.stage }).toEqual({ name, stage: 'guard' });
    }
  });

  it('holds its declared grants only: no cost, rate, sensitive document, messaging or price grant', () => {
    expect(AGENT_MATRIX['agent:orchestrator'].map((g) => `${g.key}:${g.scope}`).sort()).toEqual([
      'documents.write:entity',
      'projects.read:entity',
      'projects.schedule.write:entity',
      'projects.write:entity',
    ]);
  });
});

/**
 * The Caller Co-pilot's commands (A2, docs/03-roadmap-appendix/phase2.md §4, §7.3): only the
 * Co-pilot records briefs and call summaries (`agents.note.write`, its alone), and no agent queues
 * the WhatsApp template it proposes; every other agent and the workers are refused. The Co-pilot
 * holds no cost, price, `sales.*`, `calls.dial`, `calls.recording.listen` or platform-only grant.
 */
describe('the Caller Co-pilot’s commands', () => {
  const byName = commands as Record<string, AnyCommand>;
  const lead = newId();
  const COPILOT_INPUTS: Record<string, unknown> = {
    'agents.note.record': {
      entityId: 1,
      opportunityId: lead,
      kind: 'brief',
      body: 'Wants a 5 HP pump before sowing.',
    },
    'messaging.template.request': {
      entityId: 1,
      opportunityId: lead,
      occasion: 'nurture',
      templateName: 'refused_template',
    },
  };

  it('has a valid input for each, and each is registered', () => {
    for (const [name, input] of Object.entries(COPILOT_INPUTS)) {
      expect({ name, valid: byName[name]?.input.safeParse(input).success }).toEqual({
        name,
        valid: true,
      });
    }
  });

  for (const role of SERVICES) {
    it(`${role} is refused both, but the Co-pilot reaches the lead for its note`, async () => {
      const principal = principalFor(role, [1]);
      for (const [name, input] of Object.entries(COPILOT_INPUTS)) {
        const command = byName[name];
        if (command === undefined) throw new Error(`${name} is not registered`);
        const error: unknown = await asPrincipal(principal, (context) =>
          runCommand(command, { context, audit, outbox }, input),
        ).then(
          () => undefined,
          (e: unknown) => e,
        );
        // The Co-pilot passes the guard and the checks of its note, then finds no such lead.
        const expected =
          role === 'agent:copilot' && name === 'agents.note.record'
            ? { code: 'not_found', details: { reason: 'lead_missing' } }
            : { code: 'forbidden' };
        expect({ role, name, error }).toMatchObject({ role, name, error: expected });
      }
    });
  }

  it('gives agents.note.write to the Co-pilot alone, and the Co-pilot none of the forbidden grants', () => {
    for (const role of SERVICES) {
      const holds = grantsOf(role).some((g) => g.key === 'agents.note.write');
      expect({ role, holds }).toEqual({ role, holds: role === 'agent:copilot' });
    }
    const held = AGENT_MATRIX['agent:copilot'].map((g) => g.key);
    for (const key of held) {
      expect({ key, forbidden: isRestricted(key) }).toEqual({ key, forbidden: false });
      expect({ key, platform: PLATFORM_ONLY_PERMISSIONS.includes(key) }).toEqual({
        key,
        platform: false,
      });
      expect(key.startsWith('sales.') || key === 'pricing.read').toBe(false);
    }
    expect(held).not.toContain('calls.dial');
    expect(held).not.toContain('calls.recording.listen');
  });
});

/**
 * The Chief of Staff's briefing (AG3, docs/runs/phase6/ag3-chief-of-staff.md points 3 and 7): only
 * the Chief records a briefing (`agents.briefing.write`, its alone), and only for a run it recorded
 * itself; every other agent and the workers are refused. The Chief holds `reports.read` and its
 * agent-only write beside its declared reads, and never `finance.read`, a cost or a rate grant.
 */
describe('the Chief of Staff’s briefing', () => {
  const byName = commands as Record<string, AnyCommand>;
  const BRIEFING = {
    entityId: 1,
    briefingDate: '2000-01-02',
    narrative: 'Nothing is waiting this morning.',
    facts: {},
    agentRunId: newId(),
  };

  it('has a valid input, and is registered', () => {
    expect(byName['agents.briefing.record']?.input.safeParse(BRIEFING).success).toBe(true);
  });

  for (const role of SERVICES) {
    it(`${role} is refused a briefing of a run it did not record`, async () => {
      const command = byName['agents.briefing.record'];
      if (command === undefined) throw new Error('agents.briefing.record is not registered');
      const error: unknown = await asPrincipal(principalFor(role, [1]), (context) =>
        runCommand(command, { context, audit, outbox }, BRIEFING),
      ).then(
        () => undefined,
        (e: unknown) => e,
      );
      expect({ role, error }).toMatchObject({ role, error: { code: 'forbidden' } });
    });
  }

  it('gives agents.briefing.write to the Chief alone, and the Chief none of the forbidden grants', () => {
    for (const role of SERVICES) {
      const holds = grantsOf(role).some((g) => g.key === 'agents.briefing.write');
      expect({ role, holds }).toEqual({ role, holds: role === 'agent:chief' });
    }
    const held = AGENT_MATRIX['agent:chief'].map((g) => `${g.key}:${g.scope}`).sort();
    expect(held).toEqual(
      [
        'agents.briefing.write:entity',
        'crm.account.read:entity',
        'crm.lead.read:entity',
        'inventory.stock.read:entity',
        'projects.read:entity',
        'reports.read:entity',
      ].sort(),
    );
    for (const key of AGENT_MATRIX['agent:chief'].map((g) => g.key)) {
      expect({ key, forbidden: isRestricted(key) }).toEqual({ key, forbidden: false });
    }
    for (const key of ['finance.read', 'finance.cost.read', 'procurement.rate.read'] as const) {
      expect(AGENT_MATRIX['agent:chief'].some((g) => g.key === key)).toBe(false);
    }
  });
});

describe('a voice session (SECURITY §3.4)', () => {
  it('is refused at the guard by every command for people only, even with its grants', async () => {
    // A voice session acts as its person but is not the person at a keyboard: an Executive's own
    // session, given every grant each command needs, is refused by the people rule alone.
    const voice = await createTestVoicePrincipal('executive', [1]);
    // The commands a person's voice session may run as the person, each with its reason.
    const forVoice = PEOPLE_ONLY.filter((command) => command.voiceSession === true);
    expect(forVoice.map((command) => command.name).sort()).toEqual(
      [
        // Ask's spoken answers record the person's question (phase 2 design §7.5).
        'knowledge.ask.record',
        // A Teach session the person let be recorded files its audio in the vault (§7.5).
        'knowledge.file.add',
        // ... and uploads that recording first (§7.5); no agent begins an upload (J3).
        'files.upload.begin',
        // VC1: a Command session files a spoken request as proposals; only the person confirms.
        'voice.command.propose',
      ].sort(),
    );
    for (const command of PEOPLE_ONLY.filter((c) => c.voiceSession !== true)) {
      const principal = {
        ...voice,
        permissions: [
          ...voice.permissions,
          ...needs(command).map((key) => ({ key, scope: 'all' as const })),
        ],
      };
      const error: unknown = await asPrincipal(principal, (context) =>
        runCommand(command, { context, audit, outbox }, PEOPLE_ONLY_INPUTS[command.name]),
      ).then(
        () => undefined,
        (e: unknown) => e,
      );
      expect({ command: command.name, error }).toMatchObject({
        command: command.name,
        error: { code: 'forbidden', details: { reason: 'people_only' } },
      });
      expect({ command: command.name, stage: failureOf(error)?.stage }).toEqual({
        command: command.name,
        stage: 'guard',
      });
    }
    expect(PEOPLE_ONLY.length).toBeGreaterThan(20);
  });
});

// --- G6: the refusal sweep for Phase 6 (docs/runs/phase6/g6-phase6-exit.md point 7, phase6 §4) ---

/** Cost, rate and sensitive document permissions, besides the restricted set above. */
const NEVER_AN_AGENTS: readonly PermissionKey[] = [
  'finance.cost.read',
  'procurement.rate.read',
  'documents.sensitive.read',
];

/**
 * Whether a principal holding `grants` passes `command`'s guard for some input: never for a
 * command for people only; its own permission at its scope (for a permission named by the input,
 * any one of its keys); every `alsoRequires` at its scope, none for people only. What an input may
 * add (`alsoRequiresByInput`) is left out, so the list is the widest the grants may reach.
 */
function passesGuard(command: AnyCommand, grants: readonly PermissionGrant[]): boolean {
  if (command.peopleOnly === true) return false;
  const own =
    typeof command.permission === 'string'
      ? hasGrant(grants, command.permission, command.minScope ?? 'own')
      : command.permission.keys.some((key) => hasGrant(grants, key, 'own'));
  if (!own) return false;
  return (command.alsoRequires ?? []).every(
    (r) => r.peopleOnly !== true && hasGrant(grants, r.permission, r.minScope),
  );
}

/** A refused or failed call's error, or undefined when the call passed. */
async function errorOf(
  principal: ReturnType<typeof principalFor>,
  command: AnyCommand,
  input: unknown,
): Promise<unknown> {
  return asPrincipal(principal, (context) =>
    runCommand(command, { context, audit, outbox }, input),
  ).then(
    () => undefined,
    (e: unknown) => e,
  );
}

describe('G6: every action type an agent may propose', () => {
  it('names a registered command, or is a shadow-only kind with none', () => {
    const byName = commands as Record<string, AnyCommand>;
    for (const type of Object.values(AGENT_ACTION_TYPES)) {
      if (type.command === undefined) {
        expect({ type: type.name, registered: Object.hasOwn(byName, type.name) }).toEqual({
          type: type.name,
          registered: false,
        });
      } else {
        expect({ type: type.name, command: byName[type.name] }).toEqual({
          type: type.name,
          command: type.command,
        });
      }
    }
  });

  it('needs no forbidden, cost, rate or sensitive document permission', () => {
    for (const type of Object.values(AGENT_ACTION_TYPES)) {
      const keys = [
        ...type.requirements.map((r) => r.permission),
        ...(type.command === undefined ? [] : needs(type.command)),
      ];
      const forbidden = keys.filter((k) => isRestricted(k) || NEVER_AN_AGENTS.includes(k));
      expect({ type: type.name, forbidden }).toEqual({ type: type.name, forbidden: [] });
    }
  });
});

/**
 * The Phase 6 action types, each with a valid input in company 1. Every agent that does not take
 * one, and the workers, are refused at the guard; the agent that takes it passes the guard (the
 * command may refuse it for its own reasons, here a record that does not exist, never as
 * forbidden). A type for people only (`documents.request.create`) is refused to every service
 * principal, its own agent too: a person approves it and it runs as them.
 */
const PHASE6_ACTION_INPUTS: Record<string, unknown> = {
  'sales.quote.create': {
    entityId: 1,
    opportunityId: newId(),
    scheme: 'none',
    lines: [{ itemId: newId(), qty: '1' }],
  },
  'projects.slot.propose': {
    entityId: 1,
    projectId: newId(),
    milestoneId: newId(),
    engineerId: newId(),
    crewId: null,
    startsAt: '2031-04-08T04:00:00.000Z',
    endsAt: '2031-04-08T06:00:00.000Z',
  },
  'projects.sla.alert': { entityId: 1, projectId: newId(), milestoneId: newId() },
  'documents.request.create': PEOPLE_ONLY_INPUTS['documents.request.create'],
};

describe('G6: the Phase 6 action types, refused to every agent that does not take them', () => {
  it('has a valid input for each Phase 6 action type that runs a command', () => {
    const phase6 = Object.values(AGENT_ACTION_TYPES)
      .filter((t) => t.command !== undefined)
      .filter((t) =>
        t.agents.some((a) => ['agent:sizing', 'agent:orchestrator', 'agent:chief'].includes(a)),
      )
      .map((t) => t.name)
      .sort();
    expect(phase6).toEqual(Object.keys(PHASE6_ACTION_INPUTS).sort());
    for (const [name, input] of Object.entries(PHASE6_ACTION_INPUTS)) {
      // Valid as a proposal and as the command's own input.
      const type = AGENT_ACTION_TYPES[name];
      expect({
        name,
        proposal: type?.input.safeParse(input).success,
        command: type?.command?.input.safeParse(input).success,
      }).toEqual({ name, proposal: true, command: true });
    }
  });

  for (const role of SERVICES) {
    it(`${role}: refused at the guard unless it takes the action type, and passed by it if it does`, async () => {
      for (const [name, input] of Object.entries(PHASE6_ACTION_INPUTS)) {
        const type = AGENT_ACTION_TYPES[name];
        if (type?.command === undefined) throw new Error(`${name} runs no command`);
        const takes = (type.agents as readonly string[]).includes(role);
        const error = await errorOf(principalFor(role, [1]), type.command, input);
        const stage = failureOf(error)?.stage;
        if (takes && !personOnly(type)) {
          // Refused past the guard for its own reasons (no such lead or project here), so
          // nothing is written.
          expect({ role, name, stage }).toEqual({ role, name, stage: 'handler' });
          expect({ role, name, code: (error as { code?: string } | undefined)?.code }).not.toEqual({
            role,
            name,
            code: 'forbidden',
          });
        } else {
          expect({ role, name, error }).toMatchObject({ role, name, error: { code: 'forbidden' } });
          expect({ role, name, stage }).toEqual({ role, name, stage: 'guard' });
          if (personOnly(type)) {
            expect({ role, name, error }).toMatchObject({
              role,
              name,
              error: { details: { reason: 'people_only' } },
            });
          }
        }
      }
    });
  }
});

/**
 * Each new agent's allow-list: the registered commands whose guard its grants pass, worked out
 * from the registry and the matrix (`passesGuard`), written out here. A new grant or a new command
 * that widens it fails until this list is changed in review.
 */
const PHASE6_ALLOW_LISTS: Record<'agent:sizing' | 'agent:orchestrator' | 'agent:chief', string[]> =
  {
    // Its run record, and a draft quote (a fresh one, or a requote of its own draft).
    'agent:sizing': ['agents.run.record', 'sales.quote.create', 'sales.quote.requote'],
    // Its run record, a proposed visit, a late step's alert, and a document upload's completion
    // for a purpose its `documents.write` covers (the purposes the command names by input).
    'agent:orchestrator': [
      'agents.run.record',
      'files.upload.complete',
      'projects.sla.alert',
      'projects.slot.propose',
    ],
    // Its run record and its own briefing.
    'agent:chief': ['agents.briefing.record', 'agents.run.record'],
  };

describe('G6: each new agent’s allow-list', () => {
  for (const [agent, expected] of Object.entries(PHASE6_ALLOW_LISTS)) {
    it(`${agent} passes the guard of exactly its listed commands`, () => {
      const grants = AGENT_MATRIX[agent as AgentRoleKey];
      const allowed = Object.values(commands as Record<string, AnyCommand>)
        .filter((command) => passesGuard(command, grants))
        .map((command) => command.name)
        .sort();
      expect(allowed).toEqual([...expected].sort());
    });
  }

  it('reads the guard as the runner does for a command of each kind', () => {
    const byName = commands as Record<string, AnyCommand>;
    const pick = (name: string): AnyCommand => {
      const command = byName[name];
      if (command === undefined) throw new Error(`${name} is not registered`);
      return command;
    };
    // People only: never, whatever the grants.
    expect(
      passesGuard(pick('agents.promotion.signoff'), [
        { key: 'agents.promotion.signoff', scope: 'all' },
      ]),
    ).toBe(false);
    // A scope too narrow for the command's own.
    expect(
      passesGuard(pick('projects.slot.propose'), [
        { key: 'projects.schedule.write', scope: 'own' },
      ]),
    ).toBe(false);
    expect(
      passesGuard(pick('projects.slot.propose'), [
        { key: 'projects.schedule.write', scope: 'entity' },
      ]),
    ).toBe(true);
  });
});

/**
 * The commands for people only that Phase 6 added (AU1, RP1a, AG2 and VC1; AG1, AG3 and RP1b
 * added none), each in the people-only block above with a valid input, and refused to every
 * agent and to the workers at the guard with the people rule.
 */
const PHASE6_PEOPLE_ONLY = [
  'agents.promotion.signoff',
  'agents.reversal.note',
  'reports.report.export',
  'projects.sla.dismiss',
  'voice.command.propose',
  'voice.command.confirm',
  'voice.command.discard',
] as const;

describe('G6: the Phase 6 commands for people only', () => {
  it('are each in the people-only block, with a valid input', () => {
    const names = PEOPLE_ONLY.map((c) => c.name);
    for (const name of PHASE6_PEOPLE_ONLY) {
      expect({ name, peopleOnly: names.includes(name) }).toEqual({ name, peopleOnly: true });
      expect({ name, input: Object.hasOwn(PEOPLE_ONLY_INPUTS, name) }).toEqual({
        name,
        input: true,
      });
    }
  });

  for (const role of SERVICES) {
    it(`${role} is refused each at the guard, even with every grant it needs`, async () => {
      for (const name of PHASE6_PEOPLE_ONLY) {
        const command = PEOPLE_ONLY.find((c) => c.name === name);
        if (command === undefined) throw new Error(`${name} is not for people only`);
        const base = principalFor(role, [1]);
        const principal = {
          ...base,
          permissions: [
            ...base.permissions,
            ...needs(command).map((key) => ({ key, scope: 'all' as const })),
          ],
        };
        const error = await errorOf(principal, command, PEOPLE_ONLY_INPUTS[name]);
        expect({ role, name, error }).toMatchObject({
          role,
          name,
          error: { code: 'forbidden', details: { reason: 'people_only' } },
        });
        expect({ role, name, stage: failureOf(error)?.stage }).toEqual({
          role,
          name,
          stage: 'guard',
        });
      }
    });
  }
});
// --- End of G6 -------------------------------------------------------------------------------------
