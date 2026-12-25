import { newId, PLATFORM_ONLY_PERMISSIONS, type Principal } from '@shakti/contracts';
import {
  ALL_ENTITY_IDS,
  asMigrator,
  asPrincipal,
  closeDb,
  createTestMobileDevice,
  createTestExecutive,
  createTestPrincipal,
  createTestUser,
  SHARED_WRITE_DEFINERS,
  SHARED_WRITE_TABLES,
  testPhoneAsRead,
} from '@shakti/db/testing';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { databaseAuditSink as audit } from '../../src/audit/sink';
import type { AnyCommand } from '../../src/command/define-command';
import { commands } from '../../src/command/registry';
import { runCommand } from '../../src/command/run-command';
import { databaseOutboxSink as outbox } from '../../src/outbox/sink';
import { PEOPLE_ONLY_INPUTS, RESTRICTED_INPUTS } from './command-inputs';
import { scanCommandWrites } from './command-writes';
import { SHARED_WRITE_COMMANDS, SHARED_WRITES_BESIDE } from './shared-write-commands';

/**
 * ADR 0016 in the commands: the tables and definers that hold a record of several companies come
 * from `packages/db/tests/security/shared-writes.test.ts`, which reads them from the database;
 * here every command that reaches one is found in the source, listed with its rule, and refused
 * where the rule says so.
 */

afterAll(closeDb);

const registry: Readonly<Record<string, AnyCommand>> = commands;

/** Tables the runner writes for every command, never a handler: its audit rows and its keys. */
const RUNNER_TABLES = ['audit_logs', 'idempotency_keys'];

/** What a failure of the list asks for. */
const ADD =
  'the source and packages/domain/tests/security/shared-write-commands.ts differ: file the command under the rule of the record it writes, and give a group command its refusal (docs/07-security.md §3.2)';

const listed = SHARED_WRITE_COMMANDS.flatMap((g) => g.commands);
const inGroup = (rule: string) =>
  SHARED_WRITE_COMMANDS.filter((g) => g.rule === rule).flatMap((g) => g.commands);

describe('the commands that write a record several companies use', () => {
  const scan = scanCommandWrites();

  it('are read from the source of every command of the registry, with no write left unread', () => {
    expect([...scan.commands.keys()].sort()).toEqual(Object.keys(registry).sort());
    expect(scan.unread).toEqual([]);
  });

  it('are found through a helper, a short name, a statement written as SQL and a definer', () => {
    const writes = (name: string) => scan.commands.get(name);
    expect(writes('admin.user.suspend')?.tables).toContain('sessions');
    expect(writes('field.device.revoke')?.tables).toContain('mobile_devices');
    expect(writes('imports.job.commit_batch')?.tables).toContain('pin_codes');
    expect(writes('webhooks.event.replay')?.functions).toContain('webhook_replay');
  });

  it('stand in the list, each once, with its rule and its reason', () => {
    const shared = Object.keys(SHARED_WRITE_TABLES).filter((t) => !RUNNER_TABLES.includes(t));
    const found = [...scan.commands]
      .filter(
        ([, w]) =>
          shared.some((t) => w.tables.has(t)) ||
          Object.keys(SHARED_WRITE_DEFINERS).some((f) => w.functions.has(f)),
      )
      .map(([name]) => name);
    expect(found.sort(), ADD).toEqual([...listed].sort());
    for (const group of SHARED_WRITE_COMMANDS) expect(group.reason).not.toBe('');
  });

  it('are filed under the rule of every record they reach, or name the other rule and why', () => {
    const beside: Record<string, string[]> = {};
    for (const group of SHARED_WRITE_COMMANDS) {
      for (const name of group.commands) {
        const { tables, functions } = scan.commands.get(name) ?? { tables: [], functions: [] };
        const rules = [
          ...[...tables]
            .filter((t) => !RUNNER_TABLES.includes(t))
            .map((t) => SHARED_WRITE_TABLES[t]),
          ...[...functions].map((f) => SHARED_WRITE_DEFINERS[f]),
        ].flatMap((e) => (e === undefined || e.rule === group.rule ? [] : [e.rule]));
        if (rules.length > 0) beside[name] = [...new Set(rules)].sort();
      }
    }
    expect(beside, ADD).toEqual(
      Object.fromEntries(
        Object.entries(SHARED_WRITES_BESIDE).map(([name, rules]) => [name, Object.keys(rules)]),
      ),
    );
  });

  it('are the only way to the definers: none is left with no command', () => {
    const called = new Set([...scan.commands.values()].flatMap((w) => [...w.functions]));
    expect(Object.keys(SHARED_WRITE_DEFINERS).filter((f) => !called.has(f))).toEqual([]);
  });

  it('of the platform need a permission no person holds', () => {
    for (const name of inGroup('platform')) {
      const permission = registry[name]?.permission;
      const keys = typeof permission === 'string' ? [permission] : (permission?.keys ?? []);
      expect({ name, platform: keys.every((k) => PLATFORM_ONLY_PERMISSIONS.includes(k)) }).toEqual({
        name,
        platform: true,
      });
    }
  });
});

/** The code and reason the call was refused with, or `allowed`; always rolled back. */
async function refusal(principal: Principal, name: string, input: unknown): Promise<unknown> {
  const command = registry[name];
  if (command === undefined) throw new Error(`${name} is not in the registry`);
  const rollback = new Error('rollback');
  try {
    // Never kept: a call the rule allows would change the GST rates and roles every suite reads.
    await asPrincipal(principal, async (context) => {
      await runCommand(command, { context, audit, outbox }, input);
      throw rollback;
    });
  } catch (e) {
    if (e === rollback) return 'allowed';
    const { code, details } = e as { code?: string; details?: { reason?: string } };
    return { code, reason: details?.reason };
  }
}

describe('a command on a record of the whole group', () => {
  let executive: Principal;
  beforeAll(async () => {
    executive = await createTestPrincipal('executive');
  });

  it.each(inGroup('group'))(
    '%s is refused to an Executive of fewer than every company, with what to choose',
    async (name) => {
      const input = RESTRICTED_INPUTS[name] ?? PEOPLE_ONLY_INPUTS[name];
      for (const entityIds of [[2], ALL_ENTITY_IDS.slice(0, -1)]) {
        expect(await refusal({ ...executive, entityIds }, name, input)).toEqual({
          code: 'forbidden',
          reason: expect.stringMatching(/_(needs_all_companies|group_scope)$/) as unknown,
        });
      }
      // For every company the same call goes on to look for the record it names.
      expect(await refusal(executive, name, input)).not.toMatchObject({ code: 'forbidden' });
    },
  );
});

describe('a command on a person', () => {
  it('is refused from a company the person does not work in', async () => {
    const person = await createTestUser([{ entityId: 1, roleKey: 'field_engineer' }]);
    const phone = await createTestMobileDevice(person.id);
    const session = newId();
    await asMigrator(
      (m) => m`insert into sessions (id, user_id, token, expires_at)
               values (${session}, ${person.id}, ${`shared-writes-${session}`}, now() + interval '1 day')`,
    );
    const executive = await createTestExecutive([2]);
    const inputs: Record<string, unknown> = {
      'admin.session.revoke': { sessionId: session },
      'admin.user.invite': {
        displayName: 'Invited',
        email: `${newId()}@shakti.test`,
        entityRoles: [{ entityId: 1, roleKey: 'field_engineer' }],
      },
      'admin.user.reactivate': { userId: person.id },
      'admin.user.role.set': {
        userId: person.id,
        entityRoles: [{ entityId: 2, roleKey: 'field_engineer' }],
      },
      'admin.user.suspend': { userId: person.id },
      'admin.user.two_factor.reset': { userId: person.id },
      'field.device.empty': {
        id: phone,
        confirm: true,
        seen: await testPhoneAsRead(phone),
      },
      'field.device.empty.withdraw': { id: phone },
      'field.device.revoke': { id: phone },
    };
    expect(Object.keys(inputs)).toEqual([...inGroup('person')]);
    for (const [name, input] of Object.entries(inputs)) {
      expect({ name, refused: await refusal(executive, name, input) }).toEqual({
        name,
        refused: {
          code: expect.stringMatching(/^(forbidden|conflict)$/) as unknown,
          reason: expect.stringMatching(/outside_scope$/) as unknown,
        },
      });
    }
    const [left] = await asMigrator(
      (m) => m<{ status: string; signed_in: boolean; phone: boolean }[]>`
        select u.status, s.revoked_at is null as signed_in, d.revoked_at is null as phone
          from users u join mobile_devices d on d.user_id = u.id join sessions s on s.user_id = u.id
         where u.id = ${person.id}`,
    );
    expect(left).toEqual({ status: 'active', signed_in: true, phone: true });
  });
});
